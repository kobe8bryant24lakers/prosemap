import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { randomBytes } from 'node:crypto';
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { connect, createServer } from 'node:net';
import { get } from 'node:http';
import { WebSocket } from 'ws';
import * as Y from 'yjs';
import { startService } from '../collaboration/service.mjs';
import { RoomStore } from '../collaboration/store.mjs';
import { maxSharedStateBytes, maxSharedTextBytes } from '../lib/collaboration-limits.ts';
import { standaloneEndpoint } from '../collaboration/standalone-endpoint.mjs';
import { normalizeDisplayName } from '../lib/collaboration-display-name.ts';
import { isLocalAddress, parseSessionLink, serviceOrigin, sessionUrl, socketUrl } from '../lib/collaboration-address.ts';

test('shared references identify explicit Markdown and passive HTML assets', async () => {
  const { attachmentReferences } = await import('../lib/shared-attachment-references.ts');
  const { referencedAttachment, validAttachmentPath } = await import('../lib/collaboration-attachments.ts');
  assert.deepEqual(attachmentReferences('<details><summary>Synthetic</summary><img src="figures/example.png"></details>\n\n[report][doc]\n\n[doc]: files/report.pdf'), ['figures/example.png', 'files/report.pdf']);
  assert.equal(validAttachmentPath('create.key'), false);
  assert.deepEqual(attachmentReferences('![Synthetic image](资料/图 示.png)\n\n`![Example](资料/代码 示例.png)`'), ['资料/图 示.png']);
  const embedded = 'data:image/png;base64,' + Buffer.alloc(3 * 1024 * 1024, 'Synthetic pixels').toString('base64');
  assert.deepEqual(attachmentReferences(`![Embedded](${embedded})\n\n<img src="${embedded}"> [report](files/report.pdf)`), ['files/report.pdf']);
  for (const src of ['./资料/图%20示.png', '资料%5C图%20示.png', '资料/./图 示.png']) {
    assert.equal(referencedAttachment(src), '资料/图 示.png');
  }
  for (const src of ['../private.txt', 'a/%2E%2E/private.txt', '/private.txt', 'C:%5Cprivate.txt', 'file:///private.txt', 'https://example.invalid/a.pdf']) {
    assert.equal(referencedAttachment(src), undefined);
  }
});

test('optional cursor names normalize Unicode and bound the displayed text', () => {
  assert.equal(normalizeDisplayName('  合成  Cafe\u0301  '), '合成 Café');
  assert.equal(normalizeDisplayName('📖'.repeat(32)), '📖'.repeat(32));
  assert.equal(normalizeDisplayName('  '), '');
  for (const invalid of ['界'.repeat(33), 'Demo\u202eName', '\u200d', {}, undefined]) {
    assert.equal(normalizeDisplayName(invalid), undefined);
  }
});

test('the durable text and Yjs history limits reject overflow atomically', () => {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-limits-'));
  const store = new RoomStore(root);
  const doc = new Y.Doc();
  try {
    const room = randomBytes(16).toString('hex');
    const base = { key: store.createKey, room, token: randomBytes(32).toString('base64url'), title: 'Synthetic escaped text' };
    // Escaped JSON for this legal UTF-8 body would exceed the message limit.
    const body = '\u0001'.repeat(maxSharedTextBytes - 7) + '界📖';
    assert.equal(Buffer.byteLength(body), maxSharedTextBytes);
    assert.throws(() => store.create({ ...base, markdown: body + '!' }), { reason: 'text-limit' });
    assert.equal(store.snapshot(room), undefined);
    assert.ok(store.create({ ...base, markdown: body }));
    Y.applyUpdate(doc, store.snapshot(room).state);
    assert.equal(doc.getText('markdown').toString() === body, true);
    const vector = Y.encodeStateVector(doc);
    doc.getText('markdown').insert(0, '!');
    assert.throws(() => store.apply(room, Y.encodeStateAsUpdate(doc, vector)), { reason: 'text-limit' });
    assert.throws(() => store.apply(room, new Uint8Array(maxSharedStateBytes + 1)), { reason: 'history-limit' });
    const restored = new Y.Doc();
    try { Y.applyUpdate(restored, store.snapshot(room).state); assert.equal(restored.getText('markdown').toString() === body, true); }
    finally { restored.destroy(); }
  } finally { doc.destroy(); store.db.close(); rmSync(root, { recursive: true, force: true }); }
});

