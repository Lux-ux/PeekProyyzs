// @vitest-environment jsdom
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { App } from '../../src/renderer/src/App'

describe('App', () => {
  it('显示下载助手名称和主要导航', () => {
    render(<App />)

    expect(screen.getByRole('heading', { name: '音乐下载' })).toBeInTheDocument()
    expect(screen.getByRole('navigation', { name: '主要导航' })).toBeInTheDocument()
  })
})
