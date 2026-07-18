import { readFile } from 'node:fs/promises'
import { describe, expect, it } from 'vitest'

describe('queue action layout', () => {
  it('在 118px 操作列中保持两个按钮单行显示', async () => {
    const css = await readFile('src/renderer/src/app.css', 'utf8')
    expect(css).toContain('grid-template-columns: 56px 56px')
    expect(css).toContain('white-space: nowrap')
  })
})
