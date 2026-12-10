import { expect, test, type Locator, type Page } from '@playwright/test';
import { launchDocument, openDiagram, shareAction, showCanvas } from './helpers';

const ink = 'rgb(32, 36, 44)';
const accent = 'rgb(54, 95, 157)';
const accentLine = 'rgb(189, 205, 229)';
const draft = '# Synthetic polish check\n\n> Synthetic quoted line.\n\n```mermaid\nflowchart LR\n  A[Synthetic start] --> B[Synthetic end]\n```\n';
const style = (locator: Locator, property: string) => locator.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);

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
  // Destructive confirmations keep their red.
  await showCanvas(page);
  await add.click();
  await page.getByRole('button', { name: '关闭图表工作台', exact: true }).click();
  expect(await style(page.locator('.confirmation-submit.destructive'), 'background-color')).toBe('rgb(169, 79, 72)');
});

async function saveModel(page: Page, name: string) {
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: '模型连接', exact: true });
  await dialog.getByLabel('配置名称', { exact: true }).fill(name);
  await dialog.getByLabel('API 地址', { exact: true }).fill('http://127.0.0.1:1/v1');
  await dialog.getByLabel('模型名称', { exact: true }).fill('synthetic-model');
  await dialog.getByLabel('API 密钥', { exact: true }).fill('acceptance-placeholder-no-real-credential');
  await dialog.getByRole('button', { name: '安全保存', exact: true }).click();
  await expect(dialog).toBeHidden();
  await expect(page.locator('.header-model-switcher select')).toBeVisible();
}
const topBarHeights = (page: Page) => page.locator('.topbar').evaluate(bar => [...bar.querySelectorAll(
  '.document-control, .language-switcher, .header-model-switcher :is(.model-connect, select), .header-menu-trigger, .header-primary, .header-settings')]
  .filter(el => el.getClientRects().length).map(el => Math.round(el.getBoundingClientRect().height)));
const drawn = (locator: Locator) => locator.evaluate(el => {
  const s = getComputedStyle(el);
  return { appearance: s.appearance, chevron: s.backgroundImage.includes('data:image/svg+xml'), room: Number.parseFloat(s.paddingRight) >= 24 };
});
const drawnControl = { appearance: 'none', chevron: true, room: true };

test('top-bar controls share one height', async ({ page }) => {
  await launchDocument(page, draft);
  for (const width of [1440, 900]) {
    await page.setViewportSize({ width, height: 900 });
    const heights = await topBarHeights(page);
    expect(heights.length, `controls at ${width}px`).toBe(7);
    expect([...new Set(heights)], `heights at ${width}px`).toEqual([34]);
  }
  // A saved model replaces Manage models with a selector of the same height.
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
  // Text fields that share the sharing dialog's rules get no chevron.
  await shareAction(page, '加入共享文档');
  const invite = page.locator('.collab-fields input[type=url]');
  await expect(invite).toBeVisible();
  expect(await style(invite, 'background-image')).toBe('none');
});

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

test('the diagram loading spinner draws its track in the accent line colour', async ({ page }) => {
  await launchDocument(page, draft);
  // The spinner shows only while a diagram renders, so check its rule on the same markup.
  const colours = await page.locator('.preview-pane .markdown-body').evaluate(body => {
    const loading = body.appendChild(document.createElement('span'));
    loading.className = 'mermaid-loading';
    const spinner = getComputedStyle(loading.appendChild(document.createElement('i')));
    const result = { track: spinner.borderBottomColor, head: spinner.borderTopColor };
    loading.remove();
    return result;
  });
  expect(colours).toEqual({ track: accentLine, head: accent });
});

test('select boxes show the system arrow in forced-colors mode', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await launchDocument(page, draft);
  const systemControl = { appearance: 'auto', chevron: false };
  expect(await drawn(page.locator('.topbar .language-switcher'))).toMatchObject(systemControl);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  expect(await drawn(page.locator('#interface-language'))).toMatchObject(systemControl);
});
