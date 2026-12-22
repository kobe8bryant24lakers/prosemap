import { expect, test, type Locator, type Page } from '@playwright/test';
import { fileAction, launchDocument, mod, openDiagram, setLanguage, setView, shareAction, showCanvas, showSidebar } from './helpers';

const ink = 'rgb(15, 39, 51)';
const accent = 'rgb(10, 99, 136)';
const accentLine = 'rgb(158, 199, 216)';
const draft = '# Synthetic layout check\n\n> Synthetic quoted line.\n\nSynthetic paragraph for layout checks.\n\n```mermaid\nflowchart LR\n  A[Synthetic start] --> B[Synthetic end]\n```\n';
const views = ['write', 'split', 'read'] as const;
const style = (locator: Locator, property: string) => locator.evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);
const visible = (page: Page, name: RegExp) => page.getByRole('button', { name }).filter({ visible: true }).count();
const box = async (locator: Locator) => (await locator.boundingBox())!;
const documentName = (page: Page) => page.getByRole('textbox', { name: /^(文档名称|Document name)$/ });
const editText = async (page: Page, text: string) => { await page.locator('.cm-content').click(); await page.keyboard.insertText(text); };

test('the text starts within 96px of the top at the default window size', async ({ page }) => {
  await launchDocument(page, draft);
  await page.setViewportSize({ width: 1440, height: 900 });
  for (const locale of ['zh-CN', 'en'] as const) {
    if (locale === 'en') await setLanguage(page, 'en');
    expect((await box(page.locator('.editor-surface'))).y, locale).toBeLessThanOrEqual(96);
  }
});

test('moving the caret never moves the text', async ({ page }) => {
  await launchDocument(page, draft);
  const surface = page.locator('.editor-surface');
  for (const locale of ['zh-CN', 'en'] as const) {
    if (locale === 'en') await setLanguage(page, 'en');
    for (const width of [900, 1180, 1440, 1920]) {
      await page.setViewportSize({ width, height: 900 });
      const tops = [];
      for (const line of ['Synthetic paragraph for layout checks.', 'flowchart LR']) {
        await page.locator('.cm-line').filter({ hasText: line }).click();
        tops.push((await box(surface)).y);
      }
      expect(tops[1], `${locale} ${width}px`).toBe(tops[0]);
      expect((await box(page.locator('.format-bar'))).height, `${locale} ${width}px`).toBe(42);
    }
  }
});

async function overlappingControls(page: Page) {
  return page.locator('.topbar').evaluate(bar => {
    const controls = [...bar.querySelectorAll<HTMLElement>('button, .document-name, .saved-state')].filter(el => {
      const rect = el.getBoundingClientRect();
      return rect.width > 1 && rect.height > 1;
    });
    const name = (el: HTMLElement) => el.getAttribute('aria-label') ?? el.textContent ?? el.className;
    const problems = [];
    for (const [index, control] of controls.entries()) {
      const a = control.getBoundingClientRect();
      if (a.left < 0 || a.right > innerWidth) problems.push(`${name(control)} leaves the window`);
      for (const other of controls.slice(index + 1)) {
        const b = other.getBoundingClientRect();
        if (Math.min(a.right, b.right) - Math.max(a.left, b.left) > 0.5 && Math.min(a.bottom, b.bottom) - Math.max(a.top, b.top) > 0.5) problems.push(`${name(control)} × ${name(other)}`);
      }
    }
    return problems;
  });
}

for (const platform of ['MacIntel', 'Win32']) {
  test(`nothing overlaps in the smallest window, and the name keeps 96px (${platform})`, async ({ page }) => {
    await page.addInitScript(platform => Object.defineProperty(Navigator.prototype, 'platform', { get: () => platform }), platform);
    await launchDocument(page, draft, 'a-synthetic-document-with-a-very-long-descriptive-name.md');
    for (const locale of ['zh-CN', 'en'] as const) {
      if (locale === 'en') await setLanguage(page, 'en');
      for (const width of [1440, 1000, 900]) {
        await page.setViewportSize({ width, height: 600 });
        for (const dirty of [false, true]) {
          if (dirty) await editText(page, 'Synthetic. ');
          expect(await overlappingControls(page), `${locale} ${width}px ${dirty ? 'unsaved' : 'saved'}`).toEqual([]);
          expect((await box(page.locator('.document-name'))).width, `${locale} ${width}px`).toBeGreaterThanOrEqual(96);
        }
        await page.keyboard.press(`${mod}+s`);
        await expect(page.locator('.saved-state')).toHaveText(locale === 'en' ? 'Saved' : '已保存');
      }
    }
  });
}

