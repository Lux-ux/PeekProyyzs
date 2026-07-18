import {
  CheckCircle2,
  ChevronDown,
  CircleAlert,
  Download,
  FileAudio,
  FolderOpen,
  History,
  Link2,
  ListMusic,
  LoaderCircle,
  MoreHorizontal,
  Music2,
  Pause,
  Play,
  RefreshCw,
  RotateCcw,
  Search,
  Settings,
  SkipForward,
  SlidersHorizontal,
  Trash2,
  Upload,
  X
} from 'lucide-react'
import { useEffect, useState, type FormEvent, type JSX, type ReactNode } from 'react'
import type {
  AudioQuality,
  DownloadGroup,
  DownloadStatus,
  DownloadTask,
  MusicTrack,
  Playlist,
  PlaylistSummary,
  SaveMode,
  SourceRecord
} from '../../shared/contracts.js'
import type { AppState, IpcResult, LinkResolution } from '../../shared/ipc.js'
import type { AppSettings } from '../../storage/database.js'
import './app.css'

type PageId = 'search' | 'link' | 'queue' | 'history' | 'sources' | 'settings'
type PlatformId = 'wy' | 'tx' | 'kw' | 'kg' | 'mg'

const navigationItems = [
  { id: 'search' as const, label: '搜索音乐', icon: Search },
  { id: 'link' as const, label: '链接导入', icon: Link2 },
  { id: 'queue' as const, label: '下载队列', icon: Download },
  { id: 'history' as const, label: '下载历史', icon: History },
  { id: 'sources' as const, label: '音源管理', icon: Music2 },
  { id: 'settings' as const, label: '设置', icon: Settings }
]

const platforms: Array<{ id: PlatformId; label: string }> = [
  { id: 'wy', label: '网易云' },
  { id: 'tx', label: 'QQ 音乐' },
  { id: 'kw', label: '酷我' },
  { id: 'kg', label: '酷狗' },
  { id: 'mg', label: '咪咕' }
]

const qualityLabels: Record<AudioQuality, string> = {
  '128k': '128K',
  '192k': '192K',
  '320k': '320K',
  flac: 'FLAC',
  flac24bit: '24bit FLAC',
  wav: 'WAV',
  hires: 'Hi-Res'
}

const statusLabels: Record<DownloadStatus, string> = {
  queued: '等待中',
  resolving: '解析中',
  downloading: '下载中',
  paused: '已暂停',
  verifying: '校验中',
  completed: '已完成',
  failed: '失败',
  cancelled: '已取消',
  skipped: '已跳过'
}

interface DownloadDialogState {
  mode: 'single' | 'batch'
  tracks: MusicTrack[]
  quality: AudioQuality
  saveMode: SaveMode
  targetDirectory: string
}

export function App(): JSX.Element {
  const api = window.peekProDownloader
  const [page, setPage] = useState<PageId>('search')
  const [appState, setAppState] = useState<AppState | null>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [downloadDialog, setDownloadDialog] = useState<DownloadDialogState | null>(null)

  useEffect(() => {
    let active = true
    void api.getAppState().then((result) => {
      if (!active) return
      if (result.ok) setAppState(result.data)
      else setError(result.error.message)
    })
    const unsubscribe = api.onQueueChanged((groups) => {
      setAppState((current) => current ? {
        ...current,
        groups,
        history: mergeDownloadGroups(current.history, groups)
      } : current)
    })
    return () => {
      active = false
      unsubscribe()
    }
  }, [api])

  const runAction = async <T,>(promise: Promise<IpcResult<T>>, onSuccess: (data: T) => void): Promise<void> => {
    setError(null)
    try {
      const result = await promise
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      onSuccess(result.data)
    } catch (actionError) {
      setError(actionError instanceof Error ? actionError.message : '操作失败，请稍后重试')
    }
  }

  const openDownloadDialog = (tracks: MusicTrack[], mode: 'single' | 'batch'): void => {
    const commonQuality = chooseDefaultQuality(tracks)
    setDownloadDialog({
      mode,
      tracks,
      quality: commonQuality,
      saveMode: 'audio',
      targetDirectory: appState?.settings.batchDirectory ?? ''
    })
  }

  const submitDownload = async (): Promise<void> => {
    if (!downloadDialog) return
    if (downloadDialog.mode === 'single' && !downloadDialog.targetDirectory.trim()) {
      setError('单曲下载需要先选择保存目录')
      return
    }
    const input = downloadDialog.mode === 'batch'
      ? {
          mode: 'batch' as const,
          quality: downloadDialog.quality,
          saveMode: 'audio' as const,
          tracks: downloadDialog.tracks
        }
      : {
          mode: 'single' as const,
          quality: downloadDialog.quality,
          saveMode: downloadDialog.saveMode,
          targetDirectory: downloadDialog.targetDirectory,
          tracks: [downloadDialog.tracks[0]] as [MusicTrack]
        }
    await runAction(api.createDownloadTasks(input), (group) => {
      setAppState((current) => current ? { ...current, groups: [...current.groups, group] } : current)
      setDownloadDialog(null)
      setNotice(`已加入下载队列：${group.title}`)
      setPage('queue')
    })
  }

  if (!appState) {
    return (
      <div className="boot-screen" role="status">
        <LoaderCircle className="spin" aria-hidden="true" />
        <span>正在加载下载助手...</span>
        {error && <p className="error-text">{error}</p>}
      </div>
    )
  }

  const activeTasks = appState.groups.flatMap((group) => group.tasks).filter(isActiveTask).length

  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark" aria-hidden="true">P</span>
          <h1>Peek 下载助手</h1>
        </div>
        <nav aria-label="主要导航" className="nav-list">
          {navigationItems.map((item) => {
            const Icon = item.icon
            return (
              <button
                className={page === item.id ? 'nav-item active' : 'nav-item'}
                key={item.id}
                type="button"
                onClick={() => setPage(item.id)}
                aria-current={page === item.id ? 'page' : undefined}
              >
                <Icon size={17} aria-hidden="true" />
                <span>{item.label}</span>
                {item.id === 'queue' && activeTasks > 0 && <span className="nav-badge">{activeTasks}</span>}
              </button>
            )
          })}
        </nav>
        <div className="sidebar-status">
          <span>并发下载：{appState.settings.concurrency} 首</span>
          <span className="network-ok"><span aria-hidden="true" /> 音源服务已就绪</span>
        </div>
      </aside>

      <main className="workspace">
        {notice && (
          <div className="notice success" role="status">
            <CheckCircle2 size={16} aria-hidden="true" />
            <span>{notice}</span>
            <button type="button" className="icon-button" title="关闭提示" onClick={() => setNotice(null)}><X size={15} /></button>
          </div>
        )}
        {error && (
          <div className="notice error" role="alert">
            <CircleAlert size={16} aria-hidden="true" />
            <span>{error}</span>
            <button type="button" className="icon-button" title="关闭错误" onClick={() => setError(null)}><X size={15} /></button>
          </div>
        )}

        {page === 'search' && <SearchPage api={api} onDownload={openDownloadDialog} setError={setError} />}
        {page === 'link' && <LinkPage api={api} onDownload={openDownloadDialog} setError={setError} />}
        {page === 'queue' && (
          <QueuePage
            groups={appState.groups}
            concurrency={appState.settings.concurrency}
            api={api}
            onGroupsChange={(groups) => setAppState({ ...appState, groups })}
            setError={setError}
          />
        )}
        {page === 'history' && <HistoryPage groups={appState.history} api={api} setError={setError} />}
        {page === 'sources' && (
          <SourcesPage
            sources={appState.sources}
            api={api}
            onSourcesChange={(sources) => setAppState({ ...appState, sources })}
            setError={setError}
            setNotice={setNotice}
          />
        )}
        {page === 'settings' && (
          <SettingsPage
            settings={appState.settings}
            api={api}
            onSettingsChange={(settings) => setAppState({ ...appState, settings })}
            setError={setError}
            setNotice={setNotice}
          />
        )}
      </main>

      {downloadDialog && (
        <DownloadDialog
          state={downloadDialog}
          onChange={setDownloadDialog}
          onClose={() => setDownloadDialog(null)}
          onSubmit={() => void submitDownload()}
          chooseDirectory={() => void runAction(api.chooseDirectory(), (directory) => {
            if (directory) setDownloadDialog((current) => current ? { ...current, targetDirectory: directory } : current)
          })}
        />
      )}
    </div>
  )
}

