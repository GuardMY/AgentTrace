import { useMemo, useState } from 'react'
import { useQuery } from '@tanstack/react-query'
import { ChevronRight, Copy, Eye, EyeOff } from 'lucide-react'
import { api, queryString } from '../api'
import type { LogEntry, Payload, SpanDetail } from '../types'
import { dateTime, duration, JsonView, shortId, StatusBadge } from '../utils'

const TABS = [{ id: 'overview', label: '概览' }, { id: 'input', label: '输入' }, { id: 'output', label: '输出' }, { id: 'logs', label: '日志' }, { id: 'error', label: '异常' }, { id: 'metadata', label: '元数据' }]

export function SpanDetails({ spanId, activeTab, onTab, onSelectSpan }: { spanId: string | null; activeTab: string; onTab: (tab: string) => void; onSelectSpan: (id: string) => void }) {
  const detail = useQuery({ queryKey: ['span', spanId], enabled: !!spanId, queryFn: () => api<SpanDetail>(`/api/spans/${spanId}`) })
  const logs = useQuery({ queryKey: ['logs', spanId], enabled: !!spanId && activeTab === 'logs', queryFn: () => api<{ items: LogEntry[] }>(`/api/spans/${spanId}/logs`) })
  const span = detail.data
  return <section className="tool-panel details-panel">
    <div className="panel-heading"><div><strong>当前选中节点</strong><span>{span ? `${span.kind} · ${shortId(span.span_id)}` : '未选择'}</span></div>{span && <StatusBadge status={span.status}/>}</div>
    <div className="detail-tabs" role="tablist">{TABS.map(tab => <button key={tab.id} className={activeTab === tab.id ? 'active' : ''} onClick={() => onTab(tab.id)}>{tab.label}{tab.id === 'logs' && span?.log_count ? <sup>{span.log_count}</sup> : null}</button>)}</div>
    <div className="detail-content">
      {detail.isLoading && <div className="empty-compact">正在读取节点详情...</div>}
      {!spanId && <div className="empty-compact">从调用树或流程图选择节点</div>}
      {span && activeTab === 'overview' && <Overview span={span} onSelectSpan={onSelectSpan}/>} 
      {span && activeTab === 'input' && <PayloadView payload={span.input}/>} 
      {span && activeTab === 'output' && <><PayloadView payload={span.output}/>{span.attributes['agenttrace.stream.chunk_count'] !== undefined && <dl className="compact-dl"><div><dt>流式完整</dt><dd>{span.attributes['agenttrace.stream.complete'] ? '是' : '否'}</dd></div><div><dt>Chunk</dt><dd>{String(span.attributes['agenttrace.stream.chunk_count'])}</dd></div><div><dt>停止原因</dt><dd>{String(span.attributes['agenttrace.stream.stop_reason'] || '-')}</dd></div></dl>}</>}
      {span && activeTab === 'logs' && <LogList logs={logs.data?.items || []}/>} 
      {span && activeTab === 'error' && <ExceptionView span={span}/>} 
      {span && activeTab === 'metadata' && <div className="metadata-sections"><h3>Span Attributes</h3><JsonView value={span.attributes}/><h3>OpenTelemetry Resource</h3><JsonView value={span.resource}/><h3>Instrumentation Scope</h3><JsonView value={span.instrumentation_scope}/></div>}
    </div>
  </section>
}

function CopyValue({ value }: { value: string }) { return <button className="inline-icon" title="复制" onClick={() => navigator.clipboard.writeText(value)}><Copy size={12}/></button> }

