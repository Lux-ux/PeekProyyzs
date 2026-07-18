import { contextBridge, ipcRenderer } from 'electron'
import { ipcChannels } from '../shared/ipc-channels.js'
import type { DesktopApi } from '../shared/ipc.js'

const api: DesktopApi = {
  searchMusic: (input) => ipcRenderer.invoke(ipcChannels.searchMusic, input),
  searchPlaylists: (input) => ipcRenderer.invoke(ipcChannels.searchPlaylists, input),
  getPlaylist: (input) => ipcRenderer.invoke(ipcChannels.getPlaylist, input),
  parseLink: (input) => ipcRenderer.invoke(ipcChannels.parseLink, input),
  getLyric: (track) => ipcRenderer.invoke(ipcChannels.getLyric, track),
  listSources: () => ipcRenderer.invoke(ipcChannels.listSources),
  importSource: (input) => ipcRenderer.invoke(ipcChannels.importSource, input),
  testSource: (input) => ipcRenderer.invoke(ipcChannels.testSource, input),
  setSourceEnabled: (input) => ipcRenderer.invoke(ipcChannels.setSourceEnabled, input),
  deleteSource: (input) => ipcRenderer.invoke(ipcChannels.deleteSource, input),
  checkSourceUpdate: (input) => ipcRenderer.invoke(ipcChannels.checkSourceUpdate, input),
  applySourceUpdate: (input) => ipcRenderer.invoke(ipcChannels.applySourceUpdate, input),
  rollbackSource: (input) => ipcRenderer.invoke(ipcChannels.rollbackSource, input),
  createDownloadTasks: (input) => ipcRenderer.invoke(ipcChannels.createDownloadTasks, input),
  getQueue: () => ipcRenderer.invoke(ipcChannels.getQueue),
  pauseTask: (input) => ipcRenderer.invoke(ipcChannels.pauseTask, input),
  resumeTask: (input) => ipcRenderer.invoke(ipcChannels.resumeTask, input),
  cancelTask: (input) => ipcRenderer.invoke(ipcChannels.cancelTask, input),
  prioritizeTask: (input) => ipcRenderer.invoke(ipcChannels.prioritizeTask, input),
  retryFailed: (input) => ipcRenderer.invoke(ipcChannels.retryFailed, input),
  chooseDirectory: () => ipcRenderer.invoke(ipcChannels.chooseDirectory),
  chooseSourceFile: () => ipcRenderer.invoke(ipcChannels.chooseSourceFile),
  openPath: (input) => ipcRenderer.invoke(ipcChannels.openPath, input),
  getSettings: () => ipcRenderer.invoke(ipcChannels.getSettings),
  updateSettings: (input) => ipcRenderer.invoke(ipcChannels.updateSettings, input),
  getAppState: () => ipcRenderer.invoke(ipcChannels.getAppState),
  onQueueChanged(listener) {
    const handler = (_event: Electron.IpcRendererEvent, groups: Parameters<typeof listener>[0]): void => {
      listener(groups)
    }
    ipcRenderer.on(ipcChannels.queueChanged, handler)
    return () => ipcRenderer.off(ipcChannels.queueChanged, handler)
  }
}

contextBridge.exposeInMainWorld('peekProDownloader', Object.freeze(api))
