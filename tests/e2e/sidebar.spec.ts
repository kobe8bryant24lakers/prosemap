import { expect, test, type Locator, type Page } from '@playwright/test';
import { editorSource, fileAction, findFiles, launchDocument, mod, setView, showSidebar } from './helpers';

// Synthetic folder and document contents; only the native file boundary is substituted.
async function openFolder(page: Page, paths: string[]) {
  await page.evaluate(paths => {
    const w = window as any, state = w.__acceptance, invoke = w.__TAURI_INTERNALS__.invoke;
    state.folder = paths;
    for (const path of paths) state.disk[`/acceptance/${path}`] ??= `# ${path}\n`;
    const workspace = () => ({ root: '/acceptance', name: 'Synthetic folder', scanLimits: { fileCount: null, depth: null },
      files: state.folder.map((path: string) => ({ path: `/acceptance/${path}`, name: path.split('/').at(-1), relativePath: path })) });
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any) => {
      if (command === 'pick_markdown_folder') return workspace();
      if (command === 'refresh_markdown_folder') {
        state.refreshed = args.root;
        if (state.refreshError) throw state.refreshError;
        return workspace();
      }
      return invoke(command, args);
    };
  }, paths);
  await fileAction(page, '打开文件夹');
  await expect(page.locator('.file-list')).toBeVisible();
}
const file = (page: Page, name: string) => page.locator('.file-list').getByRole('button', { name, exact: true });
const cut = (label: Locator) => label.evaluate(el => el.scrollWidth > el.clientWidth);
const document = '# Synthetic start\n\nOpening words.\n\n## Middle\n\nMiddle words.\n\n### Inside\n\nInner words.\n\n## Last\n\nLast words.\n';

test('a folder path never hides a file name', async ({ page }) => {
  await launchDocument(page, document);
  await page.setViewportSize({ width: 1440, height: 900 });
  const long = 'a-synthetic-file-name-that-goes-on-for-well-over-sixty-characters-in-all';
  await openFolder(page, ['README.md', 'acceptance.md', 'docs/architecture/decisions/0002-local-first-storage.md', 'docs/architecture/overview.md', 'notes/weekly.markdown', `notes/${long}.md`]);
  for (const name of ['0002-local-first-storage', 'overview', 'weekly.markdown', 'README', 'acceptance']) {
    await expect(file(page, name)).toBeInViewport({ ratio: 1 });
    expect(await cut(file(page, name).locator('span')), name).toBe(false);
  }
  await expect(file(page, 'overview')).toHaveAttribute('title', 'docs/architecture/overview.md');
  await expect(file(page, 'acceptance')).toHaveAttribute('aria-current', 'page');
  // Folders come first, then files, each in alphabetical order.
  await expect(page.locator('.file-list > ul > li > button')).toHaveText(['docs', 'notes', 'acceptance', 'README']);
  // A name too long for the panel ends in an ellipsis; the tooltip has all of it.
  expect(await cut(file(page, long).locator('span'))).toBe(true);
  await expect(file(page, long).locator('span')).toHaveCSS('text-overflow', 'ellipsis');
  await expect(file(page, long)).toHaveAttribute('title', `notes/${long}.md`);
});

test('opening a file elsewhere reveals it, and its folders can still be closed', async ({ page }) => {
  await launchDocument(page, document);
  const many = Array.from({ length: 60 }, (_, i) => `area-${i % 6}/deep/note-${String(i).padStart(2, '0')}.md`);
  await openFolder(page, ['acceptance.md', ...many]);
  await expect(page.locator('.folder-row')).toHaveCount(6); // a large folder starts closed
  await page.evaluate(() => { const state = (window as any).__acceptance; state.nextFile = { path: '/acceptance/area-5/deep/note-59.md', name: 'note-59.md', content: '# Synthetic' }; });
  await fileAction(page, '打开文件');
  await expect(file(page, 'note-59')).toHaveAttribute('aria-current', 'page');
  await expect(file(page, 'note-59')).toBeInViewport({ ratio: 1 });
  await file(page, 'area-5').click();
  await expect(file(page, 'note-59')).toHaveCount(0);
  await page.locator('.cm-content').click();
  await page.keyboard.insertText('Synthetic edit. ');
  await expect(file(page, 'area-5')).toHaveAttribute('aria-expanded', 'false');
});

test('Find lists matches with their folder, then Escape clears it and puts it away', async ({ page }) => {
  await launchDocument(page, document);
  await openFolder(page, ['acceptance.md', 'decisions-draft.md', 'docs/architecture/decisions.md', 'docs/guide/start.md']);
  await findFiles(page, 'decisions');
  await expect(page.locator('.file-list button span')).toHaveText(['decisions-draft', 'decisions']);
  await expect(page.locator('.file-list small')).toHaveText(['docs/architecture']);
  await expect(page.locator('.file-scan-status')).toHaveText('找到 2 / 4 个文件');
  const input = page.getByLabel('查找文件', { exact: true });
  await input.press('Escape');
  await expect(input).toHaveValue('');
  await expect(input).toBeFocused();
  await expect(file(page, 'start')).toBeVisible();
  await input.press('Escape');
  await expect(input).toHaveCount(0);
  await expect(page.getByRole('button', { name: '搜索文件', exact: true })).toBeFocused();
});

