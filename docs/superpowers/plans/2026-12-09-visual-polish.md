# Visual Polish Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Make the current interface consistent and calmer without changing its layout, palette or fonts. There will be one primary style, one top-bar height, drawn selects, accent focus, matching surfaces, and one scale each for weights and corners.

**Architecture:** This is a CSS-only change. New tokens go in `app/globals.css` `:root`, rules move onto those tokens, and the component sheets follow. Two guards pin the result: a unit test that reads the stylesheets, and a Playwright spec that checks computed styles in Chromium and WebKit.

**Tech Stack:** CSS, React 19 markup (unchanged), node:test, Playwright.

**Spec:** [docs/superpowers/specs/2026-12-09-visual-polish-design.md](../specs/2026-12-09-visual-polish-design.md)

## Global Constraints

- No layout changes, no new features, no new colours, fonts or files. The chevron is an inline SVG data URI.
- Primary actions use `--ink` with hover `--ink-soft`. Destructive confirmations stay red. Blue is for selection, focus and links only.
- Top-bar controls are 34px tall.
- Font weights are 400, 500, 600 or 700.
- Radius tokens: `--radius-xs` 4px, `--radius-sm` 6px, `--radius-md` 8px, `--radius-lg` 12px, `--radius-xl` 16px, `--radius-pill` 999px. Round stays `50%`.
- Shadow and focus tokens: `--shadow-md` for menus and popovers, `--shadow-lg` for every dialog, and `--focus-ring: 0 0 0 3px var(--accent-soft)`.
- Leave alone: diagram canvas styling, workbench property selects, diagram content colours, syntax highlighting, diff colours and error colours.
- Chinese and English must keep the existing layout guarantees at every tested width.
- Never edit repo files while a Playwright run is active.
- Commits use the public GitHub noreply identity and end with the attribution trailer.

## Review Focus

1. **Phone width:** the 560px rule sets `.language-switcher { padding-inline: 4px }`, which would put the label under the chevron. Task 3 checks right padding at 390px.
2. **Sharing dialog:** `.collab-fields input, .collab-fields select` share one rule, so adding a chevron there would draw it in text inputs. Task 3's unit test allows the chevron only in select-box rules, and its e2e test checks a sharing input.
3. **Destructive buttons:** the destructive button is also a `.confirmation-submit`, so an over-broad primary rule would turn it black. Task 2 asserts the discard confirmation stays `rgb(169, 79, 72)`.
4. **Keyboard focus:** drawn selects must keep a visible focus outline. Task 3 asserts a solid outline on the focused language select.
5. **Long saved-model names:** the label must not run under the chevron in the top-bar selector. Task 3 saves a long-named profile and checks padding and height.

## Files

- Create: `tests/design-tokens.test.mjs` (stylesheet guards), `tests/e2e/visual-polish.spec.ts` (computed-style checks).
- Modify: `app/globals.css`, `components/Collaboration.css`, `components/DocumentQuestions.css`, `components/AiConversation.css`, `components/AiContextPanel.css`, `components/MermaidWorkbench.css` (weights, plus the two primary rules), `DESIGN.md`.

The e2e file starts with these shared helpers (Task 2 creates it):

```ts
import { expect, test, type Locator, type Page } from '@playwright/test';
import { launchDocument, openDiagram, shareAction, showCanvas } from './helpers';

const ink = 'rgb(32, 36, 44)';
const accent = 'rgb(54, 95, 157)';
const accentLine = 'rgb(189, 205, 229)';
const draft = '# Synthetic polish check\n\n> Synthetic quoted line.\n\n```mermaid\nflowchart LR\n  A[Synthetic start] --> B[Synthetic end]\n```\n';
const style = (locator: Locator, property: string) => locator.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);
```

---

### Task 1: Weights and corners on one scale

**Files:**
- Create: `tests/design-tokens.test.mjs`
- Modify: every sheet listed above (weights); interface sheets only (radii); `app/globals.css` `:root` (radius tokens)

**Interfaces:**
- Produces: `--radius-xs|sm|md|lg|xl|pill`, used by Tasks 3–5. Also exports `interfaceSheets`, `source(file)` and `values(file, property)` as module-local helpers that Task 3's test reuses in the same file.

- [ ] **Step 1: Write the failing tests**

