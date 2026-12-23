// Run on the target OS. All documents, invitations, keys and certificates are disposable.
import assert from 'node:assert/strict';
import { unzipSync } from 'fflate';
import { execFileSync, spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { once } from 'node:events';
import { chmod, mkdtemp, mkdir, readFile, readdir, rm, stat, writeFile } from 'node:fs/promises';
import http from 'node:http';
import https from 'node:https';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium, expect } from '@playwright/test';
import { pasteClipboardPng } from '../tests/clipboard-image.mjs';
import { shareAction } from '../tests/share-menu.mjs';
import WebSocket from 'ws';

const windows = process.platform === 'win32';
const platform = windows ? 'windows-x64' : 'linux-x64';
const version = (await readFile(new URL('../collaboration/VERSION', import.meta.url), 'utf8')).trim();
const filename = 'ProseMap-Server-' + (windows ? 'Windows' : 'Linux') + '-x64-v' + version + (windows ? '.zip' : '.tar.gz');
const archive = resolve('artifacts/server', filename);
const manifest = await readFile(resolve('artifacts/server', 'SHA256SUMS-server-' + platform + '.txt'), 'utf8');
assert.equal(manifest.trim(), createHash('sha256').update(await readFile(archive)).digest('hex') + '  ' + filename);
const previousVersion = '0.17.1';
const previousArchive = resolve('artifacts/server-baseline', filename.replace('-v' + version, '-v' + previousVersion));
const previousSha = windows ? '0ab20f2e1fcb1060269ea23e5d0b1362f7365bb0a38367f64f0d522804a43bc5'
  : '7c69c9ea9e6264c5ef5f5c424af3d128ca13919f973121b483fdea9e297f361e';
assert.equal(createHash('sha256').update(await readFile(previousArchive)).digest('hex'), previousSha);
const tmp = await mkdtemp(join(tmpdir(), 'ProseMap synthetic 合成 '));
const syntheticHome = join(tmp, 'synthetic account');
const data = join(syntheticHome, '.prosemap', 'collaboration', 'remote');
let active, browser;

async function extract(folder, file = archive, release = version) {
  const dest = join(tmp, folder);
  await mkdir(dest);
  if (windows) {
    // Use Windows PowerShell's inbox modules even when the runner starts Node from PowerShell 7.
    const psHome = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0');
    execFileSync(join(psHome, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      'Expand-Archive -LiteralPath $env:PROSEMAP_TEST_ZIP -DestinationPath $env:PROSEMAP_TEST_DEST -ErrorAction Stop'], {
      env: { ...process.env, PSModulePath: join(psHome, 'Modules'), PROSEMAP_TEST_ZIP: file, PROSEMAP_TEST_DEST: dest },
    });
  } else {
    execFileSync('tar', ['-xf', file, '-C', dest]);
  }
  const pack = join(dest, 'ProseMap-Server-v' + release);
  const node = join(pack, 'runtime', windows ? 'node.exe' : 'node');
  assert.equal(execFileSync(node, ['-p', 'process.version+" "+process.platform+" "+process.arch'], { encoding: 'utf8' }).trim(),
    'v22.23.5 ' + process.platform + ' x64');
  assert.deepEqual(JSON.parse(await readFile(join(pack, 'server.json'))), { publicUrl: 'http://127.0.0.1:8787' });
  assert.ok((await stat(join(pack, 'licenses/Node-LICENSE.txt'))).size > 10000);
  return pack;
}

async function freePort() {
  const listener = createServer().listen(0, '127.0.0.1');
  await once(listener, 'listening');
  const { port } = listener.address();
  await new Promise(resolve => listener.close(resolve));
  return port;
}

async function start(pack, config, defaultData = false) {
  const configPath = join(pack, 'server.json');
  if (config) await writeFile(configPath, JSON.stringify(config));
  else config = JSON.parse(await readFile(configPath, 'utf8'));
  const env = { ...process.env, HOME: syntheticHome, USERPROFILE: syntheticHome };
  if (defaultData) delete env.PROSEMAP_DATA_DIR;
  else env.PROSEMAP_DATA_DIR = data;
  const child = windows
    ? spawn(process.env.ComSpec, ['/d', '/c', 'start-server.cmd'], { cwd: pack, env })
    : spawn(join(pack, 'start-server.sh'), [], { cwd: tmp, env });
  let output = '';
  child.stdout.on('data', part => { output += part; });
  child.stderr.on('data', part => { output += part; });
  active = child;
  await expect.poll(() => {
    if (child.exitCode !== null) throw new Error('Launcher stopped: ' + output);
    return output.includes('service ready at ' + config.publicUrl);
  }, { timeout: 30000 }).toBe(true);
}

