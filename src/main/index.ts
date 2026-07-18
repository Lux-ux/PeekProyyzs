import { appendFile, mkdir } from 'node:fs/promises'
import { join } from 'node:path'
import { app, BrowserWindow, dialog, shell } from 'electron'
import { is } from '@electron-toolkit/utils'
import { createWindowOptions, resolveMainDirectory, resolvePreloadPath } from './window-options.js'
import { AppServices } from './app-services.js'
import { registerIpcHandlers } from './ipc.js'
import { formatStartupError } from './startup-error.js'

let mainWindow: BrowserWindow | null = null
let services: AppServices | null = null
const mainDirectory = resolveMainDirectory(import.meta.url)

function createMainWindow(): BrowserWindow {
  const window = new BrowserWindow(
    createWindowOptions(resolvePreloadPath(mainDirectory))
  )

  window.on('ready-to-show', () => {
    window.show()
  })

  window.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) {
      void shell.openExternal(url)
    }
    return { action: 'deny' }
  })

  if (is.dev && process.env.ELECTRON_RENDERER_URL) {
    void window.loadURL(process.env.ELECTRON_RENDERER_URL)
  } else {
    void window.loadFile(join(mainDirectory, '../renderer/index.html'))
  }

  window.on('closed', () => {
    if (mainWindow === window) mainWindow = null
  })
  return window
}

void app.whenReady().then(async () => {
  services = await AppServices.create(app.getPath('userData'))
  registerIpcHandlers(services, () => mainWindow)
  mainWindow = createMainWindow()

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) mainWindow = createMainWindow()
  })
}).catch((error: unknown) => {
  void reportStartupFailure(error)
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})

app.on('before-quit', () => {
  services?.close()
  services = null
})

async function reportStartupFailure(error: unknown): Promise<void> {
  const userDataDirectory = app.getPath('userData')
  const logPath = join(userDataDirectory, 'startup-error.log')
  const details = `[${new Date().toISOString()}]\n${formatStartupError(error)}\n\n`
  try {
    await mkdir(userDataDirectory, { recursive: true })
    await appendFile(logPath, details, 'utf8')
  } catch (logError) {
    console.error('无法写入启动错误日志', logError)
  }
  console.error(details)
  dialog.showErrorBox('PeekPro 音乐下载助手启动失败', `详细信息已写入：${logPath}`)
  app.exit(1)
}
