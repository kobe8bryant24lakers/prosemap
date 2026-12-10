// Native WebView2 and a separate Chromium guest on a disposable Windows runner.
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtemp, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { setTimeout as delay } from 'node:timers/promises';
import { chromium, expect } from '@playwright/test';
import { shareAction } from '../tests/share-menu.mjs';
if (process.platform !== 'win32' || process.env.PROSEMAP_RUNNER_ENVIRONMENT !== 'github-hosted') {
  throw new Error('Use a disposable Windows runner with a synthetic adapter');
}
const exe = resolve(process.argv[2]), address = process.argv[3];
const directory = await mkdtemp(join(tmpdir(), 'ProseMap synthetic WebView '));
const source = join(directory, 'Synthetic LAN.md');
await writeFile(source, '# Synthetic Windows LAN\n\nSynthetic owner text.\n');
let native, devtools, guests;
async function launch() {
  const reservation = createServer().listen(0,'127.0.0.1');
  await once(reservation, 'listening');
  const port = reservation.address().port;
  await new Promise(done => reservation.close(done));
  native = spawn(exe, [source], {env: {...process.env, WEBVIEW2_USER_DATA_FOLDER:join(directory,'webview'),
    WEBVIEW2_ADDITIONAL_BROWSER_ARGUMENTS:'--remote-debugging-port=' + port + ' --remote-debugging-address=127.0.0.1 --no-proxy-server'}});
  const endpoint = 'http://127.0.0.1:' + port;
  await expect.poll(async () => {
    assert.ok(native.exitCode === null, 'Desktop app exited at startup');
    try { return (await fetch(endpoint + '/json/version')).ok; } catch { return false; }
  }, {timeout:45000}).toBe(true);
  devtools = await chromium.connectOverCDP(endpoint);
  const context = devtools.contexts()[0];
  const page = context.pages()[0] ?? await context.waitForEvent('page');
  page.on('response', async response => {
    if (new URL(response.url()).pathname !== '/desktop_host' || response.headers()['tauri-response'] !== 'error') return;
    const cause = await response.json().catch(() => '');
    if (['storage','rooms-in-use','network','host-closed','host-timeout','start-failed','host-package','room','request'].includes(cause)) {
      console.error('Desktop host command returned:', cause);
    }
  });
  // Opening the file supplied on the command line completes after the toolbar mounts.
  await expect(page.getByRole('textbox',{name:'Document name',exact:true})).toHaveValue('Synthetic LAN',{timeout:30000});
  const localDocument = page.locator('.app-shell .cm-content:visible, .app-shell .markdown-body:visible');
  await expect(localDocument.filter({hasText:'Synthetic owner text.'}).first()).toBeVisible();
  await shareAction(page, 'Share this document');
  const dialog = page.getByRole('dialog', {name:'Document collaboration'});
  const firstDialog = await dialog.elementHandle();
  const local = dialog.getByRole('tab', {name:'Host on this device (LAN)',exact:true});
  const remote = dialog.getByRole('tab', {name:'Remote server',exact:true});
  await expect(dialog.getByRole('tab')).toHaveCount(2);
  await remote.click();
  await expect(dialog.getByLabel('Service address')).toBeVisible();
  await local.click();
  assert.ok(await firstDialog.evaluate(el => el.isConnected && el === document.querySelector('[role="dialog"]')));
  await firstDialog.dispose();
  await expect(page.getByText('Local host is stopped',{exact:true})).toBeVisible();
  await expect.poll(async () => {
    const error = await page.getByRole('alert').allTextContents();
    if (error.length) throw new Error('Desktop host discovery: ' + error.join(' '));
    return page.getByLabel('Network to share on').locator('option').count();
  }, {timeout:15000}).toBeGreaterThan(0);
  await page.getByLabel('Network to share on').selectOption(address);
  await page.getByRole('checkbox',{name:/I trust this LAN/}).check();
  return page;
}
async function closeNative() {
  if (!native || native.exitCode !== null || native.signalCode !== null) return;
  const ended = once(native,'exit');
  const page = devtools?.contexts()[0]?.pages()[0];
  if (page) {
    // Let Tauri release WebView2 and its private profile before the next launch.
    void page.evaluate(() => window.__TAURI_INTERNALS__.invoke('plugin:window|destroy',{label:'main'})).catch(() => {});
    await Promise.race([ended, delay(6000,undefined,{ref:false})]);
  }
  if (native.exitCode === null && native.signalCode === null) native.kill();
  await ended;
  await devtools?.close().catch(() => {});
}
async function waitForOwnerInvitations(page) {
  const dialog = page.getByRole('dialog',{name:'Manage invitations'});
  try {
    await dialog.getByRole('textbox',{name:'Edit invitation',exact:true}).waitFor({timeout:105000});
  } catch (error) {
    const state = await page.evaluate(async () => {
      const host = await window.__TAURI_INTERNALS__.invoke('desktop_host',{request:{action:'status'}});
      return {running:host.running, savedRooms:host.rooms.length};
    }).catch(() => ({statusUnavailable:true}));
    // These fixed, localized messages identify which stage failed. Never print
    // document contents, URLs, text fields, invitations or owner credentials.
    const notices = await page.locator('.collab-error, .shared-empty [role="status"], .shared-subbar [role="status"]').allTextContents();
    console.error('Native host after sharing:', state, notices);
    throw error;
  }
  return dialog;
}
try {
  let page = await launch();
  const opening = Date.now();
  await page.getByRole('button',{name:'Host and share this document'}).click();
  const dialog = await waitForOwnerInvitations(page);
  console.log('Desktop share to invitations:', Date.now() - opening, 'ms');
  const edit = await dialog.getByRole('textbox',{name:'Edit invitation',exact:true}).inputValue();
  const read = await dialog.getByRole('textbox',{name:'View invitation',exact:true}).inputValue();
  assert.equal(new URL(edit).hostname, address);
  await dialog.getByRole('button',{name:'Close',exact:true}).click();
  guests = await chromium.launch({args:['--no-proxy-server']});
  async function joinGuest(link) {
    const guest = await guests.newPage();
    await guest.goto(link);
    await guest.getByRole('checkbox',{name:/I trust this LAN/}).check();
    await guest.getByRole('button',{name:'Join session',exact:true}).click();
    return guest;
  }
  const writer = await joinGuest(edit), viewer = await joinGuest(read);
  await expect(viewer.getByText('Read only',{exact:true})).toBeVisible();
  for (const peer of [page,writer,viewer]) {
    await expect(peer.locator('.shared-workspace .markdown-body')).toContainText('Synthetic owner text.');
  }
  const body = writer.getByRole('textbox',{name:'Shared Markdown source'});
  await body.press('Control+End');
  await body.press('End');
  await writer.keyboard.insertText(' Synthetic Windows guest edit.');
  for (const peer of [page,viewer]) await expect(peer.locator('.shared-workspace .markdown-body')).toContainText('Synthetic Windows guest edit.');
  await expect(writer.getByText('Saved to server',{exact:true})).toBeVisible();
  await page.getByRole('button',{name:'Stop local host',exact:true}).click();
  await page.getByRole('alertdialog').getByRole('button',{name:'Stop local host',exact:true}).click();
  await expect(viewer.getByText(/Disconnected.*Reconnecting/)).toBeVisible();
  await closeNative();
  page = await launch();
  const restoring = Date.now();
  await page.getByRole('button',{name:'Start and restore rooms'}).click();
  const savedRoom = page.getByRole('button',{name:'Open room “Synthetic LAN”',exact:true});
  await expect(savedRoom).toBeVisible({timeout:105000});
  console.log('Desktop restart to saved room:', Date.now() - restoring, 'ms');
  await savedRoom.click();
  await page.getByRole('dialog',{name:'Manage invitations'}).getByRole('button',{name:'Close',exact:true}).click();
  await expect(page.locator('.shared-workspace .markdown-body')).toContainText('Synthetic Windows guest edit.');
  await expect(viewer.getByText('Saved to server',{exact:true})).toBeVisible({timeout:20000});
  assert.equal(await page.getByRole('button',{name:'Export ZIP',exact:true}).isEnabled(), true);
  console.log('PASS native MSI WebView2 hosting UI, edit/read invitations, independent browser edits, stop, application restart and room recovery.');
} finally {
  await guests?.close();
  await closeNative();
  await rm(directory,{recursive:true,force:true,maxRetries:14,retryDelay:150});
}
