import { createContext, useContext, useEffect, useRef, useState, type ImgHTMLAttributes, type ReactNode } from 'react';
import { attachmentFilename, attachmentPreviewKind, referencedAttachment, type SharedAttachment } from '@/lib/collaboration-attachments';
import type { SharedSession } from '@/lib/collaboration-session';
import { SharedFiles } from '@/lib/shared-files-context';
import { t } from '@/lib/i18n';

type Size = Pick<ImgHTMLAttributes<HTMLImageElement>, 'width' | 'height'>;

const InAttachmentLink = createContext(false);

export function RoomImage({ session, asset, alt, width, height }: { session: SharedSession; asset: SharedAttachment; alt: string } & Size) {
  const img = useRef<HTMLImageElement>(null);
  const [failed, setFailed] = useState(false);
  const { path, mime, size } = asset;
  useEffect(() => {
    let live = true, url = '';
    void session.getAttachment({ path, mime, size }).then(blob => {
      if (live && img.current) { url = URL.createObjectURL(blob); img.current.src = url; }
    }).catch(() => { if (live) setFailed(true); });
    return () => { live = false; if (url) URL.revokeObjectURL(url); };
  }, [session, path, mime, size]);
  return failed ? <span role="status">{t('图片未能加载，可下载附件。')}</span>
    : <img ref={img} alt={alt} width={width} height={height} onError={() => setFailed(true)}/>;
}

export function SharedAttachmentPreview({ src, image, alt, width, height, children }: { src: string; image?: boolean; alt?: string; children?: ReactNode } & Size) {
  const files = useContext(SharedFiles), nested = useContext(InAttachmentLink);
  const path = referencedAttachment(src);
  const asset = files?.assets?.find(entry => entry.path === path);
  const label = children ?? (alt || (path && attachmentFilename(path)));
  if (!asset || !files) {
    const message = !path ? t('此引用无法作为房间附件打开。') : !files?.online ? t('连接后可加载附件。')
      : !files.assets ? t('此服务版本不支持附件。') : t('此附件尚未上传。');
    return <span className="shared-file-preview shared-file-missing">{label && <>{label} · </>}{message}
      {!nested && path && files?.online && files.assets && files.session.state.role !== 'read' &&
        <button type="button" onClick={() => files.attach(path)}>{t('选择文件共享')}</button>}
    </span>;
  }
  const raster = image && attachmentPreviewKind(asset) === 'image' && files.online;
  const content = raster ? <RoomImage key={asset.path} session={files.session} asset={asset} alt={alt || attachmentFilename(asset.path)} width={width} height={height}/> : label;
  if (nested) return <>{content}</>;
  return <span className="shared-file-preview"><button type="button" disabled={!files.online}
    aria-label={t('打开附件 {0}', asset.path)} onClick={e => { e.currentTarget.focus(); files.open(asset.path); }}>
    <InAttachmentLink.Provider value>{content}</InAttachmentLink.Provider>
  </button></span>;
}
