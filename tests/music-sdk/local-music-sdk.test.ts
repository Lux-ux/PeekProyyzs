import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { bundleMusicSdkPlatform } from '../../src/music-sdk/bundle-music-sdk.js'
import { MusicService, parseMusicLink } from '../../src/music-sdk/music-service.js'

const localSdkRoot = process.env.PEEKPRO_MUSIC_SDK_ROOT
const runOnlineCheck = process.env.PEEKPRO_RUN_ONLINE_MUSIC_SDK === '1'
let outputDirectory: string | undefined

afterAll(async () => {
  if (outputDirectory) await rm(outputDirectory, { recursive: true, force: true })
})

describe.runIf(Boolean(localSdkRoot))('本机 musicSdk 兼容性', () => {
  it('打包网易平台并暴露搜索和歌词能力', async () => {
    if (!localSdkRoot) throw new Error('缺少 PEEKPRO_MUSIC_SDK_ROOT')
    outputDirectory = await mkdtemp(join(tmpdir(), 'peekpro-local-sdk-'))
    const outputFile = join(outputDirectory, 'wy.mjs')

    await bundleMusicSdkPlatform({
      sdkRoot: localSdkRoot,
      platformId: 'wy',
      outputFile
    })

    const bundledModule = await import(`${pathToFileURL(outputFile).href}?test=${Date.now()}`)
    expect(bundledModule.default.musicSearch.search).toBeTypeOf('function')
    expect(bundledModule.default.songList.search).toBeTypeOf('function')
    expect(bundledModule.default.getLyric).toBeTypeOf('function')
  })

  it.runIf(runOnlineCheck)('使用真实公开接口完成搜索和歌词读取', async () => {
    if (!localSdkRoot) throw new Error('缺少 PEEKPRO_MUSIC_SDK_ROOT')
    outputDirectory = await mkdtemp(join(tmpdir(), 'peekpro-local-sdk-online-'))
    const outputFile = join(outputDirectory, 'wy.mjs')
    await bundleMusicSdkPlatform({ sdkRoot: localSdkRoot, platformId: 'wy', outputFile })

    const bundledModule = await import(`${pathToFileURL(outputFile).href}?online=${Date.now()}`)
    const searchResult = await bundledModule.default.musicSearch.search('晴天 周杰伦', 1, 5)
    expect(searchResult.list.length).toBeGreaterThan(0)

    const firstSong = searchResult.list[0]
    const lyricRequest = bundledModule.default.getLyric(firstSong)
    const lyricResult = await lyricRequest.promise
    expect(lyricResult.lyric).toContain('[')
  })

  it.runIf(runOnlineCheck)('通过 MusicService 搜索并读取公开歌单', async () => {
    if (!localSdkRoot) throw new Error('缺少 PEEKPRO_MUSIC_SDK_ROOT')
    outputDirectory = await mkdtemp(join(tmpdir(), 'peekpro-music-service-online-'))
    const service = new MusicService(localSdkRoot, join(outputDirectory, 'bundles'))

    const tracks = await service.search('晴天 周杰伦', ['wy'], 5)
    expect(tracks.length).toBeGreaterThan(0)
    await expect(service.getLyric(tracks[0]!)).resolves.toContain('[')

    const playlists = await service.searchPlaylists('周杰伦', ['wy'], 5)
    expect(playlists.length).toBeGreaterThan(0)
    const searchedPlaylist = await service.getPlaylistById('wy', playlists[0]!.id)
    expect(searchedPlaylist.tracks.length).toBeGreaterThan(0)

    const playlist = await service.getPlaylist(
      parseMusicLink('https://music.163.com/playlist?id=3778678')
    )
    expect(playlist.name.length).toBeGreaterThan(0)
    expect(playlist.tracks.length).toBeGreaterThan(0)
  }, 60_000)

  it.runIf(runOnlineCheck)('聚合其他 musicSdk 平台的搜索结果', async () => {
    if (!localSdkRoot) throw new Error('缺少 PEEKPRO_MUSIC_SDK_ROOT')
    outputDirectory = await mkdtemp(join(tmpdir(), 'peekpro-music-service-platforms-'))
    const service = new MusicService(localSdkRoot, join(outputDirectory, 'bundles'))

    const tracks = await service.search('晴天', ['tx', 'kw', 'kg', 'mg'], 3)
    const platforms = new Set(tracks.map((track) => track.source))
    expect(platforms.size).toBeGreaterThanOrEqual(2)
  }, 60_000)
})