interface SearchPageProps {
  api: typeof window.peekProDownloader
  onDownload: (tracks: MusicTrack[], mode: 'single' | 'batch') => void
  setError: (message: string | null) => void
}

function SearchPage({ api, onDownload, setError }: SearchPageProps): JSX.Element {
  const [keyword, setKeyword] = useState('')
  const [selectedPlatforms, setSelectedPlatforms] = useState<PlatformId[]>(platforms.map((item) => item.id))
  const [tracks, setTracks] = useState<MusicTrack[]>([])
  const [playlists, setPlaylists] = useState<PlaylistSummary[]>([])
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [resultType, setResultType] = useState<'tracks' | 'playlists'>('tracks')
  const [openedPlaylist, setOpenedPlaylist] = useState<Playlist | null>(null)
  const [playlistSelectedIds, setPlaylistSelectedIds] = useState<string[]>([])
  const [playlistLoading, setPlaylistLoading] = useState(false)
  const [loading, setLoading] = useState(false)
  const [searched, setSearched] = useState(false)

  const selectedTracks = tracks.filter((track) => selectedIds.includes(trackKey(track)))

  const searchMusic = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!keyword.trim()) {
      setError('请输入歌曲名或歌手')
      return
    }
    if (selectedPlatforms.length === 0) {
      setError('至少选择一个音乐平台')
      return
    }
    setLoading(true)
    setError(null)
    setTracks([])
    setPlaylists([])
    setSelectedIds([])
    setOpenedPlaylist(null)
    setPlaylistSelectedIds([])
    setSearched(false)
    try {
      const input = { keyword: keyword.trim(), platforms: selectedPlatforms }
      const [trackResult, playlistResult] = await Promise.all([
        api.searchMusic(input),
        api.searchPlaylists(input)
      ])
      const nextTracks = trackResult.ok ? trackResult.data : []
      const nextPlaylists = playlistResult.ok ? playlistResult.data : []
      setTracks(nextTracks)
      setPlaylists(nextPlaylists)
      setResultType(nextTracks.length === 0 && nextPlaylists.length > 0 ? 'playlists' : 'tracks')
      if (!trackResult.ok) setError(trackResult.error.message)
      else if (!playlistResult.ok) setError(playlistResult.error.message)
    } catch (searchError) {
      setError(searchError instanceof Error ? searchError.message : '搜索失败，请稍后重试')
    } finally {
      setLoading(false)
      setSearched(true)
    }
  }

  const openPlaylist = async (playlist: PlaylistSummary): Promise<void> => {
    setPlaylistLoading(true)
    setError(null)
    setOpenedPlaylist(null)
    setPlaylistSelectedIds([])
    try {
      const result = await api.getPlaylist({ platform: playlist.source as PlatformId, id: playlist.id })
      if (!result.ok) return setError(result.error.message)
      setOpenedPlaylist(result.data)
      setPlaylistSelectedIds(result.data.tracks.map(trackKey))
    } catch (playlistError) {
      setError(playlistError instanceof Error ? playlistError.message : '歌单读取失败，请稍后重试')
    } finally {
      setPlaylistLoading(false)
    }
  }

  const selectedPlaylistTracks = openedPlaylist?.tracks.filter((track) => playlistSelectedIds.includes(trackKey(track))) ?? []
  const hasResults = tracks.length > 0 || playlists.length > 0

  return (
    <PageFrame title="搜索音乐" subtitle="聚合搜索已启用平台，下载时自动选择匹配音质的最快音源。">
      <form className="search-panel" onSubmit={(event) => void searchMusic(event)}>
        <div className="search-row">
          <label className="search-field">
            <Search size={18} aria-hidden="true" />
            <span className="sr-only">歌曲或歌手</span>
            <input
              type="search"
              aria-label="歌曲或歌手"
              value={keyword}
              onChange={(event) => setKeyword(event.target.value)}
              placeholder="输入歌曲名、歌手或专辑"
            />
          </label>
          <button className="button primary" type="submit" disabled={loading}>
            {loading ? <LoaderCircle className="spin" size={16} /> : <Search size={16} />}
            搜索
          </button>
        </div>
        <fieldset className="platform-filter">
          <legend>搜索平台</legend>
          {platforms.map((platform) => (
            <label key={platform.id} className="check-control">
              <input
                type="checkbox"
                checked={selectedPlatforms.includes(platform.id)}
                onChange={(event) => setSelectedPlatforms((current) =>
                  event.target.checked ? [...current, platform.id] : current.filter((id) => id !== platform.id)
                )}
              />
              {platform.label}
            </label>
          ))}
        </fieldset>
      </form>

      {hasResults ? (
        <section className="result-section" aria-label="搜索结果">
          <div className="segmented result-type-tabs" aria-label="搜索结果类型">
            <button type="button" className={resultType === 'tracks' ? 'selected' : ''} onClick={() => setResultType('tracks')}>歌曲 {tracks.length}</button>
            <button type="button" className={resultType === 'playlists' ? 'selected' : ''} onClick={() => setResultType('playlists')}>歌单 {playlists.length}</button>
          </div>
          {resultType === 'tracks' ? <>
            <div className="section-toolbar">
              <div>
                <strong>歌曲结果</strong>
                <span>{tracks.length} 首歌曲</span>
              </div>
              <button
                type="button"
                className="button primary"
                disabled={selectedTracks.length === 0}
                onClick={() => onDownload(selectedTracks, 'batch')}
              >
                <Download size={16} /> 批量下载 {selectedTracks.length} 首
              </button>
            </div>
            {tracks.length > 0 ? <div className="data-table search-table">
              <div className="table-head search-grid">
                <span><input aria-label="选择全部歌曲" type="checkbox" checked={selectedIds.length === tracks.length} onChange={(event) => setSelectedIds(event.target.checked ? tracks.map(trackKey) : [])} /></span>
                <span>歌曲</span><span>平台</span><span>专辑</span><span>音质</span><span>时长</span><span>操作</span>
              </div>
              {tracks.map((track) => {
                const key = trackKey(track)
                return (
                  <div className="table-row search-grid" key={key}>
                    <span><input aria-label={`选择 ${track.name}`} type="checkbox" checked={selectedIds.includes(key)} onChange={(event) => setSelectedIds((current) => event.target.checked ? [...current, key] : current.filter((id) => id !== key))} /></span>
                    <span className="track-cell"><strong>{track.name}</strong><small>{track.artist}</small></span>
                    <span>{platformName(track.source)}</span>
                    <span className="ellipsis" title={track.album}>{track.album ?? '未知专辑'}</span>
                    <span>{track.qualities.map((quality) => qualityLabels[quality]).join(' / ')}</span>
                    <span>{formatDuration(track.durationSeconds)}</span>
                    <span><button className="text-button" type="button" onClick={() => onDownload([track], 'single')}><Download size={15} /> 下载</button></span>
                  </div>
                )
              })}
            </div> : <EmptyState icon={ListMusic} title="没有歌曲结果" description="可以切换到歌单标签查看匹配的歌单。" />}
          </> : <>
            <div className="section-toolbar">
              <div><strong>歌单结果</strong><span>{playlists.length} 个歌单</span></div>
              {playlistLoading && <span className="loading-label"><LoaderCircle className="spin" size={15} /> 正在读取歌单</span>}
            </div>
            {playlists.length > 0 ? <div className="data-table playlist-search-table">
              <div className="table-head playlist-search-grid"><span>歌单</span><span>平台</span><span>歌曲数</span><span>操作</span></div>
              {playlists.map((playlist) => <div className="table-row playlist-search-grid" key={`${playlist.source}:${playlist.id}`}>
                <span className="track-cell"><strong>{playlist.name}</strong><small>{playlist.author ?? '未知创建者'}</small></span>
                <span>{platformName(playlist.source)}</span>
                <span>{playlist.trackCount ?? '未知'}</span>
                <span><button className="text-button" type="button" aria-label={`打开 ${playlist.name}`} onClick={() => void openPlaylist(playlist)}><ListMusic size={15} /> 打开</button></span>
              </div>)}
            </div> : <EmptyState icon={ListMusic} title="没有歌单结果" description="可以切换到歌曲标签查看匹配的歌曲。" />}
            {openedPlaylist && <section className="resolved-block search-playlist-detail">
              <div className="section-toolbar">
                <div><strong>{openedPlaylist.name}</strong><span>{selectedPlaylistTracks.length} / {openedPlaylist.tracks.length} 首已选择</span></div>
                <button className="button primary" type="button" disabled={selectedPlaylistTracks.length === 0} onClick={() => onDownload(selectedPlaylistTracks, 'batch')}><Download size={16} /> 批量下载 {selectedPlaylistTracks.length} 首</button>
              </div>
              <PlaylistTrackSelector tracks={openedPlaylist.tracks} selectedIds={playlistSelectedIds} onChange={setPlaylistSelectedIds} />
            </section>}
          </>}
        </section>
      ) : (
        <EmptyState
          icon={ListMusic}
          title={searched ? '没有找到匹配歌曲或歌单' : '搜索你想保存的音乐'}
          description={searched ? '换一个关键词或调整搜索平台后再试。' : '支持网易云、QQ 音乐、酷我、酷狗和咪咕。'}
        />
      )}
    </PageFrame>
  )
}

