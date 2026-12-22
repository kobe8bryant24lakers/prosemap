import { expect, test, type Locator, type Page } from '@playwright/test';
import { draftSource, launchDocument, openDiagram, showCanvas } from './helpers';

// The Chart palette from the design: page, step and decision colours in each theme.
const light = { page: 'rgb(255, 255, 255)', step: 'rgb(227, 241, 247)' };
const dark = { page: 'rgb(19, 38, 48)', step: 'rgb(27, 60, 75)' };
const plain = '# Synthetic theme check\n\n```mermaid\nflowchart LR\n  A[Synthetic start] --> B[Synthetic end]\n```\n';
const style = (locator: Locator, property: string) => locator.evaluate((element, name) => getComputedStyle(element).getPropertyValue(name), property);
const pageColour = (page: Page) => style(page.locator('body'), 'background-color');
const stepColours = (page: Page) => page.locator('.preview-pane .mermaid-svg .node > rect').evaluateAll(steps => [...new Set(steps.map(step => getComputedStyle(step).fill))]);

async function chooseAppearance(page: Page, name: '跟随系统' | '浅色' | '深色') {
  await page.getByRole('button', { name: '设置', exact: true }).click();
  await page.getByRole('radio', { name, exact: true }).check({ force: true });
}
const closeSettings = (page: Page) => page.keyboard.press('Escape');

test('the app follows the system theme while it runs', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await launchDocument(page, plain);
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toBeVisible();
  expect(await pageColour(page)).toBe(light.page);
  await expect.poll(() => stepColours(page)).toEqual([light.step]);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => pageColour(page)).toBe(dark.page);
  await expect.poll(() => stepColours(page)).toEqual([dark.step]);
  expect(await style(page.locator('.editor-surface .cm-editor'), 'background-color')).toBe(dark.page);
});

test('a chosen theme applies at once, survives a restart and can go back to the system', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await launchDocument(page, plain);
  await chooseAppearance(page, '深色');
  await expect.poll(() => pageColour(page)).toBe(dark.page); // before the dialog closes
  await closeSettings(page);
  await page.reload();
  expect(await pageColour(page)).toBe(dark.page);
  await expect.poll(() => stepColours(page)).toEqual([dark.step]);
  await chooseAppearance(page, '跟随系统');
  await expect.poll(() => pageColour(page)).toBe(light.page);
  await page.getByRole('radio', { name: '跟随系统', exact: true }).press('ArrowRight');
  await expect(page.getByRole('radio', { name: '浅色', exact: true })).toBeChecked();
});

test('a diagram with its own colours keeps a light page in dark mode', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'dark' });
  await launchDocument(page, plain + '\n```mermaid\nflowchart LR\n  C[Synthetic own] --> D[Synthetic plain]\n  style C fill:#ffffcc\n```\n');
  const [ordinary, own] = [page.locator('.preview-pane .mermaid-diagram').nth(0), page.locator('.preview-pane .mermaid-diagram').nth(1)];
  await expect(own.locator('.mermaid-svg svg')).toBeVisible();
  await expect(ordinary.locator('.mermaid-svg svg')).toBeVisible();
  expect(await style(own.locator('.mermaid-canvas'), 'background-color')).toBe(light.page);
  expect(await style(ordinary.locator('.mermaid-canvas'), 'background-color')).toBe(dark.page);
  expect(await own.locator('.node > rect').evaluateAll(steps => steps.map(step => getComputedStyle(step).fill))).toEqual(['rgb(255, 255, 204)', light.step]);
  expect(await style(own.locator('.nodeLabel').first(), 'color')).toBe('rgb(15, 39, 51)');
});

test('switching themes while diagrams draw never leaves mixed colours', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  const many = Array.from({ length: 6 }, (_, i) => '```mermaid\nflowchart LR\n  ' + Array.from({ length: 8 }, (_, step) => `N${step}[Synthetic ${i}.${step}] --> N${step + 1}[Synthetic ${i}.${step + 1}]`).join('\n  ') + '\n```\n').join('\n');
  await launchDocument(page, '# Synthetic theme race\n\n' + many);
  for (const colorScheme of ['dark', 'light', 'dark'] as const) { await page.emulateMedia({ colorScheme }); await page.waitForTimeout(120); }
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toHaveCount(6);
  await expect.poll(() => stepColours(page)).toEqual([dark.step]);
  const lines = await page.locator('.preview-pane .mermaid-svg .flowchart-link').evaluateAll(edges => [...new Set(edges.map(edge => getComputedStyle(edge).stroke))]);
  expect(lines).toEqual(['rgb(143, 179, 194)']);
});

test('switching themes keeps an unapplied diagram draft and recolours the canvas', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' });
  await launchDocument(page, plain);
  await openDiagram(page);
  await page.locator('.canvas-tool-group.primary-tools button').first().click();
  const draft = await draftSource(page);
  expect(draft.match(/\[/g)!.length).toBe(3);
  await showCanvas(page);
  const step = page.locator('.mermaid-canvas-node').first();
  expect(await style(step, 'background-color')).toBe(light.step);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => style(step, 'background-color')).toBe(dark.step);
  expect(await draftSource(page)).toBe(draft);
});
