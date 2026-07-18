import { Worker } from 'node:worker_threads'
import { Script } from 'node:vm'

export interface LoadLxSourceOptions {
  timeoutMs: number
}

export interface LxSourceDefinition {
  name: string
  type: string
  actions: string[]
  qualitys: string[]
}

export interface MusicUrlRequest {
  sourceId: string
  quality: string
  musicInfo: Record<string, unknown>
}

export interface LoadedLxSource {
  sources: Record<string, LxSourceDefinition>
  requestMusicUrl(request: MusicUrlRequest): Promise<string>
  dispose(): Promise<void>
}

export type LxRuntimeErrorCode =
  | 'SOURCE_SCRIPT_SYNTAX_ERROR'
  | 'SOURCE_SCRIPT_EXECUTION_ERROR'
  | 'SOURCE_INIT_TIMEOUT'
  | 'SOURCE_INIT_INVALID'
  | 'SOURCE_REQUEST_HANDLER_MISSING'
  | 'SOURCE_REQUEST_TIMEOUT'
  | 'SOURCE_REQUEST_FAILED'
  | 'SOURCE_URL_INVALID'

export class LxRuntimeError extends Error {
  constructor(
    public readonly code: LxRuntimeErrorCode,
    message: string
  ) {
    super(message)
    this.name = 'LxRuntimeError'
  }
}

interface WorkerInitedMessage {
  type: 'inited'
  payload: unknown
}

interface WorkerLoadErrorMessage {
  type: 'load-error'
  code: 'SOURCE_SCRIPT_SYNTAX_ERROR' | 'SOURCE_SCRIPT_EXECUTION_ERROR'
  message: string
}

interface WorkerResponseMessage {
  type: 'response'
  requestId: number
  success: boolean
  value?: unknown
  error?: string
}

type WorkerMessage = WorkerInitedMessage | WorkerLoadErrorMessage | WorkerResponseMessage

interface PendingRequest {
  resolve(value: string): void
  reject(error: Error): void
  timer: NodeJS.Timeout
}

