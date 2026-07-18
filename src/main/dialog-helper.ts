import type { BrowserWindow, Dialog, OpenDialogOptions, OpenDialogReturnValue } from 'electron'

export function showOpenDialogForWindow(
  dialogApi: Pick<Dialog, 'showOpenDialog'>,
  mainWindow: BrowserWindow | null,
  options: OpenDialogOptions
): Promise<OpenDialogReturnValue> {
  return mainWindow
    ? dialogApi.showOpenDialog(mainWindow, options)
    : dialogApi.showOpenDialog(options)
}
