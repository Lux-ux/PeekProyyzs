import { z } from 'zod'
import { describe, expect, it } from 'vitest'
import { AppError } from '../../src/shared/errors.js'
import { createValidatedHandler } from '../../src/main/ipc-handler.js'

describe('createValidatedHandler', () => {
  it('校验输入后调用业务处理器', async () => {
    const handler = createValidatedHandler(z.object({ keyword: z.string().min(1) }), async (input) => ({
      normalized: input.keyword.trim()
    }))

    await expect(handler({ keyword: ' 晴天 ' })).resolves.toEqual({
      ok: true,
      data: { normalized: '晴天' }
    })
  })

  it('非法参数返回公开错误而不是抛出异常', async () => {
    const handler = createValidatedHandler(z.object({ keyword: z.string().min(1) }), async () => null)

    await expect(handler({ keyword: '' })).resolves.toMatchObject({
      ok: false,
      error: { code: 'INVALID_INPUT' }
    })
  })

  it('业务异常不泄露内部地址', async () => {
    const handler = createValidatedHandler(z.object({ id: z.string() }), async () => {
      throw new AppError('SOURCE_REQUEST_FAILED', '音源请求失败', {
        internalMessage: 'https://api.example.test/url?token=secret'
      })
    })

    const result = await handler({ id: '1' })
    expect(result).toEqual({
      ok: false,
      error: { code: 'SOURCE_REQUEST_FAILED', message: '音源请求失败' }
    })
    expect(JSON.stringify(result)).not.toContain('secret')
  })
})
