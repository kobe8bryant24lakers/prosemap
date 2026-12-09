import { useEffect, useRef, useState } from 'react';
import { FileArchive } from 'lucide-react';
import { toBase64 } from 'lib0/buffer';
import type { SharedSession } from '@/lib/collaboration-session';
import type { planSharedArchive } from '@/lib/shared-archive';
import { t, uiMessage } from '@/lib/i18n';
import ConfirmDialog from './ConfirmDialog';

type Plan = ReturnType<typeof planSharedArchive>;

export default function SharedZipExport({ session, busyUploading, notice }: {
  session: SharedSession; busyUploading: boolean; notice: (message: string) => void;
}) {
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Plan>();
  const mounted = useRef(true);
  useEffect(() => { mounted.current = true; return () => { mounted.current = false; }; }, []);
  const online = session.state.status === 'online' && !!session.state.attachments;

  async function exportZip(confirmed?: Plan) {
    if (busy) return;
    if (!online || busyUploading) {
      notice(t(online ? '请等待附件上传完成。' : '请连接支持附件的协作服务。'));
      return;
    }
    setBusy(true);
    setPending(undefined);
    notice(t('正在准备 ZIP…'));
    try {
      const source = confirmed?.source ?? session.captureArchive();
      const { planSharedArchive, buildSharedArchive } = await import('@/lib/shared-archive');
      const plan = confirmed ?? planSharedArchive(source);
      source.assertReadable();
      if (!confirmed && plan.missing.length) {
        setPending(plan);
        notice('');
        return;
      }
      const blob = await buildSharedArchive(plan, (done, total) => notice(t('正在读取附件 {0}/{1}…', done + 1, total)));
      source.assertReadable();
      if ('__TAURI_INTERNALS__' in window) {
        const { invoke } = await import('@tauri-apps/api/core');
        const bytes = await blob.arrayBuffer();
        source.assertReadable();
        const saved = await invoke<boolean>('export_shared_zip', bytes, {
          headers: { 'x-prosemap-name': toBase64(new TextEncoder().encode(plan.archiveName)) },
        });
        if (!saved) { if (mounted.current) notice(''); return; }
      } else {
        const url = URL.createObjectURL(blob);
        const link = document.createElement('a');
        link.href = url; link.download = plan.archiveName;
        document.body.append(link); link.click(); link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      if (mounted.current) notice(t('已导出 ZIP，包含正文和 {0} 个共享附件。', source.attachments.length));
    } catch (error) {
      if (mounted.current) notice(t('ZIP 导出失败。{0}', uiMessage(error instanceof Error ? error.message : String(error))));
    } finally {
      if (mounted.current) setBusy(false);
    }
  }
  return <>
    <button type="button" className="header-button" disabled={!online || busy || busyUploading}
      title={t(!online ? '请连接支持附件的协作服务。' : busyUploading ? '请等待附件上传完成。' : '导出 Markdown 和全部共享附件')} onClick={() => void exportZip()}>
      <FileArchive size={15} aria-hidden="true"/>{t('导出 ZIP')}
    </button>
    {pending && <ConfirmDialog title={t('部分引用的文件尚未共享')}
      message={t('正文中有 {0} 个引用没有对应的共享附件（如「{1}」）。这些链接会保留，仅打包已共享的文件。', pending.missing.length, pending.missing[0])}
      confirmLabel={t('导出已有内容')} cancelLabel={t('取消')} onConfirm={() => { setPending(undefined); void exportZip(pending); }} onCancel={() => setPending(undefined)}/>}
  </>;
}
