# ProseMap Collaboration Server v0.18.1 preview

The bundled browser editor opens shared images, PDFs and UTF-8 text from the document. An invited editor can upload a file or paste an image into the Markdown source, then confirm sharing. Read-only guests can open and download shared files. File access uses room permissions.

| Server platform | Download | Start after extraction |
| --- | --- | --- |
| Windows x64 (NTFS) | `ProseMap-Server-Windows-x64-v0.18.1.zip` | `start-server.cmd` |
| Linux x64 (glibc) | `ProseMap-Server-Linux-x64-v0.18.1.tar.gz` | `./start-server.sh` |

Verify the archive against the attached `SHA256SUMS-server.txt`. Extract it to a new folder. Both packages include the Node runtime, server dependencies, licenses and browser editor. For a new installation, the default listener is `127.0.0.1:8787`. Set the client-facing address in `server.json`. Prefer HTTPS/WSS. Trusted HTTP sends room content and access credentials in plaintext. [Server setup](../server/README.md).

## Upgrade

1. Stop the service and back up its complete private data directory, including any SQLite WAL files. Preserve its configuration and TLS files.
2. Start the new launcher using the same account, data directory, configuration and public URL. Existing v0.18.0 rooms retain their attachments and unexpired invitations.
3. Browser participants can reopen the invitation. Desktop participants can install v0.18.1 to use the updated viewer and paste handling. The v0.18.1 desktop app also works with server-v0.18.0. [Desktop release notes](v0.18.1.md).

## Verification scope

Isolated sessions exercised an existing server-v0.18.0 room across an upgrade and service restart. The compatibility check also verified that a new client on server-v0.17.1 can still write text and explains that attachments require a newer service. Archive acceptance exercises the extracted Windows and Linux launchers and Chromium's Ctrl+V path. Real public routing, production VPNs and simultaneous-user capacity remain unverified.
