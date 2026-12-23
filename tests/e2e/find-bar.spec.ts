import { expect, test, type Page } from '@playwright/test';
import { editorSource, launchDocument, mod, setLanguage, setView, showSidebar } from './helpers';

const source = '# Synthetic plan\n\nA plan for the plan.\n\nPlanning ahead.\n';
const bar = (page: Page) => page.locator('.find-bar');
const search = (page: Page) => bar(page).locator('input[name="search"]');
const replace = (page: Page) => bar(page).locator('input[name="replace"]');
const count = (page: Page) => bar(page).locator('.find-count');
const selected = (page: Page) => page.locator('.cm-content').evaluate(el => { const { state } = (el as any).cmTile.root.view, { from, to } = state.selection.main; return [state.doc.lineAt(from).number, state.sliceDoc(from, to)]; });
async function openFind(page: Page) {
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+Home`);
  await page.keyboard.press(`${mod}+f`);
  await expect(search(page)).toBeFocused();
}

test('the count follows typing, moving and editing', async ({ page }) => {
  await launchDocument(page, source);
  await openFind(page);
  await expect(count(page)).toHaveText('');
  await search(page).fill('plan');
  await expect(count(page)).toHaveText('共 4 处');
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('1 / 4');
  expect(await selected(page)).toEqual([1, 'plan']);
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('2 / 4');
  await page.keyboard.press('Shift+Enter');
  await expect(count(page)).toHaveText('1 / 4');
  await bar(page).getByRole('button', { name: '上一个', exact: true }).click();
  await expect(count(page)).toHaveText('4 / 4'); // back round the end
  await bar(page).getByRole('button', { name: '下一个', exact: true }).click();
  await expect(count(page)).toHaveText('1 / 4');
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+End`);
  await page.keyboard.insertText('One more plan.');
  await expect(count(page)).toHaveText('共 5 处');
  await search(page).fill('nothing like this');
  await expect(count(page)).toHaveText('没有匹配项');
  await setLanguage(page, 'en');
  await expect(count(page)).toHaveText('No matches');
  await expect(search(page)).toHaveAttribute('placeholder', 'Find');
  await search(page).fill('plan');
  await expect(count(page)).toHaveText('5 found');
  await search(page).press('Enter');
  await expect(count(page)).toHaveText(/^\d of 5$/);
});

test('case, whole words and expressions narrow the count, and a broken expression says so', async ({ page }) => {
  await launchDocument(page, source);
  await openFind(page);
  await search(page).fill('plan');
  const option = (name: string) => bar(page).getByRole('checkbox', { name, exact: true });
  await option('区分大小写').check();
  await expect(count(page)).toHaveText('共 3 处');
  await option('区分大小写').uncheck();
  await option('全词匹配').check();
  await expect(count(page)).toHaveText('共 3 处');
  await option('全词匹配').uncheck();
  await option('正则表达式').check();
  await search(page).fill('pl(an');
  await expect(count(page)).toHaveText('表达式无效');
  await expect(search(page)).toHaveAttribute('aria-invalid', 'true');
  for (const name of ['替换', '全部替换']) await expect(bar(page).getByRole('button', { name, exact: true })).toBeDisabled();
  await search(page).fill('pl(an)');
  await expect(search(page)).toHaveAttribute('aria-invalid', 'false');
  await expect(count(page)).toHaveText('共 4 处');
  // An expression that can match nothing neither counts nor hangs.
  await search(page).fill('q*');
  await expect(count(page)).toHaveText('没有匹配项');
});

test('replace all is one step to undo, and Escape returns to the editor', async ({ page }) => {
  await launchDocument(page, source);
  await openFind(page);
  await search(page).fill('plan');
  await replace(page).fill('route');
  await bar(page).getByRole('button', { name: '全部替换', exact: true }).click();
  expect(await editorSource(page)).toBe('# Synthetic route\n\nA route for the route.\n\nroutening ahead.\n');
  await expect(count(page)).toHaveText('没有匹配项');
  await search(page).press('Escape');
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('.cm-content')).toBeFocused();
  await page.keyboard.press(`${mod}+z`);
  expect(await editorSource(page)).toBe(source);
});

