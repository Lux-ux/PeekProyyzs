# PeekPro 新手一键配置图文教程

> 适用对象：第一次使用 PeekPro，希望一次完成影视接口、TMDB 推荐页、Forward、弹幕、音乐、主题和 Windows 音乐下载配置的用户。

> 核对基线：PeekPro Windows `1.3.6+1`，参考文档覆盖 `1.3.3` 之后的功能。不同版本的菜单文字可能略有变化，但配置顺序相同。

## 先说清楚“一键配置”

本教程把原来分散在七份文档中的入口、按钮、路径和检查方法合并到一处。照着对应平台从上往下完成即可，不需要来回寻找资料。

系统权限和私密信息不能由教程替你确认：

- Windows 可以自动化最多，但管理员权限、TMDB 令牌和第三方接口仍需本人确认。
- Android 必须手动授予“所有文件访问权限”。
- iOS 必须由用户本人完成签名、文件访问授权和文件导入。
- 本教程不会修改 PeekPro 的 Hive，不会读取账号、Cookie 或 Token，也不会绕过付费验证和系统安全。

![Windows、Android、iOS 配置能力总览](assets/peekpro-setup/01-platform-overview.png)

## 一键下载入口

| 内容 | 下载或查看 |
| --- | --- |
| PeekPro 官方版本 | [GitHub Releases](https://github.com/ingriddaleusag-dotcom/PickTV/releases) |
| Windows 音乐下载助手 | [直接下载 v0.1.0](https://github.com/Lux-ux/PeekProyyzs/releases/download/v0.1.0/PeekPro-Music-Downloader-Setup-0.1.0.exe) |
| 音乐下载助手全部版本 | [Lux-ux/PeekProyyzs Releases](https://github.com/Lux-ux/PeekProyyzs/releases) |
| PeekPro 主题开发包 | [V1.3.3 官方发布页](https://github.com/ingriddaleusag-dotcom/PickTV/releases/tag/V1.3.3) |

Windows 音乐下载助手安装包信息：

```text
文件名：PeekPro-Music-Downloader-Setup-0.1.0.exe
大小：138,254,834 字节
SHA-256：18E64A31F6140112C7832734C624D755823A11BC12B5BDFD8463F4DC07BE9152
```

安装包尚未配置商业代码签名，Windows 可能显示“未知发布者”。只从上面的 GitHub Release 下载，并核对 SHA-256。

## 开始前的四条规则

1. 先备份现有配置，再导入新接口或脚本。
2. 一次只改一个模块，改完立即测试；不要同时导入多套接口。
3. 第三方接口和脚本可能失效，只使用自己有权访问的合法数据源。
4. 不把 TMDB Access Token、Cookie、账号密码、卡密或带签名参数的链接发到群聊和公开仓库。

## 名词解释

| 名称 | 大白话解释 |
| --- | --- |
| 接口 | 告诉 PeekPro 去哪里读取分类、影片和播放信息的配置。 |
| T4 | 一类由服务程序提供的接口，通常比 Windows JAR 源兼容。 |
| TMDB | 推荐页海报、详情、演员等元数据服务。 |
| Forward | 修改推荐页展示内容的第三方 JavaScript 插件。 |
| musicSdk | PeekPro 音乐搜索、歌词和平台数据所需的运行环境。 |
| LX 音源 | 遵循 LX Music 契约、用于解析歌曲地址的 JavaScript 脚本。 |
| `.rfwtxt` | PeekPro 自定义首页主题文件。iOS 导入时按原教程改为 `.txt`。 |

---

# 第一部分：Windows 一键配置

## Windows 最快路径

- [ ] 安装 PeekPro，确认安装路径不含中文。
- [ ] 右键 PeekPro，以管理员身份运行。
- [ ] 先添加一个可读的 HTTPS、T4、Python 或 JavaScript 接口。
- [ ] 完成首页、搜索、详情和播放测试。
- [ ] 配置 TMDB Access Token 和推荐页。
- [ ] 安装或确认 `musicSdk`，导入一个 LX 音源后重启 PeekPro。
- [ ] 安装 Windows 音乐下载助手。
- [ ] 按需添加 Forward 和自定义主题。
- [ ] 最后统一做完成检查。

## 1. 安装路径和管理员权限

![Windows 开始前检查](assets/peekpro-setup/02-windows-prerequisites.png)

推荐安装路径：

```text
C:\Program Files\PeekPro
```

本教程实际验证电脑使用的是：

```text
D:\Program Files\PeekPro
```

无论使用哪个盘，都要满足：

1. 路径和文件夹名称不要包含中文。
2. 第一次启动使用“右键 → 以管理员身份运行”。
3. 想长期默认管理员运行：右键桌面快捷方式 → 属性 → 快捷方式 → 高级 → 勾选“用管理员身份运行”。

如果是精简版 Windows，PeekPro 或本地服务可能缺少系统组件。先在正常 Windows 环境验证，不要直接判断接口失效。

## 2. 选择接口方案

### 方案 A：在线接口，适合第一次使用

1. 打开 PeekPro 设置。
2. 进入“接口配置”或“数据源”。
3. 添加自己有权使用的 HTTPS、T4、Python 或 JavaScript 接口。
4. 保存后返回首页。
5. 依次测试分类、搜索、详情和播放。

Windows 端不建议优先使用依赖 JAR 的整包接口。本机曾出现接口本身能下载，但 86 个 JAR 站点全部返回 `请求失败: -1`；换为可读直连接口后首页恢复。

### 方案 B：Windows 本地服务，适合长期使用

![Windows 本地接口流程](assets/peekpro-setup/03-windows-local-service.png)

1. 把本地服务包解压到固定、无中文、不会移动的目录。
2. 双击 `start_server.bat` 启动服务。
3. 终端出现“服务器已启动”以及本机地址、端口后，不要关闭窗口。
4. 把服务显示的接口地址复制到 PeekPro 的接口配置中。
5. 返回首页，下滑找到“配置”。
6. 出现两个配置入口时，使用第一个“扫码配置”进入后台。
7. 后台通常包含网盘、站源、弹幕和 T4/CMS；先点右上角“导出”备份，再调整启用状态和排序。

本地服务只能被本机或局域网访问。不要把 `127.0.0.1`、`localhost` 或局域网地址当成公网接口分享。

### 这台已配置电脑的本机服务

这部分只适用于已经存在以下目录和计划任务的电脑，其他用户不要直接照抄路径：

```text
服务目录：F:\Codex\PeekPro-DOW同步检查\drpy-node
启动脚本：F:\Codex\PeekPro-DOW同步检查\启动-PeekPro本地接口.ps1
计划任务：PeekProLocalDS
HTTP：127.0.0.1:5757
WebSocket：127.0.0.1:57575
```

只读检查命令：

```powershell
Get-ScheduledTask -TaskName PeekProLocalDS -ErrorAction SilentlyContinue
Test-NetConnection 127.0.0.1 -Port 5757
Test-NetConnection 127.0.0.1 -Port 57575
```

只有看到 `TcpTestSucceeded : True` 才说明对应端口正在监听。

### 旧版 Windows PHP 本地包

旧指南的流程是把本地包内容放入：

```text
C:\Program Files\peekpro\data\php
```

然后进入“实验室 → PHP 运行环境 → 启动服务”，返回首页长按刷新并测试搜索。

这不是当前推荐方案：本机没有 Windows PHP，相关 PHP 源会被禁用；JavaScript、Python、CatVod 和 T4 不受影响。新手优先使用上面的在线接口或 Node.js 本地服务。

## 3. 配置 TMDB 推荐页

![TMDB 推荐页配置](assets/peekpro-setup/04-tmdb-setup.png)

1. 打开“设置 → TMDB 配置”。
2. 开启 TMDB 集成。
3. 在 Access Token（访问令牌）旁点击“获取”。
4. 注册并登录 TMDB，按页面要求创建 API 访问令牌。
5. 复制 **API Read Access Token**，不要复制到群聊或截图中。
6. 回到 PeekPro，把令牌粘贴到 Access Token 输入框。
7. 在代理设置中选择可用的 Proxy 1 或 Proxy 2。
8. 点击“保存设置”。
9. 返回设置，进入“追剧推荐设置”，开启电影推荐或推荐页开关。
10. 返回推荐页，确认海报、详情和演员信息正常。

推荐页空白时按下面顺序排查：

1. 确认令牌完整，没有多余空格。
2. 切换 Proxy 1/Proxy 2。
3. 重新保存后退出并打开推荐页。
4. 检查网络是否能访问 TMDB。

## 4. 添加 Forward 推荐页插件

![Forward 推荐页插件](assets/peekpro-setup/05-forward-widget.png)

前提：TMDB 推荐页已经正常显示。

1. 打开“设置 → 追剧推荐设置”。
2. 滑到页面底部，进入“管理 Forward Widgets”。
3. 从来源明确的插件站复制一个以 `.js` 结尾的插件链接。
4. 粘贴链接，点击“添加”。
5. 回到推荐页顶部，在插件选择区域选中刚添加的插件。
6. 无内容或报错时停用该插件并更换，不要连续重复添加。

原指南提供的插件信息页：

- [Forward 插件站](https://fwdhub.pages.dev/)

Forward 是第三方脚本，链接和功能可能随时变化。iOS 不作为推荐使用方案。

## 5. 配置弹幕和音乐环境

### 音乐运行环境

Windows 默认目录通常是：

```text
C:\Program Files\PeekPro\data\musicSdk
```

这台已配置电脑实际目录是：

```text
D:\Program Files\PeekPro\data\musicSdk
```

确认目录中存在 `wy`、`tx`、`kg`、`kw`、`mg` 等平台文件夹。不要把 MusicFree 的单个插件误当成 `musicSdk` 环境。

### LX 音源

1. 打开 PeekPro 音乐菜单。
2. 进入“设置 → 数据源模式”，选择“脚本”。
3. 进入“脚本管理”。
4. 选择“本地文件”导入 `.js`，或者粘贴在线脚本链接。
5. 导入后彻底退出 PeekPro，再重新启动。
6. 测试热搜、搜索、播放、封面和歌词。

PeekPro 需要 LX Music 格式脚本，初始化时必须调用：

```javascript
lx.send("inited", { sources })
```

如果提示“脚本未正确调用 `lx.send`”，通常导入的是 MusicFree `module.exports` 插件，不能直接使用。

混淆音源只能做语法和明显危险调用检查，无法完整审阅内部网络行为。只在理解风险后使用，并保留可替换音源。

## 6. 安装音乐下载助手

![PeekPro 音乐下载助手](assets/peekpro-setup/10-music-downloader.png)

1. [下载 Windows x64 安装包](https://github.com/Lux-ux/PeekProyyzs/releases/download/v0.1.0/PeekPro-Music-Downloader-Setup-0.1.0.exe)。
2. 安装并启动“PeekPro 音乐下载助手”。
3. 进入“音源管理”。
4. 导入本地 LX 脚本、在线脚本链接，或导入 PeekPro 当前音源副本。
5. 搜索歌曲或导入链接。
6. 单曲任务可选择音频、歌词、封面；批量任务默认只下载音频。
7. 选择音质并加入队列。
8. 下载失败时查看原因，必要时更换音源后重试。

下载助手不修改 PeekPro EXE、Hive、账号、Cookie 或 Token。只下载自己有权保存的内容。

## 7. 选择或导入首页主题

![首页主题选择与导入](assets/peekpro-setup/09-theme-import.png)

1. 打开“实验室 → 首页主题”。
2. 先预览并选择内置的 12 套主题。
3. 需要自定义时，点击右上角导入图标。
4. 选择 `.rfwtxt` 主题文件。
5. 先运行语法检查，再预览分类、筛选、轮播和卡片。
6. 为主题命名并保存。
7. 保留原始主题文件，修改失败时可以恢复。

主题只改变首页的呈现方式，不会自动增加数据源、播放能力或接口权限。

## Windows 完成检查

- [ ] PeekPro 能正常启动，没有权限错误。
- [ ] 首页能加载分类和海报。
- [ ] 搜索、详情和至少一条合法测试内容可正常打开。
- [ ] TMDB 推荐页能显示海报和详情。
- [ ] 音乐热搜、搜索、播放、封面和歌词正常。
- [ ] 下载助手能读取音源并创建下载队列。
- [ ] 主题预览没有语法错误。
- [ ] 本地服务用户确认端口正在监听。

---

# 第二部分：Android 一键配置

## Android 最快路径

- [ ] 安装 PeekPro。
- [ ] 授予“所有文件访问权限”。
- [ ] 第一次使用优先配置在线接口并完成播放测试。
- [ ] 需要本地包时，解压到 `/storage/emulated/0/peekpro/`。
- [ ] 配置 TMDB。
- [ ] 把音乐数据源模式设为“脚本”，导入 LX 音源。
- [ ] 重启 PeekPro，测试音乐。
- [ ] 按需添加 Forward 和主题。

## 1. 授予文件权限并放置本地包

![Android 本地包与文件权限](assets/peekpro-setup/06-android-files.png)

1. 打开手机系统设置。
2. 搜索“所有文件访问权限”。
3. 找到 PeekPro，打开“授予管理所有文件的权限”。
4. 下载并解压与当前版本匹配的本地包。
5. 把内容放到：

```text
/storage/emulated/0/peekpro/
```

6. 需要更新时覆盖同名文件，不要在目录里重复套多层 `peekpro` 文件夹。
7. 彻底退出 PeekPro，再重新打开。

原指南提示：鸿蒙 4.2 以下系统无法使用对应旧本地包。旧手机本地包已经停止维护，新手优先使用在线接口；本地包只作为兼容性方案。

## 2. 配置接口和 TMDB

Android 可以使用在线接口，也可以使用手机本地包提供的接口。

推荐顺序：

1. 先添加一个在线接口。
2. 测试首页、搜索、详情和播放。
3. 再决定是否启用本地包。
4. TMDB 的申请、粘贴、代理选择和推荐页开关与 Windows 相同。

不要把 Windows 的局域网地址直接填到手机：手机和电脑必须在同一局域网，并使用电脑实际的 `192.168.x.x` 地址，不能使用电脑上的 `127.0.0.1`。

## 3. 配置 Android 音乐环境

![Android 音乐环境与音源](assets/peekpro-setup/07-android-music.png)

1. 把音乐运行环境解压到 `/storage/emulated/0/peekpro/`。
2. 打开 PeekPro 的音乐菜单。
3. 进入“设置 → 数据源模式”，选择“脚本”。
4. 进入“脚本管理”。
5. 在底部选择“本地文件”，导入 LX 音源脚本；也可以添加在线脚本链接。
6. 彻底退出并重新打开 PeekPro。
7. 测试热搜、歌曲搜索、播放、封面和歌词。

如果搜索为空但脚本已导入，先确认运行环境目录，再重启 PeekPro。不要反复导入同一脚本。

## 4. Android Forward

1. 先完成 TMDB 配置。
2. 打开“设置 → 追剧推荐设置 → 管理 Forward Widgets”。
3. 粘贴以 `.js` 结尾的插件链接并添加。
4. 回到推荐页顶部选择插件。
5. 插件无内容时停用并更换。

## 5. Android 主题

1. 打开“实验室 → 首页主题”。
2. 先选择内置主题。
3. 点击右上角导入图标。
4. 从文件管理器选择 `.rfwtxt`。
5. 检查、预览、命名并保存。

使用 AI 生成主题时，文件下载目录可能类似：

```text
/storage/emulated/0/Download/Android/trae/
```

具体目录由所用浏览器和 AI 工具决定，不要只在一个固定目录里寻找。

## Android 完成检查

- [ ] PeekPro 拥有所有文件访问权限。
- [ ] `/storage/emulated/0/peekpro/` 目录层级正确。
- [ ] 首页、搜索、详情和播放正常。
- [ ] TMDB 推荐页正常。
- [ ] 音乐热搜、搜索、播放、封面和歌词正常。
- [ ] Forward 只保留实际可用的插件。
- [ ] 主题检查和预览无报错。

---

# 第三部分：iOS 一键配置

## iOS 最快路径

- [ ] 使用自己信任的签名方式安装 PeekPro。
- [ ] 签名时开启文件访问能力。
- [ ] 第一次使用优先配置在线接口。
- [ ] 配置 TMDB 和推荐页。
- [ ] 需要音乐或弹幕时手动导入对应环境和脚本。
- [ ] 主题文件改为 `.txt` 后导入。
- [ ] 不使用 Android/Windows 的 PHP、Python 本地包。

## 1. 先判断功能边界

![iOS 配置边界](assets/peekpro-setup/08-ios-boundaries.png)

可以直接配置：

- TMDB Access Token。
- 在线接口。
- 内置首页主题。
- 改为 `.txt` 后的自定义主题文件。

满足签名包具有文件访问能力后，可以尝试手动导入：

- 弹幕环境。
- 音乐运行环境。
- LX 音源。
- 其他本地脚本文件。

不作为可用方案：

- PHP/Python 本地包。
- Android 本地包。
- Forward 插件。
- 无人值守的一键配置。

## 2. 签名和文件访问

1. 使用自己的签名证书和可信签名工具。
2. 签名时开启文件访问能力。
3. 安装后在 iOS“文件”应用中确认 PeekPro 可以访问导入文件。
4. 不要把签名证书、Apple ID、密码或验证码交给第三方。

原指南提到 TrollStore 用户不要直接安装需要文件访问的环境，而应先通过支持文件访问的签名方式处理安装包。不同 iOS 版本和签名工具差异很大，本教程不提供绕过系统安全的操作。

## 3. iOS 接口和 TMDB

1. 打开 PeekPro 设置。
2. 添加自己有权使用的在线接口。
3. 测试首页、搜索、详情和播放。
4. 按 Windows 的 TMDB 步骤申请并粘贴 Access Token。
5. 选择可用代理并保存。
6. 打开追剧推荐开关。

iOS 不能使用电脑 `127.0.0.1` 地址。使用电脑局域网服务时，两台设备必须在同一网络，并填写电脑实际的局域网地址。

## 4. iOS 音乐和弹幕

只有签名包已开启文件访问时再进行：

1. 把音乐或弹幕环境保存到 iOS“文件”应用可访问的位置。
2. 在 PeekPro 对应的脚本管理或文件导入入口选择文件。
3. 音乐数据源模式设为“脚本”。
4. 导入 LX 音源后退出并重新打开 PeekPro。
5. 测试音乐搜索、播放、封面和歌词。

如果文件选择器看不到文件，先检查签名时是否开启文件访问，不要反复改后缀或重复安装。

## 5. iOS 主题导入

1. 把 `.rfwtxt` 主题文件复制一份作为备份。
2. 将导入副本后缀改为 `.txt`。
3. 打开“实验室 → 首页主题”。
4. 点击右上角导入图标。
5. 选择 `.txt` 文件。
6. 语法检查、预览、命名并保存。

## iOS 完成检查

- [ ] 签名包已开启文件访问。
- [ ] 在线接口首页、搜索、详情和播放正常。
- [ ] TMDB 推荐页正常。
- [ ] 手动导入的音乐或弹幕文件能被文件选择器看到。
- [ ] 音乐搜索、播放和歌词正常，或已明确该签名包不支持。
- [ ] `.txt` 主题能检查、预览和保存。
- [ ] 没有安装 Android/Windows 本地包。

---

# 常见问题快速处理

| 现象 | 常见原因 | 处理方法 |
| --- | --- | --- |
| 首页显示 `请求失败: -1` | Windows 不能加载当前 JAR 站点 | 换成可读直连接口、T4、Python 或 JavaScript 源。 |
| 接口能打开但所有站点为空 | 整包类型不兼容或上游失效 | 一次只启用一个站点，分别测试首页、搜索和详情。 |
| 本地服务打不开 | 服务未启动、端口被占用或环境缺失 | 重新运行启动脚本，检查终端错误和监听端口。 |
| 手机无法访问电脑本地服务 | 使用了 `127.0.0.1` 或不在同一局域网 | 改用电脑实际的 `192.168.x.x` 地址。 |
| Android 看不到本地包 | 未授予所有文件权限或目录套多层 | 重新授权，确认最终目录是 `/storage/emulated/0/peekpro/`。 |
| 音乐脚本导入后搜索为空 | 缺少 `musicSdk` 或没有重启 | 检查运行环境目录，彻底退出 PeekPro 后重启。 |
| 提示未调用 `lx.send` | 导入了 MusicFree 插件 | 换成 LX Music 契约的音源脚本。 |
| 混淆音源可用但无法审计 | 代码经过压缩或混淆 | 只在理解风险后使用，并准备可替换音源。 |
| TMDB 推荐页空白 | Token 不完整或代理不可用 | 重新复制 Token，切换 Proxy 1/2，再保存。 |
| Forward 没内容 | 插件失效或 TMDB 未配置 | 先修复 TMDB，再停用或更换插件。 |
| iOS 看不到导入文件 | 签名包未开启文件访问 | 重新签名并开启文件访问，再导入。 |
| 主题导入失败 | 后缀或语法错误 | Windows/Android 用 `.rfwtxt`；iOS 按原指南改 `.txt`，先做语法检查。 |
| Windows 安装包显示未知发布者 | 没有商业代码签名 | 只从 GitHub Release 下载并核对 SHA-256。 |

# 最终验收顺序

不要只看“导入成功”提示，按下面顺序实测：

1. 首页分类和海报。
2. 搜索结果。
3. 详情信息。
4. 合法测试内容的播放地址。
5. TMDB 推荐页。
6. 音乐热搜、搜索、播放、封面和歌词。
7. 直播配置只测试自己有权访问的频道。
8. 主题分类、筛选、轮播和卡片。
9. Windows 下载助手搜索、音源管理和队列。

只有以上检查都通过，才算配置完成。

# 原始图文资料

本教程根据以下原始资料和本机实际验证结果重新整理。原文包含更多截图，遇到菜单文字差异时可以对照查看。

1. [基本使用及道长和 TMDB 配置指南](https://docs.qq.com/doc/DR2FFV2N0UXNadUZz)
2. [Peek 推荐页 Forward 插件使用指南](https://docs.qq.com/doc/DR1Z4bkN2WG9UUVNh)
3. [Peek 手机本地包使用指南](https://docs.qq.com/doc/DR0NHQ1JkVnZERk5k)
4. [Peek 电脑本地包使用指南](https://docs.qq.com/doc/DR0pqRkNVY3NpSUth)
5. [本地弹幕和音乐环境配置指南](https://docs.qq.com/doc/DR0V0cVpVRkNXcEhq)
6. [Peek 自定义主题使用和制作指南](https://docs.qq.com/doc/DR01FUEhEcXF4cWxM)
7. [在线接口部署和电脑本地使用指南](https://docs.qq.com/doc/DR09xaFZTV3JzYk5H)

# 安全说明

- 本教程不附带成人源、共享凭据、Cookie、Token、卡密或付费接口。
- 第三方接口、Forward 插件和音源可能随时失效或改变行为。
- 导入脚本前应检查来源、更新地址和权限；混淆脚本无法完整审计。
- 只访问和下载自己有权使用的内容，并遵守所在地法律和平台规则。
