import { readFileSync } from 'node:fs';
import { expect, test, type Page } from '@playwright/test';
import { fixture, launchDocument, setView, showSidebar, smallestDiagramLabel } from './helpers';

const diagram = (source: string) => `\`\`\`mermaid\n${source}\n\`\`\`\n`;
const small = diagram('flowchart LR\n  A[Synthetic start] --> B[Synthetic end]');
const filler = 'Synthetic paragraph for scrolling.\n\n'.repeat(40);
const card = (page: Page) => page.locator('.preview-pane .mermaid-diagram');
const drawing = (page: Page) => card(page).locator('.mermaid-svg svg');
const style = (page: Page, selector: string, property: string) => page.locator(selector).first().evaluate((el, name) => getComputedStyle(el).getPropertyValue(name), property);
const zoomValue = (page: Page) => card(page).locator('.diagram-zoom-value');

test('checklist items show one box and no bullet', async ({ page }) => {
  await launchDocument(page, '- [x] Synthetic done\n- [ ] Synthetic open\n\n---\n\n- Synthetic bullet\n');
  await page.setViewportSize({ width: 1440, height: 900 });
  const items = page.locator('.preview-pane li.task-list-item');
  await expect(items).toHaveCount(2);
  for (const index of [0, 1]) {
    await expect(items.nth(index)).toHaveCSS('list-style-type', 'none');
    const box = items.nth(index).locator('input');
    await expect(box).toHaveCSS('appearance', 'none');
    const [a, b] = [(await box.boundingBox())!, (await items.nth(index).boundingBox())!];
    expect(a.width).toBe(16);
    expect(Math.abs(a.y + a.height / 2 - b.y - b.height / 2), 'box sits level with its text').toBeLessThanOrEqual(1);
  }
  await expect(items.first().locator('input')).toHaveCSS('background-color', 'rgb(10, 99, 136)');
  await expect(items.last().locator('input')).toHaveCSS('border-top-color', 'rgb(91, 115, 129)');
  // An ordinary list keeps its bullet.
  await expect(page.locator('.preview-pane li:not(.task-list-item)')).toHaveCSS('list-style-type', 'disc');
});

test('scrolling over a diagram moves the page, and with Control it zooms the diagram', async ({ page }) => {
  await launchDocument(page, `# Synthetic\n\n${small}\n${filler}`);
  await expect(drawing(page)).toBeVisible();
  const scroller = page.locator('.preview-scroll');
  await card(page).locator('.mermaid-canvas').hover();
  await page.mouse.wheel(0, 90);
  await expect.poll(() => scroller.evaluate(el => el.scrollTop)).toBeGreaterThan(40);
  await expect(zoomValue(page)).toHaveText('100%');
  await scroller.evaluate(el => { el.scrollTop = 0; });
  await card(page).locator('.mermaid-canvas').hover();
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -120);
  await page.keyboard.up('Control');
  await expect(zoomValue(page)).not.toHaveText('100%');
  expect(Number.parseInt((await zoomValue(page).textContent())!)).toBeGreaterThan(105);
  expect(await scroller.evaluate(el => el.scrollTop)).toBe(0);
});

test('the pane someone scrolls stays put while the other one catches up', async ({ page }) => {
  await page.route('https://raw.githubusercontent.com/**', route => route.abort());
  await launchDocument(page, fixture('full-coverage.md'));
  await expect(page.locator('.preview-pane .mermaid-svg svg')).toHaveCount(11);
  const preview = page.locator('.preview-scroll'), editor = page.locator('.cm-scroller');
  for (const top of [2711, 6000, 900]) {
    await preview.evaluate((el, top) => { el.scrollTop = top; }, top);
    await page.waitForTimeout(500);
    expect(Math.abs(await preview.evaluate(el => el.scrollTop) - top), `preview at ${top}`).toBeLessThanOrEqual(3);
  }
  // The editor followed, and leads again as soon as it is scrolled itself.
  expect(await editor.evaluate(el => el.scrollTop)).toBeGreaterThan(300);
  await editor.hover();
  await page.mouse.wheel(0, 1500);
  await expect.poll(() => preview.evaluate(el => el.scrollTop)).toBeGreaterThan(1500);
});

