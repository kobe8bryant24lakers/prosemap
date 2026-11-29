import { useMemo, useState } from 'react';
import { Download, Paperclip, X } from 'lucide-react';
import { attachmentFilename, attachmentMarkdown, maxAttachmentBytes, maxRoomAttachments, maxRoomAttachmentBytes, validAttachmentPath, type SelectedAttachment, type SharedAttachment } from '@/lib/collaboration-attachments';
import { attachmentReferences } from '@/lib/shared-attachment-references';
import { maxSharedTextBytes } from '@/lib/collaboration-limits';
import type { SharedSession } from '@/lib/collaboration-session';
import { t, uiMessage } from '@/lib/i18n';
import { useModalFocus } from '@/lib/use-modal-focus';

function fileError(file: File) {
  if (!file.size || file.size > maxAttachmentBytes) return t('请选择 1 字节至 10 MiB 的附件。');
  if (!validAttachmentPath(file.name)) return t('附件格式或路径无效。');
  return '';
}

function ReferenceFiles({ markdown, included, disabled, choose }: { markdown: string; included: string[]; disabled?: boolean; choose: (path: string, file?: File) => void }) {
  const paths = useMemo(() => attachmentReferences(markdown), [markdown]);
  if (!paths.length) return <p className="collab-detail">{t('正文中没有可选的相对附件引用。')}</p>;
  return <div className="shared-reference-files">{paths.map(path => <label key={path}>{path}
    {included.includes(path) ? <span>{t('已选择或已共享')}</span> :
      <input type="file" disabled={disabled} aria-label={t('为 {0} 选择文件', path)} onChange={e => {
        const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; if (file) choose(path, file);
      }}/>}
  </label>)}</div>;
}

export function ShareReferencedFiles({ markdown, enabled, busy, selected, change }: {
  markdown: string; enabled: boolean; busy: boolean; selected: SelectedAttachment[]; change: (files: SelectedAttachment[]) => void;
}) {
  const [open, setOpen] = useState(false), [error, setError] = useState('');
  function choose(path: string, file?: File) {
    if (!file) return;
    const next = [...selected.filter(entry => entry.path !== path), { path, file }];
    const message = fileError(file) || (next.length > maxRoomAttachments || next.reduce((sum, f) => sum + f.file.size, 0) > maxRoomAttachmentBytes ? t('附件超过单文件或文档附件总额。') : '');
    setError(message);
    if (!message) change(next);
  }
  return <details className="shared-file-options" open={open} onToggle={e => setOpen(e.currentTarget.open)}>
    <summary>{selected.length ? t('随文档共享的附件（{0}）', selected.length) : t('随文档共享附件（可选）')}</summary>
    {open && (enabled ? <><p>{t('逐项选择要共享的本机文件。每个文件最多 10 MiB，每份文档最多 32 个、共 64 MiB。')}</p>
      <ReferenceFiles markdown={markdown} included={selected.map(f => f.path)} choose={choose} disabled={busy}/>
      {selected.map(f => <button type="button" key={f.path} className="collab-text-button" disabled={busy} onClick={() => change(selected.filter(item => item !== f))}>{t('移除 {0}', f.path)}</button>)}
    </> : <p>{t('请连接支持附件的协作服务。')}</p>)}
    {error && <p role="alert" className="collab-error">{error}</p>}
  </details>;
}

export function AttachmentDialog({ session, pending, uploading, uploadError, retry, close }: {
  session: SharedSession; pending: SelectedAttachment[]; uploading: boolean; uploadError: string; retry: () => void; close: () => void;
}) {
  const dialog = useModalFocus(close);
  const [busy, setBusy] = useState(false), [error, setError] = useState('');
  const [references, setReferences] = useState(false);
  const [source] = useState(() => session.body.toString());
  const assets = session.state.attachments ?? [];
  const canWrite = session.state.role !== 'read' && session.state.status === 'online';
  async function upload(path: string | undefined, file?: File) {
    if (!file || busy || !canWrite) return;
    setError(''); setBusy(true);
    try {
      const invalid = fileError(file);
      if (invalid) throw new Error(invalid);
      const bytes = crypto.getRandomValues(new Uint8Array(8));
      const id = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
      const destination = path ?? 'attachments/' + id + '/' + file.name;
      await session.uploadAttachment(destination, file);
      if (!path) {
        const asset = session.state.attachments?.find(a => a.path === destination);
        if (!asset) throw new Error(t('附件传输中断，连接后可重试。'));
        const suffix = '\n\n' + attachmentMarkdown(asset);
        if (new TextEncoder().encode(session.body.toString() + suffix).length > maxSharedTextBytes) throw new Error(t('附件已共享，正文已满。可从附件列表下载。'));
        session.body.insert(session.body.length, suffix);
      }
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  async function download(asset: SharedAttachment) {
    try { await session.downloadAttachment(asset); setError(''); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); }
  }
  return <div className="modal-backdrop"><section ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby="attachment-title" tabIndex={-1}>
    <header><h2 id="attachment-title">{t('共享附件')}</h2><button className="icon-button" onClick={close} aria-label={t('关闭')}><X size={17}/></button></header>
    <div className="collab-fields">
      {assets.length ? <ul className="shared-asset-list">{assets.map(asset => <li key={asset.path}><span title={asset.path}>{attachmentFilename(asset.path)}<small>{asset.path}</small></span>
        <button type="button" className="icon-button" disabled={session.state.status !== 'online'} aria-label={t('下载附件 {0}', asset.path)} onClick={() => void download(asset)}><Download size={16}/></button></li>)}</ul> : <p className="collab-summary">{t('尚无共享附件。')}</p>}
      {pending.length > 0 && <div role="status">{uploading ? t('正在上传所选附件…') : t('还有 {0} 个附件待上传。', pending.length)}
        {uploadError && <p>{uiMessage(uploadError)}</p>}{!uploading && <button type="button" className="collab-text-button" disabled={!canWrite} onClick={retry}>{t('重试上传')}</button>}</div>}
      {canWrite && <><label><span><Paperclip size={14}/> {t('添加附件并在文末插入引用')}</span><input type="file" disabled={busy} onChange={e => {
        const file = e.currentTarget.files?.[0]; e.currentTarget.value = ''; void upload(undefined, file);
      }}/></label>
        <small>{t('每个文件最多 10 MiB，每份文档最多 32 个、共 64 MiB。')}</small>
        <details className="shared-file-options" onToggle={e => setReferences(e.currentTarget.open)}><summary>{t('补充正文已引用的附件')}</summary>
          {references && <ReferenceFiles markdown={source} included={assets.map(a => a.path)} disabled={busy} choose={(path, f) => void upload(path, f)}/>}</details></>}
      {busy && <p role="status">{t('正在上传所选附件…')}</p>}
      {error && <p role="alert" className="collab-error">{uiMessage(error)}</p>}
    </div></section></div>;
}
