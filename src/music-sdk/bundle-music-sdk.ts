import { mkdir } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { build, type Plugin } from 'esbuild'

export interface BundleMusicSdkPlatformOptions {
  sdkRoot: string
  platformId: string
  outputFile: string
}

export async function bundleMusicSdkPlatform(
  options: BundleMusicSdkPlatformOptions
): Promise<void> {
  if (!options.sdkRoot.trim() || !options.platformId.trim() || !options.outputFile.trim()) {
    throw new Error('musicSdk 根目录、平台标识和输出文件不能为空')
  }

  await mkdir(dirname(options.outputFile), { recursive: true })
  await build({
    entryPoints: [join(options.sdkRoot, options.platformId, 'index.js')],
    outfile: options.outputFile,
    bundle: true,
    write: true,
    platform: 'node',
    format: 'esm',
    target: 'node20',
    plugins: [createPeekProHostPlugin()]
  })
}

function createPeekProHostPlugin(): Plugin {
  return {
    name: 'peekpro-music-sdk-host',
    setup(buildContext) {
      buildContext.onResolve({ filter: /^(\.\.\/)+index$/ }, () => ({
        path: 'host-index',
        namespace: 'peekpro-host'
      }))
      buildContext.onResolve({ filter: /^(\.\.\/)+request$/ }, () => ({
        path: 'host-request',
        namespace: 'peekpro-host'
      }))
      buildContext.onResolve({ filter: /^@renderer\/utils$/ }, () => ({
        path: 'host-renderer-utils',
        namespace: 'peekpro-host'
      }))

      buildContext.onLoad(
        { filter: /^host-index$/, namespace: 'peekpro-host' },
        () => ({
          loader: 'js',
          contents: hostIndexModule
        })
      )
      buildContext.onLoad(
        { filter: /^host-request$/, namespace: 'peekpro-host' },
        () => ({
          loader: 'js',
          contents: hostRequestModule
        })
      )
      buildContext.onLoad(
        { filter: /^host-renderer-utils$/, namespace: 'peekpro-host' },
        () => ({
          loader: 'js',
          contents: `export { decodeName } from 'host-index'`
        })
      )
      buildContext.onResolve(
        { filter: /^host-index$/, namespace: 'peekpro-host' },
        () => ({ path: 'host-index', namespace: 'peekpro-host' })
      )
    }
  }
}

const hostIndexModule = `
export function decodeName(value = '') {
  return String(value)
    .replace(/&#(\\d+);/g, (_match, code) => String.fromCharCode(Number(code)))
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
}

export function sizeFormate(value) {
  const bytes = Number(value)
  if (!Number.isFinite(bytes) || bytes <= 0) return ''
  if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + ' KB'
  return (bytes / 1024 / 1024).toFixed(1) + ' MB'
}

export function formatPlayTime(value) {
  const totalSeconds = Math.max(0, Math.trunc(Number(value) || 0))
  const minutes = Math.floor(totalSeconds / 60)
  const seconds = totalSeconds % 60
  return String(minutes).padStart(2, '0') + ':' + String(seconds).padStart(2, '0')
}

export function formatPlayCount(value) {
  const count = Number(value) || 0
  if (count >= 100000000) return (count / 100000000).toFixed(1) + '亿'
  if (count >= 10000) return (count / 10000).toFixed(1) + '万'
  return String(count)
}

export function dateFormat(value) { return String(value ?? '') }
export function dateFormat2(value) { return String(value ?? '') }
`

const hostRequestModule = `
export function httpFetch(url, options = {}) {
  const controller = new AbortController()
  const timeoutValue = Number(options.timeout)
  const timeoutMs = Number.isFinite(timeoutValue)
    ? Math.min(Math.max(Math.trunc(timeoutValue), 100), 30_000)
    : 15_000
  const timer = setTimeout(() => controller.abort(), timeoutMs)
  const method = typeof options.method === 'string' ? options.method.toUpperCase() : 'GET'
  const headers = new Headers(options.headers && typeof options.headers === 'object' ? options.headers : {})
  const requestOptions = {
    method,
    headers,
    redirect: 'follow',
    signal: controller.signal
  }

  if (method !== 'GET' && method !== 'HEAD') {
    if (options.form && typeof options.form === 'object') {
      requestOptions.body = new URLSearchParams(
        Object.entries(options.form).map(([key, value]) => [key, String(value)])
      ).toString()
      if (!headers.has('content-type')) {
        headers.set('content-type', 'application/x-www-form-urlencoded;charset=UTF-8')
      }
    } else if (typeof options.body === 'string' || options.body instanceof Uint8Array) {
      requestOptions.body = options.body
    }
  }

  const promise = fetch(String(url), requestOptions).then(async (response) => {
    const text = await response.text()
    let body = text
    const trimmed = text.trim()
    if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
      try { body = JSON.parse(trimmed) } catch { body = text }
    }

    const responseHeaders = {}
    response.headers.forEach((value, name) => { responseHeaders[name] = value })
    return {
      statusCode: response.status,
      headers: responseHeaders,
      body
    }
  }).finally(() => clearTimeout(timer))

  return {
    promise,
    cancelHttp() { controller.abort() }
  }
}
`