test('a trackpad pinch zooms the diagram in the engine of the Mac app', async ({ page }) => {
  await launchDocument(page, small);
  await expect(drawing(page)).toBeVisible();
  // WebKit reports a pinch as gesture events; Chromium sends it as Control + wheel, covered above.
  const prevented = await card(page).locator('.mermaid-canvas').evaluate(stage => ['gesturestart', 'gesturechange'].map(type => {
    const { x, y, width, height } = stage.getBoundingClientRect();
    return !stage.dispatchEvent(Object.assign(new Event(type, { bubbles: true, cancelable: true }), { scale: type === 'gesturechange' ? 1.5 : 1, clientX: x + width / 2, clientY: y + height / 2 }));
  }));
  expect(prevented).toEqual([true, true]);
  await expect(zoomValue(page)).toHaveText('150%');
});

test('sequence labels sit in the middle of their boxes', async ({ page }) => {
  await launchDocument(page, diagram('sequenceDiagram\n  participant A as Synthetic author\n  participant B as Synthetic reviewer\n  A->>B: Ask'));
  await expect(drawing(page)).toBeVisible();
  const offsets = await drawing(page).evaluate(svg => [...svg.querySelectorAll('text.actor > tspan')].map(line => {
    const box = line.closest('g')!.querySelector('rect.actor')!.getBoundingClientRect(), text = line.getBoundingClientRect();
    return text.y + text.height / 2 - box.y - box.height / 2;
  }));
  expect(offsets.length).toBe(4);
  for (const offset of offsets) expect(Math.abs(offset)).toBeLessThanOrEqual(1);
});

async function fitsBesideTheEditor(page: Page) {
  await page.setViewportSize({ width: 1440, height: 900 });
  await showSidebar(page);
  await expect(drawing(page)).toBeVisible();
  await expect.poll(() => smallestDiagramLabel(page)).toBeGreaterThanOrEqual(10);
  const [stage, picture] = [(await card(page).locator('.mermaid-canvas').boundingBox())!, (await drawing(page).boundingBox())!];
  expect(picture.x).toBeGreaterThanOrEqual(stage.x - 1);
  expect(picture.x + picture.width).toBeLessThanOrEqual(stage.x + stage.width + 1);
  await expect(card(page).locator('.diagram-hint')).toHaveCount(0);
}
for (const locale of ['en', 'zh-CN']) {
  test(`the sample plan's diagram fits beside the editor (${locale})`, async ({ page }) => {
    await launchDocument(page, readFileSync(new URL(`../../website/assets/launch-plan${locale === 'en' ? '' : '.zh-CN'}.md`, import.meta.url), 'utf8'));
    await fitsBesideTheEditor(page);
  });
  test(`so does the welcome document's (${locale})`, async ({ page }) => {
    await page.addInitScript(locale => localStorage.setItem('prosemap.locale', locale), locale);
    await page.goto('/');
    await fitsBesideTheEditor(page);
  });
}

const wide = diagram(`flowchart LR\n${Array.from({ length: 11 }, (_, i) => `  S${i}[Synthetic step ${i}] --> S${i + 1}[Synthetic step ${i + 1}]`).join('\n')}`);

test('a diagram too wide to read fades where it is cut and says how to see the rest', async ({ page }) => {
  await launchDocument(page, wide);
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(card(page).locator('.diagram-hint')).toHaveText('拖动查看其余部分，或全屏打开');
  expect(await smallestDiagramLabel(page)).toBeGreaterThanOrEqual(9.95);
  const stage = card(page).locator('.mermaid-canvas');
  await expect(stage).toHaveAttribute('data-cut', 'right');
  const last = drawing(page).locator('.node').last();
  const edge = async () => { const [a, b] = [(await last.boundingBox())!, (await stage.boundingBox())!]; return a.x + a.width - b.x - b.width; };
  expect(await edge()).toBeGreaterThan(0);
  const area = (await stage.boundingBox())!;
  while (await edge() > 0) {
    await page.mouse.move(area.x + area.width - 60, area.y + area.height / 2);
    await page.mouse.down();
    await page.mouse.move(area.x + 60, area.y + area.height / 2, { steps: 6 });
    await page.mouse.up();
  }
  await expect(last).toBeInViewport({ ratio: 0.9 });
  await expect(stage).toHaveAttribute('data-cut', /left/);
});

