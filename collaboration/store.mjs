import { createHash, createHmac, randomBytes, timingSafeEqual } from 'node:crypto';
import { chmodSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import * as Y from 'yjs';
import { maxSharedStateBytes, maxSharedTextBytes } from '../lib/collaboration-limits.ts';
import { maxAttachmentBytes, maxRoomAttachmentBytes, maxRoomAttachments, validAttachmentPath } from '../lib/collaboration-attachments.ts';
import { resolveSharedRange } from '../lib/shared-range.ts';

export class DocumentLimitError extends Error {
  constructor(reason) { super(reason); this.reason = reason; }
}
const hash = value => createHash('sha256').update(value).digest();
const secret = () => randomBytes(32).toString('base64url');
const roles = ['edit', 'read'];

export class RoomStore {
  constructor(directory, lifetime = 24 * 60 * 60 * 1000) {
    mkdirSync(directory, { recursive: true, mode: 0o700 });
    const path = join(directory, 'rooms.sqlite');
    this.db = new DatabaseSync(path);
    chmodSync(path, 0o600);
    this.db.exec([
      'PRAGMA locking_mode=EXCLUSIVE', 'PRAGMA journal_mode=WAL', 'PRAGMA synchronous=FULL', 'PRAGMA foreign_keys=ON',
      'CREATE TABLE IF NOT EXISTS settings (id INTEGER PRIMARY KEY, secret TEXT NOT NULL)',
      'CREATE TABLE IF NOT EXISTS rooms (id TEXT PRIMARY KEY, owner BLOB NOT NULL, title TEXT NOT NULL, state BLOB NOT NULL)',
      'CREATE TABLE IF NOT EXISTS invites (room TEXT REFERENCES rooms(id), role TEXT, nonce TEXT NOT NULL, expires INTEGER NOT NULL, PRIMARY KEY(room,role))',
      'CREATE TABLE IF NOT EXISTS attachments (room TEXT REFERENCES rooms(id), path TEXT NOT NULL, mime TEXT NOT NULL, data BLOB NOT NULL, PRIMARY KEY(room,path))',
    ].join(';'));
    this.db.prepare('INSERT OR IGNORE INTO settings VALUES (1, ?)').run(secret());
    this.master = this.db.prepare('SELECT secret FROM settings WHERE id=1').get().secret;
    this.createKey = this.derive('create');
    this.lifetime = lifetime;
  }

  derive(...parts) {
    return createHmac('sha256', this.master).update(JSON.stringify(parts)).digest('base64url');
  }

  acceptsCreationKey(key) {
    return typeof key === 'string' && timingSafeEqual(hash(key), hash(this.createKey));
  }

  create({ key, room, token, title, markdown }) {
    if (!this.acceptsCreationKey(key)) return false;
    if (!/^[0-9a-f]{32}$/.test(room) || !/^[A-Za-z0-9_-]{43}$/.test(token)
      || typeof title !== 'string' || title.length > 100 || typeof markdown !== 'string') return false;
    if (Buffer.byteLength(markdown) > maxSharedTextBytes) throw new DocumentLimitError('text-limit');
    const existing = this.db.prepare('SELECT owner FROM rooms WHERE id=?').get(room);
    if (existing) return timingSafeEqual(existing.owner, hash(token));
    const doc = new Y.Doc();
    try {
      doc.getText('markdown').insert(0, markdown.replace(/\r\n?/g, '\n'));
      this.db.prepare('INSERT INTO rooms VALUES (?, ?, ?, ?)').run(room, hash(token), title, Y.encodeStateAsUpdate(doc));
    } finally { doc.destroy(); }
    return true;
  }

  invitations(room) {
    const invites = { edit: null, read: null };
    for (const row of this.db.prepare('SELECT role, nonce, expires FROM invites WHERE room=? AND expires>?').all(room, Date.now())) {
      invites[row.role] = { token: this.derive(room, row.role, row.nonce), expires: row.expires };
    }
    return invites;
  }

  role(room, token) {
    if (!/^[0-9a-f]{32}$/.test(room) || typeof token !== 'string' || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
    const row = this.db.prepare('SELECT owner FROM rooms WHERE id=?').get(room);
    if (!row) return null;
    const digest = hash(token);
    if (timingSafeEqual(digest, row.owner)) return 'owner';
    for (const [role, invite] of Object.entries(this.invitations(room))) {
      if (invite && timingSafeEqual(digest, hash(invite.token))) return role;
    }
    return null;
  }

  changeInvitation(room, role, issue) {
    if (!roles.includes(role)) throw new Error('Invalid role');
    if (issue) this.db.prepare('INSERT OR REPLACE INTO invites VALUES (?, ?, ?, ?)').run(room, role, secret(), Date.now() + this.lifetime);
    else this.db.prepare('DELETE FROM invites WHERE room=? AND role=?').run(room, role);
  }

  rename(room, previous, title) {
    return this.db.prepare('UPDATE rooms SET title=? WHERE id=? AND title=?').run(title, room, previous).changes === 1;
  }

  snapshot(room) {
    return this.db.prepare('SELECT title,state FROM rooms WHERE id=?').get(room);
  }

  attachments(room) {
    return this.db.prepare('SELECT path,mime,length(data) AS size FROM attachments WHERE room=? ORDER BY path').all(room);
  }

  attachment(room, path) {
    return this.db.prepare('SELECT data FROM attachments WHERE room=? AND path=?').get(room, path)?.data;
  }

  putAttachment(room, path, encoded) {
    if (!validAttachmentPath(path) || typeof encoded !== 'string') return 'invalid';
    if (encoded.length > 4 * Math.ceil(maxAttachmentBytes / 3)) return 'limit';
    const bytes = Buffer.from(encoded, 'base64');
    if (bytes.length > maxAttachmentBytes) return 'limit';
    if (!bytes.length || bytes.toString('base64') !== encoded) return 'invalid';
    const existing = this.db.prepare('SELECT (data=?) AS same FROM attachments WHERE room=? AND path=?').get(bytes, room, path);
    if (existing) return existing.same ? undefined : 'conflict';
    const usage = this.db.prepare('SELECT count(*) AS count,coalesce(sum(length(data)),0) AS size FROM attachments WHERE room=?').get(room);
    if (usage.count >= maxRoomAttachments || usage.size + bytes.length > maxRoomAttachmentBytes) return 'limit';
    // Only recognized raster formats are eligible for inline display. SVG,
    // PDF and other file contents are offered as downloads.
    let mime = 'application/octet-stream';
    if (/\.png$/i.test(path) && bytes.subarray(0, 8).toString('hex') === '89504e470d0a1a0a') mime = 'image/png';
    if (/\.jpe?g$/i.test(path) && bytes.subarray(0, 3).toString('hex') === 'ffd8ff') mime = 'image/jpeg';
    if (/\.gif$/i.test(path) && /^GIF8[79]a$/.test(bytes.subarray(0, 6).toString('ascii'))) mime = 'image/gif';
    if (/\.webp$/i.test(path) && bytes.subarray(0, 4).toString() === 'RIFF' && bytes.subarray(8, 12).toString() === 'WEBP') mime = 'image/webp';
    this.db.prepare('INSERT INTO attachments VALUES (?,?,?,?)').run(room, path, mime, bytes);
  }

  // Validate in a disposable document. Only publish/ack after the durable write.
  replaceRange(room, target, replacement) {
    const doc = new Y.Doc();
    try {
      const body = doc.getText('markdown');
      Y.applyUpdate(doc, this.snapshot(room).state);
      const range = resolveSharedRange(body, target);
      if (!range) return;
      const vector = Y.encodeStateVector(doc);
      doc.transact(() => { body.delete(range.from, range.to - range.from); body.insert(range.from, replacement); });
      const diff = Y.encodeStateAsUpdate(doc, vector);
      if (!this.apply(room, diff)) throw new Error('Invalid edit');
      return diff;
    } finally { doc.destroy(); }
  }

  apply(room, bytes) {
    if (bytes.length > maxSharedStateBytes) throw new DocumentLimitError('history-limit');
    const doc = new Y.Doc();
    try {
      const body = doc.getText('markdown');
      Y.applyUpdate(doc, this.snapshot(room).state);
      Y.applyUpdate(doc, bytes);
      if (doc.store.pendingStructs || doc.store.pendingDs || doc.share.size !== 1 || Object.keys(body.getAttributes()).length
        || body.toDelta().some(op => typeof op.insert !== 'string' || op.attributes || op.insert.includes('\r'))) return false;
      if (body.length > maxSharedTextBytes || Buffer.byteLength(body.toString()) > maxSharedTextBytes) throw new DocumentLimitError('text-limit');
      const state = Y.encodeStateAsUpdate(doc);
      if (state.length > maxSharedStateBytes) throw new DocumentLimitError('history-limit');
      this.db.prepare('UPDATE rooms SET state=? WHERE id=?').run(state, room);
      return true;
    } finally { doc.destroy(); }
  }
}
