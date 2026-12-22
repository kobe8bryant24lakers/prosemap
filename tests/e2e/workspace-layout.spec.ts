import { expect, test, type Page } from '@playwright/test';
import { fileAction, launchDocument } from './helpers';

const draft = '# Synthetic layout check\n\nSynthetic paragraph for layout checks.\n';
const widths = [1440, 1200, 900, 820, 560, 390];
const views = [
  { name: 'split', button: /^(左编辑右预览|编辑与预览)$/ },
  { name: 'editor', button: /^纯编辑$/ },
  { name: 'preview', button: /^纯预览$/ },
] as const;

const visibleButtons = (page: Page, name: RegExp) =>
  page.getByRole('button', { name }).filter({ visible: true }).count();

test('each action has one visible entry at every width', async ({ page }) => {
  await launchDocument(page, draft);
  for (const width of widths) {
    await page.setViewportSize({ width, height: 900 });
    for (const view of views) {
      await page.locator('.view-mode-switch').getByRole('button', { name: view.button }).click();
      const where = `${width}px ${view.name}`;
      expect(await visibleButtons(page, /^(新建图表|编辑当前图表|Mermaid 可视化画布)$/), `diagram entries at ${where}`).toBe(1);
      expect(await visibleButtons(page, /^(智能绘图|Mermaid 智能绘图)$/), `AI diagram entries at ${where}`).toBeLessThanOrEqual(1);
      expect(await visibleButtons(page, /^(设置|模型设置)$/), `settings entries at ${where}`).toBe(1);
      expect(await visibleButtons(page, /^AI 改写$/), `AI rewrite entries at ${where}`).toBe(view.name === 'preview' ? 1 : 0);
      expect(await visibleButtons(page, /^AI 文字助手$/), `AI assistant entries at ${where}`).toBe(1);
      expect(await visibleButtons(page, /^本地文件$/), `Files entries at ${where}`).toBe(1);
      expect(await page.locator('.rail').count(), `rail at ${where}`).toBe(0);
      expect(await page.locator('.preview-scroll').evaluate(el => el.scrollWidth - el.clientWidth), `preview overflow at ${where}`).toBe(0);
    }
  }
});

test('code-block formatting is not drawn with the AI sparkle icon', async ({ page }) => {
  await launchDocument(page, draft);
  const format = page.getByRole('button', { name: '格式化代码块', exact: true });
  await expect(format.locator('svg')).toHaveCount(1);
  await expect(format.locator('svg.lucide-sparkles')).toHaveCount(0);
});

test('at phone width the view bar keeps navigation and utilities on one row', async ({ page }) => {
  await launchDocument(page, draft);
  await page.setViewportSize({ width: 375, height: 740 });
  const top = (selector: string) => page.locator(selector).evaluate(el => Math.round(el.getBoundingClientRect().top));
  // A wrapped row starts about 38px lower; centering differences stay within a few pixels.
  expect(Math.abs(await top('.view-utilities') - await top('.navigation-controls'))).toBeLessThan(8);
  await expect(page.getByRole('button', { name: '专注写作', exact: true })).toBeVisible();
});

