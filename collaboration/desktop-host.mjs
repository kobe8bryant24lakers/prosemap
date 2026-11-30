import { once } from 'node:events';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { BlockList, isIP } from 'node:net';
import { networkInterfaces } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import { fileURLToPath } from 'node:url';
import { isLocalAddress } from '../lib/collaboration-address.ts';
import { privateDataDirectory } from './private-data.mjs';
import { startService } from './service.mjs';

const root = fileURLToPath(new URL('../', import.meta.url));
const directory = process.argv[2];

function networks() {
  return Object.entries(networkInterfaces()).flatMap(([name, addresses]) =>
    (addresses ?? []).filter(n => !n.internal && n.cidr && isLocalAddress(n.address) && !n.address.startsWith('127.') && n.address !== '::1')
      .map(n => ({ name, address: n.address, cidr: n.cidr })))
    .sort((a, b) => {
      const rank = n => Number(/^(utun|tun|tap|docker|veth|bridge|vEthernet|vmnet|tailscale|wg)/i.test(n.name)) * 4 + Number(isIP(n.address) === 6);
      return rank(a) - rank(b) || a.name.localeCompare(b.name) || a.address.localeCompare(b.address);
    });
}

let service, selected, stopping, previousOrigin = '', statusMessage = '';
const fail = message => { throw new Error(message); };
function status() {
  return { running: !!service, origin: service?.origin ?? '', previousOrigin, message: statusMessage,
    rooms: service ? service.hostStore.db.prepare('SELECT id, title FROM rooms ORDER BY rowid DESC').all() : [] };
}
async function stop() {
  if (service) {
    stopping = service.close();
    service = undefined;
  }
  await stopping;
}

async function start(address) {
  await stopping;
  if (service) {
    if (selected.address !== address) fail('already-running');
    return;
  }
  selected = networks().find(n => n.address === address);
  if (!selected) fail('network');
  let data;
  try { data = privateDataDirectory(directory, root); } catch { fail('storage'); }
  const stateFile = join(data, 'host-address.json');
  let port = 8787;
  previousOrigin = '';
  try {
    const saved = new URL(JSON.parse(readFileSync(stateFile, 'utf8')).origin);
    if (saved.protocol === 'http:' && isLocalAddress(saved.hostname)) {
      port = Number(saved.port || 80); previousOrigin = saved.origin;
    }
  } catch (error) { if (error.code !== 'ENOENT') fail('storage'); }
  const family = isIP(address) === 4 ? 'ipv4' : 'ipv6';
  const subnet = new BlockList();
  subnet.addSubnet(address, Number(selected.cidr.split('/')[1]), family);
  const localHost = { acceptPeer: peer => typeof peer === 'string' && isLocalAddress(peer) && subnet.check(peer, family) };
  const origin = 'http://' + (family === 'ipv6' ? '[' + address + ']' : address);
  async function listen(candidate) {
    const host = startService({ mode: 'remote', host: address, port: candidate, origin, dataDir: data, dist: join(root, 'dist'), localHost });
    try { await once(host.server, 'listening'); return host; }
    catch (error) { await host.close(); throw error; }
  }
  try { service = await listen(port); }
  catch (error) {
    if (error.code !== 'EADDRINUSE') throw error;
    service = await listen(0);
  }
  try {
    const temporary = stateFile + '.' + process.pid + '.tmp';
    writeFileSync(temporary, JSON.stringify({ origin: service.origin }), { mode: 0o600 });
    renameSync(temporary, stateFile);
  } catch { await stop(); fail('storage'); }
  statusMessage = previousOrigin && previousOrigin !== service.origin ? 'address-changed'
    : port !== Number(new URL(service.origin).port || 80) ? 'port-changed' : '';
}

function roomLink(room, create) {
  if (!service || !/^[a-f0-9]{32}$/.test(room)) fail('room');
  const store = service.hostStore;
  const token = store.derive('desktop-host-owner', room);
  if (create && !store.role(room, token)) {
    store.db.exec('BEGIN IMMEDIATE');
    try {
      if (!store.create({ room, token, key: store.createKey, title: create.title, markdown: create.markdown })) fail('room');
      store.changeInvitation(room, 'edit', true);
      store.changeInvitation(room, 'read', true);
      store.db.exec('COMMIT');
    } catch (error) { store.db.exec('ROLLBACK'); throw error; }
  }
  if (store.role(room, token) !== 'owner') fail('room');
  return { mode: 'remote', origin: service.origin, room, token };
}

async function manage(message) {
  switch (message.action) {
    case 'status': return status();
    case 'start':
    case 'create': {
      if (message.consent !== true) fail('consent');
      await start(message.address);
      return message.action === 'create' ? roomLink(message.room, message) : status();
    }
    case 'open': return roomLink(message.room);
    case 'stop': await stop(); statusMessage = ''; return status();
    default: fail('request');
  }
}

if (process.argv[2] === '--networks') {
  process.stdout.write(JSON.stringify(networks().map(({ name, address }) => ({ name, address }))));
} else {
  if (process.platform !== 'win32') process.umask(0o077);
  const lines = createInterface({ input: process.stdin, crlfDelay: Infinity });
  // stdin/stdout are private pipes owned by the desktop process. No HTTP control endpoint.
  const timer = setInterval(() => {
    if (service && !networks().some(n => n.cidr === selected.cidr && n.name === selected.name)) {
      statusMessage = 'network-changed';
      void stop();
    }
  }, 5000);
  try {
    for await (const line of lines) {
      try {
        const value = await manage(JSON.parse(line));
        process.stdout.write(JSON.stringify({ value }) + '\n');
      } catch (error) {
        const known = ['consent','network','storage','room','already-running'];
        // SQLite extended result codes retain BUSY (5) or LOCKED (6) in the low byte.
        let reason = 'start-failed';
        if (error.code === 'ERR_SQLITE_ERROR' && [5, 6].includes(error.errcode & 0xff)) reason = 'rooms-in-use';
        else if (known.includes(error.message)) reason = error.message;
        else if (error.reason === 'text-limit') reason = 'text-limit';
        process.stdout.write(JSON.stringify({ error: reason }) + '\n');
      }
    }
  } finally { clearInterval(timer); await stop(); }
}
