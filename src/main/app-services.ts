import { join } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { DownloadEngine } from '../downloader/download-engine.js'
import { MetadataProcessor, writeLrcFile } from '../downloader/metadata-processor.js'
import { MusicService, parseMusicLink } from '../music-sdk/music-service.js'
import { QueueManager, type QueueExecutor } from '../queue/queue-manager.js'
import { createDownloadGroup } from '../queue/task-factory.js'
import type {
  CreateDownloadTasksInput,
  DownloadGroup,
  DownloadTask,
  MusicTrack,
  Playlist,
  PlaylistSummary,
  SourceRecord,
  UpdateSettingsInput
} from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'
import type { AppState, LinkResolution } from '../shared/ipc.js'
import { SourceManager } from '../source-management/source-manager.js'
import type { StoredSource } from '../source-management/types.js'
import { AppDatabase, type AppSettings } from '../storage/database.js'
import { resolveBundledBinaryPath } from './runtime-paths.js'

export class AppServices {
  readonly database: AppDatabase
  readonly sourceManager: SourceManager
  readonly musicService: MusicService
  readonly queueManager: QueueManager

  private constructor(userDataDirectory: string) {
    this.database = new AppDatabase(join(userDataDirectory, 'downloads.sqlite'))
    this.sourceManager = new SourceManager(this.database)
    const settings = this.database.getSettings()
    this.musicService = new MusicService(
      settings.musicSdkDirectory,
      join(userDataDirectory, 'music-sdk-cache')
    )
    const executor = new AppQueueExecutor(this.sourceManager, this.musicService)
    this.queueManager = new QueueManager(this.database, executor, settings.concurrency, {
      autoStart: false
    })
  }

  static async create(userDataDirectory: string): Promise<AppServices> {
    const services = new AppServices(userDataDirectory)
    services.queueManager.start()
    return services
  }

  close(): void {
    this.database.close()
  }

  async searchMusic(keyword: string, platforms?: Array<'wy' | 'tx' | 'kw' | 'kg' | 'mg'>): Promise<MusicTrack[]> {
    return this.musicService.search(keyword, platforms)
  }

  async searchPlaylists(keyword: string, platforms?: Array<'wy' | 'tx' | 'kw' | 'kg' | 'mg'>): Promise<PlaylistSummary[]> {
    return this.musicService.searchPlaylists(keyword, platforms)
  }

  async getPlaylist(platform: 'wy' | 'tx' | 'kw' | 'kg' | 'mg', id: string): Promise<Playlist> {
    return this.musicService.getPlaylistById(platform, id)
  }

  async resolveLink(link: string): Promise<LinkResolution> {
    const parsed = parseMusicLink(link)
    return parsed.resourceType === 'song'
      ? { resourceType: 'song', track: await this.musicService.getSongFromLink(parsed) }
      : { resourceType: 'playlist', playlist: await this.musicService.getPlaylist(parsed) }
  }

  listSources(): SourceRecord[] {
    return this.sourceManager.listSources().map(toPublicSource)
  }

  createTasks(input: CreateDownloadTasksInput): DownloadGroup {
    const group = createDownloadGroup(input, this.database.getSettings().batchDirectory)
    this.queueManager.addGroup(group)
    return group
  }

  updateSettings(input: UpdateSettingsInput): AppSettings {
    const settings = this.database.updateSettings(input)
    this.queueManager.updateConcurrency(settings.concurrency)
    return settings
  }

  getState(): AppState {
    return {
      settings: this.database.getSettings(),
      groups: this.queueManager.getGroups(),
      history: this.database.listAllGroups(),
      sources: this.listSources()
    }
  }

}

class AppQueueExecutor implements QueueExecutor {
  private readonly downloadEngine = new DownloadEngine()
  private readonly metadataProcessor = createMetadataProcessor(ffmpegPath)

  constructor(
    private readonly sourceManager: SourceManager,
    private readonly musicService: MusicService
  ) {}

