import { describe, expect, it } from 'vitest'
import { createWindowOptions, resolveMainDirectory, resolvePreloadPath } from '../../src/main/window-options.js'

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

  it('使用沙箱窗口兼容的 cjs 预加载文件', () => {
    expect(resolvePreloadPath('C:\\app\\out\\main')).toBe('C:\\app\\out\\preload\\index.cjs')
  })

  it('从 ESM 模块 URL 解析主进程目录', () => {
    expect(resolveMainDirectory('file:///F:/Codex/app/out/main/index.js')).toBe(
      'F:\\Codex\\app\\out\\main'
    )
  })
})
