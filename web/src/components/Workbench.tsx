import { useEffect, useMemo, useRef, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useVirtualizer } from '@tanstack/react-virtual'
import { Panel, PanelGroup, PanelResizeHandle } from 'react-resizable-panels'
import { ArrowLeft, Bot, ChevronDown, ChevronLeft, ChevronRight, ChevronUp, CircleAlert, Filter, Focus, GitCompareArrows, MessageSquare, Pin, Search, ShieldCheck, Sparkles, Wrench } from 'lucide-react'
import { api } from '../api'
import type { AggregatedGraph, ExpandedGraph, ExpandedNode, GraphNode, Session, SessionAggregatedGraph, SpanDetail } from '../types'
import { dateTime, duration, shortId, StatusBadge } from '../utils'
import { GraphView } from './GraphView'
import { SpanDetails } from './SpanDetails'

type Navigate = (updates: Record<string, string | null>, replace?: boolean) => void

function scopedNodeId(turnId: string, logicalKey: string, all: boolean) { return all ? `${turnId}::${logicalKey}` : logicalKey }

function combineExpanded(graphs: ExpandedGraph[], all: boolean): ExpandedGraph | undefined {
  if (!graphs.length) return undefined
  if (!all) {
    return { ...graphs[0], nodes: graphs[0].nodes.map(node => ({ ...node, turn_id: graphs[0].turn.id, turn_sequence: graphs[0].turn.sequence, graph_node_id: node.logical_node_key })) }
  }
  return {
    projection: 'expanded', turn: graphs[0].turn,
    nodes: graphs.flatMap(graph => graph.nodes.map(node => ({ ...node, turn_id: graph.turn.id, turn_sequence: graph.turn.sequence, graph_node_id: scopedNodeId(graph.turn.id, node.logical_node_key, true) }))),
    edges: graphs.flatMap(graph => graph.edges),
    timeline: { duration_ns: graphs.reduce((sum, graph) => sum + (graph.timeline.duration_ns || 0), 0) },
  }
}

function combineAggregated(graphs: AggregatedGraph[], all: boolean): AggregatedGraph | undefined {
  if (!graphs.length) return undefined
  if (!all) return graphs[0]
  const nodes = graphs.flatMap(graph => graph.nodes.map(node => ({ ...node, id: scopedNodeId(graph.turn.id, node.logical_node_key, true), turn_id: graph.turn.id, turn_sequence: graph.turn.sequence })))
  const edges = graphs.flatMap(graph => graph.edges.map((edge, index) => ({ ...edge, id: `${graph.turn.id}:${edge.id || index}`, source: scopedNodeId(graph.turn.id, edge.source, true), target: scopedNodeId(graph.turn.id, edge.target, true) })))
  for (let index = 0; index < graphs.length - 1; index += 1) {
    const previous = graphs[index]
    const next = graphs[index + 1]
    const previousLast = [...previous.nodes].sort((a, b) => b.first_sequence - a.first_sequence)[0]
    const nextFirst = [...next.nodes].sort((a, b) => a.first_sequence - b.first_sequence)[0]
    if (previousLast && nextFirst) edges.push({ id: `turn-link-${index}`, source: scopedNodeId(previous.turn.id, previousLast.logical_node_key, true), target: scopedNodeId(next.turn.id, nextFirst.logical_node_key, true), relation: 'session', count: 1 })
  }
  return { projection: 'aggregated', turn: graphs[0].turn, nodes, edges }
}

const KIND_ICON: Record<string, typeof Bot> = { turn: MessageSquare, agent: Bot, llm: Sparkles, tool: Wrench, guardrail: ShieldCheck, error: CircleAlert }

