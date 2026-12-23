# Chart Redesign Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give ProseMap the Chart look in light and dark, a window that leaves more room for the text, and fixes for the rough spots the review found.

**Architecture:** Colour moves into two token blocks first, so every later step inherits both themes. The window is then rebuilt around the existing editor, preview and native commands. Pure logic (theme, tree, route, split, matches, palette) goes in small `lib/` modules with unit tests; Playwright covers behaviour in Chromium and WebKit.

**Tech Stack:** React 19, CodeMirror 6, Mermaid 11, CSS, Tauri 2 (Rust), node:test, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-22-chart-redesign-design.md](../specs/2026-12-22-chart-redesign-design.md)

## Global Constraints

- No remote fonts, images or scripts. Both content security policies stay as they are.
- Chinese and English are equal: every new string goes in `lib/translations.ts`. macOS 11+, Windows 10+ and Linux keep working.
- The look never changes Markdown or Mermaid source.
- Text contrast at least 4.5:1. Diagram shapes, checkboxes, focus and selection outlines at least 3:1.
- Sizes: top bar 50px, format bar 42px, AI panel 340px, text area starts at 96px or less at 1440×900. Prose 720px, wide blocks 1040px. Breakpoints 1100, 1000, 820 and 560px.
- Diagrams: spacing 26/28, padding 6, labels wrap at 120px, labels never below 10px.
- Font weights 400, 500, 600 or 700. Corners use the `--radius-*` tokens.
- No test is skipped or weakened. The 21 sequence diagram cases that fail on `main` may stay failing; nothing else may.
- Never edit repository files while a Playwright run is active.
- Commits use the GitHub noreply identity and the attribution trailer. No local paths, private links or real data.

## Review Focus

1. **Save chosen in the unsaved-changes dialog, then the file picker is cancelled or the write fails:** the document and its edits must stay. Task 7.
2. **Theme changed while a diagram is drawing or the diagram editor holds a draft:** no mixed colours and no lost draft. Task 1.
3. **An invalid or zero-length regular expression in Find:** a message or a zero count, never a frozen window. Task 5.
4. **A folder with 2,000 files, very long names or deep nesting:** the tree stays quick and names stay readable. Task 3.
5. **Documents with no headings, or levels that skip (H1 to H4):** the route still draws and marks the right section. Task 3.

## Files

| File | Responsibility |
| --- | --- |
| `app/globals.css` | Token blocks, window, preview |
| `components/*.css` | One sheet per panel, tokens only |
| `lib/theme.ts`, `lib/use-theme.ts` | Appearance choice and the resolved theme |
| `lib/desktop-window.ts` | Native theme, full screen, Mac detection |
| `lib/mermaid-palette.ts`, `lib/mermaid-svg.ts` | Diagram colours; finishing a rendered SVG |
| `lib/shortcuts.ts`, `lib/split-ratio.ts` | Key labels; divider position |
| `lib/file-tree.ts`, `lib/document-outline.ts` | Folder tree; outline route |
| `lib/search-matches.ts`, `lib/editor-search-panel.ts` | Match count; find bar |
| `components/TopBar.tsx`, `SplitDivider.tsx`, `Sidebar.tsx`, `FileTree.tsx` | Window parts taken out of `app/page.tsx` |
| `components/SaveChangesDialog.tsx`, `ModelSettings.tsx` | Unsaved changes; the AI models tab |

---

### Task 1: Colours, dark theme and Appearance

**Files:**
- Create: `lib/theme.ts`, `lib/use-theme.ts`, `lib/desktop-window.ts`, `lib/mermaid-palette.ts`, `tests/theme.test.mjs`, `tests/mermaid-palette.test.mjs`, `tests/e2e/chart-theme.spec.ts`
- Modify: every stylesheet, `lib/mermaid-runtime.ts`, `lib/markdown-editor-commands.ts`, `components/MermaidDiagram.tsx`, `components/SettingsModal.tsx`, `components/SharedEditor.tsx`, `app/page.tsx`, `desktop/main.tsx`, `desktop/index.html`, `src-tauri/capabilities/default.json`
- Test: `tests/design-tokens.test.mjs` (rewritten), `tests/e2e/visual-polish.spec.ts` and `canvas-feature-details.spec.ts` (colour values)

