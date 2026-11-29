# ProseMap Collaboration Server v0.18.0 preview

This release hosts the v0.18.0 browser editor and supports the matching desktop clients. It accepts up to 10 MiB of UTF-8 Markdown per room, with a separate 16 MiB bound on encoded document state and history. Optional display names travel with live cursors. Invitations continue to control room access.

Editors can share selected files and add attachments. Readers can view supported images and download files from the room. Limits are 10 MiB per file, 32 files and 64 MiB per room. For reviewed desktop AI suggestions and Mermaid workbench edits, the server checks the targeted text before applying the change. Model credentials stay with the desktop client.

| Server platform | Download | Start after extraction |
| --- | --- | --- |
| Windows x64 (NTFS) | `ProseMap-Server-Windows-x64-v0.18.0.zip` | `start-server.cmd` |
| Linux x64 (glibc) | `ProseMap-Server-Linux-x64-v0.18.0.tar.gz` | `./start-server.sh` |

Verify the archive against the attached `SHA256SUMS-server.txt`. Both packages include Node.js 22.23.5, dependencies, licenses and the browser editor. The default listener is `127.0.0.1:8787`. Set the client-facing address in `server.json`. Prefer HTTPS/WSS for public addresses. Trusted HTTP requires explicit plaintext confirmation and a private listener when advertising an external IP. Anyone able to observe unencrypted traffic can read shared content and credentials.

## Upgrade from server-v0.17.1

1. Stop the old service. Back up its entire private data directory, including any SQLite WAL files, and preserve the configuration and TLS files.
2. Extract v0.18.0 to a new folder. Reuse the same service account, configuration, data directory and public URL. Start the new launcher. Unexpired invitations continue to work.
3. Upgrade desktop writers and readers to v0.18.0. Browser users can reopen the same invitation. [Desktop downloads](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/v0.18.0).

## Verification scope

The archive checks start the extracted launcher on Ubuntu 22.04 x64 and Windows Server 2022 x64. Synthetic sessions exercise the shipped loopback default, HTTP consent, two writers, read-only access, restart, native listening addresses, HTTPS/WSS and the upstream for a TLS proxy. The upgrade test uses the previously published server-v0.17.1 archive to create a SQLite room, creation key and edit/read invitations. Public routing, production VPNs and simultaneous-user capacity were outside these checks.
