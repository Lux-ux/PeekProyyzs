import { randomUUID } from 'node:crypto'
import {
  createDownloadTasksInputSchema,
  type CreateDownloadTasksInput,
  type DownloadGroup
} from '../shared/contracts.js'
import { AppError } from '../shared/errors.js'

export function createDownloadGroup(
  input: CreateDownloadTasksInput,
  batchDirectory: string | null
): DownloadGroup {
  const parsed = createDownloadTasksInputSchema.safeParse(input)
  if (!parsed.success) throw new AppError('INVALID_INPUT', '下载参数无效')
  if (parsed.data.mode === 'batch' && !batchDirectory?.trim()) {
    throw new AppError('INVALID_INPUT', '请先设置批量下载目录')
  }

  const now = new Date().toISOString()
  const groupId = randomUUID()
  const targetDirectory =
    parsed.data.mode === 'single' ? parsed.data.targetDirectory : batchDirectory!.trim()
  return {
    id: groupId,
    title:
      parsed.data.mode === 'single'
        ? `${parsed.data.tracks[0].name} - ${parsed.data.tracks[0].artist}`
        : `批量任务：${parsed.data.tracks.length} 首歌曲`,
    mode: parsed.data.mode,
    createdAt: now,
    tasks: parsed.data.tracks.map((track) => ({
      id: randomUUID(),
      groupId,
      track,
      quality: parsed.data.quality,
      saveMode: parsed.data.saveMode,
      targetDirectory,
      status: 'queued',
      priority: 0,
      receivedBytes: 0,
      totalBytes: null,
      outputPath: null,
      errorCode: null,
      errorMessage: null,
      createdAt: now,
      updatedAt: now
    }))
  }
}