const commands = ['二级标题', '粗体', '斜体', '链接', '行内代码', '列表', '任务清单', '引用', '插入表格', '插入代码块', '增加缩进', '减少缩进', '格式化代码块'];

test('each action has one visible entry at every width', async ({ page }) => {
  await launchDocument(page, draft);
  await editText(page, 'Synthetic. ');
  for (const width of [1440, 1180, 1000, 900, 820, 560, 390]) {
    await page.setViewportSize({ width, height: 900 });
    await showSidebar(page, false);
    for (const view of views) {
      await setView(page, view);
      const where = `${width}px ${view}`;
      for (const name of [/^侧边栏$/, /^文件$/, /^保存$/, /^共享$/, /^AI 文字助手$/, /^设置$/, /^专注(写作|阅读)$/, /^编辑$/, /^双栏$/, /^阅读$/]) {
        expect(await visible(page, name), `${name} at ${where}`).toBe(1);
      }
      expect(await visible(page, /^(新建图表|编辑当前图表)$/), `diagram entries at ${where}`).toBe(view === 'read' ? 0 : 1);
      expect(await overlappingControls(page), where).toEqual([]);
      expect(await page.locator('.preview-scroll').evaluate(el => el.scrollWidth - el.clientWidth), `preview overflow at ${where}`).toBe(0);
      if (view === 'read') continue;
      for (const name of [/^撤销$/, /^重做$/, /^查找与替换$/]) expect(await visible(page, name), `${name} at ${where}`).toBe(1);
      const more = page.getByRole('button', { name: '更多格式', exact: true });
      await more.click();
      for (const name of commands) expect(await visible(page, new RegExp(`^${name}$`)), `${name} at ${where}`).toBe(1);
      const menu = await box(page.locator('.format-more .header-menu-popover'));
      expect(menu.x, `More at ${where}`).toBeGreaterThanOrEqual(0);
      expect(menu.x + menu.width, `More at ${where}`).toBeLessThanOrEqual(width);
      await page.keyboard.press('Escape');
    }
  }
});

