import { describe, expect, it } from 'vitest'
import {
  createDownloadTasksInputSchema,
  musicTrackSchema,
  updateSettingsInputSchema
} from '../../src/shared/contracts.js'

describe('共享契约', () => {
  it('拒绝缺少平台和歌曲标识的搜索结果', () => {
    const result = musicTrackSchema.safeParse({
      name: '晴天',
      artist: '周杰伦',
      qualities: ['128k']
    })

    expect(result.success).toBe(false)
  })

  it('批量任务只能使用仅音频保存方式', () => {
    const result = createDownloadTasksInputSchema.safeParse({
      mode: 'batch',
      quality: '320k',
      saveMode: 'audio_lrc',
      tracks: [
        {
          id: '1',
          source: 'wy',
          name: '晴天',
          artist: '周杰伦',
          qualities: ['128k', '320k'],
          raw: {}
        }
      ]
    })

    expect(result.success).toBe(false)
  })

  it('并发数必须位于 1 到 6', () => {
    expect(updateSettingsInputSchema.safeParse({ concurrency: 0 }).success).toBe(false)
    expect(updateSettingsInputSchema.safeParse({ concurrency: 7 }).success).toBe(false)
    expect(updateSettingsInputSchema.safeParse({ concurrency: 3 }).success).toBe(true)
  })
})
