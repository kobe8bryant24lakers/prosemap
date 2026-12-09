import { expect, test, type Page } from '@playwright/test';
import { launchDocument } from './helpers';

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
    }
  }
});

test('code-block formatting is not drawn with the AI sparkle icon', async ({ page }) => {
  await launchDocument(page, draft);
  const format = page.getByRole('button', { name: '格式化代码块', exact: true });
  await expect(format.locator('svg')).toHaveCount(1);
  await expect(format.locator('svg.lucide-sparkles')).toHaveCount(0);
});
