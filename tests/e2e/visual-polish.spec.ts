import { expect, test, type Locator } from '@playwright/test';
import { launchDocument, openDiagram, showCanvas } from './helpers';

const ink = 'rgb(32, 36, 44)';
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
