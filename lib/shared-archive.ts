import { Zip, ZipPassThrough } from 'fflate';
import { maxAttachmentBytes, maxRoomAttachmentBytes, maxRoomAttachments, validAttachmentPath, type SharedAttachment } from './collaboration-attachments.ts';
import { maxSharedTextBytes } from './collaboration-limits.ts';
import { safeDocumentName } from './editor.ts';
import { t } from './i18n.ts';
import { attachmentReferences } from './shared-attachment-references.ts';

const utf8 = new TextEncoder();
const deviceName = /^(?:con|prn|aux|nul|com[1-9¹²³]|lpt[1-9¹²³]|conin\$|conout\$)(?:\.|$)/i;
const pathKey = (path: string) => path.normalize('NFC').toUpperCase();

function portablePart(part: string) {
  return !deviceName.test(part) && !part.endsWith('.') && !/[\uD800-\uDFFF]/u.test(part) && utf8.encode(part).length <= 255;
}

export type ArchiveSource = {
  title: string;
  markdown: string;
  attachments: readonly SharedAttachment[];
  assertReadable: () => void;
  read: (asset: SharedAttachment) => Promise<Blob>;
};

export function planSharedArchive(source: ArchiveSource) {
  source.assertReadable();
  const { attachments, markdown } = source;
  const body = utf8.encode(markdown);
  if (body.length > maxSharedTextBytes) throw new Error(t('共享正文不能超过 10 MiB（UTF-8）。'));
  if (attachments.length > maxRoomAttachments) throw new Error(t('附件超过单文件或文档附件总额。'));
  const entries = new Map<string, { path: string; directory: boolean }>();
  let size = 0;
  for (const asset of attachments) {
    size += asset.size;
    if (!Number.isSafeInteger(asset.size) || asset.size < 1 || asset.size > maxAttachmentBytes || size > maxRoomAttachmentBytes) {
      throw new Error(t('附件超过单文件或文档附件总额。'));
    }
    if (!validAttachmentPath(asset.path) || !asset.path.split('/').every(portablePart)) {
      throw new Error(t('附件路径无法安全解压：{0}', asset.path));
    }
    const parts = asset.path.split('/');
    let path = '';
    for (const [i, part] of parts.entries()) {
      path = path ? path + '/' + part : part;
      const directory = i < parts.length - 1;
      const key = pathKey(path);
      const previous = entries.get(key);
      if (previous && !(previous.directory && directory && previous.path === path)) {
        throw new Error(t('附件路径冲突：{0} 与 {1}', previous.path, path));
      }
      entries.set(key, { path, directory });
    }
  }
  const shared = new Set(attachments.map(asset => asset.path));
  const references = /\]|<(?:a|img)\s/i.test(markdown) ? attachmentReferences(markdown) : [];
  const missing = references.filter(path => !shared.has(path));
  const reserved = new Set([...entries.keys(), ...missing.map(path => pathKey(path.split('/')[0]))]);
  let stem = safeDocumentName(source.title).replace(/^[. ]+|[\p{Cc}\p{Bidi_Control}]/gu, '') + '-shared';
  if (!portablePart(stem + '-999.md')) stem = 'document-shared';
  let documentName = stem + '.md';
  for (let n = 2; reserved.has(pathKey(documentName)); n++) documentName = stem + '-' + n + '.md';
  return { source, body, documentName, archiveName: stem + '.zip', missing };
}

export async function buildSharedArchive(plan: ReturnType<typeof planSharedArchive>, progress: (done: number, total: number) => void) {
  const { source } = plan;
  source.assertReadable();
  const chunks: BlobPart[] = [];
  const zip = new Zip((error, chunk) => {
    if (error) throw error;
    // All inputs are owned ArrayBuffers. Keep the stored ZIP entries as views until delivery.
    chunks.push(chunk as Uint8Array<ArrayBuffer>);
  });
  function add(name: string, bytes: Uint8Array) {
    const entry = new ZipPassThrough(name);
    zip.add(entry);
    entry.push(bytes, true);
  }
  try {
    add(plan.documentName, plan.body);
    const total = source.attachments.length;
    for (const [index, asset] of source.attachments.entries()) {
      source.assertReadable();
      progress(index, total);
      let bytes: ArrayBuffer;
      try {
        const blob = await source.read(asset);
        if (blob.size !== asset.size) throw new Error();
        bytes = await blob.arrayBuffer();
      } catch {
        throw new Error(t('未能完整读取附件「{0}」。请检查连接后重试。', asset.path));
      }
      source.assertReadable();
      add(asset.path, new Uint8Array(bytes));
    }
    zip.end();
    return new Blob(chunks, { type: 'application/zip' });
  } catch (error) {
    zip.terminate();
    throw error;
  }
}
