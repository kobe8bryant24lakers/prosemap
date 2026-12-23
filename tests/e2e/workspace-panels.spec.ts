import { test, expect, type Page } from '@playwright/test';
import { connectModel, fileAction, launchDocument, mod, openAssistant, savedSource, setLanguage, showSidebar } from './helpers';

const source = '# Synthetic panel acceptance\n\n' + Array.from({ length: 100 }, (_, i) =>
  `## Section ${i + 1}\n\nSynthetic paragraph for independent scrolling.\n\n`).join('');

async function visiblePanels(page: Page) {
  return page.locator('.workspace > .sidebar, .panes > .editor-pane, .panes > .preview-pane, .workspace > .assistant-panel').evaluateAll(elements =>
    elements.filter(element => getComputedStyle(element).display !== 'none').map(element => {
      const rect = element.getBoundingClientRect();
      return { name: element.className, x: rect.x, y: rect.y, right: rect.right, bottom: rect.bottom, width: rect.width, height: rect.height };
    }));
}

async function expectHeaderControlsReachable(page: Page) {
  const controls = await page.locator('.topbar button:visible, .format-bar button:visible, .sidebar header button:visible, .assistant-header button:visible').evaluateAll(elements => elements.map(element => {
    const rect = element.getBoundingClientRect();
    const panel = element.closest('.topbar, .editor-pane, .preview-pane, .sidebar, .assistant-panel')!.getBoundingClientRect();
    return {
      label: element.getAttribute('aria-label') ?? element.getAttribute('title') ?? element.textContent,
      insidePanel: rect.x >= panel.x && rect.right <= panel.right + 1 && rect.y >= panel.y && rect.bottom <= panel.bottom + 1,
      receivesPointer: element.contains(document.elementFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)),
    };
  }));
  for (const control of controls) {
    expect(control.insidePanel, `${control.label} stays inside its panel`).toBe(true);
    expect(control.receivesPointer, `${control.label} is not covered`).toBe(true);
  }
  if (await page.locator('.assistant-panel').isVisible()) {
    const heading = await page.locator('.assistant-title').boundingBox();
    const close = await page.locator('.assistant-header > button.icon-button').boundingBox();
    expect(heading!.x + heading!.width, 'Assistant heading leaves room for the close button').toBeLessThanOrEqual(close!.x + 1);
  }
}