function Overview({ span, onSelectSpan }: { span: SpanDetail; onSelectSpan: (id: string) => void }) {
  return <div className="overview"><div className="detail-title"><span className={`large-node-icon kind-${span.kind}`}/><div><h2>{span.name}</h2><p>{span.logical_node_key}</p></div></div>
    <dl className="compact-dl">
      <div><dt>Span ID</dt><dd className="mono">{span.span_id}<CopyValue value={span.span_id}/></dd></div><div><dt>Trace ID</dt><dd className="mono">{shortId(span.trace_id, 16)}<CopyValue value={span.trace_id}/></dd></div>
      <div><dt>Turn ID</dt><dd className="mono">{shortId(span.turn_id, 14)}</dd></div><div><dt>Session ID</dt><dd className="mono">{shortId(span.session_id, 14)}</dd></div>
      <div><dt>开始</dt><dd>{dateTime(span.started_at)}</dd></div><div><dt>结束</dt><dd>{dateTime(span.ended_at)}</dd></div><div><dt>耗时</dt><dd>{duration(span.duration_ns)}</dd></div><div><dt>日志</dt><dd>{span.log_count}</dd></div>
    </dl>
    <h3>关系</h3><div className="relations">{span.parent_span_id && <button onClick={() => onSelectSpan(span.parent_span_id!)}>父节点 <span>{shortId(span.parent_span_id)}</span><ChevronRight size={13}/></button>}{span.predecessors.map(item => <button key={item.predecessor_span_id} onClick={() => onSelectSpan(item.predecessor_span_id)}>前驱 · {item.relation}<span>{shortId(item.predecessor_span_id)}</span><ChevronRight size={13}/></button>)}{!span.parent_span_id && !span.predecessors.length && <span className="secondary">根节点无上游关系</span>}</div>
  </div>
}

function PayloadView({ payload }: { payload: Payload | null }) {
  const [raw, setRaw] = useState(false)
  const parsed = useMemo(() => { if (!payload || payload.media_type !== 'application/json') return null; try { return JSON.parse(payload.content) } catch { return null } }, [payload])
  if (!payload) return <div className="empty-compact">该节点未采集此项内容</div>
  return <div className="payload-view"><div className="payload-toolbar"><span>{payload.media_type}</span><span>{payload.original_size} 字节</span>{payload.redaction_count > 0 && <span className="redaction-badge">已脱敏 {payload.redaction_count} 处</span>}<button className="icon-btn" title={raw ? '格式化视图' : '原始视图'} onClick={() => setRaw(v => !v)}>{raw ? <Eye size={14}/> : <EyeOff size={14}/>}</button></div>{parsed !== null && !raw ? <JsonView value={parsed}/> : <pre className="payload-raw">{payload.content}</pre>}</div>
}

function LogList({ logs }: { logs: LogEntry[] }) {
  const [level, setLevel] = useState('')
  const [query, setQuery] = useState('')
  const visible = logs.filter(log => (!level || log.level === level) && (!query || `${log.message} ${JSON.stringify(log.fields)}`.toLowerCase().includes(query.toLowerCase())))
  return <div className="log-list"><div className="log-filters"><select value={level} onChange={e => setLevel(e.target.value)}><option value="">全部级别</option><option>DEBUG</option><option>INFO</option><option>WARNING</option><option>ERROR</option></select><input placeholder="搜索日志" value={query} onChange={e => setQuery(e.target.value)}/></div>{visible.map(log => <div className="log-entry" key={log.id}><div><span className={`level level-${log.level}`}>{log.level}</span><time>{dateTime(log.timestamp)}</time><strong>{log.logger_name}</strong></div><p>{log.message}</p>{Object.keys(log.fields).length > 0 && <JsonView value={log.fields}/>}</div>)}{!visible.length && <div className="empty-compact">没有匹配日志</div>}</div>
}

function ExceptionView({ span }: { span: SpanDetail }) {
  if (!span.error_type && !span.error_message) return <div className="empty-compact">该节点没有记录异常</div>
  return <div className="exception-view"><div className="exception-heading"><strong>{span.error_type}</strong><StatusBadge status={span.status}/></div><p>{span.error_message}</p><dl className="compact-dl"><div><dt>发生时间</dt><dd>{dateTime(span.ended_at)}</dd></div><div><dt>结束状态</dt><dd>{span.status}</dd></div></dl>{span.error_stack && <pre>{span.error_stack}</pre>}</div>
}

