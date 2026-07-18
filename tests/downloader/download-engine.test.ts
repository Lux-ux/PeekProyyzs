import { createServer } from 'node:http'
import { mkdtemp, readFile, rm, stat, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { MusicTrack } from '../../src/shared/contracts.js'
import { DownloadEngine, createSafeBaseName } from '../../src/downloader/download-engine.js'

const temporaryDirectories: string[] = []
const validMp3 = Buffer.concat([Buffer.from('ID3'), Buffer.alloc(2045, 7)])
const validFlac = Buffer.concat([Buffer.from('fLaC'), Buffer.alloc(2044, 7)])

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

async function createDirectory(): Promise<string> {
  const directory = await mkdtemp(join(tmpdir(), 'peekpro-download-engine-'))
  temporaryDirectories.push(directory)
  return directory
}

function track(name = '晴天', artist = '周杰伦'): MusicTrack {
  return {
    id: 'song-1',
    source: 'wy',
    name,
    artist,
    qualities: ['128k'],
    raw: { songmid: 'song-1' }
  }
}

describe('createSafeBaseName', () => {
  it('清理 Windows 非法字符和保留名', () => {
    expect(createSafeBaseName(track('CON:测试?', '歌手/甲'))).toBe('_CON_测试_ - 歌手_甲')
  })
})

describe('DownloadEngine', () => {
  it('同名正式文件存在时直接跳过', async () => {
    const directory = await createDirectory()
    const outputPath = join(directory, '晴天 - 周杰伦.mp3')
    await writeFile(outputPath, validMp3)
    let resolveCount = 0

    const result = await new DownloadEngine().downloadTrack({
      track: track(),
      quality: '128k',
      targetDirectory: directory,
      resolveUrl: async () => {
        resolveCount += 1
        return 'https://media.example.test/song.mp3'
      }
    })

    expect(result.status).toBe('skipped')
    expect(resolveCount).toBe(1)
    expect(await readFile(outputPath)).toEqual(validMp3)
  })

  it('下载并校验音频后原子生成正式文件', async () => {
    const directory = await createDirectory()
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'audio/mpeg')
      response.setHeader('content-length', String(validMp3.length))
      response.end(validMp3)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const result = await new DownloadEngine().downloadTrack({
        track: track(),
        quality: '128k',
        targetDirectory: directory,
        resolveUrl: async () => `http://127.0.0.1:${address.port}/song.mp3`
      })

      expect(result.status).toBe('completed')
      expect(await readFile(join(directory, '晴天 - 周杰伦.mp3'))).toEqual(validMp3)
      await expect(stat(join(directory, '晴天 - 周杰伦.128k.part'))).rejects.toMatchObject({
        code: 'ENOENT'
      })
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('无扩展下载地址按实际音频签名保存正确扩展名', async () => {
    const directory = await createDirectory()
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/octet-stream')
      response.setHeader('content-length', String(validFlac.length))
      response.end(validFlac)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const result = await new DownloadEngine().downloadTrack({
        track: { ...track(), qualities: ['flac'] },
        quality: 'flac',
        targetDirectory: directory,
        resolveUrl: async () => `http://127.0.0.1:${address.port}/signed-stream`
      })

      expect(result.outputPath).toBe(join(directory, '晴天 - 周杰伦.flac'))
      expect(await readFile(result.outputPath)).toEqual(validFlac)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('已有 part 文件时使用 Range 续传', async () => {
    const directory = await createDirectory()
    const partialLength = 512
    let receivedRange: string | undefined
    let receivedIfRange: string | undefined
    const server = createServer((request, response) => {
      receivedRange = request.headers.range
      receivedIfRange = request.headers['if-range']
      response.statusCode = 206
      response.setHeader('etag', '"track-v1"')
      response.setHeader('content-type', 'audio/mpeg')
      response.setHeader('content-range', `bytes ${partialLength}-${validMp3.length - 1}/${validMp3.length}`)
      response.setHeader('content-length', String(validMp3.length - partialLength))
      response.end(validMp3.subarray(partialLength))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const partPath = join(directory, '晴天 - 周杰伦.128k.part')
      await writeFile(partPath, validMp3.subarray(0, partialLength))
      await writeFile(`${partPath}.json`, JSON.stringify({
        validator: '"track-v1"',
        origin: `http://127.0.0.1:${address.port}`
      }))
      await new DownloadEngine().downloadTrack({
        track: track(),
        quality: '128k',
        targetDirectory: directory,
        resolveUrl: async () => `http://127.0.0.1:${address.port}/song.mp3`
      })

      expect(receivedRange).toBe(`bytes=${partialLength}-`)
      expect(receivedIfRange).toBe('"track-v1"')
      expect(await readFile(join(directory, '晴天 - 周杰伦.mp3'))).toEqual(validMp3)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('服务器返回 416 时清理旧片段并从头下载当前歌曲', async () => {
    const directory = await createDirectory()
    const partialLength = 512
    let requestCount = 0
    const receivedRanges: Array<string | undefined> = []
    const server = createServer((request, response) => {
      requestCount += 1
      receivedRanges.push(request.headers.range)
      if (requestCount === 1) {
        response.statusCode = 416
        response.end()
        return
      }
      response.setHeader('etag', '"track-v2"')
      response.setHeader('content-type', 'audio/mpeg')
      response.setHeader('content-length', String(validMp3.length))
      response.end(validMp3)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const partPath = join(directory, '晴天 - 周杰伦.128k.part')
      await writeFile(partPath, validMp3.subarray(0, partialLength))
      await writeFile(`${partPath}.json`, JSON.stringify({
        validator: '"track-v1"',
        origin: `http://127.0.0.1:${address.port}`
      }))

      const result = await new DownloadEngine({ maxAttempts: 1 }).downloadTrack({
        track: track(),
        quality: '128k',
        targetDirectory: directory,
        resolveUrl: async () => `http://127.0.0.1:${address.port}/song.mp3`
      })

      expect(result.status).toBe('completed')
      expect(receivedRanges).toEqual([`bytes=${partialLength}-`, undefined])
      expect(await readFile(result.outputPath)).toEqual(validMp3)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('缺少续传校验信息时丢弃旧片段而不是直接拼接', async () => {
    const directory = await createDirectory()
    const partPath = join(directory, '晴天 - 周杰伦.128k.part')
    await writeFile(partPath, Buffer.concat([Buffer.from('ID3'), Buffer.alloc(128, 1)]))
    let receivedRange: string | undefined
    const server = createServer((request, response) => {
      receivedRange = request.headers.range
      response.setHeader('content-type', 'audio/mpeg')
      response.setHeader('content-length', String(validMp3.length))
      response.end(validMp3)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const result = await new DownloadEngine().downloadTrack({
        track: track(),
        quality: '128k',
        targetDirectory: directory,
        resolveUrl: async () => `http://127.0.0.1:${address.port}/song.mp3`
      })

      expect(receivedRange).toBeUndefined()
      expect(await readFile(result.outputPath)).toEqual(validMp3)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('HTML 错误页不得生成正式音频', async () => {
    const directory = await createDirectory()
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'text/html')
      response.end('<html>error</html>')
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const engine = new DownloadEngine({ maxAttempts: 1 })

      await expect(
        engine.downloadTrack({
          track: track(),
          quality: '128k',
          targetDirectory: directory,
          resolveUrl: async () => `http://127.0.0.1:${address.port}/error.mp3`
        })
      ).rejects.toMatchObject({ code: 'DOWNLOAD_INVALID_RESPONSE' })
      await expect(stat(join(directory, '晴天 - 周杰伦.mp3'))).rejects.toMatchObject({
        code: 'ENOENT'
      })
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('失败重试时重新解析音源地址', async () => {
    const directory = await createDirectory()
    const server = createServer((request, response) => {
      if (request.url === '/bad.mp3') {
        response.statusCode = 503
        response.end('unavailable')
        return
      }
      response.setHeader('content-type', 'audio/mpeg')
      response.end(validMp3)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      let resolveCount = 0
      let failedAttempts = 0
      const result = await new DownloadEngine({ maxAttempts: 2, retryDelayMs: 0 }).downloadTrack({
        track: track(),
        quality: '128k',
        targetDirectory: directory,
        resolveUrl: async () => {
          resolveCount += 1
          const path = resolveCount === 1 ? 'bad.mp3' : 'good.mp3'
          return `http://127.0.0.1:${address.port}/${path}`
        },
        onAttemptFailed: () => { failedAttempts += 1 }
      })

      expect(result.status).toBe('completed')
      expect(resolveCount).toBe(2)
      expect(failedAttempts).toBe(1)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })
})
