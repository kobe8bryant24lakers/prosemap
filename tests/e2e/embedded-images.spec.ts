import { test, expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';
import { chooseAction, connectModel, draftSource, editorSource, launchDocument, mod, openAssistant, savedSource } from './helpers';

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

test('a picture has the size that its HTML gives it, and is never stretched', async ({ page }) => {
  const banner = embed('image/svg+xml', '<svg xmlns="http://www.w3.org/2000/svg" width="3000" height="300"/>');
  const picture = (src: string, size: string) => `<img src="${src}" alt="Synthetic" ${size}>\n\n`;
  await launchDocument(page, picture(png, '') + picture(png, 'width="20"') + picture(png, 'height="16"') + picture('./synthetic.png', 'width="24" height="90"') + picture(png, 'width="50%"') + picture(banner, 'width="2000"'));
  const images = page.locator('.preview-pane .markdown-body img');
  await expect(images).toHaveCount(6);
  await expect.poll(() => widths(page)).toEqual([32, 32, 32, 32, 32, 3000]);
  const sizes = await images.evaluateAll(all => all.map(image => { const { width, height } = image.getBoundingClientRect(); return [Math.round(width), Math.round(height)]; }));
  const page100 = await page.locator('.preview-pane .markdown-body').evaluate(body => { const { paddingLeft, paddingRight } = getComputedStyle(body); return body.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight); });
  expect(sizes).toEqual([[32, 32], [20, 20], [16, 16], [24, 24], [Math.round(page100 / 2), Math.round(page100 / 2)], [Math.round(page100), Math.round(page100 / 10)]]);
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

// Decoders ignore bytes after the end of a PNG, so this one displays although most of it is filler.
const large = embed('image/png', Buffer.concat([icon, Buffer.alloc(60 * 1024 - icon.length, 'Synthetic pixels')]));
const labels = (page: Page) => page.locator('.cm-content .cm-image-data');
const caret = (page: Page, at?: number) => page.locator('.cm-content').evaluate((el, at) => {
  const { view } = (el as any).cmTile.root;
  if (at !== undefined) { view.dispatch({ selection: { anchor: at } }); view.focus(); }
  return view.state.selection.main.head as number;
}, at);

test('in the editor an image is one short label, and the document keeps all of its data', async ({ page }) => {
  const source = `Synthetic text.\n\n![Inline](${large} "Title") after\n\n![Reference][figure]\n\n<img src="${large}" alt="HTML">\n\n[figure]: <${large}>\n`;
  await launchDocument(page, source);
  await expect(labels(page)).toHaveText(Array(3).fill('base64 PNG · 60 KB'));
  await expect(page.locator('.cm-line').nth(2)).toHaveText('![Inline](base64 PNG · 60 KB "Title") after');
  const heights = await page.locator('.cm-line').evaluateAll(lines => lines.map(line => line.getBoundingClientRect().height));
  expect(Math.max(...heights), 'every line is one line high').toBeLessThan(heights[0] * 1.2);
  await expect.poll(() => widths(page), 'the preview shows the images').toEqual([32, 32, 32]);
  expect(await savedSource(page)).toBe(source);
  // Writing on the same line, or adding an image, keeps it that way.
  await caret(page, source.indexOf('Inline'));
  await page.keyboard.insertText('An ');
  await caret(page, 0);
  await page.keyboard.insertText(`![First](${large})\n\n`);
  await expect(labels(page)).toHaveText(Array(4).fill('base64 PNG · 60 KB'));
  expect(await editorSource(page)).toBe(`![First](${large})\n\n` + source.replace('Inline', 'An Inline'));
});

test('the caret steps over the label, copying takes the data along and Backspace removes it as a whole', async ({ page }) => {
  const source = `![Figure](${large}) after`, from = source.indexOf('data:'), to = from + large.length;
  await launchDocument(page, source);
  await caret(page, from);
  await page.keyboard.press('ArrowRight');
  expect(await caret(page)).toBe(to);
  await page.keyboard.press('ArrowLeft');
  expect(await caret(page)).toBe(from);
  // A click puts the caret beside the label, and a double click selects the data it stands for.
  await labels(page).click({ position: { x: 4, y: 6 } });
  expect(await caret(page)).toBe(from);
  const selected = () => page.locator('.cm-content').evaluate(el => { const { from, to } = (el as any).cmTile.root.view.state.selection.main; return [from, to]; });
  await labels(page).dblclick();
  expect(await selected()).toEqual([from, to]);
  // The word at the caret would be a hidden one here.
  await caret(page, from);
  await page.keyboard.press(`${mod}+d`);
  expect(await selected()).toEqual([from, to]);
  await page.keyboard.press(`${mod}+a`);
  expect(await page.locator('.cm-content').evaluate(el => {
    const clipboardData = new DataTransfer();
    el.dispatchEvent(new ClipboardEvent('copy', { clipboardData, bubbles: true, cancelable: true }));
    return clipboardData.getData('text/plain');
  })).toBe(source);
  await caret(page, to);
  await page.keyboard.press('Backspace');
  expect(await editorSource(page)).toBe('![Figure]() after');
  await page.keyboard.press(`${mod}+z`);
  expect(await editorSource(page)).toBe(source);
  await expect(labels(page)).toHaveCount(1);
});

test('selecting every occurrence of a word stays out of image data', async ({ page }) => {
  const source = `![image](${large})\n\n![image](${large}) image\n`, photos = source.replaceAll(/(?<!:)image/g, 'photo');
  await launchDocument(page, source);
  const selectFirst = () => page.locator('.cm-content').evaluate(el => { const { view } = (el as any).cmTile.root; view.dispatch({ selection: { anchor: 2, head: 7 } }); view.focus(); });
  await selectFirst();
  // One more press than there are words to find: it changes nothing.
  for (let i = 0; i < 3; i++) await page.keyboard.press(`${mod}+d`);
  await page.keyboard.type('photo');
  expect(await editorSource(page)).toBe(photos);
  for (let i = 0; i < 2; i++) await page.keyboard.press('Backspace');
  expect(await editorSource(page)).toBe(photos.replaceAll('photo', 'pho'));
  await expect(labels(page)).toHaveCount(2);
  await page.keyboard.type('to');
  await selectFirst();
  await page.keyboard.press(`${mod}+Shift+l`);
  await page.keyboard.type('image');
  expect(await editorSource(page)).toBe(source);
});

test('Find and Replace all leave image data alone', async ({ page }) => {
  const zeros = embed('image/png', Buffer.alloc(9000)); // its data is one long run of the letter A
  await launchDocument(page, `AAAA is in an image.\n\n![An image](${zeros})\n`);
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+f`);
  const bar = page.locator('.find-bar');
  await bar.locator('input[name="search"]').fill('AAAA');
  await expect(bar.locator('.find-count')).toHaveText('共 1 处');
  await bar.locator('input[name="search"]').fill('image');
  await expect(bar.locator('.find-count')).toHaveText('共 2 处');
  await bar.locator('input[name="replace"]').fill('picture');
  await bar.getByRole('button', { name: '全部替换', exact: true }).click();
  expect(await editorSource(page)).toBe(`AAAA is in an picture.\n\n![An picture](${zeros})\n`);
  // An expression may still take in a whole image.
  await bar.locator('input[name="regexp"]').check();
  await bar.locator('input[name="search"]').fill('!\\[.*\\]\\(.*\\)');
  await expect(bar.locator('.find-count')).toHaveText('共 1 处');
});

// Alone it is longer than the 100,000 characters that one AI request may have.
const huge = embed('image/png', Buffer.concat([icon, Buffer.alloc(120 * 1024 - icon.length, 'Synthetic pixels')]));

/** A model that answers with the text it was sent, changed by `answer`. What was sent stays in __requests. */
async function connectEcho(page: Page, answer: (sent: string) => string) {
  await page.evaluate(answer => {
    const w = window as any, invoke = w.__TAURI_INTERNALS__.invoke, change = (0, eval)(`(${answer})`);
    w.__requests = [];
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any = {}) => {
      if (command !== 'stream_ai') return invoke(command, args);
      w.__requests.push(args.request);
      args.onEvent.onmessage({ type: 'delta', text: change(args.request.prompt.split('待处理 Markdown：\n')[1] ?? '') });
      await new Promise<void>(resolve => { w.__finish = resolve; });
      args.onEvent.onmessage({ type: 'done' });
    };
  }, answer.toString());
  await connectModel(page);
}
const finish = async (page: Page) => { await expect.poll(() => page.evaluate(() => typeof (window as any).__finish)).toBe('function'); await page.evaluate(() => (window as any).__finish()); };
async function expectNoImageData(page: Page, name: RegExp | string = /embedded-image-[\da-f]{8}-120KB\.png/) {
  const request = await page.evaluate(() => JSON.stringify((window as any).__requests.at(-1)));
  expect(request).not.toContain('base64,');
  expect(request).toMatch(name);
  expect(request.length).toBeLessThan(6000);
}

test('an AI suggestion is made without image data and still has the image, shown in short everywhere', async ({ page }) => {
  const source = `Synthetic words ![Figure](${huge}) after.\n`;
  await launchDocument(page, source, 'synthetic.md', 'ready', 'memory');
  await connectEcho(page, sent => sent.replace('words', 'sentences'));
  await chooseAction(page, 'polish');
  await page.getByRole('button', { name: '生成建议', exact: true }).click();
  await expect(page.locator('.proposal-draft')).toHaveText('Synthetic sentences ![Figure](base64 PNG · 120 KB) after.');
  await expectNoImageData(page);
  await finish(page);
  await expect(page.locator('.review-version .diff-line')).toHaveText(['Synthetic words ![Figure](base64 PNG · 120 KB) after.', 'Synthetic sentences ![Figure](base64 PNG · 120 KB) after.']);
  await page.getByRole('button', { name: '全文对照', exact: true }).click();
  await expect(page.locator('.review-source')).not.toContainText('U3ludGhldGlj');
  await page.getByRole('button', { name: '接受并替换', exact: true }).click();
  expect(await editorSource(page)).toBe(source.replace('words', 'sentences'));
  await openAssistant(page);
  await expect(page.locator('.ai-conversation-turns pre')).toHaveText('Synthetic sentences ![Figure](base64 PNG · 120 KB) after.');
  // The next request brings the last suggestion along as history, without its data too.
  await page.getByRole('button', { name: '生成建议', exact: true }).click();
  await expect(page.locator('.proposal-draft')).toBeVisible();
  expect(await page.evaluate(() => (window as any).__requests.at(-1).history.length)).toBe(2);
  await expectNoImageData(page);
});

test('a typed request changes the line of an image and keeps the image', async ({ page }) => {
  const source = `# Synthetic\n\nSome words ![Figure](${huge}) after.\n\nThe end.\n`;
  await launchDocument(page, source, 'synthetic.md', 'ready', 'memory');
  await connectEcho(page, sent => { const line = sent.split('\n')[2]; return JSON.stringify({ edits: [{ oldText: line, newText: line.replace('Some', 'Fewer') }] }); });
  await chooseAction(page, 'custom');
  await page.getByLabel('告诉 AI 你的要求', { exact: true }).fill('Say fewer');
  await page.getByRole('button', { name: '生成建议', exact: true }).click();
  await finish(page);
  await expectNoImageData(page);
  await page.getByRole('button', { name: '接受并替换', exact: true }).click();
  expect(await editorSource(page)).toBe(source.replace('Some', 'Fewer'));
});

test('a suggestion that damages the name of an image is refused', async ({ page }) => {
  const source = `Synthetic words ![Figure](${huge}) after.\n`;
  await launchDocument(page, source, 'synthetic.md', 'ready', 'memory');
  await connectEcho(page, sent => sent.replace('words', 'sentences').replace(/-120KB/, ''));
  await chooseAction(page, 'polish');
  await page.getByRole('button', { name: '生成建议', exact: true }).click();
  await finish(page);
  await expect(page.locator('.diff-error')).toHaveText('AI 改动了内嵌图片的名称，无法放回图片。请重新生成；原文未改动。');
  await expect(page.getByRole('button', { name: '接受并替换', exact: true })).toBeDisabled();
  await page.getByRole('button', { name: '拒绝', exact: true }).click();
  expect(await editorSource(page)).toBe(source);
});

test('a question about a document with a large image is answered without sending the image', async ({ page }) => {
  await launchDocument(page, `Synthetic words ![Figure](${huge}) after.\n`, 'synthetic.md', 'ready', 'memory');
  await connectEcho(page, () => 'See ![Figure](embedded-image-00000000-120KB.png).');
  await openAssistant(page);
  await page.getByRole('button', { name: '文档问答', exact: true }).click();
  await page.locator('#document-question').fill('What is this?');
  await page.locator('#document-question').press(`${mod}+Enter`);
  await finish(page);
  await expectNoImageData(page);
  await expect(page.locator('.question-answer')).not.toContainText('embedded-image');
});
