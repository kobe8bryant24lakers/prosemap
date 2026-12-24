# ProseMap

<!-- impeccable:product-schema 1 -->

## Platform

web

The application is a React interface in a Tauri desktop shell. The product
website is a static introduction on GitHub Pages, not a hosted editor.

## Users

Developers and technical writers working with Markdown and diagrams are the
inferred primary audience for the product introduction. This audience is based
on the repository's workflows; it is not a separately confirmed product strategy.

## Product Purpose

Keep writing, visual Mermaid editing, document questions and reviewable AI
suggestions in one local desktop workspace. The current introduction should
make those workflows clear and invite people to try the tool.

## Capabilities and Constraints

- Markdown files and pasted images remain in ordinary local folders.
- Write, Split, Read and focus views serve writing and reading, in light and dark.
- Mermaid has templates, a visual canvas, source editing and optional AI help.
- AI answers questions about the document, suggests text changes and uses explicitly selected references.
  Changes require acceptance; AI requests send content to the configured provider.
- OpenAI-compatible and Anthropic endpoints and multiple model profiles are supported.
- English and Simplified Chinese are available. A first launch follows the system's language.
- v0.22.5 is a desktop preview. Sharing creates a Markdown copy on an explicitly
  started desktop LAN host or standalone service. Members can export Markdown and shared attachments together as a ZIP. Writers can identify cursors by name, attach selected
  files, paste screenshots, edit Mermaid diagrams and review AI edits to a passage.
  Readers can view shared images, PDFs and UTF-8 text in the document. Desktop formats and remaining
  native acceptance cases are recorded in the release notes.
- The repository is MIT licensed. Model service usage is separate.

## Evidence on Hand

- Release notes for [v0.22.5](docs/releases/v0.22.5.md), [v0.22.4](docs/releases/v0.22.4.md), [v0.22.3](docs/releases/v0.22.3.md), [v0.22.2](docs/releases/v0.22.2.md), [v0.22.1](docs/releases/v0.22.1.md) and [v0.22.0](docs/releases/v0.22.0.md) record current behavior and validation limits.
- [User guide](docs/guide.md) describes workflows and detailed constraints.
- [Application design](DESIGN.md) records the interface, called Chart, in light and dark.
- Product screenshots use the actual frontend with explicitly synthetic documents
  and model responses. They do not establish installed desktop acceptance.

## Brand Commitments

Keep the ProseMap name and the Chart look: a white page, pale blue tools, sand for
decisions and magenta for AI.
Use concrete demonstrations, accurate download availability and plain language.
Do not invent testimonials, usage metrics or performance claims.
