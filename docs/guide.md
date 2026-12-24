# ProseMap user guide

Practical controls, workflows and limits for the desktop application.
For an introduction and downloads, see the [README](../README.md).

<a id="files-sharing-and-the-view-bar"></a>

## Files, sharing and the window

The document's name is at the left of the top bar. The menu beside it, **File**, holds **New document** (`Cmd/Ctrl+N`), **Open file** (`Cmd/Ctrl+O`), **Open folder**, **Save as** (`Cmd/Ctrl+Shift+S`) and, once the document has a file on disk, **Reload from disk**. Click the name to change it before the first save. Afterwards, use **Save as** to give the document another one.

A **Save** button appears whenever the document on screen is not on disk. Otherwise the bar says **Saved**. **Save** (`Cmd/Ctrl+S`) opens the system file picker the first time, in the open folder when there is one. After **Save as**, later saves update the copy. Only the Markdown file is saved. If you change folders, move or copy any linked images and attachments separately to keep relative links working.

If you start a new document, open another file or close the window with unsaved edits, ProseMap offers **Save**, **Don’t save** and **Cancel**. The document stays open if you cancel the file picker or saving fails. A diagram draft that has not been applied to the document cannot be saved with it, so in that case you can only keep editing or discard.

The first button in the top bar opens the sidebar. **Local files** shows the folder as a tree; the magnifier finds files by any part of their path, and refresh picks up files added or removed elsewhere. Right-click empty space in the list for a new document. **Outline** follows the section you are writing or reading.

**Write**, **Split** and **Read** switch the view. In Split, drag the line between the editor and the preview, or double-click it to centre it. The button to the right hides everything but the text. **Share** holds **Share this document** and **Join shared document**; while a shared room runs in the background, **Return to shared document** takes its place. **AI assistant** and **Settings** come last.

A Mermaid diagram in the preview is as wide as the text and always shown whole. If that makes its letters very small, a hint offers to zoom in or to open it full screen. Once zoomed in, it fades where it is cut off, and you can drag it to see the rest. Scrolling with the pointer over a diagram scrolls the page. To zoom the diagram, hold Cmd or Ctrl while scrolling, or pinch.

## Shared editing sessions

**Share → Share this document** checks the selected service and creates a separate Markdown copy when you confirm. The original file stays open locally. Guests can choose **Share → Join shared document** in their own ProseMap app, paste the invitation and select **Join session**. The invitation chooses the destination and grants edit or view access. It also works in a browser.

### Host on this device (LAN)

1. Open your document in the desktop app and choose **Share → Share this document**. The **Host on this device (LAN)** and **Remote server** tabs share one dialog. Choose the host tab to see available network interfaces. ProseMap selects a private network address. If several appear, choose the Wi-Fi or Ethernet network your guests use.
2. Review the HTTP notice and confirm that you trust this network. Nearby observers of unencrypted traffic can read text, attachments and invitation credentials. Use a trusted HTTPS collaboration server for sensitive content or untrusted networks. Choose the attachments you want to share, then select **Host and share this document**.
3. Copy an **Edit invitation** or **View invitation** from **Manage invitations**. Guests open the complete link in their browser or paste it into **Share → Join shared document** in ProseMap. Share only the appropriate guest link. The owner recovery link grants owner access.
4. Wait for **Saved to server** before stopping. Leaving the document keeps the host running. **Hosting on LAN** reopens the host controls. **Stop local host** disconnects guests from all rooms on the device. To resume after stopping or quitting, choose **Start and restore rooms**, then open the saved room. Reuse unexpired invitations if the address and port are the same.

The installer includes the runtime and browser editor. Ordinary local editing starts with the listener off. Hosting binds the selected private address and checks each incoming peer against that interface's subnet. The app prefers its previous port, initially 8787, and picks a free port if necessary. When the address changes, copy updated invitations. If Wi-Fi changes or the selected interface disappears, refresh the network list and start again. Sleep interrupts sync. An open guest window reconnects when the same host is reachable. Guest Wi-Fi isolation or an existing firewall rule can prevent another device from reaching it. ProseMap leaves firewall, router and certificate settings to the administrator.

