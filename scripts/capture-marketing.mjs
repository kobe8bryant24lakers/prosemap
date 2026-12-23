// Capture the real production frontend using synthetic documents and AI replies.
// Native IPC is substituted: these images are not native-desktop acceptance.
// Run after npm run build, with npm run preview -- --port 1422 running. To repeat only some of them,
// add their names: workspace, phone, canvas, assistant or kinds.
import { chromium, expect } from '@playwright/test';
import { readFile, mkdir, writeFile } from 'node:fs/promises';
import { chooseAction, launchDocument, openAssistant, openSettings, setLanguage, setView, showSidebar } from '../tests/e2e/helpers.ts';

const words = {
  en: {
    folder: 'tidewatch', choose: 'Choose folder', edit: 'Edit diagram on the visual canvas', larger: 'Expand workspace', close: 'Close diagram editor', ask: 'Ask a question', send: 'Ask', back: 'Edit document', suggest: 'Suggest', accept: 'Accept and replace',
    files: ['README.md', 'design/alert-texts.md', 'design/tide-data.md', 'launch-plan.md', 'releases/0.9.md', 'releases/1.0.md', 'research/crew-interviews.md', 'research/night-shift.md'],
    question: 'What is left before launch?',
    answer: 'Two steps are still open:\n\n1. **Write the night shift guide.** Both test crews worked by day.\n2. **Switch on live alerts.** Do this last, when the guide is ready.\n\nThe gauge and the crew tests are done.\n\n*Example answer for this product tour.*',
    changes: [['We should make the alert easier to understand and then send it to all of the crews, so that everyone knows what they have to do when it arrives.', 'Every alert says one thing: when to sail, and what to do first.'], ['During the first week it would be good if we could keep the old phone calls running at the same time, just in case something goes wrong.', 'Keep the phone calls running for the first week, as a backup.']],
    kinds: {
      flowchart: 'flowchart TB\n  start([Water rising]) --> check{Deep enough?}\n  check -->|Yes| go[Send the alert]\n  check -->|No| wait[Check again]\n  go --> log[(Log)]',
      sequence: 'sequenceDiagram\n  participant T as Tidewatch\n  participant C as Crew\n  participant H as Harbour\n  T->>C: Clear to sail\n  C->>H: Leaving berth 4\n  H-->>C: Channel is free',
      state: 'stateDiagram-v2\n  [*] --> Moored\n  Moored --> Sailing: deep enough\n  Sailing --> Moored: back in port\n  Sailing --> [*]',
      class: 'classDiagram\n  class Ship {\n    +String name\n    +Number draught\n    +canSail(depth)\n  }\n  class Ferry {\n    +Number cars\n  }\n  class Alert {\n    +Date time\n    +send()\n  }\n  Ship <|-- Ferry\n  Ship --> Alert : receives',
      er: 'erDiagram\n  direction LR\n  SHIP ||--o{ VISIT : makes\n  BERTH ||--o{ VISIT : hosts\n  SHIP {\n    string name\n    float draught\n  }\n  BERTH {\n    int number\n    float depth\n  }',
      mindmap: 'mindmap\n  root((Tidewatch))\n    Data\n      Tide gauge\n      Weather\n    Alerts\n      Radio\n      Phone\n    Crews\n      Ferries\n      Pilots',
      gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  axisFormat %d %b\n  section Build\n    Read the gauge   :done, a, 2027-03-01, 9d\n    Alert texts      :active, b, after a, 6d\n  section Test\n    Two crews        :c, 2027-03-12, 7d\n    Night shift      :d, after c, 5d\n  section Launch\n    Live alerts      :milestone, e, 2027-03-26, 0d\n    Phone calls as backup :f, 2027-03-26, 7d',
    },
  },
  'zh-CN': {
    folder: '潮汐提醒', choose: '选择文件夹', edit: '在可视化画布中编辑图表', larger: '全屏编辑', close: '关闭图表工作台', ask: '文档问答', send: '发送问题', back: '编辑文档', suggest: '生成建议', accept: '接受并替换',
    files: ['README.md', '发布计划.md', '版本/0.9.md', '版本/1.0.md', '设计/提醒文案.md', '设计/潮位数据.md', '调研/夜班.md', '调研/船员访谈.md'],
    question: '上线之前还剩哪些事？',
    answer: '还有两件事没有完成：\n\n1. **写好夜班操作说明。** 参加测试的两组船员都是白班。\n2. **打开正式提醒。** 等说明写好之后，最后再做。\n\n读取潮位和船员测试都已经完成。\n\n*这是产品演示中的示例回答。*',
    changes: [['我们应该把提醒写得更容易理解一些，然后发送给所有的船员，让大家在收到提醒的时候，都能够知道自己接下来需要做什么。', '每条提醒只说一件事：什么时候出航，先做什么。'], ['在上线的第一周里，最好还是能够让原来的电话通知继续同时运行，以防万一出现什么问题。', '第一周保留电话通知，作为后备。']],
    kinds: {
      flowchart: 'flowchart TB\n  start([水位上涨]) --> check{水够深吗？}\n  check -->|够了| go[发出提醒]\n  check -->|不够| wait[稍后再查]\n  go --> log[(日志)]',
      sequence: 'sequenceDiagram\n  participant T as 潮汐提醒\n  participant C as 船员\n  participant H as 港口\n  T->>C: 可以出航\n  C->>H: 离开 4 号泊位\n  H-->>C: 航道畅通',
      state: 'stateDiagram-v2\n  state "停泊" as A\n  state "航行中" as B\n  [*] --> A\n  A --> B: 水够深\n  B --> A: 返回港口\n  B --> [*]',
      class: 'classDiagram\n  class 船只 {\n    +String 名称\n    +Number 吃水\n    +能否出航(水深)\n  }\n  class 渡轮 {\n    +Number 车位\n  }\n  class 提醒 {\n    +Date 时间\n    +发送()\n  }\n  船只 <|-- 渡轮\n  船只 --> 提醒 : 收到',
      er: 'erDiagram\n  direction LR\n  船只 ||--o{ 到港 : 产生\n  泊位 ||--o{ 到港 : 接待\n  船只 {\n    string 名称\n    float 吃水\n  }\n  泊位 {\n    int 编号\n    float 水深\n  }',
      mindmap: 'mindmap\n  root((潮汐提醒))\n    数据\n      潮位计\n      天气\n    提醒\n      电台\n      手机\n    船员\n      渡轮\n      引航船',
      gantt: 'gantt\n  dateFormat YYYY-MM-DD\n  axisFormat %m-%d\n  section 开发\n    读取潮位   :done, a, 2027-03-01, 9d\n    提醒文案   :active, b, after a, 6d\n  section 测试\n    两组船员   :c, 2027-03-12, 7d\n    夜班       :d, after c, 5d\n  section 上线\n    正式提醒   :milestone, e, 2027-03-26, 0d\n    电话通知作为后备 :f, 2027-03-26, 7d',
    },
  },
};

