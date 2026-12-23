// The other browser tests draw the page from the source. This one draws the files that are shipped.
import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { extname, join, normalize } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium, expect, webkit } from '@playwright/test';

const dist = fileURLToPath(new URL('../dist/', import.meta.url));
const types = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const markdown = ['# Synthetic title', 'Synthetic text.', '- One\n- Two', '1. First\n2. Second', '- [x] Done\n- [ ] Open', '#### Level four', '##### Level five', '###### Level six', '> Synthetic quote.', '| Step | Days |\n| --- | --- |\n| Draft | 3 |', 'The end.'].join('\n\n');

for (const [name, engine] of Object.entries({ chromium, webkit })) {
  test(`everything on a built page starts where its text does (${name})`, async () => {
    const server = createServer(async (request, response) => {
      const path = normalize(new URL(request.url, 'http://synthetic').pathname);
      try { response.writeHead(200, { 'content-type': types[extname(path)] ?? 'text/html' }).end(await readFile(join(dist, path === '/' ? 'index.html' : path))); }
      catch { response.writeHead(404).end(); }
    }).listen(0, '127.0.0.1');
    await once(server, 'listening');
    const browser = await engine.launch();
    try {
      const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, locale: 'en-US' });
      await page.goto(`http://127.0.0.1:${server.address().port}/`);
      await page.locator('.cm-content').fill(markdown);
      const parts = page.locator('.preview-pane .markdown-body > *');
      await expect(parts).toHaveCount(11);
      const starts = () => parts.evaluateAll(all => [...new Set(all.map(part => Math.round(part.getBoundingClientRect().left)))]);
      const seen = { titleWeight: await parts.first().evaluate(title => getComputedStyle(title).fontWeight) };
      await page.locator('.view-mode-switch').getByRole('button', { name: 'Read', exact: true }).click();
      await page.waitForTimeout(400);
      seen.readStarts = await starts();
      await page.locator('.focus-toggle').click();
      await page.waitForTimeout(400);
      seen.focusStarts = await starts();
      assert.deepEqual(seen, { titleWeight: '700', readStarts: [seen.readStarts[0]], focusStarts: [seen.focusStarts[0]] });
    } finally {
      await browser.close();
      server.close();
    }
  });
}