  async execute(
    task: DownloadTask,
    signal: AbortSignal,
    onProgress: (receivedBytes: number, totalBytes: number | null) => void
  ) {
    const excludedSourceIds = new Set<string>()
    let currentSourceId: string | null = null
    const result = await this.downloadEngine.downloadTrack({
      track: task.track,
      quality: task.quality,
      targetDirectory: task.targetDirectory,
      signal,
      onProgress,
      resolveUrl: async () => {
        const resolved = await this.sourceManager.resolveMusicUrl(
          task.track,
          task.quality,
          excludedSourceIds
        )
        currentSourceId = resolved.sourceRecordId
        return resolved.url
      },
      onAttemptFailed: (error) => {
        if (currentSourceId && shouldExcludeSourceAfterDownloadError(error)) {
          excludedSourceIds.add(currentSourceId)
        }
        currentSourceId = null
      }
    })

    if (shouldAddDownloadExtras(result.status) && task.saveMode !== 'audio') {
      try {
        const lyric = await this.musicService.getLyric(task.track)
        await writeLrcFile(result.outputPath, lyric)
        if (task.saveMode === 'audio_metadata') {
          if (!this.metadataProcessor) throw new Error('ffmpeg 不可用')
          await this.metadataProcessor.writeMetadata({
            audioPath: result.outputPath,
            track: task.track,
            coverData: await downloadCover(task.track.coverUrl)
          })
        }
      } catch (error) {
        throw new AppError('DOWNLOAD_FAILED', '音频已保存，但附加内容处理失败', {
          cause: error,
          outputPath: result.outputPath
        })
      }
    }

    return {
      outputPath: result.outputPath,
      receivedBytes: result.receivedBytes,
      totalBytes: result.totalBytes,
      skipped: result.status === 'skipped'
    }
  }
}

function createMetadataProcessor(moduleValue: unknown): MetadataProcessor | null {
  const binaryPath = resolveBundledBinaryPath(moduleValue)
  return binaryPath ? new MetadataProcessor(binaryPath) : null
}

async function downloadCover(url: string | undefined): Promise<Uint8Array | undefined> {
  if (!url) return undefined
  const response = await fetch(url, { redirect: 'follow' })
  if (!response.ok) throw new Error(`封面下载失败：HTTP ${response.status}`)
  const contentLength = Number(response.headers.get('content-length') ?? 0)
  if (contentLength > 10 * 1024 * 1024) throw new Error('封面文件超过 10 MB')
  const data = await readBinaryResponseWithLimit(response, 10 * 1024 * 1024)
  if (data.byteLength === 0) throw new Error('封面文件无效')
  return data
}

export async function readBinaryResponseWithLimit(response: Response, maximumBytes: number): Promise<Uint8Array> {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes <= 0) throw new Error('响应大小上限无效')
  const declaredLength = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    await response.body?.cancel()
    throw new Error(`响应超过 ${maximumBytes} 字节`)
  }
  if (!response.body) return new Uint8Array()

  const reader = response.body.getReader()
  const chunks: Uint8Array[] = []
  let receivedBytes = 0
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      receivedBytes += value.byteLength
      if (receivedBytes > maximumBytes) {
        await reader.cancel()
        throw new Error(`响应超过 ${maximumBytes} 字节`)
      }
      chunks.push(value)
    }
  } finally {
    reader.releaseLock()
  }

  const data = new Uint8Array(receivedBytes)
  let offset = 0
  for (const chunk of chunks) {
    data.set(chunk, offset)
    offset += chunk.byteLength
  }
  return data
}

export function shouldExcludeSourceAfterDownloadError(error: unknown): boolean {
  return error instanceof AppError
    && ['DOWNLOAD_FAILED', 'DOWNLOAD_INVALID_RESPONSE', 'SOURCE_URL_INVALID'].includes(error.code)
}

export function shouldAddDownloadExtras(status: 'completed' | 'skipped'): boolean {
  return status === 'completed'
}

function toPublicSource(source: StoredSource): SourceRecord {
  return {
    id: source.id,
    name: source.name,
    origin: source.origin,
    originValue: source.originValue,
    enabled: source.enabled,
    hash: source.hash,
    version: source.version,
    sourceIds: source.sourceIds,
    qualities: source.qualities,
    lastTestedAt: source.lastTestedAt,
    latencyMs: source.latencyMs,
    lastError: source.lastError
  }
}

export { toPublicSource }
