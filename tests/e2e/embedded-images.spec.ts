import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { draftSource, launchDocument, savedSource } from './helpers';

const icon = readFileSync(new URL('../fixtures/assets/中文 图标.png', import.meta.url));
const embed = (type: string, data: Buffer | string) => `data:${type};base64,${Buffer.from(data).toString('base64')}`;
const png = embed('image/png', icon);

// A broken image has no natural width, so this checks decoded pixels.
const widths = (page: Page) => page.locator('.preview-pane .markdown-body img')
  .evaluateAll(images => images.map(image => (image as HTMLImageElement).naturalWidth));

test('base64 images display in every Markdown form and leave the source alone', async ({ page }) => {
  const source = `# Synthetic\n\n![Inline](${png})\n\n![Reference][figure]\n\n<img src="${png}" alt="HTML">\n\n`
    + `\`\`\`html\n<img src="${png}">\n\`\`\`\n\n[figure]: <${png}>\n`;
  await launchDocument(page, source);
  await expect.poll(() => widths(page)).toEqual([32, 32, 32]);
  for (const name of ['Inline', 'Reference', 'HTML']) {
    await expect(page.locator('.preview-pane').getByRole('img', { name, exact: true })).toBeVisible();
  }
  await expect(page.locator('.preview-code-block code')).toHaveText(`<img src="${png}">`);
  expect(await savedSource(page)).toBe(source);
});

for (const [kind, data] of [
  ['damaged', 'data:image/png;base64,AAAA'],
  ['not an image', embed('text/html', '<b>Synthetic</b>')],
  ['not base64', 'data:image/svg+xml,%3Csvg%20xmlns=%22http://www.w3.org/2000/svg%22/%3E'],
]) {
  test(`image data that is ${kind} shows an error until it is replaced`, async ({ page }) => {
    await launchDocument(page, `![Synthetic](${data})`);
    const error = page.locator('.preview-pane .preview-image-error');
    await expect(error).toHaveText('Synthetic — 图片数据已损坏或格式不受支持');
    await expect(error).not.toHaveAttribute('title');
    await page.locator('.cm-content').fill(`![Synthetic](${png})`);
    await expect.poll(() => widths(page)).toEqual([32]);
    await expect(error).toHaveCount(0);
  });
}

test('an image without a usable source is not reported as loading', async ({ page }) => {
  await launchDocument(page, '![Synthetic](file:///synthetic/figure.png)');
  await expect(page.locator('.preview-pane .preview-image-error')).toHaveText('Synthetic — 图片加载失败，请检查路径和文件是否存在');
});

test('replacing only the data of an image updates the preview', async ({ page }) => {
  const vector = (width: number) => embed('image/svg+xml', `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="24"/>`);
  await launchDocument(page, `![Synthetic](${vector(48)})`);
  await expect.poll(() => widths(page)).toEqual([48]);
  await page.locator('.cm-content').fill(`![Synthetic](${vector(64)})`);
  await expect.poll(() => widths(page)).toEqual([64]);
});

test('a document made large by its images stays on one page and edits the right diagram', async ({ page }) => {
  // Decoders ignore bytes after the end of a PNG.
  const heavy = embed('image/png', Buffer.concat([icon, Buffer.alloc(300 * 1024, 'Synthetic pixels')]));
  const before = Array.from({ length: 8 }, (_, i) => `## Synthetic ${i + 1}\n\n![Figure](${heavy})\n\n`).join('');
  const after = `\n![Last](${heavy})\n`;
  await launchDocument(page, before + '```mermaid\nflowchart LR\n  A[Draft] --> B[Review]\n```\n' + after);
  await expect.poll(() => widths(page)).toEqual(Array(9).fill(32));
  await expect(page.locator('.preview-pagination')).toHaveCount(0);
  await expect(page.locator('.preview-pane .markdown-body')).not.toContainText('base64');
  await page.getByRole('button', { name: '在可视化画布中编辑图表', exact: true }).click();
  await draftSource(page);
  await page.getByRole('textbox', { name: 'Mermaid 源码编辑器', exact: true }).fill('flowchart LR\n  A[Edited] --> B[Review]');
  await page.getByRole('button', { name: '应用到文档', exact: true }).click();
  await expect(page.locator('.mermaid-workbench')).toHaveCount(0);
  expect(await savedSource(page)).toBe(before + '```mermaid\nflowchart LR\n  A[Edited] --> B[Review]\n```\n' + after);
});