const workerSource = String.raw`
const { parentPort, workerData } = require('node:worker_threads')
const vm = require('node:vm')

let requestDispatcher = null
let httpResponseDispatcher = null
let activeHttpRequests = 0
const maximumHttpRequests = 8
const maximumResponseBytes = 4 * 1024 * 1024

async function readLimitedTextResponse(response) {
  const declaredLength = Number(response.headers.get('content-length') || 0)
  if (Number.isFinite(declaredLength) && declaredLength > maximumResponseBytes) {
    if (response.body) await response.body.cancel()
    throw new Error('HTTP 响应超过 4 MB')
  }
  if (!response.body) return ''
  const reader = response.body.getReader()
  const decoder = new TextDecoder()
  let receivedBytes = 0
  let text = ''
  try {
    while (true) {
      const result = await reader.read()
      if (result.done) break
      receivedBytes += result.value.byteLength
      if (receivedBytes > maximumResponseBytes) {
        await reader.cancel()
        throw new Error('HTTP 响应超过 4 MB')
      }
      text += decoder.decode(result.value, { stream: true })
    }
    return text + decoder.decode()
  } finally {
    reader.releaseLock()
  }
}

function performHttpRequest(requestId, url, serializedOptions) {
  if (activeHttpRequests >= maximumHttpRequests) {
    deliverHttpResponse(requestId, '并发 HTTP 请求超过 8 个', null)
    return
  }
  let requestOptions = {}
  let parsedUrl
  try {
    requestOptions = JSON.parse(serializedOptions)
    parsedUrl = new URL(String(url))
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('unsupported protocol')
    }
  } catch {
    deliverHttpResponse(requestId, '仅允许 HTTP 或 HTTPS 请求', null)
    return
  }

  const requestedTimeout = Number(requestOptions.timeout)
  const timeoutMs = Number.isFinite(requestedTimeout)
    ? Math.min(Math.max(Math.trunc(requestedTimeout), 100), 30_000)
    : 10_000
  const method = typeof requestOptions.method === 'string'
    ? requestOptions.method.toUpperCase()
    : 'GET'
  const allowedMethods = new Set(['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'HEAD'])
  if (!allowedMethods.has(method)) {
    deliverHttpResponse(requestId, '不支持的 HTTP 方法', null)
    return
  }

  const headers = {}
  if (requestOptions.headers && typeof requestOptions.headers === 'object') {
    for (const [name, value] of Object.entries(requestOptions.headers)) {
      if (typeof value === 'string') headers[name] = value
      else if (typeof value === 'number') headers[name] = String(value)
    }
  }

  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const fetchOptions = {
    method,
    headers,
    redirect: 'follow',
    signal: controller.signal
  }
  if (method !== 'GET' && method !== 'HEAD' && typeof requestOptions.body === 'string') {
    fetchOptions.body = requestOptions.body
  }

  activeHttpRequests += 1
  fetch(parsedUrl, fetchOptions)
    .then(async (response) => {
      const body = await readLimitedTextResponse(response)
      const responseHeaders = {}
      response.headers.forEach((value, name) => {
        responseHeaders[name] = value
      })
      deliverHttpResponse(requestId, '', {
        statusCode: response.status,
        headers: responseHeaders,
        body
      })
    })
    .catch((error) => {
      const message = error && error.name === 'AbortError'
        ? 'HTTP 请求超时'
        : error instanceof Error ? error.message : String(error)
      deliverHttpResponse(requestId, message, null)
    })
    .finally(() => {
      activeHttpRequests -= 1
      clearTimeout(timer)
    })
}

function deliverHttpResponse(requestId, errorMessage, response) {
  if (!httpResponseDispatcher) return
  httpResponseDispatcher(
    requestId,
    errorMessage,
    response == null ? '' : JSON.stringify(response)
  )
}

const hostBridge = Object.freeze({
  setRequestDispatcher(dispatcher) {
    requestDispatcher = dispatcher
  },
  setHttpResponseDispatcher(dispatcher) {
    httpResponseDispatcher = dispatcher
  },
  startHttpRequest(requestId, url, serializedOptions) {
    performHttpRequest(requestId, url, serializedOptions)
  },
  sendEvent(eventName, serializedPayload) {
    if (eventName !== 'inited') return
    try {
      parentPort.postMessage({ type: 'inited', payload: JSON.parse(serializedPayload) })
    } catch {
      parentPort.postMessage({
        type: 'load-error',
        code: 'SOURCE_SCRIPT_EXECUTION_ERROR',
        message: '音源初始化数据无法序列化'
      })
    }
  },
  postResponse(requestId, success, serializedValue, errorMessage) {
    let value
    if (success && typeof serializedValue === 'string') {
      try {
        value = JSON.parse(serializedValue)
      } catch {
        success = false
        errorMessage = '音源返回值无法序列化'
      }
    }
    parentPort.postMessage({
      type: 'response',
      requestId,
      success,
      value,
      error: errorMessage || undefined
    })
  }
})

const context = vm.createContext({ __hostBridge: hostBridge }, {
  codeGeneration: { strings: false, wasm: false }
})

const bootstrapSource = [
  "'use strict';",
  '((bridge) => {',
  "  const EVENT_NAMES = Object.freeze({ inited: 'inited', request: 'request', updateAlert: 'updateAlert' })",
  '  let requestHandler = null',
  '  let nextHttpRequestId = 0',
  '  const httpCallbacks = new Map()',
  '  const normalizeOptions = (options) => {',
  '    if (!options || typeof options !== \'object\') return {}',
  '    const normalized = {}',
  "    if (typeof options.method === 'string') normalized.method = options.method",
  "    if (typeof options.timeout === 'number') normalized.timeout = options.timeout",
  "    if (typeof options.body === 'string') normalized.body = options.body",
  '    if (options.headers && typeof options.headers === \'object\') {',
  '      normalized.headers = {}',
  '      for (const [name, value] of Object.entries(options.headers)) {',
  "        if (typeof value === 'string' || typeof value === 'number') normalized.headers[name] = String(value)",
  '      }',
  '    }',
  '    return normalized',
  '  }',
  '  const request = (url, options, callback) => {',
  "    const responseCallback = typeof options === 'function' ? options : callback",
  "    const requestOptions = typeof options === 'function' ? {} : normalizeOptions(options)",
  "    if (typeof responseCallback !== 'function') throw new TypeError('request callback is required')",
  '    const requestId = ++nextHttpRequestId',
  '    httpCallbacks.set(requestId, responseCallback)',
  '    bridge.startHttpRequest(requestId, String(url), JSON.stringify(requestOptions))',
  '  }',
  '  const deliverHttpResponse = (requestId, errorMessage, serializedResponse) => {',
  '    const callback = httpCallbacks.get(requestId)',
  '    if (!callback) return',
  '    httpCallbacks.delete(requestId)',
  "    if (errorMessage) callback(new Error(errorMessage))",
  "    else callback(null, JSON.parse(serializedResponse))",
  '  }',
  '  const dispatchRequest = (requestId, serializedPayload) => {',
  '    if (!requestHandler) {',
  "      bridge.postResponse(requestId, false, '', '音源未注册 request 处理器')",
  '      return',
  '    }',
  '    Promise.resolve()',
  '      .then(() => requestHandler(JSON.parse(serializedPayload)))',
  "      .then((value) => bridge.postResponse(requestId, true, JSON.stringify(value), ''))",
  "      .catch((error) => bridge.postResponse(requestId, false, '', error instanceof Error ? error.message : String(error)))",
  '  }',
  '  bridge.setRequestDispatcher(dispatchRequest)',
  '  bridge.setHttpResponseDispatcher(deliverHttpResponse)',
  '  const lx = Object.freeze({',
  '    EVENT_NAMES,',
  '    request,',
  '    on(eventName, handler) {',
  "      if (eventName === EVENT_NAMES.request && typeof handler === 'function') requestHandler = handler",
  '    },',
  '    send(eventName, payload) {',
  '      bridge.sendEvent(eventName, JSON.stringify(payload))',
  '    }',
  '  })',
  '  const silent = () => undefined',
  '  Object.defineProperty(globalThis, \'lx\', { value: lx, writable: false, configurable: false })',
  '  Object.defineProperty(globalThis, \'console\', {',
  '    value: Object.freeze({ log: silent, info: silent, warn: silent, error: silent }),',
  '    writable: false, configurable: false',
  '  })',
  '})(globalThis.__hostBridge)',
  'delete globalThis.__hostBridge'
].join('\n')

new vm.Script(bootstrapSource, { filename: 'lx-bootstrap.js' }).runInContext(context)

parentPort.on('message', async (message) => {
  if (!message || message.type !== 'request') return

  if (!requestDispatcher) {
    parentPort.postMessage({
      type: 'response',
      requestId: message.requestId,
      success: false,
      error: '音源未注册 request 处理器'
    })
    return
  }

  try {
    requestDispatcher(message.requestId, JSON.stringify(message.payload))
  } catch (error) {
    parentPort.postMessage({
      type: 'response',
      requestId: message.requestId,
      success: false,
      error: error instanceof Error ? error.message : String(error)
    })
  }
})

try {
  const sourceScript = new vm.Script(workerData.script, { filename: 'custom-source.js' })
  sourceScript.runInContext(context, { timeout: workerData.timeoutMs })
} catch (error) {
  parentPort.postMessage({
    type: 'load-error',
    code: error instanceof SyntaxError ? 'SOURCE_SCRIPT_SYNTAX_ERROR' : 'SOURCE_SCRIPT_EXECUTION_ERROR',
    message: error instanceof Error ? error.message : String(error)
  })
}
`