Room creation is local to the host app. Saved rooms, shared attachments and private credentials live in the app's per-user local data directory under `collaboration-host`. For a backup, stop hosting and copy that entire folder privately. For a portable copy of one document, choose **Export ZIP**. If the app reports that local room data is in use, quit the other ProseMap instance using that data and retry. Choose **Start and restore rooms** to reopen a saved room, or **Host and share this document** to create another copy. Both actions keep existing rooms and attachments.

### Connect to an independently managed service

Build the frontend with `npm ci` and `npm run build`. For a synthetic LAN test, start `npm run collab:serve -- --mode lan --host 192.168.1.10 --synthetic-demo` on the host, substituting its actual private IP. Open `http://192.168.1.10:8787` in a browser and enter the host’s private `create.key` in that page’s sharing form. Existing LAN invitations still open in the desktop app or a browser. This command-line LAN demo is limited to synthetic content. TLS is available with `--cert` and `--key`.

When sharing or joining, enter an optional **Display name** of up to 32 Unicode code points. Other participants see it when they hover over your cursor. The name lasts for the session, including reconnects. Invitations still determine permissions. An updated service and sharing or joining client enable names. An empty name or an older service uses the temporary ID.

The updated client and service support 10 MiB (10,485,760 bytes) of UTF-8 Markdown per document. This includes link text and inline data. Large documents use a paged preview and export in full. Ordinary top-level code and Mermaid fences stay on one page. Embedded base64 images count towards the 10 MiB, but they neither add preview pages nor get split between them. Markup or reference definitions spanning preview sections can render differently at a section boundary. The older desktop v0.17.0 and server v0.17.1 creation limit is 2 MiB. Update the server and desktop clients, or reopen the updated server’s browser editor, for the full limit. A separate 16 MiB limit bounds the encoded Yjs state including edit history. If the service rejects a change, export your current text and create a new shared copy after reducing its size if needed.

For a cloud or VPN deployment, open **Settings → Sharing**. Enter the full HTTP or HTTPS origin and select **Save as default server**. You can keep several addresses on the device. In **Share this document → Remote server**, the app checks the selected address. You can switch to the host tab and back with the remote form still filled in. Guests can use **Join** or **Join with an invitation** to open an invitation to a different server. Service checks send no document or invitation credentials.

The service persists rooms in SQLite. HTTPS addresses use WSS. HTTP addresses use WS and transmit text and access credentials in cleartext. Both the owner and guests confirm before using HTTP. Use the desktop app or open the HTTP invitation directly in a browser. An HTTPS editor page can only connect to encrypted services.

To host remote HTTP on a trusted network or VPN, substitute the server’s reachable private IP in `npm run collab:serve -- --mode remote --host 10.20.0.8 --port 8787 --public-url http://10.20.0.8:8787`. Read the creation key from the service’s data directory. For HTTPS, the [systemd service](../deploy/collaboration/prosemap-collab.service) and [Caddy configuration](../deploy/collaboration/Caddyfile) show a persistent data directory and a loopback upstream. Full setup and verification commands are in the [deployment guide](collaboration.zh-CN.md).

When an invitation uses a different IP from the server's private listener, configure the client-facing address and the listening interface separately. [Standalone server configuration](server/README.md#advertise-an-http-ip-address-and-listen-on-a-private-interface).

Owners issue or revoke edit and view links independently under **Manage invitations**. Both expire after 24 hours. Keep the owner recovery link private. **Saved to server** confirms a durable write. Keep the window open to merge offline edits on reconnect, or use **Export .md** for a local copy.

### Working with shared attachments

When creating the room, expand **Include referenced files** and choose the local files you want to share. After joining with an edit invitation, you have the same upload options as the owner.

- To fill an existing reference, select **Choose file to share** beside the missing attachment in the Markdown preview, then choose the file for that path. Chinese filenames and spaces are supported, including `![Diagram](<资料/图 示.png>)`.
- To add a new file, open **Shared attachments** and use **Add a file and append its Markdown link**. Everyone in the room receives the new reference.
- To paste a screenshot or copied image, place the caret in the Markdown source and press **⌘V** on Mac or **Ctrl+V** on Windows or Linux. Select **Share images** to upload and insert at the saved caret. Cancel leaves the text and the room’s files untouched. When a transfer fails, the editor leaves the text alone. Any file already accepted by the service is available in **Shared attachments**.
- To view a file, click the image or its link in the preview, or its name in **Shared attachments**. Members with a view invitation can open and download files. PNG, JPEG, GIF and WebP display inline, whether attached or embedded in the Markdown as base64. The viewer supports paginated PDFs and up to 128 KiB of UTF-8 text, including Markdown and CSV source. Download the original for Office files, SVGs, password-protected PDFs or pages that need a full PDF reader.