async function stop() {
  if (!active || active.exitCode !== null || active.signalCode) return;
  const closed = once(active, 'exit');
  if (windows) execFileSync('taskkill', ['/pid', String(active.pid), '/t', '/f'], { stdio: 'ignore' });
  else active.kill('SIGTERM');
  await closed;
  active = undefined;
}

async function probe(url, options) {
  const ws = new WebSocket(url, { handshakeTimeout: 8000, ...options });
  try {
    await once(ws, 'open');
    const message = once(ws, 'message');
    ws.send(JSON.stringify({ type: 'probe' }));
    const [raw] = await message;
    const service = JSON.parse(raw.toString());
    assert.equal(service.service, 'prosemap-collaboration');
    assert.equal(service.type, 'service');
    assert.equal(service.protocol, 1);
    assert.equal(service.mode, 'remote');
    assert.equal(service.maxTextBytes, 10 * 1024 * 1024);
    assert.equal(service.attachments, true);
  } finally { ws.close(); }
}

async function status(url, options) {
  return new Promise((resolve, reject) => {
    (url.startsWith('https:') ? https : http).get(url, options, res => {
      res.resume(); resolve(res.statusCode);
    }).on('error', reject);
  });
}

const editor = page => page.locator('.shared-workspace .cm-content');
const markdown = page => editor(page).evaluate(el => el.cmTile.root.view.state.doc.toString());
async function joinEditor(page, invitation, displayName) {
  await page.goto(invitation);
  if (displayName) await page.getByLabel('Display name (optional)').fill(displayName);
  await expect(page.getByRole('button', { name: 'Join session', exact: true })).toBeDisabled();
  await page.getByRole('checkbox', { name: /HTTP sends the document/ }).check();
  await page.getByRole('button', { name: 'Join session', exact: true }).click();
  await expect(editor(page)).toBeVisible();
}
async function typeAtEnd(page, text) {
  await editor(page).focus();
  await page.keyboard.press('Control+End');
  await page.keyboard.insertText(text);
}

async function share(owner, origin, key, body, displayName) {
  await owner.goto(origin);
  await owner.getByRole('button', { name: 'Settings', exact: true }).click();
  // The baseline opens its server list from a button in Settings; current builds have a Sharing tab.
  const sharingTab = owner.getByRole('tab', { name: 'Sharing', exact: true });
  const configure = owner.getByRole('button', { name: 'Configure remote servers' });
  await expect(sharingTab.or(configure).first()).toBeVisible();
  const tabbed = await sharingTab.count() > 0;
  await (tabbed ? sharingTab : configure).click();
  const settings = tabbed ? owner.getByRole('tabpanel', { name: 'Sharing', exact: true })
    : owner.getByRole('dialog', { name: 'Remote collaboration servers' });
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(origin);
  await expect(settings.getByText('ProseMap service online')).toBeVisible();
  await settings.getByRole('button', { name: 'Save as default server' }).click();
  await owner.getByRole('button', { name: tabbed ? 'Close settings' : 'Close model settings' }).click();
  await owner.locator('.cm-content').fill(body);
  // The v0.17.1 baseline shows Share this document as a button; current builds keep it in the Share menu.
  const shareMenu = owner.locator('.share-menu .header-menu-trigger');
  const shareButton = owner.getByRole('button', { name: 'Share this document' });
  await expect(shareMenu.or(shareButton).first()).toBeVisible();
  if (await shareMenu.count()) await shareAction(owner, 'Share this document');
  else await shareButton.click();
  await owner.getByLabel('Creation key').fill(key);
  if (displayName) await owner.getByLabel('Display name (optional)').fill(displayName);
  await expect(owner.getByRole('button', { name: 'Create shared copy' })).toBeDisabled();
  await owner.getByRole('checkbox', { name: /HTTP sends the document/ }).check();
  await owner.getByRole('button', { name: 'Create shared copy' }).click();
  await owner.getByRole('button', { name: 'Manage invitations' }).click();
  await owner.getByRole('button', { name: 'Create edit invitation' }).click();
  const edit = await owner.getByRole('textbox', { name: 'Edit invitation', exact: true }).inputValue();
  await owner.getByRole('button', { name: 'Create view invitation' }).click();
  const read = await owner.getByRole('textbox', { name: 'View invitation', exact: true }).inputValue();
  for (const link of [edit, read]) assert.equal(new URL(link).origin, origin);
  await owner.getByRole('button', { name: 'Close', exact: true }).click();
  return { edit, read };
}

