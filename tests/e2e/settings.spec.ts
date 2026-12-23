import { expect, test, type Page } from '@playwright/test';
import { chooseAction, connectModel, launchDocument, openAssistant, setLanguage, shareAction } from './helpers';

const source = '# Synthetic settings\n\nSynthetic paragraph.\n';
const settings = (page: Page) => page.getByRole('dialog', { name: '设置', exact: true });
const tab = (page: Page, name: string) => settings(page).getByRole('tab', { name, exact: true });
const open = (page: Page) => page.getByRole('button', { name: '设置', exact: true }).click();
const shown = async (page: Page, name: string) => {
  await expect(tab(page, name)).toHaveAttribute('aria-selected', 'true');
  await expect(settings(page).getByRole('tabpanel')).toHaveCount(1);
  await expect(settings(page).getByRole('tabpanel', { name, exact: true })).toBeVisible();
};

test('opens on AI models until a model is connected, and on General afterwards', async ({ page }) => {
  await launchDocument(page, source);
  await open(page);
  await shown(page, 'AI 模型');
  await expect(tab(page, 'AI 模型')).toBeFocused();
  await page.keyboard.press('Escape');
  await connectModel(page);
  await open(page);
  await shown(page, '通用');
  await page.getByRole('button', { name: '关闭设置', exact: true }).click();
  await expect(settings(page)).toHaveCount(0);
  await openAssistant(page);
  await page.locator('.assistant-panel').getByRole('button', { name: '管理模型', exact: true }).click();
  await shown(page, 'AI 模型');
});

test('General applies at once and has nothing to save', async ({ page }) => {
  await launchDocument(page, source);
  await open(page);
  await tab(page, '通用').click();
  const general = settings(page).getByRole('tabpanel', { name: '通用', exact: true });
  await expect(general.getByRole('button')).toHaveCount(0);
  await general.getByRole('radio', { name: '深色', exact: true }).check({ force: true });
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await general.getByRole('combobox', { name: '界面语言', exact: true }).selectOption('en');
  await expect(page.getByRole('dialog', { name: 'Settings', exact: true }).getByRole('tab')).toHaveText(['General', 'AI models', 'Sharing']);
  await page.keyboard.press('Escape');
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('arrow keys, Home and End move between the tabs, and Tab goes on to the panel', async ({ page }) => {
  await launchDocument(page, source);
  await open(page);
  for (const [key, name] of [['ArrowRight', '协作'], ['ArrowRight', '通用'], ['ArrowLeft', '协作'], ['Home', '通用'], ['End', '协作'], ['ArrowLeft', 'AI 模型']]) {
    await page.keyboard.press(key);
    await shown(page, name);
    await expect(tab(page, name)).toBeFocused();
  }
  await page.keyboard.press('Tab');
  await expect(settings(page).getByRole('button', { name: '添加模型', exact: true })).toBeFocused();
});

test('a half-filled model survives a look at the other tabs, and is dropped on Cancel', async ({ page }) => {
  await launchDocument(page, source);
  await open(page);
  await settings(page).getByLabel('模型名称', { exact: true }).fill('synthetic-half');
  for (const name of ['通用', '协作', 'AI 模型']) await tab(page, name).click();
  await expect(settings(page).getByLabel('模型名称', { exact: true })).toHaveValue('synthetic-half');
  await settings(page).getByRole('button', { name: '取消', exact: true }).click();
  await open(page);
  await expect(settings(page).getByLabel('模型名称', { exact: true })).toHaveValue('');
});

test('language and appearance stay within reach when the saved models cannot be read', async ({ page }) => {
  await launchDocument(page, source, 'synthetic-settings.md', 'failed');
  await open(page);
  await shown(page, 'AI 模型');
  await expect(settings(page).getByRole('status')).toHaveText('测试：读取系统配置失败');
  await tab(page, '通用').click();
  await settings(page).getByRole('combobox', { name: '界面语言', exact: true }).selectOption('en');
  await expect(page.locator('html')).toHaveAttribute('lang', 'en');
});

test('the tabs stay where they are while the panels change height', async ({ page }) => {
  await launchDocument(page, source);
  for (const viewport of [{ width: 1440, height: 900 }, { width: 900, height: 600 }]) {
    await page.setViewportSize(viewport);
    await open(page);
    const tops = [];
    for (const name of ['AI 模型', '通用', '协作']) {
      await tab(page, name).click();
      tops.push((await settings(page).getByRole('tablist').boundingBox())!.y);
      const box = (await settings(page).boundingBox())!;
      expect(box.y + box.height, `${name} at ${viewport.height}px`).toBeLessThanOrEqual(viewport.height - 8);
    }
    expect(new Set(tops).size).toBe(1);
    await page.keyboard.press('Escape');
  }
});

test('sharing servers are kept here, and none is contacted before the tab is opened', async ({ page }) => {
  // The desktop app reaches servers through its own socket, which the test boundary records and refuses.
  const contacted = () => page.evaluate(() => (window as any).__acceptance.calls
    .filter((call: any) => call.command === 'plugin:websocket|connect').map((call: any) => new URL(call.args.url).hostname));
  await page.addInitScript(() => localStorage.setItem('prosemap.collab.servers', '["https://first.example.test"]'));
  await launchDocument(page, source);
  await open(page);
  await tab(page, '通用').click();
  await page.waitForTimeout(700);
  expect(await contacted()).toEqual([]);
  await tab(page, '协作').click();
  const sharing = settings(page).getByRole('tabpanel', { name: '协作', exact: true });
  await expect.poll(contacted).toContain('first.example.test');
  await sharing.getByRole('textbox').fill('https://second.example.test');
  await sharing.getByRole('button', { name: '保存为默认服务器', exact: true }).click();
  await expect(sharing.locator('.settings-footer').getByRole('status')).toHaveText('已设为默认服务器');
  await expect(sharing.getByRole('listitem')).toHaveCount(2);
  await expect(sharing.getByRole('listitem').first()).toContainText('https://second.example.test');
  await sharing.getByRole('button', { name: '移除服务器 https://first.example.test', exact: true }).click();
  await expect(sharing.getByRole('listitem')).toHaveCount(1);
  expect(await page.evaluate(() => localStorage.getItem('prosemap.collab.servers'))).toBe('["https://second.example.test"]');
});

test('large dialogs keep clear of the window buttons on a Mac', async ({ page }) => {
  await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'platform', { get: () => 'MacIntel' }));
  await launchDocument(page, source);
  await page.setViewportSize({ width: 900, height: 600 });
  await expect(page.locator('html')).toHaveAttribute('data-window-buttons', /.*/);
  await page.evaluate(() => {
    const w = window as any, invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any) => {
      if (command !== 'stream_ai') return invoke(command, args);
      args.onEvent.onmessage({ type: 'delta', text: '# Synthetic suggestion\n' });
      args.onEvent.onmessage({ type: 'done' });
    };
  });
  await open(page);
  expect((await settings(page).boundingBox())!.y).toBeGreaterThanOrEqual(44);
  await page.keyboard.press('Escape');
  await connectModel(page);
  await chooseAction(page, 'polish');
  await page.getByRole('button', { name: '生成建议', exact: true }).click();
  const comparison = page.locator('.diff-modal');
  await expect(comparison.getByRole('button', { name: '接受并替换', exact: true })).toBeEnabled();
  expect((await comparison.boundingBox())!.y).toBeGreaterThanOrEqual(44);
  await expect(comparison.getByRole('button', { name: '接受并替换', exact: true })).toBeInViewport({ ratio: 1 });
});

