import { dialog, ipcMain, shell, type BrowserWindow } from 'electron'
import { z } from 'zod'
import {
  applySourceUpdateInputSchema,
  createDownloadTasksInputSchema,
  groupIdInputSchema,
  importSourceInputSchema,
  ipcChannels,
  musicTrackSchema,
  parseLinkInputSchema,
  playlistDetailInputSchema,
  searchMusicInputSchema,
  sourceEnabledInputSchema,
  sourceIdInputSchema,
  taskIdInputSchema,
  updateSettingsInputSchema
} from '../shared/contracts.js'
import type { IpcResult } from '../shared/ipc.js'
import { showOpenDialogForWindow } from './dialog-helper.js'
import { createValidatedHandler } from './ipc-handler.js'
import { AppServices, toPublicSource } from './app-services.js'

export function registerIpcHandlers(
  services: AppServices,
  getMainWindow: () => BrowserWindow | null
): void {
  const register = <TInput, TResult>(
    channel: string,
    handler: (input: TInput) => Promise<IpcResult<TResult>>
  ): void => {
    ipcMain.handle(channel, (_event, input: TInput) => handler(input))
  }

  register(
    ipcChannels.searchMusic,
    createValidatedHandler(searchMusicInputSchema, (input) =>
      services.searchMusic(input.keyword, input.platforms)
    )
  )
  register(
    ipcChannels.searchPlaylists,
    createValidatedHandler(searchMusicInputSchema, (input) =>
      services.searchPlaylists(input.keyword, input.platforms)
    )
  )
  register(
    ipcChannels.getPlaylist,
    createValidatedHandler(playlistDetailInputSchema, (input) =>
      services.getPlaylist(input.platform, input.id)
    )
  )
  register(
    ipcChannels.parseLink,
    createValidatedHandler(parseLinkInputSchema, (input) => services.resolveLink(input.link))
  )
  register(
    ipcChannels.getLyric,
    createValidatedHandler(musicTrackSchema, (track) => services.musicService.getLyric(track))
  )
  register(
    ipcChannels.listSources,
    createValidatedHandler(z.undefined(), async () => services.listSources())
  )
  register(
    ipcChannels.importSource,
    createValidatedHandler(importSourceInputSchema, async (input) => {
      const source =
        input.origin === 'online'
          ? await services.sourceManager.importOnlineUrl(input.url, input.name)
          : input.origin === 'peekpro'
            ? await services.sourceManager.importPeekProCopy(input.filePath, input.name)
            : await services.sourceManager.importLocalFile(input.filePath, input.name)
      return toPublicSource(source)
    })
  )
  register(
    ipcChannels.testSource,
    createValidatedHandler(sourceIdInputSchema, async (input) =>
      toPublicSource(await services.sourceManager.testSource(input.sourceId))
    )
  )
  register(
    ipcChannels.setSourceEnabled,
    createValidatedHandler(sourceEnabledInputSchema, async (input) => {
      services.sourceManager.setEnabled(input.sourceId, input.enabled)
      return services.listSources()
    })
  )
  register(
    ipcChannels.deleteSource,
    createValidatedHandler(sourceIdInputSchema, async (input) => {
      services.sourceManager.deleteSource(input.sourceId)
      return services.listSources()
    })
  )
  register(
    ipcChannels.checkSourceUpdate,
    createValidatedHandler(sourceIdInputSchema, (input) =>
      services.sourceManager.checkOnlineUpdate(input.sourceId)
    )
  )
  register(
    ipcChannels.applySourceUpdate,
    createValidatedHandler(applySourceUpdateInputSchema, async (input) =>
      toPublicSource(await services.sourceManager.applyOnlineUpdate(input.sourceId, input.expectedHash))
    )
  )
  register(
    ipcChannels.rollbackSource,
    createValidatedHandler(sourceIdInputSchema, async (input) =>
      toPublicSource(await services.sourceManager.rollbackSource(input.sourceId))
    )
  )
  register(
    ipcChannels.createDownloadTasks,
    createValidatedHandler(createDownloadTasksInputSchema, async (input) => services.createTasks(input))
  )
  register(
    ipcChannels.getQueue,
    createValidatedHandler(z.undefined(), async () => services.queueManager.getGroups())
  )
  register(
    ipcChannels.pauseTask,
    createValidatedHandler(taskIdInputSchema, async (input) => {
      services.queueManager.pauseTask(input.taskId)
      return services.queueManager.getGroups()
    })
  )
  register(
    ipcChannels.resumeTask,
    createValidatedHandler(taskIdInputSchema, async (input) => {
      services.queueManager.resumeTask(input.taskId)
      return services.queueManager.getGroups()
    })
  )
  register(
    ipcChannels.cancelTask,
    createValidatedHandler(taskIdInputSchema, async (input) => {
      services.queueManager.cancelTask(input.taskId)
      return services.queueManager.getGroups()
    })
  )
  register(
    ipcChannels.prioritizeTask,
    createValidatedHandler(taskIdInputSchema, async (input) => {
      services.queueManager.prioritizeTask(input.taskId)
      return services.queueManager.getGroups()
    })
  )
  register(
    ipcChannels.retryFailed,
    createValidatedHandler(groupIdInputSchema, async (input) => {
      services.queueManager.retryFailed(input.groupId)
      return services.queueManager.getGroups()
    })
  )
  register(
    ipcChannels.chooseDirectory,
    createValidatedHandler(z.undefined(), async () => {
      const result = await showOpenDialogForWindow(dialog, getMainWindow(), {
        properties: ['openDirectory', 'createDirectory']
      })
      return result.canceled ? null : (result.filePaths[0] ?? null)
    })
  )
  register(
    ipcChannels.chooseSourceFile,
    createValidatedHandler(z.undefined(), async () => {
      const result = await showOpenDialogForWindow(dialog, getMainWindow(), {
        properties: ['openFile'],
        filters: [{ name: 'JavaScript 音源', extensions: ['js'] }]
      })
      return result.canceled ? null : (result.filePaths[0] ?? null)
    })
  )
  register(
    ipcChannels.openPath,
    createValidatedHandler(z.object({ path: z.string().trim().min(1) }), async (input) => {
      await shell.openPath(input.path)
      return null
    })
  )
  register(
    ipcChannels.getSettings,
    createValidatedHandler(z.undefined(), async () => services.database.getSettings())
  )
  register(
    ipcChannels.updateSettings,
    createValidatedHandler(updateSettingsInputSchema, async (input) => services.updateSettings(input))
  )
  register(
    ipcChannels.getAppState,
    createValidatedHandler(z.undefined(), async () => services.getState())
  )

  services.queueManager.onChange((groups) => {
    getMainWindow()?.webContents.send(ipcChannels.queueChanged, groups)
  })
}
