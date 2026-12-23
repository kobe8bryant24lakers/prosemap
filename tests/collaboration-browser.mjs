import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { createServer } from 'node:net';
import { get as httpsGet } from 'node:https';
import { DatabaseSync } from 'node:sqlite';
import { createHash, X509Certificate } from 'node:crypto';
import { spawn, execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { WebSocket } from 'ws';
import { unzipSync } from 'fflate';
import * as Y from 'yjs';
import { isLocalAddress, isLoopbackOrigin, parseSessionLink, sessionUrl, socketUrl } from '../lib/collaboration-address.ts';
import { chromium, webkit, expect } from '@playwright/test';
import { pasteClipboardPng } from './clipboard-image.mjs';
import { shareAction } from './share-menu.mjs';

const lanHost = process.env.PROSEMAP_TEST_LAN_HOST || '127.0.0.1';
const synthetic = '# Synthetic collaboration fixture\n\nShared paragraph.\n\n' +
  '[Synthetic attachment](fixtures/only-local.txt)\n\n![Synthetic picture](fixtures/only-local.png)\n\n' +
  '\x60\x60\x60mermaid\nflowchart LR\n A[Draft] --> B[Review]\n\x60\x60\x60';

async function unusedPort(host = '127.0.0.1') {
  const server = createServer().listen(0, host);
  await once(server, 'listening');
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}
async function serverProcess(mode, root, { tls = [], proxyScheme, host = mode === 'lan' ? lanHost : '127.0.0.1' } = {}) {
  assert.ok(isLocalAddress(host), 'Bind the synthetic test only to loopback or a private interface');
  const port = await unusedPort(host);
  const data = join(root, mode);
  const publicPort = proxyScheme ? await unusedPort() : port;
  const origin = (proxyScheme ?? (tls.length ? 'https' : 'http')) + '://' + host + ':' + publicPort;
  let child;
  return { origin, port, get key() { return readFileSync(join(data, 'create.key'), 'utf8').trim(); },
    async start(standalone) {
      let args = ['--experimental-strip-types', 'collaboration/serve.mjs', '--mode', mode, '--host', host, '--port', String(port),
        '--data', data, '--public-url', origin, ...(mode === 'lan' ? ['--synthetic-demo'] : tls)];
      if (standalone) {
        assert.equal(host, '127.0.0.1');
        const config = join(root, 'synthetic-standalone.json');
        writeFileSync(config, JSON.stringify({ publicUrl:origin, listenHost:host, listenPort:port, trustedHttp:true, dataDir:data }));
        args = [standalone, '--config', config];
      }
      child = spawn(process.execPath, args, { stdio: ['ignore', 'pipe', 'pipe'] });
      await new Promise((resolve, reject) => {
        const timeout = setTimeout(() => reject(new Error('Service startup timed out')), 10000);
        child.stdout.on('data', data => { if (String(data).includes('service ready')) { clearTimeout(timeout); resolve(); } });
        child.once('exit', code => { clearTimeout(timeout); reject(new Error('Service exited: ' + code)); });
      });
    },
    async stop() {
      if (!child || child.exitCode !== null || child.signalCode) return;
      const exited = once(child, 'exit');
      child.kill('SIGTERM');
      const timeout = setTimeout(() => child.kill('SIGKILL'), 10000);
      try { assert.equal((await exited)[0], 0, 'The service should stop and release its store promptly'); }
      finally { clearTimeout(timeout); }
    },
  };
}

function startTestProxy(binary, root, service, tlsFiles = []) {
  const tls = tlsFiles.length ? '\n  tls ' + tlsFiles.map(path => JSON.stringify(path)).join(' ') : '';
  const config = readFileSync('deploy/collaboration/Caddyfile', 'utf8')
    .replace('collab.example.org {', service.origin + ' {\n  bind 127.0.0.1' + tls)
    .replace('127.0.0.1:8787', '127.0.0.1:' + service.port);
  const file = join(root, 'Caddyfile');
  writeFileSync(file, '{\n admin off\n auto_https off\n skip_install_trust\n}\n' + config);
  const proxy = spawn(binary, ['run', '--config', file], { stdio: 'ignore', env: { ...process.env, XDG_DATA_HOME: root, XDG_CONFIG_HOME: root } });
  return async () => {
    if (proxy.exitCode !== null || proxy.signalCode) return;
    const exited = once(proxy, 'exit');
    proxy.kill('SIGTERM');
    await exited;
  };
}

async function openCopy(page, server, mode, appOrigin = server.origin, { configured, alternate, displayName, documentFile, attachment } = {}) {
  let connections = 0;
  const frames = [];
  const connected = ws => {
    connections++;
    ws.on('framesent', ({ payload }) => frames.push(JSON.parse(String(payload))));
  };
  page.on('websocket', connected);
  await page.goto(appOrigin);
  if (mode === 'lan' && !isLoopbackOrigin(server.origin)) {
    assert.equal(await page.evaluate(() => window.isSecureContext), false);
  }
  if (documentFile) {
    await page.evaluate(text => {
      const files = new DataTransfer();
      files.items.add(new File([text], 'Synthetic large draft.md', { type: 'text/markdown' }));
      document.querySelector('.app-shell').dispatchEvent(new DragEvent('drop', { dataTransfer: files, bubbles: true, cancelable: true }));
    }, documentFile);
    await expect(page.getByRole('textbox', { name: 'Document name' })).toHaveValue(/Synthetic large draft/);
  } else {
    await page.getByRole('textbox', { name: 'Document name' }).fill('Synthetic shared draft');
    await page.locator('.cm-content').fill(synthetic);
  }
  assert.equal(connections, 0);
  await shareAction(page, 'Share this document');
  await expect(page.getByRole('option', {name: 'Local network', exact: true})).toHaveCount(0);
  await expect(page.getByRole('tab', {name: 'Host on this device (LAN)'})).toHaveCount(0);
  if (configured) {
    await expect(page.getByLabel('Service address')).toHaveValue(server.origin);
    if (alternate) {
      const chooser = page.getByLabel('Configured servers');
      await page.getByLabel('Creation key').fill('synthetic-never-sent');
      await chooser.selectOption(alternate);
      await expect(page.getByLabel('Creation key')).toHaveValue('');
      await expect(page.getByText(/Cannot connect/)).toBeVisible();
      await chooser.selectOption(server.origin);
    }
  } else {
    await page.getByLabel('Service address').fill(server.origin);
  }
  await expect(page.getByText('ProseMap service online')).toBeVisible();
  if (attachment) {
    await page.getByText('Include referenced files (optional)').click();
    await page.getByLabel('Choose file for fixtures/only-local.png').setInputFiles(attachment);
  }
  if (displayName) {
    const name = page.getByLabel('Display name (optional)');
    await name.fill('界'.repeat(33));
    await expect(name).toHaveAttribute('aria-invalid', 'true');
    await expect(page.getByText('Use visible text, up to 32 characters.')).toBeVisible();
    await name.fill(displayName);
    await expect(name).toHaveAttribute('aria-invalid', 'false');
    await capture(page, 'name-share');
  }
  await page.getByLabel('Creation key').fill(server.key);
  if (server.origin.startsWith('http:')) {
    await expect(page.getByRole('button', { name: 'Create shared copy' })).toBeDisabled();
    if (mode === 'lan') await capture(page, 'create');
    await page.getByRole('checkbox', { name: mode === 'lan' ? /synthetic test content/ : /HTTP sends the document and access credentials/ }).check();
  } else await expect(page.getByRole('checkbox')).toHaveCount(0);
  assert.ok(frames.length > 0);
  assert.ok(frames.every(m => Object.keys(m).length === 1 && m.type === 'probe'));
  page.off('websocket', connected);
  await page.getByRole('button', { name: 'Create shared copy' }).click();
  await expect(page.getByText('Saved to server', { exact: true })).toBeVisible({ timeout: documentFile ? 60000 : 5000 });
  if (attachment) {
    const files = page.getByRole('dialog', { name: 'Shared attachments', exact: true });
    await expect(files.getByRole('button', { name: 'Download attachment fixtures/only-local.png' })).toBeVisible();
    await files.getByRole('button', { name: 'Close', exact: true }).click();
  }
  await page.getByRole('button', { name: 'Manage invitations' }).click();
  if (mode === 'lan') await capture(page, 'invitations');
  const links = {};
  for (const [role, label] of [['edit', 'Edit invitation'], ['read', 'View invitation']]) {
    await page.getByRole('button', { name: 'Create ' + label.toLowerCase(), exact: true }).click();
    links[role] = await page.getByRole('textbox', { name: label, exact: true }).inputValue();
    await expect(page.getByRole('button', { name: 'Copy link · ' + label, exact: true })).toHaveText('Copy link');
  }
  await page.getByRole('button', { name: 'Close', exact: true }).click();
  return links;
}
async function enter(page, url, displayName) {
  await page.goto(url);
  if (displayName) await page.getByLabel('Display name (optional)').fill(displayName);
  if (url.startsWith('http:')) await page.getByRole('checkbox').check();
  await page.getByRole('button', { name: 'Join session', exact: true }).click();
}
async function joinInApp(page, appOrigin, invite, displayName) {
  await page.goto(appOrigin);
  await page.locator('.cm-content').fill('# Synthetic private guest draft');
  await shareAction(page, 'Join shared document');
  const form = page.getByRole('dialog', { name: 'Join shared document' });
  await expect(form.getByLabel('Invitation link')).toBeFocused();
  await form.getByRole('button', { name: 'Cancel' }).click();
  await expect(page.getByRole('button', { name: 'Share', exact: true })).toBeFocused();
  await shareAction(page, 'Join shared document');
  const sent = [];
  const captureProbe = ws => ws.on('framesent', ({ payload }) => sent.push(JSON.parse(String(payload))));
  page.on('websocket', captureProbe);
  await form.getByLabel('Invitation link').fill(new URL(invite).origin);
  await form.getByLabel('Invitation link').blur();
  await expect(form.getByRole('alert')).toContainText('complete document invitation');
  await expect(form.getByRole('button', { name: 'Join session', exact: true })).toBeDisabled();
  await form.getByLabel('Invitation link').fill(invite.replace(/^https?:/, 'ftp:'));
  await expect(form.getByRole('alert')).toContainText('full collaboration service origin');
  await form.getByLabel('Invitation link').fill(invite);
  await expect(form.getByText('ProseMap service online')).toBeVisible();
  if (displayName) {
    await form.getByLabel('Display name (optional)').fill(displayName);
    await capture(page, 'name-join');
  }
  assert.deepEqual(sent, [{ type: 'probe' }]);
  page.off('websocket', captureProbe);
  await expect(form.getByLabel('Creation key')).toHaveCount(0);
  if (invite.startsWith('http:')) {
    await expect(form.getByRole('button', { name: 'Join session', exact: true })).toBeDisabled();
    const consent = parseSessionLink(invite).mode === 'lan' ? /synthetic test content/ : /HTTP sends the document and access credentials/;
    await form.getByRole('checkbox', { name: consent }).check();
  } else await expect(form.getByRole('checkbox')).toHaveCount(0);
  await form.getByRole('button', { name: 'Join session', exact: true }).click();
  assert.equal(new URL(page.url()).origin, appOrigin);
}
const content = p => p.locator('.shared-workspace .cm-content');
const source = p => content(p).evaluate(el => el.cmTile.root.view.state.doc.toString());
async function hoverCursor(page, name) {
  const caret = page.locator('.cm-ySelectionCaret').filter({ hasText: name });
  const label = caret.locator('.cm-ySelectionInfo');
  await page.locator('.shared-identity h1').hover();
  await expect(label).toHaveCSS('opacity', '0');
  await caret.hover();
  await expect(label).toHaveText(name);
  await expect(label).toHaveCSS('opacity', '1');
  // The editor's library sets it in small serif letters; it belongs to the app and has to be readable.
  await expect(label).toHaveCSS('font-family', await page.evaluate(() => getComputedStyle(document.body).fontFamily));
  await expect(label).toHaveCSS('font-size', '12px');
}
async function insertAtParagraph(page, value) {
  // Place both carets through the actual view and type through normal editor input.
  await page.bringToFront();
  await content(page).getByText('Shared paragraph.', { exact: true }).click();
  await page.keyboard.press('End');
  await page.keyboard.insertText(value);
}

async function checkReadonlyWire(link, ca) {
  const { origin, room, token, mode } = parseSessionLink(link);
  const socket = new WebSocket(socketUrl(origin), { ca });
  const doc = new Y.Doc();
  try {
    await once(socket, 'open');
    socket.send(JSON.stringify({ type: 'join', mode, room, token, client: doc.clientID }));
    const first = JSON.parse((await once(socket, 'message'))[0]);
    assert.equal(first.role, 'read');
    Y.applyUpdate(doc, Buffer.from(first.state, 'base64'));
    const vector = Y.encodeStateVector(doc);
    doc.getText('markdown').insert(0, 'Synthetic read-only write');
    const result = once(socket, 'close');
    socket.send(JSON.stringify({ type: 'update', seq: 1, data: Buffer.from(Y.encodeStateAsUpdate(doc, vector)).toString('base64') }));
    assert.equal((await result)[0], 4403);
  } finally { socket.terminate(); doc.destroy(); }
}

async function capture(page, name) {
  if (!process.env.PROSEMAP_COLLAB_CAPTURE) return;
  const directory = 'outputs/collaboration/review';
  mkdirSync(directory, { recursive: true });
  await page.screenshot({ path: join(directory, name + '.png'), maskColor: '#d7dce2',
    mask: [page.locator('.collab-copy input:visible, .collab-dialog input[type=password]:visible'), page.getByRole('textbox', { name: 'Invitation link', exact: true })] });
}

test('desktop sharing switches destinations inside one dialog and keeps remote input', async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-share-tabs-'));
  const service = await serverProcess('remote', root);
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await service.stop(); rmSync(root, {recursive:true, force:true}); });
  await service.start();
  const page = await browser.newPage({viewport:{width:390, height:780}});
  await page.goto(service.origin);
  await page.locator('.share-menu .header-menu-trigger').waitFor();
  await page.evaluate(() => {
    localStorage.setItem('prosemap.collab.mode', 'lan');
    localStorage.setItem('prosemap.collab.servers', JSON.stringify(['https://saved.example.invalid']));
    window.hostActions = [];
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1,
      invoke: async (command, args) => {
        if (command !== 'desktop_host') throw Error('Synthetic transport unavailable');
        const action = args.request.action;
        window.hostActions.push(action);
        if (action === 'networks') return [{name:'Synthetic Wi-Fi',address:'192.168.23.8'}, {name:'Synthetic Ethernet',address:'192.168.24.8'}];
        if (action === 'status') return {running:false,origin:'',rooms:[]};
        throw Error('Unexpected host action');
      },
    };
  });
  // The menu returns focus to its trigger, which the dialog restores on close.
  const share = page.locator('.share-menu .header-menu-trigger');
  await shareAction(page, 'Share this document');
  const dialog = page.getByRole('dialog', {name:'Document collaboration'});
  const original = await dialog.elementHandle();
  const local = dialog.getByRole('tab', {name:'Host on this device (LAN)'});
  const remote = dialog.getByRole('tab', {name:'Remote server'});
  await expect(dialog.getByRole('tab')).toHaveCount(2);
  await expect(remote).toHaveAttribute('aria-selected','true');
  await expect(dialog.getByLabel('Service address')).toHaveValue('https://saved.example.invalid');
  await dialog.getByLabel('Service address').fill('https://edited.example.invalid');
  await dialog.getByLabel('Creation key').fill('synthetic-unsent-value');
  await dialog.getByLabel('Display name (optional)').fill('Synthetic writer');
  await capture(page, 'share-tabs-remote');
  await remote.press('Home');
  await expect(local).toBeFocused();
  const network = dialog.getByLabel('Network to share on');
  await expect(network).toHaveValue('192.168.23.8');
  assert.ok(await dialog.locator('footer:visible').evaluate(footer => {
    const {left,right} = footer.getBoundingClientRect();
    return [...footer.querySelectorAll('button')].every(button => {
      const bounds = button.getBoundingClientRect();
      return bounds.left >= left && bounds.right <= right;
    });
  }), 'Every host action fits inside the dialog');
  await capture(page, 'share-tabs-local');
  const trust = dialog.getByRole('checkbox',{name:/I trust this LAN/});
  await trust.check();
  await network.selectOption('192.168.24.8');
  await expect(trust).not.toBeChecked();
  await expect(dialog.getByRole('button',{name:'Host and share this document'})).toBeDisabled();
  await local.press('ArrowRight');
  await expect(remote).toBeFocused();
  await expect(dialog.getByLabel('Service address')).toHaveValue('https://edited.example.invalid');
  await expect(dialog.getByLabel('Creation key')).toHaveValue('synthetic-unsent-value');
  await expect(dialog.getByLabel('Display name (optional)')).toHaveValue('Synthetic writer');
  await local.click();
  await expect(network).toHaveValue('192.168.24.8');
  await dialog.getByRole('button',{name:'Join with an invitation'}).click();
  await expect(dialog.getByLabel('Invitation link')).toBeFocused();
  await dialog.getByRole('button',{name:'Back',exact:true}).click();
  await expect(local).toHaveAttribute('aria-selected','true');
  assert.ok(await original.evaluate(el => el.isConnected && document.querySelectorAll('[role="dialog"]').length === 1));
  assert.ok(await dialog.evaluate(el => el.scrollWidth <= el.clientWidth));
  assert.ok((await page.evaluate(() => window.hostActions)).every(action => ['networks','status'].includes(action)));
  await page.keyboard.press('Escape');
  await expect(share).toBeFocused();
  await original.dispose();
});

