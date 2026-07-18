import { useState } from 'react'
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { AlertTriangle, Database, Trash2 } from 'lucide-react'
import { api } from '../api'
import { dateTime, size } from '../utils'

interface StorageStatus {
  type: string; path: string; size_bytes: number; fts_tokenizer: string | null
  counts: Record<string, number>; oldest_at: string | null; newest_at: string | null
  retention: { max_age_days: number; max_storage: number; keep_pinned: boolean; cleanup_target_ratio: number }
  last_cleanup: { ran_at: string; deleted_count: number } | null
}

export function SettingsPage({ onChanged }: { onChanged: () => void }) {
  const client = useQueryClient()
  const [confirmClear, setConfirmClear] = useState(false)
  const status = useQuery({ queryKey: ['storage'], queryFn: () => api<StorageStatus>('/api/storage/status') })
  const cleanup = useMutation({ mutationFn: () => api('/api/storage/cleanup', { method: 'POST', body: '{}' }), onSuccess: () => { client.invalidateQueries(); onChanged() } })
  const clear = useMutation({ mutationFn: () => api('/api/storage/all', { method: 'DELETE' }), onSuccess: () => { setConfirmClear(false); client.invalidateQueries(); onChanged() } })
  const data = status.data
  return <section className="settings-page">
    <div className="page-heading"><div><h1>本地设置与存储</h1><p>AgentTrace 只访问当前本机数据源</p></div></div>
    <div className="settings-band">
      <h2><Database size={18}/>存储状态</h2>
      <dl className="settings-grid">
        <div><dt>类型</dt><dd>{data?.type || '-'}</dd></div><div><dt>占用空间</dt><dd>{size(data?.size_bytes || 0)}</dd></div>
        <div><dt>Session</dt><dd>{data?.counts.sessions ?? '-'}</dd></div><div><dt>Turn</dt><dd>{data?.counts.turns ?? '-'}</dd></div>
        <div><dt>Span</dt><dd>{data?.counts.spans ?? '-'}</dd></div><div><dt>Log</dt><dd>{data?.counts.logs ?? '-'}</dd></div>
        <div><dt>最早数据</dt><dd>{dateTime(data?.oldest_at)}</dd></div><div><dt>最近数据</dt><dd>{dateTime(data?.newest_at)}</dd></div>
        <div className="wide"><dt>数据库路径</dt><dd className="mono">{data?.path || '-'}</dd></div>
      </dl>
    </div>
    <div className="settings-band">
      <h2>保留策略</h2>
      <p>超过 {data?.retention.max_age_days ?? 30} 天或 {size(data?.retention.max_storage || 2 * 1024 ** 3)} 时触发，固定会话不会自动清理。容量清理目标为 {(data?.retention.cleanup_target_ratio || .8) * 100}% 。</p>
      <p className="secondary">最近清理：{data?.last_cleanup ? `${dateTime(data.last_cleanup.ran_at)}，删除 ${data.last_cleanup.deleted_count} 个会话` : '尚未执行'}</p>
      <button onClick={() => cleanup.mutate()} disabled={cleanup.isPending}>{cleanup.isPending ? '清理中...' : '立即执行清理'}</button>
    </div>
    <div className="settings-band danger-zone">
      <h2><AlertTriangle size={18}/>数据维护</h2>
      <p>清空会删除当前 SQLite 数据源中的所有 Session、Turn、Span、Payload、日志和搜索索引，操作无法撤销。</p>
      {!confirmClear ? <button className="danger-button" onClick={() => setConfirmClear(true)}><Trash2 size={15}/>清空全部数据</button> : <div className="confirm-row"><strong>确认清空全部本地数据？</strong><button onClick={() => setConfirmClear(false)}>取消</button><button className="danger-button" disabled={clear.isPending} onClick={() => clear.mutate()}>确认清空</button></div>}
    </div>
  </section>
}

