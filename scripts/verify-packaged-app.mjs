import { _electron as electron } from '@playwright/test'
import { mkdir } from 'node:fs/promises'
import { dirname } from 'node:path'
import process from 'node:process'

const executablePath = process.env.PACKAGED_APP_EXE
const userDataDirectory = process.env.PACKAGED_USER_DATA
const screenshotPath = process.env.PACKAGED_SCREENSHOT
const searchKeyword = process.env.PACKAGED_SEARCH_KEYWORD

if (!executablePath?.trim()) throw new Error('缺少 PACKAGED_APP_EXE')
if (!userDataDirectory?.trim()) throw new Error('缺少 PACKAGED_USER_DATA')

const application = await electron.launch({
  executablePath,
  args: [`--user-data-dir=${userDataDirectory}`]
})

try {
  const page = await application.firstWindow()
  await page.getByRole('heading', { name: 'Peek 下载助手' }).waitFor({ timeout: 30_000 })
  const bridgeStatus = await page.evaluate(() => ({
    getAppState: typeof globalThis.window.peekProDownloader?.getAppState,
    createDownloadTasks: typeof globalThis.window.peekProDownloader?.createDownloadTasks
  }))
  if (bridgeStatus.getAppState !== 'function' || bridgeStatus.createDownloadTasks !== 'function') {
    throw new Error(`生产预加载桥接异常：${JSON.stringify(bridgeStatus)}`)
  }
  if (searchKeyword?.trim()) {
    const searchResult = await page.evaluate(
      (keyword) => globalThis.window.peekProDownloader.searchMusic({
        keyword,
        platforms: ['wy']
      }),
      searchKeyword.trim()
    )
    if (!searchResult.ok) throw new Error(`安装版真实搜索失败：${searchResult.error.message}`)
    if (searchResult.data.length === 0) throw new Error('安装版真实搜索没有返回歌曲')
  }
  if (screenshotPath) {
    await mkdir(dirname(screenshotPath), { recursive: true })
    await page.screenshot({ path: screenshotPath, fullPage: false })
  }
} finally {
  await application.close()
}
