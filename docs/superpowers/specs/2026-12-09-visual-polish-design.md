# Visual polish within the current look

Date: 2026-12-09. Status: proposed.

## Why

The request was for a more beautiful interface, polished within today's look. The layout and palette work, but details disagree with each other:

- **Two primary colours.** Save and the sharing dialogs use ink. The settings Save, review Accept, assistant Generate and diagram Apply buttons use blue, which [DESIGN.md](../../../DESIGN.md) reserves for selection, focus and links.
- **Native select boxes** sit beside drawn buttons, both in the top bar and in settings.
- **"Manage models"** is a wide grey box beside white outlined File and Share menus.
- **Green focus and selection tints** remain from an earlier theme. Focused fields, the selected provider, the drop overlay and toasts are green while the rest of the interface is blue.
- **The preview diagram toolbar** inherits a monospace font from its `<pre>`, so it reads "MERMAID" and "100%" in a code face.
- **Pane headers** differ: the preview header is grey while the editor header is white.
- **13 font weights and 25 corner radii.**

Making these agree makes the app look deliberate, without changing how it works or where anything is.

## Goals and acceptance criteria

1. **One primary style.** Every primary action uses ink, as Save does: settings Save, review Accept, assistant Generate and Ask, the model-loading retry, non-destructive confirmations, diagram Apply, the workbench AI run, and the canvas Add tool. Destructive confirmations stay red. Blue stays for selection, focus and links.
2. **One top-bar height.** The document control, language, model control, File, Share, Save and Settings are all 34px tall. Without a saved model, "Manage models" uses the same white outlined style as File and Share and sizes to its label.
3. **Drawn selects.** Selects in the workspace, its panels and its dialogs match the controls around them: same height, border and radius, with a drawn chevron. They remain native selects, so keyboard use, screen readers and the native option list are unchanged. The diagram workbench's property selects are unchanged.
4. **Accent focus and selection.** Focused fields get an accent border and a soft accent ring. The selected provider and saved model use the accent line colour. The drop overlay, toasts, empty-state icons, the security note and dialog footers use tokens instead of the old greens.
5. **Matching pane headers.** The editor and preview headers share one white surface.
6. **Preview text.**
   - Headings are 600. Bold text is 700. Table headers are 600 without letter spacing.
   - Quotes have a 3px rule on the left instead of a box.
   - Code blocks lose their tinted shadow.
   - The diagram toolbar uses the interface font in sentence case ("Mermaid", "100%"). Diagram label sizes are unchanged.
7. **Consistent type and corners.**
   - Interface font weights come from 400, 500, 600 and 700.
   - Interface corner radii come from one scale.
   - The diagram canvas keeps its own node shapes, colours and offset shadows.
8. **Layout guarantees hold** in Chinese and English at every tested width: the document name keeps at least 96px, the phone view bar stays on one row, menus are not clipped, and the wide-diagram rules still apply.

## Non-goals

- No layout changes or new features.
- No dark mode or logo change.
- No new colours, fonts or files. The chevron is an inline SVG in CSS, which the desktop content policy already allows (`img-src data:`).
- Unchanged: diagram content colours, syntax highlighting, diff colours, error colours, and the canvas styling of the diagram workbench.
- Anti-goal: anything that makes ProseMap look like a different app. [PRODUCT.md](../../../PRODUCT.md) keeps the recognizable visual language.

## Approaches

| Approach | Trade-off | Decision |
| --- | --- | --- |
| A. Token-level polish within today's look | Same app, made consistent. A scale and a test stop the drift from returning. | Chosen |
| B. A new visual direction (new accent, larger radii, a new typeface) | A bigger change, but it conflicts with PRODUCT.md, and DESIGN.md rules out remote fonts and decorative assets. | Rejected |
| C. Spot fixes only, without tokens | Cheaper, but nothing stops the same drift from coming back. | Rejected |

## Design

### Tokens (`app/globals.css`, `:root`)

- `--font-sans` is today's system stack. The body and the diagram toolbar use it.
- **Radii:**
  - `--radius-xs` 4px: inline code and small badges.
  - `--radius-sm` 6px: compact controls up to 30px, menu rows and list rows.
  - `--radius-md` 8px: buttons, inputs, selects and cards.
  - `--radius-lg` 12px: popovers, code blocks and large containers.
  - `--radius-xl` 16px: dialogs.
  - `--radius-pill` 999px.
  - Round stays `50%`.
