import { useEffect, useRef } from 'react'
import cytoscape, { type Core } from 'cytoscape'
import type { AggregatedProjection } from '../types'

const KIND_COLORS: Record<string, string> = {
  turn: '#0891B2', agent: '#2563EB', llm: '#C0266D', tool: '#B56A00', retriever: '#16835A',
  handoff: '#4F46E5', guardrail: '#0F766E', task: '#667085', chain: '#475467', custom: '#667085',
}

export function GraphView({ graph, selectedNodeId, onSelect }: { graph?: AggregatedProjection; selectedNodeId: string | null; onSelect: (nodeId: string) => void }) {
  const host = useRef<HTMLDivElement>(null)
  const instance = useRef<Core | null>(null)
  useEffect(() => {
    if (!host.current || !graph) return
    instance.current?.destroy()
    const cy = cytoscape({
      container: host.current,
      elements: [
        ...graph.nodes.map(node => ({ data: { id: node.id, label: `${node.name}${node.call_count > 1 ? ` ×${node.call_count}` : ''}`, kind: node.kind, status: node.status }, classes: node.history_only ? 'history' : '' })),
        ...graph.edges.map((edge, index) => ({ data: { id: edge.id || `e-${index}`, source: edge.source, target: edge.target, label: (edge.count || 0) > 1 ? `×${edge.count}` : '' }, classes: [edge.history_only && 'history', edge.relation === 'session' && 'session'].filter(Boolean).join(' ') })),
      ],
      style: [
        { selector: 'node', style: { 'background-color': element => KIND_COLORS[element.data('kind')] || '#667085', label: 'data(label)', color: '#20242C', 'font-size': 11, 'text-valign': 'bottom', 'text-margin-y': 8, width: 34, height: 34, 'border-width': 2, 'border-color': '#fff', 'overlay-opacity': 0 } },
        { selector: 'node[status = "error"]', style: { 'border-color': '#C9363E', 'border-width': 3 } },
        { selector: 'node.history', style: { 'background-color': '#fff', 'border-color': '#98A2B3', 'border-style': 'dashed', color: '#667085' } },
        { selector: 'node:selected', style: { 'border-color': '#2563EB', 'border-width': 4, 'underlay-color': '#DBEAFE', 'underlay-opacity': .8, 'underlay-padding': 5 } },
        { selector: 'edge', style: { width: 1.5, 'line-color': '#98A2B3', 'target-arrow-color': '#98A2B3', 'target-arrow-shape': 'triangle', 'curve-style': 'bezier', label: 'data(label)', 'font-size': 9, color: '#667085', 'text-background-color': '#fff', 'text-background-opacity': 1, 'text-background-padding': '2px' } },
        { selector: 'edge.history', style: { 'line-style': 'dashed', 'line-color': '#B7BEC9', 'target-arrow-color': '#B7BEC9' } },
        { selector: 'edge.session', style: { 'line-style': 'dashed', width: 2, 'line-color': '#7C3AED', 'target-arrow-color': '#7C3AED' } },
      ],
      layout: { name: 'breadthfirst', directed: true, padding: 42, spacingFactor: 1.35, circle: false, grid: true },
      wheelSensitivity: .22,
      minZoom: .2,
      maxZoom: 2.5,
    })
    cy.on('tap', 'node', event => onSelect(event.target.id()))
    if (selectedNodeId) cy.$id(selectedNodeId).select()
    instance.current = cy
    return () => { cy.destroy(); instance.current = null }
  }, [graph])
  useEffect(() => {
    const cy = instance.current
    if (!cy) return
    cy.nodes().unselect()
    if (selectedNodeId) {
      const node = cy.$id(selectedNodeId)
      node.select()
      if (node.length) cy.animate({ center: { eles: node }, duration: 180 })
    }
  }, [selectedNodeId])
  return <div ref={host} className="graph-canvas" />
}
