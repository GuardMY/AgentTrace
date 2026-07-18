import { useEffect, useMemo, useState } from 'react'
import { useQuery, useQueryClient } from '@tanstack/react-query'
import { Database, RefreshCw, Search, Settings, X } from 'lucide-react'
import { api, queryString } from './api'
import type { Project } from './types'
import { SessionList } from './components/SessionList'
import { Workbench } from './components/Workbench'
import { SettingsPage } from './components/SettingsPage'
import { shortId, size } from './utils'

interface StorageStatus { type: string; size_bytes: number }
interface SearchItem { session_id: string; turn_id: string; span_id: string; hit_type: string; snippet: string; name: string; kind: string; status: string }

function useUrlState() {
  const [revision, setRevision] = useState(0)
  useEffect(() => { const listener = () => setRevision(v => v + 1); addEventListener('popstate', listener); return () => removeEventListener('popstate', listener) }, [])
  const params = useMemo(() => new URLSearchParams(location.search), [revision])
  const navigate = (updates: Record<string, string | null>, replace = false) => {
    const next = new URLSearchParams(location.search)
    Object.entries(updates).forEach(([key, value]) => value === null ? next.delete(key) : next.set(key, value))
    const url = `${location.pathname}?${next.toString()}`
    history[replace ? 'replaceState' : 'pushState']({}, '', url)
    setRevision(v => v + 1)
  }
  return { params, navigate }
}

export function App() {
  const { params, navigate } = useUrlState()
  const queryClient = useQueryClient()
  const projects = useQuery({ queryKey: ['projects'], queryFn: () => api<{ items: Project[] }>('/api/projects') })
  const storage = useQuery({ queryKey: ['storage'], queryFn: () => api<StorageStatus>('/api/storage/status') })
  const selectedProjectId = params.get('project') || localStorage.getItem('agenttrace.project') || projects.data?.items[0]?.id || ''
  const page = params.get('view') || (params.get('session') ? 'workbench' : 'sessions')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchText, setSearchText] = useState('')
  const search = useQuery({
    queryKey: ['search', selectedProjectId, searchText], enabled: searchOpen && !!selectedProjectId && searchText.trim().length > 0,
    queryFn: () => api<{ items: SearchItem[] }>(`/api/search${queryString({ project_id: selectedProjectId, query: searchText })}`),
  })

  useEffect(() => {
    if (!params.get('project') && selectedProjectId) navigate({ project: selectedProjectId }, true)
    if (selectedProjectId) localStorage.setItem('agenttrace.project', selectedProjectId)
  }, [selectedProjectId])

  const refresh = () => queryClient.invalidateQueries()
  const openSession = (sessionId: string, turnId?: string, spanId?: string) => navigate({ view: 'workbench', session: sessionId, turn: turnId || 'all', selected_span: spanId || null })

  if (projects.isError) return <div className="fatal-state"><Database size={32}/><h1>无法读取 AgentTrace 数据</h1><p>{(projects.error as Error).message}</p><button onClick={refresh}>重试</button></div>

  return <div className="app-shell">
    <header className="topbar">
      <button className="brand" onClick={() => navigate({ view: 'sessions', session: null, turn: null, selected_span: null })}>AgentTrace</button>
      <select className="project-select" aria-label="项目" value={selectedProjectId} onChange={e => navigate({ project: e.target.value, view: 'sessions', session: null, turn: null, selected_span: null })}>
        {projects.data?.items.map(project => <option key={project.id} value={project.id}>{project.display_name}</option>)}
      </select>
      <button className="search-trigger" onClick={() => setSearchOpen(true)}><Search size={16}/><span>搜索输入、输出、日志和异常</span></button>
      <div className="topbar-spacer" />
      <span className="storage-summary"><Database size={15}/>{storage.data?.type || 'sqlite'} · {size(storage.data?.size_bytes || 0)}</span>
      <button className="icon-btn" title="刷新" onClick={refresh}><RefreshCw size={17}/></button>
      <button className={`icon-btn ${page === 'settings' ? 'active' : ''}`} title="设置" onClick={() => navigate({ view: 'settings', session: null })}><Settings size={18}/></button>
    </header>

    <main className="main-area">
      {page === 'settings' ? <SettingsPage onChanged={refresh}/> : page === 'workbench' && params.get('session')
        ? <Workbench projectId={selectedProjectId} sessionId={params.get('session')!} turnParam={params.get('turn') || 'all'} selectedSpanParam={params.get('selected_span')} detailTabParam={params.get('detail_tab') || 'overview'} navigate={navigate}/>
        : <SessionList projectId={selectedProjectId} onOpen={openSession}/>
      }
    </main>

    {searchOpen && <div className="modal-backdrop" onMouseDown={() => setSearchOpen(false)}>
      <section className="search-modal" onMouseDown={event => event.stopPropagation()}>
        <div className="search-input-row"><Search size={18}/><input autoFocus placeholder="搜索脱敏后的完整内容" value={searchText} onChange={e => setSearchText(e.target.value)}/><button className="icon-btn" onClick={() => setSearchOpen(false)}><X size={17}/></button></div>
        <div className="search-results">
          {!searchText && <div className="empty-compact">输入关键词开始搜索</div>}
          {search.isFetching && <div className="empty-compact">正在搜索...</div>}
          {search.data?.items.map((item, index) => <button className="search-result" key={`${item.span_id}-${index}`} onClick={() => { openSession(item.session_id, item.turn_id, item.span_id); setSearchOpen(false) }}>
            <span className="hit-type">{item.hit_type}</span><strong>{item.name || shortId(item.span_id)}</strong><p>{item.snippet}</p><small>{item.kind} · {shortId(item.session_id)}</small>
          </button>)}
          {searchText && !search.isFetching && search.data?.items.length === 0 && <div className="empty-compact">没有找到匹配内容</div>}
        </div>
      </section>
    </div>}
  </div>
}
