# ProseMap Collaboration Server v0.19.1 preview

The browser editor now offers **Export ZIP** to owners, editors and viewers. The archive contains the Markdown and every shared attachment, including pasted images and uploaded PDFs, at their original relative paths. Guests can still use **Export .md** to save only the text.

| Server | Download | Start |
| --- | --- | --- |
| Windows x64, NTFS | `ProseMap-Server-Windows-x64-v0.19.1.zip` | `start-server.cmd` |
| Linux x64, glibc | `ProseMap-Server-Linux-x64-v0.19.1.tar.gz` | `./start-server.sh` |

On Windows, the server verifies the private data directory directly with the system ACL APIs. The service account, SYSTEM and Administrators retain access.

Verify the archive against `SHA256SUMS-server.txt`. Stop the old service, back up the entire data directory, and extract the new package to a separate folder. Keep the same service account, configuration, address and data directory. The archive includes Node and the browser editor. Guests reopen the original invitation after the service restarts. The desktop's **Host on this device (LAN)** option is available in the desktop installer. [Windows and Linux setup](../server/README.md) · [Desktop release notes and offline ZIP verification](v0.19.1.md).

## 中文说明

升级独立服务后，来宾重新打开原邀请，点 **导出 ZIP**，即可将正文和共享附件一起带走。原有 **导出 .md** 入口保留。升级时先停服并备份整个数据目录，核对下载包的 SHA-256，再解压至新目录，沿用原账户、地址、配置和数据目录。只想在可信局域网临时开房的用户可以直接安装桌面 v0.19.1。[中文服务端指南](../server/README.zh-CN.md)。