function LinkPage({ api, onDownload, setError }: SearchPageProps): JSX.Element {
  const [link, setLink] = useState('')
  const [resolution, setResolution] = useState<LinkResolution | null>(null)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [loading, setLoading] = useState(false)

  const parseLink = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    if (!link.trim()) {
      setError('请粘贴歌曲或歌单链接')
      return
    }
    setLoading(true)
    setError(null)
    setResolution(null)
    setSelectedIds([])
    try {
      const result = await api.parseLink({ link: link.trim() })
      if (!result.ok) {
        setError(result.error.message)
        return
      }
      setResolution(result.data)
      const resolvedTracks = result.data.resourceType === 'song'
        ? [result.data.track]
        : result.data.playlist.tracks
      setSelectedIds(resolvedTracks.map(trackKey))
    } catch (parseError) {
      setError(parseError instanceof Error ? parseError.message : '链接解析失败，请稍后重试')
    } finally {
      setLoading(false)
    }
  }

  const tracks = resolution?.resourceType === 'song' ? [resolution.track] : resolution?.playlist.tracks ?? []
  const selectedTracks = tracks.filter((track) => selectedIds.includes(trackKey(track)))

  return (
    <PageFrame title="链接导入" subtitle="粘贴受支持平台的歌曲或歌单链接，解析后再确认下载。">
      <form className="link-form" onSubmit={(event) => void parseLink(event)}>
        <label>
          <span>歌曲或歌单链接</span>
          <div className="input-action-row">
            <input type="url" value={link} onChange={(event) => setLink(event.target.value)} placeholder="https://..." />
            <button className="button primary" type="submit" disabled={loading}>{loading ? <LoaderCircle className="spin" size={16} /> : <Link2 size={16} />} 解析链接</button>
          </div>
        </label>
      </form>
      {resolution ? (
        <section className="resolved-block">
          <div className="section-toolbar">
            <div>
              <strong>{resolution.resourceType === 'song' ? resolution.track.name : resolution.playlist.name}</strong>
              <span>{resolution.resourceType === 'song' ? `${resolution.track.artist} · 单曲` : `${selectedTracks.length} / ${tracks.length} 首已选择 · 歌单`}</span>
            </div>
            <button className="button primary" type="button" onClick={() => onDownload(selectedTracks, resolution.resourceType === 'song' ? 'single' : 'batch')} disabled={selectedTracks.length === 0}>
              <Download size={16} /> {resolution.resourceType === 'song' ? '下载单曲' : `批量下载 ${selectedTracks.length} 首`}
            </button>
          </div>
          {resolution.resourceType === 'song'
            ? <TrackPreview tracks={tracks} />
            : <PlaylistTrackSelector tracks={tracks} selectedIds={selectedIds} onChange={setSelectedIds} />}
        </section>
      ) : <EmptyState icon={Link2} title="等待解析链接" description="解析过程只读取公开歌曲或歌单信息，不读取 PeekPro 账号数据。" />}
    </PageFrame>
  )
}

