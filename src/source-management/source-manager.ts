import { createHash, randomUUID } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import { basename, extname } from 'node:path'
import {
  qualitySchema,
  type AudioQuality,
  type MusicTrack
} from '../shared/contracts.js'
import { AppError, toPublicError } from '../shared/errors.js'
import { loadLxSource } from '../source-runtime/lx-runtime.js'
import type { AppDatabase } from '../storage/database.js'
import type { OnlineSourceUpdate, StoredSource } from './types.js'

interface ValidatedSource {
  sourceIds: string[]
  qualities: AudioQuality[]
}

interface PendingUpdate {
  script: string
  update: OnlineSourceUpdate
  validated: ValidatedSource
}

interface CachedHealth {
  sourceRecordId: string
  latencyMs: number
}

export interface ResolvedMusicUrl {
  sourceRecordId: string
  url: string
  latencyMs: number
}

export class SourceManager {
  private readonly pendingUpdates = new Map<string, PendingUpdate>()
  private readonly healthCache = new Map<string, { expiresAt: number; sources: CachedHealth[] }>()

  constructor(
    private readonly database: AppDatabase,
    private readonly validationTimeoutMs = 10_000
  ) {}

  listSources(): StoredSource[] {
    return this.database.listSources()
  }

  getSource(sourceId: string): StoredSource | null {
    return this.database.getSource(sourceId)
  }

  async importLocalFile(filePath: string, name?: string): Promise<StoredSource> {
    if (extname(filePath).toLowerCase() !== '.js') {
      throw new AppError('INVALID_INPUT', '只支持导入 .js 音源文件')
    }
    const script = await readFile(filePath, 'utf8')
    return this.importScript(script, {
      name: name?.trim() || basename(filePath, extname(filePath)),
      origin: 'local',
      originValue: filePath
    })
  }

  async importPeekProCopy(filePath: string, name?: string): Promise<StoredSource> {
    if (extname(filePath).toLowerCase() !== '.js') {
      throw new AppError('INVALID_INPUT', 'PeekPro 音源副本必须是 .js 文件')
    }
    const script = await readFile(filePath, 'utf8')
    return this.importScript(script, {
      name: name?.trim() || basename(filePath, extname(filePath)),
      origin: 'peekpro',
      originValue: filePath
    })
  }

  async importOnlineUrl(url: string, name: string): Promise<StoredSource> {
    const script = await this.fetchOnlineScript(url)
    return this.importScript(script, {
      name: name.trim() || '在线音源',
      origin: 'online',
      originValue: url
    })
  }

  setEnabled(sourceId: string, enabled: boolean): void {
    this.database.setSourceEnabled(sourceId, enabled)
    this.healthCache.clear()
  }

  deleteSource(sourceId: string): void {
    this.pendingUpdates.delete(sourceId)
    this.database.deleteSource(sourceId)
    this.healthCache.clear()
  }

  async testSource(sourceId: string): Promise<StoredSource> {
    const source = this.requireSource(sourceId)
    const startedAt = performance.now()
    const testedAt = new Date().toISOString()
    try {
      const validated = await this.validateScript(source.script)
      const tested: StoredSource = {
        ...source,
        sourceIds: validated.sourceIds,
        qualities: validated.qualities,
        lastTestedAt: testedAt,
        latencyMs: Math.max(0, Math.round(performance.now() - startedAt)),
        lastError: undefined,
        updatedAt: testedAt
      }
      this.database.saveSource(tested)
      this.healthCache.clear()
      return tested
    } catch (error) {
      const tested: StoredSource = {
        ...source,
        lastTestedAt: testedAt,
        latencyMs: undefined,
        lastError: toPublicError(error).message,
        updatedAt: testedAt
      }
      this.database.saveSource(tested)
      this.healthCache.clear()
      return tested
    }
  }

  async checkOnlineUpdate(sourceId: string): Promise<OnlineSourceUpdate> {
    const source = this.requireSource(sourceId)
    if (source.origin !== 'online') {
      throw new AppError('INVALID_INPUT', '只有在线音源可以检查更新')
    }

    const script = await this.fetchOnlineScript(source.originValue)
    const newHash = hashScript(script)
    const newVersion = extractVersion(script)
    const update: OnlineSourceUpdate = {
      sourceId,
      changed: newHash !== source.hash,
      oldHash: source.hash,
      newHash,
      oldVersion: source.version,
      newVersion,
      summary: createChangeSummary(source.script, script)
    }

    if (update.changed) {
      const validated = await this.validateScript(script)
      this.pendingUpdates.set(sourceId, { script, update, validated })
    } else {
      this.pendingUpdates.delete(sourceId)
    }
    return update
  }

