import { expect, test, type Page } from '@playwright/test';
import { editorSource, fileAction, launchDocument, mod, nameInSavePicker, openDiagram, showCanvas, showSidebar } from './helpers';

const original = '# Synthetic plan\n\nOriginal on disk.\n';
const added = 'A synthetic edit.\n';
const next = '# Synthetic next\n';
const path = '/acceptance/synthetic-plan.md', nextPath = '/acceptance/synthetic-next.md';
const dialog = (page: Page) => page.getByRole('alertdialog');
const name = (page: Page) => page.getByRole('textbox', { name: '文档名称', exact: true });
const choose = (page: Page, choice: '保存' | '不保存' | '取消') => dialog(page).getByRole('button', { name: choice, exact: true }).click();
const acceptance = (page: Page) => page.evaluate(() => { const { disk, closed } = (window as any).__acceptance; return { disk, closed }; });
const set = (page: Page, values: Record<string, unknown>) => page.evaluate(values => { Object.assign((window as any).__acceptance, values); }, values);
const closeWindow = (page: Page) => page.evaluate(() => (window as any).__acceptance.emit('tauri://close-requested', null));

async function open(page: Page, options: { unsaved?: boolean } = {}) {
  await launchDocument(page, original, 'synthetic-plan.md', 'ready', 'memory', options);
  await page.evaluate(({ next, path, nextPath }) => {
    const w = window as any, state = w.__acceptance, invoke = w.__TAURI_INTERNALS__.invoke;
    state.nextFile = { path: nextPath, name: 'synthetic-next.md', content: next };
    state.disk[nextPath] = next;
    w.__TAURI_INTERNALS__.invoke = (command: string, args: any) => command === 'pick_markdown_folder'
      ? Promise.resolve({ root: '/acceptance', name: 'Synthetic folder', files: [path, nextPath].map(path => ({ path, name: path.split('/').at(-1), relativePath: path.split('/').at(-1) })) })
      : invoke(command, args);
  }, { next, path, nextPath });
}
async function edit(page: Page, text = added) {
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.insertText(text);
  await expect(page.locator('.cm-content')).toContainText(text.trim());
}

// Every way out of a document, and what it looks like once it has happened.
const ways: Record<string, { go: (page: Page) => Promise<unknown>; left: (page: Page) => Promise<unknown> }> = {
  'a new document': { go: page => page.keyboard.press(`${mod}+n`), left: page => expect(name(page)).toHaveValue('未命名文档') },
  'opening a file': { go: page => fileAction(page, '打开文件'), left: page => expect(name(page)).toHaveValue('synthetic-next') },
  'a file in the sidebar': { go: page => page.locator('.file-list').getByRole('button', { name: 'synthetic-next', exact: true }).click(), left: page => expect(name(page)).toHaveValue('synthetic-next') },
  'closing the window': { go: closeWindow, left: page => expect.poll(async () => (await acceptance(page)).closed).toBe(true) },
};
for (const [way, { go, left }] of Object.entries(ways)) {
  const begin = async (page: Page) => {
    await open(page);
    if (way === 'a file in the sidebar') { await fileAction(page, '打开文件夹'); await showSidebar(page); }
    await edit(page);
    await go(page);
    await expect(page.getByRole('alertdialog', { name: '保存对“synthetic-plan”的修改？', exact: true })).toBeVisible();
    await expect(dialog(page).getByRole('button', { name: '保存', exact: true })).toBeFocused();
  };
  test(`${way}: Save writes the document first`, async ({ page }) => {
    await begin(page);
    await page.keyboard.press('Enter');
    await left(page);
    expect((await acceptance(page)).disk[path]).toBe(original + added);
  });
  test(`${way}: Don't save leaves the file as it was`, async ({ page }) => {
    await begin(page);
    await choose(page, '不保存');
    await left(page);
    expect((await acceptance(page)).disk[path]).toBe(original);
  });
  test(`${way}: Cancel and Escape stay with the edits`, async ({ page }) => {
    await begin(page);
    await choose(page, '取消');
    await expect(dialog(page)).toHaveCount(0);
    await go(page);
    await expect(dialog(page)).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(dialog(page)).toHaveCount(0);
    await expect(name(page)).toHaveValue('synthetic-plan');
    expect(await editorSource(page)).toBe(original + added);
    expect(await acceptance(page)).toEqual({ disk: { [path]: original, [nextPath]: next }, closed: false });
  });
}

