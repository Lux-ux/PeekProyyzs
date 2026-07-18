import { describe, expect, it } from 'vitest'
import { createWindowOptions, resolvePreloadPath } from '../../src/main/window-options.js'

describe('createWindowOptions', () => {
  it('关闭渲染进程的 Node 权限并启用上下文隔离和沙箱', () => {
    const options = createWindowOptions('C:\\app\\preload.js')

    expect(options.webPreferences).toMatchObject({
      preload: 'C:\\app\\preload.js',
      nodeIntegration: false,
      contextIsolation: true,
      sandbox: true
    })
  })

  it('使用 electron-vite 生成的 mjs 预加载文件', () => {
    expect(resolvePreloadPath('C:\\app\\out\\main')).toBe('C:\\app\\out\\preload\\index.mjs')
  })
})