Each room accepts 32 files and 64 MiB in total, up to 10 MiB per file, counted separately from the Markdown. Files are retrieved with the current room’s permission. The picker grants access to the selected file. The AI editor receives only the text you confirm sending.

**Take a shared document offline.** In a client with **Export ZIP**, any connected member, including a view-only guest, can download the current Markdown and every file in **Shared attachments**. Choose **Export ZIP**, save the archive, then extract the whole archive into an empty folder. Open the Markdown at the top of that folder in the desktop app. Pasted images and uploaded PDFs keep their relative paths and work after the collaboration service stops.

The archive captures the text and attachment list when you click. If the text refers to a file nobody has shared, you can cancel to upload it or explicitly export the available files. A failed transfer or conflicting attachment paths stop the export. **Export .md** saves the text alone. In v0.18.2 and earlier clients, download each attachment separately and place it at the path shown in **Shared attachments**. The ZIP feature uses the existing attachment protocol from server-v0.18.0 onward. Desktop users need the updated app. Browser users need the updated web editor from their host. Text-only services still support **Export .md**.

To get the attachment viewer, image paste and faster shared previews, update the desktop app to v0.18.2. For browser participants, update the host to server-v0.18.2 and reopen the invitation. Existing rooms and attachments on server-v0.18.0 and v0.18.1 are compatible. Older server-v0.17.1 rooms support text editing and require a server upgrade for attachments.

The room uses the desktop editor’s Markdown commands, find/replace, personal undo/redo, outline, split view and diagram editor. A reader can navigate, search, copy and export. Owners can rename the room in **Manage invitations**. **Local workspace** keeps the room connected while you open local files or folders. **Return to shared document** resumes the room. In a direct browser invitation, use a separate tab for an ordinary document.

On a desktop with a configured model, select a passage or place the caret in a paragraph and choose **AI rewrite**. Review the excerpt, confirm sending it to your model, then review the proposed changes before applying. If someone edits that target in the meantime, select the new text and generate again. The room receives the accepted Markdown edit. Personal model keys, local reference folders and conversations stay on the device. The browser supports manual Mermaid editing and viewing. Model requests use the desktop app.

See the [ordinary, shared and view-only editing matrix](shared-editing-parity.zh-CN.md) for upgrade requirements, supported inputs and acceptance scope. For the current editor and viewer, use desktop v0.18.2 and server-v0.18.2. Browser guests can reopen the invitation after the server is upgraded.

## Project context and conversations

Open **AI assistant / AI 助手** from the top bar, in any view and in focus mode. Below the conversation, one box shows what will be sent: the whole document or your selection, the reference files and the model. Without a model, a button there connects one.

Choose **Ask a question / 文档问答** to ask about the whole document or the current editor selection. **Summarize / 总结要点** starts a summary. Ask follow-up questions in the same panel. Each request reads the current editor text and sends the selected scope and references to your configured model. Answers stay in the current document session. Choose **Edit document / 编辑文档** when you want to review a proposed change. Type what to change, or pick **Polish**, **Continue**, **Summarize** or **Draw a diagram** first. Click a chosen action again to undo it. Each keeps its own words.

In the assistant, open **References / 参考资料**. In the diagram editor, use the **AI assist** tab. Then choose **Choose repository or folder / 选择代码仓或文件夹**. Select a local clone or reference directory, search file paths, and check the files to include. Selecting a folder lists candidate files; only the checked files are read into model requests. Use the refresh button after adding or removing files. This folder selection is shared by both assistants for the current document.

Ask for a new document, a rewrite, an architecture view, or another supported Mermaid diagram, then keep adding instructions. Markdown suggestions open in the diff preview; **Continue conversation / 继续对话** keeps the proposal in history without applying it. Accepted and rejected suggestions are marked accordingly, and the next request includes the current editor content. Mermaid conversations use the latest workbench draft, including manual changes. **New chat / 新对话** clears both history and its compressed summary, keeping the current content and selected references.

The initial implementation has explicit limits:

- Supports local folders and locally cloned repositories. Remote repository cloning, automatic repository exploration, content indexing, and shell execution are not included; choose reference files explicitly.
- Lists up to 2,000 supported files, visits up to 20,000 entries, and scans up to 12 directory levels. An incomplete scan is identified in the UI. Hidden files, common generated/dependency directories, credential-like filenames, symbolic links, and files excluded by nested `.gitignore` rules are skipped. These filters do not inspect source code for embedded secrets; check your selections before sending them.
- Accepts up to 12 files across attachments and folder selections, at most 2 MB per file, using UTF-8 text. Reference content is capped at 80,000 characters and reduced further when needed to fit the full request. Truncation is shown with the generated proposal or diagram.
- Sends selected content to the configured model service when generating. The base64 data of embedded images is left out: the model gets a short name for each image, and ProseMap puts the image back into the suggestion. If an answer changes such a name, the suggestion is refused and the document stays as it is. Reference files are read-only. Folder reads recheck authorization, ignore rules, file types, and size before each request.
- Keeps conversation history and its compressed summary in memory for the current document or open diagram workbench. Requests fit at most 6 history pairs and 20,000 history characters, reduced further for long inputs. Before a request would exceed that budget, the current model automatically summarizes older turns, carrying forward any previous summary and retaining up to 3 recent complete turns as space permits. A summary occupies one history pair and is limited to 4,000 characters. Goals, continuing constraints, confirmed decisions, rejected alternatives, application status, and pending work are requested explicitly; the latest document and instructions remain authoritative. The expandable summary and its covered-turn count are visible in the conversation panel.
- Compression makes additional requests to the selected model and can add latency and provider charges. Large historical exchanges are processed in bounded batches, with up to 12 requests per compression operation. If compression fails, returns an empty/oversized summary, is cancelled, or becomes stale, no partial summary replaces the source history and the pending edit does not run. Retry or start a new conversation; history is never silently evicted to bypass a compression failure. After successful compression, summarized raw turns are replaced by the summary. Summaries may lose details; this is conversation-memory compression, not repository indexing or automatic compression of reference files.
- Failed, cancelled, and stale edits are excluded from history. Changing documents clears references, history, and summary; closing the diagram workbench ends its conversation. Restart recovery is not included.

Automated checks use synthetic repositories and model responses. They validate request construction, file boundaries, conversation state, and editing behavior; they do not establish real-model output quality or native Windows/Linux acceptance.

## Code editing

The format bar keeps the current selection and stays on one line. In a narrower editor, groups of commands move into **More formatting / 更多格式**, which always holds indenting and code-block formatting. Bold, italic, inline code, headings, lists, quotes and task lists toggle their markers; line actions support multiline selections. Use `Cmd/Ctrl+B`, `Cmd/Ctrl+I`, and `Cmd/Ctrl+K` for inline formatting, or `Cmd/Ctrl+F` for find and replace. The find bar shows which match you are on and how many there are, up to 1,000.

Add a language after the opening fence, such as `json`, `jsonc`, `javascript`, `typescript`, `python`, `sql`, or `yaml`. Highlighting grammars are loaded locally on demand; unknown languages remain readable as plain text.

| Action | Shortcut / control |
| --- | --- |
| Format the current code block | `Cmd+Shift+F` on macOS / `Ctrl+Shift+F` on Windows, or **More formatting → Format code block** |
| Indent / outdent | `Tab` / `Shift+Tab` |
| Leave Tab indentation mode | Press `Esc`, then `Tab` to move keyboard focus |
| Undo formatting | `Cmd+Z` / `Ctrl+Z` |
| Fold a code block | Click the fold marker beside its opening fence |
| Copy preview code | Click the copy button in the code block header |

Formatting supports JSON, JSONC, JSON5, JavaScript/JSX, TypeScript/TSX, CSS/SCSS/Less, HTML/Vue, YAML, and GraphQL. Place the caret in a language-labelled, top-level fenced block. Formatting is explicit and affects only that block; invalid syntax, unsupported languages, and edits made while formatting is loading leave the document unchanged. List- and quote-nested blocks retain highlighting but are not automatically formatted. JSON formatting preserves large numeric literals and duplicate keys.

Preview heading links use lowercase, punctuation-free IDs with spaces replaced by hyphens (for example, `#hello-world`); Chinese headings are supported. Duplicate headings receive numeric suffixes.

## Local attachments and pasted images

