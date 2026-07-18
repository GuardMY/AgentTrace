import type { Status } from './types'

export const STATUS_LABEL: Record<string, string> = {
  success: '成功', ok: '成功', partial_error: '部分失败', error: '失败',
  incomplete: '不完整', cancelled: '已取消', unset: '进行中',
}

export function StatusBadge({ status }: { status: Status }) {
  return <span className={`status status-${status}`}>{STATUS_LABEL[status] || status}</span>
}

export function duration(ns?: number | null): string {
  if (!ns) return '0 ms'
  if (ns < 1_000_000) return `${(ns / 1_000).toFixed(1)} us`
  if (ns < 1_000_000_000) return `${(ns / 1_000_000).toFixed(1)} ms`
  return `${(ns / 1_000_000_000).toFixed(2)} s`
}

export function shortId(id?: string | null, length = 8): string { return id ? `${id.slice(0, length)}...` : '-' }
export function dateTime(value?: string | null): string { return value ? new Date(value).toLocaleString('zh-CN', { hour12: false }) : '-' }
export function size(value: number): string {
  if (value < 1024) return `${value} B`
  if (value < 1024 ** 2) return `${(value / 1024).toFixed(1)} KB`
  if (value < 1024 ** 3) return `${(value / 1024 ** 2).toFixed(1)} MB`
  return `${(value / 1024 ** 3).toFixed(2)} GB`
}

export function JsonView({ value }: { value: unknown }) {
  return <pre className="json-view">{JSON.stringify(value, null, 2)}</pre>
}

