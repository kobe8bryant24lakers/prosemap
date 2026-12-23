import { test, expect, type Page } from '@playwright/test';
import { chooseAction, connectModel, fileAction, launchDocument, mod, savedSource } from './helpers';

// Synthetic documents and an IPC boundary only; no credentials or network service.
const original = 'SYNTHETIC TARGET A\nSYNTHETIC TARGET B\n';
// 'custom' is a typed request with no quick action chosen.
const actions = ['polish', 'continue', 'summarize', 'custom', 'mermaid'] as const;
type Action = typeof actions[number];
const panel = (page: Page) => page.locator('.assistant-panel');
const instruction = (page: Page) => panel(page).locator('#ai-instruction');
const draft = (action: Action) => '  SYNTHETIC ' + action + ' REQUIREMENT\nKeep exact spacing.  ';

async function ready(page: Page) {
  await launchDocument(page, original, 'synthetic-instruction-a.md', 'ready', 'memory');
  await page.evaluate(() => {
    const w = window as any;
    const invoke = w.__TAURI_INTERNALS__.invoke;
    w.__instructionAcceptance = { error: '', requests: [] };
    w.__TAURI_INTERNALS__.invoke = async (command: string, args: any = {}) => {
      if (command === 'stream_ai') {
        const state = w.__instructionAcceptance;
        state.requests.push(args.request);
        if (state.error) throw state.error;
        const oldText = args.request.prompt.split('待处理 Markdown：\n')[1];
        args.onEvent.onmessage({ type: 'delta', text: JSON.stringify({ edits: [{ oldText, newText: 'SYNTHETIC SUGGESTION' }] }) });
        args.onEvent.onmessage({ type: 'done' });
        return;
      }
      return invoke(command, args);
    };
  });
  await connectModel(page);
}

async function nextDocument(page: Page, name = 'synthetic-instruction-b.md', content = 'SYNTHETIC DOCUMENT B\n') {
  await page.evaluate(({ name, content }) => {
    const state = (window as any).__acceptance;
    state.nextFile = { path: '/acceptance/' + name, name, content };
    state.disk[state.nextFile.path] = content;
  }, { name, content });
  await fileAction(page, '打开文件');
}

async function selectLine(page: Page, index: number) {
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.press('ArrowLeft');
  const lines = original.split('\n');
  const offset = lines.slice(0, index).reduce((length, line) => length + line.length + 1, 0);
  for (let position = 0; position < offset; position++) await page.keyboard.press('ArrowRight');
  for (let position = 0; position < lines[index].length; position++) await page.keyboard.press('Shift+ArrowRight');
}

test('each assistant action keeps an independent exact instruction draft', async ({ page }) => {
  await ready(page);
  await chooseAction(page, 'polish');
  for (const action of actions) {
    await chooseAction(page, action);
    await expect(instruction(page)).toHaveValue('');
    await instruction(page).fill(draft(action));
  }
  for (const action of actions) {
    await chooseAction(page, action);
    await expect.soft(instruction(page), action + ' draft after switching back').toHaveValue(draft(action), { timeout: 1000 });
  }
  expect(await savedSource(page)).toBe(original);
});

test('undoing an action returns to the typed request, and both keep their words', async ({ page }) => {
  await ready(page);
  await chooseAction(page, 'custom');
  await instruction(page).fill(draft('custom'));
  await chooseAction(page, 'polish');
  await instruction(page).fill(draft('polish'));
  await chooseAction(page, 'custom');
  await expect(instruction(page)).toHaveValue(draft('custom'), { timeout: 1000 });
  await chooseAction(page, 'polish');
  await expect(instruction(page)).toHaveValue(draft('polish'), { timeout: 1000 });
});

test('closing and reopening each explicit action preserves its instruction', async ({ page }) => {
  await ready(page);
  for (const action of actions) {
    await chooseAction(page, action);
    await instruction(page).fill(draft(action));
    await panel(page).getByRole('button', { name: '关闭 AI 助手', exact: true }).click();
    await expect(panel(page)).toHaveCount(0);
    await chooseAction(page, action);
    await expect.soft(instruction(page), action + ' draft after reopening').toHaveValue(draft(action), { timeout: 1000 });
    await panel(page).getByRole('button', { name: '关闭 AI 助手', exact: true }).click();
  }
  expect(await savedSource(page)).toBe(original);
});

