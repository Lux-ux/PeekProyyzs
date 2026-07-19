# PeekProyyzs

> 原项目定位：基于羊老的 PeekPro 壳子，二次开发音乐下载插件。

基于 PeekPro 使用场景开发的独立 Windows 音乐下载助手。项目复用本机 PeekPro `musicSdk` 数据，并支持兼容 LX Music 契约的自定义音源；它不修改 PeekPro EXE、Hive、账号、Cookie 或 Token。

> 当前实现是独立的 Electron 桌面程序，不是对 PeekPro 二进制文件的补丁，也不包含绕过 DRM、付费验证或访问控制的能力。

## 下载

- [直接下载 Windows x64 安装包（v0.1.0）](https://github.com/Lux-ux/PeekProyyzs/releases/download/v0.1.0/PeekPro-Music-Downloader-Setup-0.1.0.exe)
- [查看全部发布版本](https://github.com/Lux-ux/PeekProyyzs/releases)
- [PeekPro 新手一键配置图文教程（已迁移至独立仓库）](https://github.com/Lux-ux/PeekPro-Newbie)

| 项目 | 信息 |
| --- | --- |
| 当前版本 | `v0.1.0` |
| 支持平台 | Windows x64 |
| 文件大小 | 138,254,834 字节（约 131.85 MiB） |
| SHA-256 | `18E64A31F6140112C7832734C624D755823A11BC12B5BDFD8463F4DC07BE9152` |

> 安装包尚未配置商业代码签名证书，Windows 可能显示“未知发布者”。请从本仓库 Releases 下载，并在安装前核对 SHA-256。

## 技术概览

- Electron 43 + React 19 + TypeScript 6。
- 主进程负责业务编排、文件系统、SQLite 和网络下载。
- 沙箱预加载层只暴露白名单 IPC（进程间通信）接口。
- 渲染层只负责界面和交互，不直接访问 Node.js。
- `musicSdk` 负责歌曲、歌词和歌单数据适配。
- LX 音源脚本在受限 Worker（独立工作线程）中运行，仅用于解析下载地址。
- `better-sqlite3` 保存设置、队列、历史、音源版本和健康状态。
- `ffmpeg-static` 写入音频元数据和封面。

```mermaid
flowchart LR
  UI["React 渲染层"] -->|contextBridge| PRELOAD["沙箱预加载层"]
  PRELOAD -->|白名单 IPC + Zod 校验| MAIN["Electron 主进程"]
  MAIN --> SERVICES["AppServices"]
  SERVICES --> MUSIC["MusicService"]
  SERVICES --> SOURCE["SourceManager"]
  SERVICES --> QUEUE["QueueManager"]
  MUSIC --> SDK["PeekPro musicSdk"]
  SOURCE --> WORKER["LX Worker 沙箱"]
  QUEUE --> ENGINE["DownloadEngine"]
  ENGINE --> AUDIO["音频 / .part 文件"]
  QUEUE --> DB["SQLite"]
  ENGINE --> META["ffmpeg 元数据处理"]
```

## 架构边界

### 主进程

主进程是唯一允许访问本机文件、SQLite、网络和原生模块的层。`AppServices` 组合音乐适配、音源管理和下载队列，并通过经过校验的 IPC 处理器提供能力。

主要入口：

| 模块 | 职责 |
| --- | --- |
| [`src/main/index.ts`](src/main/index.ts) | 应用生命周期、窗口创建、启动失败日志 |
| [`src/main/ipc.ts`](src/main/ipc.ts) | IPC 通道注册与业务调用 |
| [`src/main/ipc-handler.ts`](src/main/ipc-handler.ts) | Zod 输入校验与错误转换 |
| [`src/main/app-services.ts`](src/main/app-services.ts) | 搜索、音源、队列与下载编排 |
| [`src/storage/database.ts`](src/storage/database.ts) | SQLite 表结构、事务和恢复数据 |

### 预加载层

`src/preload/index.ts` 使用 `contextBridge` 暴露冻结后的 `DesktopApi`。通道名称集中在无第三方依赖的 `src/shared/ipc-channels.ts`，确保 `sandbox: true` 时预加载脚本不会间接加载不兼容模块。

新增 IPC 时必须同时更新：

1. `src/shared/ipc-channels.ts` 的通道白名单。
2. `src/shared/contracts.ts` 的运行时数据模型。
3. `src/shared/ipc.ts` 的公开接口类型。
4. `src/main/ipc.ts` 的输入校验与处理器。
5. `src/preload/index.ts` 的最小桥接方法。
6. 对应的 IPC 和渲染层测试。

### 渲染层

`src/renderer/src/App.tsx` 实现搜索、链接导入、队列、历史、音源管理和设置页面。渲染层不得导入 `electron`、`node:*`、数据库或文件系统模块，只能调用 `window.peekProDownloader`。

## musicSdk 适配

`MusicService` 将 PeekPro 各平台 `musicSdk` 的字段统一为共享 `MusicTrack`、`PlaylistSummary` 和 `Playlist` 模型。

运行流程：

1. 从设置读取 `musicSdk` 根目录。
2. 使用 `esbuild` 为目标平台生成独立 ESM 缓存模块。
3. 注入受控的请求、文本处理和歌词解码宿主函数。
4. 动态加载缓存模块并标准化返回数据。
5. 多平台请求通过 `Promise.allSettled` 隔离单个平台故障。

打包后 `esbuild`、`iconv-lite` 和 `safer-buffer` 位于 `app.asar.unpacked`。`bundle-music-sdk.ts` 会把虚拟 `app.asar` 路径映射为真实文件系统路径，并在动态导入前设置 `ESBUILD_BINARY_PATH`。

## LX 音源运行时

自定义音源支持本地 `.js`、在线 URL 和 PeekPro 音源副本。导入流程会检查脚本语法、初始化事件、平台声明和可用音质。

安全限制：

- 音源代码在独立 Worker 中执行。
- 禁止字符串代码生成和宿主构造器逃逸。
- 不向脚本暴露 `process`、`require`、文件系统或系统命令。
- 限制 Worker 内存、单次请求超时、HTTP 并发和响应体大小。
- 在线脚本采用流式大小限制，更新必须显示摘要并由用户确认。
- 运行失败可停用、替换或回退上一版本。

自定义音源只负责把标准歌曲信息解析为下载 URL。它不能扩大用户原本拥有的服务权限，也不能绕过第三方平台的访问控制。

## 下载引擎

`src/downloader/download-engine.ts` 负责文件命名、下载恢复和内容完整性。

```mermaid
stateDiagram-v2
  [*] --> queued
  queued --> resolving
  resolving --> downloading
  downloading --> paused
  paused --> downloading
  downloading --> verifying
  verifying --> completed
  verifying --> skipped
  resolving --> failed
  downloading --> failed
  verifying --> failed
  queued --> cancelled
  failed --> queued: retry
```

关键约束：

- 未完成内容写入 `.part`，校验成功后原子改名。
- 使用 ETag、`If-Range` 和 HTTP Range 继续中断任务。
- 服务器返回 `416` 时清理无效分片并完整重下。
- 拒绝 HTML、空文件、长度异常和无法识别的音频内容。
- 根据真实文件签名确定最终扩展名，不只信任 URL 后缀。
- 同名正式文件存在时标记为 `skipped`，不覆盖音频、LRC 或元数据。
- 网络或内容错误可以切换备用音源；磁盘错误不会误排除音源。
- 批量任务在契约、任务工厂和界面三层固定为仅音频。

## 队列与持久化

`QueueManager` 支持 1 至 6 个并发任务，默认并发数为 3。任务组、进度、错误和历史记录写入 SQLite；异常退出后，处理中任务会恢复为可继续状态，并保留混合批次的完整任务组。

队列变更通过主进程事件发送到渲染层，历史页面同步合并已完成、跳过和取消的任务。所有数据库写入均由存储层集中处理，避免界面直接操作持久化状态。

## 项目结构

```text
src/
  downloader/        下载、断点续传和元数据处理
  main/              Electron 主进程、IPC 与业务编排
  music-sdk/         PeekPro musicSdk 构建和标准化适配
  preload/           沙箱预加载桥接
  queue/             下载任务工厂和队列状态机
  renderer/          React 桌面界面
  shared/            共享契约、错误和 IPC 通道
  source-management/ 音源导入、测试、更新和回退
  source-runtime/    LX Worker 沙箱
  storage/           SQLite 存储
tests/
  e2e/               Electron 真实窗口流程
  integration/       本机 musicSdk 与 LX 联调
  */                 与源码模块对应的单元测试
```

完整需求与实现任务：

- [需求规格](specs/peekpro-music-downloader/requirements.md)
- [技术设计](specs/peekpro-music-downloader/design.md)
- [实施任务](specs/peekpro-music-downloader/tasks.md)

## 开发环境

建议环境：

- Windows x64。
- Node.js 24.x。
- npm 11.x。
- 可读取的 PeekPro `musicSdk` 目录。
- 至少一个经过审阅的 LX 兼容音源，用于真实地址解析测试。

安装依赖：

```powershell
npm install
```

启动开发版：

```powershell
npm run dev
```

代码质量检查：

```powershell
npm test -- --run
npm run typecheck
npm run lint
git diff --check
```

Electron 端到端测试：

```powershell
npm run test:e2e
```

## 本机在线回归

在线回归不会自动执行，需要显式提供本机路径并开启开关：

```powershell
$env:PEEKPRO_MUSIC_SDK_ROOT = 'D:\Program Files\PeekPro\data\musicSdk'
$env:PEEKPRO_LX_SOURCE_PATH = 'D:\path\to\reviewed-lx-source.js'
$env:PEEKPRO_RUN_ONLINE_MUSIC_SDK = '1'
$env:PEEKPRO_RUN_ONLINE_SOURCE = '1'

npm test -- --run `
  tests/music-sdk/local-music-sdk.test.ts `
  tests/integration/local-source-resolution.test.ts
```

请勿把私人音源、Token、Cookie 或账号数据提交到仓库。

## Windows 打包

```powershell
npm run package:win
```

该命令会依次执行：

1. 使用 `electron-rebuild` 把 `better-sqlite3` 重建为 Electron 43.1.1 ABI 148。
2. 执行 TypeScript 检查和生产构建。
3. 使用 electron-builder 生成 Windows x64 NSIS 安装器。

`package.json` 中的 `npmRebuild: false` 用于防止 electron-builder 在打包阶段把已重建的 ABI 148 模块覆盖回系统 Node.js ABI。

打包后验证 Electron 原生模块：

```powershell
npx electron scripts/check-electron-native.cjs
```

需要再次运行 Node.js 单元测试时，先恢复 Node ABI：

```powershell
npm rebuild better-sqlite3
npm test -- --run
```

安装器和解包目录由 `.gitignore` 排除，不直接提交到源码仓库。详细结果见[打包与回归验证](packaging-verification.md)。

## 验证基线

当前 `0.1.0` 验证结果：

| 检查 | 结果 |
| --- | --- |
| Vitest | 23 个文件、90 项通过、5 项按环境跳过 |
| Electron E2E | 1 项真实窗口流程通过 |
| 本机在线回归 | 5 项通过 |
| TypeScript | 通过 |
| ESLint | 通过 |
| Electron SQLite | Electron 43.1.1 / ABI 148 / `SELECT 1` 通过 |
| 安装回归 | 首次安装、覆盖升级、启动、卸载和数据保留通过 |
| 视觉 QA | 960 x 640，100% / 125% / 150% 缩放通过 |

界面和响应式证据位于 `output/design-qa/`，完整说明见[设计 QA](design-qa.md)。

![搜索与歌曲结果](output/design-qa/app-search-results-final.png)

## 开发规范

提交代码时遵守以下边界：

1. 新行为先增加能失败的测试，再写最小实现。
2. 不在渲染层直接使用 Node.js 或 Electron 主进程 API。
3. 所有 IPC 输入必须经过共享 Zod Schema 校验。
4. 不把完整下载 URL、请求头、Cookie、Token 或账号数据写入日志。
5. 不在生产代码中写死开发机绝对路径、私人音源或接口凭据。
6. 不降低批量任务“仅音频”的契约。
7. 不把音源脚本移出 Worker 沙箱，也不扩大其宿主能力。
8. 文件下载必须保持 `.part`、校验和原子改名流程。
9. 原生模块变更后同时验证 Node ABI 和 Electron ABI。
10. 界面改动必须检查最小窗口以及 125%、150% 缩放。

## 安全与合规

- 本项目不修改 PeekPro 主程序或配置数据库。
- 不读取或保存 PeekPro 账号、Cookie、Token 或卡密。
- 不提供 DRM、付费验证、地区限制或权限控制绕过。
- 用户应仅下载自己有权访问和保存的内容，并遵守所在地区法律及第三方服务条款。
- 安装包当前没有商业代码签名，公开分发前应配置 Authenticode 证书。

## 许可证

当前 `package.json` 使用 `UNLICENSED`。在项目所有者明确选择并添加开源许可证前，本仓库公开可读不等同于自动授予复制、修改或再分发许可。
