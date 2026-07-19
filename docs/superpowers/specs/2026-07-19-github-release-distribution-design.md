# PeekPro 音乐下载助手 GitHub Release 发布设计

## 目标

把已经完成安装回归验证的 Windows x64 安装包发布到 `Lux-ux/PeekProyyzs` 的 GitHub Releases，并在 README 中提供用户可以直接使用的下载渠道。

## 发布内容

- 版本标签：`v0.1.0`
- 发布标题：`PeekPro 音乐下载助手 v0.1.0`
- 标签目标：包含 README 下载入口和“养老”改“羊老”修正的最终 `main` 提交
- 本地安装包：`release/PeekPro 音乐下载助手 Setup 0.1.0.exe`
- Release 附件名：`PeekPro-Music-Downloader-Setup-0.1.0.exe`
- 安装包 SHA-256：`18E64A31F6140112C7832734C624D755823A11BC12B5BDFD8463F4DC07BE9152`

不把 EXE 提交到 Git 历史，不上传调试配置、`.blockmap`、缓存、数据库或测试目录。

## README 调整

README 顶部完成两项修改：

1. 把“基于养老的 PeekPro 壳子”更正为“基于羊老的 PeekPro 壳子”。
2. 增加下载区，提供固定版本安装包直链和全部 Releases 页面，并列出平台、版本、文件大小、SHA-256 与未配置商业代码签名的提示。

固定版本直链使用以下地址：

`https://github.com/Lux-ux/PeekProyyzs/releases/download/v0.1.0/PeekPro-Music-Downloader-Setup-0.1.0.exe`

全部版本入口使用：

`https://github.com/Lux-ux/PeekProyyzs/releases`

## 执行顺序

1. 修改 README 并进行链接、Markdown 和差异检查。
2. 提交并非强制同步最终 `main`，更新前核对远程分支没有被其他提交推进。
3. 在最终 `main` 上创建 `v0.1.0` 正式 Release。
4. 以流式上传方式附加安装包，避免把凭据写入文件或命令行。
5. 通过 GitHub API 和公开下载请求验证标签、Release、附件名称、大小与下载可用性。
6. 下载远程附件的响应数据并计算 SHA-256，确认与本地成品一致。

## 失败处理与安全边界

- 如果远程 `main`、同名标签或 Release 在执行期间发生变化，停止发布，不覆盖已有内容。
- GitHub 写入全部使用现有 Git Credential Manager 凭据，仅在内存中读取，不输出、不写盘。
- 不关闭 TLS 校验，不修改系统代理、hosts 或安全设置，不强制覆盖远程历史。
- 上传失败时保留本地安装包；如果产生没有附件的草稿 Release，只清理本轮明确创建的草稿，不影响既有发布。
- 当前安装包没有商业代码签名，README 和 Release Notes 必须明确提示 Windows 可能显示“未知发布者”。

## 验收标准

- GitHub `main` 与本地 `main` 指向一致。
- README 中“羊老”文案正确，下载区可见且链接准确。
- `v0.1.0` Release 为公开正式版，附件大小为 `138254834` 字节。
- 公开下载内容的 SHA-256 为 `18E64A31F6140112C7832734C624D755823A11BC12B5BDFD8463F4DC07BE9152`。
- Git 工作树干净，未跟踪安装包及其他构建产物。
