import SharedEditor from './SharedEditor';
import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent } from 'react';
import { ArrowLeft, Check, Copy, FileDown, Paperclip, UserRoundPlus, Users, X } from 'lucide-react';
import { t, uiMessage, setLocale } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { safeDocumentName } from '@/lib/editor';
import { useModalFocus } from '@/lib/use-modal-focus';
import { sessionUrl, type SessionLink } from '@/lib/collaboration-address';
import { SharedSession, type SessionState } from '@/lib/collaboration-session';
import ConfirmDialog from './ConfirmDialog';
import { AttachmentDialog } from './SharedAttachments';
import SharedAttachmentViewer from './SharedAttachmentViewer';
import { desktopHost, stopHostMessage } from '@/lib/desktop-host';
import SharedZipExport from './SharedZipExport';
import { SharedFiles } from '@/lib/shared-files-context';
import { newAttachmentPath, maxAttachmentBytes, maxRoomAttachments, maxRoomAttachmentBytes, type SelectedAttachment } from '@/lib/collaboration-attachments';
import { captureSharedRange, type SharedRange } from '@/lib/shared-range';
import { clipboardImageFiles, prepareSharedClipboardImage } from '@/lib/image-paste';
import { EditorView } from '@codemirror/view';

const statusText = (s: SessionState) => {
  if (s.status === 'denied') return t('此邀请已失效或没有访问权限。');
  if (s.status === 'rejected') {
    if (s.rejection === 'text-limit') return t('更改超出服务的 {0} MiB 正文上限。请导出当前正文。', (s.maxTextBytes ?? 0) / 1048576);
    if (s.rejection === 'history-limit') return t('协作历史已达上限。请导出正文并创建新的共享副本。');
    return t('服务器未接受更改，请导出当前正文。');
  }
  if (s.status === 'connecting') return t('正在连接协作服务…');
  if (s.status === 'offline') return s.dirty ? t('等待重连，有修改待同步') : t('连接中断，正在重连…');
  return s.dirty ? t('正在同步…') : t('已保存到服务器');
};

function CopyLink({ label, value }: { label: string; value: string }) {
  const input = useRef<HTMLInputElement>(null);
  const [copied, setCopied] = useState('');
  async function copy() {
    input.current?.focus();
    input.current?.select();
    let success = false;
    try { await navigator.clipboard.writeText(value); success = true; }
    catch { try { success = document.execCommand('copy'); } catch { /* Selection supports manual copying. */ } }
    setCopied(success ? value : 'manual');
  }
  return <div className="collab-copy"><input ref={input} aria-label={label} readOnly value={value} spellCheck={false} onFocus={e => e.target.select()}/>
    <button type="button" className="header-button" onClick={() => void copy()} aria-label={t('复制链接') + ' · ' + label}>{copied === value ? <Check size={15}/> : <Copy size={15}/>} {copied === value ? t('已复制') : t('复制链接')}</button>
    {copied === 'manual' && <small role="status">{t('链接已选中，可用系统复制快捷键。')}</small>}
  </div>;
}

function Invitations({ session, state, close }: { session: SharedSession; state: SessionState; close: () => void }) {
  const dialog = useModalFocus(close);
  const locale = useLocale();
  const [originalTitle, setOriginalTitle] = useState(state.title);
  const [title, setTitle] = useState(state.title);
  const [titleMessage, setTitleMessage] = useState('');
  const [savingTitle, setSavingTitle] = useState(false);
  async function rename() {
    setSavingTitle(true); setTitleMessage('');
    try { await session.rename(originalTitle, title); setOriginalTitle(title.trim()); setTitle(title.trim()); setTitleMessage(t('已保存到服务器')); }
    catch (error) { setTitleMessage(error instanceof Error ? error.message : String(error)); }
    finally { setSavingTitle(false); }
  }
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const deadlines = Object.values(state.invites).flatMap(invite => invite && invite.expires > now ? [invite.expires] : []);
    if (!deadlines.length) return;
    const timer = setTimeout(() => setNow(Date.now()), Math.max(0, Math.min(...deadlines) - Date.now()) + 1);
    return () => clearTimeout(timer);
  }, [state.invites, now]);
  return <div className="modal-backdrop"><section ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby="invites-heading" tabIndex={-1}>
    <header><h2 id="invites-heading">{t('管理邀请')}</h2><button className="icon-button" aria-label={t('关闭')} onClick={close}><X size={17}/></button></header>
    <div className="collab-fields">
      {state.rename && <form className="room-title" onSubmit={event => { event.preventDefault(); void rename(); }}>
        <label>{t('共享文档名称')}<input value={title} maxLength={100} required onChange={e => { setTitle(e.target.value); setTitleMessage(''); }}/></label>
        <button className="header-button" disabled={savingTitle || !title.trim() || title.trim() === originalTitle || state.status !== 'online'}>{t('保存名称')}</button>
        {titleMessage && <small role="status">{titleMessage}</small>}
      </form>}
      <p className="collab-summary">{t('邀请仅适用于这份文档，有效期 24 小时。撤销会断开使用该链接的参与者。')}</p>
      {(['edit', 'read'] as const).map(role => {
        const current = state.invites[role];
        const invite = current && current.expires > now ? current : null;
        const label = role === 'edit' ? t('编辑邀请') : t('只读邀请');
        return <section key={role} className="invite-row"><div><h3>{label}</h3>
          <button type="button" className="collab-text-button" disabled={state.status !== 'online'} onClick={() => session.invite(role, invite ? 'revoke' : 'issue')}>{role === 'edit' ? (invite ? t('撤销编辑邀请') : t('生成编辑邀请')) : (invite ? t('撤销只读邀请') : t('生成只读邀请'))}</button></div>
          {invite && <><CopyLink label={label} value={sessionUrl({ ...session.link, token: invite.token })}/><small>{t('到期时间 {0}', new Date(invite.expires).toLocaleString(locale))}</small></>}
        </section>;
      })}
      <details className="collab-recovery"><summary>{t('所有者恢复链接')}</summary><p>{t('私下保存此链接，以便重新进入并管理邀请。')}</p><CopyLink label={t('所有者恢复链接')} value={sessionUrl(session.link)}/></details>
    </div></section></div>;
}

