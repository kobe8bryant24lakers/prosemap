import { expect, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

export const fixture = (name: string) => readFileSync(new URL(`../fixtures/${name}`, import.meta.url), 'utf8');
export const mod = process.platform === 'darwin' ? 'Meta' : 'Control';

// Only the native IPC boundary is substituted. UI, CodeMirror, Mermaid, history,
// selection and source serialization run unchanged. This is NOT an installed-app test.
export async function launchDocument(page: Page, content: string, name = 'acceptance.md', modelLoad: 'ready' | 'pending' | 'failed' = 'ready', storageMode: 'system' | 'memory' = 'system', options: { unsaved?: boolean } = {}) {
  const images = {
    svg: [...readFileSync(new URL('../fixtures/assets/fixture-diagram.svg', import.meta.url))],
    png: [...readFileSync(new URL('../fixtures/assets/中文 图标.png', import.meta.url))],
  };
  await page.addInitScript(({ content, name, images, modelLoad, storageMode, options }) => {
    localStorage.setItem('prosemap.locale', 'zh-CN');
    const w = window as any;
    let nextId = 1;
    const callbacks = new Map<number, (value: unknown) => void>();
    const listeners = new Map<number, { event: string; handler: number }>();
    const document = { path: `/acceptance/${name}`, name, content };
    const state = w.__acceptance = {
      calls: [] as { command: string; args: any }[], saved: [] as any[],
      nextFile: document, saveError: '', cancelSave: false,
      disk: { [document.path]: content } as Record<string, string>, readError: '', pauseRead: false,
      releaseRead: null as null | (() => void),
      modelLoad, releaseModelLoad: null as null | (() => void), modelsLoaded: false,
      saveAsName: '', fullscreen: false, closed: false,
      emit(event: string, payload: unknown) {
        for (const [id, listener] of listeners) if (listener.event === event) callbacks.get(listener.handler)?.({ event, id, payload });
      },
    };
    w.isTauri = true;
    w.__TAURI_EVENT_PLUGIN_INTERNALS__ = { unregisterListener: (_event: string, id: number) => listeners.delete(id) };
    w.__TAURI_INTERNALS__ = {
      metadata: { currentWindow: { label: 'main' }, currentWebview: { label: 'main' } },
      transformCallback(callback: (value: unknown) => void) { const id = nextId++; callbacks.set(id, callback); return id; },
      unregisterCallback(id: number) { callbacks.delete(id); },
      convertFileSrc(path: string) { return `/@fs${path}`; },
      async invoke(command: string, args: any = {}) {
        state.calls.push({ command, args });
        if (command === 'model_config_storage' || command === 'save_model_profiles') return storageMode;
        if (command === 'load_model_profiles') {
          if (state.modelLoad === 'pending') await new Promise<void>(resolve => { state.releaseModelLoad = resolve; });
          if (state.modelLoad === 'failed') throw '测试：读取系统配置失败';
          state.modelsLoaded = true;
          return null;
        }
        if (command === 'plugin:window|is_fullscreen') return state.fullscreen;
        if (command === 'plugin:window|set_theme') return;
        if (command === 'plugin:window|destroy') { state.closed = true; return; }
        if (command === 'read_launch_target') return options.unsaved ? null : { kind: 'file', document };
        if (command === 'plugin:event|listen') { const id = nextId++; listeners.set(id, args); return id; }
        if (command === 'plugin:event|unlisten') { listeners.delete(args.eventId); return; }
        if (command === 'pick_markdown_file') return state.nextFile;
        if (command === 'save_local_markdown') {
          if (state.saveError) throw new Error(state.saveError);
          if (state.cancelSave) return null;
          if (args.path && state.disk[args.path] !== args.expectedContent) throw '文件已被外部修改，未覆盖磁盘内容。请重新载入，或另存为以保留当前修改。';
          const name = args.path ? args.suggestedName : state.saveAsName || args.suggestedName;
          const saved = { path: args.path ?? `/acceptance/${name}`, name, content: args.content };
          state.disk[saved.path] = saved.content;
          state.saved.push(saved); return saved;
        }
        if (command === 'open_external_url' || command === 'open_relative_file' || command === 'select_model_profile') return;
        if (command === 'pick_markdown_folder') return { root: '/acceptance', name: 'acceptance', files: [{ path: document.path, name, relativePath: name }] };
        if (command === 'read_local_markdown') {
          const read = { path: args.path, name: args.path.split('/').at(-1), content: state.disk[args.path] };
          if (state.pauseRead) await new Promise<void>(resolve => { state.releaseRead = resolve; });
          if (state.readError) throw state.readError;
          return read;
        }
        if (command === 'read_local_image') {
          if (args.source.includes('missing')) throw new Error('Missing fixture image');
          const svg = args.source.endsWith('.svg');
          return { bytes: svg ? images.svg : images.png, mime: svg ? 'image/svg+xml' : 'image/png' };
        }
        throw new Error(`Unimplemented acceptance IPC: ${command}`);
      },
    };
  }, { content, name, images, modelLoad, storageMode, options });
  await page.goto('/');
  if (options.unsaved) {
    await page.getByRole('textbox', { name: '文档名称', exact: true }).fill(name.replace(/\.md$/, ''));
    await page.locator('.cm-content').fill(content);
  }
  await expect(page.getByRole('textbox', { name: '文档名称', exact: true })).toHaveValue(name.replace(/\.md$/, ''));
  if (modelLoad === 'ready') {
    await expect.poll(() => page.evaluate(() => (window as any).__acceptance.modelsLoaded)).toBe(true);
    // The answer reaches the interface with the next frames.
    await page.evaluate(() => new Promise<void>(resolve => requestAnimationFrame(() => requestAnimationFrame(() => resolve()))));
  }
}

/** The name typed into the system's save dialog, where a saved document gets a new one. */
export async function nameInSavePicker(page: Page, name: string) {
  await page.evaluate(name => { (window as any).__acceptance.saveAsName = name; }, name);
}

export async function editorSource(page: Page) {
  // CodeMirror virtualizes offscreen lines. DOM innerText is only the rendered
  // viewport, so document-integrity assertions must read the complete state.
  return page.locator('.cm-content').evaluate(element =>
    (element as any).cmTile.root.view.state.doc.toString() as string);
}

export async function savedSource(page: Page) {
  const count = await page.evaluate(() => (window as any).__acceptance.saved.length);
  // The Save button gives way to Saved once the file is up to date; the shortcut always saves.
  await page.keyboard.press(`${mod}+s`);
  await expect.poll(() => page.evaluate(() => (window as any).__acceptance.saved.length)).toBe(count + 1);
  return page.evaluate<string>(() => (window as any).__acceptance.saved.at(-1).content);
}

export async function openDiagram(page: Page, index = 0) {
  await page.getByRole('button', { name: '在可视化画布中编辑图表', exact: true }).nth(index).click();
  await expect(page.locator('.mermaid-workbench')).toBeVisible();
  await expect(page.locator('.mermaid-canvas-node').first()).toBeVisible();
}

export async function draftSource(page: Page) {
  await page.locator('.workbench-tabs').getByRole('button', { name: '源码', exact: true }).click();
  return page.getByRole('textbox', { name: 'Mermaid 源码编辑器', exact: true }).inputValue();
}

export async function showCanvas(page: Page) {
  await page.locator('.workbench-tabs').getByRole('button', { name: '画布', exact: true }).click();
  await expect(page.locator('.mermaid-canvas-node').first()).toBeVisible();
}

// File and sharing actions live in top bar disclosures; open one before using its items.
export async function openFileMenu(page: Page) {
  const trigger = page.locator('.file-menu .header-menu-trigger');
  if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
  await expect(page.locator('.file-menu .header-menu-popover')).toBeVisible();
}

export async function fileAction(page: Page, item: string) {
  await openFileMenu(page);
  await page.locator('.file-menu .header-menu-popover').getByRole('button', { name: item, exact: true }).click();
}

export async function shareAction(page: Page, item: string) {
  const trigger = page.locator('.share-menu .header-menu-trigger');
  if (await trigger.getAttribute('aria-expanded') !== 'true') await trigger.click();
  await page.locator('.share-menu .header-menu-popover').getByRole('button', { name: item, exact: true }).click();
}

export async function setView(page: Page, view: 'write' | 'split' | 'read') {
  const names = { write: /^(编辑|Write)$/, split: /^(双栏|Split)$/, read: /^(阅读|Read)$/ };
  await page.locator('.view-mode-switch').getByRole('button', { name: names[view] }).click();
}

const settingsTabs = { general: /^(通用|General)$/, models: /^(AI 模型|AI models)$/, sharing: /^(协作|Sharing)$/ };
/** Switches the open settings to this tab. */
export async function settingsTab(page: Page, tab: keyof typeof settingsTabs) {
  const button = page.locator('.settings-tabs').getByRole('tab', { name: settingsTabs[tab] });
  await button.click();
  await expect(button).toHaveAttribute('aria-selected', 'true');
}
export async function openSettings(page: Page, tab: keyof typeof settingsTabs) {
  await page.getByRole('button', { name: /^(设置|Settings)$/ }).click();
  await settingsTab(page, tab);
}

export async function setLanguage(page: Page, locale: 'en' | 'zh-CN') {
  await openSettings(page, 'general');
  await page.locator('#interface-language').selectOption(locale);
  await page.keyboard.press('Escape');
  await expect(page.locator('.settings-modal')).toHaveCount(0);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

// A dialog keeps settings out of reach, but its messages must still follow a language change.
export async function setLanguageBehindDialog(page: Page, locale: 'en' | 'zh-CN') {
  await page.evaluate(async locale => {
    const url = performance.getEntriesByType('resource').map(entry => entry.name).find(name => /\/lib\/i18n\.ts(\?|$)/.test(name))!;
    (await import(url)).setLocale(locale);
  }, locale);
  await expect(page.locator('html')).toHaveAttribute('lang', locale);
}

// Formatting sits in the bar, or in More when the editor is too narrow for its group.
export async function formatAction(page: Page, name: string) {
  const bar = page.locator('.editor-pane .format-bar');
  const direct = bar.locator('.format-group').getByRole('button', { name, exact: true });
  if (await direct.isVisible()) { await direct.click(); return; }
  await bar.getByRole('button', { name: /^(更多格式|More formatting)$/ }).click();
  await bar.locator('.header-menu-popover').getByRole('button', { name, exact: true }).click();
}

export async function showSidebar(page: Page, open = true) {
  const toggle = page.getByRole('button', { name: /^(侧边栏|Sidebar)$/ });
  if (await toggle.getAttribute('aria-expanded') !== String(open)) await toggle.click();
  await expect(toggle).toHaveAttribute('aria-expanded', String(open));
}

export async function findFiles(page: Page, query: string) {
  const input = page.locator('.file-search input');
  if (!await input.isVisible()) await page.getByRole('button', { name: /^(搜索文件|Find a file)$/ }).click();
  await input.fill(query);
}

// The same text-run walk as MermaidDiagram's minimumRenderedFontSize.
export const smallestDiagramLabel = (page: Page, diagram = page.locator('.preview-pane .mermaid-svg svg')) => diagram.evaluate((svg: SVGSVGElement) => {
  let smallest = Infinity;
  for (const label of svg.querySelectorAll<SVGGraphicsElement>('text, foreignObject')) {
    for (const element of [label, ...label.querySelectorAll('*')]) {
      if (![...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) continue;
      const style = getComputedStyle(element);
      const bounds = element.getBoundingClientRect();
      if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0' || !bounds.width || !bounds.height) continue;
      const matrix = element instanceof SVGGraphicsElement ? element.getScreenCTM() : label.getScreenCTM();
      if (!matrix) continue;
      const size = Number.parseFloat(style.fontSize) * Math.min(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
      if (Number.isFinite(size) && size > 0) smallest = Math.min(smallest, size);
    }
  }
  return smallest;
});

/** Saves a synthetic model through Settings. Requests never leave the test's own boundary. */
export async function connectModel(page: Page) {
  await openSettings(page, 'models');
  await page.getByLabel(/^(API 地址|API endpoint)$/).fill('http://127.0.0.1:1/v1');
  await page.getByLabel(/^(模型名称|Model name)$/).fill('synthetic-model');
  await page.getByLabel(/^(API 密钥|API key)$/).fill('SYNTHETIC-NOT-A-REAL-KEY');
  await page.getByRole('button', { name: /^(安全保存|Save securely)$/ }).click();
  await expect(page.locator('.settings-modal')).toHaveCount(0);
}

export async function openAssistant(page: Page) {
  if (!await page.locator('.assistant-panel').isVisible()) await page.getByRole('button', { name: /^(AI 文字助手|AI writing assistant)$/ }).click();
  await expect(page.locator('.assistant-panel')).toBeVisible();
}

const quickActions = { polish: /^(润色|Polish)$/, continue: /^(续写|Continue)$/, summarize: /^(总结|Summarize)$/, mermaid: /^(绘制图表|Draw a diagram)$/ };
/** Ends with this quick action chosen; 'custom' ends with none. */
export async function chooseAction(page: Page, action: keyof typeof quickActions | 'custom') {
  await openAssistant(page);
  const actions = page.locator('.assistant-panel .assistant-actions');
  if (action === 'custom') {
    const chosen = actions.locator('[aria-pressed="true"]');
    if (await chosen.count()) await chosen.click();
    await expect(chosen).toHaveCount(0);
    return;
  }
  const button = actions.getByRole('button', { name: quickActions[action] });
  if (await button.getAttribute('aria-pressed') !== 'true') await button.click();
  await expect(button).toHaveAttribute('aria-pressed', 'true');
}

export async function openReferences(page: Page) {
  const toggle = page.locator('.assistant-panel .composer-references');
  if (await toggle.getAttribute('aria-expanded') !== 'true') await toggle.click();
  await expect(page.locator('#assistant-references')).toBeVisible();
}