**Interfaces — produces:**

```ts
// lib/theme.ts
export type Theme = 'light' | 'dark';
export type ThemeChoice = 'system' | Theme;
export const THEME_STORAGE_KEY = 'prosemap.theme';
export function themeChoice(): ThemeChoice;
export function setThemeChoice(next: ThemeChoice): void; // saves, sets data-theme, notifies
export function resolvedTheme(): Theme;
export function subscribeTheme(listener: () => void): () => void; // choice and system changes
// lib/use-theme.ts
export function useTheme(): Theme;
export function useThemeChoice(): ThemeChoice;
// lib/desktop-window.ts
export async function setNativeTheme(choice: ThemeChoice): Promise<void>; // no-op in a browser
// lib/mermaid-palette.ts
export const diagramPalettes: Record<Theme, Record<string, string>>; // keyed by token name
export function mermaidThemeVariables(theme: Theme): Record<string, string | boolean>;
export function diagramSetsColours(source: string): boolean; // style, classDef, linkStyle, init or theme config
// lib/mermaid-runtime.ts
export async function renderMermaid(id: string, source: string, theme: Theme): Promise<RenderResult>;
// lib/markdown-editor-commands.ts
export function editorTheme(theme: Theme): Extension;
```

Token names used from here on: surfaces `--page --bar --side --well --tint --raised --scrim`; text `--ink --body --muted --faint`; lines `--line --line-strong`; accent `--accent --accent-hover --accent-soft --accent-line --on-accent`; `--primary --primary-hover --on-primary`; AI `--ai --ai-soft --ai-line --on-ai`; sand `--sand --sand-strong --sand-line --sand-ink`; diagrams `--step --step-line --edge`; state `--danger --danger-soft --danger-line --on-danger --success`; `--diff-add --diff-add-ink --diff-remove --diff-remove-ink`; `--code --tok-*`; `--selection`. Values come from the spec's table; the rest are chosen to pass the contrast test. The old `--white`, `--paper*`, `--muted-light`, `--green*`, `--mint`, `--red*` and `--amber` are gone.

- [ ] **Step 1: Write the failing token tests.** In `tests/design-tokens.test.mjs`, keep the weight, radius and select tests and add:
  - `no stylesheet writes a colour outside the token blocks`: no `#hex`, `rgb(`, `hsl(`, `white` or `black` in any sheet, `app/`, `components/` or `lib/`, except the blocks and `lib/mermaid-palette.ts`.
  - `both dark blocks are identical, and dark defines every light colour`.
  - `text and outlines keep their contrast in both themes`: a list of pairs at 4.5 and at 3.
  - `every token used is defined`.
