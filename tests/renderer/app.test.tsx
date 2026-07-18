// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import type { DownloadGroup, MusicTrack } from '../../src/shared/contracts.js'
import type { DesktopApi } from '../../src/shared/ipc.js'
import { App } from '../../src/renderer/src/App'

const track: MusicTrack = {
  id: 'song-1',
  source: 'wy',
  name: '晴天',
  artist: '周杰伦',
  album: '叶惠美',
  durationSeconds: 269,
  qualities: ['128k', '320k', 'flac'],
  raw: {}
}

function createDesktopApi(): DesktopApi {
  return {
    searchMusic: vi.fn().mockResolvedValue({ ok: true, data: [track] }),
    searchPlaylists: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    getPlaylist: vi.fn(),
    parseLink: vi.fn().mockResolvedValue({ ok: true, data: { resourceType: 'song', track } }),
    getLyric: vi.fn().mockResolvedValue({ ok: true, data: '' }),
    listSources: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    importSource: vi.fn(),
    testSource: vi.fn(),
    setSourceEnabled: vi.fn(),
    deleteSource: vi.fn(),
    checkSourceUpdate: vi.fn(),
    applySourceUpdate: vi.fn(),
    rollbackSource: vi.fn(),
    createDownloadTasks: vi.fn().mockResolvedValue({
      ok: true,
      data: { id: crypto.randomUUID(), title: '批量下载', mode: 'batch', createdAt: new Date().toISOString(), tasks: [] }
    }),
    getQueue: vi.fn().mockResolvedValue({ ok: true, data: [] }),
    pauseTask: vi.fn(),
    resumeTask: vi.fn(),
    cancelTask: vi.fn(),
    prioritizeTask: vi.fn(),
    retryFailed: vi.fn(),
    chooseDirectory: vi.fn().mockResolvedValue({ ok: true, data: 'D:\\Music' }),
    chooseSourceFile: vi.fn().mockResolvedValue({ ok: true, data: 'D:\\source.js' }),
    openPath: vi.fn(),
    getSettings: vi.fn(),
    updateSettings: vi.fn(),
    getAppState: vi.fn().mockResolvedValue({
      ok: true,
      data: {
        settings: { concurrency: 3, batchDirectory: 'D:\\Music', musicSdkDirectory: 'D:\\PeekPro\\musicSdk' },
        groups: [],
        history: [],
        sources: []
      }
    }),
    onQueueChanged: vi.fn().mockReturnValue(() => undefined)
  }
}

function completedGroup(): DownloadGroup {
  const now = new Date().toISOString()
  const groupId = crypto.randomUUID()
  return {
    id: groupId,
    title: '晴天 - 周杰伦',
    mode: 'single',
    createdAt: now,
    tasks: [{
      id: crypto.randomUUID(),
      groupId,
      track,
      quality: '320k',
      saveMode: 'audio',
      targetDirectory: 'D:\\Music',
      status: 'completed',
      priority: 0,
      receivedBytes: 2048,
      totalBytes: 2048,
      outputPath: 'D:\\Music\\晴天 - 周杰伦.mp3',
      errorCode: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now
    }]
  }
}

