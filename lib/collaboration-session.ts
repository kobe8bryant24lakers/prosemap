import * as Y from 'yjs';
import { fromBase64, toBase64, toBase64UrlEncoded, toHexString } from 'lib0/buffer';
import * as encoding from 'lib0/encoding';
import { Awareness, applyAwarenessUpdate, removeAwarenessStates } from 'y-protocols/awareness';
import { collaborationProtocol, collaborationService, socketUrl, type SessionLink, type ServiceMode } from './collaboration-address.ts';
import { legacyTextBytes, maxReplyBytes, maxSharedTextBytes, serviceTextLimit, transferTimeout } from './collaboration-limits.ts';
import { t } from './i18n.ts';
import { attachmentFilename, attachmentMarkdown, maxAttachmentBytes, type SharedAttachment } from './collaboration-attachments.ts';
import { captureSharedRange, type SharedRange } from './shared-range.ts';

export type Role = 'owner' | 'edit' | 'read';
type Invite = { token: string; expires: number };
export type Invites = Record<'edit' | 'read', Invite | null>;
type User = { name: string; color: string };
type ServerMessage =
  | { type: 'service'; service: string; protocol: number; mode: ServiceMode; maxTextBytes?: number; attachments?: boolean; desktopHost?: boolean }
  | { type: 'ready'; role: Role; desktopHost?: boolean; title: string; state: string; vector: string; user: User; invites?: Invites; maxTextBytes?: number; attachments?: SharedAttachment[]; rename?: boolean; guardedEdits?: boolean }
  | { type: 'title'; title: string }
  | { type: 'replace-result'; request: number; error?: string }
  | { type: 'attachments'; attachments: SharedAttachment[] }
  | { type: 'attachment-result'; request: number; error?: string; data?: string }
  | { type: 'presence'; client: number; clock: number; user: User; cursor: unknown }
  | { type: 'gone'; client: number } | { type: 'invites'; invites: Invites }
  | { type: 'update'; data: string; author?: number; request?: number } | { type: 'ack'; seq: number }
  | { type: 'rejected'; reason?: 'text-limit' | 'history-limit' }
  | { type: 'created' | 'denied' | 'upload-ready' | 'pong' };
type Wire = { send: (message: object) => Promise<void>; close: () => void };

async function connectWire(origin: string, receive: (m: ServerMessage) => void, closed: (code?: number) => void): Promise<Wire> {
  const url = socketUrl(origin);
  const parse = (raw: string) => {
    try { receive(JSON.parse(raw)); } catch { closed(4400); }
  };
  if ('__TAURI_INTERNALS__' in window) {
    const { default: NativeSocket } = await import('@tauri-apps/plugin-websocket');
    const socket = await NativeSocket.connect(url, { maxMessageSize: maxReplyBytes, maxFrameSize: 16 * 1024 * 1024 });
    const stop = socket.addListener(m => {
      if (m.type === 'Text') parse(m.data);
      else if (m.type === 'Close') closed(m.data?.code);
    });
    return { send: m => socket.send(JSON.stringify(m)), close: () => { stop(); void socket.disconnect().catch(() => {}); } };
  }
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.onmessage = event => parse(event.data);
    ws.onerror = () => reject(new Error('无法连接协作服务，请检查地址和网络。'));
    ws.onclose = event => { reject(new Error('无法连接协作服务，请检查地址和网络。')); closed(event.code); };
    ws.onopen = () => resolve({
      send: async m => { ws.send(JSON.stringify(m)); },
      close: () => { ws.onclose = null; ws.onmessage = null; ws.close(); },
    });
  });
}

export function newRoomLink(mode: ServiceMode, origin: string): SessionLink {
  return { mode, origin, room: toHexString(crypto.getRandomValues(new Uint8Array(16))), token: toBase64UrlEncoded(crypto.getRandomValues(new Uint8Array(32))) };
}

function transportConsent({ origin, mode }: SessionLink) {
  if (!origin.startsWith('http:')) return {};
  return mode === 'lan' ? { synthetic: true } : { allowPlaintext: true };
}