  async applyOnlineUpdate(sourceId: string, expectedHash: string): Promise<StoredSource> {
    const source = this.requireSource(sourceId)
    const pending = this.pendingUpdates.get(sourceId)
    if (!pending || pending.update.newHash !== expectedHash) {
      throw new AppError('INVALID_INPUT', '待确认的在线更新不存在或已经变化')
    }

    this.database.saveSourceVersion({
      id: randomUUID(),
      sourceId,
      hash: source.hash,
      version: source.version,
      script: source.script,
      createdAt: new Date().toISOString()
    })
    const now = new Date().toISOString()
    const updated: StoredSource = {
      ...source,
      hash: pending.update.newHash,
      version: pending.update.newVersion,
      script: pending.script,
      sourceIds: pending.validated.sourceIds,
      qualities: pending.validated.qualities,
      lastTestedAt: now,
      lastError: undefined,
      updatedAt: now
    }
    this.database.saveSource(updated)
    this.pendingUpdates.delete(sourceId)
    this.healthCache.clear()
    return updated
  }

  async rollbackSource(sourceId: string): Promise<StoredSource> {
    const source = this.requireSource(sourceId)
    const previous = this.database.getLatestSourceVersion(sourceId)
    if (!previous) throw new AppError('NOT_FOUND', '没有可回退的音源版本')
    const validated = await this.validateScript(previous.script)
    const now = new Date().toISOString()
    const restored: StoredSource = {
      ...source,
      hash: previous.hash,
      version: previous.version,
      script: previous.script,
      sourceIds: validated.sourceIds,
      qualities: validated.qualities,
      lastTestedAt: now,
      lastError: undefined,
      updatedAt: now
    }
    this.database.saveSource(restored)
    this.database.deleteSourceVersion(previous.id)
    this.healthCache.clear()
    return restored
  }

  async resolveMusicUrl(
    track: MusicTrack,
    quality: AudioQuality,
    excludedSourceRecordIds: ReadonlySet<string> = new Set()
  ): Promise<ResolvedMusicUrl> {
    if (!track.qualities.includes(quality)) {
      throw new AppError('TARGET_QUALITY_UNAVAILABLE', '歌曲不支持目标音质')
    }
    const candidates = this.database
      .listSources()
      .filter(
        (source) =>
          source.enabled
          && !excludedSourceRecordIds.has(source.id)
          && source.sourceIds.includes(track.source)
          && source.qualities.includes(quality)
      )
    if (candidates.length === 0) {
      throw new AppError('TARGET_QUALITY_UNAVAILABLE', '没有已启用音源支持目标音质')
    }

    const cacheKey = `${track.source}:${quality}`
    const cached = this.healthCache.get(cacheKey)
    if (cached && cached.expiresAt > Date.now()) {
      const candidateMap = new Map(candidates.map((source) => [source.id, source]))
      for (const cachedSource of cached.sources) {
        const source = candidateMap.get(cachedSource.sourceRecordId)
        if (!source) continue
        try {
          const resolved = await this.resolveWithSource(source, track, quality)
          return { ...resolved, latencyMs: cachedSource.latencyMs }
        } catch {
          continue
        }
      }
      this.healthCache.delete(cacheKey)
    }

    const results = await Promise.allSettled(
      candidates.map((source) => this.resolveWithSource(source, track, quality))
    )
    const successful = results
      .filter((result): result is PromiseFulfilledResult<ResolvedMusicUrl> => result.status === 'fulfilled')
      .map((result) => result.value)
      .sort((left, right) => left.latencyMs - right.latencyMs)

    if (successful.length === 0) {
      throw new AppError('SOURCE_REQUEST_FAILED', '全部合格音源均解析失败')
    }
    this.healthCache.set(cacheKey, {
      expiresAt: Date.now() + 10 * 60 * 1000,
      sources: successful.map((result) => ({
        sourceRecordId: result.sourceRecordId,
        latencyMs: result.latencyMs
      }))
    })
    return successful[0]
  }

  private async importScript(
    script: string,
    origin: Pick<StoredSource, 'name' | 'origin' | 'originValue'>
  ): Promise<StoredSource> {
    const validated = await this.validateScript(script)
    const now = new Date().toISOString()
    const source: StoredSource = {
      id: randomUUID(),
      ...origin,
      enabled: true,
      hash: hashScript(script),
      version: extractVersion(script),
      sourceIds: validated.sourceIds,
      qualities: validated.qualities,
      script,
      lastTestedAt: now,
      createdAt: now,
      updatedAt: now
    }
    this.database.saveSource(source)
    this.healthCache.clear()
    return source
  }

