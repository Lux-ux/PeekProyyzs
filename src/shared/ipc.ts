import type {
  CreateDownloadTasksInput,
  DownloadGroup,
  MusicTrack,
  Playlist,
  PlaylistSummary,
  SourceRecord,
  UpdateSettingsInput
} from './contracts.js'
import type { PublicError } from './errors.js'
import type { OnlineSourceUpdate } from '../source-management/types.js'
import type { AppSettings } from '../storage/database.js'

export type IpcResult<T> =
  | { ok: true; data: T }
  | { ok: false; error: PublicError }

export type LinkResolution =
  | { resourceType: 'song'; track: MusicTrack }
  | { resourceType: 'playlist'; playlist: Playlist }

export interface AppState {
  settings: AppSettings
  groups: DownloadGroup[]
  history: DownloadGroup[]
  sources: SourceRecord[]
}

export interface DesktopApi {
  searchMusic(input: { keyword: string; platforms?: Array<'wy' | 'tx' | 'kw' | 'kg' | 'mg'> }): Promise<IpcResult<MusicTrack[]>>
  searchPlaylists(input: { keyword: string; platforms?: Array<'wy' | 'tx' | 'kw' | 'kg' | 'mg'> }): Promise<IpcResult<PlaylistSummary[]>>
  getPlaylist(input: { platform: 'wy' | 'tx' | 'kw' | 'kg' | 'mg'; id: string }): Promise<IpcResult<Playlist>>
  parseLink(input: { link: string }): Promise<IpcResult<LinkResolution>>
  getLyric(track: MusicTrack): Promise<IpcResult<string>>
  listSources(): Promise<IpcResult<SourceRecord[]>>
  importSource(input:
    | { origin: 'local'; filePath: string; name?: string }
    | { origin: 'peekpro'; filePath: string; name?: string }
    | { origin: 'online'; url: string; name: string }
  ): Promise<IpcResult<SourceRecord>>
  testSource(input: { sourceId: string }): Promise<IpcResult<SourceRecord>>
  setSourceEnabled(input: { sourceId: string; enabled: boolean }): Promise<IpcResult<SourceRecord[]>>
  deleteSource(input: { sourceId: string }): Promise<IpcResult<SourceRecord[]>>
  checkSourceUpdate(input: { sourceId: string }): Promise<IpcResult<OnlineSourceUpdate>>
  applySourceUpdate(input: { sourceId: string; expectedHash: string }): Promise<IpcResult<SourceRecord>>
  rollbackSource(input: { sourceId: string }): Promise<IpcResult<SourceRecord>>
  createDownloadTasks(input: CreateDownloadTasksInput): Promise<IpcResult<DownloadGroup>>
  getQueue(): Promise<IpcResult<DownloadGroup[]>>
  pauseTask(input: { taskId: string }): Promise<IpcResult<DownloadGroup[]>>
  resumeTask(input: { taskId: string }): Promise<IpcResult<DownloadGroup[]>>
  cancelTask(input: { taskId: string }): Promise<IpcResult<DownloadGroup[]>>
  prioritizeTask(input: { taskId: string }): Promise<IpcResult<DownloadGroup[]>>
  retryFailed(input: { groupId?: string }): Promise<IpcResult<DownloadGroup[]>>
  chooseDirectory(): Promise<IpcResult<string | null>>
  chooseSourceFile(): Promise<IpcResult<string | null>>
  openPath(input: { path: string }): Promise<IpcResult<null>>
  getSettings(): Promise<IpcResult<AppSettings>>
  updateSettings(input: UpdateSettingsInput): Promise<IpcResult<AppSettings>>
  getAppState(): Promise<IpcResult<AppState>>
  onQueueChanged(listener: (groups: DownloadGroup[]) => void): () => void
}
