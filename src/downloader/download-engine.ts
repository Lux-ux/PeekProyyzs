import { access, mkdir, open, readFile, rename, rm, stat, writeFile } from 'node:fs/promises'
import { join } from 'node:path'
import type { AudioQuality, MusicTrack } from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'

export interface DownloadEngineOptions {
  maxAttempts?: number
  retryDelayMs?: number
}

export interface DownloadTrackInput {
  track: MusicTrack
  quality: AudioQuality
  targetDirectory: string
  resolveUrl(): Promise<string>
  onAttemptFailed?(error: unknown, attempt: number): void
  signal?: AbortSignal
  onProgress?(receivedBytes: number, totalBytes: number | null): void
}

export interface DownloadTrackResult {
  status: 'completed' | 'skipped'
  outputPath: string
  receivedBytes: number
  totalBytes: number | null
}

export class DownloadEngine {
  private readonly maxAttempts: number
  private readonly retryDelayMs: number

  constructor(options: DownloadEngineOptions = {}) {
    this.maxAttempts = Math.max(1, Math.trunc(options.maxAttempts ?? 3))
    this.retryDelayMs = Math.max(0, Math.trunc(options.retryDelayMs ?? 300))
  }

  async downloadTrack(input: DownloadTrackInput): Promise<DownloadTrackResult> {
    if (!input.targetDirectory.trim()) throw new AppError('INVALID_INPUT', '下载目录不能为空')
    await mkdir(input.targetDirectory, { recursive: true })
    let lastError: unknown

    for (let attempt = 1; attempt <= this.maxAttempts; attempt += 1) {
      if (input.signal?.aborted) throw createAbortError()
      const url = await input.resolveUrl()
      const baseName = createSafeBaseName(input.track)
      const urlExtension = inferAudioExtensionFromUrl(url)
      const outputPath = urlExtension ? join(input.targetDirectory, `${baseName}.${urlExtension}`) : null
      const partPath = join(input.targetDirectory, `${baseName}.${input.quality}.part`)

      if (outputPath && await pathExists(outputPath)) {
        const existing = await stat(outputPath)
        return {
          status: 'skipped',
          outputPath,
          receivedBytes: existing.size,
          totalBytes: existing.size
        }
      }

      try {
        return await this.performDownload({ ...input, url, baseName, urlExtension, partPath })
      } catch (error) {
        if (isAbortError(error)) throw error
        lastError = error
        input.onAttemptFailed?.(error, attempt)
        if (attempt < this.maxAttempts && this.retryDelayMs > 0) {
          await delay(this.retryDelayMs * attempt, input.signal)
        }
      }
    }

    if (lastError instanceof AppError) throw lastError
    throw new AppError('DOWNLOAD_FAILED', '音频下载失败', { cause: lastError })
  }