interface QueuePageProps {
  groups: DownloadGroup[]
  concurrency: number
  api: typeof window.peekProDownloader
  onGroupsChange: (groups: DownloadGroup[]) => void
  setError: (message: string | null) => void
}

function QueuePage({ groups, concurrency, api, onGroupsChange, setError }: QueuePageProps): JSX.Element {
  const [filter, setFilter] = useState<'all' | 'active' | 'queued' | 'failed'>('all')
  const allTasks = groups.flatMap((group) => group.tasks)
  const filteredGroups = groups.map((group) => ({ ...group, tasks: group.tasks.filter((task) => matchesQueueFilter(task, filter)) })).filter((group) => group.tasks.length > 0)

  const applyQueueAction = async (promise: Promise<IpcResult<DownloadGroup[]>>): Promise<void> => {
    const result = await promise
    if (result.ok) onGroupsChange(result.data)
    else setError(result.error.message)
  }

  return (
    <PageFrame title="下载队列" subtitle={`${allTasks.filter(isActiveTask).length} 个进行中 · ${allTasks.filter((task) => task.status === 'queued').length} 个等待 · ${allTasks.filter((task) => task.status === 'failed').length} 个失败`}>
      <div className="queue-toolbar">
        <div className="segmented" aria-label="队列筛选">
          {([
            ['all', `全部 ${allTasks.length}`],
            ['active', `进行中 ${allTasks.filter(isActiveTask).length}`],
            ['queued', `等待 ${allTasks.filter((task) => task.status === 'queued').length}`],
            ['failed', `失败 ${allTasks.filter((task) => task.status === 'failed').length}`]
          ] as const).map(([id, label]) => <button type="button" key={id} className={filter === id ? 'selected' : ''} onClick={() => setFilter(id)}>{label}</button>)}
        </div>
        <span className="concurrency-label"><SlidersHorizontal size={15} /> 同时下载 <strong>{concurrency}</strong> 首</span>
      </div>
      {filteredGroups.length > 0 ? filteredGroups.map((group) => (
        <section className="queue-group" key={group.id}>
          <header className="group-header">
            <div><strong>{group.title}</strong><span>{group.mode === 'batch' ? '批量任务' : '单曲任务'} · 完成 {group.tasks.filter(isFinishedTask).length} / {group.tasks.length}</span></div>
            {group.tasks.some((task) => task.status === 'failed') && <button className="button secondary small" type="button" onClick={() => void applyQueueAction(api.retryFailed({ groupId: group.id }))}><RefreshCw size={14} /> 重试失败项</button>}
          </header>
          <div className="table-head queue-grid"><span>歌曲</span><span>状态</span><span>进度</span><span>操作</span></div>
          {group.tasks.map((task) => <QueueTaskRow key={task.id} task={task} api={api} applyQueueAction={applyQueueAction} />)}
        </section>
      )) : <EmptyState icon={Download} title="当前没有队列任务" description="从搜索或链接导入页面选择歌曲后，任务会显示在这里。" />}
    </PageFrame>
  )
}