```js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

const interfaceSheets = ['app/globals.css', 'components/Collaboration.css', 'components/DocumentQuestions.css', 'components/AiConversation.css', 'components/AiContextPanel.css'];
const allSheets = [...interfaceSheets, 'components/MermaidWorkbench.css'];
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const values = (file, property) => [...source(file).matchAll(new RegExp(`(?<![\\w-])${property}\\s*:\\s*([^;}]+)`, 'g'))].map(match => match[1].trim());

test('font weights come from the 400/500/600/700 scale', () => {
  for (const file of allSheets) {
    const weights = [...values(file, 'font-weight'), ...values(file, 'font').map(value => value.match(/^(\d{3})\b/)?.[1]).filter(Boolean)];
    for (const weight of weights) assert.ok(['400', '500', '600', '700', 'inherit'].includes(weight), `${file}: font-weight ${weight}`);
  }
});

test('interface corner radii come from the radius tokens', () => {
  for (const file of interfaceSheets) for (const value of values(file, 'border-radius'))
    for (const part of value.split(/[\s/]+/)) assert.match(part, /^(0|50%|inherit|var\(--radius-(xs|sm|md|lg|xl|pill)\))$/, `${file}: border-radius ${value}`);
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `node --test tests/design-tokens.test.mjs`
Expected: both FAIL. The weights test names a value such as `font-weight 750`; the radii test names one such as `border-radius 6px`.

- [ ] **Step 3: Add the radius tokens and move every value onto the scales**

Weights, in all sheets:
- 550 → 500; 650 → 600; 720–760 → 600 for labels and buttons; 780 and 800 → 700.
- Review each existing 700. Buttons and labels become 600. Real emphasis stays 700: the brand mark, `strong` in the preview, and the active outline row.
- Preview headings become 600, `strong` 700 and `th` 600.

Radii, in the interface sheets:
- 4px → xs.
- 5–7px → sm for compact controls up to 30px and for list or menu rows, md for 34px+ controls, inputs and cards.
- 9–11px → md for controls and cards, lg for popovers and containers.
- 12–15px → lg; 17px+ → xl for dialogs or pill for capsules.
- 99px → pill.

The workbench sheet changes weights only.

- [ ] **Step 4: Run the tests and confirm they pass**

Run: `node --test tests/design-tokens.test.mjs && npm run lint`
Expected: 2 tests pass; lint is clean.

- [ ] **Step 5: Commit** — `git commit -m "Keep interface weights and corners on one scale"`

### Task 2: One primary style

**Files:**
- Create: `tests/e2e/visual-polish.spec.ts` (header above, then this test)
- Modify: `app/globals.css`: `.confirm-button`, `.run-button`, `.confirmation-submit` and their hovers
- Modify: `components/MermaidWorkbench.css`: `.workbench-ai-run`, `.canvas-tool-group.primary-tools button:first-child` and their hovers

**Interfaces:** consumes nothing new.

- [ ] **Step 1: Write the failing test**

```ts
test('primary actions share the Save style', async ({ page }) => {
  await launchDocument(page, draft);
  expect(await style(page.locator('.topbar .header-primary'), 'background-color')).toBe(ink);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const save = page.getByRole('dialog', { name: '模型连接', exact: true }).locator('.confirm-button');
  expect(await style(save, 'background-color')).toBe(ink);
  expect(await style(save, 'opacity')).toBe('0.48'); // still disabled: the form is empty
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('.workspace-assistant-toggle').click();
  expect(await style(page.locator('.assistant-panel .run-button'), 'background-color')).toBe(ink);
  await page.locator('.workspace-assistant-toggle').click();
  await openDiagram(page);
  const add = page.locator('.canvas-tool-group.primary-tools button').first();
  expect(await style(add, 'background-color')).toBe(ink);
  expect(await style(page.locator('.mermaid-workbench .confirm-button'), 'background-color')).toBe(ink);
  await page.locator('.workbench-tabs').getByRole('button', { name: 'AI 辅助', exact: true }).click();
  expect(await style(page.locator('.workbench-ai-run'), 'background-color')).toBe(ink);
  await showCanvas(page);
  await add.click();
  await page.getByRole('button', { name: '关闭图表工作台', exact: true }).click();
  expect(await style(page.locator('.confirmation-submit.destructive'), 'background-color')).toBe('rgb(169, 79, 72)');
});
```

- [ ] **Step 2: Run it and confirm it fails**

Run: `npx playwright test tests/e2e/visual-polish.spec.ts -g "primary actions" --trace off`
Expected: FAIL in both browsers: expected `rgb(32, 36, 44)`, received `rgb(54, 95, 157)`.

- [ ] **Step 3: Implement**

The five selectors get `border-color: var(--ink); background: var(--ink); color: var(--white)`. Their hovers use `--ink-soft`. The `.confirmation-submit` base rule takes ink; `.destructive` keeps its own red rules, which come later and are more specific.

- [ ] **Step 4: Run it and confirm it passes**

Run: the same command. Expected: 2 passed.

- [ ] **Step 5: Commit** — `git commit -m "Use ink for every primary action"`

### Task 3: One top-bar height and drawn selects

**Files:**
- Modify `app/globals.css`:
  - `:root` gets `--select-chevron`
  - `.document-control` becomes 34px with `--radius-md`
  - `.model-connect` takes the secondary style
  - `.header-model-switcher:has(.model-connect) { min-width: 0 }`
  - `.language-switcher`, including its 560px rule
  - `.language-settings select`, `.model-switcher select`, `.assistant-compact-action select`
- Modify `components/DocumentQuestions.css`: `.question-tools select`
- Modify `components/Collaboration.css`: split `.collab-fields select` into its own rule
- Test: `tests/design-tokens.test.mjs` and `tests/e2e/visual-polish.spec.ts`

**Interfaces:**
- Consumes: `--radius-md` (Task 1), plus `source` and `interfaceSheets` (Task 1's test file).
- Produces: `--select-chevron`, the lucide chevron `m6 9 6 6 6-6` stroked `#586170` at 14px.