test('decisions sit in one row in the sharing and comparison dialogs', async ({ page }) => {
  await launchDocument(page, source);
  await page.evaluate(() => {
    const w = window as any, invoke = w.__TAURI_INTERNALS__.invoke;
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any) => {
      if (command === 'desktop_host') return args.request.action === 'networks' ? [{ name: 'en0', address: '192.0.2.10' }] : { running: false, origin: '', rooms: [] };
      if (command !== 'stream_ai') return invoke(command, args);
      args.onEvent.onmessage({ type: 'delta', text: '# Synthetic suggestion\n' });
      args.onEvent.onmessage({ type: 'done' });
    };
  });
  const row = (selector: string) => page.locator(selector).evaluate(footer => {
    const tops = [...footer.querySelectorAll('button')].map(button => Math.round(button.getBoundingClientRect().top + button.getBoundingClientRect().height / 2));
    return { buttons: tops.length, rows: new Set(tops).size };
  });
  for (const locale of ['zh-CN', 'en'] as const) for (const viewport of [{ width: 1440, height: 900 }, { width: 900, height: 600 }]) {
    await setLanguage(page, locale);
    await page.setViewportSize(viewport);
    await shareAction(page, locale === 'en' ? 'Share this document' : '共享此文档');
    await expect(page.getByRole('button', { name: /^(启动并恢复房间|Start and restore rooms)$/ })).toBeVisible();
    expect(await row('.collab-dialog footer'), `${locale} at ${viewport.width}px`).toEqual({ buttons: 3, rows: 1 });
    await expect(page.locator('.collab-dialog footer .header-primary')).toBeInViewport({ ratio: 1 });
    await page.keyboard.press('Escape');
  }
  await connectModel(page);
  await chooseAction(page, 'polish');
  await page.getByRole('button', { name: 'Suggest', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Accept and replace', exact: true })).toBeEnabled();
  expect(await row('.diff-footer')).toEqual({ buttons: 3, rows: 1 });
});