function QueueTaskRow({ task, api, applyQueueAction }: { task: DownloadTask; api: typeof window.peekProDownloader; applyQueueAction: (promise: Promise<IpcResult<DownloadGroup[]>>) => Promise<void> }): JSX.Element {
  const progress = task.totalBytes && task.totalBytes > 0 ? Math.min(100, Math.round(task.receivedBytes / task.totalBytes * 100)) : 0
  const primaryAction = getPrimaryTaskAction(task)

  const executePrimary = (): void => {
    if (primaryAction === 'pause') void applyQueueAction(api.pauseTask({ taskId: task.id }))
    if (primaryAction === 'resume') void applyQueueAction(api.resumeTask({ taskId: task.id }))
    if (primaryAction === 'prioritize') void applyQueueAction(api.prioritizeTask({ taskId: task.id }))
    if (primaryAction === 'retry') void applyQueueAction(api.retryFailed({ groupId: task.groupId }))
    if (primaryAction === 'open' && task.outputPath) void api.openPath({ path: task.outputPath })
  }

  return (
    <div className={`table-row queue-grid status-${task.status}`}>
      <span className="track-cell"><strong>{task.track.name} - {task.track.artist}</strong><small>{platformName(task.track.source)} · {qualityLabels[task.quality]}</small></span>
      <span className={`status-text ${task.status}`}>{statusLabels[task.status]}</span>
      <span className="progress-cell">
        {task.status === 'downloading' || task.status === 'resolving' || task.status === 'verifying' ? (
          <><span className="progress-meta"><span>{formatBytes(task.receivedBytes)} / {formatBytes(task.totalBytes)}</span><span>{progress}%</span></span><span className="progress-track"><span style={{ width: `${progress}%` }} /></span></>
        ) : task.errorMessage ? <span className="task-error" title={task.errorMessage}>{task.errorMessage}</span>
          : task.outputPath ? <span className="ellipsis" title={task.outputPath}>{task.outputPath}</span>
            : <span>{task.status === 'queued' ? '等待自动选择音源' : statusLabels[task.status]}</span>}
      </span>
      <span className="task-actions">
        <button type="button" className={primaryAction === 'retry' ? 'button primary compact' : 'button secondary compact'} onClick={executePrimary} disabled={primaryAction === 'none'}>
          {taskActionIcon(primaryAction)} {taskActionLabel(primaryAction)}
        </button>
        <details className="more-menu">
          <summary className="button secondary compact" title="更多操作"><MoreHorizontal size={15} /> 更多</summary>
          <div className="menu-popover">
            {task.outputPath && <button type="button" onClick={() => void api.openPath({ path: task.outputPath! })}><FolderOpen size={14} /> 打开文件</button>}
            {!isFinishedTask(task) && task.status !== 'cancelled' && <button type="button" className="danger" onClick={() => void applyQueueAction(api.cancelTask({ taskId: task.id }))}><X size={14} /> 取消任务</button>}
            {task.errorMessage && <p>{task.errorMessage}</p>}
          </div>
        </details>
      </span>
    </div>
  )
}

function HistoryPage({ groups, api, setError }: { groups: DownloadGroup[]; api: typeof window.peekProDownloader; setError: (message: string | null) => void }): JSX.Element {
  const tasks = groups.flatMap((group) => group.tasks).filter(isFinishedTask)
  const openOutput = async (path: string): Promise<void> => {
    const result = await api.openPath({ path })
    if (!result.ok) setError(result.error.message)
  }
  return (
    <PageFrame title="下载历史" subtitle={`共保留 ${tasks.length} 条完成、跳过或取消记录。`}>
      {tasks.length > 0 ? <div className="data-table history-table">
        <div className="table-head history-grid"><span>歌曲</span><span>音质</span><span>结果</span><span>完成时间</span><span>文件</span></div>
        {tasks.map((task) => <div className="table-row history-grid" key={task.id}>
          <span className="track-cell"><strong>{task.track.name}</strong><small>{task.track.artist}</small></span>
          <span>{qualityLabels[task.quality]}</span><span className={`status-text ${task.status}`}>{statusLabels[task.status]}</span><span>{formatDate(task.updatedAt)}</span>
          <span>{task.outputPath ? <button className="text-button" type="button" onClick={() => void openOutput(task.outputPath!)}><FolderOpen size={15} /> 打开</button> : '无文件'}</span>
        </div>)}
      </div> : <EmptyState icon={History} title="还没有下载历史" description="完成、跳过和取消的任务会保留在这里。" />}
    </PageFrame>
  )
}

interface SourcesPageProps {
  sources: SourceRecord[]
  api: typeof window.peekProDownloader
  onSourcesChange: (sources: SourceRecord[]) => void
  setError: (message: string | null) => void
  setNotice: (message: string | null) => void
}

