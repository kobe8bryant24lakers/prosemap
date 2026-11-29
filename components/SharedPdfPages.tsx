import { useEffect, useRef, useState } from 'react';
import { AnnotationMode, getDocument, PDFWorker } from 'pdfjs-dist/legacy/build/pdf.mjs';
import PdfWorker from 'pdfjs-dist/legacy/build/pdf.worker.mjs?worker';
import type { PDFDocumentProxy, RenderTask } from 'pdfjs-dist/types/src/display/api';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { t } from '@/lib/i18n';

function PdfPage({ doc, page, name }: { doc: PDFDocumentProxy; page: number; name: string }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [status, setStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  useEffect(() => {
    let live = true, render: RenderTask | undefined;
    void (async () => {
      const model = await doc.getPage(page);
      const canvas = ref.current;
      if (!live || !canvas) return;
      const { width, height } = model.getViewport({ scale: 1 });
      if (!Number.isFinite(width * height) || width <= 0 || height <= 0) throw new Error();
      const viewport = model.getViewport({ scale: Math.min(2, 1600 / width, 2000 / height) });
      canvas.width = Math.max(1, Math.ceil(viewport.width));
      canvas.height = Math.max(1, Math.ceil(viewport.height));
      render = model.render({ canvas, viewport, annotationMode: AnnotationMode.DISABLE });
      await render.promise;
      if (live) setStatus('ready');
    })().catch(() => { if (live) setStatus('error'); });
    return () => { live = false; render?.cancel(); };
  }, [doc, page]);
  return <>{status !== 'ready' && <p role="status">{status === 'loading' ? t('正在加载附件…') : t('此文件无法预览，可下载后查看。')}</p>}
    <canvas ref={ref} hidden={status !== 'ready'} role="img" aria-label={t('{0}，第 {1} 页', name, page)}/></>;
}

export default function SharedPdfPages({ bytes, name }: { bytes: Uint8Array<ArrayBuffer>; name: string }) {
  const [doc, setDoc] = useState<PDFDocumentProxy>(), [page, setPage] = useState(1), [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    let port: Worker | undefined, worker: PDFWorker | undefined, task: ReturnType<typeof getDocument> | undefined;
    const failure = () => { if (live) setFailed(true); };
    void (async () => {
      port = new PdfWorker();
      worker = PDFWorker.create({ port });
      // Only authenticated bytes enter the renderer. The canvas has no actions, forms or link layer.
      task = getDocument({ data: bytes.slice(), worker, useWorkerFetch: false, useWasm: false,
        enableXfa: false, disableFontFace: true, useSystemFonts: true, maxImageSize: 16_000_000 });
      port.addEventListener('error', failure);
      task.onPassword = failure;
      const result = await task.promise;
      if (live) setDoc(result);
    })().catch(failure);
    return () => {
      live = false;
      port?.removeEventListener('error', failure);
      const disposeWorker = () => { worker?.destroy(); port?.terminate(); };
      if (task) void task.destroy().catch(() => {}).finally(disposeWorker);
      else disposeWorker();
    };
  }, [bytes]);
  if (failed) return <p role="status">{t('此文件无法预览，可下载后查看。')}</p>;
  if (!doc) return <p role="status">{t('正在加载附件…')}</p>;
  return <>{doc.numPages > 1 && <nav className="shared-pdf-pages" aria-label={t('PDF 翻页')}>
    <button type="button" className="icon-button" disabled={page === 1} aria-label={t('上一页')} onClick={() => setPage(page - 1)}><ChevronLeft size={16}/></button>
    <span aria-live="polite">{t('第 {0} 页，共 {1} 页', page, doc.numPages)}</span>
    <button type="button" className="icon-button" disabled={page === doc.numPages} aria-label={t('下一页')} onClick={() => setPage(page + 1)}><ChevronRight size={16}/></button>
  </nav>}<PdfPage key={page} doc={doc} page={page} name={name}/></>;
}
