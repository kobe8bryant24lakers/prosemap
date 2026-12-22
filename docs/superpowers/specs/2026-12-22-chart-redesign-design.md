# Chart redesign

Date: 2026-12-22. Status: waiting for approval.

## Why

The request was to review the whole interface, then make ProseMap more beautiful and easier to use. The current look does not have to be kept. A review of the running app in Chromium and WebKit found:

- **Two palettes.** The interface is ink and blue. Everything about diagrams still uses an older green theme, with about 90 hard-coded greens.
- **Little room for the text.** Four rows of controls fill the first 207px of a 900px window.
- **Rough spots.** Find and replace was never styled. Checklist items show a bullet and a checkbox. Sequence diagram labels sit 5.7px too high in WebKit, the engine of the Mac app.
- **Getting in the way.** Scrolling the preview stops over a diagram and zooms it instead. In English at the default window size, putting the caret in a diagram pushes the text down 36px. The file list cuts off file names. The unsaved-changes dialog has no Save button.

## Who it is for

- **A writer** wants most of the window for the text, in light or dark.
- **Someone working in a folder** wants to tell files apart and see where they are in a long document.
- **Someone using diagrams** wants them to look like part of the document.
- **Someone using AI** wants one place to ask, and to always know which words are a suggestion.

## Approaches

Three looks were drawn for the same new layout, in light and dark, in English and Chinese.

| Look | Trade-off | Decision |
| --- | --- | --- |
| Quiet: neutral greys, colour only for selection | The most like a native Mac app and the least distinctive. Diagrams lose their colour. | Not chosen |
| **Chart**: a nautical chart, with a route for the outline and magenta for AI | More colour in the tools than Quiet. Text and diagrams share one palette. | **Chosen** |
| Reading room: dark green frame, brass accents, serif text | The strongest taste. Chinese serif text works on a Mac but not on Windows. | Not chosen |

## Decisions to check

These are the builder's calls. Each one changes something people will notice.

1. **Language.** The switch moves from the top bar to Settings, and the first launch follows the system language. A saved choice always wins. Today the first launch is always English.
2. **Scrolling over a diagram** scrolls the page. `Cmd/Ctrl` + scroll or a pinch zooms the diagram. This reverses a choice made in v0.12.1.
3. **The document name** can be edited only until the document has a file. Today an edited name is silently dropped when a saved file is saved again. Save as still accepts any name.
4. **The AI panel** opens with nothing selected, so a typed instruction is used on its own. Today Polish is preselected, and a typed instruction is added to it.
5. **Diagrams are laid out more tightly** so they fit beside the editor. Their source does not change.
6. **On a Mac**, the window buttons sit inside the top bar.
7. **The app icon** keeps its drawing but changes from green to the Chart blue. It is a separate commit, so it is easy to leave out.

## What changes, and how we know it works

**Space and layout**

1. At 1440×900 the text area starts no more than 96px from the top (207px today).
2. The format bar is always one row. Moving the caret anywhere never moves the text, in English and Chinese, from 900px to 1920px wide.
3. The divider between editor and preview can be dragged, moved with the arrow keys and reset with a double-click. The position is remembered.
4. In the smallest desktop window (900×600) nothing overlaps, and the document name keeps at least 96px.

**Look**

5. The app follows the system's light or dark setting. Settings offers System, Light and Dark, applies the choice at once and remembers it.
6. Interface, preview, diagrams, diagram editor and dialogs use one palette. A test rejects any colour written outside the shared token blocks.
7. In both themes text has a contrast of at least 4.5:1, and diagram shapes, checkboxes, focus and selection outlines at least 3:1.

**Files and outline**

8. Files appear as a folder tree. A folder path never hides a file name, the open file is always visible, and Refresh picks up files added or removed elsewhere.
9. The outline marks the current section while writing, in split view and while reading.

**Saving**

10. A Save button shows whenever the document on screen is not on disk. Otherwise the bar shows Saved.
11. New document, opening another file and closing the window offer Save, Don't save and Cancel whenever saving would keep everything at risk. If saving fails or is cancelled, the document stays open.

