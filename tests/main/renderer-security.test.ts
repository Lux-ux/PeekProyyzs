import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('renderer security policy', () => {
  it('限制脚本、样式和网络资源来源', async () => {
    const html = await readFile('src/renderer/index.html', 'utf8')
    expect(html).toContain('Content-Security-Policy')
    expect(html).toContain("default-src 'self'")
    expect(html).toContain("connect-src 'self' http://localhost:*")
  })

  it('生产启动不包含开发机音源绝对路径', async () => {
    const source = await readFile('src/main/app-services.ts', 'utf8')
    expect(source).not.toContain('F:\\\\Codex')
    expect(source).not.toContain('D:\\\\DOW')
  })
})
