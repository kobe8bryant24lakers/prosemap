// Run on the target OS. All documents, invitations, keys and certificates are disposable.
import assert from 'node:assert/strict';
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
import WebSocket from 'ws';

const windows = process.platform === 'win32';
const platform = windows ? 'windows-x64' : 'linux-x64';
const version = JSON.parse(await readFile(new URL('../package.json', import.meta.url))).version;
const filename = 'ProseMap-Server-' + (windows ? 'Windows' : 'Linux') + '-x64-v' + version + (windows ? '.zip' : '.tar.gz');
const archive = resolve('artifacts/server', filename);
const manifest = await readFile(resolve('artifacts/server', 'SHA256SUMS-server-' + platform + '.txt'), 'utf8');
assert.equal(manifest.trim(), createHash('sha256').update(await readFile(archive)).digest('hex') + '  ' + filename);
const tmp = await mkdtemp(join(tmpdir(), 'ProseMap synthetic 合成 '));
const syntheticHome = join(tmp, 'synthetic account');
const data = join(syntheticHome, '.prosemap', 'collaboration', 'remote');
let active, browser;

async function extract(folder) {
  const dest = join(tmp, folder);
  await mkdir(dest);
  if (windows) {
    // Use Windows PowerShell's inbox modules even when the runner starts Node from PowerShell 7.
    const psHome = join(process.env.SystemRoot, 'System32', 'WindowsPowerShell', 'v1.0');
    execFileSync(join(psHome, 'powershell.exe'), ['-NoLogo', '-NoProfile', '-NonInteractive', '-Command',
      'Expand-Archive -LiteralPath $env:PROSEMAP_TEST_ZIP -DestinationPath $env:PROSEMAP_TEST_DEST -ErrorAction Stop'], {
      env: { ...process.env, PSModulePath: join(psHome, 'Modules'), PROSEMAP_TEST_ZIP: archive, PROSEMAP_TEST_DEST: dest },
    });
  } else {
    execFileSync('tar', ['-xf', archive, '-C', dest]);
  }
  const pack = join(dest, 'ProseMap-Server-v' + version);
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
  await writeFile(join(pack, 'server.json'), JSON.stringify(config));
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
    assert.deepEqual(JSON.parse(raw.toString()), { type: 'service', service: 'prosemap-collaboration', protocol: 1, mode: 'remote' });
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
async function joinEditor(page, invitation) {
  await page.goto(invitation);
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

try {
  const first = await extract('first install');
  const upgraded = await extract('second install');
  const port = await freePort();
  const local = 'http://127.0.0.1:' + port;
  const origin = 'http://203.0.113.10:8787';
  const advertisedHost = new URL(origin).host;
  const config = { publicUrl: origin, listenHost: '127.0.0.1', listenPort: port, trustedHttp: true };
  // Route the documentation address inside Chromium only. All test sockets terminate on loopback.
  const browserOptions = {
    proxy: { server: local, bypass: new URL(origin).hostname },
    args: ['--host-resolver-rules=MAP ' + advertisedHost + ' 127.0.0.1:' + port + ', EXCLUDE 127.0.0.1, MAP * ~NOTFOUND'],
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
  await start(first, { publicUrl: local }, true);
  assert.equal(await status(local), 200);
  await stop();
  await start(first, config);
  const key = (await readFile(join(data, 'create.key'), 'utf8')).trim();
  const keyTime = (await stat(join(data, 'create.key'))).mtimeMs;
  assert.match(key, /^[A-Za-z0-9_-]{43}$/);
  if (!windows) {
    for (const item of [data, join(data, 'create.key'), join(data, 'rooms.sqlite')]) assert.equal((await stat(item)).mode & 0o077, 0);
  }
  assert.equal(await status(local), 404);
  const publicHeaders = { headers: { host: advertisedHost } };
  assert.equal(await status(local, publicHeaders), 200);
  await probe(local.replace('http:', 'ws:') + '/sync', publicHeaders);
  browser = await chromium.launch(browserOptions);
  const owner = await browser.newPage(), guest = await browser.newPage();
  await owner.goto(origin);
  assert.equal(await owner.evaluate(() => window.isSecureContext), false);
  await owner.getByRole('button', { name: 'Settings', exact: true }).click();
  await owner.getByRole('button', { name: 'Configure remote servers' }).click();
  const settings = owner.getByRole('dialog', { name: 'Remote collaboration servers' });
  await settings.getByLabel('Service address (HTTP or HTTPS)').fill(origin);
  await expect(settings.getByText('ProseMap service online')).toBeVisible();
  await settings.getByRole('button', { name: 'Save as default server' }).click();
  await owner.getByRole('button', { name: 'Close model settings' }).click();
  await owner.locator('.cm-content').fill('# Synthetic package check\n\nShared synthetic paragraph.');
  await owner.getByRole('button', { name: 'Share this document' }).click();
  await owner.getByLabel('Creation key').fill(key);
  await expect(owner.getByRole('button', { name: 'Create shared copy' })).toBeDisabled();
  await owner.getByRole('checkbox', { name: /HTTP sends the document/ }).check();
  await owner.getByRole('button', { name: 'Create shared copy' }).click();
  await owner.getByRole('button', { name: 'Manage invitations' }).click();
  await owner.getByRole('button', { name: 'Create edit invitation' }).click();
  const invitation = await owner.getByRole('textbox', { name: 'Edit invitation', exact: true }).inputValue();
  assert.equal(new URL(invitation).origin, origin);
  await owner.getByRole('button', { name: 'Close', exact: true }).click();
  await joinEditor(guest, invitation);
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
  console.log('PASS extracted launcher, external HTTP invitation over private listener, consent, two writers and persisted edits after replacement.');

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