test('remote HTTP works from settings and invitations and merges edits after a service restart', { timeout: 90000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-http-'));
  const caddy = process.env.PROSEMAP_TEST_CADDY;
  const app = await serverProcess('lan', root);
  const remote = await serverProcess('remote', root, caddy ? { proxyScheme: 'http' } : { host: lanHost });
  let browser, stopProxy;
  t.after(async () => {
    await browser?.close();
    await stopProxy?.();
    await Promise.all([app.stop(), remote.stop()]);
    rmSync(root, { recursive: true, force: true });
  });
  await Promise.all([app.start(), remote.start()]);
  if (caddy) {
    stopProxy = startTestProxy(caddy, root, remote);
    await expect.poll(() => fetch(remote.origin).then(r => r.status).catch(() => 0)).toBe(200);
  }
  browser = await chromium.launch();
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await browser.newPage();
  await owner.setViewportSize({ width: 1280, height: 920 });
  await writer.setViewportSize({ width: 390, height: 844 });
  await owner.goto(app.origin);
  await owner.getByRole('button', { name: 'Settings', exact: true }).click();
  await owner.getByRole('tab', { name: 'Sharing', exact: true }).click();
  const settings = owner.getByRole('tabpanel', { name: 'Sharing', exact: true });
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(remote.origin);
  await expect(settings.getByText('ProseMap service online')).toBeVisible();
  await settings.getByRole('button', { name: 'Save as default server' }).click();
  await owner.getByRole('button', { name: 'Close settings' }).click();
  const ownerName = '合成作者', writerName = 'Demo Editor', readerName = 'Demo Reader';
  const links = await openCopy(owner, remote, 'remote', app.origin, { configured: true, displayName: ownerName });
  assert.equal(parseSessionLink(links.edit).origin, remote.origin);
  assert.equal(parseSessionLink(links.edit).mode, 'remote');
  await joinInApp(writer, app.origin, links.edit, writerName);
  await reader.goto(remote.origin);
  if (!isLoopbackOrigin(remote.origin)) assert.equal(await reader.evaluate(() => window.isSecureContext), false);
  await shareAction(reader, 'Share this document');
  await expect(reader.getByLabel('Service address')).toHaveValue(remote.origin);
  await enter(reader, links.read, readerName);
  await expect(content(reader)).toHaveAttribute('contenteditable', 'false');
  for (const client of [owner, writer, reader]) {
    await expect(client.getByText('Unencrypted HTTP connection', { exact: true })).toBeVisible();
    await expect(client.getByText('Unencrypted LAN · Synthetic content only')).toHaveCount(0);
  }
  await expect(owner.getByText('3 online', { exact: true })).toBeVisible();
  // English header actions do not fit beside the title at 1000px: they wrap instead of squeezing it.
  await owner.setViewportSize({ width: 1000, height: 760 });
  const header = await owner.locator('.shared-header').evaluate(el => ({
    height: el.getBoundingClientRect().height, identity: el.querySelector('.shared-identity').getBoundingClientRect().width }));
  assert.ok(header.height <= 120, `shared header is ${header.height}px tall at 1000px`);
  assert.ok(header.identity >= 180, `title and address get ${header.identity}px at 1000px`);
  await owner.setViewportSize({ width: 1280, height: 920 });
  for (const [page, line] of [[owner, 0], [writer, 2], [reader, 4]]) {
    await content(page).locator('.cm-line').nth(line).click();
    await page.keyboard.press('ArrowRight');
  }
  await hoverCursor(owner, writerName);
  await capture(owner, 'name-hover');
  await hoverCursor(writer, ownerName);
  await hoverCursor(owner, readerName);
  await app.stop();
  await insertAtParagraph(writer, ' [Synthetic live HTTP]');
  await expect.poll(() => source(owner)).toContain('[Synthetic live HTTP]');
  await remote.stop();
  for (const editor of [owner, writer]) {
    await expect(editor.getByText('Disconnected · Reconnecting…', { exact: true })).toBeVisible();
    await content(editor).focus();
    await editor.keyboard.press('End');
    await editor.keyboard.insertText(editor === owner ? ' [Synthetic HTTP owner]' : ' [Synthetic HTTP writer]');
  }
  await remote.start();
  for (const marker of ['[Synthetic live HTTP]', '[Synthetic HTTP owner]', '[Synthetic HTTP writer]']) {
    await expect.poll(() => source(reader)).toContain(marker);
  }
  const merged = await source(reader);
  await content(writer).locator('.cm-line').nth(2).click();
  await writer.keyboard.press('ArrowRight');
  await hoverCursor(owner, writerName);
  for (const editor of [owner, writer]) {
    await expect.poll(() => source(editor)).toBe(merged);
    await expect(editor.getByText('Saved to server', { exact: true })).toBeVisible();
  }
  const download = reader.waitForEvent('download');
  await reader.getByRole('button', { name: 'Export .md' }).click();
  assert.equal(readFileSync(await (await download).path(), 'utf8'), merged);
  await owner.getByRole('button', { name: 'Manage invitations' }).click();
  await owner.getByRole('button', { name: 'Revoke edit invitation' }).click();
  await expect(writer.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  await writer.getByRole('button', { name: 'Leave session' }).click();
  await expect(writer.locator('.cm-content')).toHaveText('# Synthetic private guest draft');
});

test('ordinary writing tools act on the shared copy and local files remain independent', { timeout: 100000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-writer-tools-'));
  const service = await serverProcess('remote', root);
  let browser;
  t.after(async () => { await browser?.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  await service.start();
  browser = await chromium.launch();
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await browser.newPage();
  const links = await openCopy(owner, service, 'remote');
  await joinInApp(writer, service.origin, links.edit);
  await enter(reader, links.read);
  const room = page => page.locator('.shared-workspace');
  const button = (page, name) => room(page).getByRole('button', { name, exact: true });
  // Commands that do not fit in the format bar are in its More menu.
  async function command(page, name) {
    const found = button(page, name);
    if (!await found.count()) await button(page, 'More formatting').click();
    await expect(found).toBeVisible();
    return found;
  }
  async function select(page, phrase) {
    await content(page).evaluate((el, phrase) => {
      const view = el.cmTile.root.view, start = view.state.doc.toString().indexOf(phrase);
      if (start < 0) throw new Error('Synthetic selection is missing');
      view.focus(); view.dispatch({ selection: { anchor: start, head: start + phrase.length }, scrollIntoView: true });
    }, phrase);
  }
  async function check(expected) {
    for (const page of [writer, owner, reader]) await expect.poll(() => source(page)).toBe(expected);
  }
  await expect(content(reader)).toHaveAttribute('contenteditable', 'false');
  const readonlyButtons = ['Undo', 'Redo', 'Bold', 'Italic', 'Link', 'Inline code', 'Heading 2', 'List', 'Task list', 'Quote',
    'Increase indent', 'Decrease indent', 'Insert table', 'Insert code block', 'Format code block', 'Mermaid visual canvas', 'AI rewrite'];
  for (const name of readonlyButtons) await expect(await command(reader, name)).toBeDisabled();
  await reader.keyboard.press('Escape');
  await button(reader, 'Find and replace').click();
  await expect(room(reader).locator('input[name=search]')).toBeVisible();
  await expect(room(reader).locator('input[name=replace]')).toHaveCount(0);
  await reader.keyboard.press('Escape');

  await button(owner, 'Manage invitations').click();
  await room(owner).getByLabel('Shared document name').fill('Synthetic renamed room');
  await room(owner).getByRole('button', { name:'Save name' }).click();
  await expect(room(reader).locator('.shared-identity h1')).toHaveText('Synthetic renamed room');
  await room(owner).getByRole('button', { name:'Close', exact:true }).click();
  await select(owner, 'Shared paragraph.');
  await owner.keyboard.press('ArrowRight'); await owner.keyboard.press('Enter'); await owner.keyboard.press('Enter');
  await owner.keyboard.insertText('<details><summary>Synthetic notes</summary><kbd>Ctrl</kbd></details>');
  await room(reader).getByText('Synthetic notes', { exact:true }).click();
  await expect(room(reader).locator('details[open] kbd')).toHaveText('Ctrl');
  const baseline = await source(writer);
  const phrase = 'Shared paragraph.';
  for (const [name, marked] of [
    ['Bold', '**' + phrase + '**'], ['Italic', '*' + phrase + '*'], ['Link', '[' + phrase + '](https://)'],
    ['Inline code', '`' + phrase + '`'], ['Heading 2', '## ' + phrase], ['List', '- ' + phrase],
    ['Task list', '- [ ] ' + phrase], ['Quote', '> ' + phrase], ['Increase indent', '  ' + phrase],
  ]) {
    await select(writer, phrase); await (await command(writer, name)).click(); await check(baseline.replace(phrase, marked));
    if (name === 'Increase indent') { await (await command(writer, 'Decrease indent')).click(); await check(baseline); }
    else { await button(writer, 'Undo').click(); await check(baseline); }
  }
  await select(writer, phrase); await writer.keyboard.press(process.platform === 'darwin' ? 'Meta+b' : 'Control+b');
  await button(writer, 'Undo').click(); await check(baseline);
  await button(writer, 'Redo').click(); await check(baseline.replace(phrase, '**' + phrase + '**'));
  await select(owner, 'Synthetic collaboration fixture'); await owner.keyboard.insertText('Synthetic concurrent heading');
  await button(writer, 'Undo').click();
  const changedHeading = baseline.replace('Synthetic collaboration fixture', 'Synthetic concurrent heading');
  await check(changedHeading);
  await select(writer, phrase); await (await command(writer, 'Insert table')).click(); await expect.poll(() => source(reader)).toContain('| --- | --- |');
  await button(writer, 'Undo').click(); await check(changedHeading);
  await select(writer, phrase); await (await command(writer, 'Insert code block')).click();
  await expect.poll(() => source(reader)).toContain('"name": "ProseMap"');
  await select(writer, '"name": "ProseMap"'); await writer.keyboard.insertText('"synthetic":[1,2]');
  await expect.poll(() => source(reader)).toContain('"synthetic":[1,2]');
  await (await command(writer, 'Format code block')).click(); await expect.poll(() => source(reader)).toMatch(/"synthetic": \[\s+1,\s+2\s+\]/);

  await button(writer, 'Find and replace').click();
  await room(writer).locator('input[name=search]').fill('Synthetic concurrent heading');
  await room(writer).locator('input[name=replace]').fill('Synthetic searchable title');
  await button(writer, 'Replace all').click(); await writer.keyboard.press('Escape');
  await expect.poll(() => source(reader)).toContain('# Synthetic searchable title');
  await button(writer, 'Document outline').click();
  await room(writer).locator('.outline-link').filter({ hasText:'Synthetic searchable title' }).click();
  await button(writer, 'Preview').click(); await expect(room(writer).locator('.editor-pane')).toBeHidden();
  await button(writer, 'Editor only').click(); await expect(room(writer).locator('.preview-pane')).toBeHidden();
  await button(writer, 'Edit & preview').click(); await button(writer, 'Sync scrolling').click();
  await expect(button(writer, 'Sync scrolling')).toHaveAttribute('aria-pressed', 'true');
  await button(writer, 'Focus mode').click(); await expect(room(writer).locator('.shared-header')).toBeHidden();
  await writer.keyboard.press('Escape'); await expect(button(writer, 'Focus mode')).toBeVisible();
  await capture(writer, 'shared-writing-tools');
  await button(writer, 'Local workspace').click();
  const original = writer.locator('.app-shell .cm-content');
  await expect(original).toHaveText('# Synthetic private guest draft');
  await original.fill('# Synthetic local-only revision');
  await select(owner, 'Synthetic searchable title'); await owner.keyboard.insertText('Synthetic background edit');
  const expected = await source(owner);
  await writer.getByRole('button', { name: 'Return to shared document' }).click(); await check(expected);
  assert.ok(!expected.includes('local-only revision'));
  await button(writer, 'Leave session').click(); await expect(original).toHaveText('# Synthetic local-only revision');
});

test('a browser guest follows a dark system, switches language and finds without replacing', { timeout: 60000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-dark-guest-'));
  const service = await serverProcess('remote', root);
  let browser;
  t.after(async () => { await browser?.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  await service.start();
  browser = await chromium.launch();
  const owner = await browser.newPage(), guest = await browser.newPage({ colorScheme: 'dark' });
  const links = await openCopy(owner, service, 'remote');
  await enter(guest, links.read);
  const room = guest.locator('.shared-workspace');
  await expect(content(guest)).toBeVisible();
  // What shows behind the text, wherever it was painted.
  const background = selector => room.locator(selector).first().evaluate(element => {
    let node = element;
    while (getComputedStyle(node).backgroundColor === 'rgba(0, 0, 0, 0)') node = node.parentElement;
    return getComputedStyle(node).backgroundColor;
  });
  const page = { dark: 'rgb(19, 38, 48)', light: 'rgb(255, 255, 255)' };
  for (const theme of ['dark', 'light']) {
    await guest.emulateMedia({ colorScheme: theme });
    await expect.poll(() => background('.cm-editor')).toBe(page[theme]);
    await expect.poll(() => background('.preview-scroll')).toBe(page[theme]);
  }
  await guest.emulateMedia({ colorScheme: 'dark' });
  await capture(guest, 'guest-dark');
  await guest.getByLabel('Interface language').selectOption('zh-CN');
  await room.getByRole('button', { name: '查找与替换', exact: true }).click();
  await expect(room.locator('input[name=search]')).toBeFocused();
  await expect(room.locator('input[name=replace]')).toHaveCount(0);
  await expect(guest.getByLabel('界面语言')).toHaveValue('zh-CN');
});

test('the shared Mermaid workbench inserts and edits a diagram while another paragraph changes', { timeout: 90000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-diagram-'));
  const service = await serverProcess('remote', root);
  let browser;
  t.after(async () => { await browser?.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  await service.start();
  browser = await chromium.launch();
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await browser.newPage();
  const links = await openCopy(owner, service, 'remote');
  await enter(writer, links.edit); await enter(reader, links.read);
  const room = p => p.locator('.shared-workspace');
  await expect(room(reader).getByRole('button', { name: 'New diagram' })).toBeDisabled();
  await expect(room(reader).locator('.diagram-edit-action')).toHaveCount(0);
  await content(writer).focus();
  await writer.keyboard.press(process.platform === 'darwin' ? 'Meta+End' : 'Control+End');
  await room(writer).getByRole('button', { name: 'New diagram' }).click();
  const bench = p => p.locator('.mermaid-workbench');
  await bench(writer).getByRole('button', { name: 'Templates', exact: true }).click();
  await bench(writer).getByRole('button', { name: 'Source', exact: true }).click();
  const initial = 'flowchart LR\n  A[Synthetic seed] --> B[Review]';
  await bench(writer).getByLabel('Mermaid source editor').fill(initial);
  await expect(bench(writer).locator('.workbench-preview svg').filter({ hasText: 'Synthetic seed' }).first()).toBeVisible();
  await capture(writer, 'shared-mermaid');
  await content(owner).locator('.cm-line').nth(2).click(); await owner.keyboard.insertText(' Outside diagram.');
  await bench(writer).getByRole('button', { name: 'Apply to document' }).click();
  await expect.poll(() => source(reader)).toContain(initial);
  const figure = room(owner).getByRole('figure').filter({ hasText: 'Synthetic seed' });
  await figure.locator('.diagram-edit-action').click();
  await bench(owner).getByRole('button', { name: 'Source', exact: true }).click();
  const changed = initial.replace('Synthetic seed', 'Synthetic revised figure');
  await bench(owner).getByLabel('Mermaid source editor').fill(changed);
  await bench(owner).getByRole('button', { name: 'Apply to document' }).click();
  await expect(room(reader).locator('.markdown-body svg').filter({ hasText: 'Synthetic revised figure' }).first()).toBeVisible();
  const expected = await source(reader);
  assert.ok(expected.includes('Outside diagram.') && expected.includes(changed));
  await service.stop(); await service.start();
  const fresh = await browser.newPage(); await enter(fresh, links.read);
  await expect.poll(() => source(fresh)).toBe(expected);
  const download = fresh.waitForEvent('download'); await room(fresh).getByRole('button', { name: 'Export .md' }).click();
  assert.equal(readFileSync(await (await download).path(), 'utf8'), expected);
});

test('shared AI confirms the excerpt and guards proposals against concurrent changes', { timeout: 100000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-ai-'));
  const service = await serverProcess('remote', root);
  let browser;
  t.after(async () => { await browser?.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  await service.start();
  browser = await chromium.launch();
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await browser.newPage();
  const links = await openCopy(owner, service, 'remote');
  const frames = [];
  writer.on('websocket', socket => socket.on('framesent', frame => frames.push(String(frame.payload))));
  await enter(writer, links.edit); await enter(reader, links.read);
  const aiButton = p => p.locator('.shared-workspace').getByRole('button', { name: 'AI rewrite', exact: true });
  await expect(aiButton(reader)).toBeDisabled();
  await content(writer).locator('.cm-line').nth(2).click();
  await aiButton(writer).click();
  await expect(writer.getByText('Model requests are only available in the ProseMap desktop app')).toBeVisible();
  await writer.locator('.shared-ai-dialog').getByRole('button', { name: 'Close' }).click();
  // Emulate only device model IPC after the real browser socket is connected.
  await writer.evaluate(() => {
    window.isTauri = true;
    window.modelFixture = { requests: [], response: '', fail: false };
    window.__TAURI_INTERNALS__ = {
      transformCallback: () => 1, unregisterCallback() {},
      async invoke(command, args) {
        if (command === 'save_model_profiles' || command === 'model_config_storage') return 'memory';
        if (command === 'stream_ai') {
          const fixture = window.modelFixture;
          fixture.requests.push(args.request.prompt);
          await new Promise(resolve => { fixture.release = resolve; });
          if (fixture.fail) throw new Error('Synthetic model failure');
          args.onEvent.onmessage({ type: 'delta', text: fixture.response });
          args.onEvent.onmessage({ type: 'done' }); return;
        }
        if (command === 'cancel_ai') return;
        throw new Error('Unexpected synthetic model command');
      },
    };
  });
  async function openTarget() {
    await content(writer).locator('.cm-line').nth(2).click();
    await aiButton(writer).click();
    return writer.locator('.shared-ai-dialog');
  }
  let dialog = await openTarget();
  await dialog.getByRole('button', { name: 'Model settings' }).click();
  await writer.getByLabel('Model name', { exact: true }).fill('Synthetic model');
  await writer.getByLabel('API key', { exact: true }).fill('synthetic-model-only');
  await writer.getByRole('button', { name: 'Save securely' }).click();
  await expect(dialog.getByText(/Synthetic model ·/)).toBeVisible();
  await expect(dialog.locator('pre')).toHaveText('Shared paragraph.');
  async function run(expected, replacement, fail = false) {
    await dialog.getByLabel('Instruction or question').fill('Synthetic revision instruction');
    await writer.evaluate(({ expected, replacement, fail }) => {
      Object.assign(window.modelFixture, { response: JSON.stringify({ edits: [{ oldText: expected, newText: replacement }] }), fail, release: null });
    }, { expected, replacement, fail });
    const before = await writer.evaluate(() => window.modelFixture.requests.length);
    await expect(dialog.getByRole('button', { name: 'Suggest', exact: true })).toBeEnabled();
    await expect(dialog.getByRole('button', { name: 'Suggest', exact: true })).toHaveCSS('color', 'rgb(160, 32, 107)');
    await dialog.getByRole('button', { name: 'Suggest', exact: true }).click();
    assert.equal(await writer.evaluate(() => window.modelFixture.requests.length), before);
    await writer.getByRole('button', { name: 'Confirm and send' }).click();
    await expect.poll(() => writer.evaluate(() => Boolean(window.modelFixture.release))).toBe(true);
    const prompt = await writer.evaluate(() => window.modelFixture.requests.at(-1));
    assert.ok(prompt.includes(expected)); assert.ok(!prompt.includes('only-local') && !prompt.includes('# Synthetic collaboration fixture'));
  }
  await run('Shared paragraph.', 'Synthetic revised paragraph.');
  await content(owner).locator('.cm-line').first().click(); await owner.keyboard.insertText('Outside ');
  await writer.evaluate(() => window.modelFixture.release());
  await expect(dialog.getByRole('button', { name: 'Apply to document' })).toBeVisible();
  await capture(writer, 'shared-ai-review');
  await dialog.getByRole('button', { name: 'Apply to document' }).click();
  await expect.poll(() => source(reader)).toContain('Synthetic revised paragraph.');
  assert.ok((await source(reader)).includes('Outside '));
  dialog = await openTarget(); await run('Synthetic revised paragraph.', 'Stale proposal.');
  await content(owner).locator('.cm-line').nth(2).click(); await owner.keyboard.insertText('Concurrent ');
  await writer.evaluate(() => window.modelFixture.release());
  await dialog.getByRole('button', { name: 'Apply to document' }).click();
  await expect(dialog.getByRole('alert')).toContainText('target text changed');
  assert.ok(!(await source(owner)).includes('Stale proposal.'));
  await dialog.getByRole('button', { name: 'Close' }).click();
  const beforeFailure = await source(reader);
  dialog = await openTarget(); await run('Concurrent', 'Any', true);
  await writer.evaluate(() => window.modelFixture.release());
  await expect(dialog.getByRole('alert')).toContainText('Synthetic model failure');
  assert.equal(await source(reader), beforeFailure);
  // An embedded image stays in the document, but its data does not go to the model.
  await dialog.getByRole('button', { name: 'Close' }).click();
  const png = 'data:image/png;base64,' + readFileSync('tests/fixtures/assets/中文 图标.png', 'base64');
  await content(owner).locator('.cm-line').nth(2).click(); await owner.keyboard.press('Home'); await owner.keyboard.press('Shift+End');
  await owner.keyboard.insertText(`Pictured words ![Figure](${png}) end.`);
  await expect.poll(() => source(writer)).toContain(png);
  dialog = await openTarget(); await run('Pictured words', 'Fewer words');
  const asked = await writer.evaluate(() => window.modelFixture.requests.at(-1));
  assert.ok(!asked.includes('base64,')); assert.match(asked, /!\[Figure\]\(embedded-image-[\da-f]{8}-1KB\.png\) end\./);
  await writer.evaluate(() => window.modelFixture.release());
  await dialog.getByRole('button', { name: 'Apply to document' }).click();
  await expect.poll(() => source(reader)).toContain(`Fewer words ![Figure](${png}) end.`);
  assert.ok(frames.some(frame => JSON.parse(frame).type === 'replace-range'));
  assert.ok(frames.every(frame => !frame.includes('synthetic-model-only') && !frame.includes('Synthetic revision instruction')));
});

test('selected referenced images and subsequently attached files reach authorized readers', { timeout: 90000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-attachments-'));
  const service = await serverProcess('remote', root);
  let browser;
  t.after(async () => { await browser?.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  await service.start();
  browser = await chromium.launch();
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await browser.newPage();
  const png = readFileSync('tests/fixtures/assets/中文 图标.png');
  const pdf = Buffer.from('%PDF-1.4\n% Synthetic attachment transfer fixture\n%%EOF');
  const links = await openCopy(owner, service, 'remote', service.origin, { attachment: { name: 'only-local.png', mimeType: 'image/png', buffer: png } });
  await enter(writer, links.edit); await enter(reader, links.read);
  const picture = reader.getByRole('img', { name: 'Synthetic picture', exact: true });
  await expect.poll(() => picture.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await writer.getByRole('button', { name: 'Shared attachments', exact: true }).click();
  await writer.getByLabel('Add a file and append its Markdown link').setInputFiles({ name: 'Synthetic report.pdf', mimeType: 'application/pdf', buffer: pdf });
  await expect.poll(() => source(reader)).toContain('Synthetic%20report.pdf');
  await writer.getByRole('dialog', { name:'Shared attachments' }).getByRole('button', { name:'Close', exact:true }).click();
  const pasteFixture = () => content(writer).evaluate((editor, data) => {
    editor.focus();
    const transfer = new DataTransfer();
    transfer.items.add(new File([new Uint8Array(data)], 'Synthetic clipboard.png', { type: 'image/png' }));
    editor.dispatchEvent(new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: transfer }));
  }, Array.from(png));
  await pasteFixture();
  const confirm = writer.getByRole('alertdialog', { name:'Share clipboard images?' });
  await expect(confirm).toBeVisible(); await confirm.getByRole('button', { name:'Cancel' }).click();
  assert.ok(!(await source(reader)).includes('Synthetic%20clipboard'));
  await pasteFixture(); await confirm.getByRole('button', { name:'Share images' }).click();
  await expect.poll(() => source(reader)).toContain('Synthetic%20clipboard.png');
  await service.stop(); await service.start();
  await expect(reader.getByText('Saved to server', { exact: true })).toBeVisible();
  await reader.getByRole('button', { name: 'Shared attachments', exact: true }).click();
  const files = reader.getByRole('dialog', { name: 'Shared attachments', exact: true });
  await expect(files.locator('input[type=file]')).toHaveCount(0);
  for (const [name, expected] of [['only-local.png', png], ['Synthetic report.pdf', pdf], ['Synthetic clipboard.png', png]]) {
    const download = reader.waitForEvent('download');
    await files.getByRole('button', { name: new RegExp('^Download attachment .*' + name) }).click();
    assert.ok(readFileSync(await (await download).path()).equals(expected));
  }
});

test('a 10 MiB UTF-8 file shares, converges, reconnects and restores from disk', { timeout: 240000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-large-'));
  const service = await serverProcess('remote', root, { host: '127.0.0.1' });
  let browser;
  t.after(async () => { await browser?.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  await service.start();
  browser = await chromium.launch();
  const author = await browser.newPage(), guest = await browser.newPage();
  const max = 10 * 1024 * 1024;
  const start = '# Synthetic large shared draft\n\nAlpha paragraph.\n\nBravo paragraph.\n\n![Synthetic figure](images/figure.png)\n\n';
  const block = ('合成资料 Synthetic text. '.repeat(80) + '\n\n');
  const ending = '\n\n## Synthetic last section\n';
  // Place the opening fence just before the first shared preview page boundary.
  const fill = ('x'.repeat(1024) + '\n\n').repeat(24).slice(0, 24 * 1024 - start.length - 64);
  const diagram = '```mermaid\nflowchart LR\n\n A[Synthetic preview boundary] --> B[Whole diagram]\n```\n\n';
  const prefix = start + fill + '\n\n' + diagram;
  const available = max - Buffer.byteLength(prefix + ending);
  const fixture = prefix + block.repeat(Math.floor(available / Buffer.byteLength(block))) + 'x'.repeat(available % Buffer.byteLength(block)) + ending;
  assert.equal(Buffer.byteLength(fixture), max);
  const links = await openCopy(author, service, 'remote', service.origin, { documentFile: fixture });
  await enter(guest, links.edit);
  await expect(guest.getByText('2 online', { exact: true })).toBeVisible({ timeout: 60000 });
  // Replace equal-length text in each paragraph so neither intermediate state exceeds the limit.
  async function replaceInitial(page, line, text) {
    await content(page).locator('.cm-line').nth(line).click();
    await page.keyboard.press('Home');
    await page.keyboard.press('Shift+ArrowRight');
    await page.keyboard.insertText(text);
  }
  await Promise.all([replaceInitial(author, 2, 'X'), replaceInitial(guest, 4, 'Y')]);
  const saved = fixture.replace('Alpha paragraph.', 'Xlpha paragraph.').replace('Bravo paragraph.', 'Yravo paragraph.');
  async function digest(page) {
    return content(page).evaluate(async el => {
      const bytes = new TextEncoder().encode(el.cmTile.root.view.state.doc.toString());
      const hash = await crypto.subtle.digest('SHA-256', bytes);
      return Array.from(new Uint8Array(hash), b => b.toString(16).padStart(2, '0')).join('');
    });
  }
  const hash = text => createHash('sha256').update(text).digest('hex');
  for (const p of [author, guest]) await expect.poll(() => digest(p), { timeout: 45000 }).toBe(hash(saved));
  await service.stop();
  await expect(guest.getByText('Disconnected · Reconnecting…')).toBeVisible();
  await replaceInitial(guest, 4, 'Z');
  await service.start();
  const restored = saved.replace('Yravo paragraph.', 'Zravo paragraph.');
  for (const p of [author, guest]) await expect.poll(() => digest(p), { timeout: 45000 }).toBe(hash(restored));
  const reader = await browser.newPage();
  await enter(reader, links.read);
  await expect.poll(() => digest(reader), { timeout: 45000 }).toBe(hash(restored));
  const viewer = reader.locator('.shared-workspace');
  await viewer.getByRole('button', { name:'Preview', exact:true }).click();
  await viewer.getByRole('button', { name:'Next preview section' }).click();
  await expect(viewer.locator('.mermaid-svg svg').filter({ hasText: 'Synthetic preview boundary' })).toBeVisible();
  await viewer.getByRole('button', { name:'Document outline', exact:true }).click();
  await viewer.locator('.outline-link').filter({ hasText:'Synthetic last section' }).click();
  await expect(viewer.locator('.markdown-body h2')).toHaveText('Synthetic last section');
  await content(guest).focus();
  await guest.keyboard.insertText('!');
  await expect(guest.getByText(/exceeds the service’s 10 MiB text limit/)).toBeVisible({ timeout: 30000 });
  assert.equal(await digest(reader), hash(restored));
  const download = reader.waitForEvent('download');
  await reader.getByRole('button', { name: 'Export .md' }).click();
  assert.equal(hash(readFileSync(await (await download).path())), hash(restored));
});

test('production clients converge, reconnect, export and isolate LAN and independent TLS services', { timeout: 150000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-browser-'));
  const cert = join(root, 'test-cert.pem'), key = join(root, 'test-key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=IP:127.0.0.1,DNS:localhost', '-keyout', key, '-out', cert], { stdio: 'ignore' });
  const certificate = readFileSync(cert);
  const pin = createHash('sha256').update(new X509Certificate(certificate).publicKey.export({ type: 'spki', format: 'der' })).digest('base64');
  const caddy = process.env.PROSEMAP_TEST_CADDY;
  const lan = await serverProcess('lan', root);
  const remote = await serverProcess('remote', root, caddy ? { proxyScheme: 'https' } : { tls: ['--cert', cert, '--key', key] });
  let chrome, safari, stopProxy;
  t.after(async () => {
    await Promise.all([chrome?.close(), safari?.close()]);
    await stopProxy?.();
    await Promise.all([lan.stop(), remote.stop()]);
    rmSync(root, { recursive: true, force: true });
  });
  await Promise.all([lan.start(), remote.start()]);
  if (caddy) {
    stopProxy = startTestProxy(caddy, root, remote, [cert, key]);
    assert.equal((await fetch('http://127.0.0.1:' + remote.port)).status, 404);
    assert.equal((await fetch('http://127.0.0.1:' + remote.port, { headers: { host: new URL(remote.origin).host } })).status, 404);
  }
  const checkTls = ca => new Promise((resolve, reject) => httpsGet(remote.origin, { ca }, r => { r.resume(); resolve(r.statusCode); }).on('error', reject));
  await expect.poll(() => checkTls(certificate).catch(() => 0)).toBe(200);
  await assert.rejects(checkTls(undefined));
  chrome = await chromium.launch({ args: ['--ignore-certificate-errors-spki-list=' + pin] });
  safari = await webkit.launch();
  const page = async (browser = chrome) => (await browser.newContext({ viewport: { width: 1280, height: 800 }, acceptDownloads: true })).newPage();
  const owner = await page(), writer = await page(), reader = await page(safari);
  const mod = process.platform === 'darwin' ? 'Meta' : 'Control';
  const errors = [];
  const attachmentRequests = [];
  for (const p of [owner, writer, reader]) {
    p.on('pageerror', err => errors.push(err.message));
    p.on('request', req => { if (req.url().includes('only-local.')) attachmentRequests.push(req.url()); });
  }
  const links = await openCopy(owner, lan, 'lan');
  await enter(writer, links.edit);
  await enter(reader, links.read);
  await expect(content(reader)).toHaveAttribute('contenteditable', 'false');
  await expect(owner.getByText('3 online', { exact: true })).toBeVisible();
  await expect(reader.locator('.shared-workspace .markdown-body svg').first()).toBeVisible();
  assert.equal(await reader.locator('.shared-workspace a[href*="only-local"]').count(), 0);
  assert.equal(await reader.locator('.shared-workspace img').count(), 0);
  await content(writer).focus();
  const blockedFiles = await content(writer).evaluate(editor => {
    const transfer = new DataTransfer();
    transfer.items.add(new File(['Synthetic private attachment'], 'synthetic-attachment.txt', { type: 'text/plain' }));
    transfer.setData('text/plain', 'Synthetic clipboard file fallback');
    let fileReads = 0;
    const original = FileReader.prototype.readAsText;
    FileReader.prototype.readAsText = function (...args) { fileReads++; return original.apply(this, args); };
    try {
      const drop = new DragEvent('drop', { dataTransfer: transfer, bubbles: true, cancelable: true });
      const paste = new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true });
      editor.dispatchEvent(drop);
      editor.dispatchEvent(paste);
      return { drop: drop.defaultPrevented, paste: paste.defaultPrevented, fileReads };
    } finally { FileReader.prototype.readAsText = original; }
  });
  assert.deepEqual(blockedFiles, { drop: true, paste: true, fileReads: 0 });
  await expect(writer.getByText('Choose files to upload from Shared attachments.')).toBeVisible();
  assert.equal(await source(writer), synthetic);
  await content(writer).evaluate(editor => {
    const transfer = new DataTransfer();
    transfer.setData('text/plain', '[Synthetic clipboard text]');
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData: transfer, bubbles: true, cancelable: true }));
  });
  await expect.poll(() => source(reader)).toContain('[Synthetic clipboard text]');
  await writer.keyboard.press(mod + '+z');
  await expect.poll(() => source(owner)).toBe(synthetic);
  await writer.bringToFront();
  await content(writer).getByText('Shared paragraph.', { exact: true }).click();
  await writer.keyboard.press('ArrowRight');
  await expect(owner.locator('.cm-ySelectionCaret').first()).toBeAttached();
  await capture(owner, 'desktop');
  if (process.env.PROSEMAP_COLLAB_CAPTURE) {
    await reader.setViewportSize({ width: 390, height: 844 });
    await reader.getByLabel('Interface language').selectOption('zh-CN');
    await capture(reader, 'mobile');
    await reader.getByLabel('界面语言').selectOption('en');
  }

  // Independent server with its own credentials, persistence and process lifetime.
  const remoteOwner = await page(), remoteWriter = await page();
  // Start in a separate app origin. Save the remote configuration before
  // sharing anything, including a temporarily offline server.
  await remoteOwner.goto(lan.origin);
  await remoteOwner.getByRole('button', { name: 'Settings', exact: true }).click();
  await remoteOwner.getByRole('tab', { name: 'Sharing', exact: true }).click();
  const settings = remoteOwner.getByRole('tabpanel', { name: 'Sharing', exact: true });
  const offline = 'https://127.0.0.1:' + await unusedPort();
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(lan.origin + '/private');
  await expect(settings.getByText('Enter the full collaboration service origin.')).toBeVisible();
  await expect(settings.getByRole('button', { name: 'Save as default server' })).toBeDisabled();
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(lan.origin);
  await expect(settings.getByText(/Service mode mismatch/)).toBeVisible();
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(offline);
  await expect(settings.getByText(/Cannot connect/)).toBeVisible();
  await settings.getByRole('button', { name: 'Save as default server' }).click();
  await expect(settings.getByText('Saved as the default server')).toBeVisible();
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(remote.origin);
  await expect(settings.getByText('ProseMap service online')).toBeVisible();
  await capture(remoteOwner, 'servers');
  await settings.getByRole('button', { name: 'Save as default server' }).click();
  await remoteOwner.getByRole('button', { name: 'Close settings' }).click();
  const remoteLinks = await openCopy(remoteOwner, remote, 'remote', lan.origin, { configured: true, alternate: offline });
  const httpsPage = await page();
  await httpsPage.goto(remote.origin);
  await shareAction(httpsPage, 'Join shared document');
  await httpsPage.getByLabel('Invitation link').fill(links.edit);
  await expect(httpsPage.getByText(/This HTTPS page cannot connect to an HTTP service/)).toBeVisible();
  await expect(httpsPage.getByRole('button', { name: 'Join session', exact: true })).toBeDisabled();
  await httpsPage.close();
  const otherRemoteOwner = await page();
  const otherLinks = await openCopy(otherRemoteOwner, remote, 'remote');
  await insertAtParagraph(otherRemoteOwner, ' [Synthetic second remote room]');
  await expect(otherRemoteOwner.getByText('Saved to server', { exact: true })).toBeVisible();
  assert.ok((await source(otherRemoteOwner)).includes('[Synthetic second remote room]'));
  await checkReadonlyWire(remoteLinks.read, certificate);
  assert.equal(await source(remoteOwner), synthetic);
  await joinInApp(remoteWriter, lan.origin, remoteLinks.edit);
  await expect(remoteOwner.getByText('2 online', { exact: true })).toBeVisible();
  const remoteReader = await page();
  await joinInApp(remoteReader, lan.origin, remoteLinks.read);
  await expect(content(remoteReader)).toHaveAttribute('contenteditable', 'false');
  await lan.stop();
  await expect(writer.getByText('Disconnected · Reconnecting…', { exact: true })).toBeVisible();
  await Promise.all([insertAtParagraph(owner, ' [LAN A]甲'), insertAtParagraph(writer, ' [LAN B]乙📝')]);
  await insertAtParagraph(remoteWriter, ' [Remote independent]');
  await expect.poll(() => source(remoteOwner)).toContain('[Remote independent]');
  await expect.poll(() => source(remoteReader)).toContain('[Remote independent]');
  await lan.start();
  await expect.poll(() => source(owner)).toContain('[LAN B]');
  await expect.poll(() => source(writer)).toContain('[LAN A]');
  const merged = await source(owner);
  assert.equal(await source(writer), merged);
  await expect.poll(() => source(reader)).toBe(merged);
  assert.equal((merged.match(/\[LAN [AB]\]/g) ?? []).length, 2);
  assert.ok(!merged.includes('[Remote independent]'));
  await owner.bringToFront();
  await content(owner).focus();
  await owner.keyboard.press(mod + '+z');
  await expect.poll(() => source(writer)).not.toContain('[LAN A]');
  assert.ok((await source(writer)).includes('[LAN B]乙📝'));
  await owner.keyboard.press(mod + '+Shift+z');
  await expect.poll(() => source(reader)).toBe(merged);

  const download = reader.waitForEvent('download');
  await reader.getByRole('button', { name: 'Export .md' }).click();
  const file = await download;
  assert.equal(file.suggestedFilename(), 'Synthetic shared draft-shared.md');
  assert.equal(readFileSync(await file.path(), 'utf8'), merged);
  await content(owner).focus(); await owner.keyboard.press(mod + '+a'); await owner.keyboard.press('Backspace');
  await expect(reader.getByText('The preview will appear when this shared document contains Markdown.')).toBeVisible();
  if (process.env.PROSEMAP_COLLAB_CAPTURE) {
    await reader.getByLabel('Interface language').selectOption('zh-CN');
    await expect(reader.getByText('共享文档有正文后，这里会显示预览。')).toBeVisible();
    await capture(reader, 'empty');
    await reader.getByLabel('界面语言').selectOption('en');
  }
  await owner.keyboard.press(mod + '+z');
  await expect.poll(() => source(reader)).toBe(merged);
  await owner.getByRole('button', { name: 'Manage invitations' }).click();
  await owner.getByRole('button', { name: 'Revoke view invitation' }).click();
  await expect(reader.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  await expect(content(reader)).toHaveCount(0);
  await expect(reader.getByRole('button', { name: 'Export .md' })).toHaveCount(0);
  await owner.getByRole('button', { name: 'Close', exact: true }).click();
  await owner.getByRole('button', { name: 'Leave session' }).click();
  await expect(owner.getByRole('button', { name: 'Share', exact: true })).toBeVisible();
  assert.equal(await owner.locator('.cm-content').evaluate(el => el.cmTile.root.view.state.doc.toString()), synthetic);

  const remoteStart = await source(remoteOwner);
  await remote.stop();
  // Seed an already-expired invite in the stopped synthetic store. The service
  // unit test separately waits for a live invitation to reach its deadline.
  const stored = new DatabaseSync(join(root, 'remote', 'rooms.sqlite'));
  try {
    assert.equal(stored.prepare("UPDATE invites SET expires=? WHERE room=? AND role='read'")
      .run(Date.now() - 1000, parseSessionLink(remoteLinks.read).room).changes, 1);
  } finally { stored.close(); }
  await expect(remoteWriter.getByText('Disconnected · Reconnecting…', { exact: true })).toBeVisible();
  await content(remoteWriter).focus(); await remoteWriter.keyboard.press('Control+End'); await remoteWriter.keyboard.insertText(' TLS-reconnected');
  await remote.start();
  await expect(remoteReader.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  await expect.poll(() => source(remoteOwner)).toContain('TLS-reconnected');
  assert.ok((await source(remoteOwner)).includes(remoteStart.trim().slice(0, 30)));
  await remoteOwner.getByRole('button', { name: 'Manage invitations' }).click();
  await remoteOwner.getByRole('button', { name: 'Revoke edit invitation' }).click();
  await expect(remoteWriter.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  await expect(content(remoteWriter)).toHaveCount(0);
  await remoteWriter.getByRole('button', { name: 'Leave session' }).click();
  await expect(remoteWriter.locator('.cm-content')).toHaveText('# Synthetic private guest draft');
  const denied = await page();
  await enter(denied, remoteLinks.edit);
  await expect(denied.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  assert.equal(await content(denied).count(), 0);
  await enter(denied, remoteLinks.read);
  await expect(denied.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  await enter(denied, sessionUrl({ ...parseSessionLink(remoteLinks.edit), token: parseSessionLink(otherLinks.edit).token }));
  await expect(denied.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  assert.equal(await content(denied).count(), 0);
  assert.ok(!(await source(otherRemoteOwner)).includes('TLS-reconnected'));
  // The same physical machine hosts two independent services. A token from the
  // other service has no authority, even when the document titles match.
  await enter(denied, remote.origin + '/#session/remote/' + links.read.split('/').slice(-2).join('/'));
  await expect(denied.getByText('This invitation is invalid, expired or revoked.')).toBeVisible();
  assert.equal(await content(denied).count(), 0);
  await remoteOwner.getByRole('button', { name: 'Close', exact: true }).click();
  await remote.stop();
  await expect(remoteOwner.getByText('Disconnected · Reconnecting…', { exact: true })).toBeVisible();
  await content(remoteOwner).focus(); await remoteOwner.keyboard.press('End'); await remoteOwner.keyboard.insertText(' [Synthetic unsynced draft]');
  await remoteOwner.getByRole('button', { name: 'Leave session' }).click();
  await expect(remoteOwner.getByRole('alertdialog')).toBeVisible();
  await remoteOwner.getByRole('button', { name: 'Keep editing' }).click();
  await expect.poll(() => source(remoteOwner)).toContain('Synthetic unsynced draft');
  await remoteOwner.getByRole('button', { name: 'Leave session' }).click();
  await remoteOwner.getByRole('button', { name: 'Discard pending edits and leave' }).click();
  await shareAction(remoteOwner, 'Share this document', { timeout: 3000 });
  await expect(remoteOwner.getByRole('dialog', { name: 'Document collaboration' })).toBeVisible();
  await expect(remoteOwner.getByText(/Cannot connect/)).toBeVisible();
  await remote.start();
  await remoteOwner.getByRole('button', { name: 'Check service again' }).click();
  await expect(remoteOwner.getByText('ProseMap service online')).toBeVisible();
  await remoteOwner.getByRole('button', { name: 'Configure remote servers' }).click();
  const servers = remoteOwner.getByRole('dialog', { name: 'Remote collaboration servers' });
  await servers.getByRole('button', { name: 'Remove server ' + offline }).click();
  await servers.getByRole('button', { name: 'Save as default server' }).click();
  assert.deepEqual(await remoteOwner.evaluate(() => JSON.parse(localStorage.getItem('prosemap.collab.servers'))), [remote.origin]);
  assert.equal(await remoteOwner.evaluate(() => JSON.stringify(localStorage).includes('#session/')), false);
  assert.deepEqual(errors, []);
  assert.deepEqual(attachmentRequests, []);
  assert.ok(existsSync(join(root, 'remote', 'rooms.sqlite')));
});
function syntheticPdf() {
  const streams = ['1 0 0', '0 0 1'].map((color, index) => [
    color + ' rg 0 140 20 20 re f',
    '0 0 0 rg BT /F1 16 Tf 16 110 Td (Synthetic report) Tj',
    '0 -27 Td /F1 10 Tf (Attachment preview, page ' + (index + 1) + '.) Tj ET',
  ].join('\n'));
  const objects = ['<< /Type /Catalog /Pages 2 0 R >>', '<< /Type /Pages /Count 2 /Kids [3 0 R 5 0 R] >>'];
  for (const command of streams) {
    objects.push('<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 160] /Resources << /Font << /F1 7 0 R >> >> /Contents ' + (objects.length + 2) + ' 0 R >>',
      '<< /Length ' + command.length + ' >>\nstream\n' + command + '\nendstream');
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let text = '%PDF-1.4\n% Synthetic two-page report\n';
  const offsets = [0];
  for (const [i, object] of objects.entries()) { offsets.push(text.length); text += (i + 1) + ' 0 obj\n' + object + '\nendobj\n'; }
  const xref = text.length;
  text += 'xref\n0 ' + offsets.length + '\n0000000000 65535 f \n' + offsets.slice(1).map(n => String(n).padStart(10, '0') + ' 00000 n \n').join('');
  return Buffer.from(text + 'trailer\n<< /Size ' + offsets.length + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
}

test('a read guest exports the Markdown and shared files as one ZIP, with explicit incomplete-file handling', { timeout: 90000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-zip-'));
  const service = await serverProcess('remote', root);
  await service.start();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  const owner = await browser.newPage(), reader = await browser.newPage();
  const path = '资料/阶段 一/合成 报告.pdf', name = '合成 报告.pdf', pdf = syntheticPdf();
  const draft = '# Synthetic export\n\nPaste here.\n\n[Synthetic PDF](<' + path + '>)\n\n[Unshared](unshared.txt)';
  const links = await openCopy(owner, service, 'remote', service.origin, { documentFile: draft });
  await owner.locator('.shared-file-missing').filter({ hasText: 'Synthetic PDF' }).getByRole('button', { name: 'Choose file to share' }).click();
  await owner.getByLabel('Choose file for ' + path).setInputFiles({ name, mimeType: 'application/pdf', buffer: pdf });
  await expect(owner.getByRole('dialog', { name: 'Shared attachments', exact: true })).toHaveCount(0);
  await pasteClipboardPng(owner, content(owner).locator('.cm-line').filter({ hasText: 'Paste here.' }), readFileSync('tests/fixtures/assets/中文 图标.png'));
  await owner.getByRole('alertdialog', { name: 'Share clipboard images?' }).getByRole('button', { name: 'Share images' }).click();
  await expect(owner.locator('.shared-file-preview img')).toBeVisible();
  let interrupt = true;
  await reader.routeWebSocket('**/sync', wire => {
    const upstream = wire.connectToServer();
    wire.onMessage(message => {
      const m = JSON.parse(message);
      if (interrupt && m.type === 'attachment-get' && m.path === path) {
        interrupt = false;
        wire.send(JSON.stringify({ type: 'attachment-result', request: m.request, error: 'missing' }));
      } else upstream.send(message);
    });
  });
  await enter(reader, links.read);
  const button = reader.getByRole('button', { name: 'Export ZIP', exact: true });
  const warning = reader.getByRole('alertdialog', { name: 'Some referenced files have not been shared' });
  const outputs = [];
  reader.on('download', file => outputs.push(file));
  await button.click();
  await expect(warning).toContainText('unshared.txt');
  await warning.getByRole('button', { name: 'Cancel' }).click();
  assert.equal(outputs.length, 0);
  await button.click();
  await warning.getByRole('button', { name: 'Export available files' }).click();
  await expect(reader.getByRole('status').filter({ hasText: 'ZIP export failed' })).toContainText(path);
  assert.equal(outputs.length, 0);
  await button.click();
  const [archive] = await Promise.all([reader.waitForEvent('download'), warning.getByRole('button', { name: 'Export available files' }).click()]);
  assert.match(archive.suggestedFilename(), /-shared\.zip$/);
  const files = unzipSync(readFileSync(await archive.path()));
  const markdown = archive.suggestedFilename().replace(/\.zip$/, '.md');
  const body = await source(reader);
  const image = decodeURIComponent(body.match(/!\[[^\]]*\]\((attachments\/[^)]+)\)/)[1]);
  assert.deepEqual(Object.keys(files).sort(), [markdown, path, image].sort());
  assert.equal(Buffer.from(files[markdown]).toString(), body);
  assert.deepEqual(Buffer.from(files[path]), pdf);
  await reader.getByRole('button', { name: 'Shared attachments', exact: true }).click();
  const [original] = await Promise.all([reader.waitForEvent('download'), reader.getByRole('button', { name: 'Download attachment ' + image }).click()]);
  assert.deepEqual(Buffer.from(files[image]), readFileSync(await original.path()));
});

test('invited writers attach files from the picker and readers open them from the Markdown', { timeout: 120000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-open-attachments-'));
  const service = await serverProcess('remote', root); await service.start();
  const browser = await chromium.launch(), second = await webkit.launch();
  t.after(async () => { await browser.close(); await second.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await second.newPage({ viewport: { width: 390, height: 780 } });
  const fixture = '![Synthetic raster](资料/图 示.png)\n\n[PDF report](<资料/年 报.pdf>)\n\n[Unshared](<资料/未选.txt>)';
  const links = await openCopy(owner, service, 'remote', service.origin, { documentFile: fixture });
  await enter(writer, links.edit); await enter(reader, links.read);
  const body = p => p.locator('.shared-workspace .markdown-body');
  const imageBytes = readFileSync('tests/fixtures/assets/中文 图标.png');
  const pdfBytes = syntheticPdf(), plain = 'Synthetic plain attachment\n<b>literal text</b>';
  const emptyZip = Buffer.concat([Buffer.from([0x50, 0x4b, 0x05, 0x06]), Buffer.alloc(18)]);
  const files = [['图 示.png', imageBytes], ['年 报.pdf', pdfBytes], ['新 笔记.txt', plain],
    ['合成 存档.zip', emptyZip], ['合成 无效.pdf', Buffer.from('Synthetic unsupported PDF')]];
  for (const [name, bytes] of files) writeFileSync(join(root, name), bytes);
  async function pick(locator, name) {
    const [chooser] = await Promise.all([writer.waitForEvent('filechooser'), locator.click()]);
    await chooser.setFiles(join(root, name));
  }
  async function closeViewer(p, name) {
    const dialog = p.getByRole('dialog', { name, exact: true });
    await dialog.getByRole('button', { name: 'Close', exact: true }).click(); await expect(dialog).toHaveCount(0);
  }
  for (const [name] of files.slice(0, 2)) {
    const missing = body(writer).locator('.shared-file-missing').filter({ hasText: name.endsWith('.png') ? 'Synthetic raster' : 'PDF report' });
    await missing.getByRole('button', { name:'Choose file to share' }).click();
    await pick(writer.getByLabel('Choose file for 资料/' + name), name);
    await expect(writer.getByRole('dialog', { name: 'Shared attachments', exact: true })).toHaveCount(0);
  }
  await writer.getByRole('button', { name:'Shared attachments', exact:true }).click();
  for (const [name] of files.slice(2)) {
    await pick(writer.getByLabel('Add a file and append its Markdown link'), name);
    await expect.poll(() => source(reader)).toContain(encodeURIComponent(name));
  }
  await closeViewer(writer, 'Shared attachments');
  const color = page => page.locator('.shared-file-content canvas:visible').evaluate(el => Array.from(el.getContext('2d').getImageData(10,10,1,1).data).slice(0,3).join(','));
  for (const page of [owner, reader]) {
    await expect.poll(() => body(page).getByRole('img', { name:'Synthetic raster' }).evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
    await body(page).getByRole('button', { name:'Open attachment 资料/年 报.pdf' }).click();
    await expect.poll(() => color(page)).toBe('255,0,0');
    const hasTitle = await page.locator('.shared-file-content canvas:visible').evaluate(el => {
      const pixels = el.getContext('2d').getImageData(32, 70, 250, 36).data;
      let ink = 0;
      for (let i = 0; i < pixels.length; i += 4) if (pixels[i] < 80 && pixels[i + 1] < 80 && pixels[i + 2] < 80 && pixels[i + 3] > 200) ink++;
      return ink > 50;
    });
    assert.equal(hasTitle, true, 'The PDF title must have visible glyphs');
    await page.getByRole('button', { name:'Next page' }).click();
    await expect.poll(() => color(page)).toBe('0,0,255');
    if (page === reader) await capture(page, 'synthetic-reader-pdf');
    const viewer = page.getByRole('dialog', { name:'年 报.pdf', exact:true });
    const [original] = await Promise.all([page.waitForEvent('download'), viewer.getByRole('button', { name:'Download attachment 年 报.pdf' }).click()]);
    assert.deepEqual(readFileSync(await original.path()), pdfBytes);
    await closeViewer(page, '年 报.pdf');
    await body(page).getByRole('button', { name:/Open attachment .*新 笔记.txt/ }).click();
    await expect(page.locator('.shared-file-content pre')).toHaveText(plain);
    await closeViewer(page, '新 笔记.txt');
  }
  for (const [name, bytes] of files.slice(3)) {
    await body(reader).getByRole('button', { name:new RegExp('Open attachment .*' + name) }).click();
    const viewer = reader.getByRole('dialog', { name, exact:true });
    await expect(viewer.getByText(name.endsWith('.zip') ? /open it in an app/i : /could not be previewed/i)).toBeVisible();
    const [download] = await Promise.all([reader.waitForEvent('download'), viewer.getByRole('button', { name:'Download attachment ' + name }).click()]);
    assert.deepEqual(readFileSync(await download.path()), bytes);
    await closeViewer(reader, name);
  }
  await reader.reload();
  await reader.getByRole('checkbox').check(); await reader.getByRole('button', { name:'Join session',exact:true }).click();
  await service.stop(); await service.start();
  await expect(reader.getByText('Saved to server', { exact:true })).toBeVisible();
  await body(reader).getByRole('button', { name:'Open attachment 资料/年 报.pdf' }).click();
  await expect.poll(() => color(reader)).toBe('255,0,0');
  await closeViewer(reader, '年 报.pdf');
  await expect(body(reader).getByRole('button',{ name:'Choose file to share' })).toHaveCount(0);
  await reader.getByRole('button',{name:'Shared attachments',exact:true}).click();
  const panel = reader.getByRole('dialog',{name:'Shared attachments',exact:true});
  await expect(panel.locator('input[type=file]')).toHaveCount(0);
  await panel.getByRole('button',{ name:'Open attachment 资料/年 报.pdf' }).click();
  await expect.poll(() => color(reader)).toBe('255,0,0');
  await closeViewer(reader, '年 报.pdf');
  await expect(panel.getByRole('button',{ name:'Open attachment 资料/年 报.pdf' })).toBeFocused();
});
test('raster image data shows for owners and guests, and no other format can take its place', { timeout: 90000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-embedded-images-'));
  const service = await serverProcess('remote', root); await service.start();
  const browser = await chromium.launch(), second = await webkit.launch();
  t.after(async () => { await browser.close(); await second.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  const owner = await browser.newPage(), reader = await second.newPage();
  const png = 'data:image/png;base64,' + readFileSync('tests/fixtures/assets/中文 图标.png', 'base64');
  const svg = 'data:image/svg+xml;base64,' + Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="48" height="24"/>').toString('base64');
  const links = await openCopy(owner, service, 'remote', service.origin, { documentFile: `![Synthetic raster](${png})\n\n`
    + `<picture><source srcset="${svg}"><img src="${png}" alt="Synthetic picture"></picture>\n\n![Synthetic vector](${svg})` });
  await enter(reader, links.read);
  for (const page of [owner, reader]) {
    const body = page.locator('.shared-workspace .markdown-body');
    // The raster is 32 pixels wide. The vector would be 48.
    await expect.poll(() => body.locator('img').evaluateAll(images => images.map(img => img.naturalWidth))).toEqual([32, 32]);
    await expect(body.getByRole('status')).toHaveText('Synthetic vector — Image data is damaged or its format is not supported.');
    // The source shows a short name in place of the data.
    await expect(content(page).locator('.cm-line').first()).toHaveText('![Synthetic raster](base64 PNG · 1 KB)');
  }
  // So does the box with the text that an AI request sends.
  await content(owner).locator('.cm-line').first().click();
  await owner.locator('.shared-workspace').getByRole('button', { name: 'AI rewrite', exact: true }).click();
  await expect(owner.locator('.shared-ai-source')).toHaveText('![Synthetic raster](base64 PNG · 1 KB)');
});

test('HTML gives a shared picture its size', { timeout: 60000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-picture-size-'));
  const service = await serverProcess('remote', root); await service.start();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await service.stop(); rmSync(root, { recursive: true, force: true }); });
  const owner = await browser.newPage(), reader = await browser.newPage();
  const links = await openCopy(owner, service, 'remote', service.origin, {
    attachment: { name: 'Synthetic.png', mimeType: 'image/png', buffer: readFileSync('tests/fixtures/assets/中文 图标.png') },
  });
  await enter(reader, links.read);
  const [, path] = /!\[[^\]]*\]\(<?([^)>]+)/.exec(await source(owner));
  await content(owner).locator('.cm-line').last().click();
  await owner.keyboard.press('ControlOrMeta+End');
  await owner.keyboard.insertText(`\n\n<img src="${path}" alt="Synthetic size" width="16">\n`);
  for (const page of [owner, reader]) {
    await expect.poll(() => page.locator('.shared-workspace .markdown-body').getByAltText('Synthetic size').evaluate(img => [img.naturalWidth, img.width, img.height])).toEqual([32, 16, 16]);
  }
});

test('system clipboard images paste at the saved caret for owners and invited writers', { timeout: 100000 }, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-system-paste-'));
  const service = await serverProcess('remote', root); await service.start();
  const browser = await chromium.launch();
  t.after(async () => { await browser.close(); await service.stop(); rmSync(root, { recursive:true, force:true }); });
  const owner = await browser.newPage(), writer = await browser.newPage(), reader = await browser.newPage();
  const uploads = [];
  for (const page of [owner,writer,reader]) page.on('websocket', ws => ws.on('framesent', ({payload}) => {
    if (JSON.parse(String(payload)).type === 'attachment-put') uploads.push(page);
  }));
  const draft = '# Synthetic clipboard\n\nFirst paragraph.\n\nSecond paragraph.';
  const links = await openCopy(owner, service, 'remote', service.origin, { documentFile:draft });
  await enter(writer, links.edit); await enter(reader, links.read);
  const png = [...readFileSync('tests/fixtures/assets/中文 图标.png')];
  const paste = (page, line) => pasteClipboardPng(page, content(page).locator('.cm-line').filter({ hasText:line }), png);
  const confirm = page => page.getByRole('alertdialog',{ name:'Share clipboard images?' });
  await paste(writer,'First paragraph.');
  await expect(confirm(writer)).toBeVisible();
  await capture(writer, 'synthetic-shared-paste-confirmation');
  await confirm(writer).getByRole('button',{name:'Cancel'}).click();
  assert.equal(await source(reader),draft);
  assert.equal(uploads.length, 0);
  // A broken second image must not leave a reference to the first one in the document.
  await content(writer).evaluate((editor, bytes) => {
    const files = new DataTransfer();
    files.items.add(new File([new Uint8Array(bytes)], 'Synthetic.png', { type:'image/png' }));
    files.items.add(new File(['Synthetic invalid raster'], 'Broken.png', { type:'image/png' }));
    editor.dispatchEvent(new ClipboardEvent('paste', { clipboardData:files, bubbles:true, cancelable:true }));
  }, png);
  await confirm(writer).getByRole('button', { name:'Share images' }).click();
  await expect(writer.getByText('Invalid image data.', { exact:true })).toBeVisible();
  assert.equal(await source(reader), draft);
  assert.equal(uploads.length, 0);
  await paste(writer,'First paragraph.');
  await expect(confirm(writer)).toBeVisible();
  await content(owner).locator('.cm-line').last().click(); await owner.keyboard.press('End'); await owner.keyboard.insertText(' Concurrent owner edit.');
  await confirm(writer).getByRole('button',{name:'Share images'}).click();
  const pictures = p => p.locator('.shared-workspace .markdown-body .shared-file-preview img');
  for (const page of [reader, owner, writer]) {
    await expect.poll(()=>pictures(page).first().evaluate(img=>img.naturalWidth)).toBeGreaterThan(0);
    const md=await source(page); assert.ok(md.indexOf('![')>md.indexOf('First paragraph.') && md.indexOf('![')<md.indexOf('Second paragraph.'));
    assert.ok(md.includes('Concurrent owner edit.'));
  }
  await paste(owner,'Second paragraph.');
  await confirm(owner).getByRole('button',{name:'Share images'}).click();
  await expect.poll(()=>pictures(reader).evaluateAll(images=>images.filter(img=>img.naturalWidth>0).length)).toBe(2);
  const saved=await source(reader);
  await paste(reader,'First paragraph.');
  await expect(confirm(reader)).toHaveCount(0);
  assert.equal(await source(writer),saved); assert.deepEqual(uploads.map(p=>p===writer?'writer':p===owner?'owner':'reader'),['writer','owner']);
  await content(writer).focus();
  await writer.keyboard.press('ControlOrMeta+z');
  await expect.poll(() => pictures(reader).count()).toBe(1);
  assert.ok((await source(reader)).includes('Concurrent owner edit.'));

  const deniedInsert = await browser.newPage();
  await deniedInsert.routeWebSocket('**/sync', route => {
    const upstream = route.connectToServer();
    route.onMessage(data => {
      const message = JSON.parse(String(data));
      if (message.type === 'replace-range') {
        route.send(JSON.stringify({ type:'replace-result', request:message.request, error:'history-limit' }));
      } else upstream.send(data);
    });
  });
  await enter(deniedInsert, links.edit);
  const original = await source(reader);
  await paste(deniedInsert, 'First paragraph.');
  await confirm(deniedInsert).getByRole('button', { name:'Share images' }).click();
  await expect(deniedInsert.getByRole('status').filter({ hasText:/history/i })).toBeVisible();
  assert.equal(await source(deniedInsert), original);
  assert.equal(await source(reader), original);
});

test('a room created by the v0.18.0 package retains its attachments when clients and service upgrade', {
  skip: !process.env.PROSEMAP_TEST_ATTACHMENT_SERVER_018, timeout: 90000,
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-018-room-'));
  const currentRoot = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-current-ui-'));
  const room = await serverProcess('remote', root), current = await serverProcess('remote', currentRoot);
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close(); await room.stop(); await current.stop();
    rmSync(root, { recursive:true, force:true }); rmSync(currentRoot, { recursive:true, force:true });
  });
  await room.start(process.env.PROSEMAP_TEST_ATTACHMENT_SERVER_018); await current.start();
  const owner = await browser.newPage(), reader = await browser.newPage();
  const links = await openCopy(owner, room, 'remote', room.origin, {
    attachment: { name:'Synthetic.png', mimeType:'image/png', buffer:readFileSync('tests/fixtures/assets/中文 图标.png') },
  });
  const loaded = () => reader.locator('.shared-workspace .markdown-body img').first().evaluate(el => el.naturalWidth);
  await joinInApp(reader, current.origin, links.read);
  await expect.poll(loaded).toBeGreaterThan(0);
  await room.stop();
  await expect(reader.getByText('Disconnected · Reconnecting…', { exact:true })).toBeVisible();
  await room.start();
  await expect(reader.getByText('Saved to server', { exact:true })).toBeVisible();
  await expect.poll(loaded).toBeGreaterThan(0);
  await reader.getByRole('button', { name:'Open attachment fixtures/only-local.png' }).click();
  await expect(reader.getByRole('dialog', { name:'only-local.png', exact:true }).getByRole('img')).toBeVisible();
});

test('a current client joining the v0.17.1 package explains unavailable attachments and can still write', {
  skip: !process.env.PROSEMAP_TEST_ATTACHMENT_SERVER_017, timeout: 90000,
}, async t => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-017-room-'));
  const currentRoot = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-current-ui-'));
  const old = await serverProcess('remote', root), current = await serverProcess('remote', currentRoot);
  const browser = await chromium.launch();
  t.after(async () => {
    await browser.close(); await old.stop(); await current.stop();
    rmSync(root, { recursive:true, force:true }); rmSync(currentRoot, { recursive:true, force:true });
  });
  await old.start(process.env.PROSEMAP_TEST_ATTACHMENT_SERVER_017); await current.start();
  const owner = await browser.newPage(), writer = await browser.newPage();
  const links = await openCopy(owner, old, 'remote', current.origin, { documentFile:'Synthetic paragraph.\n\n![Synthetic](images/example.png)' });
  await joinInApp(writer, current.origin, links.edit);
  await expect(writer.locator('.shared-file-missing')).toContainText('This service version does not support attachments.');
  await expect(writer.getByRole('button', { name:'Export ZIP', exact:true })).toBeDisabled();
  await expect(writer.getByRole('button', { name:'Export .md', exact:true })).toBeEnabled();
  await expect(writer.getByRole('button', { name:'Shared attachments', exact:true })).toHaveCount(0);
  await expect(writer.getByRole('button', { name:'Choose file to share' })).toHaveCount(0);
  await content(writer).locator('.cm-line').first().click(); await writer.keyboard.insertText('Legacy compatible');
  await expect.poll(() => source(owner)).toContain('Legacy compatible');
});