- [ ] **Step 2: Write the failing unit tests.** `theme.test.mjs`: default is `system`; a saved choice wins; an invalid value or unavailable storage falls back to `system`; `data-theme` is absent for `system`; subscribers hear a choice and a system change. `mermaid-palette.test.mjs`: every palette value equals its CSS token; mind map scales are set in both themes; `diagramSetsColours` is true for `style A fill:#f9f`, `classDef x fill:#f9f`, `linkStyle 0 stroke:#f00`, `%%{init: {'theme':'forest'}}%%` and false for a plain diagram or a node named `style guide`.
- [ ] **Step 3: Run `npm run test:mermaid`.** Expected: the new tests fail, the rest pass.
- [ ] **Step 4: Implement.** Dark is written twice: `@media (prefers-color-scheme: dark) { :root:not([data-theme="light"]) {…} }` and `:root[data-theme="dark"] {…}`. `renderMermaid` runs renders through one queue and calls `initialize` when the theme changes, so a render never sees half a palette. `MermaidDiagram` renders with `light` on a light card when `diagramSetsColours` is true. The editor uses `theme="none"` plus `editorTheme`; `SharedEditor` holds it in a `Compartment`. Add `core:window:allow-set-theme`. Settings gains Appearance above the language field.
- [ ] **Step 5: Run `npm run test:mermaid && npm run lint && npm run typecheck`.** Expected: pass.
- [ ] **Step 6: Write `chart-theme.spec.ts`:** follows the system setting (page `rgb(19, 38, 48)` in dark, `rgb(255, 255, 255)` in light); Dark chosen in Settings applies at once and survives a reload on a light system; a diagram's step is `rgb(27, 60, 75)` after switching to dark; a diagram with `style A fill:#ffffcc` keeps a white card in dark; switching theme three times while a diagram draws ends in one palette; switching theme with an unapplied diagram draft keeps the draft.
- [ ] **Step 7: Run that spec, `visual-polish` and `canvas-feature-details` in both browsers, then the full suite.** Expected: only the 21 known failures.
- [ ] **Step 8: Look at** the main window, diagram editor, settings and review dialog in light and dark, Chinese and English. Commit `Give the interface and diagrams one palette in light and dark`.

### Task 2: Window, format bar and divider

**Files:**
- Create: `components/TopBar.tsx`, `components/SplitDivider.tsx`, `lib/shortcuts.ts`, `lib/split-ratio.ts`, `tests/shortcuts.test.mjs`, `tests/split-ratio.test.mjs`, `tests/e2e/chart-layout.spec.ts`
- Modify: `app/page.tsx`, `app/globals.css`, `components/HeaderMenu.tsx`, `components/MarkdownFormattingToolbar.tsx`, `components/SharedEditor.tsx`, `lib/i18n.ts`, `lib/desktop-window.ts`, `src-tauri/tauri.macos.conf.json`, `src-tauri/tauri.dev.conf.json`, `src-tauri/capabilities/default.json`, `tests/e2e/helpers.ts`
- Remove: `tests/e2e/workspace-layout.spec.ts` and `visual-polish.spec.ts`, once each guarantee has a home in `chart-layout.spec.ts`

**Interfaces — produces:**

```ts
// lib/shortcuts.ts
export function isApplePlatform(): boolean;
export function shortcut(keys: string): string; // 'Mod+Shift+S' -> '⇧⌘S' or 'Ctrl+Shift+S'
// lib/split-ratio.ts
export const MIN_PANE_WIDTH = 320;
export function clampSplitRatio(ratio: number, width: number): number; // 0.5 when width < 640
export function savedSplitRatio(): number;
export function saveSplitRatio(ratio: number): void;
// components/HeaderMenu.tsx: adds align?: 'start' | 'end', iconOnly?: boolean, and className? on items
// lib/desktop-window.ts
export function isMacDesktop(): boolean;
export function watchFullscreen(listener: (fullscreen: boolean) => void): () => void;
// tests/e2e/helpers.ts
export async function setLanguage(page: Page, locale: 'en' | 'zh-CN'): Promise<void>; // through Settings
export async function formatAction(page: Page, name: string): Promise<void>; // bar, or More when folded
export async function setView(page: Page, view: 'write' | 'split' | 'read'): Promise<void>;
```

Names: views are 编辑/Write, 双栏/Split, 阅读/Read inside the group 文档布局. The sidebar button is 侧边栏/Sidebar, More is 更多格式/More formatting. 文件, 保存, 共享, 设置, AI 文字助手, 专注写作 and 专注阅读 keep their names.