for (const outcome of ['error', 'ready'] as const) {
  test(outcome + ' suggestion rejection retains requirements and retry uses the current selection', async ({ page }) => {
    await ready(page);
    await selectLine(page, 0);
    await chooseAction(page, 'custom');
    await expect(panel(page).locator('.compose-context')).toContainText('已选中 18 个字符');
    const first = 'SYNTHETIC FIRST REQUIREMENT';
    const revised = 'SYNTHETIC REVISED REQUIREMENT';
    await instruction(page).fill(first);
    await page.evaluate((outcome) => { (window as any).__instructionAcceptance.error = outcome === 'error' ? 'SYNTHETIC REQUEST FAILURE' : ''; }, outcome);
    await panel(page).getByRole('button', { name: '生成建议', exact: true }).click();
    if (outcome === 'error') await expect(page.locator('.diff-error')).toHaveText('SYNTHETIC REQUEST FAILURE');
    else await expect(page.getByRole('button', { name: '接受并替换', exact: true })).toBeEnabled();
    const firstPrompt = await page.evaluate<string>(() => (window as any).__instructionAcceptance.requests[0].prompt);
    expect(firstPrompt).toContain(first);
    expect(firstPrompt).toContain('待处理 Markdown：\nSYNTHETIC TARGET A');
    expect(firstPrompt).not.toContain('SYNTHETIC TARGET B');
    await page.getByRole('button', { name: '拒绝', exact: true }).click();
    expect(await savedSource(page)).toBe(original);
    await selectLine(page, 1);
    await chooseAction(page, 'custom');
    await expect(panel(page).locator('.compose-context')).toContainText('已选中 18 个字符');
    await expect(instruction(page)).toHaveValue(first, { timeout: 1000 });
    await instruction(page).fill(revised);
    await page.evaluate(() => { (window as any).__instructionAcceptance.error = ''; });
    await panel(page).getByRole('button', { name: '生成建议', exact: true }).click();
    await expect(page.getByRole('button', { name: '接受并替换', exact: true })).toBeEnabled();
    const retryPrompt = await page.evaluate<string>(() => (window as any).__instructionAcceptance.requests.at(-1).prompt);
    expect(retryPrompt).toContain(revised);
    expect(retryPrompt).not.toContain(first);
    expect(retryPrompt).toContain('待处理 Markdown：\nSYNTHETIC TARGET B');
    expect(retryPrompt).not.toContain('SYNTHETIC TARGET A');
    await page.getByRole('button', { name: '接受并替换', exact: true }).click();
    expect(await savedSource(page)).toBe('SYNTHETIC TARGET A\nSYNTHETIC SUGGESTION\n');
    await page.getByRole('button', { name: '撤销', exact: true }).click();
    expect(await savedSource(page)).toBe(original);
  });
}

test('a confirmed document replacement clears every action draft and does not resurrect the previous session', async ({ page }) => {
  await ready(page);
  await chooseAction(page, 'polish');
  for (const action of actions) {
    await chooseAction(page, action);
    await instruction(page).fill(draft(action));
  }
  await nextDocument(page);
  await expect(page.getByRole('textbox', { name: '文档名称', exact: true })).toHaveValue('synthetic-instruction-b');
  // Check the still-mounted action before another action click could clear it.
  await expect.soft(instruction(page)).toHaveValue('', { timeout: 1000 });
  for (const action of actions) {
    await chooseAction(page, action);
    await expect(instruction(page)).toHaveValue('');
  }
  await nextDocument(page, 'synthetic-instruction-a.md', original);
  await expect(page.getByRole('textbox', { name: '文档名称', exact: true })).toHaveValue('synthetic-instruction-a');
  for (const action of actions) {
    await chooseAction(page, action);
    await expect(instruction(page)).toHaveValue('');
  }
});

test('cancelling a dirty document replacement retains the current instruction draft', async ({ page }) => {
  await ready(page);
  await page.locator('.cm-content').click();
  await page.keyboard.press(`${mod}+a`);
  await page.keyboard.insertText('SYNTHETIC UNSAVED DOCUMENT\n');
  await expect(page.locator('.saved-state')).toContainText('未保存');
  await chooseAction(page, 'custom');
  await instruction(page).fill(draft('custom'));
  await nextDocument(page);
  const confirmation = page.getByRole('alertdialog', { name: '保存对“synthetic-instruction-a”的修改？', exact: true });
  await expect(confirmation).toBeVisible({ timeout: 1000 });
  await confirmation.getByRole('button', { name: '取消', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '文档名称', exact: true })).toHaveValue('synthetic-instruction-a');
  await expect(instruction(page)).toHaveValue(draft('custom'));
  // The next confirmed replacement clears the same still-mounted action.
  await nextDocument(page);
  await expect(confirmation).toBeVisible({ timeout: 1000 });
  await confirmation.getByRole('button', { name: '不保存', exact: true }).click();
  await expect(page.getByRole('textbox', { name: '文档名称', exact: true })).toHaveValue('synthetic-instruction-b');
  await expect(instruction(page)).toHaveValue('', { timeout: 1000 });
  expect(await savedSource(page)).toBe('SYNTHETIC DOCUMENT B\n');
});

for (const entry of ['quick action', 'shortcut'] as const) {
  test('drawing ' + entry + ' selects its own draft without importing writing requirements', async ({ page }) => {
    await ready(page);
    await chooseAction(page, 'custom');
    await instruction(page).fill(draft('custom'));
    if (entry === 'quick action') {
      await panel(page).getByRole('button', { name: '关闭 AI 助手', exact: true }).click();
      await chooseAction(page, 'mermaid');
    }
    else {
      await page.locator('.cm-content').focus();
      await page.keyboard.press(`${mod}+Shift+m`);
      await expect(panel(page).getByRole('button', { name: '绘制图表', exact: true })).toHaveAttribute('aria-pressed', 'true');
    }
    await expect(instruction(page)).toHaveValue('', { timeout: 1000 });
    await expect(panel(page).getByRole('button', { name: '生成建议', exact: true })).toBeDisabled();
    await instruction(page).fill(draft('mermaid'));
    await chooseAction(page, 'custom');
    await expect(instruction(page)).toHaveValue(draft('custom'));
    await chooseAction(page, 'mermaid');
    await expect(instruction(page)).toHaveValue(draft('mermaid'));
    expect(await savedSource(page)).toBe(original);
  });
}
