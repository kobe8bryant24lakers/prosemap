# ProseMap interface

ProseMap is a desktop writing workspace. The look is called Chart, after
nautical charts: deep water is left white, the shallows are tinted, land is
sand, and notes are printed in magenta. The page is white, the tools around it
are pale blue, decisions are sand, and everything AI is magenta. The document is
always the brightest and quietest thing on screen.

The interface uses the platform's system fonts. It loads no remote fonts, images
or scripts.

## Colour

Every colour lives in [app/globals.css](app/globals.css), in one light block and
two identical dark ones: for a dark system, and for someone who chose dark.
Components use the tokens by name and never a colour of their own.
`tests/design-tokens.test.mjs` checks that, the contrast of every text and
outline pair, and that both dark blocks agree.

| Role | Tokens | Light | Dark |
| --- | --- | --- | --- |
| Page: editor, preview, fields | `--page` | `#ffffff` | `#132630` |
| Top bar | `--bar` | `#f5fafc` | `#12232c` |
| Side panels | `--side` | `#e9f3f7` | `#0e1c24` |
| Switches, and the part they select | `--well`, `--thumb` | `#dfecf2`, `#ffffff` | `#1b313c`, `#34586a` |
| Quiet fills, the current line | `--tint` | `#f1f8fb` | `#182f3a` |
| Menus and dialogs | `--raised` | `#ffffff` | `#1a303b` |
| Headings, body, secondary, captions | `--ink`, `--body`, `--muted`, `--faint` | `#0f2733`, `#27414e`, `#4a6473`, `#5b7381` | `#e6f1f6`, `#c6d9e2`, `#9cb6c3`, `#86a2b0` |
| Dividers, control borders | `--line`, `--line-strong` | `#dde8ed`, `#b9cfd9` | `#22404d`, `#34586a` |
| What is selected, focus, links | `--accent` and its variants | `#0a6388` | `#7accea` |
| The main action in a place | `--primary` | `#0f2733` | `#e0edf3` |
| AI | `--ai` and its variants | `#a0206b` | `#f29bcb` |
| Decisions, notes, search matches | `--sand` and its variants | `#fbf2d8` | `#3b341d` |
| Diagram steps and connections | `--step`, `--step-line`, `--edge` | `#e3f1f7`, `#3f8dac`, `#4c7486` | `#1b3c4b`, `#63b1ce`, `#8fb3c2` |
| Deleting and errors | `--danger` and its variants | `#a63a35` | `#f0a29c` |

Colour is never the only signal: a selected control also has a border, a weight
or a tick, and a state is also written out.

`data-theme="light"` or `"dark"` on any element switches that part of the page. A
diagram whose author set its own colours keeps a light page this way in dark
mode. Mermaid needs literal colours, so
[lib/mermaid-palette.ts](lib/mermaid-palette.ts) holds a copy that a test keeps
equal to the tokens. The app follows the system theme until someone chooses in
Settings. In forced-colours mode the system's colours and controls win.

## Type and shape

- Interface text is 13px, captions 12px, editor text 14px. Preview text is
  15.5px, or 16.5px when reading. Weights are 400, 500, 600 and 700.
- `ui-monospace` leads the code fonts, so a Mac uses SF Mono.
- Corners use `--radius-xs` to `--radius-xl` (4, 6, 8, 12 and 16px) and
  `--radius-pill`. Menus use `--shadow-md`, dialogs `--shadow-lg`. Dialogs sit on
  a plain tint, without blur.
- Select boxes keep the native control and draw the shared border and chevron.

## Window

- **Top bar, 50px, three zones.** The document's name with its file menu, Save or
  its status; Write, Split and Read in the centre; focus, sharing, the AI
  assistant and Settings on the right. Names shorten before controls disappear.
- **Save appears only when the document on screen is not on disk.** Otherwise the
  bar says Saved.
- **Format bar, 42px, one line at every width.** Whole groups move into More as
  the editor narrows, so the text below never shifts. The caret never moves a
  toolbar.
- **The base64 data of an image is one small label** in the source, such as
  `base64 PNG · 24 KB`. The caret steps over it, a double click selects the data, and
  Find leaves it alone. AI suggestions show the same label.
