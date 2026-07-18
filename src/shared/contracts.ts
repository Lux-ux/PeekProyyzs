import { z } from 'zod'

export const qualitySchema = z.enum([
  '128k',
  '192k',
  '320k',
  'flac',
  'flac24bit',
  'wav',
  'hires'
])

export type AudioQuality = z.infer<typeof qualitySchema>

export const musicTrackSchema = z.object({
  id: z.string().trim().min(1),
  source: z.string().trim().min(1),
  name: z.string().trim().min(1),
  artist: z.string().trim().min(1),
  album: z.string().trim().optional(),
  durationSeconds: z.number().nonnegative().optional(),
  coverUrl: z.string().url().optional(),
  qualities: z.array(qualitySchema).min(1),
  raw: z.record(z.string(), z.unknown())
})

export type MusicTrack = z.infer<typeof musicTrackSchema>

export const playlistSchema = z.object({
  id: z.string().trim().min(1),
  source: z.string().trim().min(1),
  name: z.string().trim().min(1),
  coverUrl: z.string().url().optional(),
  tracks: z.array(musicTrackSchema)
})

export type Playlist = z.infer<typeof playlistSchema>

export const playlistSummarySchema = z.object({
  id: z.string().trim().min(1),
  source: z.string().trim().min(1),
  name: z.string().trim().min(1),
  author: z.string().trim().optional(),
  coverUrl: z.string().url().optional(),
  trackCount: z.number().int().nonnegative().optional()
})

export type PlaylistSummary = z.infer<typeof playlistSummarySchema>

export const sourceOriginSchema = z.enum(['local', 'online', 'peekpro'])

export const sourceRecordSchema = z.object({
  id: z.string().uuid(),
  name: z.string().trim().min(1),
  origin: sourceOriginSchema,
  originValue: z.string().trim().min(1),
  enabled: z.boolean(),
  hash: z.string().trim().min(1),
  version: z.string().trim().optional(),
  sourceIds: z.array(z.string().trim().min(1)),
  qualities: z.array(qualitySchema),
  lastTestedAt: z.string().datetime().optional(),
  latencyMs: z.number().int().nonnegative().optional(),
  lastError: z.string().optional()
})

export type SourceRecord = z.infer<typeof sourceRecordSchema>

export const saveModeSchema = z.enum(['audio', 'audio_lrc', 'audio_metadata'])
export type SaveMode = z.infer<typeof saveModeSchema>

export const downloadStatusSchema = z.enum([
  'queued',
  'resolving',
  'downloading',
  'paused',
  'verifying',
  'completed',
  'failed',
  'cancelled',
  'skipped'
])

export type DownloadStatus = z.infer<typeof downloadStatusSchema>

export const downloadTaskSchema = z.object({
  id: z.string().uuid(),
  groupId: z.string().uuid(),
  track: musicTrackSchema,
  quality: qualitySchema,
  saveMode: saveModeSchema,
  targetDirectory: z.string().trim().min(1),
  status: downloadStatusSchema,
  priority: z.number().int(),
  receivedBytes: z.number().int().nonnegative(),
  totalBytes: z.number().int().nonnegative().nullable(),
  outputPath: z.string().nullable(),
  errorCode: z.string().nullable(),
  errorMessage: z.string().nullable(),
  createdAt: z.string().datetime(),
  updatedAt: z.string().datetime()
})

export type DownloadTask = z.infer<typeof downloadTaskSchema>

export const downloadGroupSchema = z.object({
  id: z.string().uuid(),
  title: z.string().trim().min(1),
  mode: z.enum(['single', 'batch']),
  createdAt: z.string().datetime(),
  tasks: z.array(downloadTaskSchema)
})

export type DownloadGroup = z.infer<typeof downloadGroupSchema>

const taskTrackListSchema = z.array(musicTrackSchema).min(1)

export const createDownloadTasksInputSchema = z.discriminatedUnion('mode', [
  z.object({
    mode: z.literal('single'),
    quality: qualitySchema,
    saveMode: saveModeSchema,
    targetDirectory: z.string().trim().min(1),
    tracks: taskTrackListSchema.length(1)
  }),
  z.object({
    mode: z.literal('batch'),
    quality: qualitySchema,
    saveMode: z.literal('audio'),
    tracks: taskTrackListSchema
  })
])

export type CreateDownloadTasksInput = z.infer<typeof createDownloadTasksInputSchema>

export const updateSettingsInputSchema = z
  .object({
    concurrency: z.number().int().min(1).max(6).optional(),
    batchDirectory: z.string().trim().min(1).nullable().optional(),
    musicSdkDirectory: z.string().trim().min(1).optional()
  })
  .refine((value) => Object.keys(value).length > 0, '至少提供一个设置项')

export type UpdateSettingsInput = z.infer<typeof updateSettingsInputSchema>

export const searchMusicInputSchema = z.object({
  keyword: z.string().trim().min(1),
  platforms: z.array(z.enum(['wy', 'tx', 'kw', 'kg', 'mg'])).min(1).optional()
})

export const playlistDetailInputSchema = z.object({
  platform: z.enum(['wy', 'tx', 'kw', 'kg', 'mg']),
  id: z.string().trim().min(1)
})

export const parseLinkInputSchema = z.object({ link: z.string().trim().url() })

export const importSourceInputSchema = z.discriminatedUnion('origin', [
  z.object({ origin: z.literal('local'), filePath: z.string().trim().min(1), name: z.string().trim().optional() }),
  z.object({ origin: z.literal('peekpro'), filePath: z.string().trim().min(1), name: z.string().trim().optional() }),
  z.object({ origin: z.literal('online'), url: z.string().trim().url(), name: z.string().trim().min(1) })
])

export const sourceIdInputSchema = z.object({ sourceId: z.string().uuid() })
export const sourceEnabledInputSchema = sourceIdInputSchema.extend({ enabled: z.boolean() })
export const applySourceUpdateInputSchema = sourceIdInputSchema.extend({ expectedHash: z.string().min(1) })
export const taskIdInputSchema = z.object({ taskId: z.string().uuid() })
export const groupIdInputSchema = z.object({ groupId: z.string().uuid().optional() })

export { ipcChannels, type IpcChannel } from './ipc-channels.js'
