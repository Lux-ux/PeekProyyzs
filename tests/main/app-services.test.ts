import { describe, expect, it } from 'vitest'
import {
  readBinaryResponseWithLimit,
  shouldAddDownloadExtras,
  shouldExcludeSourceAfterDownloadError
} from '../../src/main/app-services.js'
import { AppError } from '../../src/shared/errors.js'

describe('readBinaryResponseWithLimit', () => {
  it('分块响应超过上限时停止读取', async () => {
    let cancelled = false
    const response = new Response(new ReadableStream<Uint8Array>({
      start(controller) {
        controller.enqueue(new Uint8Array([1, 2, 3, 4]))
        controller.enqueue(new Uint8Array([5, 6, 7, 8]))
      },
      cancel() {
        cancelled = true
      }
    }))

    await expect(readBinaryResponseWithLimit(response, 6)).rejects.toThrow('超过 6 字节')
    expect(cancelled).toBe(true)
  })
})

describe('shouldExcludeSourceAfterDownloadError', () => {
  it('只在网络或响应内容错误时切换音源', () => {
    expect(shouldExcludeSourceAfterDownloadError(new AppError('DOWNLOAD_INVALID_RESPONSE', '坏音频'))).toBe(true)
    expect(shouldExcludeSourceAfterDownloadError(new AppError('DOWNLOAD_FAILED', '网络失败'))).toBe(true)
    expect(shouldExcludeSourceAfterDownloadError(Object.assign(new Error('磁盘空间不足'), { code: 'ENOSPC' }))).toBe(false)
  })
})

describe('shouldAddDownloadExtras', () => {
  it('同名正式文件已存在并跳过时不得写入歌词或元数据', () => {
    expect(shouldAddDownloadExtras('skipped')).toBe(false)
    expect(shouldAddDownloadExtras('completed')).toBe(true)
  })
})
