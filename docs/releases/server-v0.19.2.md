# ProseMap Collaboration Server v0.19.2 preview

This Windows and Linux release includes the browser editor that ships with desktop v0.19.2. The browser sharing form uses its current service or a configured remote address. A service-mode mismatch now points the user to the server address or the complete invitation. The browser also accepts existing LAN invitations and retains the synthetic-content confirmation on a legacy LAN test server's own page.

| Server platform | Archive | Start after configuring |
| --- | --- | --- |
| Windows x64 with NTFS | `ProseMap-Server-Windows-x64-v0.19.2.zip` | `start-server.cmd` |
| Linux x64 with glibc | `ProseMap-Server-Linux-x64-v0.19.2.tar.gz` | `./start-server.sh` |

Verify the archive against `SHA256SUMS-server.txt`. Stop the old service, back up its data directory and extract the update to a separate folder. Reuse the service account, address, configuration and original data directory, then start the new package. Guests reopen their existing invitations. The desktop sharing tabs and local room recovery ship with the desktop installer. Existing servers can continue serving updated desktop clients. [Server installation](../server/README.md) · [Desktop verification and downloads](v0.19.2.md).

## 中文说明

独立服务包内含 Node 和新版浏览器编辑器。浏览器可以通过原邀请加入。浏览器共享时如果服务模式不匹配，页面会提示核对地址或使用完整邀请。桌面的双页签和本机房间占用提示随桌面安装包更新，单独升级桌面即可使用。

请先核对 `SHA256SUMS-server.txt`，停服并备份旧数据目录，解压到新文件夹。启动时沿用原账户、地址、配置和原数据目录，来宾重新打开原邀请即可。 [中文安装与升级指南](../server/README.zh-CN.md)。
