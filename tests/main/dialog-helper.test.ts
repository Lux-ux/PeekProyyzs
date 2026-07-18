import type { BrowserWindow, Dialog, OpenDialogOptions } from 'electron'
import { describe, expect, it, vi } from 'vitest'
import { showOpenDialogForWindow } from '../../src/main/dialog-helper.js'

describe('showOpenDialogForWindow', () => {
  it('存在主窗口时使用带父窗口的对话框重载', async () => {
    const mainWindow = { id: 1 } as BrowserWindow
    const options: OpenDialogOptions = { properties: ['openDirectory'] }
    const showOpenDialog = vi.fn().mockResolvedValue({ canceled: true, filePaths: [] })

    await showOpenDialogForWindow({ showOpenDialog } as Pick<Dialog, 'showOpenDialog'>, mainWindow, options)

    expect(showOpenDialog).toHaveBeenCalledWith(mainWindow, options)
  })

  it('没有主窗口时使用仅选项的对话框重载', async () => {
    const options: OpenDialogOptions = { properties: ['openFile'] }
    const showOpenDialog = vi.fn().mockResolvedValue({ canceled: true, filePaths: [] })

    await showOpenDialogForWindow({ showOpenDialog } as Pick<Dialog, 'showOpenDialog'>, null, options)

    expect(showOpenDialog).toHaveBeenCalledWith(options)
  })
})
