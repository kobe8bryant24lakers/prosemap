# ProseMap Collaboration Server v0.20.0 preview

This Windows and Linux release includes the browser editor that ships with desktop v0.20.0. The service code and protocol are unchanged from server-v0.19.2; only the bundled browser editor changes. Browser guests get the tidier interface, readable wide Mermaid diagrams, sectioned previews for large documents and wide tables that scroll inside the preview. The session header now wraps its actions to a second row in medium-width windows instead of squeezing the document title.

| Server platform | Archive | Start after configuring |
| --- | --- | --- |
| Windows x64 with NTFS | `ProseMap-Server-Windows-x64-v0.20.0.zip` | `start-server.cmd` |
| Linux x64 with glibc | `ProseMap-Server-Linux-x64-v0.20.0.tar.gz` | `./start-server.sh` |

Verify the archive against `SHA256SUMS-server.txt`. Stop the old service, back up its data directory and extract the update to a separate folder. Reuse the service account, address, configuration and original data directory, then start the new package. Guests reopen their existing invitations to load the updated editor. Existing servers can continue serving desktop v0.20.0 clients. [Server installation](../server/README.md) · [Desktop verification and downloads](v0.20.0.md).

## 中文说明

独立服务包内含 Node 和与桌面 v0.20.0 相同的浏览器编辑器。服务代码和协议与 server-v0.19.2 相同，只更新了浏览器编辑器：界面更整齐，较宽的 Mermaid 图表保持可读字号，大文档分段预览，宽表格在预览内横向滚动。会话顶栏在中等窗口宽度下会把操作换到第二行，不再挤压文档标题。

请先核对 `SHA256SUMS-server.txt`，停服并备份旧数据目录，解压到新文件夹。启动时沿用原账户、地址、配置和原数据目录，来宾重新打开原邀请即可使用新版编辑器。[中文安装与升级指南](../server/README.zh-CN.md)。
