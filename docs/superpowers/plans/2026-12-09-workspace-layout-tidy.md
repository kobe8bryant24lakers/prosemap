# Workspace Layout Tidy-up Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Give every main-window action one home, replace the rail and the crowded top bar with labeled controls, and keep preview diagram labels readable.

**Architecture:** This is mostly markup and CSS work in `app/page.tsx` and `app/globals.css`. It adds one small disclosure component (`components/HeaderMenu.tsx`) and one pure sizing helper in `lib/mermaid-preview.ts`, used by `components/MermaidDiagram.tsx`. Feature logic (save, open, share, assistant, workbench) is untouched. Only its entry points move.

**Tech Stack:** React 19, TypeScript, Vite, CodeMirror 6, Mermaid, lucide-react, Playwright (Chromium and WebKit), `node --test`.

**Spec:** `docs/superpowers/specs/2026-12-09-workspace-layout-tidy-design.md`

## Global Constraints

- Shortcuts unchanged: ⌘/Ctrl O open, ⌘/Ctrl S save, ⌘/Ctrl Shift S save as, ⌘/Ctrl Shift M Mermaid assistant.
- Every visible label goes through `t()`. Each new Chinese key gets an English entry in `lib/translations.ts`. English values must stay unique, because `lib/i18n.ts` builds a reverse map.
- An accessible name must contain its visible label.
- The shared-session workspace (`SharedWorkspace`, `SharedEditor`) and the Mermaid workbench are out of scope. Only the shared `MarkdownFormattingToolbar` icon change reaches them.
- Inline readable floor: smallest label **11 px**, capped at the diagram's natural width. Portrait diagrams and `fillPane` are excluded.
- One commit per task. Commits use the repository's noreply identity and end with the session's `Co-Authored-By` line.

## Review Focus

1. **Width and mode gaps.** At 1440, 1200, 900, 820, 560 and 390 px, in Split, Editor-only and Preview-only, a person should find exactly one diagram entry, one settings button and one Files button. Task 1 and Task 2 tests pin this.
2. **Focus after a menu action.** Cancelling the "discard changes and reload" confirmation opened from File should return focus to the File trigger, not to `<body>`. Pinned in Task 3.
3. **Escape inside an open popover** should close the popover only. It shouldn't trigger the window-level focus-mode Escape handling. Pinned in Task 3.
4. **A diagram in a hidden pane.** A document opened in Editor-only mode, then switched to Split, should still get readable diagram sizing. Pinned in Task 4.
5. **Save as while a save is in flight** should be visible and disabled when the File popover is open. Pinned in Task 3 through the existing `file-conflicts.spec.ts` assertions, rerouted through the helper.

---

### Task 1: One home for diagram, AI-rewrite and settings entries

**Files:**
- Modify: `app/page.tsx`, the preview header around `preview-tools`
- Modify: `components/MarkdownFormattingToolbar.tsx`
- Modify: `app/globals.css`, the `.compact-insert-diagram` and `.editor-ai-actions` responsive rules
- Test: `tests/e2e/workspace-layout.spec.ts` (new), `tests/e2e/ai-edit-scope.spec.ts`, `tests/e2e/assistant-instruction-drafts.spec.ts`

**Interfaces:**
- Produces: the visibility rule "the toolbar diagram button (`.compact-insert-diagram`) is displayed if and only if `.editor-ai-actions` is hidden". The action row hides at viewport ≤1200 px or editor container ≤475 px. The preview header's `.diagram-workbench-chip` and `.ai-chip` render only when `viewMode === 'preview'`.

- [ ] **Step 1: Write the failing test** `each action has one visible entry at every width` in `tests/e2e/workspace-layout.spec.ts`:
  - Use `launchDocument` from `helpers.ts`.
  - For widths `[1440, 1200, 900, 820, 560, 390]` × views `['左编辑右预览', '纯编辑', '纯预览']`, assert exactly one visible match for each of:
    - buttons named `/^(新建图表|编辑当前图表)$/`
    - buttons named `设置`
  - In `纯预览`, also assert one visible `AI 改写` button. In the other two views, assert zero.
  - Count visible elements with `locator.filter({ visible: true }).count()`.
