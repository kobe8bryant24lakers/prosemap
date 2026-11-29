# ProseMap 远端协作服务器

[English](README.md)

下载 Windows x64 的 ZIP 或 Linux x64 的 tar.gz，以及同页的 `SHA256SUMS-server.txt`。Windows 在 PowerShell 运行 `Get-FileHash .\ProseMap-Server-Windows-x64-v0.18.2.zip`，与清单的 Windows 行对照。Linux 将两个文件放在同一目录，运行 `sha256sum --ignore-missing -c SHA256SUMS-server.txt`。核对后完整解压到新目录。包里已包含 Node.js 22.23.5、服务端运行依赖、浏览器编辑器和许可文件，目标服务器无需安装 npm 或构建前端。Linux 使用支持该 Node 版本的 x86-64 glibc 发行版，例如 Ubuntu 22.04 或更新版。[服务端发布页与下载](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/server-v0.18.2)。

## 启动和加入

Windows 可右击 ZIP 选择「全部解压缩」，也可在 PowerShell 中执行以下命令。

```powershell
Expand-Archive -LiteralPath .\ProseMap-Server-Windows-x64-v0.18.2.zip -DestinationPath .
cd .\ProseMap-Server-v0.18.2
```

Linux 在保存压缩包的目录运行以下命令。

```sh
tar -xzf ProseMap-Server-Linux-x64-v0.18.2.tar.gz
cd ProseMap-Server-v0.18.2
```

1. 打开包内的 `server.json`。默认 `publicUrl` 为 `http://127.0.0.1:8787`，仅本机可访问。
2. 公司内网或受保护的 VPN 可以填服务器实际的私网 IP，例如 `http://10.20.0.8:8787`，服务将监听该 IP 和端口。HTTP 会明文传输正文、创建密钥和邀请。私网 HTTP 域名还需设置私网 IP 的 `listenHost` 以及 `"trustedHttp": true`。
3. Windows 双击 **start-server.cmd**，也可以在终端运行 `.\start-server.cmd`。Linux 在解压目录运行 `./start-server.sh`。看到 “service ready” 后保留进程运行，前台模式按 Ctrl+C 停止。
4. 在 ProseMap 的「设置 → 配置远程服务器」中检测这个地址，也可直接用浏览器打开。分享者在「共享此文档」中输入私有数据目录里的 `create.key` 来创建副本。来宾点击「加入」，粘贴编辑或只读邀请。

### 使用对外 HTTP 地址，监听私网网卡

如果可信网络或 VPN 已能将客户端的访问地址转到服务器的私网网卡，可在 `server.json` 中分别填写两个地址。

```json
{
  "publicUrl": "http://203.0.113.10:8787",
  "listenHost": "192.168.1.100",
  "listenPort": 8787,
  "trustedHttp": true
}
```

将文档示例地址 `203.0.113.10` 换成客户端实际可达的地址，将 `192.168.1.100` 换成服务器网卡实际拥有的 IP。本例中服务进程只监听 `192.168.1.100:8787`。客户端配置完整的 `publicUrl`，邀请也使用这个地址。已有转发设施需要保留访问地址的 HTTP Host 和端口，并支持 `/sync` 的 WebSocket 升级。

这种配置要求 `trustedHttp` 为布尔值 `true`，且必须显式指定回环或私网 `listenHost`。分享者和每位来宾仍需确认使用明文 HTTP。能观察链路的人可以读取正文、创建密钥和邀请凭据。公网地址应优先使用 HTTPS/WSS。仅在端到端可信的链路上启用明文。

服务端自 server-v0.17.1 起支持外部数字 IP 的 HTTP 地址。桌面 v0.18.2 可打开 server-v0.18.0 或更新服务上的房间附件。要使用更快的共享预览，桌面用户升级应用。浏览器用户在管理员升级到 server-v0.18.2 后重新打开原邀请。原有房间可沿用数据目录和 SQLite 格式。[20 人实测与升级说明](../releases/server-v0.18.2.md)。

## HTTPS 和后台运行

公网使用 `https://你的域名` 作为 `publicUrl`。这种配置默认只在 `127.0.0.1:8787` 等待同机反向代理。管理员配置 DNS、可被客户端信任的证书和代理。包内有 `examples/Caddyfile`。代理须保留 Host，设置 X-Forwarded-Proto 为 https，并转发 `/sync` 的 WebSocket 升级，编辑器使用网站根路径。服务不会更改防火墙、路由或系统信任。

如需直接终结 TLS，可同时设置 `certFile`、`keyFile`（PEM 文件，绝对路径或相对于配置文件的路径）、私网 `listenHost` 及 `listenPort`。外部地址应包含实际端口。两个平台都可在启动命令后加 `--config "配置文件的绝对路径"`。

- **Linux systemd**：将启动脚本所在目录放在 `/opt/prosemap-server`，将管理员维护的配置放在 `/etc/prosemap-server/server.json`。服务账号需要读取程序和配置。审阅 `examples/prosemap-server.service` 后，管理员可执行：

  ```sh
  sudo install -m 0644 /opt/prosemap-server/examples/prosemap-server.service /etc/systemd/system/
  sudo systemctl daemon-reload
  sudo systemctl enable --now prosemap-server
  systemctl status prosemap-server
  ```

  运行账号由 systemd 动态分配，数据保存在 `/var/lib/prosemap-collab`。停止使用 `sudo systemctl stop prosemap-server`。由手工启动切换到 systemd 时，先停旧进程并迁移原数据。
- **Windows 开机运行**：先用专用普通账号前台验证。在任务计划程序选择「创建任务」，使用同一账号、选择「不管用户是否登录都要运行」，触发器选择「启动时」。操作选择「启动程序」，程序指向包内 `runtime\node.exe`，参数示例为 `"C:\ProseMap Server\app\server.mjs" --config "C:\ProseMap Config\server.json"`，替换为实际完整路径；「起始于」填包目录。设置失败后重试、重复启动时不创建新实例、取消任务运行时限。沿用前台验证的数据目录。维护前停用任务并结束正在运行的实例。启动脚本不会注册任务。

## 数据、备份和升级

服务启动时会显示数据目录，默认是运行账号主目录下的 `.prosemap/collaboration/remote`。可在配置设置绝对路径 `dataDir`，或用优先级更高的环境变量 `PROSEMAP_DATA_DIR`。每个目录仅运行一个实例。Linux 要求目录归服务账号所有且仅该账号可访问。Windows 使用 NTFS，新目录仅授权运行账号、SYSTEM 和管理员；已有目录权限过宽时会提示修正。

**备份**时先停服，复制完整数据目录，包括 SQLite 数据库及存在的 WAL 文件。另行保管配置、TLS 证书和私钥，限制备份的访问权限。**升级**时将新包解压到另一个目录，复用原配置、服务地址和私有数据目录后再启动。沿用原访问地址时，有效期内的旧邀请链接可继续使用。如果更改了访问地址，需把新地址的邀请链接发给参与者。需要回退时，停服并恢复旧版及其配套备份。数据目录中有正文、上传的附件和凭据，切勿放入对外的静态文件目录。
