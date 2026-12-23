import { expect, test, type Page } from '@playwright/test';
import { connectModel, editorSource, fileAction, findFiles, launchDocument, mod, nameInSavePicker, openAssistant, openFileMenu, savedSource, setLanguage, setView } from './helpers';

const original = '# Synthetic source\r\n\r\nOriginal on disk.\r\n';
const name = (page: Page) => page.locator('.document-name input');
const saves = (page: Page) => page.evaluate(() => (window as any).__acceptance.calls
  .filter((call: any) => call.command === 'save_local_markdown').map((call: any) => call.args));

test('New from preview starts a focused blank draft, then Save and Save as keep separate files', async ({ page }) => {
  await launchDocument(page, original);
  await fileAction(page, '打开文件夹');
  await setView(page, 'read');
  await fileAction(page, '新建文档');
  await expect(page.locator('.cm-content')).toBeFocused();
  await expect(page.getByRole('button', { name: '编辑', exact: true })).toHaveAttribute('aria-pressed', 'true');
  await expect(name(page)).toHaveValue('未命名文档');
  await expect(page.locator('.saved-state')).toHaveText('尚未保存到文件');
  await expect(page.locator('.file-list button.active')).toHaveCount(0);
  expect(await editorSource(page)).toBe('');
  expect(await saves(page)).toEqual([]);
  await openFileMenu(page);
  await expect(page.getByRole('button', { name: '重新载入', exact: true })).toHaveCount(0);
  await page.keyboard.press('Escape');
  const draft = '# Synthetic draft\n\nFresh content.';
  await page.locator('.cm-content').fill(draft);
  await expect(page.locator('.saved-state')).toHaveText('未保存');
  await page.evaluate(() => { (window as any).__acceptance.cancelSave = true; });
  await page.keyboard.press(`${mod}+s`);
  await expect.poll(() => saves(page)).toEqual([
    { path: null, suggestedName: '未命名文档.md', content: draft, expectedContent: null, pickerContext: '/acceptance' },
  ]);
  await expect(page.locator('.saved-state')).toHaveText('未保存');
  expect(await editorSource(page)).toBe(draft);
  await page.evaluate(() => { (window as any).__acceptance.cancelSave = false; });
  await name(page).fill('synthetic-new.md');
  expect(await savedSource(page)).toBe(draft);
  await expect(page.locator('.file-list button.active')).toHaveText('synthetic-new');
  await nameInSavePicker(page, 'synthetic-copy.md');
  await page.keyboard.press(`${mod}+Shift+s`);
  await expect(page.locator('.file-list button.active')).toHaveText('synthetic-copy');
  expect((await saves(page))[2]).toMatchObject({
    path: null, expectedContent: null, pickerContext: '/acceptance/synthetic-new.md', content: draft,
  });
  await page.locator('.cm-content').fill('Synthetic copy only');
  expect(await savedSource(page)).toBe('Synthetic copy only');
  expect(await page.evaluate(() => (window as any).__acceptance.disk)).toEqual({
    '/acceptance/acceptance.md': original,
    '/acceptance/synthetic-new.md': draft,
    '/acceptance/synthetic-copy.md': 'Synthetic copy only',
  });
});

test('New protects edits, preserves the current session on cancel and clears its history on discard', async ({ page }) => {
  await launchDocument(page, original);
  const editor = page.locator('.cm-content');
  await connectModel(page);
  await openAssistant(page);
  await page.locator('#ai-instruction').fill('Synthetic instruction');
  await editor.fill('Synthetic unsaved edits');
  await editor.press(`${mod}+n`);
  const dialog = page.getByRole('alertdialog');
  await expect(dialog.getByRole('button', { name: '保存', exact: true })).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(editor).toBeFocused();
  await expect(name(page)).toHaveValue('acceptance');
  await expect(page.locator('.saved-state')).toHaveText('未保存');
  await expect(page.locator('#ai-instruction')).toHaveValue('Synthetic instruction');
  expect(await editorSource(page)).toBe('Synthetic unsaved edits');
  await fileAction(page, '新建文档');
  await dialog.getByRole('button', { name: '不保存' }).click();
  await expect(editor).toBeFocused();
  await expect(name(page)).toHaveValue('未命名文档');
  await expect(page.locator('#ai-instruction')).toHaveValue('');
  await page.keyboard.press(`${mod}+z`);
  expect(await editorSource(page)).toBe('');
  await expect(page.locator('.preview-empty')).toBeVisible();
  expect(await saves(page)).toEqual([]);
});