async function verifyListener(host, port) {
  let listeners;
  if (windows) {
    const table = execFileSync('netstat.exe', ['-ano'], { encoding: 'utf8' });
    listeners = table.split(/\r?\n/).map(line => line.trim().split(/\s+/))
      .filter(([protocol, local, , state]) => protocol === 'TCP' && local.endsWith(':' + port) && state === 'LISTENING')
      .map(([, local]) => local.slice(0, local.lastIndexOf(':')));
  } else {
    const tables = await Promise.all(['tcp', 'tcp6'].map(name => readFile('/proc/net/' + name, 'utf8')));
    listeners = tables.flatMap(table => table.trim().split('\n').slice(1))
      .map(line => line.trim().split(/\s+/))
      .filter(([, local, , state]) => state === '0A' && parseInt(local.split(':')[1], 16) === port)
      .map(([, local]) => Buffer.from(local.split(':')[0], 'hex').reverse().join('.'));
  }
  assert.deepEqual(listeners, [host], 'Only the configured IPv4 interface may listen on the test port');
}

try {
  const previous = await extract('previous release', previousArchive, previousVersion);
  const first = await extract('first install');
  const upgraded = await extract('second install');
  const port = await freePort();
  const local = 'http://127.0.0.1:' + port;
  const origin = 'http://203.0.113.10:8787';
  const advertisedHost = new URL(origin).host;
  const config = { publicUrl: origin, listenHost: '192.168.1.100', listenPort: 8787, trustedHttp: true };
  const privateAddress = 'http://' + config.listenHost + ':' + config.listenPort;
  // Route the documentation address inside Chromium to the synthetic interface only.
  const browserOptions = {
    proxy: { server: privateAddress, bypass: new URL(origin).hostname },
    args: ['--host-resolver-rules=MAP ' + advertisedHost + ' ' + new URL(privateAddress).host + ', EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
  };
  const packagedNode = join(first, 'runtime', windows ? 'node.exe' : 'node');
  const openDirectory = join(tmp, 'synthetic broad access');
  await mkdir(syntheticHome);
  await mkdir(openDirectory);
  if (windows) execFileSync('icacls', [openDirectory, '/grant', '*S-1-1-0:(OI)(CI)RX'], { stdio: 'ignore' });
  else await chmod(openDirectory, 0o755);
  const outsideEnv = { ...process.env, HOME: syntheticHome, USERPROFILE: syntheticHome };
  delete outsideEnv.PROSEMAP_DATA_DIR;
  for (const invalid of [{ publicUrl: 'http://example.org:8787' }, { ...config, trustedHttp: false },
    { publicUrl: origin, trustedHttp: true }, { ...config, listenHost: '0.0.0.0' },
    { ...config, dataDir: first }, { ...config, dataDir: openDirectory }]) {
    const path = join(tmp, 'invalid config.json');
    await writeFile(path, JSON.stringify(invalid));
    assert.throws(() => execFileSync(packagedNode, [join(first, 'app/server.mjs'), '--config', path], { timeout: 15000, stdio: 'pipe', env: outsideEnv }),
      error => error.status === 1);
  }
  assert.deepEqual(await readdir(openDirectory), []);
  await assert.rejects(stat(data), { code: 'ENOENT' });
  const defaultOrigin = 'http://127.0.0.1:8787';
  await start(previous, undefined, true);
  const key = (await readFile(join(data, 'create.key'), 'utf8')).trim();
  const keyTime = (await stat(join(data, 'create.key'))).mtimeMs;
  browser = await chromium.launch();
  const priorOwner = await browser.newPage();
  const priorLinks = await share(priorOwner, defaultOrigin, key, '# Synthetic v0.17.1 document');
  await typeAtEnd(priorOwner, ' Saved before upgrade.');
  await expect(priorOwner.getByText('Saved to server', { exact: true })).toBeVisible();
  const priorText = await markdown(priorOwner);
  assert.ok(priorText.includes('Saved before upgrade.'));
  await browser.close();
  browser = undefined;
  await stop();

  await start(first, undefined, true);
  await verifyListener('127.0.0.1', 8787);
  assert.equal(await status(defaultOrigin), 200);
  await probe('ws://127.0.0.1:8787/sync');
  assert.ok((await readFile(join(data, 'create.key'), 'utf8')).trim() === key, 'The previous creation key must survive upgrade');
  assert.equal((await stat(join(data, 'create.key'))).mtimeMs, keyTime);
  browser = await chromium.launch();
  const writer = await browser.newPage(), reader = await browser.newPage();
  await joinEditor(writer, priorLinks.edit);
  await joinEditor(reader, priorLinks.read);
  await expect(editor(writer)).toHaveAttribute('aria-readonly', 'false');
  await expect(editor(reader)).toHaveAttribute('aria-readonly', 'true');
  await expect.poll(() => markdown(reader)).toBe(priorText);
  await typeAtEnd(writer, ' Saved after upgrade.');
  await expect.poll(() => markdown(reader)).toBe(priorText + ' Saved after upgrade.');
  const pdf = Buffer.from('%PDF-1.4\n% Synthetic archive upgrade fixture\n%%EOF');
  await writer.getByRole('button', { name: 'Shared attachments', exact: true }).click();
  await writer.getByLabel('Add a file and append its Markdown link').setInputFiles({
    name: 'Synthetic upgrade.pdf', mimeType: 'application/pdf', buffer: pdf
  });
  await expect.poll(() => markdown(reader)).toContain('Synthetic%20upgrade.pdf');
  await reader.getByRole('button', { name: 'Shared attachments', exact: true }).click();
  const attachments = reader.getByRole('dialog', { name: 'Shared attachments' });
  await expect(attachments.locator('input[type=file]')).toHaveCount(0);
  const download = reader.waitForEvent('download');
  await attachments.getByRole('button', { name: /^Download attachment .*Synthetic upgrade\.pdf/ }).click();
  assert.deepEqual(await readFile(await (await download).path()), pdf);
  for (const page of [writer, reader]) {
    await page.getByRole('dialog', { name: 'Shared attachments' }).getByRole('button', { name: 'Close', exact: true }).click();
  }
  const png = await readFile(new URL('../tests/fixtures/assets/中文 图标.png', import.meta.url));
  await pasteClipboardPng(writer, editor(writer).locator('.cm-line').first(), png);
  await writer.getByRole('alertdialog', { name: 'Share clipboard images?' }).getByRole('button', { name: 'Share images' }).click();
  const picture = reader.locator('.shared-workspace .markdown-body .shared-file-preview img');
  await expect.poll(() => picture.evaluate(img => img.naturalWidth)).toBeGreaterThan(0);
  await reader.getByRole('button', { name: 'Shared attachments', exact: true }).click();
  const originalImage = reader.waitForEvent('download');
  await attachments.getByRole('button', { name: /^Download attachment .*\.png$/i }).click();
  const storedPng = await readFile(await (await originalImage).path());
  await attachments.getByRole('button', { name: 'Close', exact: true }).click();
  const zipDownload = reader.waitForEvent('download');
  await reader.getByRole('button', { name: 'Export ZIP', exact: true }).click();
  const files = unzipSync(new Uint8Array(await readFile(await (await zipDownload).path())));
  const names = Object.keys(files);
  assert.equal(names.length, 3);
  const exported = Buffer.from(files[names.find(name => /^[^/]+\.md$/.test(name))]).toString('utf8');
  assert.equal(exported, await markdown(reader));
  for (const [extension, bytes] of [['.pdf', pdf], ['.png', storedPng]]) {
    const path = names.find(name => name.startsWith('attachments/') && name.endsWith(extension));
    assert.ok(path && exported.includes(path.split('/').map(encodeURIComponent).join('/')));
    assert.deepEqual(Buffer.from(files[path]), bytes);
  }
  await browser.close();
  browser = undefined;
  await stop();
  console.log('PASS previous archive upgrade: original SQLite text, creation key, edit and read invitations, and read-only download of a new attachment.');

  await start(first, config);
  await verifyListener(config.listenHost, config.listenPort);
  await assert.rejects(status(defaultOrigin), { code: 'ECONNREFUSED' });
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  if (!windows) {
    for (const item of [data, join(data, 'create.key'), join(data, 'rooms.sqlite')]) assert.equal((await stat(item)).mode & 0o077, 0);
  }
  assert.equal(await status(privateAddress), 404);
  const publicHeaders = { headers: { host: advertisedHost } };
  assert.equal(await status(privateAddress, publicHeaders), 200);
  await probe(privateAddress.replace('http:', 'ws:') + '/sync', publicHeaders);
  browser = await chromium.launch(browserOptions);
  const owner = await browser.newPage(), guest = await browser.newPage();
  const { edit: invitation } = await share(owner, origin, key, '# Synthetic package check\n\nShared synthetic paragraph.', 'Synthetic Author');
  assert.equal(await owner.evaluate(() => window.isSecureContext), false);
  await joinEditor(guest, invitation, 'Synthetic Guest');
  await expect(owner.getByText('2 online', { exact: true })).toBeVisible();
  await Promise.all([typeAtEnd(owner, ' Synthetic author edit.'), typeAtEnd(guest, ' 合成来宾编辑。')]);
  for (const page of [owner, guest]) {
    const preview = page.locator('.shared-workspace .markdown-body');
    await expect(preview).toContainText('Synthetic author edit.');
    await expect(preview).toContainText('合成来宾编辑。');
    await expect(page.getByText('Saved to server', { exact: true })).toBeVisible();
  }
  const saved = await markdown(owner);
  assert.ok(saved.includes('Shared synthetic paragraph.'));
  await expect.poll(() => markdown(guest)).toBe(saved);
  await browser.close();
  browser = undefined;
  await stop();
  await start(upgraded, config);
  assert.ok((await readFile(join(data, 'create.key'), 'utf8')).trim() === key, 'Creation key changed across restart');
  assert.equal((await stat(join(data, 'create.key'))).mtimeMs, keyTime);
  browser = await chromium.launch(browserOptions);
  const restored = await browser.newPage();
  await joinEditor(restored, invitation);
  await expect.poll(() => markdown(restored)).toBe(saved);
  await browser.close();
  browser = undefined;
  await stop();
  console.log('PASS advertised http://203.0.113.10:8787 invitation, OS listener only on 192.168.1.100:8787, HTTP consent, two writers and restart.');

  const certFile = join(tmp, 'synthetic cert.pem'), keyFile = join(tmp, 'synthetic key.pem');
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-days', '1', '-subj', '/CN=localhost',
    '-addext', 'subjectAltName=IP:127.0.0.1', '-keyout', 'synthetic key.pem', '-out', 'synthetic cert.pem'], { cwd: tmp, stdio: 'ignore' });
  const ca = await readFile(certFile);
  await start(upgraded, { publicUrl: 'https://127.0.0.1:' + port, certFile, keyFile });
  assert.equal(await status('https://127.0.0.1:' + port, { ca }), 200);
  await probe('wss://127.0.0.1:' + port + '/sync', { ca });
  await stop();
  await start(upgraded, { publicUrl: 'https://collab.example.org', listenPort: port });
  const headers = { host: 'collab.example.org', 'x-forwarded-proto': 'https' };
  assert.equal(await status(local, { headers }), 200);
  assert.equal(await status(local, { headers: { host: 'collab.example.org' } }), 404);
  await probe('ws://127.0.0.1:' + port + '/sync', { headers });
  console.log('PASS direct HTTPS/WSS and loopback HTTPS reverse-proxy upstream.');
} catch (error) {
  // Invitations and creation keys from failed assertions are ephemeral and private to this test.
  console.error(String(error.message).replace(/[A-Za-z0-9_-]{43,}/g, '[redacted]'));
  process.exitCode = 1;
} finally {
  await browser?.close();
  await stop();
  await rm(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 300 });
}