- [ ] **Step 1: Write the failing tests**

Unit test, appended to `tests/design-tokens.test.mjs`:

```js
const selectBoxes = ['.language-switcher', '.language-settings select', '.model-switcher select', '.assistant-compact-action select', '.question-tools select', '.collab-fields select'];
const rules = () => interfaceSheets.flatMap(file => [...source(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selectors, body]) => ({ selectors: selectors.split(',').map(selector => selector.trim()), body })));

test('interface select boxes draw their own control, and only select boxes get the chevron', () => {
  const all = rules();
  for (const box of selectBoxes) assert.ok(all.some(rule => rule.selectors.includes(box) && /appearance:\s*none/.test(rule.body) && /var\(--select-chevron\)/.test(rule.body)), `${box} keeps the native control`);
  for (const rule of all.filter(rule => /var\(--select-chevron\)/.test(rule.body) && !rule.selectors.includes(':root')))
    assert.deepEqual(rule.selectors.filter(selector => !selectBoxes.includes(selector)), [], 'the chevron is drawn on a non-select');
});
```

E2E tests:

```ts
async function saveModel(page: Page, name: string) {
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '模型连接', exact: true });
  await dialog.getByLabel('配置名称', { exact: true }).fill(name);
  await dialog.getByLabel('API 地址', { exact: true }).fill('http://127.0.0.1:1/v1');
  await dialog.getByLabel('模型名称', { exact: true }).fill('synthetic-model');
  await dialog.getByLabel('API 密钥', { exact: true }).fill('acceptance-placeholder-no-real-credential');
  await dialog.getByRole('button', { name: '安全保存', exact: true }).click();
  await expect(page.locator('.header-model-switcher select')).toBeVisible();
}
const topBarHeights = (page: Page) => page.locator('.topbar').evaluate(bar => [...bar.querySelectorAll(
  '.document-control, .language-switcher, .header-model-switcher :is(.model-connect, select), .header-menu-trigger, .header-primary, .header-settings')]
  .filter(el => el.getClientRects().length).map(el => Math.round(el.getBoundingClientRect().height)));
const drawn = (locator: Locator) => locator.evaluate(el => { const s = getComputedStyle(el);
  return { appearance: s.appearance, chevron: s.backgroundImage.includes('data:image/svg+xml'), room: Number.parseFloat(s.paddingRight) >= 24 }; });
const drawnControl = { appearance: 'none', chevron: true, room: true };

test('top-bar controls share one height', async ({ page }) => {
  await launchDocument(page, draft);
  for (const width of [1440, 900]) {
    await page.setViewportSize({ width, height: 900 });
    const heights = await topBarHeights(page);
    expect(heights.length, `controls at ${width}px`).toBe(7);
    expect([...new Set(heights)], `heights at ${width}px`).toEqual([34]);
  }
  await saveModel(page, 'Synthetic profile with a long descriptive name');
  expect([...new Set(await topBarHeights(page))]).toEqual([34]);
});

test('workspace selects draw their own control', async ({ page }) => {
  await launchDocument(page, draft);
  const language = page.locator('.topbar .language-switcher');
  for (const width of [1440, 390]) {
    await page.setViewportSize({ width, height: 844 });
    expect(await drawn(language), `language at ${width}px`).toEqual(drawnControl);
  }
  await language.focus();
  expect(await style(language, 'outline-style')).toBe('solid');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  expect(await drawn(page.locator('#interface-language'))).toEqual(drawnControl);
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await page.locator('.workspace-assistant-toggle').click();
  await page.locator('.assistant-panel').getByRole('button', { name: '文档问答', exact: true }).click();
  expect(await drawn(page.locator('.question-tools select'))).toEqual(drawnControl);
  await saveModel(page, 'Synthetic profile with a long descriptive name');
  expect(await drawn(page.locator('.header-model-switcher select'))).toEqual(drawnControl);
  await shareAction(page, '共享此文档');
  const input = page.locator('.collab-fields input:not([type=checkbox])').first();
  await expect(input).toBeVisible();
  expect(await style(input, 'background-image')).toBe('none');
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `node --test tests/design-tokens.test.mjs; npx playwright test tests/e2e/visual-polish.spec.ts -g "top-bar|selects" --trace off`
Expected:
- The unit select test FAILS with "`.language-switcher` keeps the native control".
- The heights test FAILS with a 36px document control.
- The selects test FAILS with `appearance: 'auto'`.

- [ ] **Step 3: Implement**

- **Each select box rule:**
  - Add `appearance: none; -webkit-appearance: none`.
  - Use a background shorthand that includes the chevron: `<colour> var(--select-chevron) no-repeat right 9px center / 14px`.
  - Give 28px right padding (34px for the settings select).
- **Hover rules** change only `background-color`.
- **At ≤560px**, the language switcher pads `0 22px 0 6px`.
- **Secondary model button:** `.model-connect` takes `--line`, `--white`, `--ink`, weight 600 and `--radius-md`. Its hover uses `--line-strong` and `--paper`.
- **Model selector:** the top-bar `.model-switcher select` is white with ink text at weight 600. The settings and assistant selects keep their surfaces.

- [ ] **Step 4: Run them and confirm they pass**

Run: the same commands. Expected: all pass in both browsers.

- [ ] **Step 5: Commit** — `git commit -m "Give the top bar one height and draw select boxes"`

### Task 4: Surfaces, focus and leftover greens

**Files:**
- Modify `app/globals.css`:
  - `:root` gets `--shadow-md` (`0 12px 32px rgb(25 34 52 / 12%)`) and `--focus-ring`
  - `.pane-header` and `.preview-header`
  - `.header-menu-popover` and its rows
  - `.field-group input:focus`
  - `.provider-option.selected`, `.provider-radio`
  - `.security-card`, `.settings-footer`, `.confirmation-dialog` and its footer
  - `.profile-list button.selected`, `.preview-empty > span`
  - `.drop-overlay`, `.toast`, `.toast.success`, `.toast.info`
  - `.assistant-compose > textarea:focus`
- Test: `tests/e2e/visual-polish.spec.ts`

**Interfaces:** consumes `--radius-lg` and `--radius-xl` (Task 1).

- [ ] **Step 1: Write the failing tests**

```ts
test('editor and preview headers share one surface', async ({ page }) => {
  await launchDocument(page, draft);
  expect(await style(page.locator('.editor-header'), 'background-color')).toBe('rgb(255, 255, 255)');
  expect(await style(page.locator('.preview-header'), 'background-color')).toBe('rgb(255, 255, 255)');
});

