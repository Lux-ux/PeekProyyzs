import { createServer } from 'node:http'
import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, describe, expect, it } from 'vitest'
import type { MusicTrack } from '../../src/shared/contracts.js'
import { SourceManager, readTextResponseWithLimit } from '../../src/source-management/source-manager.js'
import { AppDatabase } from '../../src/storage/database.js'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) => rm(directory, { recursive: true, force: true }))
  )
})

function sourceScript(name: string, marker: string): string {
  return `
    const { EVENT_NAMES, on, send } = globalThis.lx
    on(EVENT_NAMES.request, ({ info }) => Promise.resolve('https://media.example.test/${marker}/' + info.musicInfo.id + '.mp3'))
    send(EVENT_NAMES.inited, {
      sources: {
        wy: { name: '${name}', type: 'music', actions: ['musicUrl'], qualitys: ['128k', '320k'] }
      }
    })
  `
}

function requestSourceScript(name: string, endpoint: string): string {
  return `
    const { EVENT_NAMES, on, send, request } = globalThis.lx
    on(EVENT_NAMES.request, () => new Promise((resolve, reject) => {
      request('${endpoint}', { timeout: 2000 }, (error, response) => {
        if (error) return reject(error)
        resolve(response.body)
      })
    }))
    send(EVENT_NAMES.inited, {
      sources: {
        wy: { name: '${name}', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] }
      }
    })
  `
}

async function createManager(timeoutMs = 1_000): Promise<{ manager: SourceManager; database: AppDatabase; directory: string }> {
  const directory = await mkdtemp(join(tmpdir(), 'peekpro-source-manager-'))
  temporaryDirectories.push(directory)
  const database = new AppDatabase(join(directory, 'app.db'))
  return { manager: new SourceManager(database, timeoutMs), database, directory }
}

