export type Status = 'success' | 'partial_error' | 'error' | 'incomplete' | 'ok' | 'cancelled' | 'unset'

export interface Project {
  id: string
  service_name: string
  display_name: string
  session_count: number
  turn_count: number
  span_count: number
}

export interface Session {
  id: string
  project_id: string
  title: string
  status: Status
  turn_count: number
  span_count: number
  error_count: number
  pinned: number
  started_at: string
  ended_at: string | null
  updated_at: string
  project_name?: string
  turns?: Turn[]
}

export interface Turn {
  id: string
  session_id: string
  sequence: number
  trace_id: string
  status: Status
  started_at: string
  ended_at: string | null
  duration_ns: number | null
  root_span_id: string
}

export interface ExpandedNode {
  id: string
  span_id: string
  turn_id?: string
  turn_sequence?: number
  parent_span_id: string | null
  logical_node_key: string
  graph_node_id?: string
  name: string
  kind: string
  status: Status
  start_sequence: number
  started_at: string
  ended_at: string | null
  duration_ns: number
  log_count: number
  error_type: string | null
  attributes: Record<string, unknown>
}

export interface GraphNode {
  id: string
  logical_node_key: string
  turn_id?: string
  turn_sequence?: number
  name: string
  kind: string
  status: Status
  call_count: number
  total_duration_ns: number
  span_ids: string[]
  first_sequence: number
  history_only: boolean
  history_call_count?: number
}

export interface GraphEdge {
  id?: string
  source: string
  target: string
  relation: string
  count?: number
  history_only?: boolean
}

export interface ExpandedGraph { projection: string; turn: Turn; nodes: ExpandedNode[]; edges: GraphEdge[]; timeline: { duration_ns: number } }
export interface AggregatedGraph { projection: string; turn: Turn; nodes: GraphNode[]; edges: GraphEdge[]; history_comparison?: boolean }
export interface SessionAggregatedGraph { projection: 'session_aggregated'; session: Session; nodes: GraphNode[]; edges: GraphEdge[] }
export type AggregatedProjection = AggregatedGraph | SessionAggregatedGraph

export interface Payload { content: string; media_type: string; redaction_count: number; original_size: number; truncated: number; serialization_error: number }
export interface SpanDetail extends ExpandedNode {
  trace_id: string
  turn_id: string
  session_id: string
  input: Payload | null
  output: Payload | null
  predecessors: Array<{ predecessor_span_id: string; relation: string }>
  links: unknown[]
  resource: Record<string, unknown>
  instrumentation_scope: Record<string, unknown>
  error_message: string | null
  error_stack: string | null
}

export interface LogEntry {
  id: string
  timestamp: string
  level: string
  logger_name: string
  message: string
  fields: Record<string, unknown>
  exception: string | null
  source: string
}