function requestOnce(origin: string, message: object, signal: AbortSignal, timeout: number, upload?: () => object) {
  return new Promise<ServerMessage>((resolve, reject) => {
    let wire: Wire | undefined;
    let done = false;
    const finish = (reply?: ServerMessage) => {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener('abort', cancel);
      wire?.close();
      if (reply) resolve(reply); else reject(new Error('无法连接协作服务，请检查地址和网络。'));
    };
    const cancel = () => finish();
    const timer = setTimeout(cancel, timeout);
    signal.addEventListener('abort', cancel, { once: true });
    if (signal.aborted) { cancel(); return; }
    void connectWire(origin, reply => {
      if (reply.type === 'upload-ready' && upload && wire) {
        const payload = upload();
        upload = undefined;
        void wire.send(payload).catch(cancel);
      } else finish(reply);
    }, cancel).then(async socket => {
      if (done) { socket.close(); return; }
      wire = socket;
      await wire.send(message);
    }).catch(cancel);
  });
}

export async function probeService(origin: string, mode: ServiceMode, signal: AbortSignal) {
  try {
    const reply = await requestOnce(origin, { type: 'probe' }, signal, 3500);
    // First-stage servers reply "denied" to unknown pre-authentication messages.
    if (reply.type === 'denied') return { status: 'legacy' } as const;
    if (reply.type !== 'service' || reply.service !== collaborationService || reply.protocol !== collaborationProtocol) return { status: 'incompatible' } as const;
    return { status: reply.mode === mode ? 'online' : 'wrong-mode', maxTextBytes: serviceTextLimit(reply.maxTextBytes), attachments: reply.attachments === true, desktopHost: reply.desktopHost === true } as const;
  } catch { return { status: 'offline' } as const; }
}

function encodeBase64(bytes: Uint8Array) {
  // Multiples of three can be joined without padding between chunks. Bound
  // intermediate strings in browsers when serializing a large offline update.
  const chunkSize = 48 * 1024;
  if (bytes.length <= chunkSize) return toBase64(bytes);
  const parts = [];
  for (let i = 0; i < bytes.length; i += chunkSize) parts.push(toBase64(bytes.subarray(i, i + chunkSize)));
  return parts.join('');
}

export async function createSharedCopy(link: SessionLink, key: string, title: string, markdown: string, signal: AbortSignal, limit: number) {
  const bytes = new TextEncoder().encode(markdown);
  if (bytes.length > maxSharedTextBytes) throw new Error(t('共享正文不能超过 10 MiB（UTF-8）。'));
  if (bytes.length > limit) throw new Error(t('此服务的正文上限为 2 MiB。请更新协作服务后重试。'));
  const access = { mode: link.mode, ...transportConsent(link) };
  const copy = { type: 'create', ...access, room: link.room, token: link.token, title };
  const reply = bytes.length > legacyTextBytes
    ? await requestOnce(link.origin, { type: 'prepare-create', key, ...access }, signal, transferTimeout, () => ({ ...copy, markdownUtf8: encodeBase64(bytes) }))
    : await requestOnce(link.origin, { ...copy, key, markdown }, signal, 12000);
  if (reply.type === 'rejected' && reply.reason === 'text-limit') throw new Error(t('共享正文不能超过 10 MiB（UTF-8）。'));
  if (reply.type !== 'created') throw new Error(t('创建失败，请检查服务模式和创建密钥。'));
}

export type SessionStatus = 'connecting' | 'online' | 'offline' | 'denied' | 'rejected';
export type SessionState = { status: SessionStatus; role?: Role; title: string; dirty: boolean; people: number; invites: Invites;
  maxTextBytes?: number; rejection?: 'text-limit' | 'history-limit'; attachments?: SharedAttachment[]; rename?: boolean; guardedEdits?: boolean; desktopHost?: boolean };
const network = Symbol('network');

export class SharedSession {
  readonly doc = new Y.Doc();
  readonly body = this.doc.getText('markdown');
  readonly awareness = new Awareness(this.doc);
  readonly link: SessionLink;
  state: SessionState = { status: 'connecting', title: '', dirty: false, people: 0, invites: { edit: null, read: null } };
  private changed: (s: SessionState) => void;
  private readonly displayName: string;
  private wire?: Wire;
  private epoch = 0;
  private retry = 0;
  private timer?: ReturnType<typeof setTimeout>;
  private heartbeat?: ReturnType<typeof setInterval>;
  private queue: Uint8Array[] = [];
  private seq = 0;
  private inFlight = 0;
  private attachmentRequest = 0;
  private attachmentReplies = new Map<number, (data?: string, error?: string) => void>();
  private attachmentCache = new Map<string, Promise<Blob>>();
  readonly confirmedEdit = Symbol('confirmed local edit');
  private editRequest = 0;
  private editReplies = new Map<number, (error?: string) => void>();