- [ ] **Step 1: Write failing unit tests.** `shortcut` for Apple and other platforms. `clampSplitRatio(0.1, 1000)` is `0.32`, `(0.9, 1000)` is `0.68`, `(0.3, 500)` is `0.5`, and `NaN` is `0.5`; saved values survive bad data and missing storage. `i18n.test.mjs`: with nothing saved, `zh-CN`, `zh-TW` and `zh` systems start in Chinese and others in English; a saved choice wins and nothing is saved until the user chooses.
- [ ] **Step 2: Run them.** Expected: fail. **Then implement the two modules and first-launch language, and run again.** Expected: pass.
- [ ] **Step 3: Write `chart-layout.spec.ts`:** `.editor-surface` starts at 96px or less at 1440×900. Its top does not change between caret-in-prose and caret-in-diagram, in both languages, at 900, 1180, 1440 and 1920px. At 900×600 no two top bar controls overlap and the name is at least 96px wide. Every action in the spec's table has one visible entry per view, or sits in More. The divider moves by drag and by arrow keys, resets on double-click, survives a reload and never leaves a pane under 320px at 1440px. Save shows while the document is not on disk and gives way to Saved. A saved document's name is read-only; an unsaved one is editable. The File and Share menu keyboard tests, forced-colours test and drawn-select tests move here unchanged in intent.
- [ ] **Step 4: Run it.** Expected: fail.
- [ ] **Step 5: Implement.** The top bar is a three-column grid (`1fr auto 1fr`). The format bar is a container with three groups (text, lists, insert); container queries hide groups in the order insert, lists, text, and show the same items in More. Indent, outdent and format code are always in More. Panes are a flex row sized by `--split`. Counts sit in `.statusbar`, now a corner label. Titles, logo and pane headers go.
- [ ] **Step 6: Mac title bar.** In both configs: `"titleBarStyle": "Overlay"`, `"hiddenTitle": true`, `"trafficLightPosition": { "x": 20, "y": 25 }`. Add `core:window:allow-start-dragging`, `allow-internal-toggle-maximize` and `allow-is-fullscreen`. The bar and its empty zones carry `data-tauri-drag-region`. `.app-shell[data-window-buttons]` adds the 70px gap and is absent in full screen, on other systems and in a browser.
- [ ] **Step 7: Move the test helpers.** `savedSource` uses the save shortcut, because Save is hidden on a clean document. Replace direct language, view and format clicks with the helpers. Change no assertion except renamed labels.
- [ ] **Step 8: Run unit, lint, types, then the full browser suite.** Expected: only the known failures. Look at 1440×900, 900×600 and 390×844 in both languages and themes. Commit `Give the text more room with one top bar and one format bar`.

### Task 3: Sidebar

**Files:**
- Create: `components/Sidebar.tsx`, `components/FileTree.tsx`, `lib/file-tree.ts`, `tests/file-tree.test.mjs`, `tests/e2e/sidebar.spec.ts`
- Modify: `components/DocumentOutline.tsx`, `lib/document-outline.ts`, `lib/local-desktop.ts`, `app/page.tsx`, `app/globals.css`, `components/SharedEditor.tsx`, `src-tauri/src/files.rs`, `src-tauri/src/lib.rs`
- Remove: `components/FileExplorer.tsx`

**Interfaces — produces:**

```ts
// lib/file-tree.ts
export type FileTreeNode =
  | { kind: 'folder'; name: string; path: string; children: FileTreeNode[] }
  | { kind: 'file'; name: string; entry: LocalFileEntry }; // name without .md
export function buildFileTree(files: LocalFileEntry[]): FileTreeNode[]; // folders first, case-insensitive
export function folderAncestors(relativePath: string): string[]; // '/' or '\' paths
export function initiallyExpanded(files: LocalFileEntry[], activePath: string | null): Set<string>; // all when <= 40 files
export function matchingFiles(files: LocalFileEntry[], query: string): LocalFileEntry[];
// lib/document-outline.ts
export type RouteStop = { heading: OutlineHeading; depth: number; state: 'passed' | 'current' | 'ahead' };
export function outlineRoute(headings: OutlineHeading[], activeId: string | null, collapsed: ReadonlySet<string>): RouteStop[];
// lib/local-desktop.ts
export async function refreshMarkdownFolder(root: string): Promise<LocalWorkspace>;
```

