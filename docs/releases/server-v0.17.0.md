# ProseMap Collaboration Server v0.17.0

Host shared Markdown writing for ProseMap v0.17.0 desktop clients and web browsers. The server runs independently of the writer's computer. Each archive includes Node.js 22.23.5, the production server dependencies, the browser editor, launchers and licenses. Setup works offline after download.

| Server | Download | Start in the extracted directory |
| --- | --- | --- |
| Windows x64 (NTFS) | `ProseMap-Server-Windows-x64-v0.17.0.zip` | Double-click `start-server.cmd` |
| Linux x64 (glibc) | `ProseMap-Server-Linux-x64-v0.17.0.tar.gz` | Run `./start-server.sh` |

Verify the archive against `SHA256SUMS-server.txt`. Edit `server.json` to set the address clients will use. The default listens on this machine only. A private IP supports HTTP/WS on a trusted intranet or VPN. Public endpoints use HTTPS/WSS with a reverse proxy or a supplied TLS certificate. The launcher prints the location of the private data directory. The creation key and SQLite database live there across upgrades.

In ProseMap, save the server address in **Settings → Configure remote servers**. Share a document using the creation key. Guests open **Join** and paste their edit or read-only invitation. [Server setup, background startup, backups and upgrades](../server/README.md) · [中文部署说明](../server/README.zh-CN.md) · [Desktop downloads](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/v0.17.0).

## Verification scope

The release checks run on Windows Server 2022 x64 and Ubuntu 22.04 x64. Each job extracts the final archive into a path containing spaces and Chinese characters, starts its bundled runtime through the launcher, opens the editor in Chromium, and checks the WebSocket service. Two independent clients edit one synthetic document. A second extraction starts with the same private data and recovers the edits and invitation. The suite also exercises local HTTPS/WSS, the HTTPS proxy upstream, and rejection of overly permissive state directories.

Real cloud or company VPN deployment, physical Windows and Linux desktop clients, startup after a full host reboot, and load testing are outside this release's verification scope.