// WebKit, the engine of the Mac app, gives a clicked button no focus of its own.
test('clicking in the bar leaves the keyboard there, and closing it returns to the text', async ({ page }) => {
  await launchDocument(page, source);
  await openFind(page);
  const button = (name: string) => bar(page).getByRole('button', { name, exact: true });
  const matchCase = bar(page).getByRole('checkbox', { name: '区分大小写', exact: true });
  await search(page).fill('plan');
  await button('下一个').click();
  await expect(search(page)).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('2 / 4');
  await matchCase.click();
  await expect(matchCase).toBeChecked();
  await expect(search(page)).toBeFocused();
  await matchCase.click();
  await page.locator('.cm-content').click();
  await button('下一个').click();
  await expect(search(page)).toBeFocused(); // not in the text, where Enter would replace the match
  await replace(page).fill('route');
  await button('全部替换').click();
  await expect(replace(page)).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('.cm-content')).toBeFocused();
  await page.keyboard.press(`${mod}+f`);
  await button('关闭查找').click();
  await expect(bar(page)).toHaveCount(0);
  await expect(page.locator('.cm-content')).toBeFocused();
});

test('a button pressed from the keyboard keeps its focus', async ({ page }) => {
  await launchDocument(page, source);
  await openFind(page);
  await search(page).fill('plan');
  const next = bar(page).getByRole('button', { name: '下一个', exact: true });
  await next.focus();
  await page.keyboard.press('Enter');
  await expect(count(page)).toHaveText('1 / 4');
  await expect(next).toBeFocused();
});

test('Enter while choosing a Chinese word does not search', async ({ page }) => {
  await launchDocument(page, source);
  await openFind(page);
  await search(page).fill('plan');
  await search(page).dispatchEvent('keydown', { key: 'Enter', isComposing: true, bubbles: true });
  await expect(count(page)).toHaveText('共 4 处');
  await search(page).press('Enter');
  await expect(count(page)).toHaveText('1 / 4');
});

test('the bar stays inside the editor in the smallest window and matches the other fields', async ({ page }) => {
  await launchDocument(page, source);
  await page.setViewportSize({ width: 900, height: 600 });
  for (const locale of ['zh-CN', 'en'] as const) {
   for (const sidebar of [false, true]) {
    if (locale === 'en') await setLanguage(page, 'en');
    await showSidebar(page, sidebar);
    await openFind(page);
    await search(page).fill('plan');
    const pane = (await page.locator('.editor-pane').boundingBox())!;
    for (const part of await bar(page).locator('input, button, .find-count').all()) {
      const box = (await part.boundingBox())!;
      expect(box.x, locale).toBeGreaterThanOrEqual(pane.x);
      expect(box.x + box.width, locale).toBeLessThanOrEqual(pane.x + pane.width);
    }
    if (!sidebar) expect((await bar(page).boundingBox())!.height, locale).toBeLessThan(90);
    expect((await search(page).boundingBox())!.width, locale).toBeGreaterThan(70);
    await search(page).press('Escape');
   }
  }
  await openFind(page);
  await expect(bar(page).locator('.find-field').first()).toHaveCSS('border-top-color', 'rgb(10, 99, 136)');
});

test('matches are marked in sand, and the current one stands out', async ({ page }) => {
  await launchDocument(page, source);
  await setView(page, 'write');
  await openFind(page);
  await search(page).fill('plan');
  await search(page).press('Enter');
  await expect(page.locator('.cm-searchMatch')).toHaveCount(4);
  await expect(page.locator('.cm-searchMatch').nth(1)).toHaveCSS('background-color', 'rgb(251, 242, 216)');
  await expect(page.locator('.cm-searchMatch-selected')).toHaveCSS('background-color', 'rgb(243, 207, 106)');
});