test('Edit and full screen are always there; zoom and copy appear on focus without moving anything', async ({ page }) => {
  await launchDocument(page, `# Synthetic\n\n${small}`);
  await expect(drawing(page)).toBeVisible();
  await page.locator('.cm-content').hover();
  const tools = card(page).locator('.diagram-tools');
  await expect(tools).toHaveCSS('opacity', '0');
  for (const name of ['在可视化画布中编辑图表', '全屏查看图表']) await expect(card(page).getByRole('button', { name, exact: true })).toBeInViewport({ ratio: 1 });
  const places = () => card(page).evaluate(el => [el, ...el.querySelectorAll('button, svg.flowchart')].map(part => { const r = part.getBoundingClientRect(); return [r.x, r.y, r.width, r.height].map(Math.round); }));
  const before = await places();
  await card(page).getByRole('button', { name: '复制 Mermaid 源码', exact: true }).focus();
  await expect(tools).toHaveCSS('opacity', '1');
  expect(await places()).toEqual(before);
});

test('decisions are sand, other shapes are not, and colours chosen in the source win', async ({ page }) => {
  await launchDocument(page, diagram('flowchart LR\n  A[Step] --> B{Decide}\n  B --> C[[Routine]]\n  B --> D[/Slanted/]\n  B --> E{Chosen}\n  B --> F(Rounded)\n  style E fill:#abcdef'));
  await expect(drawing(page)).toBeVisible();
  const fill = (text: string) => drawing(page).locator('.node').filter({ hasText: text }).locator(':scope > :is(polygon, rect, path), :scope > g:not(.label) > path').first().evaluate(el => getComputedStyle(el).fill);
  const sand = 'rgb(251, 242, 216)';
  expect(await fill('Decide')).toBe(sand);
  for (const shape of ['Step', 'Routine', 'Slanted', 'Rounded']) expect(await fill(shape), shape).not.toBe(sand);
  expect(await fill('Chosen')).toBe('rgb(171, 205, 239)');
  const corner = (text: string) => drawing(page).locator('.node').filter({ hasText: text }).locator(':scope > rect').evaluate(el => Number(el.getAttribute('rx')));
  expect(await corner('Step')).toBeGreaterThan(0);
  expect(await corner('Rounded')).toBeGreaterThan(await corner('Step'));
});