const browser = await chromium.launch();
const output = new URL('../outputs/marketing/', import.meta.url);
await mkdir(new URL('diagrams/', output), { recursive: true });
const only = process.argv.slice(2);

async function open(locale, content, name, options = {}) {
  const w = words[locale], context = await browser.newContext({ baseURL: 'http://127.0.0.1:1422', viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2, colorScheme: 'light', ...options });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', error => errors.push(error.message));
  await launchDocument(page, content, name);
  await page.evaluate(({ folder, files }) => {
    const original = window.__TAURI_INTERNALS__.invoke;
    window.__TAURI_INTERNALS__.invoke = async (command, args = {}) => {
      if (command === 'pick_markdown_folder') return { root: '/acceptance', name: folder, files: files.map(path => ({ path: `/acceptance/${path}`, name: path.split('/').at(-1), relativePath: path })) };
      if (command === 'stream_ai') {
        args.onEvent.onmessage({ type: 'delta', text: window.__syntheticMarketingReply });
        args.onEvent.onmessage({ type: 'done' });
        return;
      }
      return original(command, args);
    };
  }, { folder: w.folder, files: w.files });
  if (locale === 'en') await setLanguage(page, 'en');
  const quiet = async () => { await expect(page.locator('.toast')).toHaveCount(0, { timeout: 10000 }); await page.evaluate(() => document.fonts.ready); await page.waitForTimeout(500); };
  const drawn = () => expect.poll(async () => page.locator('.preview-pane .mermaid-svg svg g.node').first().evaluate(node => node.getBoundingClientRect().width)).toBeGreaterThan(30);
  const capture = async (file, clip) => { await quiet(); await page.screenshot({ path: new URL(`${file}-${locale}.png`, output).pathname, animations: 'disabled', ...(clip ? { clip } : {}) }); console.log(`${file}-${locale}.png${clip ? ` ${clip.width * 2} × ${clip.height * 2}` : ''}`); };
  return { w, page, context, errors, drawn, capture, done: async () => { if (errors.length) throw new Error(errors.join('\n')); await context.close(); } };
}
const box = async locator => { const b = await locator.boundingBox(); return { x: Math.round(b.x), y: Math.round(b.y), width: Math.round(b.width), height: Math.round(b.height) }; };

