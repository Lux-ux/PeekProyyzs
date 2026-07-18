# PeekPro 音乐下载助手设计 QA

## 对比目标

- 参考设计：
  - `.superpowers/brainstorm/58-1784397296/content/layout-a-detail.html`
  - `.superpowers/brainstorm/58-1784397296/content/source-management-v2.html`
  - `.superpowers/brainstorm/58-1784397296/content/download-queue-buttons-v2.html`
- 实际实现：Electron 生产构建，`1180 x 760` 主窗口。
- 最小窗口验证：`960 x 640`，分别使用 `100%`、`125%`、`150%` 缩放。
- 状态：真实结构的歌曲结果、长歌单多选、音源列表、失败队列、安装版空态和六页导航。

## 证据

- 最新实现截图：
  - `output/design-qa/app-search-results-final.png`
  - `output/design-qa/app-playlist-detail-final.png`
  - `output/design-qa/app-queue-final.png`
  - `output/design-qa/app-sources-actions-final.png`
  - `output/design-qa/app-search-960x640-zoom-1-25-final.png`
  - `output/design-qa/app-playlist-960x640-zoom-1-25-final.png`
  - `output/design-qa/app-playlist-960x640-zoom-1-5-final.png`
  - `output/design-qa/app-sources-960x640-zoom-1-5-final.png`
  - `output/design-qa/app-installed-first-start-final.png`
  - `output/design-qa/app-installed-upgrade-final.png`
- 宽度数据：`output/design-qa/qa-metrics.json`。
- 聚焦区域：队列 118px 操作列使用 `56px + 56px + 6px`；音源操作列使用“测试 + 更多”，长歌单和音源表格在窄视口内局部滚动。

## 设计检查

- 字体与排版：使用 `Microsoft YaHei UI` / `Segoe UI`，标题、正文、辅助信息层级清晰；字间距为 0，长路径和歌曲信息使用截断或表格内滚动。
- 间距与布局：150px 深色侧栏、56px 顶栏、20px 主内容边距与参考一致；卡片和控件圆角不超过 6px。
- 颜色与状态：主操作蓝 `#2563eb`，成功绿、警告琥珀、错误红均有独立语义；没有渐变或装饰色块。
- 图标：所有操作使用同一套 Lucide 图标；没有手绘 SVG、文字图标或占位图。
- 文案：搜索、链接、队列、历史、音源和设置页面文案均可独立理解；批量下载明确标注“仅保存音频文件”。
- 可访问性：导航、输入、复选框、弹窗、按钮和菜单使用语义元素；键盘 Tab 可从“搜索音乐”移动到“链接导入”，焦点轮廓为实线蓝色。
- 响应式：1180 x 760、960 x 640 的 125% 与 150% 缩放下，根节点 `scrollWidth` 均等于 `clientWidth`；窄有效视口切换为 58px 图标侧栏，宽表格只在自身区域滚动。
- 运行状态：开发构建、生产构建、首次安装版和覆盖升级版的预加载桥接均正常；最终安装产物真实歌曲搜索返回结果，真实 Electron 检查没有页面异常。

## 修复历史

1. P2：高缩放下根节点强制 960px，导致整页横向溢出。
   - 修复：移除根节点最小宽度，增加 800px 响应式图标侧栏和表格局部滚动。
   - 复测：100%、125%、150% 的页面宽度均与视口一致。
2. P1：队列 118px 操作列中“重试 / 更多”被图标挤成两行。
   - 修复：操作按钮改为 `56px + 56px + 6px`，缩小图文间距并禁止换行。
   - 复测：四条失败任务的两个按钮均单行显示，无重叠。
3. P2：音源页缺少参考设计中的自动选择和更新摘要。
   - 修复：增加按音质选择最快启用音源的摘要，以及在线音源更新与回退说明。
   - 复测：音源列表、摘要区和导入操作在同一视口内完整显示。
4. P2：新增歌单详情与音源测试操作缺少最新高缩放证据。
   - 修复：增加固定长歌单、双音源、失败队列和安装版的自动截图流程，并记录根节点与局部容器宽度。
   - 复测：1180 x 760、960 x 640 的 125% 与 150% 缩放均无整窗横向溢出，按钮无重叠或裁切。

## 剩余说明

- 最新视觉证据使用固定测试数据，以便稳定覆盖长歌单、双音源和失败队列；真实网络能力另由 5 项本机在线回归验证。
- 截图可确认可见排版和缩放回流；完整屏幕阅读器兼容性仍需专用辅助技术人工测试，不能仅凭截图宣称完全符合 WCAG。

final result: passed
