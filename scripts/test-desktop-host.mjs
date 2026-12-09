// Exercise the host delivered inside a desktop package, using disposable synthetic documents.
import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';
import { once } from 'node:events';
import { existsSync } from 'node:fs';
import { chmod, mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { createServer } from 'node:net';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { createInterface } from 'node:readline';
import { WebSocket } from 'ws';
import * as Y from 'yjs';

const root = resolve(process.argv[2]);
const platform = process.platform === 'win32' ? 'windows' : process.platform;
const node = join(root, 'runtime', platform + '-' + process.arch, platform === 'windows' ? 'node.exe' : 'node');
const entry = join(root, 'app/server.mjs');
const options = JSON.parse(execFileSync(node, ['--no-warnings', entry, '--networks'], { encoding: 'utf8' }));
const network = process.argv[3] ? options.find(n => n.address === process.argv[3]) : options[0];
assert.ok(network, 'The package must find the selected private network');
const { address } = network;
const host = address.includes(':') ? '[' + address + ']' : address;
const directory = await mkdtemp(join(tmpdir(), 'ProseMap synthetic 本机 '));
const data = join(directory, 'rooms');
const sockets = new Set();
let child;
let lines;
async function parent() {
  child = spawn(node, ['--no-warnings', entry, data], { stdio: ['pipe', 'pipe', 'inherit'] });
  lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  assert.equal((await command({ action: 'status' })).value.running, false);
}
async function command(message) {
  child.stdin.write(JSON.stringify(message) + '\n');
  const { value, done } = await lines.next();
  assert.equal(done, false, 'Host control pipe closed early');
  return JSON.parse(value);
}
async function quit() {
  if (!child || child.exitCode !== null) return;
  const ended = once(child, 'exit');
  child.stdin.end();
  assert.equal((await ended)[0], 0);
}
async function connect(origin, message) {
  const ws = new WebSocket(origin.replace(/^http/, 'ws') + '/sync');
  sockets.add(ws);
  const first = once(ws, 'message');
  await once(ws, 'open');
  ws.send(JSON.stringify(message));
  return { ws, reply: JSON.parse((await first)[0]) };
}
async function result(ws, input, type) {
  return new Promise((resolve, reject) => {
    function closed() { ws.off('message', receive); reject(new Error('Session closed')); }
    function receive(raw) {
      const reply = JSON.parse(raw);
      if (reply.type !== type) return;
      ws.off('message', receive); ws.off('close', closed); resolve(reply);
    }
    ws.on('message', receive); ws.once('close', closed); ws.send(JSON.stringify(input));
  });
}
const deadline = setTimeout(() => { child?.kill(); throw new Error('Packaged host test timed out'); }, 75000);
const reservation = createServer();
try {
  await parent();
  assert.equal(existsSync(data), false, 'Opening the app must leave the host stopped');
  assert.equal((await command({ action: 'start', consent: false, address })).error, 'consent');
  assert.equal((await command({ action: 'start', consent: true, address: '203.0.113.1' })).error, 'network');
  reservation.listen(0, address);
  await once(reservation, 'listening');
  const occupied = reservation.address().port;
  // A saved endpoint on an occupied port represents an existing installation.
  await mkdir(data, { mode: 0o700 });
  if (platform === 'windows') {
    // Let the package create its private NTFS ACL before seeding address metadata.
    await rm(data, { recursive: true });
    assert.ok((await command({ action: 'start', address, consent: true })).value.running);
    await command({ action: 'stop' });
  } else await chmod(data, 0o700);
  const prior = 'http://' + host + ':' + occupied;
  await writeFile(join(data, 'host-address.json'), JSON.stringify({ origin: prior }), { mode: 0o600 });
  const room = randomBytes(16).toString('hex');
  const markdown = '# Synthetic hosted room\n\nSynthetic owner paragraph.';
  const create = { action:'create', address, consent:true, room, title:'Synthetic hosted room', markdown };
  const { value: link } = await command(create);
  assert.ok(link && link.origin !== prior);
  assert.equal(new URL(link.origin).hostname, host);
  assert.ok((await command(create)).value.token === link.token, 'Retry must reuse the original owner');
  assert.equal((await command({ action:'status' })).value.rooms.length, 1);
  const other = execFileSync(node, ['--no-warnings', entry, data], {
    encoding: 'utf8', input: JSON.stringify({action:'start', address, consent:true}) + '\n',
  });
  assert.equal(JSON.parse(other).error, 'rooms-in-use');
  assert.equal(existsSync(join(data, 'create.key')), false);
  assert.equal((await fetch(link.origin)).status, 200);
  const probe = (await connect(link.origin, {type:'probe'})).reply;
  assert.equal(probe.desktopHost, true);
  const joinRoom = (token, client) => ({type:'join', mode:'remote', allowPlaintext:true, room, token, client});
  assert.equal((await connect(link.origin, { type:'prepare-create', mode:'remote', allowPlaintext:true })).reply.type, 'denied');
  assert.equal((await connect(link.origin, {...joinRoom(link.token, 1), allowPlaintext:false})).reply.type, 'denied');
  const owner = (await connect(link.origin, joinRoom(link.token, 1))).reply;
  assert.equal(owner.role, 'owner');
  const edit = await connect(link.origin, joinRoom(owner.invites.edit.token, 2));
  const read = await connect(link.origin, joinRoom(owner.invites.read.token, 3));
  assert.equal(edit.reply.role, 'edit'); assert.equal(read.reply.role, 'read');
  assert.equal(edit.reply.invites, undefined); assert.equal(read.reply.invites, undefined);
  const file = { path:'资料/合成 图.txt', data:Buffer.from('Synthetic shared attachment').toString('base64') };
  assert.equal((await result(read.ws, {type:'attachment-put', request:1, ...file}, 'attachment-result')).error, 'readonly');
  assert.equal((await result(edit.ws, {type:'attachment-put', request:2, ...file}, 'attachment-result')).error, undefined);
  const doc = new Y.Doc();
  try {
    Y.applyUpdate(doc, Buffer.from(edit.reply.state, 'base64'));
    const vector = Y.encodeStateVector(doc);
    doc.getText('markdown').insert(markdown.length, ' Saved guest edit.');
    const update = Buffer.from(Y.encodeStateAsUpdate(doc, vector)).toString('base64');
    const ack = await result(edit.ws, {type:'update', seq:1, data:update}, 'ack');
    assert.equal(ack.seq, 1);
  } finally { doc.destroy(); }
  await quit();
  await assert.rejects(fetch(link.origin));
  await parent();
  assert.ok((await command({action:'start', address, consent:true})).value.origin === link.origin);
  assert.ok((await command({action:'open', room})).value.token === link.token);
  const restored = await connect(link.origin, joinRoom(owner.invites.read.token, 4));
  const saved = new Y.Doc();
  try {
    Y.applyUpdate(saved, Buffer.from(restored.reply.state,'base64'));
    assert.equal(saved.getText('markdown').toString(), markdown + ' Saved guest edit.');
  } finally { saved.destroy(); }
  assert.equal((await result(restored.ws, {type:'attachment-get', request:3, path:file.path}, 'attachment-result')).data, file.data);
  assert.equal((await command({action:'stop'})).value.running, false);
  await assert.rejects(fetch(link.origin));
  assert.equal((await command({action:'start', address, consent:true})).value.rooms.length, 1);
  const anotherRoom = randomBytes(16).toString('hex');
  const another = await command({...create, room:anotherRoom, title:'Synthetic second room'});
  assert.equal(another.value.room, anotherRoom);
  assert.equal((await command({action:'status'})).value.rooms.length, 2);
  assert.equal((await command({action:'open', room})).value.token, link.token);
  const original = await connect(link.origin, joinRoom(owner.invites.read.token, 5));
  assert.equal((await result(original.ws, {type:'attachment-get', request:4, path:file.path}, 'attachment-result')).data, file.data);
  assert.equal(JSON.parse(await readFile(join(data,'host-address.json'))).origin, link.origin);
  console.log('PASS packaged desktop host: consent, private interface, port collision, data in use, retry, edit/read permissions, stop and restore, reopen and create a second room while keeping the first room and its attachment.');
} finally {
  clearTimeout(deadline);
  for (const ws of sockets) ws.terminate();
  reservation.close();
  await quit();
  await rm(directory, { recursive:true, force:true, maxRetries:3, retryDelay:200 });
}
