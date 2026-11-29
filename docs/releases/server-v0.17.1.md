# ProseMap Collaboration Server v0.17.1 preview

A standalone server can now advertise an HTTP invitation URL with an external numeric IP while listening only on a specified private IP. The sharer and each guest must confirm plaintext HTTP. Prefer HTTPS/WSS for a public address. Anyone who can observe an HTTP connection can read the document, creation key and invitation credentials.

| Standalone server | Archive | Start after extraction |
| --- | --- | --- |
| Windows x64 (NTFS) | `ProseMap-Server-Windows-x64-v0.17.1.zip` | `start-server.cmd` |
| Linux x64 (glibc) | `ProseMap-Server-Linux-x64-v0.17.1.tar.gz` | `./start-server.sh` |

Verify your archive against `SHA256SUMS-server.txt`. Both include the browser editor and Node.js 22.23.5. The shipped configuration listens on `127.0.0.1:8787`. To opt in to an external HTTP address, supply the client-facing `publicUrl`, an explicit private or loopback `listenHost` and the boolean `"trustedHttp": true`. Any existing forwarder must preserve the advertised Host and port and pass WebSocket upgrades on `/sync`. [English setup](../server/README.md) · [中文配置和下载说明](../server/README.zh-CN.md).

To upgrade from server v0.17.0, stop the old process, back up its entire private data directory and config, and extract the new archive into a fresh directory. Reuse the existing account, data directory and config, then start the new launcher. Keeping the original public URL preserves unexpired invitations. ProseMap v0.17.0 desktop clients already support these URLs.

## Verification scope

The archive checks use synthetic Markdown, two independent Chromium sessions and the platform launcher on Windows Server 2022 x64 and Ubuntu 22.04 x64. A temporary test interface supplies `192.168.1.100`. The browser routes `http://203.0.113.10:8787` to it inside the test. The checks inspect the OS listening socket, create and open invitations, compare concurrent edits after restart, and reuse a SQLite database, creation key and edit/read invitations created by the previous public archive. They also exercise the shipped loopback default, direct HTTPS/WSS and the loopback upstream for a TLS proxy.

Real public routing, company VPNs, production TLS termination, physical desktop applications and load testing are outside this release's verification scope.