export async function loadLxSource(
  script: string,
  options: LoadLxSourceOptions
): Promise<LoadedLxSource> {
  if (!script.trim()) {
    throw new LxRuntimeError('SOURCE_INIT_INVALID', '音源脚本不能为空')
  }
  if (!Number.isInteger(options.timeoutMs) || options.timeoutMs < 1) {
    throw new LxRuntimeError('SOURCE_INIT_INVALID', '超时时间必须是正整数')
  }

  try {
    new Script(script, { filename: 'custom-source.js' })
  } catch (error) {
    throw new LxRuntimeError(
      'SOURCE_SCRIPT_SYNTAX_ERROR',
      error instanceof Error ? error.message : '音源脚本语法错误'
    )
  }

  const worker = new Worker(workerSource, {
    eval: true,
    workerData: { script, timeoutMs: options.timeoutMs },
    resourceLimits: {
      maxOldGenerationSizeMb: 64,
      maxYoungGenerationSizeMb: 16,
      codeRangeSizeMb: 16,
      stackSizeMb: 4
    }
  })

  let initialized = false
  let requestId = 0
  const pendingRequests = new Map<number, PendingRequest>()

  const sources = await new Promise<Record<string, LxSourceDefinition>>((resolve, reject) => {
    const timer = setTimeout(() => {
      void worker.terminate()
      reject(new LxRuntimeError('SOURCE_INIT_TIMEOUT', '音源脚本未在限定时间内完成初始化'))
    }, options.timeoutMs)

    const fail = (error: Error): void => {
      if (initialized) return
      clearTimeout(timer)
      initialized = true
      void worker.terminate()
      reject(error)
    }

    worker.once('error', (error: unknown) => {
      fail(
        new LxRuntimeError(
          'SOURCE_SCRIPT_EXECUTION_ERROR',
          error instanceof Error ? error.message : '音源 Worker 执行失败'
        )
      )
    })

    worker.on('message', (rawMessage: unknown) => {
      const message = parseWorkerMessage(rawMessage)
      if (!message) return

      if (message.type === 'load-error') {
        fail(new LxRuntimeError(message.code, message.message))
        return
      }

      if (message.type === 'inited' && !initialized) {
        try {
          const parsedSources = parseSources(message.payload)
          clearTimeout(timer)
          initialized = true
          resolve(parsedSources)
        } catch (error) {
          fail(
            error instanceof LxRuntimeError
              ? error
              : new LxRuntimeError('SOURCE_INIT_INVALID', '音源初始化数据无效')
          )
        }
        return
      }

      if (message.type === 'response') {
        const pending = pendingRequests.get(message.requestId)
        if (!pending) return
        clearTimeout(pending.timer)
        pendingRequests.delete(message.requestId)

        if (!message.success) {
          pending.reject(
            new LxRuntimeError('SOURCE_REQUEST_FAILED', message.error ?? '音源请求失败')
          )
          return
        }

        try {
          pending.resolve(parseHttpUrl(message.value))
        } catch (error) {
          pending.reject(
            error instanceof Error
              ? error
              : new LxRuntimeError('SOURCE_URL_INVALID', '音源返回的地址无效')
          )
        }
      }
    })
  })

  return {
    sources,
    requestMusicUrl(request): Promise<string> {
      const source = sources[request.sourceId]
      if (!source || !source.actions.includes('musicUrl')) {
        return Promise.reject(
          new LxRuntimeError('SOURCE_REQUEST_HANDLER_MISSING', '所选音源不支持歌曲地址解析')
        )
      }
      if (!source.qualitys.includes(request.quality)) {
        return Promise.reject(
          new LxRuntimeError('SOURCE_REQUEST_FAILED', '所选音源不支持目标音质')
        )
      }

      const currentRequestId = ++requestId
      return new Promise<string>((resolve, reject) => {
        const timer = setTimeout(() => {
          pendingRequests.delete(currentRequestId)
          reject(new LxRuntimeError('SOURCE_REQUEST_TIMEOUT', '音源地址解析超时'))
        }, options.timeoutMs)

        pendingRequests.set(currentRequestId, { resolve, reject, timer })
        worker.postMessage({
          type: 'request',
          requestId: currentRequestId,
          payload: {
            action: 'musicUrl',
            source: request.sourceId,
            info: {
              musicInfo: request.musicInfo,
              type: request.quality
            }
          }
        })
      })
    },
    async dispose(): Promise<void> {
      for (const pending of pendingRequests.values()) {
        clearTimeout(pending.timer)
        pending.reject(new LxRuntimeError('SOURCE_REQUEST_FAILED', '音源运行时已关闭'))
      }
      pendingRequests.clear()
      await worker.terminate()
    }
  }
}

