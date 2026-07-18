import { createServer } from 'node:http'
import { describe, expect, it } from 'vitest'
import { loadLxSource } from '../../src/source-runtime/lx-runtime.js'

const validSourceScript = `
const { EVENT_NAMES, on, send } = globalThis.lx

on(EVENT_NAMES.request, ({ action, source, info }) => {
  if (action !== 'musicUrl' || source !== 'wy') {
    throw new Error('action not support')
  }
  return Promise.resolve('https://media.example.test/' + info.musicInfo.id + '/' + info.type + '.mp3')
})

send(EVENT_NAMES.inited, {
  sources: {
    wy: {
      name: '测试网易源',
      type: 'music',
      actions: ['musicUrl'],
      qualitys: ['128k', '320k']
    }
  }
})
`

describe('loadLxSource', () => {
  it('要求脚本调用 inited 并提取 sources 与 qualitys', async () => {
    const runtime = await loadLxSource(validSourceScript, { timeoutMs: 1_000 })
    try {
      expect(runtime.sources).toEqual({
        wy: {
          name: '测试网易源',
          type: 'music',
          actions: ['musicUrl'],
          qualitys: ['128k', '320k']
        }
      })
    } finally {
      await runtime.dispose()
    }
  })

  it('通过 musicUrl 请求返回 HTTP 地址', async () => {
    const runtime = await loadLxSource(validSourceScript, { timeoutMs: 1_000 })
    try {
      await expect(
        runtime.requestMusicUrl({
          sourceId: 'wy',
          quality: '320k',
          musicInfo: { id: 'song-1' }
        })
      ).resolves.toBe('https://media.example.test/song-1/320k.mp3')
    } finally {
      await runtime.dispose()
    }
  })

  it('脚本未初始化时按超时失败', async () => {
    await expect(loadLxSource('globalThis.value = 1', { timeoutMs: 20 })).rejects.toMatchObject({
      code: 'SOURCE_INIT_TIMEOUT'
    })
  })

  it('脚本语法非法时返回可识别错误', async () => {
    await expect(loadLxSource('const broken =', { timeoutMs: 20 })).rejects.toMatchObject({
      code: 'SOURCE_SCRIPT_SYNTAX_ERROR'
    })
  })

  it('不向音源脚本暴露 process 和 require', async () => {
    const script = `
      if (typeof process !== 'undefined' || typeof require !== 'undefined') {
        throw new Error('unsafe globals exposed')
      }
      globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
        sources: {
          wy: { name: '安全测试', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] }
        }
      })
    `

    const runtime = await loadLxSource(script, { timeoutMs: 1_000 })
    expect(runtime.sources.wy?.name).toBe('安全测试')
    await runtime.dispose()
  })

  it('阻止通过宿主函数 constructor 逃逸沙箱', async () => {
    const script = `
      const candidates = [globalThis.lx.send, globalThis.lx.on, globalThis.lx.request, console.log]
      for (const candidate of candidates) {
        try {
          const escapedProcess = candidate.constructor('return process')()
          if (escapedProcess) throw new Error('sandbox escaped')
        } catch (error) {
          if (error && error.message === 'sandbox escaped') throw error
        }
      }
      globalThis.lx.send(globalThis.lx.EVENT_NAMES.inited, {
        sources: {
          wy: { name: '逃逸测试', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] }
        }
      })
    `

    const runtime = await loadLxSource(script, { timeoutMs: 1_000 })
    expect(runtime.sources.wy?.name).toBe('逃逸测试')
    await runtime.dispose()
  })

  it('支持 LX 回调式 request 获取歌曲地址', async () => {
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/json')
      response.end(JSON.stringify({ url: 'https://media.example.test/from-api.mp3' }))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('本地测试服务启动失败')

      const script = `
        const { EVENT_NAMES, on, send, request } = globalThis.lx
        on(EVENT_NAMES.request, () => new Promise((resolve, reject) => {
          request('http://127.0.0.1:${address.port}/resolve', { timeout: 1000 }, (error, response) => {
            if (error) return reject(error)
            resolve(JSON.parse(response.body).url)
          })
        }))
        send(EVENT_NAMES.inited, {
          sources: {
            wy: { name: '请求测试', type: 'music', actions: ['musicUrl'], qualitys: ['320k'] }
          }
        })
      `
      const runtime = await loadLxSource(script, { timeoutMs: 2_000 })

      await expect(
        runtime.requestMusicUrl({ sourceId: 'wy', quality: '320k', musicInfo: { id: '1' } })
      ).resolves.toBe('https://media.example.test/from-api.mp3')
      await runtime.dispose()
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })

  it('拒绝音源脚本读取超过上限的 HTTP 响应', async () => {
    const server = createServer((_request, response) => {
      response.setHeader('content-type', 'application/json')
      response.setHeader('content-length', String(4 * 1024 * 1024 + 1))
      response.end(Buffer.alloc(4 * 1024 * 1024 + 1, 1))
    })
    await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve))

    try {
      const address = server.address()
      if (!address || typeof address === 'string') throw new Error('本地测试服务启动失败')
      const script = `
        const { EVENT_NAMES, on, send, request } = globalThis.lx
        on(EVENT_NAMES.request, () => new Promise((resolve, reject) => {
          request('http://127.0.0.1:${address.port}/large', { timeout: 1000 }, (error) => {
            if (error) return reject(error)
            resolve('https://media.example.test/unexpected.mp3')
          })
        }))
        send(EVENT_NAMES.inited, {
          sources: {
            wy: { name: '超大响应测试', type: 'music', actions: ['musicUrl'], qualitys: ['128k'] }
          }
        })
      `
      const runtime = await loadLxSource(script, { timeoutMs: 2_000 })

      await expect(
        runtime.requestMusicUrl({ sourceId: 'wy', quality: '128k', musicInfo: { id: '1' } })
      ).rejects.toThrow('响应超过 4 MB')
      await runtime.dispose()
    } finally {
      await new Promise<void>((resolve, reject) => {
        server.close((error) => (error ? reject(error) : resolve()))
      })
    }
  })
})
