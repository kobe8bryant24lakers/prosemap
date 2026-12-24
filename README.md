# ProseMap

**English** | [简体中文](README.zh-CN.md)

### Write the thought. See the whole picture.

**A local-first Markdown and Mermaid desktop workspace.** Write solo or with a coauthor, turn ideas into editable diagrams, and review AI suggestions before applying them.

[Explore the product page](https://kobe8bryant24lakers.github.io/prosemap/) · [Download v0.22.5](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/v0.22.5) · [User guide](docs/guide.md)

## Write together in Markdown

Choose **Share → Share this document** in the desktop app. Choose **Host on this device (LAN)** to share on a trusted network, or **Remote server** to use an existing service. You can switch tabs in the same window. Send an edit or view invitation. Guests open it in a browser or paste it into **Share → Join shared document** in ProseMap. Any room member can **Export ZIP** to take the Markdown, pasted images and shared files offline.

Edit the same paragraph, follow each other’s cursors and see the preview update as you write. Reconnecting merges pending edits from the open window. Your original file stays on your device. Paste a screenshot or attach a file while you write. Readers can open the image or page through a PDF from its Markdown link. You can also edit a Mermaid diagram together or review a desktop AI suggestion for a passage. Hover over a coauthor’s cursor to see their chosen name. [Set up a shared writing session](docs/guide.md#shared-editing-sessions).

![Two people online in one made-up launch plan, with a name at the colleague's cursor and the finished page beside the source](website/assets/screenshots/shared-writing-en.webp)

## One document. More ways to think.

| When you want to… | ProseMap helps you… |
| --- | --- |
| Get an idea onto the page | Write with live preview, an outline that follows you, formatting shortcuts, syntax highlighting, and code-block formatting, in light or dark. Switch to focused writing or reading when you need room to think. |
| Explain how something works | Build a Mermaid diagram from a template, source, or an AI draft. Move nodes, connect ideas, search objects, and edit their properties on the canvas. |
| Understand a long document | Ask about the whole document or a selected passage, summarize it, and keep asking follow-up questions under **Ask a question**. |
| Improve a draft without losing control | Compare original and suggested passages in **Changes**, inspect the full comparison, then accept the entire suggestion, reject it, or continue the conversation. |
| Give AI useful project context | Explicitly select up to 12 reference or source files from a local folder. Use the same selected context for writing and diagram assistance. |
| Keep your existing file workflow | Open Markdown files and folders, paste images into a sibling `images/` folder, and open relative attachments in their default apps. |

![ProseMap v0.22.5: a folder and the outline, Markdown source and the finished page of a made-up launch plan](website/assets/screenshots/workspace-en.webp)

## Give the idea a shape

Write an architecture note and draw its relationships in the same place. The diagram editor keeps **Canvas**, **Templates**, **AI assist**, and **Source** together. Flowcharts, sequence diagrams, state diagrams, class diagrams, ER models, mind maps, and Gantt plans have visual editing support.

![The diagram editor with shapes arranged by hand, a selected decision and its properties](website/assets/screenshots/canvas-en.webp)

The diagram stays Mermaid source inside your Markdown. Manual canvas positions belong to the current editing session; rendered previews use automatic layout. See [canvas controls and limits](docs/guide.md#canvas-controls).

**Try it:** download the [small launch-plan example](website/assets/launch-plan.md), or explore the [traveling exhibition handbook](examples/traveling-exhibition.zh-CN.md) with eleven editable diagrams. Both are fictional projects made for learning and demonstration.

## Read it. Then ask it.

Open **AI assistant → Ask a question** to summarize, clarify a passage, or ask what to do next. Follow-ups use the current document and the ongoing conversation. Answers stay in the document session; choose **Edit document** when you want a proposed change.

![Questions about the example plan beside it, with a synthetic answer and a follow-up field](website/assets/screenshots/questions-en.webp)

## Make every change a choice

Ask for clearer wording, a continuation, a summary, or a custom edit. Read the draft as it streams, then compare the finished suggestion with the original. Accepting applies the complete suggestion; you can reject it or refine it through conversation first.

![Changes view showing original passages and synthetic AI suggestions before acceptance](website/assets/screenshots/review-en.webp)

The shared writing image shows two real v0.22.5 sessions editing a synthetic document. The other screenshots show the v0.22.5 production frontend with synthetic documents and model replies. Native file operations are simulated for capture; these images do not establish installed desktop acceptance.

## Start writing

1. **Install a desktop preview** from the table below, or build from source.
2. **Create or open a document.** Choose **File → New document**, **Open file** or **Open folder**. Local editing, split preview and Mermaid rendering work without an AI connection.
3. **Connect a model when you want help.** In Settings, add an OpenAI-compatible Chat Completions or Anthropic Messages connection. Save multiple profiles and switch while you work.

| Desktop platform | v0.22.5 downloads |
| --- | --- |
| Windows 10/11 x64 | [EXE installer](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.22.5/ProseMap-Windows-x64-v0.22.5-setup.exe) · [MSI installer](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.22.5/ProseMap-Windows-x64-v0.22.5.msi). Unsigned preview packages. |
| Linux x64 | [AppImage](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.22.5/ProseMap-Linux-x64-v0.22.5.AppImage) · [DEB package](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.22.5/ProseMap-Linux-x64-v0.22.5.deb). Native Linux runtime acceptance is pending. |
| macOS · Apple Silicon and Intel | [Download the universal preview DMG](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.22.5/ProseMap-macOS-Preview-universal-v0.22.5.dmg). **ProseMap Preview** uses an ad-hoc signature without Apple notarization. Model credentials last until you quit. [Installation guide](docs/guide.md#macos). |

**Hosting shared writing?** The Windows x64 and Linux x64 server archives include Node and the browser editor. Extract the archive, set the service address and run the included launcher. [Server v0.20.0 downloads and checksums](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/server-v0.20.0) · [Server setup](docs/server/README.md).

The app starts in Simplified Chinese on a Chinese system and in English on any other. **Settings → General** changes the language and the light or dark appearance without changing your document. Checksums are attached to the [release](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/v0.22.5). Mobile apps are not implemented.

## Your files. Your model. Your decision.

- **Ordinary local files.** Markdown and relative image references remain portable. Local editing, preview, and Mermaid rendering work offline.
- **AI is optional.** When invoked, your chosen document scope, instructions, selected references, and relevant conversation go to your configured model provider, without the data of embedded images. Selecting a folder does not send the whole repository.
- **Credentials use the OS store.** Production builds use macOS Keychain, Windows Credential Manager, or Linux Secret Service. Development builds use session-only credentials.
- **Context is explicit.** Reference selection is bounded and shown in the UI. Filters do not detect secrets embedded in source code; review files before sending them.

Model usage, including conversation compression, may incur provider charges. See the [AI and project-context guide](docs/guide.md#project-context-and-conversations) and [security model](docs/guide.md#security-model) for limits and endpoint behavior.

## Current release

Press `Cmd/Ctrl+N` or right-click empty space in the **Local files** list and choose **New document**. The first save suggests the open workspace folder. Use **File → Save as** (`Cmd/Ctrl+Shift+S`) to make a copy and keep working in it. [What v0.22 changed](docs/releases/v0.22.0.md) · [v0.22.5 fixes and verification limits](docs/releases/v0.22.5.md) · [20-writer performance measurements](docs/releases/v0.18.2.md).

## Develop locally

Requires Node.js **22.13+**, Rust stable, and your platform's native build dependencies.

```bash
npm ci
npm run desktop:dev
```

The development app keeps model settings in memory for the session. ProseMap embeds React, CodeMirror, and Mermaid in a Tauri 2 shell; the public product page is a separate static introduction.

[Development prerequisites](docs/guide.md#local-development) · [Build instructions](docs/guide.md#build) · [Validation commands](docs/guide.md#validation) · [GitHub Pages maintenance](docs/github-pages.md)

## License

[MIT](LICENSE). Make something clear.
