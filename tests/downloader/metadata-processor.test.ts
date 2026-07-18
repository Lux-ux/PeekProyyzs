import { spawn } from 'node:child_process'
import { mkdtemp, readFile, rm, stat } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import ffmpegPath from 'ffmpeg-static'
import { afterEach, describe, expect, it } from 'vitest'
import type { MusicTrack } from '../../src/shared/contracts.js'
import { MetadataProcessor, writeLrcFile } from '../../src/downloader/metadata-processor.js'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'peekpro-metadata-'))
  temporaryDirectories.push(directory)
  return directory
}

const track: MusicTrack = {
  id: 'song-1',
  source: 'wy',
  name: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  qualities: ['128k'],
  raw: { songmid: 'song-1' }
}

describe('writeLrcFile', () => {
  it('在音频旁保存同名 LRC', async () => {
    const directory = await createDirectory()
    const audioPath = join(directory, '晴天 - 周杰伦.mp3')

    const lrcPath = await writeLrcFile(audioPath, '[00:00.00]晴天')

    expect(lrcPath).toBe(join(directory, '晴天 - 周杰伦.lrc'))
    expect(await readFile(lrcPath, 'utf8')).toBe('[00:00.00]晴天')
  })
})

describe.runIf(Boolean(ffmpegPath))('MetadataProcessor', () => {
  it('写入歌曲信息并保留可播放音频', async () => {
    if (!ffmpegPath) throw new Error('ffmpeg-static 不可用')
    const directory = await createDirectory()
    const audioPath = join(directory, '晴天 - 周杰伦.mp3')
    await run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=0.2',
      '-q:a',
      '9',
      audioPath
    ])

    const processor = new MetadataProcessor(ffmpegPath)
    await processor.writeMetadata({ audioPath, track })

    expect((await stat(audioPath)).size).toBeGreaterThan(0)
    const metadata = await run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      audioPath,
      '-f',
      'ffmetadata',
      '-'
    ])
    expect(metadata).toContain('title=晴天')
    expect(metadata).toContain('artist=周杰伦')
  }, 30_000)

  it.each([
    { extension: 'm4a', codec: 'aac' },
    { extension: 'flac', codec: 'flac' }
  ])('为 $extension 写入歌曲信息和封面', async ({ extension, codec }) => {
    if (!ffmpegPath) throw new Error('ffmpeg-static 不可用')
    const directory = await createDirectory()
    const audioPath = join(directory, `晴天 - 周杰伦.${extension}`)
    const coverPath = join(directory, 'cover.jpg')
    await run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'sine=frequency=440:duration=0.2',
      '-c:a',
      codec,
      audioPath
    ])
    await run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-f',
      'lavfi',
      '-i',
      'color=c=blue:s=64x64:d=0.1',
      '-frames:v',
      '1',
      coverPath
    ])

    const processor = new MetadataProcessor(ffmpegPath)
    await processor.writeMetadata({
      audioPath,
      track,
      coverData: await readFile(coverPath)
    })

    const metadata = await run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      audioPath,
      '-f',
      'ffmetadata',
      '-'
    ])
    expect(metadata).toContain('title=晴天')
    expect(metadata).toContain('artist=周杰伦')
    await expect(run(ffmpegPath, [
      '-hide_banner',
      '-loglevel',
      'error',
      '-i',
      audioPath,
      '-map',
      '0:v:0',
      '-frames:v',
      '1',
      '-f',
      'null',
      '-'
    ])).resolves.toBe('')
  }, 30_000)
})

async function run(executable: string, args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const process = spawn(executable, args, { windowsHide: true })
    let output = ''
    let errorOutput = ''
    process.stdout.setEncoding('utf8')
    process.stderr.setEncoding('utf8')
    process.stdout.on('data', (chunk: string) => {
      output += chunk
    })
    process.stderr.on('data', (chunk: string) => {
      errorOutput += chunk
    })
    process.on('error', reject)
    process.on('close', (code) => {
      if (code === 0) resolve(output)
      else reject(new Error(`ffmpeg 退出码 ${code}: ${errorOutput}`))
    })
  })
}
