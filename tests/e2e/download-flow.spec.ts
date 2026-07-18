import { _electron as electron, expect, test } from '@playwright/test'
import { createRequire } from 'node:module'
import { mkdtemp, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, resolve } from 'node:path'
import { ipcChannels } from '../../src/shared/ipc-channels.js'

const electronPath = createRequire(import.meta.url)('electron') as string

test('通过生产预加载桥接完成搜索并创建批量下载队列', async () => {
  const userDataDirectory = await mkdtemp(join(tmpdir(), 'peekpro-e2e-'))
  const projectRoot = resolve(import.meta.dirname, '../..')
  const application = await electron.launch({
    executablePath: electronPath,
    args: [
      `--user-data-dir=${userDataDirectory}`,
      join(projectRoot, 'out/main/index.js')
    ]
  })

  try {
    const page = await application.firstWindow()
    await application.evaluate(({ ipcMain }, channels) => {
      const track = {
        id: 'song-1',
        source: 'wy',
        name: '晴天',
        artist: '周杰伦',
        album: '叶惠美',
        durationSeconds: 269,
        qualities: ['128k', '320k'],
        raw: {}
      }
      const now = new Date().toISOString()

      for (const channel of [
        channels.getAppState,
        channels.searchMusic,
        channels.searchPlaylists,
        channels.createDownloadTasks
      ]) {
        ipcMain.removeHandler(channel)
      }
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
          sources: []
        }
      }))
      ipcMain.handle(channels.searchMusic, () => ({ ok: true, data: [track] }))
      ipcMain.handle(channels.searchPlaylists, () => ({ ok: true, data: [] }))
      ipcMain.handle(channels.createDownloadTasks, (_event, input) => {
        const groupId = crypto.randomUUID()
        return {
          ok: true,
          data: {
            id: groupId,
            title: '批量下载 1 首',
            mode: 'batch',
            createdAt: now,
            tasks: [{
              id: crypto.randomUUID(),
              groupId,
              track,
              quality: input.quality,
              saveMode: 'audio',
              targetDirectory: 'D:\\Music',
              status: 'queued',
              priority: 0,
              receivedBytes: 0,
              totalBytes: null,
              outputPath: null,
              errorCode: null,
              errorMessage: null,
              createdAt: now,
              updatedAt: now
            }]
          }
        }
      })
    }, ipcChannels)
    await page.reload()

    await page.getByRole('searchbox', { name: '歌曲或歌手' }).fill('晴天')
    await page.getByRole('button', { name: '搜索', exact: true }).click()
    await expect(page.getByText('叶惠美')).toBeVisible()
    await page.getByRole('checkbox', { name: '选择 晴天' }).check()
    await page.getByRole('button', { name: '批量下载 1 首' }).click()
    await expect(page.getByRole('dialog', { name: '批量下载设置' })).toContainText('批量任务仅保存音频文件')
    await page.getByRole('button', { name: '加入下载队列' }).click()

    await expect(page.getByRole('heading', { name: '下载队列' })).toBeVisible()
    await expect(page.getByText('晴天')).toBeVisible()
    await expect(page.getByText('等待中')).toBeVisible()

    await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]
      if (!window) throw new Error('未找到 Electron 主窗口')
      window.setContentSize(960, 640)
      window.webContents.setZoomFactor(1.25)
    })
    await expect(page.getByRole('button', { name: '搜索音乐' })).toBeVisible()
    await application.evaluate(({ BrowserWindow }) => {
      const window = BrowserWindow.getAllWindows()[0]
      if (!window) throw new Error('未找到 Electron 主窗口')
      window.webContents.setZoomFactor(1.5)
    })
    await page.locator('.nav-item').nth(4).click()
    const sourceToolbarSize = await page.locator('.source-toolbar').evaluate((element) => {
      const toolbarRect = element.getBoundingClientRect()
      const buttons = element.querySelectorAll('button')
      let clippedButtons = 0
      let outsideButtons = 0
      for (let index = 0; index < buttons.length; index += 1) {
        const button = buttons.item(index)
        const buttonRect = button.getBoundingClientRect()
        if (button.scrollWidth > button.clientWidth) clippedButtons += 1
        if (buttonRect.left < toolbarRect.left || buttonRect.right > toolbarRect.right) {
          outsideButtons += 1
        }
      }
      return {
        clientWidth: element.clientWidth,
        scrollWidth: element.scrollWidth,
        clippedButtons,
        outsideButtons
      }
    })
    expect(sourceToolbarSize.scrollWidth).toBeLessThanOrEqual(sourceToolbarSize.clientWidth)
    expect(sourceToolbarSize.clippedButtons).toBe(0)
    expect(sourceToolbarSize.outsideButtons).toBe(0)
  } finally {
    await application.close()
    await rm(userDataDirectory, { recursive: true, force: true })
  }
})
