export const attachmentExtension = /\.(?:xlsx?|xlsm|xlsb|csv|tsv|ods|numbers|docx?|odt|rtf|pages|pptx?|odp|pdf|txt|md|markdown|mdown|mkdn|log|json|png|jpe?g|gif|webp|bmp|svg|avif|tiff?|mp3|wav|m4a|ogg|flac|mp4|mov|webm|mkv|zip)$/i;
export const maxAttachmentBytes = 10 * 1024 * 1024;
export const maxRoomAttachmentBytes = 64 * 1024 * 1024;
export const maxRoomAttachments = 32;
export type SharedAttachment = { path: string; size: number; mime: string };
export type SelectedAttachment = { path: string; file: File };

// Room identifiers only. No attachment path is ever passed to a filesystem.
export function validAttachmentPath(path: unknown): path is string {
  return typeof path === 'string' && path.length <= 240 && attachmentExtension.test(path)
    && !/[\\:*?"<>|\p{Cc}\p{Bidi_Control}]/u.test(path)
    && path.split('/').every(part => part.trim() === part && part !== '' && part !== '.' && part !== '..');
}

export function referencedAttachment(url: string) {
  try {
    const path = decodeURIComponent(url.split(/[?#]/, 1)[0]).replace(/^\.\//, '');
    return validAttachmentPath(path) ? path : undefined;
  } catch { return undefined; }
}

export function newAttachmentPath(name: string) {
  const bytes = crypto.getRandomValues(new Uint8Array(8));
  const id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  return 'attachments/' + id + '/' + name;
}

export function attachmentFilename(path: string) { return path.slice(path.lastIndexOf('/') + 1); }

export function attachmentMarkdown(asset: SharedAttachment) {
  const label = attachmentFilename(asset.path).replace(/[\\[\]]/g, '\\$&');
  const url = asset.path.split('/').map(part => encodeURIComponent(part).replaceAll('(', '%28').replaceAll(')', '%29')).join('/');
  return (asset.mime.startsWith('image/') ? '!' : '') + '[' + label + '](' + url + ')';
}
