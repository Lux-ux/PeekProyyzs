# 音乐运行时兼容性验证

验证日期：2026-07-19

## 已验证能力

- LX 脚本必须调用 `inited`，并提供合法的 `sources`、`actions` 和 `qualitys`。
- `musicUrl` 处理器可以返回 HTTP 或 HTTPS 地址。
- LX 回调式 `request` 支持 HTTP(S)、超时、取消、请求头和表单请求。
- 音源脚本运行在独立 Worker 的 `vm` 上下文中，不暴露 `process`、`require`、文件系统或系统命令。
- 宿主桥只在启动阶段注入，随后从全局删除；沙箱禁用字符串代码生成，并通过测试阻止 `函数.constructor` 逃逸。
- 非法语法、初始化超时、请求超时和非法地址均返回结构化错误码。
- esbuild 可以处理本机 musicSdk 的无扩展名 ESM 导入，并注入 PeekPro 宿主工具与请求模块。

## 本机真实验证

- `D:\Program Files\PeekPro\data\musicSdk`：网易平台构建成功。
- 公开歌曲搜索与歌词读取成功。
- `F:\Codex\PeekPro-DOW同步检查\音乐\聚合音源 特供版.js`：初始化、音质声明和歌曲地址解析成功。
- `D:\DOW\peekpro\peekpro\musicfree\长青SVIP音源v1.1.1.js`：混淆脚本初始化和歌曲地址解析成功。

## 边界

- 当前长青 1.2.0 主要存于 PeekPro Hive，没有独立脚本文件，本项目未读取或修改 Hive。
- 混淆脚本只能验证契约、隔离边界和实际行为，不能声称完成源代码级审计。
- 验证只处理公开搜索、歌词和地址解析，不绕过 DRM、付费权限或访问控制。