  constructor(link: SessionLink, changed: (s: SessionState) => void, displayName: string) {
    this.link = link;
    this.changed = changed;
    this.displayName = displayName;
    this.doc.on('update', (update: Uint8Array, origin: unknown) => {
      if (origin === network || origin === this.confirmedEdit) return;
      this.set({ dirty: true });
      if (this.state.status === 'online') { this.queue.push(update); this.flush(); }
    });
    this.awareness.on('update', (_changes: unknown, origin: unknown) => {
      if (origin !== 'local' || this.state.status !== 'online') return;
      this.send({ type: 'presence', clock: this.awareness.meta.get(this.doc.clientID)?.clock, cursor: this.awareness.getLocalState()?.cursor ?? null });
    });
    this.awareness.on('change', () => {
      const people = this.awareness.getStates().size;
      if (people !== this.state.people) this.set({ people });
    });
  }

  private set(patch: Partial<SessionState>) {
    this.state = { ...this.state, ...patch };
    this.changed(this.state);
  }

  private send(m: object) {
    const epoch = this.epoch;
    void this.wire?.send(m).catch(() => { if (epoch === this.epoch) this.disconnected(); });
  }

  private flush() {
    if (this.inFlight || !this.queue.length || this.state.status !== 'online') return;
    const data = this.queue.length === 1 ? this.queue[0] : Y.mergeUpdates(this.queue);
    this.queue = [];
    this.inFlight = ++this.seq;
    this.send({ type: 'update', seq: this.inFlight, data: encodeBase64(data) });
  }