```rust
#[tauri::command]
pub fn refresh_markdown_folder(root: String, state: State<'_, FileAccessState>) -> Result<LocalWorkspace, String>
// Err("该路径尚未通过系统选择器授权") unless root itself was authorised as a folder.
```

- [ ] **Step 1: Write failing unit tests.** Tree order and nesting; Windows separators; `a.md` and `a.markdown` side by side show `a` and `a.markdown`; 2,000 files build in under 50ms; ancestors of the open file are expanded; 41 files start collapsed. `outlineRoute`: states before, at and after the active heading; a collapsed parent of the active heading becomes `current`; H1 to H4 gives depth 1, not 3; no headings gives `[]`. Rust: an authorised root rescans and sees an added and a removed file; a sibling folder, a file and a subfolder of an authorised root are refused.
- [ ] **Step 2: Run `npm run test:mermaid` and `cargo test --lib files`.** Expected: fail. **Implement, run again.** Expected: pass.
- [ ] **Step 3: Write `sidebar.spec.ts`:** files in a folder three levels deep show their full names at the default width; opening a file elsewhere reveals it; Find lists matches with their folder and Escape clears it; Refresh shows an added file, drops a removed one and keeps open folders open; right-click still offers New document; both sections collapse and scroll separately; the sidebar's state survives a reload; the outline marks the section in Write, Split and Read; a 60-character name is cut at the end with the full path in its tooltip.
- [ ] **Step 4: Implement.** Nested lists of buttons with `aria-expanded` and `aria-current`, not an ARIA tree. `#local-files` and `#document-outline` keep their ids and names. Each stop draws its own half-lines, so wrapped titles stay joined. The old `prosemap.outlineOpen` key is read once as the sidebar's first state.
- [ ] **Step 5: Update the file, outline, panel and focus specs; run the full suite.** Expected: only the known failures. Look at both languages and themes. Commit `Show files as a tree and the outline as a route in one sidebar`.

### Task 4: Preview and diagrams

**Files:**
- Create: `lib/mermaid-svg.ts`, `tests/e2e/reading.spec.ts`
- Modify: `components/MermaidDiagram.tsx`, `lib/mermaid-preview.ts`, `lib/mermaid-runtime.ts`, `app/globals.css`, `components/CodeBlock.tsx`, `lib/editor.ts`, `lib/localized-content.ts`

**Interfaces — produces:**

```ts
// lib/mermaid-svg.ts
export function finishMermaidSvg(root: ParentNode): void; // text alignment, decision diamonds, corners
// lib/mermaid-preview.ts
export const MERMAID_INLINE_MIN_FONT_PX = 10;
export function wheelZooms(event: { ctrlKey: boolean; metaKey: boolean }): boolean;
```

- [ ] **Step 1: Write `reading.spec.ts`:** a checklist item has no list marker and one drawn box. Scrolling over a diagram moves the preview and leaves zoom at 100%; `Control` + wheel zooms and leaves the scroll position. Sequence labels are centred in their boxes within 1px. The sample plan's diagram fits at 1440px with the sidebar open, labels 10px or more, in both languages; the welcome diagram does too. A twelve-step diagram shows the fade and the hint, and dragging reveals the rest. Edit and full screen are visible at rest; zoom and copy appear on focus without moving anything. A two-colour check: a decision is sand, a subroutine is not. In Read at 1440px paragraphs are at most 720px wide and tables at most 1040px, both centred.
- [ ] **Step 2: Run it.** Expected: fail in the ways the review found.
- [ ] **Step 3: Implement.** `finishMermaidSvg` runs on the sanitised fragment: copy `dominant-baseline` to `tspan`s; give four-point `.node` polygons without their own style the sand colours; set `rx` on node, cluster and actor rectangles. Pinch uses `wheel` with `ctrlKey` and WebKit's `gesturechange`. The welcome text gets a four-step diagram and the new control names.
- [ ] **Step 4: Update the wheel, layout and first-run tests; run the full suite.** Expected: only the known failures. Look at the complex fixture in both themes. Commit `Make the preview read as one page with its diagrams`.