test('focus and selection in settings use the accent', async ({ page }) => {
  await launchDocument(page, draft);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '模型连接', exact: true });
  const name = dialog.getByLabel('配置名称', { exact: true });
  await name.focus();
  expect(await style(name, 'border-top-color')).toBe(accent);
  expect(await style(dialog.locator('.provider-option.selected'), 'border-top-color')).toBe(accentLine);
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx playwright test tests/e2e/visual-polish.spec.ts -g "surface|accent" --trace off`
Expected: FAIL with `rgba(255, 255, 255, 0.86)`, `rgb(247, 248, 250)`, `rgb(117, 167, 142)` and `rgb(114, 167, 141)`.

- [ ] **Step 3: Implement** the mapping in the spec's "Leftover greens become tokens" list. Then:
  - Pane headers become `--white`.
  - Menus use `--radius-lg` and `--shadow-md`, with rows at weight 500.
  - Both dialog types use `--radius-xl` and `--shadow-lg`.
  - The drop overlay uses a dashed `--accent-line` border on `rgb(237 242 250 / 94%)`.

- [ ] **Step 4: Run them and confirm they pass** — the same command; 4 passed.

- [ ] **Step 5: Commit** — `git commit -m "Match pane surfaces and use the accent for focus and selection"`

### Task 5: Quotes, code blocks and the diagram toolbar

**Files:**
- Modify `app/globals.css`:
  - `:root` gets `--font-sans`, which `body` uses
  - `.mermaid-toolbar`, `.diagram-label`, `.diagram-actions .diagram-zoom-value`
  - `.markdown-body blockquote`, `.markdown-body pre`, `.markdown-body th`
- Test: `tests/e2e/visual-polish.spec.ts`

**Interfaces:** consumes nothing new.

- [ ] **Step 1: Write the failing tests**

```ts
test('the diagram toolbar uses the interface font in sentence case', async ({ page }) => {
  await launchDocument(page, draft);
  const label = page.locator('.preview-pane .diagram-label');
  await expect(label).toBeVisible();
  expect(await label.innerText()).toBe('Mermaid');
  expect(await style(page.locator('.preview-pane .mermaid-toolbar'), 'font-family')).toBe(await style(page.locator('body'), 'font-family'));
});

