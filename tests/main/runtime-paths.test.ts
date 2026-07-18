import { describe, expect, it } from 'vitest'
import { resolveBundledBinaryPath } from '../../src/main/runtime-paths.js'

describe('resolveBundledBinaryPath', () => {
  it('直接返回字符串路径', () => {
    expect(resolveBundledBinaryPath('C:\\tools\\ffmpeg.exe')).toBe('C:\\tools\\ffmpeg.exe')
  })

  it('兼容 ESM 默认导出对象', () => {
    expect(resolveBundledBinaryPath({ default: 'C:\\tools\\ffmpeg.exe' })).toBe(
      'C:\\tools\\ffmpeg.exe'
    )
  })

  it('无有效路径时返回 null', () => {
    expect(resolveBundledBinaryPath({ default: null })).toBeNull()
  })
})
