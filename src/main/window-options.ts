import { win32 } from 'node:path'
import type { BrowserWindowConstructorOptions } from 'electron'

export function resolvePreloadPath(mainDirectory: string): string {
  if (!mainDirectory.trim()) {
    throw new Error('主进程目录不能为空')
  }
  return win32.join(mainDirectory, '..', 'preload', 'index.mjs')
}

export function createWindowOptions(preloadPath: string): BrowserWindowConstructorOptions {
  if (!preloadPath.trim()) {
    throw new Error('预加载脚本路径不能为空')
  }

  return {
    width: 1180,
    height: 760,
    minWidth: 960,
    minHeight: 640,
    show: false,
    autoHideMenuBar: true,
    webPreferences: {
      preload: preloadPath,
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    }
  }
}
