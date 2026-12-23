import { expect, test, type Page } from '@playwright/test';
import fixtures from '../fixtures/canvas-navigation-templates.json' with { type: 'json' };
import { launchDocument, setLanguage } from './helpers';

const wrap = (source: string) => `# Synthetic diagram\n\n\`\`\`mermaid\n${source}\n\`\`\`\n`;
const flow = wrap('flowchart LR\n  A[Synthetic start] --> B{Synthetic choice}\n  B --> C[Synthetic end]\n  C --> A');
const editor = (page: Page) => page.locator('.mermaid-workbench');
/** Diagrams still being drawn push the later ones down, so a click can miss. */
async function open(page: Page, index = 0) {
  await expect(async () => {
    if (!await editor(page).count()) await page.locator('.preview-pane .diagram-edit-action').nth(index).click();
    await expect(page.locator('.mermaid-canvas-node').first()).toBeVisible({ timeout: 2000 });
  }).toPass();
}
/** How tall a row is, and at how many heights its controls sit. */
const row = (page: Page, selector: string) => page.locator(selector).evaluate(element => {
  const middles = [...element.querySelectorAll('button')].filter(button => button.getClientRects().length).map(button => {
    const box = button.getBoundingClientRect(); return Math.round(box.top + box.height / 2);
  });
  return { lines: middles.filter((middle, index) => !middles.slice(0, index).some(other => Math.abs(other - middle) <= 2)).length, height: element.getBoundingClientRect().height };
});

for (const locale of ['zh-CN', 'en'] as const) {
  test(`every kind of diagram keeps both tool rows on one line at 1440px (${locale})`, async ({ page }) => {
    test.setTimeout(90_000);
    await launchDocument(page, fixtures.templates.map(item => wrap(item.source)).join('\n'));
    await page.setViewportSize({ width: 1440, height: 900 });
    if (locale === 'en') await setLanguage(page, 'en');
    for (const [index, item] of fixtures.templates.entries()) {
      await open(page, index);
      for (const selector of ['.canvas-primary-tools', '.canvas-tool-shelf']) {
        const { lines, height } = await row(page, selector);
        expect(lines, `${item.template} ${selector}`).toBe(1);
        expect(height, `${item.template} ${selector}`).toBeLessThanOrEqual(48);
      }
      await page.keyboard.press('Escape');
      await expect(editor(page)).toHaveCount(0);
    }
  });
}

test('directions show as icons and keep their names', async ({ page }) => {
  await launchDocument(page, flow);
  await open(page);
  const directions = page.getByRole('group', { name: '图表方向', exact: true });
  await expect(directions.getByRole('button')).toHaveText(['', '', '', '']);
  for (const name of ['向下', '向右', '向上', '向左']) {
    await expect(directions.getByRole('button', { name, exact: true })).toHaveAttribute('title', name);
  }
  await expect(directions.getByRole('button', { name: '向右', exact: true })).toHaveAttribute('aria-pressed', 'true');
});

test('counts and hints read as sentences in English, and as before in Chinese', async ({ page }) => {
  await launchDocument(page, [flow, wrap('flowchart LR\n  A[Synthetic only]'), wrap('erDiagram\n  SyntheticAlpha ||--o{ SyntheticBeta : creates')].join('\n'));
  const counts = async (index: number) => {
    await open(page, index);
    const text = await page.locator('.canvas-editor-status > span').first().innerText();
    const hint = await page.locator('.canvas-idle-hint strong').innerText();
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
    return [text, hint];
  };
  expect(await counts(0)).toEqual(['3 个节点 · 3 条连线', '选择一个节点或连线']);
  await setLanguage(page, 'en');
  expect(await counts(0)).toEqual(['3 nodes · 3 edges', 'Select a node or edge']);
  expect((await counts(1))[0]).toBe('1 node · 0 edges');
  expect(await counts(2)).toEqual(['2 entities · 1 relation', 'Select an entity or relation']);
  await open(page, 2);
  await page.locator('.mermaid-canvas-node').first().click();
  await expect(page.locator('.canvas-detail-add')).toHaveText('Add field');
  await page.keyboard.press('Escape'); await page.keyboard.press('Escape');
  await expect(editor(page)).toHaveCount(0);
  await open(page, 0);
  await page.locator('.canvas-edge-hit').first().click({ force: true });
  await expect(page.locator('.canvas-context-bar').getByRole('button', { name: 'Reverse edge', exact: true })).toBeVisible();
  await expect(page.locator('.canvas-context-bar').getByRole('button', { name: 'Add description', exact: true })).toBeVisible();
});