test('while reading, text keeps a comfortable measure and tables may grow, both centred', async ({ page }) => {
  await launchDocument(page, `# Synthetic\n\n${'Synthetic words that fill a line. '.repeat(20)}\n\n- ${'Synthetic item text. '.repeat(20)}\n\n| ${Array.from({ length: 9 }, (_, i) => `Column ${i}`).join(' | ')} |\n|${' --- |'.repeat(9)}\n| ${Array.from({ length: 9 }, () => 'Synthetic cell text').join(' | ')} |\n\n${wide}`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await showSidebar(page, false);
  await setView(page, 'read');
  await expect(drawing(page)).toBeVisible();
  const pane = (await page.locator('.preview-scroll').boundingBox())!;
  const measure = async (selector: string) => { const r = (await page.locator(`.markdown-body > ${selector}`).first().boundingBox())!; return { width: r.width, offset: Math.abs(r.x + r.width / 2 - pane.x - pane.width / 2) }; };
  for (const [selector, limit] of [['p', 720], ['ul', 720], ['h1', 720], ['.preview-table-scroll', 1040], ['pre', 1040]] as const) {
    const { width, offset } = await measure(selector);
    expect(width, selector).toBeLessThanOrEqual(limit);
    expect(width, selector).toBeGreaterThan(limit - 1);
    expect(offset, selector).toBeLessThanOrEqual(8); // the scrollbar takes a little on one side
  }
  expect(await style(page, '.markdown-body > p', 'font-size')).toBe('16.5px');
  await setView(page, 'split');
  expect(await style(page, '.markdown-body > p', 'font-size')).toBe('15.5px');
});

const columns = (count: number, text: string) => [(i: number) => `Topic ${i}`, () => '---', () => text].map(cell => `| ${Array.from({ length: count }, (_, i) => cell(i)).join(' | ')} |`).join('\n');
const tables = {
  small: '| Step | Days |\n| --- | --- |\n| Draft | 3 |',
  sentences: '| Feature | What it does | Status | Date |\n| --- | --- | --- | --- |\n| Autosave | Keeps a copy of the text every few seconds, so that nothing is lost when the computer stops | In progress | 2026-12-23 |\n| Sharing | Lets two people write in the same paragraph and shows each of them where the other one is | Ready, but it needs a network connection | 2026-12-24 |',
  chinese: '| 功能 | 说明 | 负责人 | 状态 |\n| --- | --- | --- | --- |\n| 自动保存 | 每隔几秒保存一次正文，电脑意外关机时也不会丢失内容，重新打开后可以从中断的位置继续编辑 | 小林 | 计划在下一版提供 |\n| 导出 | 把文档和图片写入同一个文件，在任何电脑上都能打开，不需要安装其他软件 | 小陈 | 已完成 |',
  address: `| Name | Address |\n| --- | --- |\n| Synthetic | https://example.org/${'a-long-path/'.repeat(8)} |`,
  nine: columns(9, 'Planning ahead'),
  twenty: columns(20, 'Synthetic value'),
};
const tableDocument = `Synthetic text.\n\n${Object.values(tables).join('\n\n')}\n`;
const box = async (page: Page, selector: string, nth = 0) => { const { x, width } = (await page.locator(`.preview-pane ${selector}`).nth(nth).boundingBox())!; return { left: Math.round(x), width: Math.round(width) }; };

test('while reading, a table is as wide as the text, and only one that cannot fit there gets the wide size', async ({ page }) => {
  await launchDocument(page, tableDocument);
  await page.setViewportSize({ width: 1440, height: 900 });
  await showSidebar(page, false);
  await setView(page, 'read');
  const seen = async () => Object.fromEntries(await Promise.all(Object.keys(tables).map(async (name, nth) => [name, await box(page, '.preview-table-scroll', nth)])));
  const all = (value: unknown) => Object.fromEntries(Object.keys(tables).map(name => [name, value]));
  const scrolls = (nth: number) => page.locator('.preview-table-scroll').nth(nth).evaluate(el => el.scrollWidth - el.clientWidth);
  const text = await box(page, '.markdown-body > p');
  expect(text.width).toBe(720);
  const wide = { left: text.left - 160, width: 1040 };
  await expect.poll(seen).toEqual({ ...all(text), nine: wide, twenty: wide });
  expect(await box(page, '.preview-table-scroll table'), 'the rows fill it').toEqual(text);
  expect(await Promise.all([0, 1, 2, 3, 4, 5].map(async nth => await scrolls(nth) > 0)), 'only the last one scrolls').toEqual([false, false, false, false, false, true]);
  // Without room beside the text, and in the narrow column of focus reading, there is one width.
  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(seen).toEqual(all(await box(page, '.markdown-body > p')));
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.getByRole('button', { name: '专注阅读', exact: true }).click();
  await expect.poll(seen).toEqual(all(await box(page, '.markdown-body > p')));
});

test('while reading, HTML that stands by itself starts where the text does', async ({ page }) => {
  const picture = '<img src="./synthetic.png" alt="Synthetic" width="24">';
  await launchDocument(page, `Synthetic text.\n\n${picture}\n\nMore.\n\n<a href="https://example.org">\n${picture}\n</a>\n\nMore.\n\n<kbd>\nSynthetic key\n</kbd>\n\n<details><summary>Synthetic</summary>\n\nMore\n\n</details>\n`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await showSidebar(page, false);
  await setView(page, 'read');
  await expect(page.locator('.preview-pane img')).toHaveCount(2);
  const starts = async () => Object.fromEntries(await Promise.all(['p', 'img', 'a', 'kbd', 'details'].map(async name => [name, (await box(page, `.markdown-body > ${name}`)).left])));
  for (const focus of [false, true]) {
    if (focus) await page.getByRole('button', { name: '专注阅读', exact: true }).click();
    const text = await box(page, '.markdown-body > p');
    expect(text.width).toBe(720);
    await expect.poll(starts, focus ? 'in focus' : 'in Read').toEqual({ p: text.left, img: text.left, a: text.left, kbd: text.left, details: text.left });
  }
});

test('no table breaks a word, a date or a short label, however narrow the page is', async ({ page }) => {
  await launchDocument(page, tableDocument.replace(tables.address, ''));
  const broken = () => page.locator('.preview-pane').evaluate(pane => {
    const lines = (node: Node, from: number, to: number) => { const range = document.createRange(); range.setStart(node, from); range.setEnd(node, to); return new Set([...range.getClientRects()].filter(r => r.width > .5).map(r => Math.round(r.top / 4))).size; };
    return [...pane.querySelectorAll('td, th')].flatMap(cell => {
      const text = cell.firstChild!, value = text.textContent!;
      const words = value.length <= 6 || !/\s/.test(value) && !/\p{Script=Han}/u.test(value) ? [[value, 0] as const] : [...value.matchAll(/[A-Za-z\d]+/g)].map(word => [word[0], word.index] as const);
      return words.filter(([word, at]) => lines(text, at, at + word.length) > 1).map(([word]) => word);
    });
  });
  for (const view of ['split', 'read'] as const) for (const width of [1440, 900]) {
    await page.setViewportSize({ width, height: 900 });
    await setView(page, view);
    await page.waitForTimeout(150);
    expect(await broken(), `${view} at ${width}px`).toEqual([]);
  }
});

test('beside the editor, an ordinary table fits into the preview', async ({ page }) => {
  const rows = (...lines: string[]) => [lines[0], lines[0].replace(/[^|]+/g, ' --- '), ...lines.slice(1)].map(line => `|${line}|`).join('\n');
  await launchDocument(page, [
    rows('Parameter|Type|Required|Default|Description', 'timeout|number|no|3000|How long a request may take before it is cancelled and tried again', 'MAX_CONNECTIONS|integer|yes|`exponential`|How many people may be connected at the same time'),
    rows('名称|类型|必填|默认值|说明', 'timeout|number|否|3000|请求的最长等待时间，超过以后会自动取消并重新尝试', '重试策略|RetryPolicy|否|`exponential`|每次重试之前等待的时间会逐渐变长'),
    rows('Plan|Price|Users|Storage|Support|Export|History', 'Free|$0|1|1 GB|Community|Markdown|7 days', 'Team|$12.00|Up to 25|100 GB|E-mail, weekdays|Markdown, PDF, Word|365 days'),
    rows('日期|开始|结束|地点|负责人|状态|备注|编号', '2026-12-23|09:00|10:30|二号会议室|小林|已确认|请提前十分钟到场，并带上最新的打印稿|A-001'),
  ].join('\n\n'));
  await page.setViewportSize({ width: 1440, height: 900 });
  await showSidebar(page);
  const frames = page.locator('.preview-pane .preview-table-scroll');
  await expect(frames).toHaveCount(4);
  await expect.poll(() => frames.evaluateAll(all => all.map(frame => frame.scrollWidth - frame.clientWidth))).toEqual([0, 0, 0, 0]);
});

test('while reading, a drawing is as wide as the text, unless its labels would be too small there', async ({ page }) => {
  const steps = (count: number) => diagram(`flowchart LR\n${Array.from({ length: count }, (_, i) => `  M${i}[Synthetic step ${i}] --> M${i + 1}[Synthetic step ${i + 1}]`).join('\n')}`);
  await launchDocument(page, `Synthetic text.\n\n${steps(1)}\n\n${steps(4)}\n\n${wide}`);
  await page.setViewportSize({ width: 1440, height: 900 });
  await showSidebar(page, false);
  await setView(page, 'read');
  const drawings = page.locator('.preview-pane .mermaid-svg svg');
  await expect(drawings).toHaveCount(3);
  const text = await box(page, '.markdown-body > p');
  await expect.poll(() => box(page, '.mermaid-diagram'), 'a small one').toEqual(text);
  await expect.poll(() => box(page, '.mermaid-diagram', 1), 'one that is a little too wide is made smaller').toEqual(text);
  const natural = await drawings.nth(1).evaluate(svg => (svg as SVGSVGElement).viewBox.baseVal.width), shown = (await drawings.nth(1).boundingBox())!.width;
  expect(natural).toBeGreaterThan(720);
  expect(shown / natural * 16, 'and its 16px labels stay readable').toBeGreaterThanOrEqual(12);
  await expect.poll(() => box(page, '.mermaid-diagram', 2), 'a long one').toEqual({ left: text.left - 160, width: 1040 });
  await page.setViewportSize({ width: 900, height: 900 });
  await expect.poll(() => box(page, '.mermaid-diagram', 2), 'without room beside the text').toEqual(await box(page, '.markdown-body > p'));
});

test('headings and quotes stay plain', async ({ page }) => {
  await launchDocument(page, '# One\n\n## Two\n\n> Synthetic quote.\n');
  expect(await style(page, '.markdown-body h2', 'border-bottom-width')).toBe('0px');
  expect(await style(page, '.markdown-body blockquote', 'border-left-width')).toBe('2px');
  expect(await style(page, '.markdown-body blockquote', 'border-top-width')).toBe('0px');
  expect(await style(page, '.markdown-body blockquote', 'background-color')).toBe('rgba(0, 0, 0, 0)');
});

const kinds = {
  mindmap: 'mindmap\n  root((Plan))\n    Value\n      Users\n    Delivery\n      Risks',
  class: 'classDiagram\n  class User {\n    +String id\n    +signIn()\n  }\n  User --> Order : creates',
  er: 'erDiagram\n  USER ||--o{ ORDER : creates\n  USER {\n    string id PK\n  }',
  state: 'stateDiagram-v2\n  [*] --> Draft\n  Draft --> Published: Approve',
  gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  section Design\n  Requirements :done, a, 2026-01-01, 3d\n  Solution :active, b, after a, 5d',
  pie: 'pie\n  "Write" : 60\n  "Review" : 40',
};
for (const [kind, source] of Object.entries(kinds)) {
  test(`${kind} labels stay readable in dark`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: 'dark' });
    await launchDocument(page, diagram(source));
    await expect(drawing(page)).toBeVisible();
    const faint = await drawing(page).evaluate(svg => {
      const channel = (v: number) => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
      const parse = (value: string) => value.match(/[\d.]+/g)!.map(Number);
      const luminance = (value: string) => { const [r, g, b] = parse(value).map(v => channel(v / 255)); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
      const page = getComputedStyle(svg.closest('.mermaid-diagram')!).backgroundColor;
      const problems: string[] = [];
      for (const label of svg.querySelectorAll('text, foreignObject')) for (const el of [label, ...label.querySelectorAll('*')]) {
        if (![...el.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent!.trim())) continue;
        const rect = el.getBoundingClientRect();
        if (!rect.width) continue;
        const colour = getComputedStyle(el)[el instanceof SVGElement ? 'fill' : 'color'];
        // The filled shape under the middle of the text, or the page.
        const under = document.elementsFromPoint(rect.x + rect.width / 2, rect.y + rect.height / 2)
          .filter(shape => shape instanceof SVGGeometryElement).map(shape => getComputedStyle(shape).fill).find(fill => fill.startsWith('rgb(')) ?? page;
        const [high, low] = [luminance(colour), luminance(under)].sort((a, b) => b - a), ratio = (high + 0.05) / (low + 0.05);
        if (ratio < 4.5) problems.push(`${el.textContent!.trim().slice(0, 20)}: ${colour} on ${under} is ${ratio.toFixed(2)}`);
      }
      return problems;
    });
    expect(faint).toEqual([]);
  });
}