describe('SourceManager', () => {
  it('在线脚本响应超过上限时立即停止读取', async () => {
    let cancelled = false
    const response = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3, 4]))
        controller.enqueue(new Uint8Array([5, 6, 7, 8]))
      },
      cancel() {
        cancelled = true
      }
    }))

    await expect(readTextResponseWithLimit(response, 6)).rejects.toMatchObject({
      code: 'SOURCE_INIT_INVALID'
    })
    expect(cancelled).toBe(true)
  })

  it('导入本地 LX 脚本并持久化能力声明', async () => {
    const { manager, database, directory } = await createManager()
    const sourcePath = join(directory, '测试音源.js')
    await writeFile(sourcePath, sourceScript('测试网易源', 'v1'), 'utf8')

    const imported = await manager.importLocalFile(sourcePath)

    expect(imported).toMatchObject({
      name: '测试音源',
      origin: 'local',
      enabled: true,
      sourceIds: ['wy'],
      qualities: ['128k', '320k']
    })
    expect(manager.listSources()).toHaveLength(1)
    database.close()
  })

  it('拒绝没有调用 inited 的脚本', async () => {
    const { manager, database, directory } = await createManager(100)
    const sourcePath = join(directory, '非法音源.js')
    await writeFile(sourcePath, 'globalThis.value = 1', 'utf8')

    await expect(manager.importLocalFile(sourcePath)).rejects.toMatchObject({
      code: 'SOURCE_INIT_TIMEOUT'
    })
    expect(manager.listSources()).toEqual([])
    database.close()
  })

  it('拒绝没有 musicUrl 下载动作的音源', async () => {
    const { manager, database, directory } = await createManager()
    const sourcePath = join(directory, '无下载动作.js')
    await writeFile(sourcePath, `
      globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
        sources: {
          wy: { name: '仅歌词源', type: 'music', actions: ['lyric'], qualitys: ['128k'] }
        }
      })
    `, 'utf8')

    await expect(manager.importLocalFile(sourcePath)).rejects.toMatchObject({
      code: 'SOURCE_INIT_INVALID'
    })
    expect(manager.listSources()).toEqual([])
    database.close()
  })

  it('独立测试音源并持久化测速状态', async () => {
    const { manager, database, directory } = await createManager()
    const sourcePath = join(directory, '测速音源.js')
    await writeFile(sourcePath, sourceScript('测速源', 'speed'), 'utf8')
    const imported = await manager.importLocalFile(sourcePath)

    const tested = await manager.testSource(imported.id)

    expect(tested.lastTestedAt).toBeDefined()
    expect(tested.latencyMs).toBeTypeOf('number')
    expect(tested.lastError).toBeUndefined()
    expect(manager.getSource(imported.id)).toMatchObject({
      lastTestedAt: tested.lastTestedAt,
      latencyMs: tested.latencyMs
    })
    database.close()
  })

  it('音源测试失败时持久化可读原因', async () => {
    const { manager, database, directory } = await createManager(100)
    const sourcePath = join(directory, '失效音源.js')
    await writeFile(sourcePath, sourceScript('失效源', 'broken'), 'utf8')
    const imported = await manager.importLocalFile(sourcePath)
    const stored = manager.getSource(imported.id)!
    database.saveSource({ ...stored, script: 'globalThis.value = 1' })

    const tested = await manager.testSource(imported.id)

    expect(tested.lastTestedAt).toBeDefined()
    expect(tested.lastError).toContain('限定时间')
    expect(manager.getSource(imported.id)?.lastError).toBe(tested.lastError)
    database.close()
  })

  it('在线更新必须确认后才应用并支持回退', async () => {
    const { manager, database } = await createManager()
    let currentScript = sourceScript('在线源 v1', 'v1')
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/javascript; charset=utf-8')
      response.end(currentScript)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const imported = await manager.importOnlineUrl(`http://127.0.0.1:${address.port}/source.js`, '在线测试源')
      const originalHash = imported.hash
      currentScript = sourceScript('在线源 v2', 'v2')

      const update = await manager.checkOnlineUpdate(imported.id)
      expect(update).toMatchObject({ changed: true, oldHash: originalHash })
      expect(manager.getSource(imported.id)?.hash).toBe(originalHash)

      await manager.applyOnlineUpdate(imported.id, update.newHash)
      expect(manager.getSource(imported.id)?.hash).toBe(update.newHash)

      await manager.rollbackSource(imported.id)
      expect(manager.getSource(imported.id)?.hash).toBe(originalHash)
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
      database.close()
    }
  })

  it('选择最快音源并在缓存期内跳过重复测速', async () => {
    const { manager, database, directory } = await createManager()
    let slowRequests = 0
    let fastRequests = 0
    const server = createServer((request, response) => {
      const isSlow = request.url === '/slow'
      if (isSlow) slowRequests += 1
      else fastRequests += 1
      setTimeout(() => {
        response.end(
          isSlow
            ? 'https://media.example.test/slow.mp3'
            : 'https://media.example.test/fast.mp3'
        )
      }, isSlow ? 80 : 5)
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('测试服务启动失败')
      const slowPath = join(directory, '慢源.js')
      const fastPath = join(directory, '快源.js')
      await writeFile(
        slowPath,
        requestSourceScript('慢源', `http://127.0.0.1:${address.port}/slow`),
        'utf8'
      )
      await writeFile(
        fastPath,
        requestSourceScript('快源', `http://127.0.0.1:${address.port}/fast`),
        'utf8'
      )
      await manager.importLocalFile(slowPath)
      const fastSource = await manager.importLocalFile(fastPath)
      const track: MusicTrack = {
        id: 'song-1',
        source: 'wy',
        name: '测试歌曲',
        artist: '测试歌手',
        qualities: ['128k'],
        raw: { songmid: 'song-1' }
      }

      await expect(manager.resolveMusicUrl(track, '128k')).resolves.toMatchObject({
        sourceRecordId: fastSource.id,
        url: 'https://media.example.test/fast.mp3'
      })
      await manager.resolveMusicUrl(track, '128k')

      expect(slowRequests).toBe(1)
      expect(fastRequests).toBe(2)
      expect(manager.getSource(fastSource.id)?.latencyMs).toBeTypeOf('number')
      expect(manager.getSource(fastSource.id)?.lastError).toBeUndefined()
      await expect(manager.resolveMusicUrl(track, '128k', new Set([fastSource.id]))).resolves.toMatchObject({
        url: 'https://media.example.test/slow.mp3'
      })
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
      database.close()
    }
  })

  it('按平台精确校验脚本声明的音质能力', async () => {
    const { manager, database, directory } = await createManager()
    const sourcePath = join(directory, '交叉能力音源.js')
    await writeFile(sourcePath, `
      const { EVENT_NAMES, on, send } = globalThis.lx
      on(EVENT_NAMES.request, () => Promise.resolve('https://media.example.test/song.flac'))
      send(EVENT_NAMES.inited, {
        sources: {
          wy: { name: '网易源', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] },
          tx: { name: 'QQ源', type: 'music', actions: ['musicUrl'], qualitys: ['flac'] }
        }
      })
    `, 'utf8')
    await manager.importLocalFile(sourcePath)
    const track: MusicTrack = {
      id: 'song-1',
      source: 'wy',
      name: '测试歌曲',
      artist: '测试歌手',
      qualities: ['128k', 'flac'],
      raw: {}
    }

    await expect(manager.resolveMusicUrl(track, 'flac')).rejects.toMatchObject({
      code: 'SOURCE_REQUEST_FAILED'
    })
    database.close()
  })
})
