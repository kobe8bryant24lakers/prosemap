import { expect, test, type Page } from '@playwright/test';
import { chooseAction, connectModel, editorSource, launchDocument, mod, openAssistant, openReferences, setLanguage, setView, showSidebar } from './helpers';

const source = 'SYNTHETIC first line\n\nSYNTHETIC second line\n';
const panel = (page: Page) => page.locator('.assistant-panel');
const field = (page: Page) => page.locator('#ai-instruction');
const suggest = (page: Page) => panel(page).getByRole('button', { name: '生成建议', exact: true });
const scope = (page: Page) => panel(page).locator('.compose-context');

async function ready(page: Page, model = true) {
  await launchDocument(page, source, 'synthetic-assistant.md', 'ready', 'memory');
  await page.evaluate(() => {
    const w = window as any, invoke = w.__TAURI_INTERNALS__.invoke;
    w.__assistant = { requests: [] };
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any) => {
      if (command === 'cancel_ai') return;
      if (command === 'pick_ai_context_files') return [{ path: '/acceptance/synthetic-notes.txt', name: 'synthetic-notes.txt', content: 'SYNTHETIC REFERENCE' }];
      if (command !== 'stream_ai') return invoke(command, args);
      w.__assistant.requests.push({ system: args.request.system, prompt: args.request.prompt });
      const custom = args.request.system.includes('oldText') || args.request.prompt.includes('oldText');
      // Each suggestion differs, so there is always something to accept.
      args.onEvent.onmessage({ type: 'delta', text: custom ? JSON.stringify({ edits: [{ oldText: 'first', newText: 'opening' }] }) : `SYNTHETIC suggestion ${w.__assistant.requests.length}\n` });
      args.onEvent.onmessage({ type: 'done' });
    };
  });
  if (model) await connectModel(page);
}
async function sentRequest(page: Page, number: number) {
  await expect(page.getByRole('button', { name: '接受并替换', exact: true })).toBeEnabled();
  return page.evaluate(number => (window as any).__assistant.requests[number - 1], number);
}
async function selectFirstLine(page: Page) {
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+Home`);
  await page.keyboard.press('Shift+End');
}

test('opens ready to type, with nothing chosen and nothing to send', async ({ page }) => {
  await ready(page);
  await openAssistant(page);
  await expect(field(page)).toBeFocused();
  await expect(panel(page).locator('.assistant-actions [aria-pressed="true"]')).toHaveCount(0);
  await expect(suggest(page)).toBeDisabled();
  await field(page).fill('  ');
  await expect(suggest(page)).toBeDisabled();
  await field(page).fill('Make it warmer');
  await expect(suggest(page)).toBeEnabled();
});

test('a typed request is used on its own; a quick action can be chosen and undone', async ({ page }) => {
  await ready(page);
  await openAssistant(page);
  await field(page).fill('Say opening instead of first');
  await chooseAction(page, 'polish');
  await expect(field(page)).toHaveValue('');
  await expect(suggest(page)).toBeEnabled(); // polishing needs no further words
  await chooseAction(page, 'custom');
  await expect(field(page)).toHaveValue('Say opening instead of first');
  await field(page).press(`${mod}+Enter`);
  expect((await sentRequest(page, 1)).prompt).toContain('用户要求：Say opening instead of first\n');
  await page.getByRole('button', { name: '接受并替换', exact: true }).click();
  expect(await editorSource(page)).toBe(source.replace('first', 'opening'));
  await openAssistant(page);
  await expect(panel(page).locator('.ai-conversation-instruction')).toHaveText('Say opening instead of first');
});

test('edits follow the selection, and can be switched to the whole document', async ({ page }) => {
  await ready(page);
  await openAssistant(page);
  await expect(scope(page)).toHaveText('全文');
  await selectFirstLine(page);
  const picker = panel(page).getByRole('combobox', { name: '处理范围', exact: true });
  await expect(picker).toHaveValue('selection');
  await expect(picker.locator('option:checked')).toHaveText('已选中 20 个字符');
  await picker.selectOption('document');
  await chooseAction(page, 'polish');
  await suggest(page).click();
  expect((await sentRequest(page, 1)).prompt).toContain('second line');
  await page.getByRole('button', { name: '拒绝', exact: true }).click();
  await selectFirstLine(page);
  await openAssistant(page);
  await expect(picker).toHaveValue('selection'); // a new selection leads again
  await suggest(page).click();
  expect((await sentRequest(page, 2)).prompt).not.toContain('second line');
});

test('a suggestion card says what became of it, and New chat clears the conversation', async ({ page }) => {
  await ready(page);
  const cards = panel(page).locator('.ai-conversation-turns > li');
  for (const [decision, status] of [['接受并替换', '已应用'], ['拒绝', '已放弃']]) {
    await chooseAction(page, 'polish');
    await suggest(page).click();
    await page.getByRole('button', { name: decision, exact: true }).click();
    await openAssistant(page);
    await expect(cards.last().locator('summary small')).toHaveText(status);
    await expect(cards.last().locator('pre')).toBeVisible();
  }
  await expect(cards).toHaveCount(2);
  await expect(cards.first().locator('pre')).toBeHidden();
  await panel(page).getByRole('button', { name: '新对话', exact: true }).click();
  await expect(cards).toHaveCount(0);
  await expect(panel(page).getByRole('button', { name: '新对话', exact: true })).toBeDisabled();
});

test('references open from their button and are counted there', async ({ page }) => {
  await ready(page);
  await openAssistant(page);
  const toggle = panel(page).getByRole('button', { name: /^参考资料/ });
  await expect(toggle).toHaveText('参考资料');
  await expect(page.locator('#assistant-references')).toHaveCount(0);
  await openReferences(page);
  await panel(page).getByRole('button', { name: '添加文件', exact: true }).click();
  await expect(toggle).toHaveText('参考资料1');
  await panel(page).getByRole('button', { name: '文档问答', exact: true }).click();
  await expect(toggle).toHaveText('参考资料1');
  await expect(panel(page).locator('.assistant-context-list')).toContainText('synthetic-notes.txt');
  await toggle.click();
  await expect(page.locator('#assistant-references')).toHaveCount(0);
});

test('without a model the box gives way to one button, and comes back once connected', async ({ page }) => {
  await ready(page, false);
  await openAssistant(page);
  const connect = panel(page).getByRole('button', { name: /先连接一个模型/ });
  await expect(connect).toBeFocused();
  for (const mode of ['编辑文档', '文档问答']) {
    await panel(page).getByRole('button', { name: mode, exact: true }).click();
    await expect(connect).toBeVisible();
    await expect(panel(page).locator('textarea, .run-button')).toHaveCount(0);
  }
  await connect.click();
  await expect(page.getByRole('dialog', { name: '模型连接', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await connectModel(page);
  await expect(page.locator('#document-question')).toBeVisible();
  await expect(connect).toHaveCount(0);
  // The model is chosen here, not in the main bar.
  await expect(panel(page).getByRole('combobox', { name: '切换模型', exact: true })).toBeVisible();
  await expect(page.locator('.topbar').getByRole('combobox')).toHaveCount(0);
});

test('in the smallest window the box stays in view and the editor keeps its width', async ({ page }) => {
  await ready(page);
  await page.setViewportSize({ width: 900, height: 600 });
  const width = async (selector: string) => (await page.locator(selector).boundingBox())!.width;
  for (const locale of ['zh-CN', 'en'] as const) for (const sidebar of [false, true]) {
    if (locale === 'en') await setLanguage(page, 'en');
    await showSidebar(page, sidebar);
    await setView(page, 'split');
    const before = await width('.editor-pane');
    await openAssistant(page);
    expect(await width('.editor-pane')).toBe(before);
    await expect(field(page)).toBeInViewport({ ratio: 1 });
    await expect(panel(page).locator('.run-button')).toBeInViewport({ ratio: 1 });
    const editor = (await page.locator('.editor-pane').boundingBox())!, assistant = (await panel(page).boundingBox())!;
    expect(assistant.x, `${locale} sidebar ${sidebar}`).toBeGreaterThanOrEqual(editor.x + editor.width - 1);
    for (const part of await panel(page).locator('button:visible, select:visible').all()) {
      const box = (await part.boundingBox())!;
      expect(box.x + box.width, await part.innerText()).toBeLessThanOrEqual(900);
    }
    // Writing with the assistant beside it gives it a column of its own.
    await setView(page, 'write');
    expect((await page.locator('.editor-pane').boundingBox())!.width).toBeLessThan(900 - 339);
    await panel(page).getByRole('button', { name: /^(关闭 AI 助手|Close AI assistant)$/ }).click();
  }
});

test('everything AI is magenta', async ({ page }) => {
  await ready(page);
  await openAssistant(page);
  await field(page).fill('Synthetic request');
  await expect(suggest(page)).toHaveCSS('background-color', 'rgb(160, 32, 107)');
  await expect(page.locator('.workspace-assistant-toggle')).toHaveCSS('color', 'rgb(160, 32, 107)');
  await chooseAction(page, 'polish');
  await expect(panel(page).getByRole('button', { name: '润色', exact: true })).toHaveCSS('border-top-color', 'rgb(160, 32, 107)');
});