export function Workbench({ projectId, sessionId, turnParam, selectedSpanParam, detailTabParam, navigate }: {
  projectId: string; sessionId: string; turnParam: string; selectedSpanParam: string | null; detailTabParam: string; navigate: Navigate
}) {
  const [selectedSpan, setSelectedSpan] = useState<string | null>(selectedSpanParam)
  const [selectedGraphNode, setSelectedGraphNode] = useState<string | null>(null)
  const [aggregationMode, setAggregationMode] = useState<'turn' | 'session'>('turn')
  const [historyOpen, setHistoryOpen] = useState(false)
  const [historySessions, setHistorySessions] = useState<string[]>([])
  const session = useQuery({ queryKey: ['session', sessionId], queryFn: () => api<Session>(`/api/sessions/${sessionId}`) })
  const all = turnParam === 'all'
  const selectedTurnIds = all ? session.data?.turns?.map(turn => turn.id) || [] : [turnParam]
  const graphs = useQuery({
    queryKey: ['graphs', sessionId, turnParam, selectedTurnIds], enabled: selectedTurnIds.length > 0,
    queryFn: async () => Promise.all(selectedTurnIds.map(async turnId => {
      const [expanded, aggregated] = await Promise.all([
        api<ExpandedGraph>(`/api/turns/${turnId}/expanded`), api<AggregatedGraph>(`/api/turns/${turnId}/aggregated`),
      ])
      return { expanded, aggregated }
    })),
  })
  const sessionAggregated = useQuery({
    queryKey: ['session-aggregated', sessionId], enabled: all && !!session.data,
    queryFn: () => api<SessionAggregatedGraph>(`/api/sessions/${sessionId}/aggregated`),
  })
  const comparison = useQuery({
    queryKey: ['history', turnParam, historySessions], enabled: !all && historySessions.length > 0,
    queryFn: () => api<AggregatedGraph>(`/api/turns/${turnParam}/history-comparison`, { method: 'POST', body: JSON.stringify({ session_ids: historySessions }) }),
  })
  const candidates = useQuery({
    queryKey: ['history-candidates', projectId], enabled: historyOpen,
    queryFn: () => api<{ items: Session[] }>(`/api/projects/${projectId}/sessions?limit=30`),
  })
  const expanded = useMemo(() => combineExpanded(graphs.data?.map(item => item.expanded) || [], all), [graphs.data, all])
  const turnAggregated = useMemo(() => comparison.data || combineAggregated(graphs.data?.map(item => item.aggregated) || [], all), [graphs.data, comparison.data, all])
  const aggregated = all && aggregationMode === 'session' ? sessionAggregated.data : turnAggregated

  const selectSpan = (spanId: string, replace = true) => {
    const node = expanded?.nodes.find(item => item.span_id === spanId)
    setSelectedSpan(spanId)
    if (node) setSelectedGraphNode(all && aggregationMode === 'session'
      ? node.logical_node_key
      : node.graph_node_id || scopedNodeId(node.turn_id || turnParam, node.logical_node_key, all))
    navigate({ selected_span: spanId }, replace)
  }
  const selectGraphNode = (nodeId: string) => {
    const node = aggregated?.nodes.find(item => item.id === nodeId)
    if (!node || node.history_only) return
    setSelectedGraphNode(nodeId)
    const nextSpan = node?.span_ids[0]
    if (nextSpan) selectSpan(nextSpan)
  }

  useEffect(() => {
    if (!expanded?.nodes.length) return
    const requested = selectedSpanParam && expanded.nodes.some(node => node.span_id === selectedSpanParam)
      ? selectedSpanParam
      : selectedSpan && expanded.nodes.some(node => node.span_id === selectedSpan)
        ? selectedSpan : expanded.nodes[0].span_id
    const selectedExists = !!selectedGraphNode && aggregated?.nodes.some(node => node.id === selectedGraphNode)
    if (requested !== selectedSpan || !selectedExists) selectSpan(requested)
  }, [aggregationMode, aggregated, expanded, selectedSpanParam, sessionId, turnParam])

  const selectedLogical = aggregated?.nodes.find(node => node.id === selectedGraphNode)
  const navigatorNodes = selectedLogical ? selectedLogical.span_ids.map(id => expanded?.nodes.find(node => node.span_id === id)).filter(Boolean) as ExpandedNode[] : (expanded?.nodes || [])
  const panelSizes = (() => { try { return JSON.parse(localStorage.getItem('agenttrace.panelSizes') || '[36,38,26]') } catch { return [36, 38, 26] } })()

  if (session.isLoading || graphs.isLoading || (all && aggregationMode === 'session' && sessionAggregated.isLoading)) return <div className="workspace-loading">正在构建调用链投影...</div>
  if (session.isError || graphs.isError || (all && aggregationMode === 'session' && sessionAggregated.isError)) return <div className="workspace-loading error-text">{((session.error || graphs.error || sessionAggregated.error) as Error).message}</div>

  return <section className="workbench">
    <div className="session-toolbar">
      <button className="back-button" onClick={() => navigate({ view: 'sessions', session: null, turn: null, selected_span: null })}><ArrowLeft size={16}/>会话列表</button>
      <div className="session-identity"><strong>{session.data?.title || '未命名会话'}</strong><span>{shortId(sessionId, 14)}</span></div>
      {session.data && <StatusBadge status={session.data.status}/>}<span>{session.data?.turn_count} Turn</span><span>{session.data?.span_count} Span</span>
      {session.data?.pinned ? <Pin size={14} className="pinned"/> : null}
      <div className="toolbar-spacer"/>
      <div className="history-control">
        <button disabled={all} title={all ? '选择具体 Turn 后可对比历史路径' : '历史路径对比'} className={historySessions.length ? 'active' : ''} onClick={() => setHistoryOpen(value => !value)}><GitCompareArrows size={15}/>历史路径 {historySessions.length ? `(${historySessions.length})` : '关闭'}</button>
        {historyOpen && !all && <div className="history-popover">
          <strong>选择历史 Session</strong><p>仅添加历史实际出现的节点和边</p>
          {candidates.data?.items.filter(item => item.id !== sessionId).map(item => <label key={item.id}><input type="checkbox" checked={historySessions.includes(item.id)} onChange={e => setHistorySessions(current => e.target.checked ? [...current, item.id] : current.filter(id => id !== item.id))}/><span>{item.title || shortId(item.id)}</span><small>{dateTime(item.started_at)}</small></label>)}
          <button onClick={() => setHistoryOpen(false)}>完成</button>
        </div>}
      </div>
    </div>
    <div className="turn-tabs" role="tablist">
      <button className={all ? 'active' : ''} onClick={() => navigate({ turn: 'all', selected_span: null })}>全部轮次</button>
      {session.data?.turns?.map(turn => <button key={turn.id} className={turnParam === turn.id ? 'active' : ''} onClick={() => navigate({ turn: turn.id, selected_span: null })}>Turn {turn.sequence}<StatusBadge status={turn.status}/></button>)}
    </div>
    <PanelGroup direction="horizontal" className="panels" onLayout={sizes => localStorage.setItem('agenttrace.panelSizes', JSON.stringify(sizes))}>
      <Panel defaultSize={panelSizes[0]} minSize={25}><ExpandedPanel graph={expanded} selectedSpan={selectedSpan} onSelect={selectSpan}/></Panel>
      <PanelResizeHandle className="resize-handle"/>
      <Panel defaultSize={panelSizes[1]} minSize={28}><section className="tool-panel aggregated-panel"><div className="panel-heading"><div><strong>{all && aggregationMode === 'session' ? 'Session Aggregated' : 'Aggregated'}</strong><span>已观测流程图</span></div>{all && <div className="aggregation-switch" role="group" aria-label="Aggregation scope"><button className={aggregationMode === 'turn' ? 'active' : ''} onClick={() => setAggregationMode('turn')}>Turn Aggregated</button><button className={aggregationMode === 'session' ? 'active' : ''} onClick={() => setAggregationMode('session')}>Session Aggregated</button></div>}<span className="panel-count">{aggregated?.nodes.length || 0} 节点</span></div><GraphView graph={aggregated} selectedNodeId={selectedGraphNode} onSelect={selectGraphNode}/><div className="graph-legend"><span><i className="legend-current"/>当前路径</span><span><i className="legend-history"/>历史路径</span>{all && aggregationMode === 'session' && <span><i className="legend-session"/>跨 Turn</span>}<span>滚轮缩放 · 拖动画布</span></div></section></Panel>
      <PanelResizeHandle className="resize-handle"/>
      <Panel defaultSize={panelSizes[2]} minSize={21}><SpanDetails spanId={selectedSpan} activeTab={detailTabParam} onTab={tab => navigate({ detail_tab: tab }, true)} onSelectSpan={selectSpan}/></Panel>
    </PanelGroup>
    <NodeNavigator nodes={navigatorNodes} selectedSpan={selectedSpan} onSelect={selectSpan}/>
  </section>
}