- **One sidebar** holds the files as a tree and the outline as a route: the line is
  coloured up to the section being read or written.
- **A divider** between editor and preview can be dragged, or moved with the
  arrow keys. Double-clicking centres it.
- On a Mac the window buttons lie over the top bar, which is also the drag area.
  Dialogs and full-window views keep clear of them.
- At 820px and below, side panels lie over the text. At 560px and below, Split
  stacks and the view switch shows icons. These widths only occur in a browser.
- **Focus** leaves one centred column with the name, the save state, Save and
  Exit. Entering and leaving keeps the selection, the reading position, the
  panels and every draft.

## Preview and diagrams

- When reading, prose, tables and diagrams share one width, 720px, without exception.
  The frame of a table and the card of a diagram always end where the text does.
- In a table, words, dates and short labels stay whole and longer text wraps. Only a
  path or web address may break, after a slash if it can. A table too crowded for 14px
  letters gets 13px ones closer together, as every table does beside the editor. If it
  still does not fit, it scrolls inside its frame, with a scroll bar that stays visible.
- A diagram sits in a plain card with Edit and Full screen always visible. Zoom and
  copy appear on hover and keyboard focus, in space already kept for them.
- The whole diagram is always in view: it shrinks to fit its card. If its labels fall
  below 8px, a line says how to see it larger. Zoomed in, the edges that are cut fade.
- Scrolling over a diagram scrolls the page. ⌘ or Ctrl with the wheel, or a pinch,
  zooms.
- Only true decisions are sand.

## AI

- One panel with two tabs, Edit document and Ask a question. The conversation fills
  it. Below sit the quick actions and one box with what will be sent, the
  reference files, the model and the button.
- Nothing is preselected. A typed request is used on its own; a quick action can be
  chosen and undone, and each keeps its own draft.
- Suggestions open in the comparison and change nothing until they are accepted.
  Their cards say whether they were applied.
- Show partial suggestions as a draft and compare only finished ones. Start with the
  changed passages, label the old and new text, and keep the decision in view.
- ⌘ or Ctrl with Enter sends. Enter alone starts a new line. Confirming text from an
  input method never sends.

## Dialogs

- Leaving a document with unsaved edits offers Save, Don't save and Cancel, with Save
  in focus. Save is left out when it would not keep everything, such as an unapplied
  diagram draft.
- Settings has three tabs. General applies at once. AI models keeps its Save and
  Cancel, and a half-filled model survives a look at another tab.
- Buttons stay in one row and in view while the rest scrolls. Destructive choices are
  red.
- Errors stay for eight seconds, other messages for less than three.

## Diagram editor

Keep canvas, templates, AI and source in the same named tabs at every size. On the
canvas, keep creating, connecting, searching, history and zoom in the first row; the
second row can fold on small screens. Selecting an object fills a separately
scrolling panel of properties, lined up in columns, and never pans or zooms the
drawing. Finding an object by name or ID may pan, but keeps the zoom, the layout and
the undo history. Show validation errors beside Apply, also in compact layouts.

Fit each draft preview to the space below its toolbar and offer the actual size for
dense diagrams. At 760px and below, people switch between AI instructions and the
draft preview, so each can use the full height.

## Interaction

Use Lucide icons. Icon-only controls need an accessible name and a tooltip. Shortcuts
show the keys of the current system only. Fields always show their focus; everything
else shows a ring (`--ring`) while the keyboard is in use, not after a click. After a
click in a menu or the find bar, the keyboard keeps working there. Announce selected
and expanded states, and keep the DOM in visual order. Saving that finishes late must
not clear newer edits.

Use short colour transitions for hover and press. Respect reduced motion. Do not
animate the layout or add entrance effects to working panels.

## Verification

Check Chinese and English, light and dark, 1440×900, the smallest desktop window
(900×600) and a narrow browser, keyboard focus, long names, empty results, and
pending or failed work. Browser tests replace the native side and say nothing about
the installed app. Keep local screenshots and raw output under the ignored
`outputs/` directory.