- [ ] **Step 2: Run it and confirm it fails.** Run `npx playwright test tests/e2e/workspace-layout.spec.ts --project chromium --trace off`. Expected: FAIL. Two diagram entries are visible at 1440 Split (action row plus preview chip). There is no diagram entry at 900 Split. There are two settings buttons.
- [ ] **Step 3: Implement the visibility rules.**
  - Render `.diagram-workbench-chip` and `.ai-chip` only when `viewMode === 'preview'`.
  - Delete the `.diagram-ready` span. It is always `display: none`.
  - Move `{diagram}` in `MarkdownFormattingToolbar` out of `.format-options`, directly after it.
  - CSS:
    - `.format-actions .compact-insert-diagram` is `display: none` by default.
    - It is `display: grid` under `@media (max-width: 1200px)` and under `@container editor (max-width: 475px)`. In the latter it also gets `order: 1`, so it sits with undo, redo and search.
    - Remove the old `.view-editor`-only rule at ≤560 px.
  - The rail settings, `{}` and Workflow buttons are deleted in Task 2. For this task, give them `hidden` so the counts pass.
- [ ] **Step 4: Swap the icon.** The Format code block button uses `Brush` from lucide-react instead of `Sparkles`. Name and title are unchanged.
- [ ] **Step 5: Reroute the existing tests.**
  - `ai-edit-scope.spec.ts` and `assistant-instruction-drafts.spec.ts` open the custom action through **AI 助手** → the panel's `自定义指令` action, instead of `AI 改写`.
  - The `mermaid` entry uses the action-row button `智能绘图` instead of the rail's `Mermaid 智能绘图`.
- [ ] **Step 6: Run the tests and confirm they pass.** Run `npx playwright test tests/e2e/workspace-layout.spec.ts tests/e2e/ai-edit-scope.spec.ts tests/e2e/assistant-instruction-drafts.spec.ts tests/e2e/focus-workspace.spec.ts tests/e2e/workbench-validation-race.spec.ts --project chromium --trace off`. Expected: all pass.
- [ ] **Step 7: Commit:** "Give diagram, AI rewrite and settings actions one visible entry".

### Task 2: Remove the left rail

**Files:**
- Modify: `app/page.tsx`. Delete the `<nav className="rail">` block. In `.navigation-controls`, the files toggle shows `t('本地文件')` as its visible text.
- Modify: `app/globals.css`:
  - Every `grid-template-columns` that includes `var(--rail-width)` or a hard-coded `49px` / `51px` rail column, roughly ten rules at the base, 1200, 820 and 560 breakpoints.
  - `.view-controls` `padding-left: 67px` becomes `18px`.
  - The `.compact-files-toggle` `display: none`.
  - `.rail*` rules, and `.rail` in the focus-mode hide list.
- Test: `tests/e2e/workspace-layout.spec.ts`, `tests/e2e/workspace-panels.spec.ts`, `tests/e2e/document-interactions.spec.ts`, `tests/e2e/document-line-endings.spec.ts`, `tests/e2e/file-conflicts.spec.ts`

**Interfaces:**
- Consumes: Task 1's visibility rules.
- Produces: the Files button with accessible name and visible text `本地文件` / `Local files`, in `.view-controls .navigation-controls` at every width. The rail is gone.

- [ ] **Step 1: Extend the failing test.** In `each action has one visible entry at every width`, add:
  - exactly one visible `本地文件` button
  - zero `.rail` elements
  - `.preview-scroll` with no horizontal overflow (`scrollWidth - clientWidth === 0`)

  Run it and confirm it fails: two `本地文件` at 1440.
- [ ] **Step 2: Delete the rail and fix the grid and padding CSS.** Check computed geometry at each test width, not just the edited rule. `globals.css` repeats the 820 and 560 breakpoints further down, and later rules win.
- [ ] **Step 3: Reroute the rail clicks.**
  - `文档编辑` becomes the view-mode button `纯编辑` (`document-interactions` lines 65 and 85, `document-line-endings` line 26). Add a follow-up click on `.cm-content` where the old test relied on the editor taking focus.
  - `Mermaid 可视化画布` becomes the action-row `.mermaid-workbench-quick` button, selected by role and its current name (`file-conflicts` line 81, `document-interactions` line 45).
  - `workspace-panels.spec.ts` drops `.workspace > .rail` from its geometry selector, and its expected column lists lose the rail.
  - Search `tests/collaboration-browser.mjs` for `rail` and keep any shared CSS it relies on.
- [ ] **Step 4: Run the tests and confirm they pass.** Run `npx playwright test tests/e2e/workspace-layout.spec.ts tests/e2e/workspace-panels.spec.ts tests/e2e/document-interactions.spec.ts tests/e2e/document-line-endings.spec.ts tests/e2e/file-navigation.spec.ts tests/e2e/document-outline.spec.ts tests/e2e/fullscreen-dismiss-focus.spec.ts tests/e2e/focus-workspace.spec.ts tests/e2e/reading-layout.spec.ts --project chromium --trace off`. Expected: all pass.
- [ ] **Step 5: Commit:** "Replace the left rail with a labeled Files control".