  private async performDownload(
    input: DownloadTrackInput & {
      url: string
      baseName: string
      urlExtension: AudioExtension | null
      partPath: string
    }
  ): Promise<DownloadTrackResult> {
    const parsedUrl = parseHttpUrl(input.url)
    const metadataPath = `${input.partPath}.json`
    let resumeState = await prepareResumeState(input.partPath, metadataPath, parsedUrl.origin)
    let response: Response | null = null

    for (let requestAttempt = 0; requestAttempt < 2; requestAttempt += 1) {
      const headers: Record<string, string> = {}
      if (resumeState.partialSize > 0 && resumeState.metadata) {
        headers.Range = `bytes=${resumeState.partialSize}-`
        headers['If-Range'] = resumeState.metadata.validator
      }
      try {
        response = await fetch(parsedUrl, { headers, redirect: 'follow', signal: input.signal })
      } catch (error) {
        if (isAbortError(error)) throw error
        throw new AppError('DOWNLOAD_FAILED', '网络请求失败', { cause: error })
      }

      const shouldRestart = resumeState.partialSize > 0 && (
        response.status === 416
        || (response.status === 206 && !response.headers.get('content-range')?.startsWith(`bytes ${resumeState.partialSize}-`))
      )
      if (!shouldRestart) break
      await response.body?.cancel()
      await clearPartialFiles(input.partPath, metadataPath)
      resumeState = { partialSize: 0, metadata: null }
      response = null
    }

    if (!response) throw new AppError('DOWNLOAD_INVALID_RESPONSE', '下载服务器无法重新开始当前歌曲')

    if (response.status !== 200 && response.status !== 206) {
      throw new AppError('DOWNLOAD_INVALID_RESPONSE', `下载服务器返回 HTTP ${response.status}`)
    }
    const contentType = response.headers.get('content-type')?.toLowerCase() ?? ''
    if (contentType.includes('text/html') || contentType.includes('application/json')) {
      throw new AppError('DOWNLOAD_INVALID_RESPONSE', '下载地址返回的不是音频文件')
    }
    if (!response.body) throw new AppError('DOWNLOAD_INVALID_RESPONSE', '下载响应没有文件内容')

    const expectedExtension = input.urlExtension
      ?? inferAudioExtensionFromContentType(contentType)
      ?? inferAudioExtensionFromQuality(input.quality)
    const expectedOutputPath = join(input.targetDirectory, `${input.baseName}.${expectedExtension}`)
    if (await pathExists(expectedOutputPath)) {
      await response.body.cancel()
      await clearPartialFiles(input.partPath, metadataPath)
      const existing = await stat(expectedOutputPath)
      return {
        status: 'skipped',
        outputPath: expectedOutputPath,
        receivedBytes: existing.size,
        totalBytes: existing.size
      }
    }

    const partialSize = resumeState.partialSize
    let append = partialSize > 0 && response.status === 206
    if (append) {
      const contentRange = response.headers.get('content-range')
      if (!contentRange?.startsWith(`bytes ${partialSize}-`)) {
        throw new AppError('DOWNLOAD_INVALID_RESPONSE', '服务器返回的续传范围不匹配')
      }
    }
    if (partialSize > 0 && response.status === 200) append = false

    if (!append) {
      const validator = response.headers.get('etag') ?? response.headers.get('last-modified')
      if (validator) await savePartialMetadata(metadataPath, { validator, origin: parsedUrl.origin })
      else await rm(metadataPath, { force: true })
    }

    const initialBytes = append ? partialSize : 0
    const responseLength = parsePositiveInteger(response.headers.get('content-length'))
    const rangeTotal = parseRangeTotal(response.headers.get('content-range'))
    const totalBytes = rangeTotal ?? (responseLength === null ? null : initialBytes + responseLength)
    const file = await open(input.partPath, append ? 'a' : 'w')
    let receivedBytes = initialBytes

    try {
      for await (const chunk of response.body) {
        if (input.signal?.aborted) throw createAbortError()
        const bytes = chunk instanceof Uint8Array ? chunk : new Uint8Array(chunk)
        await file.write(bytes)
        receivedBytes += bytes.byteLength
        input.onProgress?.(receivedBytes, totalBytes)
      }
    } finally {
      await file.close()
    }

    if (receivedBytes <= 0) {
      throw new AppError('DOWNLOAD_INVALID_RESPONSE', '下载结果为空文件')
    }
    if (totalBytes !== null && receivedBytes !== totalBytes) {
      throw new AppError('DOWNLOAD_INVALID_RESPONSE', '下载文件长度与服务器声明不一致')
    }
    const detectedExtension = await detectAudioExtension(input.partPath, expectedExtension)
    const outputPath = join(input.targetDirectory, `${input.baseName}.${detectedExtension}`)

    if (await pathExists(outputPath)) {
      await clearPartialFiles(input.partPath, metadataPath)
      const existing = await stat(outputPath)
      return {
        status: 'skipped',
        outputPath,
        receivedBytes: existing.size,
        totalBytes: existing.size
      }
    }
    await rename(input.partPath, outputPath)
    await rm(metadataPath, { force: true })
    return {
      status: 'completed',
      outputPath,
      receivedBytes,
      totalBytes
    }
  }
}

export function createSafeBaseName(track: Pick<MusicTrack, 'name' | 'artist'>): string {
  let name = sanitizeWindowsName(track.name)
  const artist = sanitizeWindowsName(track.artist)
  if (/^(CON|PRN|AUX|NUL|COM[1-9]|LPT[1-9])(?:_|$)/i.test(name)) name = `_${name}`
  return `${name || '未知歌曲'} - ${artist || '未知歌手'}`.slice(0, 180)
}