### Task 5: Find and replace

**Files:**
- Create: `lib/search-matches.ts`, `lib/editor-search-panel.ts`, `tests/search-matches.test.mjs`, `tests/e2e/find-bar.spec.ts`
- Modify: `lib/markdown-editor-commands.ts`, `app/globals.css`

**Interfaces — produces:**

```ts
// lib/search-matches.ts
export const MATCH_LIMIT = 1000;
export function matchPosition(state: EditorState, query: SearchQuery, limit?: number): { current: number; total: number; capped: boolean };
// lib/editor-search-panel.ts
export function searchPanel(view: EditorView): Panel; // passed to search({ top: true, createPanel })
```

- [ ] **Step 1: Write failing unit tests:** 4 matches with the second selected is `{ current: 2, total: 4, capped: false }`; no selection on a match gives `current: 0`; 1,500 matches give `total: 1000, capped: true`; an invalid expression and `x*` on text without `x` return zero and finish within 200ms on 1 MB of text.
- [ ] **Step 2: Implement and run.** Expected: pass.
- [ ] **Step 3: Write `find-bar.spec.ts`:** the count follows typing, Enter, Shift+Enter and edits; no match says 没有匹配项; an invalid expression marks the field and disables Replace; whole words, case and expression toggles expose `aria-pressed`; Replace all is one undo step; Escape closes and returns to the editor; Enter during Chinese composition does not search; controls stay inside the pane at 900×600; the shared read-only editor offers find without replace.
- [ ] **Step 4: Implement, run the specs that search, then commit** `Give find and replace a proper bar with a match count`.

### Task 6: AI panel

**Files:**
- Create: `tests/e2e/assistant-panel.spec.ts`
- Modify: `components/AssistantPanel.tsx`, `DocumentQuestions.tsx`, `AiConversation.tsx`, `AiContextPanel.tsx` and their sheets, `app/page.tsx`, `tests/e2e/helpers.ts`

**Interfaces — produces:** `assistantAction` starts as `'custom'`, meaning no quick action. `AssistantPanel` gains `wholeDocument: boolean` and `onWholeDocumentChange(next: boolean): void`. Each action keeps its own draft text, as today. Helper `chooseAction(page, action)` toggles a quick action; `'custom'` clears it.

- [ ] **Step 1: Write `assistant-panel.spec.ts`:** opens with nothing selected and Suggest disabled; typing enables it and the request uses the custom prompt; choosing Polish enables it with an empty box, choosing it again restores the typed text; the scope line names the selection and its length and can be switched to the whole document; the model picker appears only here; the reference list opens from its button with its count; without a model the composer is a connect button; at 900×600 the text box and Suggest are fully in view; in Split below 1100px the panel floats over the preview and the editor keeps its width.
- [ ] **Step 2: Implement.** Conversation scrolls; quick actions, composer and note stay at the bottom. `.compose-context`, `#ai-instruction`, `.ai-conversation` and `.assistant-context-files` keep their hooks.
- [ ] **Step 3: Update assistant, question, context and compaction specs through the helper; run the full suite.** Expected: only the known failures. Commit `Gather the AI controls in one conversation panel`.

### Task 7: Dialogs

**Files:**
- Create: `components/SaveChangesDialog.tsx`, `components/ModelSettings.tsx`, `tests/e2e/save-changes.spec.ts`, `tests/e2e/settings.spec.ts`
- Modify: `components/SettingsModal.tsx`, `ConfirmDialog.tsx`, `DiffModal.tsx`, `DesktopHostForm.tsx`, `Collaboration.css`, `app/page.tsx`, `app/globals.css`

