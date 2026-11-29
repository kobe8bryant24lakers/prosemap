import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { referencedAttachment, type SharedAttachment } from '@/lib/collaboration-attachments';
import type { SharedSession } from '@/lib/collaboration-session';
import { t } from '@/lib/i18n';

export const SharedFiles = createContext<{ session: SharedSession; assets: SharedAttachment[]; online: boolean } | null>(null);

export function SharedAttachmentPreview({ src, image, alt, children }: { src: string; image?: boolean; alt?: string; children?: ReactNode }) {
  const files = useContext(SharedFiles);
  const path = referencedAttachment(src);
  const asset = files?.assets.find(entry => entry.path === path);
  const [url, setUrl] = useState(''), [error, setError] = useState('');
  const inline = image && asset?.mime.startsWith('image/');
  const session = files?.session, online = files?.online;
  useEffect(() => {
    let visible = true, objectUrl = '';
    setUrl(''); setError('');
    if (inline && session && asset && online) void session.getAttachment(asset).then(blob => {
      if (visible) { objectUrl = URL.createObjectURL(blob); setUrl(objectUrl); }
    }).catch(() => { if (visible) setError(t('图片未能加载，可下载附件。')); });
    return () => { visible = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [inline, session, asset, online]);
  if (!asset || !session) return image
    ? <span className="preview-image-error">{alt && alt + ' — '}{t('共享会话不加载附件')}</span>
    : <span title={t('此附件未共享。')}>{children}</span>;
  async function download() {
    if (!session || !asset) return;
    try { await session.downloadAttachment(asset); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : t('附件传输中断，连接后可重试。')); }
  }
  return <span className="shared-file-preview">
    {url && <img src={url} alt={alt ?? asset.path} onError={() => { setUrl(''); setError(t('图片未能加载，可下载附件。')); }}/>}
    <button type="button" disabled={!online} onClick={() => void download()} aria-label={t('下载附件 {0}', asset.path)}>{children ?? t('下载附件 {0}', alt || asset.path)}</button>
    {error && <small role="status">{error}</small>}
  </span>;
}
