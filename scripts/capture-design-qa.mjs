import { _electron as electron } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdir, mkdtemp, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'

const projectRoot = resolve(import.meta.dirname, '..')
const outputDirectory = join(projectRoot, 'output', 'design-qa')
const electronPath = createRequire(import.meta.url)('electron')
const userDataDirectory = await mkdtemp(join(tmpdir(), 'peekpro-design-qa-'))
const application = await electron.launch({
  executablePath: electronPath,
  args: [
    `--user-data-dir=${userDataDirectory}`,
    join(projectRoot, 'out', 'main', 'index.js')
  ]
})

const metrics = []

try {
  await mkdir(outputDirectory, { recursive: true })
  const page = await application.firstWindow()
  await installMockHandlers(application)
  await page.reload()
  await setWindow(application, 1180, 760, 1)

  await page.getByRole('searchbox', { name: '歌曲或歌手' }).fill('周杰伦')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByText('叶惠美').first().waitFor()
  await capture(page, 'app-search-results-final.png', '搜索结果 1180x760')

  await page.getByRole('button', { name: '歌单 1' }).click()
  await page.getByRole('button', { name: '打开 周杰伦精选长歌单' }).click()
  await page.getByRole('checkbox', { name: '选择 七里香' }).waitFor()
  await capture(page, 'app-playlist-detail-final.png', '长歌单详情 1180x760')

  await page.getByRole('checkbox', { name: '选择全部歌单歌曲' }).uncheck()
  await page.getByRole('checkbox', { name: '选择 七里香' }).check()
  await page.getByRole('checkbox', { name: '选择 稻香' }).check()
  await page.getByRole('button', { name: '批量下载 2 首' }).click()
  await page.getByRole('button', { name: '加入下载队列' }).click()
  await page.getByRole('heading', { name: '下载队列' }).waitFor()
  await capture(page, 'app-queue-final.png', '批量队列 1180x760')

  await page.getByRole('button', { name: '音源管理' }).click()
  await page.getByRole('heading', { name: '音源管理' }).waitFor()
  await capture(page, 'app-sources-actions-final.png', '音源操作列 1180x760')

  await setWindow(application, 960, 640, 1.25)
  await page.locator('.nav-item').nth(0).click()
  await page.getByRole('searchbox', { name: '歌曲或歌手' }).fill('周杰伦')
  await page.getByRole('button', { name: '搜索', exact: true }).click()
  await page.getByText('叶惠美').first().waitFor()
  await capture(page, 'app-search-960x640-zoom-1-25-final.png', '搜索结果 960x640 125%')

  await page.getByRole('button', { name: '歌单 1' }).click()
  await page.getByRole('button', { name: '打开 周杰伦精选长歌单' }).click()
  await page.getByRole('checkbox', { name: '选择 七里香' }).waitFor()
  await capture(page, 'app-playlist-960x640-zoom-1-25-final.png', '长歌单 960x640 125%')

  await setWindow(application, 960, 640, 1.5)
  await capture(page, 'app-playlist-960x640-zoom-1-5-final.png', '长歌单 960x640 150%')
  await page.locator('.nav-item').nth(4).click()
  await page.getByRole('heading', { name: '音源管理' }).waitFor()
  await capture(page, 'app-sources-960x640-zoom-1-5-final.png', '音源操作列 960x640 150%')

  await writeFile(
    join(outputDirectory, 'qa-metrics.json'),
    `${JSON.stringify(metrics, null, 2)}\n`,
    'utf8'
  )
} finally {
  await application.close()
  await rm(userDataDirectory, { recursive: true, force: true })
}