for (const [width, height] of [[1440, 900], [1200, 800], [900, 600]]) {
  test(`workspace ${width}×${height}: all views and sidebar combinations remain visible and scroll independently`, async ({ page }, testInfo) => {
    await page.setViewportSize({ width, height });
    await launchDocument(page, source);
    await page.evaluate(() => {
      const w = window as any;
      const original = w.__TAURI_INTERNALS__.invoke;
      w.__TAURI_INTERNALS__.invoke = (command: string, args: any) => command === 'pick_markdown_folder'
        ? Promise.resolve({ root: '/acceptance', name: 'Synthetic workspace', files: Array.from({ length: 40 }, (_, i) => ({
          path: `/acceptance/synthetic-${i + 1}.md`, name: `synthetic-${i + 1}.md`, relativePath: `synthetic-${i + 1}.md`,
        })) }) : command === 'stream_ai'
        ? Promise.resolve().then(() => { args.onEvent.onmessage({ type: 'delta', text: 'Synthetic answer.\n\n'.repeat(60) }); args.onEvent.onmessage({ type: 'done' }); })
        : original(command, args);
    });
    // A long answer gives the assistant something to scroll.
    await connectModel(page);
    await openAssistant(page);
    await page.getByRole('button', { name: '文档问答', exact: true }).click();
    await page.locator('#document-question').fill('Synthetic question');
    await page.getByRole('button', { name: '发送问题', exact: true }).click();
    await expect(page.locator('.question-answer')).toHaveCount(1);
    await page.getByRole('button', { name: '关闭 AI 助手', exact: true }).click();
    await fileAction(page, '打开文件夹');
    await expect(page.locator('.file-list')).toBeVisible();
    await showSidebar(page, false);

    for (const [files, ai] of [[false, false], [true, false], [true, true], [false, true]]) {
      await showSidebar(page, files);
      if (await page.locator('.assistant-panel').isVisible() !== ai) {
        await page.getByRole('button', { name: ai ? 'AI 文字助手' : '关闭 AI 助手', exact: true }).click();
      }
      for (const view of ['编辑', '阅读', '双栏']) {
        await page.getByRole('button', { name: view, exact: true }).click();
        const panels = await visiblePanels(page);
        for (const panel of panels) {
          expect(panel.x, `${panel.name} left edge`).toBeGreaterThanOrEqual(0);
          expect(panel.right, `${panel.name} right edge`).toBeLessThanOrEqual(width + 1);
          expect(panel.bottom, `${panel.name} bottom edge`).toBeLessThanOrEqual(height + 1);
          expect(panel.height).toBeGreaterThan(100);
        }
        for (let i = 0; i < panels.length; i++) for (let j = i + 1; j < panels.length; j++) {
          const a = panels[i], b = panels[j];
          const overlap = Math.min(a.right, b.right) - Math.max(a.x, b.x);
          // Beside a split view in a small window, the assistant lies over the preview so the editor keeps its width.
          if (width <= 1100 && view === '双栏' && a.name === 'preview-pane' && b.name.startsWith('assistant-panel')) continue;
          expect(overlap, `${view}: ${a.name} overlaps ${b.name}; files=${files}, ai=${ai}`).toBeLessThanOrEqual(1);
        }
        const box = (await page.locator('.saved-state').boundingBox())!;
        expect(box.x + box.width).toBeLessThanOrEqual(width);
        const overflow = await page.locator('.app-shell, .workspace, .panes').evaluateAll(elements => elements.map(element => element.scrollHeight - element.clientHeight));
        expect(overflow, `${view}: only panels scroll; files=${files}, ai=${ai}`).toEqual([0, 0, 0]);
        await expect(page.getByRole('button', { name: '侧边栏', exact: true })).toBeInViewport();
        if (ai) await expect(page.getByRole('button', { name: '关闭 AI 助手', exact: true })).toBeInViewport();
        await expectHeaderControlsReachable(page);
        await setLanguage(page, 'en');
        await expectHeaderControlsReachable(page);
        if (files && ai && view === '双栏') await page.screenshot({ path: testInfo.outputPath('both-panels-en.png') });
        await setLanguage(page, 'zh-CN');
      }
      if (files && ai) {
        const fileList = page.locator('.file-list');
        const editorScroll = page.locator('.cm-scroller');
        await page.locator('.cm-content').click();
        await page.keyboard.press(`${mod}+Home`);
        // CodeMirror leaves a small scroll margin around the first line.
        await expect.poll(() => editorScroll.evaluate(element => element.scrollTop)).toBeLessThan(100);
        await page.evaluate(() => new Promise(resolve => setTimeout(resolve, 250)));
        const editorTop = await editorScroll.evaluate(element => element.scrollTop);
        const fileBottom = await fileList.evaluate(element => element.scrollHeight - element.clientHeight);
        expect(fileBottom).toBeGreaterThan(0);
        await fileList.hover(); await page.mouse.wheel(0, fileBottom + 1);
        // WebKit animates native wheel scrolling. Wait for this gesture to
        // finish before using its offset to check another panel's independence.
        await expect.poll(() => fileList.evaluate(element => element.scrollTop)).toBe(fileBottom);
        expect(await editorScroll.evaluate(element => element.scrollTop)).toBe(editorTop);
        const fileTop = await fileList.evaluate(element => element.scrollTop);
        await editorScroll.hover(); await page.mouse.wheel(0, 600);
        await expect.poll(() => editorScroll.evaluate(element => element.scrollTop)).toBeGreaterThan(editorTop);
        expect(await fileList.evaluate(element => element.scrollTop)).toBe(fileTop);
        const answers = page.locator('.question-history');
        const answersTop = await answers.evaluate(element => element.scrollTop);
        expect(answersTop).toBeGreaterThan(0); // it follows the answer to its end
        await answers.hover(); await page.mouse.wheel(0, -300);
        await expect.poll(() => answers.evaluate(element => element.scrollTop)).toBeLessThan(answersTop);
        expect(await fileList.evaluate(element => element.scrollTop)).toBe(fileTop);
      }
      await page.locator('.cm-content').click();
      await page.keyboard.press(`${mod}+End`);
      await page.keyboard.insertText('PANEL_EDIT');
      expect(await savedSource(page)).toBe(source + 'PANEL_EDIT');
      await page.getByRole('button', { name: '撤销', exact: true }).click();
      expect(await savedSource(page)).toBe(source);
    }
  });
}