**Interfaces — produces:** `type SaveChoice = 'save' | 'discard' | 'cancel'`; in `app/page.tsx`, `resolveUnsaved(leaving: 'new' | 'open' | 'close'): Promise<boolean>`, true when it is safe to continue. `SettingsModal` gains `initialTab: 'general' | 'models' | 'sharing'`.

- [ ] **Step 1: Write `save-changes.spec.ts`:** for New, Open, a tree file and window close: Save writes then continues; Don't save continues; Cancel and Escape stay; a cancelled picker and a failed write stay with edits and the reason; an edit made during the write stays unsaved and stops the replacement; a diagram draft or unsynced shared change offers today's two choices; hosting still warns. `settings.spec.ts`: opens on AI models with no model, General otherwise; General has no Save; arrow keys move between tabs; an unsaved model form survives a tab change.
- [ ] **Step 2: Implement.** Dialog backdrops use `--scrim` without blur. Error toasts last 8,000ms.
- [ ] **Step 3: Update specs that click 放弃并… ; run the full and sharing suites.** Commit `Offer to save before leaving a document, and sort Settings into tabs`.

### Task 8: Diagram editor and shared sessions

**Files:** Modify `components/MermaidWorkbench.tsx`, `MermaidCanvasEditor.tsx`, `MermaidWorkbench.css`, `SharedWorkspace.tsx`, `SharedEditor.tsx`, `Collaboration.css`, `lib/translations.ts`. Create `tests/e2e/diagram-editor-look.spec.ts`.

- [ ] **Step 1: Write the spec:** at 1440px both toolbar rows are one line in both languages; directions keep their names without visible text; English counts read `1 node`, `4 nodes`, `1 edge`; property buttons share column edges; steps, decisions and edges use the token colours in both themes. In `tests/collaboration-browser.mjs`, a guest on a dark system gets the dark page and can still switch language.
- [ ] **Step 2: Implement with CSS and markup only;** no change to canvas geometry or gestures.
- [ ] **Step 3: Run every canvas spec, the full suite and `npm run test:collab`.** Expected: only the known failures. Commit `Bring the diagram editor and shared sessions into the Chart look`.

### Task 9: App icon

- [ ] **Step 1:** In `assets/prosemap-icon.svg`: background `#0a6388`, letter `#ffffff`, branches and stops `#f3cf6a`. Run `npx tauri icon assets/prosemap-icon.svg -o src-tauri/icons`.
- [ ] **Step 2:** Confirm the same set of files and sizes as before, look at 32px, 128px and the Mac icon, and commit alone as `Recolour the app icon to match`.

### Task 10: Documentation

- [ ] **Step 1:** Rewrite `DESIGN.md` for Chart. In `PRODUCT.md`, change the brand line and the views it names. Update control names in `README.md`, `README.zh-CN.md` and `docs/guide.md`, including first-launch language and diagram scrolling.
- [ ] **Step 2:** Search the docs for every removed name (`EN / 中文`, `view bar`, `视图栏`, `Editor only`, `Side by side`, `Manage models`) and commit `Describe the Chart interface in the docs`.

### Task 11: Final checks and pull request

- [ ] **Step 1:** `npm run build`, lint, types, unit, fixtures, sharing suite, `cargo test --lib` with and without `dev-credentials`, and the full browser suite. Record the numbers.
- [ ] **Step 2:** Build the Mac development app and check the title bar, dragging, double-click, full screen, dark mode, pinch and Refresh on synthetic files. Report anything that could not be checked.
- [ ] **Step 3:** Review the whole branch against the spec's 20 numbered items, then fix what it finds.
- [ ] **Step 4:** Inspect every outgoing commit, its author and the full diff for private details, as `AGENTS.md` requires. Look at every changed image.
- [ ] **Step 5:** Push `codex/ui-refresh` and open one pull request with a summary, test results and what was not checked.
