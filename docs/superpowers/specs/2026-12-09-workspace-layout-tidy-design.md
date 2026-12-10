# Workspace layout tidy-up: design

Approved in conversation on 2026-12-09 (option A of a broader usability review).

## Intent

ProseMap's main window shows many controls with equal weight. Several actions appear in two to four places. New users can't tell whether these copies do different things. The left rail's icons have no labels. At medium widths the top bar squeezes the document name to a few letters. Wide Mermaid diagrams in the preview shrink until their labels can't be read. The welcome flowchart's smallest label renders at 5.2 px.

The goal is a calmer window where each action has one obvious home, without adding or removing features.

## Goals

- Each action has one visible entry point at any given width and view mode. A second entry is allowed only where the first is hidden.
- The top bar groups file and sharing actions. The document name always stays readable.
- No unlabeled navigation icons.
- Preview diagrams render their labels at a readable size by default.

## Non-goals

- New features: recent files, command palette, autosave. Option B of the review covers those.
- The Mermaid canvas and workbench, including its `fillPane` preview.
- The shared-session workspace (`SharedWorkspace`, `SharedEditor`). It has its own header and pane toolbar and keeps them.
- Refreshing marketing screenshots and the product website.

## Anti-goals

- An action that becomes unreachable at some width or view mode.
- Keyboard or screen-reader regressions: lost focus return after dialogs, menus that can't be operated from the keyboard, or names that differ from the visible label.
- Changed shortcuts. ⌘/Ctrl O, ⌘/Ctrl S, ⌘/Ctrl Shift S and ⌘/Ctrl Shift M keep working as they do today.

## Approaches considered

- **A. Tidy the existing layout (chosen).** Remove duplicates, group header actions, drop the rail and enforce a readable size for diagrams. Mostly structural and CSS work, and it touches no feature logic.
- **B. Faster everyday work.** Recent files, command palette and autosave. Adds features but leaves the clutter. Deferred.
- **C. A then B.** The user chose A for now.

## Design

### 1. One home per action

| Action | Kept entry | Removed or conditional |
| --- | --- | --- |
| AI writing actions (Polish, Continue, Summarize, Diagrams) | Editor action row; the **AI assistant** button in the view bar | Rail "Mermaid AI" icon removed |
| AI rewrite (custom instruction) | Preview header, **only in Preview-only mode**, the same rule `SharedEditor` already uses. In other modes, AI assistant → Custom instruction. | Hidden in Split view |
| New / edit diagram | Editor action row (wide). Toolbar diagram icon (`.compact-insert-diagram`) wherever the action row is hidden. | Rail `{}` icon removed. Preview "New diagram" chip only in Preview-only mode. |
| Settings | Top-right ⚙ | Rail settings icon removed |
| Return to editor | The view-mode switch (Editor only / Side by side) | Rail "Document editor" icon removed |

The editor action row is hidden at ≤1200 px today, and the toolbar diagram icon only showed at ≤560 px. So between 560 and 1200 px, the rail and the preview chip were the only diagram entries. The toolbar icon will show at every width where the action row is hidden, so the workbench stays reachable once the rail is gone. It keeps the "edit current diagram" vs "new diagram" naming and the pointer-down caret capture.

**Builder's call:** the toolbar's **Format code block** button uses the same `Sparkles` icon as the AI actions, so it reads as a fourth AI entry. It gets a code-formatting icon instead. Behavior is unchanged.

**Builder's call:** the model switcher's own "Manage models" gear stays. The same component renders in the assistant panel and in shared sessions, where that gear is the only route to model settings, and when no model is configured, "Manage models" is the onboarding call to action.

### 2. Remove the left rail

With the removals above, the rail would only hold Document and Files. It is removed. **Files** moves to the view bar's navigation group next to **Outline** and **AI assistant**, and is visible at all widths. Today it shows only at ≤560 px. Its accessible name stays "Local files / 本地文件", which contains the visible "Files / 文件" label. The workspace grid drops the rail column at every breakpoint. The view bar's left padding no longer reserves rail space.