function SourcesPage({ sources, api, onSourcesChange, setError, setNotice }: SourcesPageProps): JSX.Element {
  const [onlineName, setOnlineName] = useState('')
  const [onlineUrl, setOnlineUrl] = useState('')
  const [showOnlineForm, setShowOnlineForm] = useState(false)
  const summaryQualities: AudioQuality[] = ['hires', 'flac24bit', 'flac', '320k', '192k', '128k']
  const qualityWinners = summaryQualities
    .map((quality) => ({ quality, source: bestSourceForQuality(sources, quality) }))
    .filter((item): item is { quality: AudioQuality; source: SourceRecord } => item.source !== null)
  const onlineSources = sources.filter((source) => source.origin === 'online')
  const lastTestedAt = sources.map((source) => source.lastTestedAt).filter((value): value is string => Boolean(value)).sort().at(-1)

  const importFile = async (origin: 'local' | 'peekpro'): Promise<void> => {
    const selected = await api.chooseSourceFile()
    if (!selected.ok) return setError(selected.error.message)
    if (!selected.data) return
    const result = await api.importSource({ origin, filePath: selected.data })
    if (!result.ok) return setError(result.error.message)
    onSourcesChange([...sources, result.data])
    setNotice(`已导入音源：${result.data.name}`)
  }

  const importOnline = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const result = await api.importSource({ origin: 'online', name: onlineName.trim(), url: onlineUrl.trim() })
    if (!result.ok) return setError(result.error.message)
    onSourcesChange([...sources, result.data])
    setOnlineName('')
    setOnlineUrl('')
    setShowOnlineForm(false)
    setNotice(`已导入在线音源：${result.data.name}`)
  }

  const toggleSource = async (source: SourceRecord): Promise<void> => {
    const result = await api.setSourceEnabled({ sourceId: source.id, enabled: !source.enabled })
    if (result.ok) onSourcesChange(result.data)
    else setError(result.error.message)
  }

  const deleteSource = async (source: SourceRecord): Promise<void> => {
    if (!window.confirm(`确认删除音源“${source.name}”？`)) return
    const result = await api.deleteSource({ sourceId: source.id })
    if (result.ok) onSourcesChange(result.data)
    else setError(result.error.message)
  }

  const testSource = async (source: SourceRecord): Promise<void> => {
    const result = await api.testSource({ sourceId: source.id })
    if (!result.ok) return setError(result.error.message)
    onSourcesChange(sources.map((item) => item.id === result.data.id ? result.data : item))
    if (result.data.lastError) setError(result.data.lastError)
    else setNotice(`音源脚本检查通过：${result.data.name}`)
  }

  const updateSource = async (source: SourceRecord): Promise<void> => {
    const check = await api.checkSourceUpdate({ sourceId: source.id })
    if (!check.ok) return setError(check.error.message)
    if (!check.data.changed) return setNotice('当前已经是最新版本')
    const versionChange = `版本：${check.data.oldVersion ?? '未标注'} -> ${check.data.newVersion ?? '未标注'}`
    const hashChange = `哈希：${shortHash(check.data.oldHash)} -> ${shortHash(check.data.newHash)}`
    if (!window.confirm(`${check.data.summary}\n${versionChange}\n${hashChange}\n\n确认更新并保留旧版本用于回退？`)) return
    const applied = await api.applySourceUpdate({ sourceId: source.id, expectedHash: check.data.newHash })
    if (!applied.ok) return setError(applied.error.message)
    onSourcesChange(sources.map((item) => item.id === applied.data.id ? applied.data : item))
    setNotice(`音源已更新：${applied.data.name}`)
  }

  return (
    <PageFrame title="音源管理" subtitle="音源失效时可随时停用、删除或导入替代脚本，在线更新必须手动确认。">
      <div className="source-toolbar">
        <button className="button primary" type="button" onClick={() => void importFile('local')}><Upload size={16} /> 导入本地音源</button>
        <button className="button secondary" type="button" onClick={() => void importFile('peekpro')}><FileAudio size={16} /> 导入 PeekPro 副本</button>
        <button className="button secondary" type="button" onClick={() => setShowOnlineForm((current) => !current)}><Link2 size={16} /> 添加在线音源 <ChevronDown size={14} /></button>
      </div>
      {showOnlineForm && <form className="online-source-form" onSubmit={(event) => void importOnline(event)}>
        <label><span>音源名称</span><input required value={onlineName} onChange={(event) => setOnlineName(event.target.value)} /></label>
        <label className="grow"><span>在线脚本 URL</span><input required type="url" value={onlineUrl} onChange={(event) => setOnlineUrl(event.target.value)} placeholder="https://example.com/source.js" /></label>
        <button className="button primary" type="submit">确认导入</button>
      </form>}
      {sources.length > 0 ? <div className="data-table source-table">
        <div className="table-head source-grid"><span>音源</span><span>来源</span><span>支持音质</span><span>测速</span><span>状态</span><span>操作</span></div>
        {sources.map((source) => <div className="table-row source-grid" key={source.id}>
          <span className="track-cell"><strong>{source.name}</strong><small className="ellipsis" title={source.originValue}>{source.version ? `版本 ${source.version} · ` : ''}{source.originValue}</small></span>
          <span>{sourceOriginLabel(source.origin)}</span><span>{source.qualities.map((quality) => qualityLabels[quality]).join(' / ') || '未声明'}</span>
          <span className={source.lastError ? 'status-text failed' : 'status-text completed'}>{source.lastError ? '不可用' : source.latencyMs ? `${source.latencyMs} ms` : '待测速'}</span>
          <span><label className="switch"><input type="checkbox" checked={source.enabled} onChange={() => void toggleSource(source)} /><span /> <em>{source.enabled ? '已启用' : '已停用'}</em></label></span>
          <span className="source-actions">
            <button className="text-button" type="button" aria-label={`测试 ${source.name}`} onClick={() => void testSource(source)}><RefreshCw size={14} /> 测试</button>
            <details className="more-menu"><summary className="icon-button" title="更多音源操作"><MoreHorizontal size={17} /></summary><div className="menu-popover">
              {source.origin === 'online' && <button type="button" onClick={() => void updateSource(source)}><RefreshCw size={14} /> 检查更新</button>}
              <button type="button" onClick={async () => { const result = await api.rollbackSource({ sourceId: source.id }); if (result.ok) onSourcesChange(sources.map((item) => item.id === result.data.id ? result.data : item)); else setError(result.error.message) }}><RotateCcw size={14} /> 回退旧版</button>
              <button type="button" className="danger" onClick={() => void deleteSource(source)}><Trash2 size={14} /> 删除音源</button>
            </div></details>
          </span>
        </div>)}
      </div> : <EmptyState icon={Music2} title="还没有可用音源" description="导入本地脚本、在线 URL 或 PeekPro 音源副本后即可解析下载地址。" />}
      <div className="source-summary-grid">
        <section className="source-summary-panel">
          <h3>自动选择结果</h3>
          {qualityWinners.length > 0 ? qualityWinners.map(({ quality, source }) => (
            <div className="summary-row" key={quality}>
              <span>{qualityLabels[quality]}</span>
              <strong>{source.name}</strong>
              <em>{source.latencyMs !== undefined ? `${source.latencyMs} ms` : '待测速'}</em>
            </div>
          )) : <p>启用并完成测速后，这里会显示各音质的优先音源。</p>}
        </section>
        <section className="source-summary-panel">
          <h3>在线音源更新</h3>
          <div className="summary-row"><span>在线音源</span><strong>{onlineSources.length} 个</strong><em>手动确认</em></div>
          <p>检查到新版本后先显示摘要，确认后更新，并保留上一版本用于回退。</p>
          <small>上次测速：{lastTestedAt ? formatDate(lastTestedAt) : '尚未测速'}</small>
        </section>
      </div>
    </PageFrame>
  )
}

