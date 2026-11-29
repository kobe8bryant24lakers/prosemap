# ProseMap collaboration server

[简体中文](README.zh-CN.md)

Download the Windows x64 ZIP or Linux x64 tar.gz and `SHA256SUMS-server.txt`. On Windows, compare `Get-FileHash .\ProseMap-Server-Windows-x64-v0.18.2.zip` in PowerShell with the Windows line in the manifest. On Linux, put both files together and run `sha256sum --ignore-missing -c SHA256SUMS-server.txt`. Extract the entire verified archive into a new folder. It includes Node.js 22.23.5, server dependencies, the browser editor and licenses. Linux requires a supported x86-64 glibc system, such as Ubuntu 22.04 or newer. [Server release downloads](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/server-v0.18.2).

## Start

On Windows right-click the ZIP and choose **Extract All**, or use PowerShell:

```powershell
Expand-Archive -LiteralPath .\ProseMap-Server-Windows-x64-v0.18.2.zip -DestinationPath .
cd .\ProseMap-Server-v0.18.2
```

On Linux:

```sh
tar -xzf ProseMap-Server-Linux-x64-v0.18.2.tar.gz
cd ProseMap-Server-v0.18.2
```

1. Open `server.json` in a text editor. The default `http://127.0.0.1:8787` serves this computer only.
2. For a trusted private network or VPN, set `publicUrl` to the server's actual reachable private address, for example `http://10.20.0.8:8787`. The server binds that IP and port. HTTP transmits the draft and access credentials in cleartext. For private DNS over HTTP, set `publicUrl` to the private name, `listenHost` to a private IP and `trustedHttp` to `true`.
3. On Windows double-click **start-server.cmd** or run `.\start-server.cmd` in a terminal. On Linux run `./start-server.sh`. Wait for “service ready”. Keep the process running. Ctrl+C stops a foreground server.
4. In ProseMap open **Settings → Configure remote servers** and check the URL. Alternatively, open the URL in a browser. The sharer uses **Share this document** and the creation key from `create.key` in the private data directory. Guests use **Join** with their edit or read-only invitation.

### Advertise an HTTP IP address and listen on a private interface

When a trusted network or VPN already routes a client-facing address to the server's private interface, configure the two addresses in `server.json`.

```json
{
  "publicUrl": "http://203.0.113.10:8787",
  "listenHost": "192.168.1.100",
  "listenPort": 8787,
  "trustedHttp": true
}
```

Replace the documentation address `203.0.113.10` with the address clients can reach and `192.168.1.100` with an IP assigned to the server. The process listens only on `192.168.1.100:8787` in this example. Clients configure the full `publicUrl` and invitations use that origin. An existing forwarder must preserve the advertised HTTP Host and port and support WebSocket upgrades on `/sync`.

This option requires both the literal boolean `true` and an explicit loopback or private `listenHost`. The sharer and each guest still confirm plaintext HTTP. HTTP exposes document text, the creation key and invitations to anyone who can observe the traffic. Prefer HTTPS/WSS for any public address. Use plaintext only across a network you trust end to end.

External numeric HTTP addresses have been supported since server-v0.17.1. Desktop v0.18.2 can open room attachments on server-v0.18.0 or later. To get faster shared previews in a browser, update the host to server-v0.18.2 and reopen the invitation. Desktop users get the improvement by updating the app. Existing rooms use the same data directory and SQLite format. [20-writer test and upgrade notes](../releases/server-v0.18.2.md).

## HTTPS and long-running services

For an internet-facing endpoint set `publicUrl` to the full HTTPS origin, such as `https://collab.example.org`. The default HTTPS upstream is `127.0.0.1:8787`. Configure the same domain and a client-trusted certificate on your proxy. The archive includes `examples/Caddyfile`. Preserve Host, set X-Forwarded-Proto to https and forward WebSocket upgrades on `/sync`. Serve the editor at the site root. DNS, VPN, firewall and certificates are managed by the operator.

For direct TLS you can set `certFile` and `keyFile` (PEM paths relative to the config or absolute), `listenHost` to a private interface and `listenPort` to the actual port. For example, a trusted VPN endpoint on port 8787 uses an HTTPS public URL containing that port. For any mode an alternate config is selected with `--config "absolute path to server.json"`.

- **Linux with systemd.** Extract to `/opt/prosemap-server` (the launcher must be directly inside). Place your config at `/etc/prosemap-server/server.json`. Both should be readable by the service and writable by administrators. After reviewing the included unit, install it and explicitly enable startup:

  ```sh
  sudo install -m 0644 /opt/prosemap-server/examples/prosemap-server.service /etc/systemd/system/
  sudo systemctl daemon-reload
  sudo systemctl enable --now prosemap-server
  systemctl status prosemap-server
  ```

  The unit uses a dynamic account and `/var/lib/prosemap-collab` for private state. Stop it with `sudo systemctl stop prosemap-server`. If switching from a foreground or source installation, migrate its data before starting the unit.
- **Windows Task Scheduler.** Under an existing dedicated unprivileged service account, verify the foreground setup first. In **Create Task**, choose **Run whether user is logged on or not**, a trigger **At startup**, and action **Start a program**. Set Program to the extracted `runtime\node.exe`. Set arguments to `"C:\ProseMap Server\app\server.mjs" --config "C:\ProseMap Config\server.json"` using your real paths. Set “Start in” to the package directory. In Settings choose **Do not start a new instance**, enable restart after failure and clear the task time limit. Use the same private data directory as the foreground test. Stop with **End**, and disable the task before maintenance. No task is registered by the launcher.

## Data, backup and upgrade

The launcher prints the private data directory. The default is `.prosemap/collaboration/remote` under the running account's home directory, outside the archive. Set an absolute `dataDir` in the config, or supply `PROSEMAP_DATA_DIR` (takes precedence). Use one instance per directory. Linux requires owner-only permissions. On Windows use NTFS. New directories grant access to the service account, SYSTEM and Administrators. Existing directories with broader grants are rejected.

Stop the process, then back up the **entire** data directory, including SQLite and any WAL files. Back up your config and TLS material separately with restricted access. The database contains shared text, uploaded attachments and credential material. To upgrade, extract the next archive into a fresh folder, reuse your config, public URL and data directory, then start the new launcher. Keeping the same public URL preserves existing unexpired invitation links. If you change the origin, give participants links with the new origin. For rollback, stop the service and restore the previous release and its matching data backup. Only the sharer needs the creation key. Neither backups nor this directory belong under the editor's public files.