test('property buttons share their column edges', async ({ page }) => {
  await launchDocument(page, [flow, wrap('sequenceDiagram\n  participant A as Synthetic one\n  participant B as Synthetic two\n  A->>B: Synthetic message')].join('\n'));
  for (const locale of ['zh-CN', 'en'] as const) for (const width of [1440, 900]) {
    if (locale === 'en') await setLanguage(page, 'en');
    await page.setViewportSize({ width, height: 900 });
    for (const index of [0, 1]) {
      await open(page, index);
      for (const target of [page.locator('.mermaid-canvas-node').first(), page.locator('.canvas-edge-label').first()]) {
        if (!await target.count()) continue;
        await target.click();
        const edges = await page.locator('.canvas-context-bar').evaluate(bar => {
          const inside = bar.getBoundingClientRect();
          return [...bar.querySelectorAll('button:not(.danger)')].map(button => { const box = button.getBoundingClientRect(); return { left: Math.round(box.left - inside.left), width: Math.round(box.width) }; });
        });
        expect(edges.length).toBeGreaterThan(2);
        expect(new Set(edges.map(edge => edge.left)).size, `${locale} ${width}px diagram ${index}`).toBe(2);
        expect(Math.max(...edges.map(edge => edge.width)) - Math.min(...edges.map(edge => edge.width)), `${locale} ${width}px diagram ${index}`).toBeLessThanOrEqual(1);
      }
      await page.keyboard.press('Escape');
      if (await editor(page).count()) await page.keyboard.press('Escape');
      await expect(editor(page)).toHaveCount(0);
    }
  }
});

const palette = {
  light: { step: 'rgb(227, 241, 247)', stepLine: 'rgb(63, 141, 172)', sand: 'rgb(251, 242, 216)', edge: 'rgb(76, 116, 134)', ai: 'rgb(160, 32, 107)' },
  dark: { step: 'rgb(27, 60, 75)', stepLine: 'rgb(99, 177, 206)', sand: 'rgb(59, 52, 29)', edge: 'rgb(143, 179, 194)', ai: 'rgb(242, 155, 203)' },
};
for (const theme of ['light', 'dark'] as const) {
  test(`steps, decisions, edges and AI take the ${theme} colours`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: theme });
    await launchDocument(page, flow);
    await open(page);
    const style = (selector: string, property: string, pseudo?: string) => page.locator(selector).first().evaluate((element, [property, pseudo]) => getComputedStyle(element, pseudo || null).getPropertyValue(property), [property, pseudo ?? '']);
    const colours = palette[theme];
    expect(await style('.mermaid-canvas-node:not(.shape-decision)', 'background-color')).toBe(colours.step);
    expect(await style('.mermaid-canvas-node:not(.shape-decision)', 'border-top-color')).toBe(colours.stepLine);
    expect(await style('.mermaid-canvas-node.shape-decision', 'background-color', '::before')).toBe(colours.sand);
    expect(await style('.canvas-edge-visible', 'stroke')).toBe(colours.edge);
    // The selected tab stands above its track.
    const light = (colour: string) => colour.match(/\d+/g)!.slice(0, 3).map(Number).reduce((sum, value) => sum + value, 0);
    expect(light(await style('.workbench-tabs button.active', 'background-color')) - light(await style('.workbench-tabs', 'background-color'))).toBeGreaterThan(20);
    expect(await style('.workbench-tabs button:nth-child(3) svg', 'color')).toBe(colours.ai);
    await page.locator('.workbench-tabs').getByRole('button', { name: 'AI 辅助', exact: true }).click();
    expect(await style('.workbench-ai-run', 'background-color')).toBe(colours.ai);
  });
}

test('the smallest window shows the whole editor, clear of the window buttons on a Mac', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }));
  await launchDocument(page, flow);
  await expect(page.locator('html')).toHaveAttribute('data-window-buttons', /.*/);
  for (const [width, height] of [[900, 600], [1200, 800], [1440, 900]]) {
    await page.setViewportSize({ width, height });
    await open(page);
    await expect(editor(page).getByRole('button', { name: '应用到文档', exact: true })).toBeInViewport({ ratio: 1 });
    const box = (await editor(page).boundingBox())!;
    expect(box.y + box.height, `${width}×${height}`).toBeLessThanOrEqual(height);
    const title = (await page.locator('#mermaid-workbench-title').boundingBox())!;
    expect(title.x >= 80 || title.y >= 36, `${width}×${height}: title at ${title.x}, ${title.y}`).toBe(true);
    await page.keyboard.press('Escape');
    await expect(editor(page)).toHaveCount(0);
  }
});