function SettingsPage({ settings, api, onSettingsChange, setError, setNotice }: { settings: AppSettings; api: typeof window.peekProDownloader; onSettingsChange: (settings: AppSettings) => void; setError: (message: string | null) => void; setNotice: (message: string | null) => void }): JSX.Element {
  const [draft, setDraft] = useState(settings)

  const chooseBatchDirectory = async (): Promise<void> => {
    const result = await api.chooseDirectory()
    if (result.ok && result.data) setDraft({ ...draft, batchDirectory: result.data })
    else if (!result.ok) setError(result.error.message)
  }

  const saveSettings = async (event: FormEvent): Promise<void> => {
    event.preventDefault()
    const result = await api.updateSettings(draft)
    if (!result.ok) return setError(result.error.message)
    onSettingsChange(result.data)
    setDraft(result.data)
    setNotice('设置已保存')
  }

  return (
    <PageFrame title="设置" subtitle="调整下载并发、批量保存目录和 PeekPro musicSdk 数据位置。">
      <form className="settings-form" onSubmit={(event) => void saveSettings(event)}>
        <section className="settings-section">
          <h3>下载设置</h3>
          <label className="setting-row"><span><strong>同时下载数量</strong><small>可设置 1 至 6 首，默认 3 首。</small></span><input className="number-input" type="number" min="1" max="6" value={draft.concurrency} onChange={(event) => setDraft({ ...draft, concurrency: Number(event.target.value) })} /></label>
          <label className="setting-row"><span><strong>批量下载目录</strong><small>批量任务统一使用此目录，并且只保存音频。</small></span><span className="path-control"><input readOnly value={draft.batchDirectory ?? ''} placeholder="尚未选择" /><button className="button secondary" type="button" onClick={() => void chooseBatchDirectory()}><FolderOpen size={15} /> 选择</button></span></label>
        </section>
        <section className="settings-section">
          <h3>PeekPro 数据</h3>
          <label className="setting-row"><span><strong>musicSdk 目录</strong><small>用于搜索、歌词和歌单解析；修改后重启应用生效。</small></span><input value={draft.musicSdkDirectory} onChange={(event) => setDraft({ ...draft, musicSdkDirectory: event.target.value })} /></label>
        </section>
        <div className="settings-footer"><button className="button primary" type="submit"><CheckCircle2 size={16} /> 保存设置</button></div>
      </form>
    </PageFrame>
  )
}

function DownloadDialog({ state, onChange, onClose, onSubmit, chooseDirectory }: { state: DownloadDialogState; onChange: (state: DownloadDialogState) => void; onClose: () => void; onSubmit: () => void; chooseDirectory: () => void }): JSX.Element {
  const availableQualities = commonQualities(state.tracks)
  const title = state.mode === 'batch' ? '批量下载设置' : '单曲下载设置'
  return (
    <div className="modal-backdrop" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget) onClose() }}>
      <section className="modal" role="dialog" aria-modal="true" aria-label={title}>
        <header><div><h2>{title}</h2><p>{state.mode === 'batch' ? `已选择 ${state.tracks.length} 首歌曲` : `${state.tracks[0]?.name} - ${state.tracks[0]?.artist}`}</p></div><button className="icon-button" type="button" title="关闭" onClick={onClose}><X size={18} /></button></header>
        <div className="modal-content">
          <label className="field-label"><span>下载音质</span><select value={state.quality} onChange={(event) => onChange({ ...state, quality: event.target.value as AudioQuality })}>{availableQualities.map((quality) => <option value={quality} key={quality}>{qualityLabels[quality]}</option>)}</select></label>
          {state.mode === 'batch' ? <div className="info-strip"><FileAudio size={17} /><span><strong>批量任务仅保存音频文件</strong><small>歌词和封面元数据只在单曲下载中提供，避免批量任务额外请求。</small></span></div> : <fieldset className="save-mode"><legend>保存内容</legend>
            {([
              ['audio', '仅音频'],
              ['audio_lrc', '音频 + LRC 歌词'],
              ['audio_metadata', '音频 + 歌词 + 封面元数据']
            ] as Array<[SaveMode, string]>).map(([value, label]) => <label key={value}><input type="radio" name="saveMode" checked={state.saveMode === value} onChange={() => onChange({ ...state, saveMode: value })} /> {label}</label>)}
          </fieldset>}
          {state.mode === 'single' && <label className="field-label"><span>保存目录</span><span className="path-control"><input readOnly value={state.targetDirectory} placeholder="请选择保存目录" /><button className="button secondary" type="button" onClick={chooseDirectory}><FolderOpen size={15} /> 选择</button></span></label>}
        </div>
        <footer><button className="button secondary" type="button" onClick={onClose}>取消</button><button className="button primary" type="button" onClick={onSubmit}><Download size={16} /> 加入下载队列</button></footer>
      </section>
    </div>
  )
}