function sanitizeWindowsName(value: string): string {
  return value
    .replace(/[<>:"/\\|?*]/g, '_')
    .split('')
    .map((character) => (character.charCodeAt(0) < 32 ? '_' : character))
    .join('')
    .replace(/[. ]+$/g, '')
    .trim()
}

type AudioExtension = 'mp3' | 'm4a' | 'flac' | 'wav' | 'ogg' | 'aac'

function inferAudioExtensionFromUrl(url: string): AudioExtension | null {
  const parsed = parseHttpUrl(url)
  const match = parsed.pathname.toLowerCase().match(/\.([a-z0-9]{2,5})$/)
  const extension = match?.[1]
  return extension && isAudioExtension(extension) ? extension : null
}

function parseHttpUrl(value: string): URL {
  try {
    const url = new URL(value)
    if (url.protocol !== 'http:' && url.protocol !== 'https:') throw new Error('protocol')
    return url
  } catch {
    throw new AppError('SOURCE_URL_INVALID', '音源返回的下载地址无效')
  }
}

function inferAudioExtensionFromContentType(contentType: string): AudioExtension | null {
  const type = contentType.split(';', 1)[0]?.trim()
  if (type === 'audio/mpeg') return 'mp3'
  if (type === 'audio/mp4' || type === 'audio/m4a' || type === 'audio/x-m4a') return 'm4a'
  if (type === 'audio/flac' || type === 'audio/x-flac') return 'flac'
  if (type === 'audio/wav' || type === 'audio/wave' || type === 'audio/x-wav') return 'wav'
  if (type === 'audio/ogg' || type === 'application/ogg') return 'ogg'
  if (type === 'audio/aac') return 'aac'
  return null
}

function inferAudioExtensionFromQuality(quality: AudioQuality): AudioExtension {
  if (quality === 'flac' || quality === 'flac24bit' || quality === 'hires') return 'flac'
  if (quality === 'wav') return 'wav'
  return 'mp3'
}

async function detectAudioExtension(filePath: string, expectedExtension: AudioExtension): Promise<AudioExtension> {
  const file = await open(filePath, 'r')
  try {
    const buffer = Buffer.alloc(16)
    const { bytesRead } = await file.read(buffer, 0, buffer.length, 0)
    const detected = detectAudioHeader(buffer.subarray(0, bytesRead), expectedExtension)
    if (!detected) {
      throw new AppError('DOWNLOAD_INVALID_RESPONSE', '下载内容不是可识别的音频文件')
    }
    return detected
  } finally {
    await file.close()
  }
}

function detectAudioHeader(buffer: Buffer, expectedExtension: AudioExtension): AudioExtension | null {
  if (buffer.subarray(0, 3).toString('ascii') === 'ID3') return 'mp3'
  if (buffer.length >= 2 && buffer[0] === 0xff && (buffer[1]! & 0xe0) === 0xe0) {
    return expectedExtension === 'aac' ? 'aac' : 'mp3'
  }
  if (buffer.subarray(0, 4).toString('ascii') === 'fLaC') return 'flac'
  if (buffer.subarray(0, 4).toString('ascii') === 'OggS') return 'ogg'
  if (buffer.subarray(0, 4).toString('ascii') === 'RIFF') return 'wav'
  if (buffer.length >= 8 && buffer.subarray(4, 8).toString('ascii') === 'ftyp') return 'm4a'
  return null
}

function isAudioExtension(value: string): value is AudioExtension {
  return ['mp3', 'm4a', 'flac', 'wav', 'ogg', 'aac'].includes(value)
}

async function pathExists(path: string): Promise<boolean> {
  try {
    await access(path)
    return true
  } catch {
    return false
  }
}

async function fileSize(path: string): Promise<number> {
  try {
    return (await stat(path)).size
  } catch {
    return 0
  }
}

interface PartialMetadata {
  validator: string
  origin: string
}

async function prepareResumeState(partPath: string, metadataPath: string, origin: string): Promise<{ partialSize: number; metadata: PartialMetadata | null }> {
  const partialSize = await fileSize(partPath)
  if (partialSize <= 0) {
    await rm(metadataPath, { force: true })
    return { partialSize: 0, metadata: null }
  }
  const metadata = await readPartialMetadata(metadataPath)
  if (!metadata || metadata.origin !== origin) {
    await clearPartialFiles(partPath, metadataPath)
    return { partialSize: 0, metadata: null }
  }
  return { partialSize, metadata }
}

async function readPartialMetadata(metadataPath: string): Promise<PartialMetadata | null> {
  try {
    const value = JSON.parse(await readFile(metadataPath, 'utf8')) as Partial<PartialMetadata>
    return typeof value.validator === 'string' && value.validator.length > 0
      && typeof value.origin === 'string' && value.origin.length > 0
      ? { validator: value.validator, origin: value.origin }
      : null
  } catch {
    return null
  }
}

async function savePartialMetadata(metadataPath: string, metadata: PartialMetadata): Promise<void> {
  try {
    await writeFile(metadataPath, JSON.stringify(metadata), 'utf8')
  } catch {
    await rm(metadataPath, { force: true })
  }
}

async function clearPartialFiles(partPath: string, metadataPath: string): Promise<void> {
  await Promise.all([
    rm(partPath, { force: true }),
    rm(metadataPath, { force: true })
  ])
}

function parsePositiveInteger(value: string | null): number | null {
  if (!value || !/^\d+$/.test(value)) return null
  const parsed = Number(value)
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : null
}

function parseRangeTotal(value: string | null): number | null {
  const match = value?.match(/^bytes \d+-\d+\/(\d+)$/)
  return match?.[1] ? parsePositiveInteger(match[1]) : null
}

function isAbortError(error: unknown): boolean {
  return error instanceof Error && error.name === 'AbortError'
}

function createAbortError(): Error {
  return new DOMException('下载已取消', 'AbortError')
}

async function delay(milliseconds: number, signal?: AbortSignal): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(resolve, milliseconds)
    signal?.addEventListener(
      'abort',
      () => {
        clearTimeout(timer)
        reject(createAbortError())
      },
      { once: true }
    )
  })
}
