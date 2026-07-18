import { readFile, mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { describe, expect, it } from 'vitest'
import { bundleMusicSdkPlatform } from '../../src/music-sdk/bundle-music-sdk.js'
import { loadLxSource } from '../../src/source-runtime/lx-runtime.js'

const sdkRoot = process.env.PEEKPRO_MUSIC_SDK_ROOT
const sourcePath = process.env.PEEKPRO_LX_SOURCE_PATH
const runOnlineCheck = process.env.PEEKPRO_RUN_ONLINE_SOURCE === '1'

describe.runIf(Boolean(sdkRoot && sourcePath && runOnlineCheck))('本机 LX 音源端到端兼容性', () => {
  it('使用 musicSdk 搜索结果解析公开歌曲地址', async () => {
    if (!sdkRoot || !sourcePath) throw new Error('缺少本机兼容测试路径')
    const outputDirectory = await mkdtemp(join(tmpdir(), 'peekpro-source-resolution-'))
    let runtime: Awaited<ReturnType<typeof loadLxSource>> | undefined

    try {
      const outputFile = join(outputDirectory, 'wy.mjs')
      await bundleMusicSdkPlatform({ sdkRoot, platformId: 'wy', outputFile })
      const sdkModule = await import(`${pathToFileURL(outputFile).href}?test=${Date.now()}`)
      const searchResult = await sdkModule.default.musicSearch.search('晴天 周杰伦', 1, 5)
      const firstSong = searchResult.list[0]
      expect(firstSong).toBeTruthy()

      runtime = await loadLxSource(await readFile(sourcePath, 'utf8'), { timeoutMs: 20_000 })
      expect(runtime.sources.wy?.qualitys).toContain('128k')

      await expect(
        runtime.requestMusicUrl({
          sourceId: 'wy',
          quality: '128k',
          musicInfo: firstSong
        })
      ).resolves.toMatch(/^https?:\/\//)
    } finally {
      if (runtime) await runtime.dispose()
      await rm(outputDirectory, { recursive: true, force: true })
    }
  }, 60_000)
})