function PageFrame({ title, subtitle, children }: { title: string; subtitle: string; children: ReactNode }): JSX.Element {
  return <div className="page"><header className="page-header"><div><h2>{title}</h2><p>{subtitle}</p></div></header><div className="page-content">{children}</div></div>
}

function EmptyState({ icon: Icon, title, description }: { icon: typeof Search; title: string; description: string }): JSX.Element {
  return <div className="empty-state"><span className="empty-icon"><Icon size={25} /></span><h3>{title}</h3><p>{description}</p></div>
}

function TrackPreview({ tracks }: { tracks: MusicTrack[] }): JSX.Element {
  return <div className="track-preview">{tracks.slice(0, 8).map((track) => <div key={trackKey(track)}><span><strong>{track.name}</strong><small>{track.artist}</small></span><span>{track.qualities.map((quality) => qualityLabels[quality]).join(' / ')}</span></div>)}{tracks.length > 8 && <p>还有 {tracks.length - 8} 首歌曲将在批量任务中处理。</p>}</div>
}

function PlaylistTrackSelector({ tracks, selectedIds, onChange }: { tracks: MusicTrack[]; selectedIds: string[]; onChange: (ids: string[]) => void }): JSX.Element {
  const allSelected = tracks.length > 0 && selectedIds.length === tracks.length
  return <div className="data-table playlist-table">
    <div className="table-head playlist-grid">
      <span><input aria-label="选择全部歌单歌曲" type="checkbox" checked={allSelected} onChange={(event) => onChange(event.target.checked ? tracks.map(trackKey) : [])} /></span>
      <span>歌曲</span><span>音质</span>
    </div>
    {tracks.map((track) => {
      const key = trackKey(track)
      return <div className="table-row playlist-grid" key={key}>
        <span><input aria-label={`选择 ${track.name}`} type="checkbox" checked={selectedIds.includes(key)} onChange={(event) => onChange(event.target.checked ? [...selectedIds, key] : selectedIds.filter((id) => id !== key))} /></span>
        <span className="track-cell"><strong>{track.name}</strong><small>{track.artist}</small></span>
        <span>{track.qualities.map((quality) => qualityLabels[quality]).join(' / ')}</span>
      </div>
    })}
  </div>
}

function trackKey(track: MusicTrack): string { return `${track.source}:${track.id}` }
function platformName(source: string): string { return platforms.find((item) => item.id === source)?.label ?? source.toUpperCase() }
function sourceOriginLabel(origin: SourceRecord['origin']): string { return origin === 'local' ? '本地文件' : origin === 'online' ? '在线 URL' : 'PeekPro 副本' }
function shortHash(hash: string): string { return hash.slice(0, 12) }
function bestSourceForQuality(sources: SourceRecord[], quality: AudioQuality): SourceRecord | null {
  return sources
    .filter((source) => source.enabled && !source.lastError && source.qualities.includes(quality))
    .sort((left, right) => (left.latencyMs ?? Number.MAX_SAFE_INTEGER) - (right.latencyMs ?? Number.MAX_SAFE_INTEGER))[0] ?? null
}
function formatDuration(seconds?: number): string { if (seconds === undefined) return '--:--'; const minutes = Math.floor(seconds / 60); return `${minutes}:${String(Math.floor(seconds % 60)).padStart(2, '0')}` }
function formatDate(value: string): string { return new Intl.DateTimeFormat('zh-CN', { month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' }).format(new Date(value)) }
function formatBytes(value: number | null): string { if (value === null) return '--'; if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`; return `${(value / 1024 / 1024).toFixed(1)} MB` }
function isActiveTask(task: DownloadTask): boolean { return ['resolving', 'downloading', 'verifying'].includes(task.status) }
function isFinishedTask(task: DownloadTask): boolean { return ['completed', 'skipped', 'cancelled'].includes(task.status) }
function matchesQueueFilter(task: DownloadTask, filter: 'all' | 'active' | 'queued' | 'failed'): boolean { return filter === 'all' || (filter === 'active' ? isActiveTask(task) : task.status === filter) }
function commonQualities(tracks: MusicTrack[]): AudioQuality[] { const order: AudioQuality[] = ['hires', 'flac24bit', 'flac', 'wav', '320k', '192k', '128k']; return order.filter((quality) => tracks.every((track) => track.qualities.includes(quality))) }
function chooseDefaultQuality(tracks: MusicTrack[]): AudioQuality { const qualities = commonQualities(tracks); return qualities.includes('320k') ? '320k' : qualities[0] ?? '128k' }
type TaskAction = 'pause' | 'resume' | 'prioritize' | 'retry' | 'open' | 'none'
function getPrimaryTaskAction(task: DownloadTask): TaskAction { if (isActiveTask(task)) return 'pause'; if (task.status === 'paused') return 'resume'; if (task.status === 'queued') return 'prioritize'; if (task.status === 'failed') return 'retry'; if ((task.status === 'completed' || task.status === 'skipped') && task.outputPath) return 'open'; return 'none' }

function mergeDownloadGroups(history: DownloadGroup[], changedGroups: DownloadGroup[]): DownloadGroup[] {
  const groupsById = new Map(history.map((group) => [group.id, group]))
  for (const group of changedGroups) groupsById.set(group.id, group)
  return Array.from(groupsById.values())
}
function taskActionLabel(action: TaskAction): string { return { pause: '暂停', resume: '继续', prioritize: '优先', retry: '重试', open: '打开', none: '无操作' }[action] }
function taskActionIcon(action: TaskAction): JSX.Element | null { if (action === 'pause') return <Pause size={14} />; if (action === 'resume') return <Play size={14} />; if (action === 'prioritize') return <SkipForward size={14} />; if (action === 'retry') return <RefreshCw size={14} />; if (action === 'open') return <FolderOpen size={14} />; return null }