test('file and share menus work from the keyboard and close when focus leaves', async ({ page }) => {
  await launchDocument(page, draft);
  const file = page.getByRole('button', { name: '文件', exact: true });
  const popover = page.locator('.file-menu .header-menu-popover');
  const item = (name: string) => popover.getByRole('button', { name, exact: true });
  await file.focus();
  await page.keyboard.press('ArrowDown');
  await expect(file).toHaveAttribute('aria-expanded', 'true');
  await expect(item('新建文档')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item('打开文件')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(item('新建文档')).toBeFocused();
  await page.keyboard.press('ArrowUp');
  await expect(item('重新载入')).toBeFocused();
  await page.keyboard.press('Home');
  await expect(item('新建文档')).toBeFocused();
  await page.keyboard.press('End');
  await expect(item('重新载入')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(item('新建文档')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(popover).toBeHidden();
  await expect(file).toBeFocused();
  await expect(file).toHaveAttribute('aria-expanded', 'false');
  await expect(page.locator('.app-shell')).not.toHaveClass(/focus-mode/);

  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('End');
  await page.keyboard.press('Tab');
  await expect(popover).toBeHidden();
  await file.click();
  await expect(popover).toBeVisible();
  await page.locator('.preview-scroll').click({ position: { x: 24, y: 24 } });
  await expect(popover).toBeHidden();

  await page.getByRole('button', { name: '共享', exact: true }).click();
  await expect(page.locator('.share-menu .header-menu-popover').getByRole('button')).toHaveText(['共享此文档', '加入共享文档']);
});

test('a menu opened from the keyboard still accepts a mouse click on an item', async ({ page }) => {
  await launchDocument(page, draft);
  const file = page.getByRole('button', { name: '文件', exact: true });
  await file.focus();
  await page.keyboard.press('Enter');
  const popover = page.locator('.file-menu .header-menu-popover');
  await expect(popover).toBeVisible();
  await popover.getByRole('button', { name: '打开文件夹', exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as any).__acceptance.calls
    .some((call: { command: string }) => call.command === 'pick_markdown_folder'))).toBe(true);
});

test('the document name stays readable at medium widths', async ({ page }) => {
  await launchDocument(page, draft);
  for (const width of [900, 820]) {
    await page.setViewportSize({ width, height: 800 });
    const box = await page.getByRole('textbox', { name: '文档名称', exact: true }).boundingBox();
    expect(box!.width, `document name at ${width}px`).toBeGreaterThanOrEqual(96);
  }
});

test('cancelling a reload chosen from the File menu returns focus to its trigger', async ({ page }) => {
  await launchDocument(page, draft);
  await page.locator('.cm-content').click();
  await page.keyboard.insertText('Synthetic local edit. ');
  await fileAction(page, '重新载入');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.getByRole('button', { name: '文件', exact: true })).toBeFocused();
  expect(await page.locator('.cm-content').textContent()).toContain('Synthetic local edit.');
});

// The same text-run walk as MermaidDiagram's minimumRenderedFontSize.
const smallestDiagramLabel = (page: Page) => page.locator('.preview-pane .mermaid-svg svg').evaluate((svg: SVGSVGElement) => {
  let smallest = Infinity;
  for (const label of svg.querySelectorAll<SVGGraphicsElement>('text, foreignObject')) {
    for (const element of [label, ...label.querySelectorAll('*')]) {
      if (![...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) continue;
      const style = getComputedStyle(element);
      const bounds = element.getBoundingClientRect();
      if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0' || !bounds.width || !bounds.height) continue;
      const matrix = element instanceof SVGGraphicsElement ? element.getScreenCTM() : label.getScreenCTM();
      if (!matrix) continue;
      const size = Number.parseFloat(style.fontSize) * Math.min(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
      if (Number.isFinite(size) && size > 0) smallest = Math.min(smallest, size);
    }
  }
  return smallest;
});

test('wide preview diagrams keep labels readable', async ({ page }) => {
  // The built-in welcome document (no launch target) carries one wide flowchart.
  await page.addInitScript(() => localStorage.setItem('prosemap.locale', 'zh-CN'));
  await page.goto('/');
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toBeVisible();
  await expect.poll(() => smallestDiagramLabel(page)).toBeGreaterThanOrEqual(10.9);
  expect(await page.locator('.preview-scroll').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
  const [canvas, frame, svg] = await Promise.all(['.mermaid-canvas', '.mermaid-inline-frame', '.mermaid-svg svg']
    .map(selector => page.locator(`.preview-pane ${selector}`).boundingBox()));
  expect(frame!.height).toBeGreaterThanOrEqual(svg!.height - 1);
  expect(canvas!.y + canvas!.height).toBeGreaterThanOrEqual(svg!.y + svg!.height - 1);

  // A diagram first rendered while its pane is hidden is measured once the pane has a size.
  await page.evaluate(() => localStorage.setItem('prosemap.viewMode', 'editor'));
  await page.reload();
  await expect(page.getByRole('button', { name: '纯编辑', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toHaveCount(1);
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toBeHidden();
  await page.getByRole('button', { name: '左编辑右预览', exact: true }).click();
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toBeVisible();
  await expect.poll(() => smallestDiagramLabel(page)).toBeGreaterThanOrEqual(10.9);
});

// Ten synthetic rows of eight nodes: landscape, but tall once labels are readable.
const tallFlow = ['flowchart LR', ...Array.from({ length: 10 }, (_, row) => Array.from({ length: 7 },
  (_, step) => `  R${row}S${step}[Synthetic ${row}.${step}] --> R${row}S${step + 1}[Synthetic ${row}.${step + 1}]`).join('\n'))].join('\n');

test('a large landscape diagram stays within the window height', async ({ page }) => {
  await launchDocument(page, `# Synthetic tall diagram\n\n\`\`\`mermaid\n${tallFlow}\n\`\`\`\n`);
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toBeVisible();
  const frame = page.locator('.preview-pane .mermaid-inline-frame');
  // The readable floor is in effect: the frame is wider than the stage's content box.
  await expect.poll(async () => {
    const content = await page.locator('.preview-pane .mermaid-canvas').evaluate(el => {
      const style = getComputedStyle(el);
      return el.clientWidth - Number.parseFloat(style.paddingLeft) - Number.parseFloat(style.paddingRight);
    });
    return (await frame.boundingBox())!.width - content;
  }).toBeGreaterThan(0);
  expect((await frame.boundingBox())!.height).toBeLessThanOrEqual(page.viewportSize()!.height * 0.6 + 1);
  expect(await page.locator('.preview-scroll').evaluate(el => el.scrollWidth - el.clientWidth)).toBe(0);
});