test('formatting from More changes the selected text and returns to the editor', async ({ page }) => {
  await launchDocument(page, 'Synthetic words\n');
  await page.setViewportSize({ width: 900, height: 600 });
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+a`);
  await page.getByRole('button', { name: '更多格式', exact: true }).click();
  await page.locator('.format-more .header-menu-popover').getByRole('button', { name: '引用', exact: true }).click();
  await expect(page.locator('.cm-line').first()).toHaveText('> Synthetic words');
  await expect(page.locator('.cm-content')).toBeFocused();
});

test.describe('the divider between editor and preview', () => {
  const paneWidths = async (page: Page) => [(await box(page.locator('.editor-pane'))).width, (await box(page.locator('.preview-pane'))).width];
  const divider = (page: Page) => page.getByRole('separator', { name: '调整编辑器和预览的宽度', exact: true });
  async function dragTo(page: Page, x: number) {
    const from = await box(divider(page));
    await page.mouse.move(from.x + from.width / 2, from.y + 300);
    await page.mouse.down();
    await page.mouse.move(x, from.y + 320, { steps: 6 });
    await page.mouse.up();
  }

  test('moves with the pointer and the arrow keys, resets on a double-click and is remembered', async ({ page }) => {
    await launchDocument(page, draft);
    await page.setViewportSize({ width: 1440, height: 900 });
    await showSidebar(page, false);
    const [equal, preview] = await paneWidths(page);
    expect(Math.abs(equal - preview)).toBeLessThanOrEqual(2);

    await dragTo(page, 500);
    expect(Math.abs((await paneWidths(page))[0] - 500)).toBeLessThanOrEqual(2);
    await page.reload();
    await expect.poll(async () => Math.abs((await paneWidths(page))[0] - 500)).toBeLessThanOrEqual(2);

    await divider(page).focus();
    await page.keyboard.press('ArrowRight');
    expect((await paneWidths(page))[0]).toBeGreaterThan(520);
    await page.keyboard.press('ArrowLeft');
    expect(Math.abs((await paneWidths(page))[0] - 500)).toBeLessThanOrEqual(2);
    await expect(divider(page)).toHaveAttribute('aria-valuenow', '35');

    await divider(page).dblclick({ position: { x: 1, y: 400 } });
    expect(Math.abs((await paneWidths(page))[0] - equal)).toBeLessThanOrEqual(2);
  });

  test('never leaves a pane under 320px, and gives way when the window has no room', async ({ page }) => {
    await launchDocument(page, draft);
    await page.setViewportSize({ width: 1440, height: 900 });
    await dragTo(page, 0);
    expect((await paneWidths(page))[0]).toBeGreaterThanOrEqual(320);
    await dragTo(page, 1440);
    expect((await paneWidths(page))[1]).toBeGreaterThanOrEqual(319);
    // A position chosen in a wide window must not squeeze a pane in a narrow one.
    await page.setViewportSize({ width: 900, height: 600 });
    await showSidebar(page, false);
    for (const width of await paneWidths(page)) expect(width).toBeGreaterThanOrEqual(319);
  });
});

test('Save shows while the document is not on disk, and gives way to Saved', async ({ page }) => {
  await launchDocument(page, draft);
  const save = page.getByRole('button', { name: '保存', exact: true });
  await expect(save).toHaveCount(0);
  await expect(page.locator('.saved-state')).toHaveText('已保存');
  await editText(page, 'Synthetic. ');
  await expect(save).toBeVisible();
  await save.click();
  await expect(page.locator('.saved-state')).toHaveText('已保存');
  await expect(save).toHaveCount(0);
  // Where the pressed button was is no longer there, so writing continues.
  await expect(page.locator('.cm-content')).toBeFocused();
  await fileAction(page, '新建文档');
  await expect(save).toBeVisible();
});

test('a name can be edited until the document has a file, and then opens the file menu', async ({ page }) => {
  await launchDocument(page, draft);
  const name = documentName(page);
  await expect(name).not.toBeEditable();
  await name.click();
  await expect(page.locator('.file-menu .header-menu-popover')).toBeVisible();
  await page.locator('.file-menu .header-menu-popover').getByRole('button', { name: '新建文档', exact: true }).click();
  await expect(name).toHaveValue('未命名文档');
  await expect(name).toBeEditable();
  await name.click();
  await expect(page.locator('.file-menu .header-menu-popover')).toHaveCount(0);
  await name.fill('Synthetic new name');
  await page.keyboard.press(`${mod}+s`);
  await expect.poll(() => page.evaluate(() => (window as any).__acceptance.saved.at(-1)?.name)).toBe('Synthetic new name.md');
  await expect(name).not.toBeEditable();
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

test('cancelling a reload chosen from the File menu returns focus to its trigger', async ({ page }) => {
  await launchDocument(page, draft);
  await editText(page, 'Synthetic local edit. ');
  await fileAction(page, '重新载入');
  await expect(page.getByRole('alertdialog')).toBeVisible();
  await page.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.getByRole('button', { name: '文件', exact: true })).toBeFocused();
  expect(await page.locator('.cm-content').textContent()).toContain('Synthetic local edit.');
});

test('keys are shown the way the current system writes them', async ({ page }) => {
  await launchDocument(page, draft);
  await editText(page, 'Synthetic. ');
  const apple = await page.evaluate(() => /mac/i.test(navigator.platform));
  await expect(page.getByRole('button', { name: '保存', exact: true })).toHaveAttribute('title', apple ? '保存（⌘S）' : '保存（Ctrl+S）');
  await page.getByRole('button', { name: '文件', exact: true }).click();
  await expect(page.locator('.file-menu .header-menu-popover kbd')).toHaveText(apple ? ['⌘N', '⌘O', '⇧⌘S'] : ['Ctrl+N', 'Ctrl+O', 'Ctrl+Shift+S']);
});

test.describe('window buttons on a Mac', () => {
  const platform = (page: Page, value: string) => page.addInitScript(value => Object.defineProperty(Navigator.prototype, 'platform', { get: () => value }), value);
  const firstControl = (page: Page) => page.getByRole('button', { name: '侧边栏', exact: true });

  test('have their own space in the top bar, except in full screen', async ({ page }) => {
    await platform(page, 'MacIntel');
    await launchDocument(page, draft);
    await expect(page.locator('.topbar')).toHaveAttribute('data-tauri-drag-region', 'deep');
    expect((await box(firstControl(page))).x).toBeGreaterThanOrEqual(80);
    for (const fullscreen of [true, false]) {
      await page.evaluate(fullscreen => { const w = window as any; w.__acceptance.fullscreen = fullscreen; w.__acceptance.emit('tauri://resize', { width: 1440, height: 900 }); }, fullscreen);
      await expect.poll(async () => (await box(firstControl(page))).x >= 80).toBe(!fullscreen);
    }
    // The buttons stay above dialogs that fill the window, so their headers keep clear too.
    await openDiagram(page);
    await page.locator('.mermaid-workbench').getByRole('button', { name: '全屏编辑', exact: true }).click();
    expect((await box(page.locator('.workbench-header > *').first())).x).toBeGreaterThanOrEqual(80);
    await page.getByRole('button', { name: '关闭图表工作台', exact: true }).click();
    await page.locator('.preview-pane').getByRole('button', { name: '全屏查看图表', exact: true }).click();
    expect((await box(page.locator('.mermaid-fullscreen-dialog'))).y).toBeGreaterThanOrEqual(36);
  });

  test('leave the bar alone on other systems and in a browser', async ({ page }) => {
    await platform(page, 'Win32');
    await launchDocument(page, draft);
    expect((await box(firstControl(page))).x).toBeLessThan(30);
    await expect(page.locator('.topbar')).not.toHaveAttribute('data-tauri-drag-region');
  });
});

test.describe('language on a first launch', () => {
  for (const [system, name] of [['zh-TW', '文档名称'], ['fr-FR', 'Document name']]) {
    test.describe(() => {
      test.use({ locale: system });
      test(`${system} starts with “${name}”, and nothing is saved until someone chooses`, async ({ page }) => {
        await page.goto('/');
        await expect(page.getByRole('textbox', { name, exact: true })).toBeVisible();
        expect(await page.evaluate(() => localStorage.getItem('prosemap.locale'))).toBeNull();
        await setLanguage(page, system === 'zh-TW' ? 'en' : 'zh-CN');
        await page.reload();
        await expect(page.getByRole('textbox', { name: system === 'zh-TW' ? 'Document name' : '文档名称', exact: true })).toBeVisible();
      });
    });
  }
});

test('primary actions share the Save style', async ({ page }) => {
  await launchDocument(page, draft);
  await editText(page, 'Synthetic. ');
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
  expect(await style(page.locator('.confirmation-submit.destructive'), 'background-color')).toBe('rgb(166, 58, 53)');
});

test('top bar controls share one height', async ({ page }) => {
  await launchDocument(page, draft);
  await editText(page, 'Synthetic. ');
  for (const width of [1440, 900]) {
    await page.setViewportSize({ width, height: 900 });
    const heights = await page.locator('.topbar').evaluate(bar => [...bar.querySelectorAll('.icon-button, .document-name, .header-button, .header-primary, .workspace-assistant-toggle')]
      .filter(el => el.getClientRects().length).map(el => Math.round(el.getBoundingClientRect().height)));
    expect(heights.length, `controls at ${width}px`).toBe(8);
    expect([...new Set(heights)], `heights at ${width}px`).toEqual([30]);
  }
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
}
const drawn = (locator: Locator) => locator.evaluate(el => {
  const s = getComputedStyle(el);
  return { appearance: s.appearance, chevron: s.backgroundImage.includes('data:image/svg+xml'), room: Number.parseFloat(s.paddingRight) >= 24 };
});
const drawnControl = { appearance: 'none', chevron: true, room: true };

test('workspace selects draw their own control', async ({ page }) => {
  await launchDocument(page, draft);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: '设置', exact: true }).click();
  const language = page.locator('#interface-language');
  expect(await drawn(language)).toEqual(drawnControl);
  await language.focus();
  expect(await style(language, 'outline-style')).toBe('solid');
  await page.getByRole('button', { name: '取消', exact: true }).click();
  await saveModel(page, 'Synthetic profile with a long descriptive name');
  await page.locator('.workspace-assistant-toggle').click();
  expect(await drawn(page.locator('.assistant-panel .model-switcher select'))).toEqual(drawnControl);
  await page.locator('.assistant-panel').getByRole('button', { name: '文档问答', exact: true }).click();
  expect(await drawn(page.locator('.question-tools select'))).toEqual(drawnControl);
  // Text fields that share the sharing dialog's rules get no chevron.
  await shareAction(page, '加入共享文档');
  const invite = page.locator('.collab-fields input[type=url]');
  await expect(invite).toBeVisible();
  expect(await style(invite, 'background-image')).toBe('none');
});

test('select boxes show the system arrow in forced-colors mode', async ({ page }) => {
  await page.emulateMedia({ forcedColors: 'active' });
  await launchDocument(page, draft);
  await page.getByRole('button', { name: '设置', exact: true }).click();
  expect(await drawn(page.locator('#interface-language'))).toMatchObject({ appearance: 'auto', chevron: false });
});

test('editor, format bar and preview share one surface', async ({ page }) => {
  await launchDocument(page, draft);
  for (const part of ['.format-bar', '.editor-pane', '.preview-pane']) expect(await style(page.locator(part), 'background-color'), part).toBe('rgb(255, 255, 255)');
});

test('Markdown marks step back, so the words stand out', async ({ page }) => {
  await launchDocument(page, '# Heading\n\n- [x] Done\n\n| Left | Right |\n| --- | --- |\n| one | two |\n\n[site](https://example.com)\n');
  const colourOf = (line: number, text: string) => page.locator('.cm-line').nth(line).locator('span').filter({ hasText: new RegExp(`^${text}$`) }).first()
    .evaluate(el => getComputedStyle(el).color);
  const faint = 'rgb(91, 115, 129)';
  expect(await colourOf(0, '#')).toBe(faint);
  expect(await colourOf(0, ' ?Heading')).toBe(ink);
  expect(await colourOf(2, '\\[x\\]')).toBe(accent);
  expect(await colourOf(4, '\\|')).toBe(faint);
  expect(await colourOf(8, 'https://example.com')).toBe(faint);
  await page.getByRole('button', { name: '专注写作', exact: true }).click();
  expect(await colourOf(0, '#')).toBe(faint);
});

test('fold arrows show while the pointer is over the gutter, and stay on a folded section', async ({ page }) => {
  await launchDocument(page, '# Heading\n\nSynthetic text.\n');
  const arrow = page.locator('.cm-foldGutter .fold-arrow').filter({ visible: true }).first();
  await page.locator('.cm-content').hover();
  await expect(arrow).toHaveCSS('opacity', '0');
  await page.locator('.cm-gutters').hover();
  await expect(arrow).toHaveCSS('opacity', '1');
  await expect(arrow).toHaveAttribute('title', '折叠此段');
  await arrow.click();
  await expect(page.locator('.cm-foldPlaceholder')).toBeVisible();
  await page.locator('.preview-scroll').hover();
  await expect(arrow).toHaveCSS('opacity', '1');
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

test('code-block formatting is not drawn with the AI sparkle icon', async ({ page }) => {
  await launchDocument(page, draft);
  await page.getByRole('button', { name: '更多格式', exact: true }).click();
  const format = page.getByRole('button', { name: '格式化代码块', exact: true });
  await expect(format.locator('svg')).toHaveCount(1);
  await expect(format.locator('svg.lucide-sparkles')).toHaveCount(0);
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
  await expect(page.getByRole('button', { name: '编辑', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toHaveCount(1);
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toBeHidden();
  await setView(page, 'split');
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