function parseWorkerMessage(value: unknown): WorkerMessage | null {
  if (!isRecord(value) || typeof value.type !== 'string') return null

  if (value.type === 'inited') {
    return { type: 'inited', payload: value.payload }
  }
  if (
    value.type === 'load-error' &&
    (value.code === 'SOURCE_SCRIPT_SYNTAX_ERROR' ||
      value.code === 'SOURCE_SCRIPT_EXECUTION_ERROR') &&
    typeof value.message === 'string'
  ) {
    return { type: 'load-error', code: value.code, message: value.message }
  }
  if (
    value.type === 'response' &&
    typeof value.requestId === 'number' &&
    typeof value.success === 'boolean'
  ) {
    return {
      type: 'response',
      requestId: value.requestId,
      success: value.success,
      value: value.value,
      error: typeof value.error === 'string' ? value.error : undefined
    }
  }
  return null
}

function parseSources(value: unknown): Record<string, LxSourceDefinition> {
  if (!isRecord(value) || !isRecord(value.sources)) {
    throw new LxRuntimeError('SOURCE_INIT_INVALID', 'inited 必须包含 sources 对象')
  }

  const parsedSources: Record<string, LxSourceDefinition> = {}
  for (const [sourceId, definition] of Object.entries(value.sources)) {
    if (!sourceId.trim() || !isRecord(definition)) {
      throw new LxRuntimeError('SOURCE_INIT_INVALID', '音源标识或定义无效')
    }
    if (
      typeof definition.name !== 'string' ||
      typeof definition.type !== 'string' ||
      !isStringArray(definition.actions) ||
      !isStringArray(definition.qualitys)
    ) {
      throw new LxRuntimeError('SOURCE_INIT_INVALID', `音源 ${sourceId} 的字段不完整`)
    }

    parsedSources[sourceId] = {
      name: definition.name,
      type: definition.type,
      actions: [...definition.actions],
      qualitys: [...definition.qualitys]
    }
  }

  if (Object.keys(parsedSources).length === 0) {
    throw new LxRuntimeError('SOURCE_INIT_INVALID', '音源列表不能为空')
  }
  return parsedSources
}

function parseHttpUrl(value: unknown): string {
  if (typeof value !== 'string') {
    throw new LxRuntimeError('SOURCE_URL_INVALID', '音源未返回字符串地址')
  }

  try {
    const parsedUrl = new URL(value)
    if (parsedUrl.protocol !== 'http:' && parsedUrl.protocol !== 'https:') {
      throw new Error('unsupported protocol')
    }
    return parsedUrl.toString()
  } catch {
    throw new LxRuntimeError('SOURCE_URL_INVALID', '音源返回的不是有效 HTTP 地址')
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isStringArray(value: unknown): value is string[] {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === 'string')
}
