import { z } from 'zod'
import { AppError, toPublicError } from '../shared/errors.js'
import type { IpcResult } from '../shared/ipc.js'

export function createValidatedHandler<TSchema extends z.ZodType, TResult>(
  schema: TSchema,
  handler: (input: z.infer<TSchema>) => Promise<TResult>
): (rawInput: unknown) => Promise<IpcResult<TResult>> {
  return async (rawInput: unknown): Promise<IpcResult<TResult>> => {
    const parsedInput = schema.safeParse(rawInput)
    if (!parsedInput.success) {
      return {
        ok: false,
        error: toPublicError(
          new AppError('INVALID_INPUT', '输入参数无效', {
            internalMessage: z.prettifyError(parsedInput.error)
          })
        )
      }
    }

    try {
      return { ok: true, data: await handler(parsedInput.data) }
    } catch (error) {
      return { ok: false, error: toPublicError(error) }
    }
  }
}
