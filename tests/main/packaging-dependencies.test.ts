import { readFile } from 'node:fs/promises'
import { resolve } from 'node:path'
import { describe, expect, it } from 'vitest'

describe('生产运行依赖', () => {
  it('esbuild 作为生产依赖随安装包分发', async () => {
    const packageJson = JSON.parse(
      await readFile(resolve('package.json'), 'utf8')
    ) as {
      dependencies?: Record<string, string>
      devDependencies?: Record<string, string>
    }

    expect(packageJson.dependencies?.esbuild).toBeTruthy()
    expect(packageJson.devDependencies?.esbuild).toBeUndefined()
  })
})