test('preview quotes are marked by a rule, not a box', async ({ page }) => {
  await launchDocument(page, draft);
  const quote = page.locator('.preview-pane blockquote');
  expect(await style(quote, 'border-left-width')).toBe('3px');
  expect(await style(quote, 'border-top-width')).toBe('0px');
  expect(await style(quote, 'background-color')).toBe('rgba(0, 0, 0, 0)');
});
```

- [ ] **Step 2: Run them and confirm they fail**

Run: `npx playwright test tests/e2e/visual-polish.spec.ts -g "toolbar|quotes" --trace off`
Expected: FAIL with `MERMAID`, a monospace family, `1px` and `rgb(247, 248, 250)`.

- [ ] **Step 3: Implement**

- **Diagram toolbar:**
  - Put the font on `.mermaid-toolbar`, not on `.mermaid-diagram`.
  - The label gets `text-transform: none; letter-spacing: 0`.
  - The zoom value gets `font-variant-numeric: tabular-nums`.
- **Quotes:** `padding: 2px 0 2px 16px; border: 0; border-left: 3px solid var(--line-strong); border-radius: 0; background: transparent`.
- **Code blocks:** `pre { box-shadow: none }`.
- **Table headers:** `th { letter-spacing: 0 }`.

- [ ] **Step 4: Run them and confirm they pass**

1. Run the same command, then `npx playwright test tests/e2e/workspace-layout.spec.ts -g "diagram" --trace off`.
   Expected: all pass.
2. Then compare an SVG label's computed `font-family` and the smallest label size before and after on the welcome document. The values should be equal; record them in the ledger.

- [ ] **Step 5: Commit** — `git commit -m "Mark quotes with a rule and set the diagram toolbar in the interface font"`

### Task 6: DESIGN.md

**Files:** Modify `DESIGN.md` (the token table and the Interaction section).

- [ ] **Step 1: Edit**

- **Ink row:** "Primary text / primary actions".
- **New rows:**
  - Corners: `--radius-xs`…`--radius-xl` with their values, and `--radius-pill`.
  - Menus: `--shadow-md`.
  - Dialogs: `--shadow-lg`.
  - Focus ring: `--focus-ring`.
- **Interaction:** add one sentence: "Primary actions use ink; destructive confirmations use red; blue marks selection, focus and links."

- [ ] **Step 2: Check** that links stay repository-relative and that the token values match `app/globals.css`.

Run: `grep -nE "radius|shadow-md|focus-ring" DESIGN.md app/globals.css | head -20`

- [ ] **Step 3: Commit** — `git commit -m "Document the polished tokens and the primary action role"`

### Task 7: Verification and publication

- [ ] **Step 1: Static and unit checks**

Run: `npm run lint && npm run typecheck && npm run test:mermaid && npm run test:fixtures && npm run test:collab`
Expected: all pass. As before, collaboration shows 2 skips for the archived packages.

- [ ] **Step 2: Layout-sensitive specs first, in both browsers**

Run: `npx playwright test tests/e2e/visual-polish.spec.ts tests/e2e/workspace-layout.spec.ts tests/e2e/workspace-ux.spec.ts tests/e2e/focus-workspace.spec.ts --trace off`
Expected: all pass.

- [ ] **Step 3: Full suite**

Run: `npx playwright test --trace off > outputs/visual-polish/full-run.log 2>&1`
Expected: there are no failures beyond the 21 recorded canvas failures and the known save flake. Name every failure in the report.

- [ ] **Step 4: Visual check**

Capture Chinese and English at 1440×900, 900×700 and 390×844 into `outputs/visual-polish/final-*`. Compare them with the approved spike.

- [ ] **Step 5: Finish**

1. Do a whole-branch review.
2. Run the privacy inspection of every outgoing commit, following AGENTS.md.
3. Push `codex/shared-attachment-viewer`.
4. Update PR #50's title and body (Changes and Test plan).
