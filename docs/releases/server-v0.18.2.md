# ProseMap Collaboration Server v0.18.2 preview

The standalone archives include the faster shared Markdown editor for browser participants. In a test with 20 Chromium sessions on one M4 Mac editing a synthetic 2 MiB document, the P95 from input to another participant’s preview fell from 47.85 s on v0.18.1 to 1.35 s in the isolated optimization run. Repeating the same 380 observations on the release candidate gave 1.59 s for editor text and 1.64 s for the preview. All 20 full texts and the 2 MiB export matched the expected hash. A second document containing lists, quotations and tables reached 2.01 s over three rounds. All participants converged on the expected text. The desktop notes include the comparison, a 30-second mixed workload and the long-tail results. [Performance measurements](v0.18.2.md#twenty-writers-editing-2-mib).

| Server platform | Archive | Launcher |
| --- | --- | --- |
| Windows x64 (NTFS) | `ProseMap-Server-Windows-x64-v0.18.2.zip` | `start-server.cmd` |
| Linux x64 (glibc) | `ProseMap-Server-Linux-x64-v0.18.2.tar.gz` | `./start-server.sh` |

Both archives include the Node runtime, production dependencies and the prebuilt browser editor. Verify the download against `SHA256SUMS-server.txt`. A new installation listens on `127.0.0.1:8787` by default. Set the client-facing address in `server.json`. Prefer HTTPS/WSS. Trusted HTTP carries room content and credentials in plaintext. [Setup guide](../server/README.md).

## Upgrade an existing service

1. Stop the service. Back up the entire private data directory, including any SQLite WAL files. Keep the existing configuration and TLS files.
2. Extract the new archive to a fresh directory. Start the launcher with the previous account, configuration, public URL and data directory. The package uses the existing room and attachment format.
3. Have browser participants reload or reopen their invitation. Desktop participants get the rendering improvement by installing the v0.18.2 desktop app. [Desktop downloads and upgrade](v0.18.2.md#download-and-upgrade).

## 中文说明

Windows x64 和 Linux x64 独立包都内置浏览器前端、Node 和运行依赖。核对下载文件与 `SHA256SUMS-server.txt` 后再解压。升级时先停服并备份完整数据目录，将新包解压到新目录，使用原账户、配置、地址和数据目录启动。浏览器来宾刷新页面或重新打开邀请即可使用大文档预览优化。桌面用户升级应用到 v0.18.2。服务继续使用原协作协议与 SQLite 格式。单独对照中，20 个 Chromium 会话的对端正文和预览 P95 分别降到 1.31 秒和 1.35 秒。发行候选包同轮复测为 1.59 秒和 1.64 秒，20 份正文和导出文件均通过哈希校验。性能数据来自同机合成文档，真实公网、VPN 和 20 台独立设备的延迟仍待验证。[服务器部署指南](../server/README.zh-CN.md)。
