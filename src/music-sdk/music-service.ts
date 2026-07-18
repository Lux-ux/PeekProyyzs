import { mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import {
  musicTrackSchema,
  playlistSummarySchema,
  playlistSchema,
  qualitySchema,
  type AudioQuality,
  type MusicTrack,
  type Playlist,
  type PlaylistSummary
} from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'
import { bundleMusicSdkPlatform } from './bundle-music-sdk.js'

export type SupportedPlatform = 'wy' | 'tx' | 'kw' | 'kg' | 'mg'
export type MusicLinkResourceType = 'song' | 'playlist'

export interface ParsedMusicLink {
  platform: SupportedPlatform
  resourceType: MusicLinkResourceType
  id: string
}

interface RawSearchResult {
  list?: unknown[]
}

interface RawPlaylistResult extends RawSearchResult {
  info?: {
    name?: unknown
    img?: unknown
  }
}

interface MusicSdkPlatformModule {
  musicSearch?: {
    search(keyword: string, page: number, limit: number): Promise<RawSearchResult>
  }
  songList?: {
    search(keyword: string, page: number, limit: number): Promise<RawSearchResult>
    getListDetail(id: string, page: number): Promise<RawPlaylistResult>
  }
  getLyric?(track: Record<string, unknown>): unknown
}

interface RequestObject<T> {
  promise: Promise<T>
}

export class MusicService {
  private readonly modules = new Map<SupportedPlatform, MusicSdkPlatformModule>()

  constructor(
    private readonly sdkRoot: string,
    private readonly cacheDirectory: string
  ) {}

  async search(
    keyword: string,
    platforms: SupportedPlatform[] = ['wy', 'tx', 'kw', 'kg', 'mg'],
    limit = 20
  ): Promise<MusicTrack[]> {
    const normalizedKeyword = keyword.trim()
    if (!normalizedKeyword) throw new AppError('INVALID_INPUT', '请输入搜索关键词')
    const uniquePlatforms = Array.from(new Set(platforms))
    const results = await Promise.allSettled(
      uniquePlatforms.map(async (platform) => {
        const module = await this.loadPlatform(platform)
        if (!module.musicSearch) return []
        const result = await module.musicSearch.search(normalizedKeyword, 1, limit)
        return (result.list ?? [])
          .map((item) => normalizeMusicTrack(item, platform))
          .filter((track): track is MusicTrack => track !== null)
      })
    )
    const successful = results
      .filter((result): result is PromiseFulfilledResult<MusicTrack[]> => result.status === 'fulfilled')
    if (successful.length === 0) {
      throw new AppError('SOURCE_REQUEST_FAILED', '全部歌曲搜索平台均请求失败')
    }
    return successful.flatMap((result) => result.value)
  }

  async searchPlaylists(
    keyword: string,
    platforms: SupportedPlatform[] = ['wy', 'tx', 'kw', 'kg', 'mg'],
    limit = 20
  ): Promise<PlaylistSummary[]> {
    const normalizedKeyword = keyword.trim()
    if (!normalizedKeyword) throw new AppError('INVALID_INPUT', '请输入搜索关键词')
    const uniquePlatforms = Array.from(new Set(platforms))
    const results = await Promise.allSettled(
      uniquePlatforms.map(async (platform) => {
        const module = await this.loadPlatform(platform)
        if (!module.songList?.search) return []
        const result = await module.songList.search(normalizedKeyword, 1, limit)
        return (result.list ?? [])
          .map((item) => normalizePlaylistSummary(item, platform))
          .filter((playlist): playlist is PlaylistSummary => playlist !== null)
      })
    )
    const successful = results
      .filter((result): result is PromiseFulfilledResult<PlaylistSummary[]> => result.status === 'fulfilled')
    if (successful.length === 0) {
      throw new AppError('SOURCE_REQUEST_FAILED', '全部歌单搜索平台均请求失败')
    }
    return successful.flatMap((result) => result.value)
  }

  async getPlaylist(link: ParsedMusicLink): Promise<Playlist> {
    if (link.resourceType !== 'playlist') {
      throw new AppError('INVALID_INPUT', '该链接不是歌单链接')
    }
    const module = await this.loadPlatform(link.platform)
    if (!module.songList) throw new AppError('NOT_FOUND', '当前平台不支持歌单读取')
    const result = await module.songList.getListDetail(link.id, 1)
    const tracks = (result.list ?? [])
      .map((item) => normalizeMusicTrack(item, link.platform))
      .filter((track): track is MusicTrack => track !== null)
    const playlist = playlistSchema.safeParse({
      id: link.id,
      source: link.platform,
      name:
        typeof result.info?.name === 'string' && result.info.name.trim()
          ? result.info.name
          : `${link.platform.toUpperCase()} 歌单 ${link.id}`,
      coverUrl: typeof result.info?.img === 'string' ? result.info.img : undefined,
      tracks
    })
    if (!playlist.success) {
      throw new AppError('SOURCE_REQUEST_FAILED', '歌单数据格式无效', { cause: playlist.error })
    }
    return playlist.data
  }

  async getPlaylistById(platform: SupportedPlatform, id: string): Promise<Playlist> {
    return this.getPlaylist({ platform, resourceType: 'playlist', id })
  }

  async getSongFromLink(link: ParsedMusicLink): Promise<MusicTrack> {
    if (link.resourceType !== 'song') throw new AppError('INVALID_INPUT', '该链接不是歌曲链接')
    if (link.platform !== 'wy') {
      throw new AppError('NOT_FOUND', '当前歌曲链接平台暂不支持直接解析')
    }
    const response = await fetch(
      `https://music.163.com/api/song/detail/?ids=${encodeURIComponent(`[${link.id}]`)}`,
      { headers: { 'User-Agent': 'Mozilla/5.0' } }
    )
    if (!response.ok) throw new AppError('SOURCE_REQUEST_FAILED', '歌曲链接解析失败')
    const payload = (await response.json()) as unknown
    if (!isRecord(payload) || !Array.isArray(payload.songs) || payload.songs.length === 0) {
      throw new AppError('NOT_FOUND', '没有找到链接对应的歌曲')
    }
    const track = normalizeMusicTrack(payload.songs[0], 'wy')
    if (!track) throw new AppError('SOURCE_REQUEST_FAILED', '歌曲数据格式无效')
    return track
  }

  async getLyric(track: MusicTrack): Promise<string> {
    const module = await this.loadPlatform(track.source as SupportedPlatform)
    if (!module.getLyric) throw new AppError('NOT_FOUND', '当前平台不支持歌词读取')
    const result = module.getLyric(track.raw)
    const lyricResult = isRequestObject(result) ? await result.promise : await Promise.resolve(result)
    if (!isRecord(lyricResult) || typeof lyricResult.lyric !== 'string') {
      throw new AppError('SOURCE_REQUEST_FAILED', '歌词数据格式无效')
    }
    return lyricResult.lyric
  }

  private async loadPlatform(platform: SupportedPlatform): Promise<MusicSdkPlatformModule> {
    const cached = this.modules.get(platform)
    if (cached) return cached
    await mkdir(this.cacheDirectory, { recursive: true })
    const outputFile = join(this.cacheDirectory, `${platform}.mjs`)
    await bundleMusicSdkPlatform({
      sdkRoot: this.sdkRoot,
      platformId: platform,
      outputFile
    })
    const loaded = (await import(`${pathToFileURL(outputFile).href}?built=${Date.now()}`)) as unknown
    if (!isRecord(loaded) || !isRecord(loaded.default)) {
      throw new AppError('SOURCE_REQUEST_FAILED', `无法加载 ${platform} musicSdk`)
    }
    const module = loaded.default as MusicSdkPlatformModule
    this.modules.set(platform, module)
    return module
  }
}

export function normalizeMusicTrack(value: unknown, fallbackSource: string): MusicTrack | null {
  if (!isRecord(value)) return null
  const source = stringValue(value.source) || fallbackSource
  const id = stringValue(value.songmid ?? value.hash ?? value.rid ?? value.id ?? value.mid)
  const name = stringValue(value.name ?? value.songName ?? value.filename)
  const artist = normalizeArtist(value.singer ?? value.artist ?? value.artists)
  if (!source || !id || !name || !artist) return null

  const qualities = collectQualities(value)
  const candidate = {
    id,
    source,
    name,
    artist,
    album: stringValue(value.albumName ?? value.album) || undefined,
    durationSeconds: parseDuration(value.interval ?? value.duration),
    coverUrl: stringValue(value.img ?? value.pic ?? value.coverUrl) || undefined,
    qualities: qualities.length > 0 ? qualities : ['128k'],
    raw: value
  }
  const parsed = musicTrackSchema.safeParse(candidate)
  return parsed.success ? parsed.data : null
}

export function normalizePlaylistSummary(value: unknown, fallbackSource: string): PlaylistSummary | null {
  if (!isRecord(value)) return null
  const candidate = {
    id: stringValue(value.id ?? value.dissid ?? value.playlistid),
    source: stringValue(value.source) || fallbackSource,
    name: stringValue(value.name ?? value.dissname),
    author: stringValue(value.author ?? value.creator ?? value.nickname) || undefined,
    coverUrl: validUrlValue(value.img ?? value.pic ?? value.coverUrl),
    trackCount: nonnegativeInteger(value.total ?? value.song_count ?? value.songnum)
  }
  const parsed = playlistSummarySchema.safeParse(candidate)
  return parsed.success ? parsed.data : null
}

export function parseMusicLink(value: string): ParsedMusicLink {
  let url: URL
  try {
    url = new URL(value.trim())
  } catch {
    throw new AppError('INVALID_INPUT', '音乐链接格式无效')
  }
  const host = url.hostname.toLowerCase()
  const pathAndHash = `${url.pathname}${url.hash}`

  if (host.endsWith('music.163.com')) {
    const resourceType = /playlist/i.test(pathAndHash) ? 'playlist' : /song/i.test(pathAndHash) ? 'song' : null
    const id = url.searchParams.get('id') ?? new URLSearchParams(url.hash.split('?')[1] ?? '').get('id')
    if (resourceType && id && /^\d+$/.test(id)) return { platform: 'wy', resourceType, id }
  }

  if (host.endsWith('y.qq.com')) {
    const playlistMatch = pathAndHash.match(/(?:playlist|taoge)[/?]([A-Za-z0-9]+)/i)
    const songMatch = pathAndHash.match(/songDetail[/?]([A-Za-z0-9]+)/i)
    if (playlistMatch?.[1]) return { platform: 'tx', resourceType: 'playlist', id: playlistMatch[1] }
    if (songMatch?.[1]) return { platform: 'tx', resourceType: 'song', id: songMatch[1] }
  }

  if (host.endsWith('kuwo.cn')) {
    const playlistMatch = pathAndHash.match(/playlist_detail\/(\d+)/i)
    if (playlistMatch?.[1]) return { platform: 'kw', resourceType: 'playlist', id: playlistMatch[1] }
  }

  if (host.endsWith('kugou.com')) {
    const playlistMatch = pathAndHash.match(/special\/single\/(\d+)(?:\.html)?/i)
    if (playlistMatch?.[1]) return { platform: 'kg', resourceType: 'playlist', id: playlistMatch[1] }
  }

  throw new AppError('NOT_FOUND', '不支持的音乐链接')
}

function collectQualities(value: Record<string, unknown>): AudioQuality[] {
  const candidates: unknown[] = []
  if (Array.isArray(value.types)) {
    for (const item of value.types) {
      if (isRecord(item)) candidates.push(item.type)
      else candidates.push(item)
    }
  }
  if (isRecord(value._types)) candidates.push(...Object.keys(value._types))
  if (value.l || value.m || value.h) candidates.push('128k')
  if (value.h) candidates.push('320k')
  if (value.sq) candidates.push('flac')
  if (value.hr) candidates.push('flac24bit')

  return Array.from(
    new Set(
      candidates
        .map((candidate) => qualitySchema.safeParse(candidate))
        .filter((result) => result.success)
        .map((result) => result.data)
    )
  )
}

function normalizeArtist(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (!Array.isArray(value)) return ''
  return value
    .map((artist) => (isRecord(artist) ? stringValue(artist.name) : stringValue(artist)))
    .filter(Boolean)
    .join('、')
}

function parseDuration(value: unknown): number | undefined {
  if (typeof value === 'number' && Number.isFinite(value)) {
    return value > 10_000 ? Math.round(value / 1000) : Math.round(value)
  }
  if (typeof value !== 'string' || !/^\d{1,3}:\d{2}$/.test(value)) return undefined
  const [minutes, seconds] = value.split(':').map(Number)
  return (minutes ?? 0) * 60 + (seconds ?? 0)
}

function stringValue(value: unknown): string {
  if (typeof value === 'string') return value.trim()
  if (typeof value === 'number' && Number.isFinite(value)) return String(value)
  return ''
}

function validUrlValue(value: unknown): string | undefined {
  const candidate = stringValue(value)
  if (!candidate) return undefined
  try {
    return new URL(candidate).toString()
  } catch {
    return undefined
  }
}

function nonnegativeInteger(value: unknown): number | undefined {
  const parsed = typeof value === 'number' ? value : Number(value)
  return Number.isFinite(parsed) && parsed >= 0 ? Math.trunc(parsed) : undefined
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isRequestObject(value: unknown): value is RequestObject<unknown> {
  return isRecord(value) && value.promise instanceof Promise
}