**Preview and diagrams**

12. Checklist items show one checkbox and no bullet.
13. Sequence diagram labels are centred within 1px in Chromium and WebKit.
14. The sample plan's diagram fits beside the editor at 1440px with the sidebar open, with labels of at least 10px. So does the diagram in the welcome document.
15. A diagram too wide to stay readable fades at the cut edge and says how to see the rest.
16. A diagram that sets its own colours keeps a light background in dark mode, so its author's colours still read.

**Find and AI**

17. Find and replace matches the rest of the app and shows which match is current and how many there are.
18. In the main window AI has one entry, the AI assistant, and the panel shows what will be sent before sending. The diagram editor keeps its own AI tab.

**Nothing lost**

19. Every action in the table below is reachable at every supported width. Shortcuts are unchanged.
20. Existing tests pass, apart from the 21 sequence diagram cases that already fail on `main`. No test is skipped or weakened to get there.

## Where everything goes

| Today | After |
| --- | --- |
| File menu | The arrow beside the document name |
| Save, and the save status | Beside the document name |
| Local files, Outline | One sidebar, one button |
| Editor only, Side by side, Preview only | Write, Split, Read (编辑, 双栏, 阅读) |
| Focus | An icon in the top bar |
| Share menu, Settings | Top bar, as today |
| Language | Settings → General |
| Model picker | The AI panel, and Settings → AI models |
| Polish, Continue, Summarize, Diagrams, AI rewrite | Quick actions and the text box in the AI panel |
| New diagram, Edit current diagram | Diagram in the format bar, in Write and Split. In Read, each diagram keeps its Edit button. |
| Indent, outdent, format code block | More in the format bar |
| Diagram zoom and copy | Shown on the diagram on hover and keyboard focus |
| Logo and tagline, "Live preview on", "UTF-8", pane titles | Removed |

## Non-goals

- The second round: reopening the last file and folder, recent files, recovering unsaved text, quick open, renaming a saved file from its title, and ticking checklists in the preview.
- New diagram types, AI features or sharing features.
- A version number or release. That is a separate request.
- Rearranging the shared session screens. They get the new look and shared parts, and keep their controls and order.
- Website and README screenshots. They are refreshed with the release, as before.

**This would be a failure even if it works:** the tools draw more attention than the text, or someone cannot find an action they used yesterday.

## Constraints

- No remote fonts, images or scripts. The content security policies stay as they are.
- Chinese and English are equal. macOS 11 and later, Windows 10 and later, and Linux keep working.
- The Markdown and Mermaid source is never changed by the look.

## Design

### Look

Nautical charts leave deep water white, tint the shallows, colour land in sand and print notes in magenta. ProseMap uses that key: the page is white, the tools are shallow water, decisions and search matches are sand, and AI is magenta. The one flourish is the outline, drawn as a route with a stop for each section.

| Role | Light | Dark |
| --- | --- | --- |
| Page | `#ffffff` | `#132630` |
| Top bar | `#f5fafc` | `#12232c` |
| Sidebar | `#e9f3f7` | `#0e1c24` |
| Switches | `#dfecf2` | `#1b313c` |
| Current line, table headings | `#f1f8fb` | `#182f3a` |
| Menus and dialogs | `#ffffff` | `#1a303b` |
| Headings, primary buttons | `#0f2733` | `#e6f1f6` |
| Body text | `#27414e` | `#c6d9e2` |
| Secondary text | `#4a6473` | `#9cb6c3` |
| Captions | `#5b7381` | `#86a2b0` |
| Dividers / control borders | `#dde8ed` / `#b9cfd9` | `#22404d` / `#34586a` |
| Selection, focus, links | `#0a6388` on `#e3f1f7` | `#7accea` on `#1b3b4a` |
| AI | `#a0206b` on `#fcf0f7` | `#f29bcb` on `#33202f` |
| Sand: decisions, notes, matches | `#fbf2d8`, line `#a88428` | `#3b341d`, line `#d0b260` |
| Diagram steps | `#e3f1f7`, line `#3f8dac` | `#1b3c4b`, line `#63b1ce` |
| Diagram connections | `#4c7486` | `#8fb3c2` |
| Destructive | `#a63a35` | `#f0a29c` |

