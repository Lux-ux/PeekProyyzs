import type { JSX } from 'react'

const navigationItems = ['搜索', '链接导入', '下载队列', '历史记录', '音源管理', '设置']

export function App(): JSX.Element {
  return (
    <div>
      <aside>
        <h1>音乐下载</h1>
        <nav aria-label="主要导航">
          {navigationItems.map((item) => (
            <button key={item} type="button">
              {item}
            </button>
          ))}
        </nav>
      </aside>
      <main>
        <h2>搜索歌曲</h2>
      </main>
    </div>
  )
}
