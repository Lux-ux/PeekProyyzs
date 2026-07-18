import { contextBridge } from 'electron'

contextBridge.exposeInMainWorld('peekProDownloader', Object.freeze({
  platform: process.platform
}))
