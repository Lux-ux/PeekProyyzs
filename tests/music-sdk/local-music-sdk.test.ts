import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterAll, describe, expect, it } from 'vitest'
import { bundleMusicSdkPlatform } from '../../src/music-sdk/bundle-music-sdk.js'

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
})
