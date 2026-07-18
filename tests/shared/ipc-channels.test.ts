import { describe, expect, it } from 'vitest'
import { ipcChannels } from '../../src/shared/ipc-channels.js'

describe('ipcChannels', () => {
  it('为沙箱预加载层提供不依赖校验库的固定白名单', () => {
    expect(ipcChannels.getAppState).toBe('app:get-state')
    expect(ipcChannels.createDownloadTasks).toBe('download:create')
    expect(Object.isFrozen(ipcChannels)).toBe(true)
  })
})
