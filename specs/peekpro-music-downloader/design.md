# PeekPro 音乐下载助手技术设计

完整产品设计见：`docs/superpowers/specs/2026-07-19-peekpro-music-downloader-design.md`。

## 技术栈

- Electron：Windows 桌面壳、主进程、预加载桥接和安装包。
- React + TypeScript + Vite：渲染进程界面。
- Lucide React：标准操作图标与工具提示。
- better-sqlite3：任务、历史、音源元数据和恢复状态。
- Vitest + Testing Library：单元与组件测试。
- Playwright Electron：关键桌面流程测试。
- electron-builder：Windows x64 NSIS 安装包。
- ffmpeg-static：第三种单曲保存方式所需的跨格式封面和歌曲信息写入。

## 目录边界

```text
src/
  main/                 Electron 主进程、IPC、目录和日志
  preload/              最小权限 IPC API
  renderer/             React 工作台界面
  source-runtime/       LX 音源隔离运行时
  music-sdk/            musicSdk 适配层和标准化模型
  downloader/           流式下载、校验、续传和元数据
  queue/                调度、状态机、重试和恢复
  storage/              SQLite、设置和迁移
  shared/               IPC 类型、错误码和通用校验
tests/
  fixtures/             本地音源和音频测试夹具
  integration/          模拟 HTTP 服务与跨模块测试
  e2e/                  Electron 关键流程
```

## 关键设计

### 音源运行时

自定义脚本在独立进程或 Worker 中通过 Node `vm` 上下文执行。上下文只暴露 `globalThis.lx` 所需的事件、请求和消息接口，不暴露 `require`、`process`、文件系统或子进程。

运行时必须验证：

1. 脚本能在超时内调用 `lx.send(EVENT_NAMES.inited, ...)`。
2. `sources` 结构包含合法平台、动作和音质。
3. `musicUrl` 请求能返回 HTTP(S) URL 或明确错误。
4. 终止失控脚本不会影响 Electron 主进程。

### musicSdk 适配

现有 `musicSdk` 是原始 ESM 源文件。构建阶段使用 esbuild 处理扩展名解析和依赖，将搜索、歌单、歌词和歌曲信息能力打包为受控适配模块。自定义音源主要负责最终音频地址解析。

### IPC

预加载层只暴露白名单方法，例如：

- `searchMusic`
- `parseLink`
- `listSources`
- `importSource`
- `testSource`
- `createDownloadTasks`
- `pauseTask`
- `resumeTask`
- `cancelTask`
- `chooseDirectory`

所有 IPC 输入使用运行时校验，返回结构化错误码，不向界面暴露原始异常和敏感 URL。

### 下载状态机

```text
queued -> resolving -> downloading -> verifying -> completed
                         |     |          |
                         |     |          +-> failed
                         |     +-> paused / failed / cancelled
                         +-> failed

existing target -> skipped
```

### 文件写入

- 正式文件存在：跳过。
- 匹配的 `.part` 存在且服务器支持 Range：续传。
- 不匹配或不支持 Range：重新下载当前歌曲。
- 校验成功：关闭文件句柄后原子改名。
- 元数据写入失败：保留已下载音频并将附加处理标记为失败，允许单独重试。

### 数据库

核心表：

- `download_groups`
- `download_tasks`
- `download_attempts`
- `sources`
- `source_versions`
- `source_health`
- `download_history`

队列状态变更与尝试记录在同一事务中写入。数据库启动时执行版本迁移和完整性检查。

### 界面

采用已确认的侧栏工作台。队列操作列固定宽度，每行只保留一个主要操作和“更多”菜单。渲染进程使用稳定网格轨道，避免状态和进度变化造成布局位移。

## 高风险验证顺序

1. 先完成 musicSdk 和 LX 音源运行时技术验证。
2. 再完成下载和恢复引擎。
3. 最后接入完整界面和打包。

如果第一阶段无法兼容现有脚本，应先修正适配层或明确阻塞，不得用静态假数据代替真实音源后继续宣称功能完成。

## 安全

- 音源进程隔离、超时和终止。
- IPC 白名单和参数校验。
- URL 日志脱敏。
- 不读取 PeekPro 凭据。
- 不允许音源执行系统命令。
- 不覆盖已有正式文件。

## 测试

- 每个核心模块先写失败测试，再写最小实现。
- 使用本地模拟 HTTP 服务测试续传、超时、错误响应和多音源切换。
- 使用 Playwright Electron 测试搜索、导入、创建任务和队列操作。
- 使用同一视口截图进行设计 QA，最终 `design-qa.md` 必须为 `final result: passed`。