- **Type:** system fonts. `ui-monospace` leads the code stack, so Macs use SF Mono. Interface text is 13px. Preview text is 15.5px, or 16.5px in Read.
- **Shape:** the existing radius scale. Dialogs lose the blurred backdrop and use a plain tint.
- **Colour meaning:** blue is what you selected, magenta is AI, sand is a decision or a match, red deletes. Colour is never the only signal.
- **Source text:** Markdown marks are dimmed so the words stand out. Code blocks use the same colours as the editor, on a pale tint in light mode.

### Themes

Tokens live in one light block and one dark block in `app/globals.css`. The system setting is handled in CSS, so the first paint is right. An explicit choice sets `data-theme` before the app renders, and also sets the native window's theme so title bars and system dialogs match. A test keeps the two dark definitions (system and explicit) identical. High-contrast mode keeps system colours and controls.

Mermaid needs real colours, so it has its own copy of the palette, which a test keeps equal to the tokens. A theme change re-renders the diagrams. The canvas uses the tokens directly.

### Window

```
[● ● ●] [sidebar] launch-plan ▾ [Save]      Write | Split | Read      [focus] Share  AI assistant  [settings]
┌ project ────────┬ H B I link code │ lists │ table code │ Diagram ⋯   undo redo find ┬───────────────────┐
│ files as a tree │ text                                                              │ preview           │
│ Outline         │                                                                   │                   │
│ route           │                                        Line 5 · 883 characters     │                   │
└─────────────────┴───────────────────────────────────────────────────────────────────┴───────────────────┘
```

- **Top bar, 50px.** Three zones keep the view switch centred. The name truncates first. Below 1000px, Share shows its icon and the assistant shows "AI".
- **Format bar, 42px.** Groups move into More as the editor narrows, instead of wrapping. The Diagram label stays the same; its tooltip says whether it will edit the current diagram or add one.
- **Preview** has no header. Line and character counts sit in the corner of the editor.
- **AI panel, 340px.** It has its own column. In Split below 1100px it floats over the preview instead, so the editor keeps its width.
- **Below 820px** the AI panel and the sidebar float in every view. **Below 560px** the view switch shows icons and Split stacks. These widths only occur in a browser.
- **Focus mode** keeps its behaviour and takes the new look.
- **Shortcuts** in menus and tooltips show the keys of the current system only.

On a Mac the title bar becomes an overlay. The top bar is the drag area and double-clicking it zooms the window. The gap for the window buttons closes in full screen. Windows and Linux keep their own title bars.

### Sidebar

Files and Outline are two collapsible sections that scroll separately. The sidebar starts open in windows at least 1100px wide, and the choice is remembered.

- **Files:** folders first, then files, both alphabetical. `.md` is hidden, other extensions are shown, and the full path is in the tooltip. Folders holding the open file expand, and small folders (up to 40 files) start expanded. Find matches paths and lists the results with their folder. Right-click for a new document still works.
- **Refresh** needs one new native command that rescans a folder the user has already chosen. It accepts no other path.
- **Outline:** the route is coloured up to the current section. H3 and deeper are smaller, indented stops. Sections with children can still be collapsed.

### Preview

Prose is limited to 720px in Read and centred. Tables, code and diagrams may grow to 1040px. Quotes keep a thin rule. Checklists draw their own box. Heading underlines are removed.

**Diagrams** sit in a plain card. Edit and full screen are always visible. Zoom and copy appear on hover and focus, in space already reserved, so nothing jumps. On touch screens they are always visible. The layout is tighter (26/28px spacing, 6px padding, labels wrap at 120px). Labels never shrink below 10px; past that, the card fades at the edge and can be dragged. Only true decision diamonds use sand. Every diagram type gets both themes, including mind maps, whose default dark colours are unreadable.