test('a cancelled picker or a failed write keeps the document open, and the reason stays readable', async ({ page }) => {
  await open(page, { unsaved: true });
  await set(page, { cancelSave: true });
  await page.keyboard.press(`${mod}+n`);
  await choose(page, '保存');
  await expect.poll(() => page.evaluate(() => (window as any).__acceptance.calls.filter((call: any) => call.command === 'save_local_markdown').length)).toBe(1);
  await expect(name(page)).toHaveValue('synthetic-plan');
  await expect(page.locator('.saved-state')).toHaveText('未保存');
  await set(page, { cancelSave: false, saveError: '测试：磁盘空间不足' });
  await closeWindow(page);
  await choose(page, '保存');
  const toast = page.locator('.toast.error');
  await expect(toast).toHaveText('测试：磁盘空间不足');
  expect(await editorSource(page)).toBe(original);
  expect((await acceptance(page)).closed).toBe(false);
  await page.waitForTimeout(4000);
  await expect(toast).toBeVisible();
  // It never gets in the way of a click meanwhile.
  await expect(toast).toHaveCSS('pointer-events', 'none');
});

async function holdSaves(page: Page) {
  await page.evaluate(() => {
    const w = window as any, invoke = w.__TAURI_INTERNALS__.invoke;
    w.__held = [];
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any) => {
      if (command === 'save_local_markdown') await new Promise<void>(resolve => w.__held.push(resolve));
      return invoke(command, args);
    };
  });
}
const releaseSave = async (page: Page, index: number) => {
  await expect.poll(() => page.evaluate(() => (window as any).__held.length)).toBe(index + 1);
  await page.evaluate(index => (window as any).__held[index](), index);
};

test('an edit made while the file is being written stays unsaved and stops the replacement', async ({ page }) => {
  await open(page);
  await edit(page);
  await holdSaves(page);
  await page.keyboard.press(`${mod}+n`);
  await choose(page, '保存');
  await expect.poll(() => page.evaluate(() => (window as any).__held.length)).toBe(1);
  await edit(page, 'Written meanwhile.\n');
  await releaseSave(page, 0);
  await expect(page.locator('.toast')).toContainText('保存期间产生的新修改仍待保存');
  await expect(name(page)).toHaveValue('synthetic-plan');
  await expect(page.locator('.saved-state')).toHaveText('未保存');
  expect(await editorSource(page)).toBe(original + added + 'Written meanwhile.\n');
  expect((await acceptance(page)).disk[path]).toBe(original + added);
});

test('Save waits for an earlier save, then writes what that one missed', async ({ page }) => {
  await open(page);
  await edit(page);
  await holdSaves(page);
  await page.keyboard.press(`${mod}+s`);
  await expect.poll(() => page.evaluate(() => (window as any).__held.length)).toBe(1);
  await edit(page, 'Written meanwhile.\n');
  await page.keyboard.press(`${mod}+n`);
  await choose(page, '保存');
  await releaseSave(page, 0);
  await releaseSave(page, 1);
  await expect(name(page)).toHaveValue('未命名文档');
  expect((await acceptance(page)).disk[path]).toBe(original + added + 'Written meanwhile.\n');
});

test('saving to the very file being opened keeps what was just saved', async ({ page }) => {
  await open(page);
  await edit(page);
  await set(page, { nextFile: { path, name: 'synthetic-plan.md', content: original } });
  await fileAction(page, '打开文件');
  await choose(page, '保存');
  await expect(page.locator('.saved-state')).toHaveText('已保存');
  expect(await editorSource(page)).toBe(original + added);
  await edit(page, 'And again.\n');
  await page.keyboard.press(`${mod}+s`);
  await expect.poll(async () => (await acceptance(page)).disk[path]).toBe(original + added + 'And again.\n');
});