### Task 3: File and Share disclosures in the top bar

**Files:**
- Create: `components/HeaderMenu.tsx`
- Modify: `app/page.tsx` (the top bar, plus removal of `reload-document` from `.view-utilities`), `app/globals.css`, `lib/translations.ts` (`"文件": "File"`)
- Modify: `tests/e2e/helpers.ts`, and every spec that clicks `打开文件`, `打开文件夹`, `另存为` or `重新载入`. That's about 20 files, listed by `grep -rln "打开文件\|另存为\|重新载入" tests/e2e`.
- Test: `tests/e2e/workspace-layout.spec.ts`

**Interfaces:**
- Produces:
  - `export type HeaderMenuItem = { id: string; label: string; icon: ReactNode; shortcut?: string; disabled?: boolean; onSelect: () => void }`
  - `export default function HeaderMenu(props: { label: string; icon: ReactNode; className: string; items: HeaderMenuItem[] })`. The trigger has class `header-menu-trigger`, `aria-expanded` and `aria-controls`. The popover has class `header-menu-popover` and holds plain `<button>` items.
  - In `helpers.ts`: `openFileMenu(page: Page): Promise<void>` and `fileAction(page: Page, item: string): Promise<void>`, both using `.file-menu .header-menu-trigger`. Also `shareAction(page: Page, item: string): Promise<void>`, using `.share-menu .header-menu-trigger`.

- [ ] **Step 1: Write the failing tests** in `workspace-layout.spec.ts`:
  - `file and share popovers work from the keyboard`:
    - Focus the `文件` trigger and press ArrowDown: `打开文件` is focused.
    - ArrowUp wraps to the last item, End goes to the last, Home to the first.
    - Escape: the popover is hidden, the `文件` trigger is focused, and focus mode was not entered.
    - Clicking outside closes it.
    - `共享` contains `共享此文档` and `加入共享文档`.
  - `the document name stays readable at medium widths`: at 900 and 820 px, the document-name input is at least 96 px wide.
  - `reload focus returns to the File trigger`: open a local document and edit it. Choose `fileAction(page, '重新载入')`, cancel the confirmation, and assert the `文件` trigger is focused. This is the Review Focus 2 path, using the `file-conflicts.spec.ts` setup.

  Run them and confirm they fail.
- [ ] **Step 2: Implement `HeaderMenu`.**
  - It opens on click, or on ArrowDown/ArrowUp from the trigger, focusing the first or last item.
  - Roving focus uses arrows, Home and End.
  - Escape calls `preventDefault()` and `stopPropagation()`, closes the popover and focuses the trigger.
  - A `pointerdown` outside, or `focusout` leaving the component, closes it.
  - On select: close, focus the trigger with `preventScroll`, then call `onSelect`.
  - Disabled items render `disabled`.
- [ ] **Step 3: Rebuild the top bar.**
  - Add `HeaderMenu` with className `file-menu`, label `t('文件')` and the `FolderOpen` icon. Items:
    - `打开文件` (⌘/Ctrl O)
    - `打开文件夹`
    - `另存为` (⌘/Ctrl Shift S; disabled while saving)
    - `重新载入` (only with `localPath`)
  - Add `HeaderMenu` with className `share-menu`, label `t('共享')` and the `Users` icon. Items: `共享此文档` and `加入共享文档`, using the existing draft setters. Keep the `roomInBackground` branch as is.
  - Remove the old import, folder, export, share, join and reload buttons.
  - CSS:
    - At ≤1200 px, trigger labels collapse to icons the same way the old header buttons did.
    - The document name input gets `min-width: 96px`.
    - At ≤1200 px, `.saved-state` text collapses to its icon. Keep the text in a visually hidden span so `role="status"` still announces it.
- [ ] **Step 4: Reroute the specs through the helpers.**
  - Clicks: `page.getByRole('button', { name: X, exact: true }).click()` becomes `fileAction(page, X)` for the four file items.
  - Disabled assertions: call `openFileMenu(page)` first, then check the same locator.
  - `file-conflicts` line 140: the focus expectation moves to the `文件` trigger.
  - English-locale call sites pass the English item name.
- [ ] **Step 5: Run the tests and confirm they pass.** Run `npx playwright test tests/e2e/workspace-layout.spec.ts tests/e2e/file-conflicts.spec.ts tests/e2e/file-navigation.spec.ts tests/e2e/preview-document-state.spec.ts tests/e2e/startup-open-errors.spec.ts tests/e2e/modal-focus.spec.ts tests/e2e/workspace-ux.spec.ts --project chromium --trace off`, then `npm run test:mermaid` for i18n. Expected: all pass.
- [ ] **Step 6: Commit:** "Group file and sharing actions into top bar menus".

