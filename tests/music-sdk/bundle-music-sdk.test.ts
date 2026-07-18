import { mkdtemp, mkdir, readFile, rm, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { pathToFileURL } from 'node:url'
import { afterEach, describe, expect, it } from 'vitest'
import {
  bundleMusicSdkPlatform,
  resolveExternalFilesystemPath
} from '../../src/music-sdk/bundle-music-sdk.js'

const temporaryDirectories: string[] = []

afterEach(async () => {
  await Promise.all(
    temporaryDirectories.splice(0).map((directory) =>
      rm(directory, { recursive: true, force: true })
    )
  )
})

describe('bundleMusicSdkPlatform', () => {
  it('将 app.asar 内的外部工具路径映射到解包目录', () => {
    expect(resolveExternalFilesystemPath(
      'C:\\Program Files\\PeekPro Downloader\\resources\\app.asar\\node_modules\\@esbuild\\win32-x64\\esbuild.exe'
    )).toBe(
      'C:\\Program Files\\PeekPro Downloader\\resources\\app.asar.unpacked\\node_modules\\@esbuild\\win32-x64\\esbuild.exe'
    )
    expect(resolveExternalFilesystemPath('D:\\tools\\esbuild.exe')).toBe('D:\\tools\\esbuild.exe')
  })

  it('处理无扩展名导入并注入 PeekPro 宿主工具', async () => {
    const rootDirectory = await mkdtemp(join(tmpdir(), 'peekpro-music-sdk-'))
    temporaryDirectories.push(rootDirectory)
    const platformDirectory = join(rootDirectory, 'wy')
    await mkdir(platformDirectory, { recursive: true })

    await writeFile(
      join(platformDirectory, 'format.js'),
      `import { formatPlayTime } from '../../index'\nexport const format = formatPlayTime\n`,
      'utf8'
    )
    await writeFile(
      join(platformDirectory, 'index.js'),
      `import { format } from './format'\nexport default { format }\n`,
      'utf8'
    )

    const outputFile = join(rootDirectory, 'out', 'wy.mjs')
    await bundleMusicSdkPlatform({
      sdkRoot: rootDirectory,
      platformId: 'wy',
      outputFile
    })

    expect(await readFile(outputFile, 'utf8')).toContain('formatPlayTime')
    const bundledModule = await import(`${pathToFileURL(outputFile).href}?test=${Date.now()}`)
    expect(bundledModule.default.format(65)).toBe('01:05')
  })
})