test('Refresh shows files added or removed elsewhere and keeps folders as they were', async ({ page }) => {
  await launchDocument(page, document);
  await openFolder(page, ['acceptance.md', 'docs/kept.md', 'docs/removed.md', 'notes/weekly.md']);
  await file(page, 'notes').click();
  await page.evaluate(() => { (window as any).__acceptance.folder = ['acceptance.md', 'docs/added.md', 'docs/kept.md', 'notes/weekly.md']; });
  const refresh = page.getByRole('button', { name: '刷新文件', exact: true });
  await refresh.click();
  await expect(file(page, 'added')).toBeVisible();
  await expect(file(page, 'removed')).toHaveCount(0);
  await expect(file(page, 'notes')).toHaveAttribute('aria-expanded', 'false');
  expect(await page.evaluate(() => (window as any).__acceptance.refreshed)).toBe('/acceptance');
  // A folder that can no longer be read keeps its list and says why.
  await page.evaluate(() => { (window as any).__acceptance.refreshError = '该路径尚未通过系统选择器授权'; });
  await refresh.click();
  await expect(page.locator('.toast.error')).toHaveText('该路径尚未通过系统选择器授权');
  await expect(file(page, 'added')).toBeVisible();
  await expect(refresh).toBeEnabled();
});

test('files and outline share the height, scroll apart and fold away', async ({ page }) => {
  await launchDocument(page, Array.from({ length: 60 }, (_, i) => `## Synthetic section ${i}\n\nWords.\n`).join('\n'));
  await page.setViewportSize({ width: 1440, height: 800 });
  await openFolder(page, ['acceptance.md', ...Array.from({ length: 39 }, (_, i) => `note-${i}.md`)]);
  const files = page.locator('.file-list'), outline = page.locator('.outline-list');
  const height = async (list: Locator) => (await list.boundingBox())!.height;
  expect(Math.abs(await height(files) - await height(outline))).toBeLessThan(40);
  await files.hover();
  await page.mouse.wheel(0, 200);
  await expect.poll(() => files.evaluate(el => el.scrollTop)).toBeGreaterThan(100);
  expect(await outline.evaluate(el => el.scrollTop)).toBe(0);
  const shared = await height(outline);
  await page.getByRole('button', { name: 'Synthetic folder', exact: true }).click();
  await expect(files).toHaveCount(0);
  expect(await height(outline)).toBeGreaterThan(shared + 200);
  await page.getByRole('button', { name: '大纲', exact: true }).click();
  await expect(outline).toHaveCount(0);
  await expect(page.getByRole('button', { name: '大纲', exact: true })).toHaveAttribute('aria-expanded', 'false');
});

test('the sidebar starts open where there is room and remembers a choice', async ({ page }) => {
  await page.setViewportSize({ width: 1000, height: 800 });
  await launchDocument(page, document);
  const toggle = page.getByRole('button', { name: '侧边栏', exact: true });
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
  await toggle.click();
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'false');
  // An outline left open before there was a sidebar counts as a choice.
  await page.evaluate(() => { localStorage.removeItem('prosemap.sidebarOpen'); localStorage.setItem('prosemap.outlineOpen', 'true'); });
  await page.setViewportSize({ width: 1000, height: 800 });
  await page.reload();
  await expect(toggle).toHaveAttribute('aria-expanded', 'true');
});

for (const view of ['write', 'split', 'read'] as const) {
  test(`the outline marks the current section in ${view}`, async ({ page }) => {
    await launchDocument(page, document + '\nSynthetic ending.\n'.repeat(80));
    await showSidebar(page);
    await setView(page, view);
    if (view === 'read') await page.locator('.preview-scroll').evaluate(el => {
      el.scrollTop += el.querySelector('#last')!.getBoundingClientRect().top - el.getBoundingClientRect().top;
    });
    else await page.locator('.cm-line').filter({ hasText: 'Last words.' }).click();
    const stops = page.locator('.outline-row');
    await expect(stops.locator('[aria-current="location"]')).toHaveText('H2 Last');
    await expect.poll(() => stops.evaluateAll(rows => rows.map(row => (row as HTMLElement).dataset.state))).toEqual(['passed', 'passed', 'passed', 'current']);
    if (view === 'read') await page.locator('.preview-scroll').evaluate(el => { el.scrollTop = 0; });
    else await page.locator('.cm-line').filter({ hasText: 'Middle words.' }).click();
    await expect.poll(() => stops.evaluateAll(rows => rows.map(row => (row as HTMLElement).dataset.state)))
      .toEqual(view === 'read' ? ['current', 'ahead', 'ahead', 'ahead'] : ['passed', 'current', 'ahead', 'ahead']);
  });
}

test('the route draws for skipped levels, and says so when there are no headings', async ({ page }) => {
  await launchDocument(page, '# Top\n\n#### Deep\n');
  await showSidebar(page);
  const start = (name: string) => page.locator('.outline-link').filter({ hasText: name }).evaluate(el => Number.parseFloat(getComputedStyle(el).paddingLeft));
  expect(await start('Deep') - await start('Top')).toBeLessThanOrEqual(16);
  await page.locator('.cm-content').fill('Synthetic plain text');
  await expect(page.locator('.outline-empty')).toBeVisible();
});

test('a click in the outline lands on the right heading just after a long document changed', async ({ page }) => {
  const long = `# Synthetic start\n\n${'Synthetic paragraph for a long document.\n\n'.repeat(700)}## Target\n\nThe end.\n`;
  await launchDocument(page, long);
  await showSidebar(page);
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+Home`);
  await page.keyboard.insertText('New first line\n\n');
  await page.getByRole('button', { name: 'H2 Target', exact: true }).click();
  const at = await page.locator('.cm-content').evaluate(el => (el as any).cmTile.root.view.state.selection.main.head);
  expect((await editorSource(page)).slice(at, at + 9)).toBe('## Target');
});