### Task 4: Readable inline diagrams

**Files:**
- Modify: `lib/mermaid-preview.ts`, `components/MermaidDiagram.tsx`
- Test: `tests/mermaid-preview.test.mjs`, `tests/e2e/workspace-layout.spec.ts`

**Interfaces:**
- Produces: `export const MERMAID_INLINE_MIN_FONT_PX = 11` and `export function mermaidReadableInlineWidth(intrinsicWidth: number, renderedWidth: number, smallestRenderedFontPx: number): number`. It returns the frame width in CSS px at which the smallest label renders at 11 px, capped at `intrinsicWidth`. It returns `0` (no floor) for any non-finite or non-positive input.

- [ ] **Step 1: Write the failing unit test** `inline readable width keeps the smallest label at 11px`:
  - `mermaidReadableInlineWidth(1570.6, 585, 5.22)` ≈ `585 * 11 / 5.22` (±1).
  - `mermaidReadableInlineWidth(1000, 1000, 9)` is `1000`, capped at the natural width.
  - `mermaidReadableInlineWidth(800, 400, 14)` is `≤ 400`. It is already readable, so the existing rule wins.
  - Each of these is `0`: `(0, 585, 5)`, `(1570, 0, 5)`, `(1570, 585, Infinity)`, `(1570, 585, NaN)`.

  Run `node --experimental-strip-types --test tests/mermaid-preview.test.mjs` and confirm it fails because the export is missing.
- [ ] **Step 2: Implement the helper.**
- [ ] **Step 3: Write the failing e2e test** `wide preview diagrams keep labels readable`:
  - At 1440 Split with the welcome document, the smallest rendered label in `.preview-pane .mermaid-svg svg` is ≥ 10.9 px. Measure it with the same text-run walk as `minimumRenderedFontSize`.
  - `.preview-scroll` has no horizontal overflow.
  - The full SVG height is visible: the frame height is ≥ the SVG's rendered height minus 1.
  - Review Focus 4: start in `纯编辑`, switch to `左编辑右预览`, and repeat the label assertion.
- [ ] **Step 4: Apply the floor in `MermaidDiagram`.**
  - Keep `readableWidth` state keyed by `code`.
  - In a layout effect on `diagramSvg`, and in a `ResizeObserver` on the inline frame until a non-zero measurement succeeds: read the frame's `svg`, compute `mermaidReadableInlineWidth(intrinsicWidth, svg.getBoundingClientRect().width, minimumRenderedFontSize(svg))`, and store it.
  - For non-portrait frames when `!fillPane`, `mermaidInlineWidth` takes the floor as `max(<existing expression>, ${floor}px)`.
  - The stage stays `overflow: clip`. The existing drag-to-pan reveals the clipped width.
- [ ] **Step 5: Run the tests and confirm they pass.** Run `npx playwright test tests/e2e/workspace-layout.spec.ts tests/e2e/queued-editor-polish.spec.ts tests/e2e/reading-layout.spec.ts tests/e2e/fullscreen-readable-zoom.spec.ts tests/e2e/fullscreen-overview.spec.ts tests/e2e/diagram-interactions.spec.ts tests/e2e/preview-and-boundaries.spec.ts --project chromium --trace off`, plus the unit test. Expected: all pass.
- [ ] **Step 6: Commit:** "Keep inline preview diagram labels readable".

### Task 5: Docs and full verification

**Files:**
- Modify: `README.md`, `README.zh-CN.md`, `docs/guide.md`. Use **Share → Share this document / Join shared document** and **File → Open file / Open folder / Save as / Reload from disk**, with the Chinese equivalents in `README.zh-CN.md`.

- [ ] **Step 1: Update the docs.** `grep -n "Join\|Open file\|Open folder\|Save as\|Reload" README.md docs/guide.md` and the Chinese equivalents in `README.zh-CN.md`. Fix every control path.
- [ ] **Step 2: Run the full verification.** Run `npm run typecheck && npm run lint && npm run test:mermaid && npx playwright test --trace off`, covering Chromium and WebKit. Expected: all pass. Record any WebKit-only failure honestly.
- [ ] **Step 3: Check it visually.** Take screenshots at 1440 and 900 px in Split view and compare them with the pre-change captures.
- [ ] **Step 4: Commit:** "Document the reorganized file and sharing controls".