async function installMockHandlers(electronApplication) {
  await electronApplication.evaluate(({ ipcMain }, channels) => {
    const names = [
      '晴天', '七里香', '稻香', '夜曲', '搁浅', '轨迹', '枫',
      '兰亭序', '简单爱', '半岛铁盒', '发如雪', '以父之名', '园游会', '退后'
    ]
    const tracks = names.map((name, index) => ({
      id: `song-${index + 1}`,
      source: index % 2 === 0 ? 'wy' : 'tx',
      name,
      artist: '周杰伦',
      album: index < 3 ? '叶惠美' : `演示专辑 ${index + 1}`,
      durationSeconds: 210 + index,
      qualities: ['128k', '320k', 'flac'],
      raw: {}
    }))
    const playlist = {
      id: 'playlist-1',
      source: 'wy',
      name: '周杰伦精选长歌单',
      tracks
    }
    const sources = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        name: 'PeekPro 本机音源副本',
        origin: 'peekpro',
        originValue: 'D:\\Program Files\\PeekPro\\data\\musicSdk\\lx-source.js',
        enabled: true,
        hash: 'a'.repeat(64),
        version: 'v1.3.6',
        sourceIds: ['wy', 'tx', 'kw', 'kg', 'mg'],
        qualities: ['128k', '320k', 'flac'],
        lastTestedAt: new Date().toISOString(),
        latencyMs: 168
      },
      {
        id: '22222222-2222-4222-8222-222222222222',
        name: '可替换在线备用音源',
        origin: 'online',
        originValue: 'https://example.test/lx-source.js',
        enabled: true,
        hash: 'b'.repeat(64),
        version: 'v2.0.0',
        sourceIds: ['wy', 'tx'],
        qualities: ['128k', '320k'],
        lastTestedAt: new Date().toISOString(),
        latencyMs: 236
      }
    ]
    const now = new Date().toISOString()
    const channelValues = Object.values(channels)
    for (const channel of channelValues) ipcMain.removeHandler(channel)

    ipcMain.handle(channels.getAppState, () => ({
      ok: true,
      data: {
        settings: {
          concurrency: 3,
          batchDirectory: 'D:\\Music',
          musicSdkDirectory: 'D:\\Program Files\\PeekPro\\data\\musicSdk'
        },
        groups: [],
        history: [],
        sources
      }
    }))
    ipcMain.handle(channels.searchMusic, () => ({ ok: true, data: tracks }))
    ipcMain.handle(channels.searchPlaylists, () => ({
      ok: true,
      data: [{
        id: playlist.id,
        source: playlist.source,
        name: playlist.name,
        author: 'PeekPro 演示用户',
        trackCount: tracks.length
      }]
    }))
    ipcMain.handle(channels.getPlaylist, () => ({ ok: true, data: playlist }))
    ipcMain.handle(channels.createDownloadTasks, (_event, input) => {
      const groupId = globalThis.crypto.randomUUID()
      return {
        ok: true,
        data: {
          id: groupId,
          title: `批量下载 ${input.tracks.length} 首`,
          mode: input.mode,
          createdAt: now,
          tasks: input.tracks.map((track, index) => ({
            id: globalThis.crypto.randomUUID(),
            groupId,
            track,
            quality: input.quality,
            saveMode: 'audio',
            targetDirectory: 'D:\\Music',
            status: index === 0 ? 'failed' : 'queued',
            priority: index,
            receivedBytes: 0,
            totalBytes: null,
            outputPath: null,
            errorCode: index === 0 ? 'SOURCE_REQUEST_FAILED' : null,
            errorMessage: index === 0 ? '演示：当前音源请求失败' : null,
            createdAt: now,
            updatedAt: now
          }))
        }
      }
    })
  }, {
    searchMusic: 'music:search',
    searchPlaylists: 'music:search-playlists',
    getPlaylist: 'music:get-playlist',
    parseLink: 'music:parse-link',
    getLyric: 'music:get-lyric',
    listSources: 'source:list',
    importSource: 'source:import',
    testSource: 'source:test',
    setSourceEnabled: 'source:set-enabled',
    deleteSource: 'source:delete',
    checkSourceUpdate: 'source:check-update',
    applySourceUpdate: 'source:apply-update',
    rollbackSource: 'source:rollback',
    createDownloadTasks: 'download:create',
    getQueue: 'queue:get',
    pauseTask: 'queue:pause',
    resumeTask: 'queue:resume',
    cancelTask: 'queue:cancel',
    prioritizeTask: 'queue:prioritize',
    retryFailed: 'queue:retry-failed',
    chooseDirectory: 'dialog:choose-directory',
    chooseSourceFile: 'dialog:choose-source-file',
    openPath: 'shell:open-path',
    getSettings: 'settings:get',
    updateSettings: 'settings:update',
    getAppState: 'app:get-state'
  })
}

async function setWindow(electronApplication, width, height, zoomFactor) {
  await electronApplication.evaluate(({ BrowserWindow }, dimensions) => {
    const window = BrowserWindow.getAllWindows()[0]
    if (!window) throw new Error('未找到 Electron 主窗口')
    window.setContentSize(dimensions.width, dimensions.height)
    window.webContents.setZoomFactor(dimensions.zoomFactor)
  }, { width, height, zoomFactor })
  await new Promise((resolveDelay) => globalThis.setTimeout(resolveDelay, 250))
}

async function capture(page, fileName, label) {
  const layout = await page.evaluate(() => ({
    clientWidth: globalThis.document.documentElement.clientWidth,
    scrollWidth: globalThis.document.documentElement.scrollWidth,
    clientHeight: globalThis.document.documentElement.clientHeight,
    scrollHeight: globalThis.document.documentElement.scrollHeight,
    devicePixelRatio: globalThis.window.devicePixelRatio,
    pageContent: (() => {
      const element = globalThis.document.querySelector('.page-content')
      return element ? { clientWidth: element.clientWidth, scrollWidth: element.scrollWidth } : null
    })(),
    sourceToolbar: (() => {
      const element = globalThis.document.querySelector('.source-toolbar')
      if (!element) return null
      const toolbarRect = element.getBoundingClientRect()
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        left: toolbarRect.left,
        right: toolbarRect.right,
        buttons: Array.from(element.querySelectorAll('button')).map((button) => {
          const rect = button.getBoundingClientRect()
          return { left: rect.left, right: rect.right, width: rect.width }
        })
      }
    })()
  }))
  metrics.push({ label, ...layout, horizontalOverflow: layout.scrollWidth > layout.clientWidth })
  await page.screenshot({ path: join(outputDirectory, fileName), fullPage: false })
}