In the desktop app, link to files relative to the saved Markdown document and click the link in the preview to open it in the system's default application. For example, `[表格](./附件/report.xlsx)` opens `附件/report.xlsx` beside the Markdown file. Parent directories (`../`), Unicode names, and URL-encoded spaces are supported. Common spreadsheet, document, image, archive, and media formats are supported; executable and script file types are rejected. Missing files and unavailable default applications produce an error message.

Local attachment links with spaces, such as `[表格](./附件/测试 报表.xlsx)`, are also recognized in ProseMap. For compatibility with other Markdown editors, use `[表格](<./附件/测试 报表.xlsx>)` or encode spaces as `%20`. Windows-style relative separators are supported in previews on every desktop platform. Code examples and explicitly escaped links remain literal text.

Copy a screenshot or local image, place the caret in the editor, and press `Cmd+V` on macOS or `Ctrl+V` on Windows/Linux. Images are saved in the Markdown document's directory under `images/`; the folder is created if needed, and unique filenames prevent overwriting existing images. The editor inserts a relative reference such as `![Screenshot](images/Screenshot-….png)` so the document and image folder can be moved together.

Images embedded in the Markdown as base64 also display in the preview, so a document exported with its pictures inside needs no extra files. The inline form `![Chart](data:image/png;base64,…)`, a reference to `[chart]: <data:image/png;base64,…>` and an HTML `<img>` all work. The `width` or `height` of an HTML `<img>` sets its size. A message replaces an image when its data is damaged or its format is not supported.

The editor shows the data of such an image as one short label with its format and size, for example `![Chart](base64 PNG · 24 KB)`. The document keeps the data in full. Double-click the label to select the data, or press Backspace after it to remove it. Find and replace skip it.

If the document has not been saved, pasting an image first opens the Markdown save dialog. Cancelling leaves the document unchanged and does not save the image. Each paste accepts up to 10 images, each no larger than 20 MB, in PNG, JPEG, GIF, WebP, BMP, or AVIF format. Undo removes the inserted references in one step; image files remain in `images/` so redo can restore them.

## Canvas controls

Open the [traveling exhibition handbook (Chinese)](../examples/traveling-exhibition.zh-CN.md) in ProseMap to try eleven editable diagrams in one synthetic project, including a two-leg transfer, an offline receipt and a handoff exception.

Use **Find / 查找** in the canvas toolbar, or press **Cmd/Ctrl+F** with the canvas focused. Search for a node name, source ID, member, field or connection endpoint. Arrow keys browse matches; Enter selects the object at the current zoom and opens its properties. The property panel sits beside the drawing on desktop and below it in a narrow window.

For flowcharts, class diagrams and ER diagrams, drag a selection rectangle on empty canvas, or Shift/Cmd/Ctrl-click nodes to select multiple objects. Move, duplicate or delete the selection together; use the contextual toolbar to align or distribute it. Other diagram types retain their specialized individual editing behavior.

| Action | Control |
| --- | --- |
| Selection / hand tool | `V` / `H` |
| Pan | Wheel, hand tool drag, Space+drag, or middle-button drag |
| Horizontal pan | Shift+wheel |
| Zoom | Cmd/Ctrl+wheel or zoom buttons |
| Fit all / selected objects | `F` / `Shift+F`, or Fit / Selection buttons |
| Create and connect to the right | `Tab` with a node selected |
| Temporarily bypass snapping | Hold `Alt` while dragging or resizing |
| Select all nodes | Cmd/Ctrl+A while canvas has focus |
| Nudge selection | Arrow keys; Shift moves 10 pixels |
| Duplicate selection | Cmd/Ctrl+D |
| Rename | Double-click or Enter; Enter commits, Escape cancels |
| Undo / redo | Cmd/Ctrl+Z / Cmd/Ctrl+Shift+Z |

Dragging, alignment and a continuous rename each undo as one action. Escape cancels an active drag, resize or rename without replacing the existing redo history. New objects and copies find nearby free space; dragging toward the right or bottom expands the canvas, and dragging near the viewport edge scrolls it. Unsupported connections explain the diagram's relationship rule.

Canvas selection and inspector changes preserve the current zoom and pointer location. Switching tabs or temporarily entering invalid source retains the canvas session; returning with changed, valid source preserves existing node positions and starts a new canvas undo history. Manual positions belong to the current canvas session; reopening Mermaid source and rendered previews still use automatic layout. In a narrow window, **More tools / 更多工具** reveals the object library, layout, snapping and style controls.

