import { lazy, Suspense, useEffect, useState } from 'react';
import { Download, X } from 'lucide-react';
import { attachmentFilename, attachmentPreviewKind, type SharedAttachment } from '@/lib/collaboration-attachments';
import type { SharedSession } from '@/lib/collaboration-session';
import { t, uiMessage } from '@/lib/i18n';
import { useModalFocus } from '@/lib/use-modal-focus';
import { RoomImage } from './SharedAttachmentPreview';

const PdfPages = lazy(() => import('./SharedPdfPages').catch(() => ({
  default: () => <p role="status">{t('此文件无法预览，可下载后查看。')}</p>,
})));
const textLimit = 128 * 1024;

export default function SharedAttachmentViewer({ session, asset, close }: { session: SharedSession; asset: SharedAttachment; close: () => void }) {
  const dialog = useModalFocus(close);
  const name = attachmentFilename(asset.path), kind = attachmentPreviewKind(asset);
  const [pdf, setPdf] = useState<Uint8Array<ArrayBuffer>>(), [text, setText] = useState<string>();
  const [error, setError] = useState('');
  const { path, mime, size } = asset;
  useEffect(() => {
    if (kind !== 'pdf' && kind !== 'text') return;
    let live = true;
    void (async () => {
      const blob = await session.getAttachment({ path, mime, size });
      if (kind === 'pdf') {
        if (await blob.slice(0, 5).text() !== '%PDF-') throw new Error(t('此文件无法预览，可下载后查看。'));
        const bytes = new Uint8Array(await blob.arrayBuffer());
        if (live) setPdf(bytes);
      } else {
        const bytes = await blob.slice(0, textLimit).arrayBuffer();
        // At the preview boundary a UTF-8 character can span two slices.
        let value: string;
        try { value = new TextDecoder('utf-8', { fatal: true }).decode(bytes, { stream: size > textLimit }); }
        catch { throw new Error(t('此文件无法预览，可下载后查看。')); }
        if (value.includes('\0')) throw new Error(t('此文件无法预览，可下载后查看。'));
        if (live) setText(value);
      }
    })().catch(e => { if (live) setError(uiMessage(e instanceof Error ? e.message : String(e))); });
    return () => { live = false; };
  }, [session, path, mime, size, kind]);
  async function download() {
    try { await session.downloadAttachment(asset); }
    catch (e) { setError(uiMessage(e instanceof Error ? e.message : String(e))); }
  }
  return <div className="modal-backdrop shared-viewer-backdrop"><section ref={dialog} className="collab-dialog shared-attachment-viewer" role="dialog" aria-modal="true" aria-labelledby="room-file-title" tabIndex={-1}>
    <header><h2 id="room-file-title">{name}</h2><button className="icon-button" type="button" onClick={close} aria-label={t('关闭')}><X size={17}/></button></header>
    <div className="shared-file-content">
      {kind === 'image' && <RoomImage session={session} asset={asset} alt={name}/>}
      {kind === 'text' && text !== undefined && <>{size > textLimit && <p role="status">{t('预览显示前 128 KiB，下载可查看全文。')}</p>}<pre>{text}</pre></>}
      {kind === 'pdf' && pdf && <Suspense fallback={<p role="status">{t('正在加载附件…')}</p>}><PdfPages bytes={pdf} name={name}/></Suspense>}
      {!error && ((kind === 'text' && text === undefined) || (kind === 'pdf' && !pdf)) && <p role="status">{t('正在加载附件…')}</p>}
      {kind === 'download' && <p>{t('此格式可下载后用本机应用打开。')}</p>}
      {error && <p role="alert">{error}</p>}
    </div>
    <footer><button className="header-button" type="button" onClick={() => void download()}><Download size={15}/>{t('下载附件 {0}', name)}</button></footer>
  </section></div>;
}
