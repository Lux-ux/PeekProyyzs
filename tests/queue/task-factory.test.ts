import { describe, expect, it } from 'vitest'
import type { CreateDownloadTasksInput, MusicTrack } from '../../src/shared/contracts.js'
import { createDownloadGroup } from '../../src/queue/task-factory.js'

const track: MusicTrack = {
  id: '1',
  source: 'wy',
  name: '晴天',
  artist: '周杰伦',
  qualities: ['128k', '320k'],
  raw: { songmid: 1 }
}

describe('createDownloadGroup', () => {
  it('单曲使用本次选择的目录和保存方式', () => {
    const input: CreateDownloadTasksInput = {
      mode: 'single',
      quality: '320k',
      saveMode: 'audio_lrc',
      targetDirectory: 'D:\\Single',
      tracks: [track]
    }

    const group = createDownloadGroup(input, null)

    expect(group.mode).toBe('single')
    expect(group.tasks[0]).toMatchObject({
      targetDirectory: 'D:\\Single',
      saveMode: 'audio_lrc',
      quality: '320k'
    })
  })

  it('批量任务强制使用固定目录并只保存音频', () => {
    const input: CreateDownloadTasksInput = {
      mode: 'batch',
      quality: '128k',
      saveMode: 'audio',
      tracks: [track, { ...track, id: '2', name: '七里香' }]
    }

    const group = createDownloadGroup(input, 'D:\\Batch')

    expect(group.tasks).toHaveLength(2)
    expect(group.tasks.every((task) => task.targetDirectory === 'D:\\Batch')).toBe(true)
    expect(group.tasks.every((task) => task.saveMode === 'audio')).toBe(true)
  })

  it('未设置批量目录时拒绝创建任务', () => {
    const input: CreateDownloadTasksInput = {
      mode: 'batch',
      quality: '128k',
      saveMode: 'audio',
      tracks: [track]
    }

    expect(() => createDownloadGroup(input, null)).toThrow('请先设置批量下载目录')
  })
})