export default function SharedWorkspace({ link, displayName, selectedFiles, localHost = false, onClose, onPending, background, onLocalWorkspace }: { link: SessionLink; displayName: string; selectedFiles?: SelectedAttachment[]; localHost?: boolean; onClose: () => void; onPending?: (v: boolean) => void; background: boolean; onLocalWorkspace?: (openFile?: boolean) => void }) {
  const locale = useLocale();
  const [connection, setConnection] = useState<{ session: SharedSession; state: SessionState }>();
  const { session, state } = connection ?? {};
  const [inviting, setInviting] = useState(localHost && !selectedFiles?.length);
  const [stopHosting, setStopHosting] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const [notice, setNotice] = useState('');
  const [fileDialog, setFileDialog] = useState<{ reference?: string } | undefined>(selectedFiles?.length ? {} : undefined);
  const [viewPath, setViewPath] = useState<string>();
  const [pasted, setPasted] = useState<{ files: File[]; at: SharedRange }>();
  const [pendingFiles, setPendingFiles] = useState<SelectedAttachment[]>(selectedFiles ?? []);
  const [uploadError, setUploadError] = useState('');
  const [addingFile, setAddingFile] = useState(false);
  const [sharingPaste, setSharingPaste] = useState(false);
  const hasPending = Boolean(state?.dirty || pendingFiles.length || addingFile || sharingPaste);
  const pendingFile = pendingFiles[0];
  const uploading = Boolean(pendingFile && state?.status === 'online' && !uploadError);
  useEffect(() => {
    if (!session || !pendingFile || state?.status !== 'online' || uploadError) return;
    let current = true;
    void session.uploadAttachment(pendingFile.path, pendingFile.file).then(() => {
      if (!current) return;
      setPendingFiles(files => files.filter(f => f !== pendingFile));
    }).catch(e => { if (current) setUploadError(e instanceof Error ? e.message : String(e)); });
    return () => { current = false; };
  }, [session, pendingFile, state?.status, uploadError]);
  const dialog = useModalFocus(() => {}, undefined, { captureEscape: false, active: !background });
  useEffect(() => {
    const live = new SharedSession(link, state => setConnection({ session: live, state }), displayName);
    live.connect();
    return () => live.destroy();
  }, [link, displayName]);
  useEffect(() => {
    onPending?.(hasPending);
    const warn = (event: BeforeUnloadEvent) => { if (hasPending) { event.preventDefault(); event.returnValue = ''; } };
    window.addEventListener('beforeunload', warn);
    return () => { window.removeEventListener('beforeunload', warn); onPending?.(false); };
  }, [hasPending, onPending]);
  const fileContext = useMemo(() => session ? { session, assets: state?.attachments, online: state?.status === 'online',
    open: setViewPath, attach: (reference: string) => setFileDialog({ reference }) } : null, [session, state?.attachments, state?.status]);
  const viewedFile = state?.status === 'online' && state.attachments?.find(file => file.path === viewPath);
  function leave() { if (hasPending) setLeaving(true); else onClose(); }
  const showDocument = Boolean(state?.role && (state.status !== 'denied' || state.dirty));
  function blockAttachments(event: DragEvent<HTMLElement> | ClipboardEvent<HTMLElement>) {
    const transfer = 'clipboardData' in event ? event.clipboardData : event.dataTransfer;
    const hasFile = transfer.types.includes('Files') || transfer.files.length > 0
      || Array.from(transfer.items).some(item => item.kind === 'file')
      || (event.type !== 'dragover' && /^file:/im.test(transfer.getData('text/uri-list')));
    if (!hasFile) return;
    // CodeMirror otherwise reads dropped files as text and inserts their contents.
    event.preventDefault();
    event.stopPropagation();
    if (event.type === 'paste' && event.target instanceof HTMLElement && event.target.closest('.editor-pane .cm-content')
      && session && state?.attachments && state.role !== 'read' && state.status === 'online') {
      const files = clipboardImageFiles(transfer);
      const view = EditorView.findFromDOM(event.target);
      if (files.length && view) {
        if (sharingPaste) { setNotice(t('正在上传所选附件…')); return; }
        if (files.length > 10 || files.some(f => !f.size || f.size > maxAttachmentBytes)) {
          setNotice(t('每次最多共享 10 张图片，每张最多 10 MiB，请检查文件名和格式。')); return;
        }
        const at = view.state.selection.main.head;
        setPasted({ files, at: captureSharedRange(session.body, at, at) }); return;
      }
    }
    if (event.type !== 'dragover') setNotice(t(state?.role === 'read' ? '只读成员不能上传附件。' : '请从共享附件中选择要上传的文件。'));
  }
  async function sharePastedImages() {
    if (!pasted || !session || sharingPaste) return;
    const { files, at } = pasted;
    setPasted(undefined); setSharingPaste(true); setNotice(t('正在上传所选附件…'));
    try {
      const assets = session.state.attachments;
      if (!assets || session.state.status !== 'online') throw new Error(t('附件传输中断，连接后可重试。'));
      if (session.state.role === 'read') throw new Error(t('只读成员不能上传附件。'));
      if (assets.length + files.length > maxRoomAttachments) throw new Error(t('附件超过单文件或文档附件总额。'));
      let size = assets.reduce((sum, asset) => sum + asset.size, 0);
      const images: File[] = [];
      for (const original of files) {
        const file = await prepareSharedClipboardImage(original);
        size += file.size;
        if (file.size > maxAttachmentBytes || size > maxRoomAttachmentBytes) throw new Error(t('附件超过单文件或文档附件总额。'));
        images.push(file);
      }
      const paths: string[] = [];
      for (const file of images) {
        const path = newAttachmentPath(file.name);
        await session.uploadAttachment(path, file);
        paths.push(path);
      }
      await session.insertAttachmentLinks(paths, at);
      setNotice('');
    } catch (error) { setNotice(uiMessage(error instanceof Error ? error.message : String(error))); }
    finally { setSharingPaste(false); }
  }
  async function download() {
    if (!session?.state.role || !showDocument) return;
    const name = safeDocumentName(session.state.title) + '-shared.md';
    const content = session.body.toString();
    try {
      if ('__TAURI_INTERNALS__' in window) {
        const { invoke } = await import('@tauri-apps/api/core');
        if (!await invoke<boolean>('export_shared_markdown', { name, content })) return;
      } else {
        const url = URL.createObjectURL(new Blob([content], { type: 'text/markdown;charset=utf-8' }));
        const a = document.createElement('a'); a.href = url; a.download = name; document.body.append(a); a.click(); a.remove();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
      }
      setNotice(t('已导出 Markdown 副本'));
    } catch (e) { setNotice(uiMessage(e instanceof Error ? e.message : String(e))); }
  }
  const locked = state?.role === 'read' || state?.status === 'denied' || state?.status === 'rejected';
  return <section ref={dialog} className="shared-workspace" hidden={background} inert={background} role={background ? undefined : 'dialog'} aria-modal={background ? undefined : true} aria-label={t('多人协作编辑会话')} tabIndex={-1}
    onKeyDown={event => {
      if (event.isDefaultPrevented() || event.altKey || !(event.metaKey || event.ctrlKey) || !showDocument) return;
      const target = event.target as HTMLElement;
      if (target.closest('[aria-modal=true]') !== event.currentTarget) return;
      const key = event.key.toLowerCase();
      if (key === 's') {
        event.preventDefault();
        if (event.shiftKey) void download(); else if (state) setNotice(statusText(state));
      } else if (key === 'o' && !event.shiftKey && onLocalWorkspace) {
        event.preventDefault(); onLocalWorkspace(true);
      }
    }} onDragOverCapture={blockAttachments} onDropCapture={blockAttachments} onPasteCapture={blockAttachments}>
    <header className="shared-header">
      <button type="button" className="header-button" onClick={leave}><ArrowLeft size={15}/>{t('离开会话')}</button>
      {onLocalWorkspace && <button type="button" className="header-button" onClick={() => onLocalWorkspace(false)}>{t('本机工作区')}</button>}
      <div className="shared-identity"><h1>{showDocument && state?.title || t('多人协作编辑会话')}</h1>
        <span>{state?.desktopHost || link.mode === 'lan' ? t('局域网服务') : t('远程服务器')} · {new URL(link.origin).host}</span></div>
      <select className="language-switcher" aria-label={t('界面语言')} value={locale} onChange={e => setLocale(e.target.value === 'zh-CN' ? 'zh-CN' : 'en')}><option value="en">EN</option><option value="zh-CN">中文</option></select>
      {showDocument && <button className="header-button" onClick={() => void download()}><FileDown size={15}/>{t('导出 .md')}</button>}
      {showDocument && session && <SharedZipExport key={session.doc.clientID} session={session} busyUploading={Boolean(pendingFiles.length || addingFile || sharingPaste)} notice={setNotice}/>}
      {showDocument && state?.attachments && <button className="header-button" onClick={() => setFileDialog({})}><Paperclip size={15}/>{t('共享附件')}</button>}
      {localHost && <button type="button" className="header-button" onClick={()=>setStopHosting(true)}>{t('停止本机服务')}</button>}
      {showDocument && state?.role === 'owner' && <button className="header-primary" onClick={() => setInviting(true)}><UserRoundPlus size={15}/>{t('管理邀请')}</button>}
    </header>
    {showDocument && state && session ? <>
      <div className="shared-subbar"><strong>{state.role === 'owner' ? t('所有者') : state.role === 'read' ? t('只读') : t('可编辑')}</strong>
        <span><Users size={14}/>{t('{0} 人在线', state.status === 'online' ? state.people : 0)}</span>
        <span role="status">{statusText(state)}</span></div>
      <SharedFiles.Provider value={fileContext}>
        <SharedEditor session={session} locked={locked}/>
      </SharedFiles.Provider>
      <footer className="shared-footer">{link.origin.startsWith('http:') && <span>{link.mode === 'lan' ? t('明文局域网 · 仅限合成测试') : t('HTTP 明文连接')}</span>}
        <span>{state.guardedEdits && state.attachments ? t('此会话共享 Markdown、Mermaid 源码和已上传的附件。') : t('此服务支持共享正文。升级服务后可使用共享附件、AI 改写和可视化画布。')}</span>
        {notice && <span role="status">{uiMessage(notice)}</span>}</footer>
    </> : <div className="shared-empty"><Users size={27}/><p role="status">{state ? statusText(state) : t('正在连接协作服务…')}</p>
      {state?.status === 'offline' && <button className="header-button" onClick={() => session?.connect()}>{t('立即重连')}</button>}</div>}
    {stopHosting && <ConfirmDialog title={t('停止本机服务？')} message={t(stopHostMessage)} confirmLabel={t('停止本机服务')}
      onCancel={()=>setStopHosting(false)} onConfirm={()=>{setStopHosting(false); void desktopHost({action:'stop'}).then(onClose).catch(e=>setNotice(e.message));}}/>}
    {inviting && showDocument && state && session && <Invitations session={session} state={state} close={() => setInviting(false)}/>}
    {fileDialog && showDocument && state?.attachments && session && <AttachmentDialog session={session} reference={fileDialog.reference} openFile={setViewPath}
      pending={pendingFiles} uploading={uploading && state.status === 'online'} uploadError={uploadError}
      onActivity={setAddingFile} retry={() => setUploadError('')} close={() => setFileDialog(undefined)}/>}
    {viewedFile && session && showDocument && <SharedAttachmentViewer key={viewedFile.path} session={session} asset={viewedFile} close={() => setViewPath(undefined)}/>}
    {pasted && <ConfirmDialog title={t('共享剪贴板中的图片？')}
      message={pasted.files.length === 1 ? t('会话成员将可以查看和下载这张图片。上传后会在光标处插入引用。') : t('会话成员将可以查看和下载这 {0} 张图片。上传后会在光标处插入引用。', pasted.files.length)}
      confirmLabel={t('共享图片')} cancelLabel={t('取消')} onCancel={() => setPasted(undefined)} onConfirm={() => void sharePastedImages()}/>}
    {leaving && <ConfirmDialog title={t('离开共享会话？')} message={pendingFiles.length || addingFile || sharingPaste ? t('还有附件待上传。你可以继续等待，或放弃待同步内容并离开。') : t('有修改尚未保存到服务器。可先导出当前正文，或等待连接恢复。')} confirmLabel={t('放弃待同步修改并离开')} cancelLabel={t('继续编辑')} destructive onConfirm={onClose} onCancel={() => setLeaving(false)}/>}
  </section>;
}