async function rightClickBelowFiles(page: Page) {
  const list = (await page.locator('.file-list').boundingBox())!;
  await page.mouse.click(list.x + list.width / 2, list.y + list.height - 8, { button: 'right' });
}

test('only the local list background opens the context menu, including empty search results', async ({ page }) => {
  await launchDocument(page, original);
  await fileAction(page, '打开文件夹');
  const menu = page.getByRole('menu', { name: '本地文件' });
  const item = menu.getByRole('menuitem', { name: '新建文档' });
  await findFiles(page, '');
  for (const selector of ['.file-list button span', '.file-search input', '.file-explorer header', '.cm-content', '.preview-scroll']) {
    const prevented = await page.locator(selector).evaluate(element => !element.dispatchEvent(
      new MouseEvent('contextmenu', { bubbles: true, cancelable: true, button: 2 })));
    expect(prevented, selector).toBe(false);
    await expect(menu).toHaveCount(0);
  }
  await rightClickBelowFiles(page);
  await expect(item).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(menu).toHaveCount(0);
  await page.locator('.file-search input').fill('synthetic-no-match');
  await page.locator('.file-explorer-empty').click({ button: 'right' });
  await expect(menu).toBeVisible();
  await page.locator('.file-search input').click();
  await expect(menu).toHaveCount(0);
  await page.locator('.file-search input').press('Escape');
  await page.locator('.cm-content').fill('Synthetic pending changes');
  await rightClickBelowFiles(page);
  await item.click();
  await expect(menu).toHaveCount(0);
  await page.getByRole('alertdialog').getByRole('button', { name: '取消', exact: true }).click();
  expect(await editorSource(page)).toBe('Synthetic pending changes');
  await rightClickBelowFiles(page);
  await item.press('Enter');
  await page.getByRole('button', { name: '不保存', exact: true }).click();
  await expect(page.locator('.cm-content')).toBeFocused();
  await expect(page.locator('.file-list button.active')).toHaveCount(0);
  expect(await editorSource(page)).toBe('');
});

test('English on a narrow screen keeps the menu in view and reveals the new editor', async ({ page }) => {
  await launchDocument(page, original);
  await page.setViewportSize({ width: 320, height: 720 });
  await setLanguage(page, 'en');
  await openFileMenu(page);
  await expect(page.locator('.file-menu .header-menu-popover')).toBeInViewport({ ratio: 1 });
  await expect(page.getByRole('button', { name: 'New document', exact: true })).toBeInViewport({ ratio: 1 });
  await fileAction(page, 'Open folder');
  const box = (await page.locator('.file-list').boundingBox())!;
  await page.mouse.click(box.x + box.width - 10, box.y + box.height - 8, { button: 'right' });
  const item = page.getByRole('menuitem', { name: 'New document' });
  await expect(item).toBeInViewport({ ratio: 1 });
  await item.click();
  await expect(page.locator('.file-explorer')).toBeHidden();
  await expect(page.locator('.cm-content')).toBeFocused();
  await expect(name(page)).toHaveValue('Untitled document');
  await fileAction(page, 'Save as');
  await expect.poll(() => saves(page)).toEqual([
    { path: null, suggestedName: 'Untitled document.md', content: '', expectedContent: null, pickerContext: '/acceptance' },
  ]);
});

for (const action of ['新建文档', '另存为']) {
  test(`${action} supersedes a pending reload of the original file`, async ({ page }) => {
    await launchDocument(page, original);
    await page.evaluate(() => {
      const state = (window as any).__acceptance;
      state.disk['/acceptance/acceptance.md'] = 'Synthetic disk change';
      state.pauseRead = true;
    });
    await fileAction(page, '重新载入');
    await expect.poll(() => page.evaluate(() => !!(window as any).__acceptance.releaseRead)).toBe(true);
    if (action === '新建文档') await page.keyboard.press(`${mod}+n`);
    else {
      await nameInSavePicker(page, 'synthetic-copy.md');
      await fileAction(page, action);
      await expect(page.locator('.toast')).toContainText('已保存为 synthetic-copy.md');
    }
    await page.evaluate(() => (window as any).__acceptance.releaseRead());
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
    await expect(name(page)).toHaveValue(action === '新建文档' ? '未命名文档' : 'synthetic-copy');
    expect(await savedSource(page)).toBe(action === '新建文档' ? '' : original);
    expect((await saves(page)).at(-1).path).toBe(action === '新建文档' ? null : '/acceptance/synthetic-copy.md');
    expect(await page.evaluate(() => (window as any).__acceptance.disk['/acceptance/acceptance.md'])).toBe('Synthetic disk change');
  });
}
