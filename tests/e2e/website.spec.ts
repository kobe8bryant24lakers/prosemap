// The product page in website/, opened under the address prefix that GitHub Pages gives it. It has no build step and needs no server.
import { expect, test, type Browser, type Page } from '@playwright/test';
import { existsSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';

const site = 'https://website.test/prosemap/', files = new URL('../../website/', import.meta.url);
const types: Record<string, string> = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.webp': 'image/webp', '.woff2': 'font/woff2', '.jpg': 'image/jpeg', '.md': 'text/markdown', '.json': 'application/json' };

async function open(page: Page, path: string) {
  const problems: string[] = [];
  page.on('pageerror', error => problems.push(error.message));
  await page.route('**/*', route => {
    const url = new URL(route.request().url());
    if (!url.href.startsWith(site)) { problems.push(`another host: ${url.href}`); return route.abort(); }
    const file = new URL(url.pathname.slice('/prosemap/'.length).replace(/(^|\/)$/, '$1index.html'), files);
    if (!existsSync(file)) { problems.push(`missing: ${url.pathname}`); return route.fulfill({ status: 404 }); }
    return route.fulfill({ body: readFileSync(file), contentType: types[extname(file.pathname)] ?? 'application/octet-stream' });
  });
  await page.goto(site + path);
  return problems;
}
async function withoutScript(browser: Browser, path: string) {
  const page = await (await browser.newContext({ javaScriptEnabled: false })).newPage();
  await open(page, path);
  return page;
}

for (const [path, language] of [['', 'en'], ['zh/', 'zh-CN']] as const) {
  test.describe(language, () => {
    test('loads everything from its own folder, and every picture has its stated size', async ({ page }) => {
      const problems = await open(page, path);
      await expect(page.locator('html')).toHaveAttribute('lang', language);
      const wrong = await page.evaluate(async () => {
        const pictures = [...document.images].filter(image => image.getAttribute('src'));
        for (const image of pictures) image.loading = 'eager';
        await Promise.all(pictures.map(image => image.decode()));
        // Diagrams are shown at a set scale; their shape still has to match.
        return pictures.filter(image => Math.abs(image.naturalWidth / image.naturalHeight - Number(image.getAttribute('width')) / Number(image.getAttribute('height'))) > .02).map(image => image.src);
      });
      expect(wrong).toEqual([]);
      expect(problems).toEqual([]);
    });

    test('has an ordered outline, named links and anchors that exist', async ({ page }) => {
      await open(page, path);
      const found = await page.evaluate(() => {
        const levels = [...document.querySelectorAll('h1, h2, h3, h4')].map(heading => Number(heading.tagName[1])), ids = [...document.querySelectorAll('[id]')].map(element => element.id);
        return {
          titles: levels.filter(level => level === 1).length,
          skipped: levels.filter((level, index) => index > 0 && level > levels[index - 1] + 1).length,
          unnamed: [...document.links].filter(link => !(link.getAttribute('aria-label') ?? link.textContent)!.trim()).length,
          doubled: ids.length - new Set(ids).size,
          lost: [...document.querySelectorAll('a[href^="#"]')].map(link => link.getAttribute('href')!).filter(href => !document.querySelector(href)),
          undescribed: [...document.images].filter(image => !image.hasAttribute('alt')).length,
        };
      });
      expect(found).toEqual({ titles: 1, skipped: 0, unnamed: 0, doubled: 0, lost: [], undescribed: 0 });
    });

    test('downloads point to one released version, and the example is there', async ({ page }) => {
      await open(page, path);
      const packages = await page.locator('#download a[href*="/releases/download/"]').evaluateAll(links => links.map(link => (link as HTMLAnchorElement).href));
      expect(packages.map(href => href.split('.').at(-1)).sort()).toEqual(['AppImage', 'deb', 'dmg', 'exe', 'msi']);
      const versions = new Set(packages.flatMap(href => href.match(/v\d+\.\d+\.\d+/g)!));
      expect(versions.size).toBe(1);
      await expect(page.locator('.hero')).toContainText([...versions][0]);
      const example = await page.locator('a[download]').first().evaluate(link => fetch((link as HTMLAnchorElement).href).then(answer => answer.text()));
      expect(example).toContain('```mermaid');
    });

    test('the slider moves the picture and its background together, by hand and by key', async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, path);
      const slider = page.locator('#day-night');
      await slider.scrollIntoViewIfNeeded();
      const area = (await slider.boundingBox())!;
      await page.mouse.move(area.x + area.width / 2, area.y + 200);
      await page.mouse.down();
      await page.mouse.move(area.x + area.width / 4, area.y + 200, { steps: 5 });
      await page.mouse.up();
      const at = Number(await slider.inputValue());
      expect(Math.abs(at - 25)).toBeLessThanOrEqual(2);
      const line = await page.locator('.handle').evaluate(handle => handle.getBoundingClientRect().left + handle.getBoundingClientRect().width / 2);
      expect(Math.abs(line - area.x - area.width * at / 100)).toBeLessThan(2);
      await slider.press('ArrowRight');
      await expect(slider).toHaveValue(String(at + 1));
    });

    test('a picture opens in full, and Escape or the button closes it', async ({ page }) => {
      await open(page, path);
      const link = page.locator('.hero a.window'), viewer = page.locator('.viewer');
      await link.press('Enter');
      await expect(viewer).toBeVisible();
      await expect(viewer.locator('img')).toHaveJSProperty('complete', true);
      await page.keyboard.press('Escape');
      await expect(viewer).toBeHidden();
      await expect(link).toBeFocused();
      await link.click();
      await viewer.locator('[data-close]').click();
      await expect(viewer).toBeHidden();
    });

    test('works without JavaScript', async ({ browser }) => {
      const page = await withoutScript(browser, path);
      await expect(page.locator('#day-night')).toBeHidden();
      await expect(page.locator('.night')).toBeVisible();
      await page.locator('summary').first().click();
      await expect(page.locator('details p').first()).toBeVisible();
      await page.context().close();
    });

    test('fits every width from a small phone to a wide desktop', async ({ page }) => {
      await open(page, path);
      for (const width of [320, 390, 640, 641, 820, 900, 901, 1000, 1001, 1440, 1920]) {
        await page.setViewportSize({ width, height: 800 });
        const cut = await page.evaluate(() => [document.documentElement.scrollWidth - document.documentElement.clientWidth, ...[...document.querySelectorAll('h1, h2, h3, p, li, summary, .button')].filter(element => element.scrollWidth > element.clientWidth + 1 && !element.closest('.gantt') && getComputedStyle(element).display !== 'inline').map(element => element.textContent!.slice(0, 40))]);
        expect(cut, `${width}px`).toEqual([0]);
      }
    });
  });
}

