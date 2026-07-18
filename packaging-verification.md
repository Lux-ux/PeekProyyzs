# 打包与回归验证

- 最终安装器：`release/PeekPro 音乐下载助手 Setup 0.1.0.exe`
- Windows 架构：x64
- NSIS 模式：可选择安装目录，当前用户安装，卸载不删除 AppData。
- 安装器 SHA-256：`18E64A31F6140112C7832734C624D755823A11BC12B5BDFD8463F4DC07BE9152`
- 安装器大小：`138254834` 字节。
- Authenticode：`NotSigned`，未配置代码签名证书。

## 自动检查

- Vitest：23 个文件通过，90 个测试通过，5 个环境依赖测试跳过；另有 2 个测试文件按环境条件跳过。
- Electron E2E：1 项真实窗口流程通过，覆盖生产预加载桥接、歌曲搜索、多选、批量仅音频和创建队列。
- 本机在线回归：2 个文件、5 项测试通过，覆盖歌曲搜索、歌词、歌单搜索/详情、多平台聚合和 LX 地址解析。
- 最终安装产物真实搜索：`release/win-unpacked`、首次安装版和覆盖升级版均通过生产预加载桥接搜索“晴天 周杰伦”，并返回歌曲结果。
- TypeScript：通过。
- ESLint：通过。
- Electron 原生探针：Electron `43.1.1`，ABI `148`，SQLite `SELECT 1` 返回 `1`。
- 内置 ffmpeg：存在，`82797568` 字节。
- 内置 better-sqlite3：存在，Electron ABI 加载通过。
- 内置 esbuild：作为生产依赖外部加载，`@esbuild/win32-x64/esbuild.exe`、`iconv-lite` 和 `safer-buffer` 已解包供 musicSdk 运行时使用。

## 安装回归

- 首次安装：返回码 0。
- 覆盖升级：返回码 0。
- 已安装版本首次启动与覆盖升级后启动：均创建或复用 `downloads.sqlite`，没有 `startup-error.log`，生产预加载桥接和窗口截图验证通过。
- 卸载：返回码 0，安装目录移除。
- 用户下载标记：卸载后保留。
- 隔离 AppData 数据库与保留标记：卸载后保留。

## PeekPro 保护核对

- `D:\Program Files\PeekPro\PeekPro.exe`
  - 前后 SHA-256：`3E75DB52B8367B77DE97D606B1C6E21CFE67A60A5457F3F68F6C9C58176CE451`
- `C:\Users\Wlos\AppData\Roaming\com.example\PeekPro\hive\setting.hive`
  - 前后 SHA-256：`B427F40BBF0F3E037D8E2FC9A11744387FC8B769F801BBF6F4C7BE450EB12F38`

结论：本次安装、升级和卸载没有修改 PeekPro 主程序或设置文件。