The WebKit label fault has a known cause: text inside a label does not inherit its vertical alignment. Repeating the value on the inner text fixes it.

The welcome document gets a smaller diagram and instructions that match the new layout.

### Find and replace

A two-row bar under the format bar: the search field with a count, previous, next, match case, whole words and regular expression, then replace and replace all. Counting stops at 1,000 and shows "1000+". Names, shortcuts and Escape work as today. Shared sessions use the same bar.

### AI panel

Two tabs, Edit document and Ask a question, keep their separate histories. The conversation fills the middle. At the bottom:

- **Quick actions:** Polish, Continue, Summarize, Draw a diagram. Choosing one is optional and can be undone.
- **The text box**, with what will be used (whole document or selection, and its length), the reference files, the model and the Suggest or Ask button. What is used starts as today: Edit follows the selection, and Ask starts with the whole document. Both can be switched.

Suggestions still open the comparison dialog, and nothing is written until it is accepted. Suggestion cards say whether a change was applied. Without a connected model, the text box is replaced by a button to connect one.

### Dialogs

- **Settings** has three tabs: General (appearance, language), AI models, and Sharing. It opens on AI models when no model is connected or when opened from a model control. General applies at once; AI models keeps its Save and Cancel.
- **Unsaved changes** offers Save, Don't save and Cancel. Save is not offered when it would not keep everything: an unapplied diagram draft, or shared changes that have not synced. Those cases, and Reload from disk, keep today's two choices. Closing the window while hosting still warns about disconnecting guests.
- **Sharing and comparison** take the new look, with their buttons in one row.
- **Error messages** stay for 8 seconds instead of 2.8.

### Diagram editor

Same structure and tools. Colours come from the tokens in both themes, directions show as icons so the second toolbar row fits on one line, properties line up in a grid, and counts read correctly in English ("4 nodes").

### Shared sessions

They take the tokens, format bar, find bar, preview and diagrams. The language switch stays in their header, because guests have no Settings. Guests follow their system theme. Guests who join in a browser get the new look once their host or server is updated.

## Testing

- **Unit:** no colours outside the token blocks, both themes complete, contrast of every text and outline pair, file tree, outline route, theme and layout preferences, diagram colours and label alignment.
- **Browser, Chromium and WebKit:** new tests for each numbered item above. Tests that look for moved controls are updated through shared helpers. The full suite runs at the end of each step that touches layout, and once more at the end.
- **Sharing suite, fixtures, lint, types and Rust tests**, including refusal of an unapproved folder by Refresh.
- **A real Mac development build:** title bar, dragging, double-click, full screen, dark mode, pinch to zoom and Refresh.
- **By eye:** Chinese and English, light and dark, at 1440×900, 900×600 and 390×844.

**Not covered:** the desktop app on Windows and Linux. The pull request's jobs test only the server packages there, and desktop packages for both are built at release.

## Delivery

One branch, `codex/ui-refresh`, from `main`, and one pull request. Each step is a commit that leaves the app working:

1. Colours, dark theme and the Appearance setting
2. Window, format bar, divider and Mac title bar
3. Sidebar
4. Preview and diagrams
5. Find and replace
6. AI panel
7. Dialogs
8. Diagram editor and shared sessions
9. App icon
10. `DESIGN.md`, `PRODUCT.md`, the guide and both READMEs

`PRODUCT.md` currently promises to keep today's visual language. Step 10 changes that line to describe Chart.

## Risks

- **Moved controls break many tests.** Most tests find controls by name, so names stay where they still fit, and the rest change in shared helpers. A few tests assert the old colours, and their expected values change with the palette. A test's intent never changes to make it pass.
- **Tighter diagrams look slightly different** in existing documents. Decision 5 covers this.
- **The Mac title bar** varies between macOS versions. It is one configuration value to turn off.
- **Older WebKit** may lack some layout features. The format bar then clips instead of wrapping, and every action stays in More.

## Left to the builder

Exact spacing, hover states, icon choices, file structure, and how the format bar and More stay in step, within the rules above.