function ExpandedPanel({ graph, selectedSpan, onSelect }: { graph?: ExpandedGraph; selectedSpan: string | null; onSelect: (id: string) => void }) {
  const [query, setQuery] = useState('')
  const [errorsOnly, setErrorsOnly] = useState(false)
  const [collapsed, setCollapsed] = useState<Set<string>>(new Set())
  const parentMap = new Map(graph?.nodes.map(node => [node.span_id, node]) || [])
  const depth = (node: ExpandedNode) => { let count = 0; let current = node; const seen = new Set<string>(); while (current.parent_span_id && parentMap.has(current.parent_span_id) && !seen.has(current.parent_span_id)) { seen.add(current.parent_span_id); current = parentMap.get(current.parent_span_id)!; count += 1 } return count }
  const hiddenByCollapse = (node: ExpandedNode) => { let parent = node.parent_span_id; while (parent) { if (collapsed.has(parent)) return true; parent = parentMap.get(parent)?.parent_span_id || null } return false }
  const children = new Set(graph?.nodes.map(node => node.parent_span_id).filter(Boolean))
  const nodes = graph?.nodes.filter(node => !hiddenByCollapse(node) && (!errorsOnly || node.status === 'error') && (!query || node.name.toLowerCase().includes(query.toLowerCase()))) || []
  const start = graph?.nodes.length ? Math.min(...graph.nodes.map(node => new Date(node.started_at).getTime())) : 0
  const end = graph?.nodes.length ? Math.max(...graph.nodes.map(node => new Date(node.ended_at || node.started_at).getTime())) : start + 1
  const range = Math.max(1, end - start)
  const scrollRef = useRef<HTMLDivElement>(null)
  const rows = useVirtualizer({ count: nodes.length, getScrollElement: () => scrollRef.current, estimateSize: () => 34, overscan: 12 })
  const locateSelected = () => {
    const index = nodes.findIndex(node => node.span_id === selectedSpan)
    if (index >= 0) rows.scrollToIndex(index, { align: 'center' })
  }
  return <section className="tool-panel expanded-panel">
    <div className="panel-heading"><div><strong>Expanded</strong><span>调用树 + 时间瀑布</span></div><span className="panel-count">{graph?.nodes.length || 0} Span</span></div>
    <div className="panel-tools"><label><Search size={14}/><input placeholder="查找节点" value={query} onChange={e => setQuery(e.target.value)}/></label><button className={errorsOnly ? 'active' : ''} title="只显示错误节点" onClick={() => setErrorsOnly(v => !v)}><Filter size={14}/></button><button title="定位当前节点" onClick={locateSelected}><Focus size={14}/></button></div>
    <div className="tree-header"><span>节点</span><span>时间瀑布</span></div>
    <div className="tree-scroll" ref={scrollRef}>
      <div className="tree-virtual" style={{ height: `${rows.getTotalSize()}px` }}>
      {rows.getVirtualItems().map(row => { const node = nodes[row.index]; const Icon = KIND_ICON[node.kind] || Bot; const rawLeft = ((new Date(node.started_at).getTime() - start) / range) * 100; const left = Math.max(0, Math.min(98.5, rawLeft)); const rawWidth = ((node.duration_ns / 1e6) / range) * 100; const width = Math.max(1.5, Math.min(100 - left, rawWidth)); return <button id={`span-${node.span_id}`} key={node.span_id} className={`tree-row ${selectedSpan === node.span_id ? 'selected' : ''}`} style={{ position: 'absolute', transform: `translateY(${row.start}px)` }} onClick={() => onSelect(node.span_id)}>
        <span className="tree-node" style={{ paddingLeft: `${8 + depth(node) * 14}px` }}>
          {children.has(node.span_id) ? <span className="collapse-control" onClick={event => { event.stopPropagation(); setCollapsed(current => { const next = new Set(current); next.has(node.span_id) ? next.delete(node.span_id) : next.add(node.span_id); return next }) }}>{collapsed.has(node.span_id) ? <ChevronRight size={12}/> : <ChevronDown size={12}/>}</span> : <span className="collapse-spacer"/>}
          <Icon size={14}/><span className="node-name">{node.name}</span>{node.status === 'error' && <CircleAlert size={13} className="danger-text"/>}<small>{duration(node.duration_ns)}</small>
        </span>
        <span className="waterfall"><i className={`bar kind-${node.kind} status-${node.status}`} style={{ left: `${left}%`, width: `${width}%` }} title={`${dateTime(node.started_at)} · ${duration(node.duration_ns)}`}/></span>
      </button>})}
      </div>
      {!nodes.length && <div className="empty-compact">没有匹配节点</div>}
    </div>
  </section>
}