## Desktop support

| Platform | Status |
| --- | --- |
| macOS 11+ on Apple silicon | Two macOS development clients verified collaborative editing on Apple silicon. Installed distribution acceptance is pending |
| Windows 10/11 x64 | NSIS and MSI packages share one compatible build; WebView2 bootstrapper configuration is included |
| Linux x64 | Debian and AppImage preview packages built on Ubuntu 22.04; native Linux runtime acceptance pending |
| macOS on Intel | Universal macOS build target; native Intel runtime acceptance pending |
| iOS and Android | Tauri library entry point reserved for future work; not implemented or verified |

## Local development

### Prerequisites

- Node.js 22.13 or newer
- Rust stable
- macOS: Xcode Command Line Tools
- Windows: Rust MSVC toolchain, Visual Studio C++ Build Tools, Windows SDK, and WebView2
- Linux: WebKitGTK 4.1, GTK 3, OpenSSL and D-Bus development libraries; see [Linux packaging](linux-desktop.md).

Install dependencies and start the desktop application:

```bash
npm ci
npm run desktop:dev
```

`desktop:dev` enables the explicit `dev-credentials` Cargo feature: model settings stay in process memory, never touch your normal credential store, and disappear on exit. The settings dialog identifies this session-only mode.

The Vite development server only binds to `127.0.0.1`. It is an implementation detail of the local Tauri development workflow, not a hosted web product.

## Build

### macOS