describe('App', () => {
  let api: DesktopApi

  beforeEach(() => {
    api = createDesktopApi()
    Object.defineProperty(window, 'peekProDownloader', { configurable: true, value: api })
  })

  afterEach(() => cleanup())

  it('加载应用状态并显示主要导航', async () => {
    render(<App />)

    expect(await screen.findByRole('heading', { name: 'Peek 下载助手' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '主要导航' })).toBeInTheDocument()
    await waitFor(() => expect(api.getAppState).toHaveBeenCalledOnce())
    expect(screen.getByText('并发下载：3 首')).toBeInTheDocument()
  })

  it('搜索音乐后显示真实结果', async () => {
    render(<App />)
    fireEvent.change(await screen.findByRole('searchbox', { name: '歌曲或歌手' }), {
      target: { value: '晴天' }
    })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))

    await screen.findByText('叶惠美')
    expect(api.searchMusic).toHaveBeenCalledWith({
      keyword: '晴天',
      platforms: ['wy', 'tx', 'kw', 'kg', 'mg']
    })
  })

  it('新搜索失败时清空上一次搜索结果', async () => {
    render(<App />)
    const searchbox = await screen.findByRole('searchbox', { name: '歌曲或歌手' })
    fireEvent.change(searchbox, { target: { value: '晴天' } })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    await screen.findByText('叶惠美')

    vi.mocked(api.searchMusic).mockResolvedValueOnce({
      ok: false,
      error: { code: 'SOURCE_REQUEST_FAILED', message: '搜索服务暂时不可用' }
    })
    fireEvent.change(searchbox, { target: { value: '七里香' } })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('搜索服务暂时不可用')
    expect(screen.queryByText('叶惠美')).not.toBeInTheDocument()
  })

  it('批量下载固定为仅音频并进入下载队列', async () => {
    render(<App />)
    fireEvent.change(await screen.findByRole('searchbox', { name: '歌曲或歌手' }), {
      target: { value: '晴天' }
    })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    await screen.findByText('叶惠美')
    fireEvent.click(screen.getByRole('checkbox', { name: '选择 晴天' }))
    fireEvent.click(screen.getByRole('button', { name: '批量下载 1 首' }))

    expect(screen.getByRole('dialog', { name: '批量下载设置' })).toHaveTextContent('批量任务仅保存音频文件')
    fireEvent.click(screen.getByRole('button', { name: '加入下载队列' }))

    await waitFor(() =>
      expect(api.createDownloadTasks).toHaveBeenCalledWith({
        mode: 'batch',
        quality: '320k',
        saveMode: 'audio',
        tracks: [track]
      })
    )
    expect(await screen.findByRole('heading', { name: '下载队列' })).toBeInTheDocument()
  })

  it('搜索页可以切换歌单结果并打开多选下载', async () => {
    const summary = {
      id: 'playlist-1',
      source: 'wy',
      name: '周杰伦精选',
      author: '测试用户',
      trackCount: 2
    }
    const playlistTracks = [track, { ...track, id: 'song-2', name: '七里香' }]
    vi.mocked(api.searchPlaylists).mockResolvedValue({ ok: true, data: [summary] })
    vi.mocked(api.getPlaylist).mockResolvedValue({
      ok: true,
      data: { ...summary, tracks: playlistTracks }
    })
    render(<App />)
    fireEvent.change(await screen.findByRole('searchbox', { name: '歌曲或歌手' }), {
      target: { value: '周杰伦' }
    })
    fireEvent.click(screen.getByRole('button', { name: '搜索' }))
    fireEvent.click(await screen.findByRole('button', { name: '歌单 1' }))
    fireEvent.click(screen.getByRole('button', { name: '打开 周杰伦精选' }))

    fireEvent.click(await screen.findByRole('checkbox', { name: '选择 七里香' }))
    fireEvent.click(screen.getByRole('button', { name: '批量下载 1 首' }))

    expect(screen.getByRole('dialog', { name: '批量下载设置' })).toHaveTextContent('已选择 1 首歌曲')
    expect(api.getPlaylist).toHaveBeenCalledWith({ platform: 'wy', id: 'playlist-1' })
  })

  it('歌单链接解析后可以多选歌曲再批量下载', async () => {
    const playlistTracks = [
      track,
      { ...track, id: 'song-2', name: '七里香' },
      { ...track, id: 'song-3', name: '稻香' }
    ]
    vi.mocked(api.parseLink).mockResolvedValue({
      ok: true,
      data: { resourceType: 'playlist', playlist: { id: 'playlist-1', source: 'wy', name: '测试歌单', tracks: playlistTracks } }
    })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '链接导入' }))
    fireEvent.change(screen.getByLabelText('歌曲或歌单链接'), {
      target: { value: 'https://music.163.com/playlist?id=1' }
    })
    fireEvent.click(screen.getByRole('button', { name: '解析链接' }))

    fireEvent.click(await screen.findByRole('checkbox', { name: '选择 七里香' }))
    fireEvent.click(screen.getByRole('button', { name: '批量下载 2 首' }))

    expect(screen.getByRole('dialog', { name: '批量下载设置' })).toHaveTextContent('已选择 2 首歌曲')
  })

  it('新链接解析失败时清空上一次歌单结果', async () => {
    vi.mocked(api.parseLink).mockResolvedValueOnce({
      ok: true,
      data: { resourceType: 'playlist', playlist: { id: 'playlist-1', source: 'wy', name: '旧歌单', tracks: [track] } }
    })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '链接导入' }))
    const input = screen.getByLabelText('歌曲或歌单链接')
    fireEvent.change(input, { target: { value: 'https://music.163.com/playlist?id=1' } })
    fireEvent.click(screen.getByRole('button', { name: '解析链接' }))
    await screen.findByText('旧歌单')

    vi.mocked(api.parseLink).mockResolvedValueOnce({
      ok: false,
      error: { code: 'INVALID_INPUT', message: '链接不受支持' }
    })
    fireEvent.change(input, { target: { value: 'https://example.test/invalid' } })
    fireEvent.click(screen.getByRole('button', { name: '解析链接' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('链接不受支持')
    expect(screen.queryByText('旧歌单')).not.toBeInTheDocument()
  })

  it('可以从侧栏进入音源管理', async () => {
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '音源管理' }))

    expect(await screen.findByRole('heading', { name: '音源管理' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '导入本地音源' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: '导入 PeekPro 副本' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '自动选择结果' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: '在线音源更新' })).toBeInTheDocument()
  })

  it('可以测试音源并显示持久化测速结果', async () => {
    const source = {
      id: crypto.randomUUID(),
      name: '测试音源',
      origin: 'local' as const,
      originValue: 'D:\\source.js',
      enabled: true,
      hash: 'a'.repeat(64),
      sourceIds: ['wy'],
      qualities: ['128k' as const]
    }
    vi.mocked(api.getAppState).mockResolvedValue({
      ok: true,
      data: {
        settings: { concurrency: 3, batchDirectory: 'D:\\Music', musicSdkDirectory: 'D:\\PeekPro\\musicSdk' },
        groups: [],
        history: [],
        sources: [source]
      }
    })
    vi.mocked(api.testSource).mockResolvedValue({
      ok: true,
      data: { ...source, lastTestedAt: new Date().toISOString(), latencyMs: 42 }
    })
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '音源管理' }))
    fireEvent.click(screen.getByRole('button', { name: '测试 测试音源' }))

    expect((await screen.findAllByText('42 ms')).length).toBeGreaterThan(0)
    expect(api.testSource).toHaveBeenCalledWith({ sourceId: source.id })
  })

  it('在线音源更新确认展示版本和哈希变化', async () => {
    const source = {
      id: crypto.randomUUID(),
      name: '在线音源',
      origin: 'online' as const,
      originValue: 'https://example.test/source.js',
      enabled: true,
      hash: 'a'.repeat(64),
      version: 'v1.0.0',
      sourceIds: ['wy'],
      qualities: ['128k' as const]
    }
    vi.mocked(api.getAppState).mockResolvedValue({
      ok: true,
      data: {
        settings: { concurrency: 3, batchDirectory: 'D:\\Music', musicSdkDirectory: 'D:\\PeekPro\\musicSdk' },
        groups: [],
        history: [],
        sources: [source]
      }
    })
    vi.mocked(api.checkSourceUpdate).mockResolvedValue({
      ok: true,
      data: {
        sourceId: source.id,
        changed: true,
        oldHash: source.hash,
        newHash: 'b'.repeat(64),
        oldVersion: 'v1.0.0',
        newVersion: 'v2.0.0',
        summary: '脚本行数 10 -> 12（+2）'
      }
    })
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false)
    render(<App />)
    fireEvent.click(await screen.findByRole('button', { name: '音源管理' }))
    fireEvent.click(screen.getByRole('button', { name: '检查更新' }))

    await waitFor(() => expect(confirm).toHaveBeenCalledOnce())
    expect(confirm.mock.calls[0]?.[0]).toContain('版本：v1.0.0 -> v2.0.0')
    expect(confirm.mock.calls[0]?.[0]).toContain(`${'a'.repeat(12)} -> ${'b'.repeat(12)}`)
    confirm.mockRestore()
  })

  it('队列任务完成后立即同步到下载历史', async () => {
    let queueListener: ((groups: DownloadGroup[]) => void) | undefined
    vi.mocked(api.onQueueChanged).mockImplementation((listener) => {
      queueListener = listener
      return () => undefined
    })
    render(<App />)
    await screen.findByRole('heading', { name: 'Peek 下载助手' })

    queueListener?.([completedGroup()])
    fireEvent.click(screen.getByRole('button', { name: '下载历史' }))

    expect(await screen.findByText('晴天')).toBeInTheDocument()
    expect(screen.getByText('周杰伦')).toBeInTheDocument()
    expect(screen.getByText('已完成')).toBeInTheDocument()
  })
})