function NodeNavigator({ nodes, selectedSpan, onSelect }: { nodes: ExpandedNode[]; selectedSpan: string | null; onSelect: (id: string) => void }) {
  const current = Math.max(0, nodes.findIndex(node => node.span_id === selectedSpan))
  const stripRef = useRef<HTMLDivElement>(null)
  const items = useVirtualizer({ horizontal: true, count: nodes.length, getScrollElement: () => stripRef.current, estimateSize: () => 154, overscan: 6 })
  const move = (delta: number) => {
    if (!nodes.length) return
    const next = Math.max(0, Math.min(nodes.length - 1, current + delta))
    items.scrollToIndex(next, { align: 'center' })
    onSelect(nodes[next].span_id)
  }
  return <div className="node-navigator"><strong>节点导航</strong><button className="icon-btn" disabled={!nodes.length || current === 0} onClick={() => move(-1)}><ChevronLeft size={16}/></button><div className="navigator-strip" ref={stripRef}><div className="navigator-virtual" style={{ width: `${items.getTotalSize()}px` }}>{items.getVirtualItems().map(item => { const node = nodes[item.index]; return <button key={node.span_id} style={{ position: 'absolute', transform: `translateX(${item.start}px)` }} className={selectedSpan === node.span_id ? 'selected' : ''} onClick={() => onSelect(node.span_id)}><span className={`node-dot kind-${node.kind}`}/><span>{node.name}</span><small>#{item.index + 1}</small></button>})}</div></div><span className="navigator-count">{nodes.length ? `${current + 1} / ${nodes.length}` : '0 / 0'}</span><button className="icon-btn" disabled={!nodes.length || current === nodes.length - 1} onClick={() => move(1)}><ChevronRight size={16}/></button></div>
}
