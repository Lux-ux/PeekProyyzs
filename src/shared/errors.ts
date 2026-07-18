export type AppErrorCode =
  | 'INVALID_INPUT'
  | 'NOT_FOUND'
  | 'SOURCE_SCRIPT_SYNTAX_ERROR'
  | 'SOURCE_SCRIPT_EXECUTION_ERROR'
  | 'SOURCE_INIT_TIMEOUT'
  | 'SOURCE_INIT_INVALID'
  | 'SOURCE_REQUEST_HANDLER_MISSING'
  | 'SOURCE_REQUEST_TIMEOUT'
  | 'SOURCE_REQUEST_FAILED'
  | 'SOURCE_URL_INVALID'
  | 'TARGET_QUALITY_UNAVAILABLE'
  | 'DOWNLOAD_FAILED'
  | 'DOWNLOAD_INVALID_RESPONSE'
  | 'STORAGE_ERROR'
  | 'INTERNAL_ERROR'

export interface PublicError {
  code: AppErrorCode
  message: string
}

export interface AppErrorDetails {
  internalMessage?: string
  cause?: unknown
  outputPath?: string
}

export class AppError extends Error {
  constructor(
    public readonly code: AppErrorCode,
    message: string,
    public readonly details: AppErrorDetails = {}
  ) {
    super(message)
    this.name = 'AppError'
  }
}

const publicErrorCodes = new Set<AppErrorCode>([
  'INVALID_INPUT',
  'NOT_FOUND',
  'SOURCE_SCRIPT_SYNTAX_ERROR',
  'SOURCE_SCRIPT_EXECUTION_ERROR',
  'SOURCE_INIT_TIMEOUT',
  'SOURCE_INIT_INVALID',
  'SOURCE_REQUEST_HANDLER_MISSING',
  'SOURCE_REQUEST_TIMEOUT',
  'SOURCE_REQUEST_FAILED',
  'SOURCE_URL_INVALID',
  'TARGET_QUALITY_UNAVAILABLE',
  'DOWNLOAD_FAILED',
  'DOWNLOAD_INVALID_RESPONSE',
  'STORAGE_ERROR',
  'INTERNAL_ERROR'
])

export function toPublicError(error: unknown): PublicError {
  if (error instanceof AppError) {
    return { code: error.code, message: error.message }
  }
  if (error instanceof Error && 'code' in error && publicErrorCodes.has(error.code as AppErrorCode)) {
    return { code: error.code as AppErrorCode, message: redactSensitiveText(error.message) }
  }
  return { code: 'INTERNAL_ERROR', message: '操作失败，请稍后重试' }
}

export function redactSensitiveText(value: string): string {
  return value
    .replace(/https?:\/\/[^\s]+/gi, (urlText) => redactUrl(urlText))
    .replace(/\b(authorization|cookie|set-cookie)\s*:\s*[^\r\n]+/gi, '$1: [REDACTED]')
    .replace(/\b(token|access_token|auth_token|api[_-]?key|password)=([^\s&]+)/gi, '$1=[REDACTED]')
}

function redactUrl(urlText: string): string {
  const trailingMatch = urlText.match(/[),.;]+$/)
  const trailing = trailingMatch?.[0] ?? ''
  const cleanUrl = trailing ? urlText.slice(0, -trailing.length) : urlText

  try {
    const parsed = new URL(cleanUrl)
    if (parsed.search) parsed.search = '?[REDACTED]'
    parsed.hash = ''
    return `${parsed.toString()}${trailing}`
  } catch {
    return '[REDACTED_URL]'
  }
}