test('remote invitations preserve the chosen transport and LAN plaintext requires a private address and synthetic mode', () => {
  for (const [http, ws] of [['http', 'ws'], ['https', 'wss']]) {
    const origin = serviceOrigin(http + '://example.org/', 'remote');
    assert.equal(socketUrl(origin), ws + '://example.org/sync');
    const link = { origin, mode: 'remote', room: '1'.repeat(32), token: 'a'.repeat(43) };
    assert.deepEqual(parseSessionLink(sessionUrl(link)), link);
  }
  for (const invalid of ['ftp://example.org', 'ws://example.org', 'http://user@example.org', 'http://example.org?key', 'http://example.org:0']) {
    assert.throws(() => serviceOrigin(invalid, 'remote'));
  }
  assert.throws(() => serviceOrigin('http://example.org', 'lan'));
  assert.throws(() => serviceOrigin('https://example.org/private', 'remote'));
  assert.equal(serviceOrigin('https://example.org/', 'remote'), 'https://example.org');
  assert.ok(isLocalAddress('fd00::23'));
  assert.equal(serviceOrigin('https://[fd00::23]:8787', 'lan'), 'https://[fd00::23]:8787');
  assert.equal(isLocalAddress('fd00::::23'), false);
  assert.throws(() => parseSessionLink('https://example.org/#session/remote/missing'));
  assert.throws(() => startService({ mode: 'lan', host: '127.0.0.1', origin: 'http://127.0.0.1' }), /synthetic-demo/);
  assert.throws(() => startService({ mode: 'remote', host: '127.0.0.1', origin: 'http://example.org', tls: {} }), /HTTPS public URL/);
  assert.throws(() => startService({ mode: 'remote', host: '192.168.1.10', origin: 'https://example.org' }), /loopback/);
});

const advertisedOrigin = 'http://203.0.113.10:8787';

test('standalone external HTTP requires explicit trust and a private listener', () => {
  const cfg = { publicUrl: advertisedOrigin, listenHost: '192.168.1.100', listenPort: 8787, trustedHttp: true };
  assert.deepEqual(standaloneEndpoint(cfg), { origin: advertisedOrigin, host: '192.168.1.100', port: 8787 });
  assert.equal(standaloneEndpoint({ ...cfg, listenPort: 18787 }).port, 18787);
  for (const publicUrl of ['http://collab.example.org:8787', 'http://[2001:db8::10]:8787']) {
    assert.deepEqual(standaloneEndpoint({ ...cfg, publicUrl }), { origin: publicUrl, host: cfg.listenHost, port: 8787 });
  }
  for (const trustedHttp of [undefined, false, 'true', 1]) {
    assert.throws(() => standaloneEndpoint({ ...cfg, trustedHttp }), /trustedHttp/);
  }
  assert.throws(() => standaloneEndpoint({ publicUrl: advertisedOrigin, trustedHttp: true }), /explicit.*listenHost/);
  for (const listenHost of ['203.0.113.10', '0.0.0.0', '::', 'collab.example.org']) {
    assert.throws(() => standaloneEndpoint({ ...cfg, listenHost }), /private listenHost/);
  }
  for (const address of ['0.0.0.0', '224.0.0.1', '255.255.255.255', '[::]', '[::ffff:0.0.0.0]', '[ff02::1]']) {
    assert.throws(() => standaloneEndpoint({ ...cfg, publicUrl: 'http://' + address + ':8787' }), /unicast/);
  }
  assert.deepEqual(standaloneEndpoint({ publicUrl: 'http://127.0.0.1:8787' }), { origin: 'http://127.0.0.1:8787', host: '127.0.0.1', port: 8787 });
  assert.deepEqual(standaloneEndpoint({ publicUrl: 'https://203.0.113.10' }), { origin: 'https://203.0.113.10', host: '127.0.0.1', port: 8787 });
  assert.throws(() => serviceOrigin(advertisedOrigin, 'lan'));
});