  private receive(m: ServerMessage) {
    switch (m.type) {
      case 'denied': this.disconnected(4403); break;
      case 'rejected': {
        const limit = this.state.maxTextBytes ?? legacyTextBytes;
        const rejection = m.reason ?? (this.state.dirty && new TextEncoder().encode(this.body.toString()).length > limit ? 'text-limit' : undefined);
        this.set({ rejection });
        this.disconnected(4400); break;
      }
      case 'ready': {
        Y.applyUpdate(this.doc, fromBase64(m.state), network);
        this.retry = 0;
        this.set({ status: 'online', role: m.role, title: m.title, desktopHost: m.desktopHost === true, rename: m.rename === true, maxTextBytes: serviceTextLimit(m.maxTextBytes), guardedEdits: m.guardedEdits === true, attachments: m.attachments, invites: m.invites ?? { edit: null, read: null } });
        this.awareness.setLocalStateField('user', m.user);
        if (this.state.dirty && m.role !== 'read') {
          this.queue.push(Y.encodeStateAsUpdate(this.doc, fromBase64(m.vector)));
          this.flush();
        }
        break;
      }
      case 'update': Y.applyUpdate(this.doc, fromBase64(m.data), m.author === this.doc.clientID && this.editReplies.has(m.request ?? -1) ? this.confirmedEdit : network); break;
      case 'replace-result': this.editReplies.get(m.request)?.(m.error); break;
      case 'ack':
        if (m.seq === this.inFlight) {
          this.inFlight = 0;
          if (this.queue.length) this.flush(); else this.set({ dirty: false });
        }
        break;
      case 'presence': {
        // The service assigns each socket its own identity and sanitizes its cursor.
        if (m.client === this.doc.clientID || !/^#[0-9a-f]{6}$/i.test(m.user.color)) break;
        const encoder = encoding.createEncoder();
        encoding.writeVarUint(encoder, 1);
        encoding.writeVarUint(encoder, m.client);
        encoding.writeVarUint(encoder, m.clock);
        encoding.writeVarString(encoder, JSON.stringify({ user: m.user, cursor: m.cursor }));
        applyAwarenessUpdate(this.awareness, encoding.toUint8Array(encoder), network);
        break;
      }
      case 'gone': removeAwarenessStates(this.awareness, [m.client], network); break;
      case 'title': this.set({ title: m.title }); break;
      case 'attachments': this.set({ attachments: m.attachments }); break;
      case 'attachment-result': this.attachmentReplies.get(m.request)?.(m.data, m.error); break;
      case 'invites': this.set({ invites: m.invites }); break;
    }
  }

  connect() {
    this.resetWire();
    const epoch = this.epoch;
    this.set({ status: this.state.role ? 'offline' : 'connecting' });
    let lastSeen = Date.now();
    this.heartbeat = setInterval(() => {
      if (Date.now() - lastSeen > (this.state.status === 'online' ? 35000 : this.wire ? transferTimeout : 12000)) this.disconnected();
      else if (this.state.status === 'online') this.send({ type: 'ping' });
    }, 5000);
    void connectWire(this.link.origin, m => {
      if (this.epoch !== epoch) return;
      lastSeen = Date.now();
      this.receive(m);
    }, code => { if (this.epoch === epoch) this.disconnected(code); }).then(wire => {
      if (this.epoch !== epoch) { wire.close(); return; }
      this.wire = wire;
      const { mode, room, token } = this.link;
      this.send({ type: 'join', mode, room, token, client: this.doc.clientID,
        ...(this.displayName && { displayName: this.displayName }), ...transportConsent(this.link) });
    }).catch(() => { if (this.epoch === epoch) this.disconnected(); });
  }

  invite(role: 'edit' | 'read', action: 'issue' | 'revoke') {
    if (this.state.role === 'owner' && this.state.status === 'online') this.send({ type: 'invite', role, action });
  }

  private requestAttachment(message: object) {
    return new Promise<string | undefined>((resolve, reject) => {
      if (this.state.status !== 'online' || !this.state.attachments) { reject(new Error(t('请连接支持附件的协作服务。'))); return; }
      const request = ++this.attachmentRequest;
      const timer = setTimeout(() => finish(undefined, 'offline'), transferTimeout);
      const finish = (data?: string, error?: string) => {
        clearTimeout(timer);
        this.attachmentReplies.delete(request);
        if (error) {
          const messages: Record<string, string> = { conflict: '此路径已有不同的附件。', limit: '附件超过单文件或文档附件总额。', missing: '此附件未共享。', readonly: '只读成员不能上传附件。', offline: '附件传输中断，连接后可重试。' };
          reject(new Error(t(messages[error] ?? '附件格式或路径无效。')));
        } else resolve(data);
      };
      this.attachmentReplies.set(request, finish);
      this.send({ ...message, request });
    });
  }

  async uploadAttachment(path: string, file: File) {
    if (this.state.role === 'read') throw new Error(t('只读成员不能上传附件。'));
    if (!file.size || file.size > maxAttachmentBytes) throw new Error(t('请选择 1 字节至 10 MiB 的附件。'));
    const data = encodeBase64(new Uint8Array(await file.arrayBuffer()));
    await this.requestAttachment({ type: 'attachment-put', path, data });
  }

  async insertAttachmentLinks(paths: string[], target?: SharedRange) {
    if (this.state.status !== 'online' || this.state.role === 'read') throw new Error(t('附件传输中断，连接后可重试。'));
    const links = paths.map(path => {
      const asset = this.state.attachments?.find(a => a.path === path);
      if (!asset) throw new Error(t('附件传输中断，连接后可重试。'));
      return attachmentMarkdown(asset);
    });
    const reference = '\n\n' + links.join('\n\n') + (target ? '\n\n' : '');
    const encoder = new TextEncoder();
    if (encoder.encode(this.body.toString()).length + encoder.encode(reference).length > (this.state.maxTextBytes ?? legacyTextBytes)) throw new Error(t('附件已共享，正文已满。可从附件列表下载。'));
    const at = target ?? captureSharedRange(this.body, this.body.length, this.body.length);
    // The server commits this insertion before distributing it, including to the uploader.
    // A permission, quota or history rejection leaves every participant's text intact.
    if (!this.state.guardedEdits) throw new Error(t('请先连接新版服务并等待正文同步。'));
    await this.requestEdit({ type: 'replace-range', ...at, replacement: reference }, '附件已共享，插入位置已变化。可从共享附件打开文件。');
  }

  getAttachment(asset: SharedAttachment) {
    const cached = this.attachmentCache.get(asset.path);
    if (cached) return cached;
    const result = this.fetchAttachment(asset);
    this.attachmentCache.set(asset.path, result);
    void result.catch(() => { if (this.attachmentCache.get(asset.path) === result) this.attachmentCache.delete(asset.path); });
    return result;
  }

  private async fetchAttachment(asset: SharedAttachment) {
    const data = await this.requestAttachment({ type: 'attachment-get', path: asset.path });
    if (!data || data.length !== Math.ceil(asset.size / 3) * 4 || asset.size > maxAttachmentBytes) throw new Error(t('附件格式或路径无效。'));
    const bytes = new Uint8Array(fromBase64(data));
    if (bytes.byteLength !== asset.size) throw new Error(t('附件格式或路径无效。'));
    return new Blob([bytes], { type: asset.mime });
  }

  async downloadAttachment(asset: SharedAttachment) {
    const blob = await this.getAttachment(asset);
    const name = attachmentFilename(asset.path);
    if ('__TAURI_INTERNALS__' in window) {
      const { invoke } = await import('@tauri-apps/api/core');
      await invoke('export_shared_attachment', { name, data: encodeBase64(new Uint8Array(await blob.arrayBuffer())) });
      return;
    }
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 30000);
  }