test('a draft saved over the file being opened wins over the older text', async ({ page }) => {
  await open(page, { unsaved: true });
  await nameInSavePicker(page, 'synthetic-next.md');
  await fileAction(page, '打开文件');
  await choose(page, '保存');
  await expect(name(page)).toHaveValue('synthetic-next');
  expect(await editorSource(page)).toBe(original);
  expect((await acceptance(page)).disk[nextPath]).toBe(original);
});

test('an unapplied diagram draft offers no Save, because saving would lose it', async ({ page }) => {
  await launchDocument(page, '# Synthetic\n\n```mermaid\nflowchart LR\n  A[Synthetic start] --> B[Synthetic end]\n```\n', 'synthetic-plan.md');
  await openDiagram(page);
  await showCanvas(page);
  await page.locator('.canvas-tool-group.primary-tools button').first().click();
  await closeWindow(page);
  const question = page.getByRole('alertdialog', { name: '关闭 ProseMap？', exact: true });
  await expect(question).toContainText('当前图表草稿尚未应用到文档。');
  await expect(question.locator('footer').getByRole('button')).toHaveText(['继续编辑', '放弃并关闭']);
  await question.getByRole('button', { name: '继续编辑', exact: true }).click();
  await expect(page.locator('.mermaid-workbench')).toBeVisible();
  expect((await acceptance(page)).closed).toBe(false);
});

test('closing while hosting still says that guests will be disconnected', async ({ page }) => {
  await launchDocument(page, original, 'synthetic-plan.md');
  await page.evaluate(() => {
    const w = window as any, invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any) => command === 'desktop_host'
      ? { running: true, origin: 'http://192.0.2.10:8787', rooms: [] } : invoke(command, args);
  });
  // Opening the sharing dialog reads the host's state, as it does in the app.
  await page.getByRole('button', { name: '共享', exact: true }).click();
  await page.locator('.share-menu .header-menu-popover').getByRole('button', { name: '共享此文档', exact: true }).click();
  await expect(page.getByText('本机服务运行中：http://192.0.2.10:8787')).toBeVisible();
  await page.keyboard.press('Escape');
  const warning = '退出将停止本机协作服务并断开所有来宾。';
  await closeWindow(page);
  await expect(page.getByRole('alertdialog', { name: '关闭 ProseMap？', exact: true })).toContainText(warning);
  await page.getByRole('button', { name: '继续编辑', exact: true }).click();
  await edit(page);
  await closeWindow(page);
  await expect(page.getByRole('alertdialog', { name: '保存对“synthetic-plan”的修改？', exact: true })).toContainText(warning);
  await choose(page, '保存');
  await expect.poll(async () => (await acceptance(page)).closed).toBe(true);
  expect((await acceptance(page)).disk[path]).toBe(original + added);
});

test('nothing unsaved asks nothing', async ({ page }) => {
  await open(page);
  await fileAction(page, '打开文件');
  await expect(name(page)).toHaveValue('synthetic-next');
  await closeWindow(page);
  await expect.poll(async () => (await acceptance(page)).closed).toBe(true);
  await expect(dialog(page)).toHaveCount(0);
});

test('the editor in a browser, which cannot write files, keeps the two choices', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('prosemap.locale', 'zh-CN'));
  await page.goto('/');
  await edit(page);
  await fileAction(page, '新建文档');
  const question = page.getByRole('alertdialog', { name: '放弃未保存的修改？', exact: true });
  await expect(question.locator('footer').getByRole('button')).toHaveText(['继续编辑', '放弃并新建']);
  await question.getByRole('button', { name: '继续编辑', exact: true }).click();
  expect(await editorSource(page)).toContain(added.trim());
  // A Markdown file dropped on the window opens it.
  await page.evaluate(() => {
    const files = new DataTransfer();
    files.items.add(new File(['# Synthetic dropped'], 'synthetic-dropped.md', { type: 'text/markdown' }));
    document.querySelector('.app-shell')!.dispatchEvent(new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true }));
  });
  await expect(question).toContainText('当前文档的修改尚未保存。');
  await question.getByRole('button', { name: '放弃并打开', exact: true }).click();
  await expect(name(page)).toHaveValue('synthetic-dropped');
});