  private async resolveWithSource(
    source: StoredSource,
    track: MusicTrack,
    quality: AudioQuality
  ): Promise<ResolvedMusicUrl> {
    const startedAt = performance.now()
    try {
      const runtime = await loadLxSource(source.script, { timeoutMs: this.validationTimeoutMs })
      try {
        const definition = runtime.sources[track.source]
        if (!definition?.actions.includes('musicUrl') || !definition.qualitys.includes(quality)) {
          throw new AppError('TARGET_QUALITY_UNAVAILABLE', '该音源不支持当前平台的目标音质')
        }
        const url = await runtime.requestMusicUrl({
          sourceId: track.source,
          quality,
          musicInfo: track.raw
        })
        const latencyMs = Math.max(0, Math.round(performance.now() - startedAt))
        this.saveSourceHealth(source, latencyMs)
        return {
          sourceRecordId: source.id,
          url,
          latencyMs
        }
      } finally {
        await runtime.dispose()
      }
    } catch (error) {
      this.saveSourceHealth(source, undefined, toPublicError(error).message)
      throw error
    }
  }

  private saveSourceHealth(source: StoredSource, latencyMs?: number, lastError?: string): void {
    const testedAt = new Date().toISOString()
    this.database.saveSource({
      ...source,
      lastTestedAt: testedAt,
      latencyMs,
      lastError,
      updatedAt: testedAt
    })
  }

  private async validateScript(script: string): Promise<ValidatedSource> {
    const runtime = await loadLxSource(script, { timeoutMs: this.validationTimeoutMs })
    try {
      const downloadableSources = Object.entries(runtime.sources)
        .filter(([, source]) => source.actions.includes('musicUrl'))
      const sourceIds = downloadableSources.map(([sourceId]) => sourceId)
      if (sourceIds.length === 0) {
        throw new AppError('SOURCE_INIT_INVALID', '音源没有声明 musicUrl 下载动作')
      }
      const qualities = Array.from(
        new Set(
          downloadableSources
            .flatMap(([, source]) => source.qualitys)
            .map((quality) => qualitySchema.safeParse(quality))
            .filter((result) => result.success)
            .map((result) => result.data)
        )
      )
      if (qualities.length === 0) {
        throw new AppError('SOURCE_INIT_INVALID', '音源没有声明受支持的标准音质')
      }
      return { sourceIds, qualities }
    } finally {
      await runtime.dispose()
    }
  }

  private async fetchOnlineScript(url: string): Promise<string> {
    let parsedUrl: URL
    try {
      parsedUrl = new URL(url)
    } catch {
      throw new AppError('INVALID_INPUT', '在线音源地址无效')
    }
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new AppError('INVALID_INPUT', '在线音源只支持 HTTP 或 HTTPS')
    }

    const response = await fetch(parsedUrl, { redirect: 'follow' })
    if (!response.ok) {
      throw new AppError('SOURCE_REQUEST_FAILED', `在线音源下载失败：HTTP ${response.status}`)
    }
    const script = await readTextResponseWithLimit(response, 2 * 1024 * 1024)
    if (!script.trim()) {
      throw new AppError('SOURCE_INIT_INVALID', '在线音源内容为空或超过 2 MB')
    }
    return script
  }

  private requireSource(sourceId: string): StoredSource {
    const source = this.database.getSource(sourceId)
    if (!source) throw new AppError('NOT_FOUND', '音源不存在')
    return source
  }
}

export async function readTextResponseWithLimit(response: Response, maximumBytes: number): Promise<string> {
  if (!Number.isSafeInteger(maximumBytes) || maximumBytes <= 0) {
    throw new AppError('INVALID_INPUT', '响应大小上限无效')
  }
  const declaredLength = Number(response.headers.get('content-length') ?? 0)
  if (Number.isFinite(declaredLength) && declaredLength > maximumBytes) {
    await response.body?.cancel()
    throw new AppError('SOURCE_INIT_INVALID', '在线音源内容超过 2 MB')
  }
  if (!response.body) return ''

  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let receivedBytes = 0
  let text = ''
  try {
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      receivedBytes += value.byteLength
      if (receivedBytes > maximumBytes) {
        await reader.cancel()
        throw new AppError('SOURCE_INIT_INVALID', '在线音源内容超过 2 MB')
      }
      text += decoder.decode(value, { stream: true })
    }
    return text + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

function hashScript(script: string): string {
  return createHash('sha256').update(script, 'utf8').digest('hex')
}

function extractVersion(script: string): string | undefined {
  const match = script.match(/(?:version|版本)\s*[:=]?\s*["']?([vV]?\d+(?:\.\d+){1,3})/i)
  return match?.[1]
}

function createChangeSummary(previousScript: string, nextScript: string): string {
  const previousLines = previousScript.split(/\r?\n/).length
  const nextLines = nextScript.split(/\r?\n/).length
  const difference = nextLines - previousLines
  const prefix = difference >= 0 ? '+' : ''
  return `脚本行数 ${previousLines} -> ${nextLines}（${prefix}${difference}）`
}