test('both languages show the same sections, pictures and downloads', async ({ page, context }) => {
  const other = await context.newPage();
  await open(page, '');
  await open(other, 'zh/');
  const shape = (tab: Page) => tab.evaluate(() => ({
    sections: [...document.querySelectorAll('main section')].map(section => section.id || section.className),
    pictures: [...document.images].map(image => (image.getAttribute('src') ?? '').split('/').at(-1)!.replace(/-(en|zh-CN)\./, '.')),
    packages: [...document.querySelectorAll('#download a')].map(link => link.getAttribute('href')).filter(href => href!.includes('/releases/')),
  }));
  expect(await shape(other)).toEqual(await shape(page));
});

test('the mark on the visitor’s own system knows how each browser names it', async ({ browser }) => {
  for (const [name, agent, expected] of [['macOS', 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'mac'], ['Windows', 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'windows'], ['Linux', 'Mozilla/5.0 (X11; Linux x86_64)', 'linux'], [undefined, 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)', 'mac'], [undefined, 'Mozilla/5.0 (iPhone; CPU iPhone OS 26_0 like Mac OS X)', null]] as const) {
    const context = await browser.newContext({ userAgent: agent }), page = await context.newPage();
    await page.addInitScript(platform => Object.defineProperty(navigator, 'userAgentData', { value: platform && { platform }, configurable: true }), name);
    await open(page, '');
    expect(await page.evaluate(() => [...document.querySelectorAll('[data-platform]')].filter(card => !card.querySelector<HTMLElement>('.yours')!.hidden).map(card => (card as HTMLElement).dataset.platform)), `${name ?? 'no name'}, ${agent}`).toEqual(expected ? [expected] : []);
    await context.close();
  }
});
