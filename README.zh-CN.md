# ProseMap

[English](README.md) | **简体中文**

### 把想法写清楚，把结构画明白。

**本地优先的 Markdown 与 Mermaid 桌面工作区。** 你可以独自写，也可以邀请同事一起改稿，把想法画成可编辑的图，并逐项审阅 AI 的修改建议。

[浏览产品页](https://kobe8bryant24lakers.github.io/prosemap/zh/) · [下载 v0.20.0](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/v0.20.0) · [使用指南（英文）](docs/guide.md)

## 一起写同一段 Markdown

在桌面版选择 **共享 → 共享此文档**。在同一个窗口选 **本机开房（局域网）**，确认信任当前网络后开房，也可以切到 **远程服务器** 使用已有服务。把编辑或只读邀请发给同事，对方可以用浏览器打开，或在 ProseMap 中选择 **共享 → 加入共享文档**。房间成员点 **导出 ZIP** 即可把 Markdown、粘贴的图片和共享附件一起带走，离线打开。

两人可以同时改同一段话，看到彼此的光标和实时预览。断线时保持窗口打开，重连后会合并待同步的修改。原稿保存在本机。悬停光标可看到对方填写的姓名。写作时可粘贴截图或上传附件，只读成员也可点击正文里的图片或 PDF 查看。你们还能一起改 Mermaid 图，在桌面端预览并应用针对所选段落的 AI 建议。[共享写作与服务配置](docs/collaboration.zh-CN.md)。

![两个会话在线编辑一份虚构的发布计划，左侧可见同事的选区，右侧同步预览](website/assets/screenshots/shared-writing-zh-CN.webp)

## 一份文档，让思路自在展开

| 你想做的事 | ProseMap 如何帮你 |
| --- | --- |
| 把想法写下来 | Markdown 实时预览、大纲导航、格式快捷键、代码高亮与代码块格式化。需要安静思考时，切入专注写作或专注阅读。 |
| 把复杂关系讲清楚 | 从模板、源码或 AI 草稿开始画 Mermaid 图。拖动节点、连接关系、查找对象，在属性面板里调整细节。 |
| 读懂一篇长文 | 在**文档问答**中总结全文、解释选中段落，并继续追问。 |
| 改好文章，也保留掌控感 | 在**只看改动**中逐段比较原文与建议，按需打开全文对照，然后接受整份建议、拒绝或继续对话。 |
| 让 AI 理解项目背景 | 从本地文件夹明确选择最多 12 个参考或源码文件，让写作与绘图助手使用同一份参考上下文。 |
| 沿用自己的文件工作流 | 打开 Markdown 文件或文件夹，将粘贴图片保存在文档旁的 `images/` 目录，用系统默认应用打开相对路径附件。 |

![ProseMap v0.20.0 中文界面：虚构发布计划的 Markdown 源码与实时预览](website/assets/screenshots/workspace-zh-CN.webp)

## 让结构一眼可见

架构说明写在这里，关系图也画在这里。Mermaid 工作台把**画布、模板、AI 辅助、源码**放在一起，支持流程图、时序图、状态图、类图、ER 图、思维导图与甘特图的可视化编辑。

![Mermaid 工作台：选中决策节点并在右侧调整属性](website/assets/screenshots/canvas-zh-CN.webp)

图表仍是 Markdown 里的 Mermaid 源码。手动布局属于当前画布会话，重新从源码渲染时使用自动布局。详见[画布操作与限制](docs/guide.md#canvas-controls)。

**马上试试：**下载[简短发布计划](website/assets/launch-plan.zh-CN.md)，或打开包含十一种可编辑图表的[巡展交接手册](examples/traveling-exhibition.zh-CN.md)。两者均为学习与演示使用的虚构项目。

## 读到哪里，问到哪里

打开 **AI 助手 → 文档问答**，总结重点、解释段落，或问问下一步该做什么。追问会结合当前文档与本次对话。回答留在当前文档会话中；需要修改时，再切换到**编辑文档**。

![文档旁的 AI 问答：虚构计划的示例回答与继续追问输入框](website/assets/screenshots/questions-zh-CN.webp)

## 每一次修改，都由你决定

润色、续写、总结，或给出自己的具体要求。先看流式草稿，完成后再逐段对照。接受会应用整份建议，也可以拒绝，或继续聊到满意为止。

![只看改动：原文与虚构 AI 建议逐段对照，接受前由你审阅](website/assets/screenshots/review-zh-CN.webp)

共享写作截图来自 v0.20.0 的两个真实协作会话，使用虚构文档。其他截图来自 v0.20.0 生产前端，文档和模型回答均为虚构示例。截图中的桌面文件操作使用模拟接口，不代表已安装桌面应用的完整验收。

## 从已有的文件开始

1. **安装桌面预览版**，或按指南从源码构建。
2. **打开 Markdown 文件或文件夹。** 使用 **文件 → 打开文件** 或 **文件 → 打开文件夹**，再试试分栏预览、专注模式和 Mermaid 图表。本地编辑与渲染无需配置 AI。
3. **需要帮手时，再连接模型。** 在设置中添加 OpenAI 兼容 Chat Completions 或 Anthropic Messages 连接，可保存多组配置并随时切换。

| 桌面平台 | v0.20.0 客户端下载 |
| --- | --- |
| Windows 10/11 x64 | [EXE 安装包](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.20.0/ProseMap-Windows-x64-v0.20.0-setup.exe) · [MSI 安装包](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.20.0/ProseMap-Windows-x64-v0.20.0.msi)。当前为未签名预览包。 |
| Linux x64 | [AppImage](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.20.0/ProseMap-Linux-x64-v0.20.0.AppImage) · [DEB 安装包](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.20.0/ProseMap-Linux-x64-v0.20.0.deb)。原生 Linux 运行验收尚未完成。 |
| macOS · Apple Silicon 和 Intel | [下载通用预览版 DMG](https://github.com/kobe8bryant24lakers/prosemap/releases/download/v0.20.0/ProseMap-macOS-Preview-universal-v0.20.0.dmg)。**ProseMap Preview** 使用临时签名，未经 Apple 公证。模型密钥仅在本次运行有效。[安装说明](docs/guide.md#macos)。 |

**自己托管共享写作服务**可下载 Windows x64 或 Linux x64 的独立服务端，内含 Node 和浏览器编辑器。解压、填写服务地址，运行包内启动脚本即可。[服务端 v0.20.0 下载与校验文件](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/server-v0.20.0) · [服务端部署指南](docs/server/README.zh-CN.md)。

应用默认英文，点击 **EN / 中文** 可即时切换简体中文，不会改动文档内容。[版本页面](https://github.com/kobe8bryant24lakers/prosemap/releases/tag/v0.20.0)附有校验文件。移动端尚未实现。

## 文件在本地，模型由你选，修改由你定

- **普通文件，方便带走。** Markdown 与相对图片链接保持可迁移，本地编辑、预览与 Mermaid 渲染可离线使用。
- **按需使用 AI。** 主动调用时，选定文档范围、指令、参考文件和相关对话会发送给你配置的服务商。选择文件夹不会发送整个代码仓。
- **凭据使用系统存储。** 正式构建使用 macOS Keychain、Windows Credential Manager 或 Linux Secret Service；开发构建仅在当前会话内保留凭据。
- **参考上下文明示。** 文件选择有数量与大小限制，发送内容会在界面中体现。筛选器不会识别源码中嵌入的密钥，请检查选中的文件。

模型服务商可能对请求计费，对话压缩也可能产生额外请求。详见 [AI 与项目上下文](docs/guide.md#project-context-and-conversations)以及[安全模型](docs/guide.md#security-model)。

## 当前版本

顶栏把文件和共享操作收进 **文件** 与 **共享** 菜单，视图栏可打开本地文件、大纲和 AI 助手。较宽的 Mermaid 图表保持可读字号，可拖动或全屏查看其余部分。界面统一了字重、圆角和配色，共享会话顶栏会把操作换行，不再挤压标题。本版运行了浏览器和协议测试，CI 还启动了从发布分支构建的 Windows MSI，检查共享、邀请和房间恢复；macOS 和 Linux 安装包未启动，v0.19.2 中已失败的时序图画布测试仍然失败。[v0.20.0 验证范围](docs/releases/v0.20.0.md) · [20 人协作性能实测](docs/releases/v0.18.2.md)。

## 本地开发

需要 Node.js **22.13+**、Rust stable 以及对应平台的原生构建依赖。

```bash
npm ci
npm run desktop:dev
```

开发应用仅在当前进程内保存模型设置。ProseMap 使用 Tauri 2 承载 React、CodeMirror 与 Mermaid；公开产品页是独立的静态介绍网站。

[开发环境](docs/guide.md#local-development) · [构建说明](docs/guide.md#build) · [验证命令](docs/guide.md#validation) · [GitHub Pages 维护](docs/github-pages.md)

## 许可证

[MIT](LICENSE)。把值得分享的想法，讲清楚。