- **Shadows:** `--shadow-md` is for menus and popovers. Every dialog uses the existing `--shadow-lg`.
- `--focus-ring` is `0 0 0 3px var(--accent-soft)`, for fields that draw their own focus.
- `--select-chevron` is a Lucide-style chevron in `--muted`.

### Controls

- **Primary:** ink background, white text, weight 600, hover `--ink-soft`. This covers `.confirm-button`, `.run-button`, `.confirmation-submit:not(.destructive)`, `.workbench-ai-run` and the canvas Add tool. Disabled buttons keep the shared 48% opacity.
- **Secondary:** white, 1px border, weight 600. The top bar keeps its lighter `--line` border; dialogs keep `--line-strong`.
- **Model control:** `.model-connect` takes the secondary style. Without a saved model, the top-bar model control drops its 148px minimum width, using `:has()`. Where `:has()` is unsupported, the old width applies. A saved model keeps the select at its current width.
- **Selects:** `appearance: none`, the chevron at the right, and right padding so text never runs under it. Rules use `background` with the chevron included, so later shorthands cannot drop it. This covers the language switchers, the settings language select, the model switcher, the compact assistant action select, the question scope select and the sharing-dialog selects.
- **Document control:** 34px tall, `--radius-md`.

### Surfaces and text

- Pane headers use `--white`. Menus use `--radius-lg` and `--shadow-md`; menu rows are weight 500.
- **Preview:**
  - Headings 600, `strong` 700, `th` 600 with no letter spacing.
  - Tables use `--radius-md`.
  - Quotes: `border-left: 3px solid var(--line-strong)`, no box, muted text.
  - `pre`: no shadow.
- **Diagram toolbar:** the font is set on `.mermaid-toolbar`, not on `.mermaid-diagram`, so the SVG labels and their measurements do not change. The label has no transform or letter spacing and is weight 600; the zoom value uses tabular figures.
- **Leftover greens become tokens:**
  - field focus → `--accent` with `--focus-ring`
  - provider selection → `--accent-line`
  - provider radio → `--line-strong`
  - security note → `--line`
  - dialog footers → `--paper`
  - empty-state icon → `--accent-soft`
  - drop overlay → accent tint
  - toast borders → `--line` (success toasts use `--accent-line`)
  - info toast text → `--muted`

### Weights

| Weight | Used for |
| --- | --- |
| 400 | Body text |
| 500 | Menu rows and secondary labels |
| 600 | Buttons, field labels, pane titles, interface headings and preview headings |
| 700 | Bold text in documents and other real emphasis |

Remaining values map as follows: 550 → 500, 650 → 600, 720–760 → 600 for labels and buttons, and 780/800 → 700. This mapping also applies to the workbench sheet, but only for weights.

### DESIGN.md

- The token table gives ink to "primary text and primary actions" and lists the radius, shadow and focus tokens.
- Interaction gains one line: primary actions use ink, destructive confirmations use red, and blue marks selection, focus and links.

## Testing

- **`tests/design-tokens.test.mjs`** runs in `npm run test:mermaid`:
  - Every `font-weight` in the app's CSS is 400, 500, 600 or 700.
  - Every `border-radius` in the interface sheets uses 0, `50%`, `inherit` or a `--radius-*` token. The interface sheets are `globals.css` plus the collaboration, questions, conversation and context sheets. The workbench sheet is exempt from the radius rule because its canvas shapes are diagram styling.
- **`tests/e2e/visual-polish.spec.ts`** runs in Chromium and WebKit. It checks that:
  - primary actions share Save's background
  - top-bar controls share one height at 1440px and 900px
  - workspace selects have no native appearance and do have a chevron
  - the editor and preview headers share one background
  - a focused settings field and the selected provider use the accent
  - the diagram toolbar uses the body font in sentence case
  - preview quotes have a left rule and no box
- **Existing checks:** lint, typecheck, unit tests, fixtures and collaboration tests. The layout-sensitive specs (`workspace-layout`, `workspace-ux`, `focus-workspace`) run in both browsers first, then the full Playwright suite.
- **Visual check:** Chinese and English at 1440×900, 900×700 and 390×844.

## Left to the builder

- The exact radius for each rule within the scale.
- Whether an existing 700 is real emphasis (it stays) or a label (it becomes 600).
- Hover states follow the existing pattern: `--paper` or `--paper-deep` for neutral controls, `--ink-soft` for primary.

## Risks

- A control's width can change slightly with its weight and padding, which can move wrapping at narrow widths. The layout specs run first.
- The lighter weights show mostly in English. PingFang SC tops out at Semibold, so Chinese labels change little.