Open the universal preview DMG and drag **ProseMap Preview** into Applications. It runs on Apple Silicon and Intel and installs alongside ProseMap. Model profiles and API keys stay in memory until you quit. Markdown files saved to disk persist normally. The preview uses an ad-hoc signature and has no Apple notarization. If macOS shows a first-open alert, see [Apple’s guide to opening downloaded apps](https://support.apple.com/en-us/102445).

To reproduce the preview package, install the Rust targets `aarch64-apple-darwin` and `x86_64-apple-darwin` on a Mac. From the matching release source, run `npm ci` and then run the [preview packaging script](../scripts/package-macos-preview.sh) with Bash. It writes the DMG and `SHA256SUMS-macOS-Preview.txt` to `artifacts/macos-preview/`.

Normal builds use the macOS Keychain and require an Apple-issued signing identity (Developer ID Application for distribution). Select an installed identity with `APPLE_SIGNING_IDENTITY`, or let the build select the only available identity:

```bash
npm run macos:signing:check
npm run desktop:build -- --bundles app,dmg
```

Ad-hoc and self-signed builds do not preserve Keychain access across rebuilds on modern macOS. The normal build rejects these signatures and checks the actual Apple certificate chain. CI uses `APPLE_SIGNING_IDENTITY`, `APPLE_CERTIFICATE` and `APPLE_CERTIFICATE_PASSWORD` from repository secrets. Production distribution also requires notarization.

Without an Apple signing identity, use the separate development application:

```bash
npm run desktop:build:dev
```

Open `src-tauri/target/debug/bundle/macos/ProseMap Development.app`. Its model settings stay in memory for the current process and are cleared on quit; it never accesses Keychain. `npm run desktop:dev` uses the same session-only backend. See [macOS signing and Keychain continuity](macos-keychain.md) for verification and migration details.

### Windows

```powershell
npm ci
npm run desktop:build:windows
```

Production distribution requires a Windows code-signing certificate. Windows installers should be built and tested on a real Windows machine or Windows CI runner.

### Linux

Run on a Linux machine with the dependencies listed in [Linux packaging](linux-desktop.md):

```bash
npm ci
npm run desktop:build:linux
```

The **Build Linux desktop packages** GitHub Actions workflow can be run manually to produce `.deb`, `.AppImage` and SHA-256 checksums as test artifacts. Tagged releases call the same workflow and attach successful Linux builds to the existing pre-release. Manual builds do not publish a release.

## Validation

Use [the complex Markdown fixture](fixtures/complex-markdown.md) for manual regression testing. It includes seven diagram types, code, tables, nested lists, image/link boundaries and 80 long-document sections. See [the usability validation report](usability-validation.md) for actual coverage and remaining limits.

See [local attachment and image paste validation](local-attachments-validation.md) for the native desktop checks and platform limits of those features.

See [canvas interaction validation](canvas-interaction-validation.md) for the 11-template operation matrix, 200-node browser checks, geometry benchmark, and remaining native-device validation limits.

```bash
npm run lint
npm run typecheck
npm run test:mermaid
npm run build
node --experimental-strip-types scripts/benchmark-markdown.mjs
cargo fmt --manifest-path src-tauri/Cargo.toml --check
cargo test --manifest-path src-tauri/Cargo.toml
cargo check --manifest-path src-tauri/Cargo.toml --all-targets
```

Pull requests and the main branch run code checks. The full Chromium/WebKit interaction suite runs when the **Repository checks and manual deep acceptance** workflow is started manually. Releases reuse completed validation after reviewing every outgoing commit and its metadata for private information and credentials. Packaging still verifies versions, installer contents, signing requirements, and checksums. Unverified native acceptance cases remain recorded in the release notes.

## Architecture

ProseMap embeds a React interface compiled by Vite inside a Tauri 2 desktop shell. No hosted site, web API route, or remote application UI is required.

The Rust layer exposes a deliberately small native surface:

- User-authorized Markdown file and folder access
- Original-path saving and Save As
- Relative attachment opening and pasted-image storage beside authorized Markdown documents
- Operating-system file association launch targets
- HTTPS model requests, local/private HTTP model requests, and streaming cancellation
- Encrypted, cross-session model configuration in the operating system credential store

Platform-specific configuration lives in:

- `src-tauri/tauri.macos.conf.json`
- `src-tauri/tauri.windows.conf.json`
- `src-tauri/tauri.linux.conf.json`

## AI providers

ProseMap supports:

- OpenAI-compatible Chat Completions endpoints
- Anthropic Claude Messages endpoints

Provider settings and API keys are stored across sessions in the operating system credential store (Windows Credential Manager, macOS Keychain, or Linux Secret Service). Linux needs an available, unlocked Secret Service provider such as GNOME Keyring. They are never written to source files, browser local storage, cookies, or application logs.

AI features require network access to the provider selected by the user. Local editing, file management, Markdown preview, and Mermaid rendering do not require an online application service.

## Security model

- API endpoints may use hostnames, IPv4 addresses, or bracketed IPv6 addresses, with an optional explicit port.
- HTTPS is supported for public and private destinations. Plain HTTP is limited to loopback, private-network, carrier-grade NAT, or link-local destinations and is checked again after hostname resolution.
- HTTPS domain endpoints use the operating system's native TLS backend and trust policy, including administrator-installed enterprise or private roots.
- HTTPS literal-IP endpoints intentionally skip certificate chain and endpoint identity verification. They should be used only on trusted networks because API keys and model content could otherwise be intercepted; ports are not part of certificate identity.
- Credentials in URLs, query strings, fragments, redirects, and unusable network destinations are rejected.
- Validated hostname results are pinned to the outgoing model request to prevent DNS rebinding between validation and connection.
- Upstream errors are size-limited and API keys are redacted.
- Document access is limited to paths explicitly selected by the user or delivered through an operating-system file association. Relative preview images and attachment links are resolved from references in authorized Markdown documents. Images are restricted to supported formats and 20 MB per image; attachment opening is restricted to supported document and media file types. Pasted images are written to a regular `images` directory beside the authorized document.
- AI context files are selected explicitly, read locally, shown in the request UI, and bounded to 80,000 characters before they are sent to the configured model provider.
- Workspace traversal skips symlinks and applies file count, depth, extension, and size limits.
- Saves use a synchronized temporary sibling followed by atomic replacement, protecting the original document from partial writes.
- Markdown preview does not execute raw HTML.
- Mermaid output is rendered in strict mode and sanitized before insertion into the page.
- AI edits are applied only after explicit acceptance in the diff view.

## License

ProseMap is available under the [MIT License](../LICENSE).

### Language, appearance and workspace size

ProseMap starts in Simplified Chinese on a Chinese system and in English on any other. **Settings → General** changes the language and the appearance: light, dark, or following the system. Both apply immediately and are saved on this device. Changing them does not translate or replace your document or diagram draft.

In the diagram editor, use **Expand workspace** in the upper-right corner to fill the app window, and **Restore workspace** to return to the dialog. Canvas, templates, AI assist, and source editing all retain the current draft when resizing.
