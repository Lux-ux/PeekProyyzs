import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('responsive desktop layout', () => {
  it('在 Windows 高缩放的有效窄视口下不强制整页 960px 宽度', async () => {
    const css = await readFile('src/renderer/src/app.css', 'utf8')
    expect(css).not.toContain('html, body, #root { width: 100%; min-width: 960px;')
    expect(css).toContain('@media (max-width: 800px)')
    expect(css).toContain('grid-template-columns: 58px minmax(0, 1fr)')
  })
})