### 3. Top bar

```
[P ProseMap] [📄 Document name · Saved]     [EN] [Model ▾ ⚙] [File ▾] [Share ▾] [Save] [⚙]
```

- **File ▾** holds Open file (⌘/Ctrl O), Open folder, Save as (⌘/Ctrl Shift S), and Reload from disk. Reload only appears when the document has a local path, as today. It moves here from the view bar.
- **Share ▾** holds Share this document and Join shared document. With a shared room in the background, the single top-level **Return to shared document** button replaces it, as today.
- **Save** stays the primary button.
- The document name keeps a usable minimum width. At narrow widths, the save-state label shrinks to its icon, with the full text kept for assistive technology, before the name gives up space.
- The preview header's "Mermaid enabled" label is removed. It is already hidden by CSS at every width, so this is dead markup.

**Builder's call: disclosure popovers, not ARIA menus.** Each trigger is a button with `aria-expanded` and `aria-controls`. It opens a popover of ordinary buttons, so the items keep their button role and current names:

- Arrow keys, Home and End move between items.
- Escape closes the popover only, without leaving focus mode, and returns focus to the trigger.
- Clicking outside or tabbing away closes it.
- Choosing an item closes the popover and focuses the trigger before the action runs. Dialogs opened by the action then return focus to the trigger.
- A disabled item, such as Save as during a save, stays visible and disabled.

### 4. Readable preview diagrams

Inline preview diagrams keep their stable viewport and existing interactions: wheel zoom, drag-to-pan, zoom buttons, fullscreen. The default frame width gains a readability floor.

- After an inline SVG renders, measure its smallest rendered label with the existing `minimumRenderedFontSize`. From that, derive the label size at the SVG's natural width.
- The floor width is the width at which the smallest label renders at 11 px, capped at the diagram's natural width.
- Non-portrait inline frames use `max(current width rule, floor)`. A wide diagram's frame becomes wider than the preview column. It keeps its aspect ratio, so the full height stays visible. The stage clips the rest horizontally and the existing drag-to-pan reveals it. Fullscreen still shows the overview.
- Portrait diagrams and the workbench `fillPane` preview are unchanged.
- The floor is computed in a pure helper in `lib/mermaid-preview.ts` with unit tests. A pane hidden during the first measurement is measured again once it has a size.

Known trade-off: inline wheel zoom is deliberate (see `docs/queued-editor-polish-validation.md`). A taller wide diagram slightly enlarges the area where the wheel zooms instead of scrolling the page. The welcome diagram grows from about 99 px to about 210 px tall. Changing the wheel behavior is out of scope.

## Testing

- **Unit tests:** the readable-width helper, and translations for every new string (`i18n.test.mjs`).
- **E2E:** route file and share actions through helpers in `tests/e2e/helpers.ts`, e.g. `fileAction(page, name)`, instead of editing each click by hand. Replace rail clicks with the view-bar Files button, the editor action row, or the view-mode switch. Update panel geometry in `workspace-panels.spec.ts`. Update focus-return assertions to the File trigger.
- **New E2E coverage:**
  - Each action has exactly one visible entry at 1440, 1200, 900, 820, 560 and 390 px, in Split and Preview-only views.
  - Popover keyboard behavior and focus return.
  - The document name keeps its minimum width at 900 px.
  - The welcome diagram's smallest label is at least 11 px at 1440 px in split view, and the preview column doesn't scroll horizontally.
- Full Chromium and WebKit suites at the end. Targeted specs after each step.

## Documentation

Update control names and paths in `README.md`, `README.zh-CN.md` and `docs/guide.md`: Share → Share this document / Join shared document, File → Open file / Open folder / Save as / Reload. Screenshots are not refreshed.

## Delivery

One commit per step, in this order:

1. Duplicates, the toolbar diagram fallback and the icon swap.
2. Rail removal.
3. File and Share popovers.
4. Readable diagrams, kept separate so it reverts cleanly.
5. Docs.

Work continues on `codex/shared-attachment-viewer`, after the commit of the earlier in-progress work.