try {
  for (const locale of ['en', 'zh-CN']) {
    const content = await readFile(new URL(`../website/assets/launch-plan${locale === 'en' ? '' : '.zh-CN'}.md`, import.meta.url), 'utf8'), name = locale === 'en' ? 'launch-plan.md' : '发布计划.md';

    if (!only.length || only.includes('workspace')) {
      const { w, page, drawn, capture, done } = await open(locale, content, name);
      await page.getByRole('button', { name: w.choose }).first().click();
      await expect(page.getByText(w.files.at(-1).split('/').at(-1).replace('.md', '')).first()).toBeAttached();
      await drawn();
      // Someone writing has the text in focus, not the button that was pressed last.
      await page.locator('.cm-content').click({ position: { x: 8, y: 8 } });
      await capture('workspace');
      const side = await box(page.locator('.sidebar').first());
      await capture('sidebar', { x: 0, y: side.y, width: side.width, height: Math.min(side.height, 648) });
      await page.emulateMedia({ colorScheme: 'dark' });
      await expect(page.locator('body')).toHaveCSS('background-color', /rgb\((1\d|2\d), /);
      await drawn();
      await capture('workspace-dark');
      await page.emulateMedia({ colorScheme: 'light' });
      await done();
    }
    if (!only.length || only.includes('phone')) {
      // For phones: the finished page as it looks beside the editor of a small window.
      const { page, drawn, capture, done } = await open(locale, content, name, { viewport: { width: 900, height: 700 } });
      await showSidebar(page, false);
      await drawn();
      const pane = await box(page.locator('.preview-pane'));
      await capture('workspace-phone', { x: pane.x + 5, y: pane.y, width: pane.width - 5, height: Math.min(pane.height, 610) });
      await done();
    }
    if (!only.length || only.includes('canvas')) {
      const { w, page, drawn, capture, done } = await open(locale, content, name);
      await drawn();
      // The editor opens on the diagram that is already in this document.
      await page.getByRole('button', { name: w.edit, exact: true }).first().click();
      await page.getByRole('button', { name: w.larger, exact: true }).click();
      await expect(page.locator('.mermaid-canvas-node').first()).toBeVisible();
      // Arrange it by hand around the decision, the way someone would, then fit it to the canvas.
      const node = id => page.locator(`.mermaid-canvas-node[data-mermaid-node-id="${id}"]`), middle = async id => { const b = await node(id).boundingBox(); return [b.x + b.width / 2, b.y + b.height / 2]; };
      const move = async (id, dx, dy) => { const [x, y] = await middle(id), [cx, cy] = await middle('check'); await page.mouse.move(x, y); await page.mouse.down(); await page.keyboard.down('Alt'); await page.mouse.move(cx + dx, cy + dy, { steps: 12 }); await page.mouse.up(); await page.keyboard.up('Alt'); };
      for (const [id, dx, dy] of [['log', 520, 0], ['alert', 262, 0], ['wait', 0, 170], ['weather', 0, -150], ['gauge', -215, 0]]) await move(id, dx, dy);
      await page.getByRole('button', { name: locale === 'en' ? 'Fit' : '适配', exact: true }).first().click();
      await page.waitForTimeout(400);
      await node('check').click();
      await capture('canvas');
      const [cx, cy] = await middle('check');
      await capture('canvas-phone', { x: Math.round(cx - 318), y: Math.round(cy - 215), width: 560, height: 450 });
      await done();
    }
    if (!only.length || only.includes('assistant')) {
      const { w, page, drawn, capture, done } = await open(locale, content, name);
      await setView(page, 'read');
      await drawn();
      await openSettings(page, 'models');
      await page.getByLabel(locale === 'en' ? 'Model name' : '模型名称', { exact: true }).fill('Synthetic demo');
      await page.getByLabel(locale === 'en' ? 'API key' : 'API 密钥', { exact: true }).fill('SYNTHETIC-NOT-A-REAL-KEY');
      await page.getByRole('button', { name: locale === 'en' ? 'Save securely' : '安全保存', exact: true }).click();
      await expect(page.getByRole('dialog')).toHaveCount(0);
      await openAssistant(page);
      await page.getByRole('button', { name: w.ask, exact: true }).click();
      await page.evaluate(reply => { window.__syntheticMarketingReply = reply; }, w.answer);
      await page.locator('#document-question').fill(w.question);
      await page.getByRole('button', { name: w.send, exact: true }).click();
      await expect(page.locator('.question-answer')).toBeVisible();
      await capture('questions');
      await page.setViewportSize({ width: 1440, height: 620 });
      await capture('questions-panel', await box(page.locator('.assistant-panel')));
      await page.setViewportSize({ width: 1440, height: 900 });

      await page.getByRole('button', { name: w.back, exact: true }).click();
      await page.evaluate(reply => { window.__syntheticMarketingReply = reply; }, w.changes.reduce((text, [before, after]) => { if (!text.includes(before)) throw new Error(`Not in the example: ${before}`); return text.replace(before, after); }, content));
      await chooseAction(page, 'polish');
      await page.getByRole('button', { name: w.suggest, exact: true }).click();
      await expect(page.getByRole('button', { name: w.accept, exact: true })).toBeEnabled();
      await capture('review');
      await capture('review-window', await box(page.locator('.diff-modal')));
      await page.setViewportSize({ width: 560, height: 900 });
      await capture('review-phone', await box(page.locator('.diff-modal')));
      await done();
    }
    if (!only.length || only.includes('kinds')) {
      const kinds = Object.entries(words[locale].kinds);
      const { page, done } = await open(locale, `# Synthetic diagrams\n\n${kinds.map(([, source]) => `\`\`\`mermaid\n${source}\n\`\`\``).join('\n\n')}\n`, 'kinds.md', { deviceScaleFactor: 3 });
      await setView(page, 'read');
      await expect(page.locator('.preview-pane .mermaid-svg svg')).toHaveCount(kinds.length, { timeout: 30000 });
      await page.waitForTimeout(800);
      const sizes = {};
      for (const [index, [kind]] of kinds.entries()) {
        let svg = page.locator('.preview-pane .mermaid-svg svg').nth(index), sheet;
        await svg.scrollIntoViewIfNeeded();
        await page.waitForTimeout(150);
        if (kind === 'gantt') {
          // The page shrinks a plan this wide. Take the app's own drawing, with the styles it has there, and show it at full size.
          const drawing = await svg.evaluate(element => {
            const copy = element.cloneNode(true), originals = element.querySelectorAll('*');
            copy.querySelectorAll('*').forEach((part, index) => {
              const seen = getComputedStyle(originals[index]);
              for (const name of ['fill', 'stroke', 'stroke-width', 'stroke-opacity', 'stroke-dasharray', 'opacity', 'font-family', 'font-size', 'font-style', 'font-weight', 'text-anchor']) part.style.setProperty(name, seen.getPropertyValue(name));
            });
            copy.style.maxWidth = 'none';
            copy.setAttribute('width', '1160');
            return new XMLSerializer().serializeToString(copy);
          });
          sheet = await page.context().newPage();
          await sheet.setContent(`<body style="margin:0;background:#fff">${drawing}</body>`);
          svg = sheet.locator('svg').first();
        }
        await svg.screenshot({ path: new URL(`diagrams/${kind}-${locale}.png`, output).pathname, animations: 'disabled' });
        const size = await svg.boundingBox();
        sizes[kind] = [Math.round(size.width), Math.round(size.height)];
        await sheet?.close();
      }
      console.log(locale, JSON.stringify(sizes));
      await done();
    }
  }
} finally {
  await browser.close();
}
