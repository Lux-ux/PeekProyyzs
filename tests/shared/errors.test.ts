import { describe, expect, it } from 'vitest'
import { AppError, redactSensitiveText, toPublicError } from '../../src/shared/errors.js'
import { LxRuntimeError } from '../../src/source-runtime/lx-runtime.js'

describe('错误与脱敏', () => {
  it('隐藏 URL 查询参数和敏感请求头', () => {
    const input = 'GET https://music.example/song?id=1&token=secret Authorization: Bearer abc Cookie: sid=xyz'

    const output = redactSensitiveText(input)

    expect(output).not.toContain('secret')
    expect(output).not.toContain('Bearer abc')
    expect(output).not.toContain('sid=xyz')
    expect(output).toContain('https://music.example/song?[REDACTED]')
  })

  it('只向界面返回公开错误信息', () => {
    const error = new AppError('SOURCE_REQUEST_FAILED', '音源请求失败', {
      internalMessage: 'https://api.example.test/url?token=secret'
    })

    expect(toPublicError(error)).toEqual({
      code: 'SOURCE_REQUEST_FAILED',
      message: '音源请求失败'
    })
  })

  it('保留音源运行时的公开错误码和原因', () => {
    expect(toPublicError(new LxRuntimeError('SOURCE_INIT_INVALID', '音源缺少 sources 配置'))).toEqual({
      code: 'SOURCE_INIT_INVALID',
      message: '音源缺少 sources 配置'
    })
  })
})
