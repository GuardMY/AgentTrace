import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Copy, Filter, Pin, PinOff, Search } from 'lucide-react'
import { api, queryString } from '../api'
import type { Session } from '../types'
import { dateTime, duration, shortId, StatusBadge } from '../utils'

export function SessionList({ projectId, onOpen }: { projectId: string; onOpen: (id: string) => void }) {
  const client = useQueryClient()
  const [query, setQuery] = useState('')
  const [status, setStatus] = useState('')
  const [errorsOnly, setErrorsOnly] = useState(false)
  const [pinnedOnly, setPinnedOnly] = useState(false)
  const sessions = useQuery({
    queryKey: ['sessions', projectId, query, status, errorsOnly, pinnedOnly], enabled: !!projectId,
    queryFn: () => api<{ items: Session[]; next_cursor: string | null }>(`/api/projects/${projectId}/sessions${queryString({ query, status, contains_error: errorsOnly || null, pinned: pinnedOnly || null })}`),
  })
  const pin = useMutation({
    mutationFn: ({ id, pinned }: { id: string; pinned: boolean }) => api(`/api/sessions/${id}/pin`, { method: 'PATCH', body: JSON.stringify({ pinned }) }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['sessions'] }),
  })

  return <section className="sessions-page">
    <div className="page-heading">
      <div><h1>会话</h1><p>按最近活动查看已完成并持久化的 Agent 调用链</p></div>
      <span className="count-label">{sessions.data?.items.length || 0} 个会话</span>
    </div>
    <div className="filterbar">
      <label className="filter-search"><Search size={15}/><input placeholder="搜索标题或 Session ID" value={query} onChange={e => setQuery(e.target.value)}/></label>
      <select value={status} onChange={e => setStatus(e.target.value)} aria-label="状态筛选">
        <option value="">全部状态</option><option value="success">成功</option><option value="partial_error">部分失败</option><option value="error">失败</option><option value="incomplete">不完整</option>
      </select>
      <label className="check-filter"><input type="checkbox" checked={errorsOnly} onChange={e => setErrorsOnly(e.target.checked)}/> 包含错误</label>
      <label className="check-filter"><input type="checkbox" checked={pinnedOnly} onChange={e => setPinnedOnly(e.target.checked)}/> 已固定</label>
      <span className="filter-spacer"/><Filter size={15} className="muted-icon"/>
    </div>
    <div className="table-wrap">
      <table className="sessions-table">
        <thead><tr><th>会话</th><th>Session ID</th><th>开始时间</th><th>最近活动</th><th>Turn</th><th>Span</th><th>状态</th><th>错误</th><th>耗时</th><th aria-label="固定"/></tr></thead>
        <tbody>
          {sessions.data?.items.map(session => <tr key={session.id} onClick={() => onOpen(session.id)}>
            <td><strong className="session-title">{session.title || '未命名会话'}</strong></td>
            <td><span className="id-cell">{shortId(session.id, 12)}<button className="inline-icon" title="复制 Session ID" onClick={event => { event.stopPropagation(); navigator.clipboard.writeText(session.id) }}><Copy size={13}/></button></span></td>
            <td>{dateTime(session.started_at)}</td><td>{dateTime(session.ended_at)}</td>
            <td className="numeric">{session.turn_count}</td><td className="numeric">{session.span_count}</td>
            <td><StatusBadge status={session.status}/></td>
            <td className={session.error_count ? 'danger-text numeric' : 'numeric'}>{session.error_count}</td>
            <td>{duration(session.ended_at ? Math.max(0, new Date(session.ended_at).getTime() - new Date(session.started_at).getTime()) * 1e6 : 0)}</td>
            <td><button className={`inline-icon ${session.pinned ? 'pinned' : ''}`} title={session.pinned ? '取消固定' : '固定会话'} onClick={event => { event.stopPropagation(); pin.mutate({ id: session.id, pinned: !session.pinned }) }}>{session.pinned ? <PinOff size={15}/> : <Pin size={15}/>}</button></td>
          </tr>)}
        </tbody>
      </table>
      {sessions.isLoading && <div className="table-empty">正在读取会话...</div>}
      {sessions.isError && <div className="table-empty error-text">{(sessions.error as Error).message}</div>}
      {!sessions.isLoading && sessions.data?.items.length === 0 && <div className="table-empty">当前筛选下没有会话</div>}
    </div>
  </section>
}

