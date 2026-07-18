import { describe, expect, it } from 'vitest'
import { formatStartupError } from '../../src/main/startup-error.js'

describe('formatStartupError', () => {
  it('保留错误名称、消息和调用栈用于首次启动诊断', () => {
    const error = new Error('数据库加载失败')
    error.stack = 'Error: 数据库加载失败\n at startup'

    expect(formatStartupError(error)).toContain('数据库加载失败')
    expect(formatStartupError(error)).toContain('at startup')
  })

  it('兼容非 Error 异常', () => {
    expect(formatStartupError('未知失败')).toContain('未知失败')
  })
})