for (const mode of ['lan', 'remote']) {
  test(mode + ' HTTP enforces transport consent, room permissions, expiry and durable edits', t => verifyRoomPermissions(t, mode));
}
test('advertised HTTP IP preserves Host checks, consent, room permissions, expiry and durable edits',
  t => verifyRoomPermissions(t, 'remote', advertisedOrigin));

async function verifyRoomPermissions(t, mode, externalOrigin) {
  const root = mkdtempSync(join(tmpdir(), 'prosemap-synthetic-'));
  const dist = join(root, 'frontend');
  mkdirSync(join(dist, 'assets'), { recursive: true });
  writeFileSync(join(dist, 'index.html'), 'Synthetic frontend fixture');
  const portProbe = createServer().listen(0, '127.0.0.1');
  await once(portProbe, 'listening');
  const port = portProbe.address().port;
  await new Promise(resolve => portProbe.close(resolve));
  const localOrigin = 'http://127.0.0.1:' + port;
  const endpoint = externalOrigin
    ? standaloneEndpoint({ publicUrl: externalOrigin, listenHost: '127.0.0.1', listenPort: port, trustedHttp: true })
    : { origin: localOrigin, host: '127.0.0.1', port };
  const headers = { host: new URL(endpoint.origin).host };
  const config = { mode, ...endpoint, dist, dataDir: join(root, 'data'), demo: mode === 'lan', inviteLifetime: 3000 };
  let service = startService(config);
  await once(service.server, 'listening');
  const connections = new Set();
  t.after(async () => { for (const ws of connections) ws.terminate(); await service.close(); rmSync(root, { recursive: true, force: true }); });
  let client = 1;
  const wsUrl = socketUrl(localOrigin);
  function httpStatus(path, requestHeaders = headers) {
    return new Promise((resolve, reject) => {
      get(localOrigin + path, { headers: requestHeaders }, res => { res.resume(); resolve(res.statusCode); }).on('error', reject);
    });
  }
  assert.equal(service.server.address().address, '127.0.0.1');
  assert.equal(await httpStatus('/'), 200);
  if (externalOrigin) {
    assert.equal(await httpStatus('/', { 'x-forwarded-host': headers.host }), 404);
    assert.equal(await httpStatus('/', { host: new URL(externalOrigin).hostname }), 404);
    await assert.rejects(once(new WebSocket(wsUrl), 'open'));
  }
  async function socket() {
    const ws = new WebSocket(wsUrl, { headers });
    connections.add(ws);
    const messages = [];
    ws.on('message', bytes => messages.push(JSON.parse(bytes)));
    await once(ws, 'open');
    return { ws, send: m => ws.send(JSON.stringify(m)), next: async type => {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 4000);
      try {
        while (!messages.some(m => m.type === type)) await once(ws, 'message', { signal: controller.signal });
        return messages.splice(messages.findIndex(m => m.type === type), 1)[0];
      } finally { clearTimeout(timer); }
    } };
  }
  const creds = () => ({ room: randomBytes(16).toString('hex'), token: randomBytes(32).toString('base64url') });
  const a = creds(), b = creds();
  const consent = mode === 'lan' ? { synthetic: true } : { allowPlaintext: true };
  const wrongConsent = mode === 'lan' ? { allowPlaintext: true } : { synthetic: true };
  async function create(room, key = service.createKey, transport = consent) {
    const s = await socket();
    s.send({ type: 'create', ...room, key, mode, ...transport, title: 'Synthetic fixture', markdown: 'Synthetic paragraph.' });
    return s;
  }
  async function joinRoom(room, expected = 'ready', transport = consent) {
    const s = await socket();
    s.send({ type: 'join', ...room, mode, ...transport, client: client++ });
    return [s, await s.next(expected)];
  }
  const probe = await socket();
  probe.send({ type: 'probe' });
  assert.deepEqual(await probe.next('service'), { type: 'service', service: 'prosemap-collaboration', protocol: 1, mode, maxTextBytes: 10 * 1024 * 1024, attachments: true });
  await (await create(a, service.createKey, {})).next('denied');
  await (await create(a, service.createKey, wrongConsent)).next('denied');
  await (await create(a, 'synthetic-invalid-credential')).next('denied');
  await joinRoom(a, 'denied');
  if (externalOrigin) {
    const large = creds();
    const bytes = Buffer.alloc(maxSharedTextBytes, 1);
    bytes.write('合成\n');
    const prepare = { type: 'prepare-create', mode, ...consent, key: service.createKey };
    const unauthorized = await socket();
    unauthorized.send({ ...prepare, key: 'synthetic-invalid' });
    await unauthorized.next('denied');
    for (const over of [true, false]) {
      const upload = await socket();
      upload.send(prepare);
      await upload.next('upload-ready');
      const data = over ? Buffer.concat([bytes, Buffer.from('!')]) : bytes;
      upload.send({ type: 'create', mode, ...consent, ...large, title: 'Synthetic escaped UTF-8', markdownUtf8: data.toString('base64') });
      if (over) assert.equal((await upload.next('rejected')).reason, 'text-limit');
      else await upload.next('created');
    }
    const [, reply] = await joinRoom(large);
    const doc = new Y.Doc();
    try {
      Y.applyUpdate(doc, Buffer.from(reply.state, 'base64'));
      assert.ok(Buffer.from(doc.getText('markdown').toString()).equals(bytes));
    } finally { doc.destroy(); }
  }
  for (const room of [a, b]) await (await create(room)).next('created');
  await joinRoom(a, 'denied', wrongConsent);
  const [owner, initial] = await joinRoom({ ...a, displayName: '  合成房主  ' });
  assert.equal(initial.role, 'owner');
  assert.equal(initial.user.name, '合成房主');
  async function invitation(action, role) {
    owner.send({ type: 'invite', action, role });
    return (await owner.next('invites')).invites[role];
  }
  const read = await invitation('issue', 'read');
  const edit = await invitation('issue', 'edit');
  const [reader, readonly] = await joinRoom({ room: a.room, token: read.token, displayName: '界'.repeat(33) });
  assert.equal(readonly.role, 'read');
  assert.match(readonly.user.name, /^P\d{1,5}$/);
  assert.equal(readonly.invites, undefined);
  const asset = { path: 'figures/synthetic.txt', data: Buffer.from('Synthetic attachment').toString('base64'), request: 1 };
  reader.send({ type: 'replace-range', request: 7, original: '', replacement: 'Synthetic denied edit' });
  assert.equal((await reader.next('replace-result')).error, 'readonly');
  reader.send({ type: 'attachment-put', ...asset });
  assert.equal((await reader.next('attachment-result')).error, 'readonly');
  owner.send({ type: 'attachment-put', ...asset });
  assert.equal((await owner.next('attachment-result')).error, undefined);
  reader.send({ type: 'attachment-get', path: asset.path, request: 2 });
  assert.equal((await reader.next('attachment-result')).data, asset.data);
  const [separate] = await joinRoom(b);
  separate.send({ type: 'attachment-get', path: asset.path, request: 1 });
  assert.equal((await separate.next('attachment-result')).error, 'missing');
  owner.send({ type: 'attachment-put', ...asset, data: Buffer.from('Different file').toString('base64') });
  assert.equal((await owner.next('attachment-result')).error, 'conflict');
  await joinRoom({ room: b.room, token: read.token }, 'denied');
  await joinRoom({ room: a.room, token: b.token }, 'denied');
  const body = new Y.Doc(); const text = body.getText('markdown');
  Y.applyUpdate(body, Buffer.from(initial.state, 'base64'));
  const before = Y.encodeStateVector(body);
  text.insert(text.length, ' Saved.');
  const update = { type: 'update', seq: 1, data: Buffer.from(Y.encodeStateAsUpdate(body, before)).toString('base64') };
  reader.send(update);
  await reader.next('denied');
  const [writer, unchanged] = await joinRoom({ room: a.room, token: edit.token });
  assert.match(unchanged.user.name, /^P\d{1,5}$/);
  assert.equal((await writer.next('presence')).user.name, '合成房主');
  assert.equal(unchanged.state, initial.state);
  const [observer] = await joinRoom({ room: a.room, token: read.token });
  writer.send({ type:'rename', request:91, previous:'Synthetic fixture', title:'Synthetic visitor rename' });
  assert.equal((await writer.next('replace-result')).error, 'readonly');
  owner.send({ type:'rename', request:92, previous:'Synthetic fixture', title:'Synthetic renamed fixture' });
  assert.equal((await observer.next('title')).title, 'Synthetic renamed fixture');
  assert.equal((await owner.next('replace-result')).error, undefined);
  owner.send({ type:'rename', request:93, previous:'Synthetic fixture', title:'Synthetic stale title' });
  assert.equal((await owner.next('replace-result')).error, 'title-changed');
  writer.send(update);
  await writer.next('ack'); await observer.next('update');
  writer.send({ type: 'invite', action: 'issue', role: 'edit' });
  await writer.next('denied');
  await invitation('revoke', 'read');
  await observer.next('denied');
  await joinRoom({ room: a.room, token: read.token }, 'denied');

  const second = await invitation('issue', 'read');
  const [expiring] = await joinRoom({ room: a.room, token: second.token });
  await new Promise(resolve => setTimeout(resolve, Math.max(0, second.expires - Date.now()) + 20));
  expiring.send({ type: 'ping' });
  await expiring.next('denied');
  await joinRoom({ room: a.room, token: second.token }, 'denied');

  // A retried create with the same credentials must never reseed the room.
  await (await create(a)).next('created');
  const idle = connect(port, '127.0.0.1');
  await once(idle, 'connect');
  const idleClosed = once(idle, 'close', { signal: AbortSignal.timeout(3000) }).catch(error => {
    if (error.code !== 'ECONNRESET') throw error;
  });
  await Promise.all([idleClosed, service.close()]);
  service = startService(config);
  await once(service.server, 'listening');
  const [, restored] = await joinRoom(a);
  assert.equal(restored.title, 'Synthetic renamed fixture');
  const saved = new Y.Doc();
  Y.applyUpdate(saved, Buffer.from(restored.state, 'base64'));
  assert.equal(saved.getText('markdown').toString(), 'Synthetic paragraph. Saved.');
  const [, other] = await joinRoom(b);
  assert.equal(other.state === restored.state, false);
  const isolated = new Y.Doc();
  Y.applyUpdate(isolated, Buffer.from(other.state, 'base64'));
  assert.equal(isolated.getText('markdown').toString(), 'Synthetic paragraph.');
  await joinRoom({ room: a.room, token: read.token }, 'denied');
  for (const path of ['/create.key', '/rooms.sqlite', '/data/rooms.sqlite', '/assets/rooms.sqlite', '/.env', '/package.json']) {
    assert.equal(await httpStatus(path), 404);
  }
  body.destroy(); saved.destroy(); isolated.destroy();
}