  captureArchive() {
    const epoch = this.epoch;
    const assertReadable = () => {
      if (epoch !== this.epoch || this.state.status !== 'online' || !this.state.role || !this.state.attachments) {
        throw new Error(t('请连接支持附件的协作服务。'));
      }
    };
    assertReadable();
    return {
      title: this.state.title, markdown: this.body.toString(), attachments: [...this.state.attachments!],
      assertReadable, read: (asset: SharedAttachment) => this.getAttachment(asset),
    };
  }

  async replaceRange(target: SharedRange, replacement: string) {
    if (this.state.role === 'read') throw new Error(t('只读'));
    if (!this.state.guardedEdits || this.state.status !== 'online' || this.state.dirty) throw new Error(t('请先连接新版服务并等待正文同步。'));
    return this.requestEdit({ type: 'replace-range', ...target, replacement });
  }

  async rename(previous: string, title: string) {
    if (this.state.role !== 'owner' || !this.state.rename || this.state.status !== 'online') throw new Error(t('请先连接新版服务并等待正文同步。'));
    return this.requestEdit({ type: 'rename', previous, title });
  }

  private requestEdit(message: object, conflict = '目标内容已变化。请重新选择并生成建议。') {
    return new Promise<void>((resolve, reject) => {
      const request = ++this.editRequest;
      const timer = setTimeout(() => finish('offline'), transferTimeout);
      const finish = (reason?: string) => {
        clearTimeout(timer); this.editReplies.delete(request);
        const errors: Record<string, string> = { conflict, 'title-changed': '文档名称已变化。请重新打开并核对。', 'invalid-title': '请输入 1 至 100 个字符的文档名称。', readonly: '只读', 'range-limit': '该编辑范围过大，请缩小选区。',
          'text-limit': '共享正文不能超过 10 MiB（UTF-8）。', 'history-limit': '协作历史已达上限。请导出正文并创建新的共享副本。' };
        if (reason) reject(new Error(t(errors[reason] ?? '连接中断，请重连后核对正文。'))); else resolve();
      };
      this.editReplies.set(request, finish);
      this.send({ ...message, request });
    });
  }

  private resetWire() {
    this.epoch++;
    for (const finish of this.attachmentReplies.values()) finish(undefined, 'offline');
    for (const finish of this.editReplies.values()) finish('offline');
    this.attachmentCache.clear();
    clearTimeout(this.timer);
    clearInterval(this.heartbeat);
    this.wire?.close();
    this.wire = undefined;
    this.queue = [];
    this.inFlight = 0;
  }

  private disconnected(code?: number) {
    this.resetWire();
    const status = code === 4403 ? 'denied' : (code === 4400 || code === 1009) ? 'rejected' : 'offline';
    this.set({ status });
    removeAwarenessStates(this.awareness, [...this.awareness.getStates().keys()].filter(id => id !== this.doc.clientID), network);
    if (status === 'offline') this.timer = setTimeout(() => this.connect(), Math.min(10000, 500 * 2 ** this.retry++));
  }

  destroy() {
    this.resetWire();
    this.changed = () => {};
    this.doc.destroy();
  }
}
