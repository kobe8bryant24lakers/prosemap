import { useEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { createPortal } from 'react-dom';
import { t, uiMessage } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { useModalFocus } from '@/lib/use-modal-focus';
import { parseSessionLink, serviceOrigin, sessionUrl, type SessionLink } from '@/lib/collaboration-address';
import { createSharedCopy, newRoomLink } from '@/lib/collaboration-session';
import { maxDisplayNameLength, normalizeDisplayName } from '@/lib/collaboration-display-name';
import { rememberSharedService, remoteServices, savedAddress, shareServiceMode } from '@/lib/collaboration-preferences';
import { useCollaborationService } from '@/lib/use-collaboration-service';
import CollaborationServiceStatus from './CollaborationServiceStatus';
import CollaborationServers from './CollaborationServers';
import SharedWorkspace from './SharedWorkspace';
import DesktopHostForm from './DesktopHostForm';
import { localHostRunning } from '@/lib/desktop-host';
import { ShareReferencedFiles } from './SharedAttachments';
import type { SelectedAttachment } from '@/lib/collaboration-attachments';
import './Collaboration.css';

type Props = { current?: { title: string; markdown: string }; invitation?: string; onClose: () => void; onPending?: (value: boolean) => void; background?: boolean; onLocalWorkspace?: (openFile?: boolean) => void };
type SessionEntry = { link: SessionLink; displayName: string; selectedFiles?: SelectedAttachment[]; localHost?: boolean };
type ShareTab = 'host' | 'remote';

function ConnectionForm({ current, invitation = '', onClose, enter }: Props & { enter: (entry: SessionEntry) => void }) {
  useLocale();
  const desktop = '__TAURI_INTERNALS__' in window;
  const showTabs = Boolean(current && desktop);
  const [joining, setJoining] = useState(!current || Boolean(invitation));
  const [servers, setServers] = useState(remoteServices);
  const [tab, setTab] = useState<ShareTab>(() => showTabs && (localHostRunning() || !servers.length) ? 'host' : 'remote');
  const hosting = !joining && tab === 'host';
  const [address, setAddress] = useState(() => savedAddress('remote'));
  const mode = shareServiceMode(address);
  const [key, setKey] = useState('');
  const [nameInput, setNameInput] = useState('');
  const displayName = normalizeDisplayName(nameInput);
  const [selectedFiles, setSelectedFiles] = useState<SelectedAttachment[]>([]);
  const [linkInput, setLinkInput] = useState(invitation);
  const [checkedInvite, setCheckedInvite] = useState(Boolean(invitation));
  const [plaintextConfirmed, setPlaintextConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [configuring, setConfiguring] = useState(false);
  const tabList = useRef<HTMLDivElement>(null);
  const inviteField = useRef<HTMLInputElement>(null);
  const pending = useRef<AbortController | null>(null);
  const attempt = useRef<SessionLink | null>(null);
  const dialog = useModalFocus(() => { if (!busy) onClose(); });
  useEffect(() => () => pending.current?.abort(), []);
  useEffect(() => {
    if (joining) inviteField.current?.focus({ preventScroll: true });
    else tabList.current?.querySelector<HTMLButtonElement>('[aria-selected="true"]')?.focus({ preventScroll: true });
  }, [joining]);
  let destination: SessionLink | undefined;
  let inviteError = '加入文档需要完整邀请链接，包含 #session/ 后的内容。';
  try { destination = parseSessionLink(linkInput); }
  catch (reason) {
    if (reason instanceof Error && reason.message !== '邀请链接无效，请粘贴完整链接。') inviteError = reason.message;
  }
  const check = useCollaborationService(configuring || hosting ? '' : joining ? destination?.origin ?? '' : address, joining && destination ? destination.mode : mode);
  const canConnect = check.status === 'online' || check.status === 'legacy';
  const cleartext = check.origin.startsWith('http:');
  function chooseAddress(value: string) {
    setAddress(value); setKey(''); setPlaintextConfirmed(false); setError('');
  }
  function settingsClosed(preferred?: string) {
    const next = remoteServices();
    setServers(next);
    if (preferred || (servers.includes(address) && !next.includes(address))) chooseAddress(preferred ?? next[0] ?? '');
    setConfiguring(false);
  }
  function navigateTabs(event: KeyboardEvent<HTMLDivElement>) {
    if (busy) return;
    let next: ShareTab;
    switch (event.key) {
      case 'ArrowLeft': case 'ArrowRight': next = tab === 'host' ? 'remote' : 'host'; break;
      case 'Home': next = 'host'; break;
      case 'End': next = 'remote'; break;
      default: return;
    }
    event.preventDefault();
    setTab(next);
    tabList.current?.querySelector<HTMLButtonElement>('#collab-tab-' + next)?.focus();
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy || hosting || pending.current || displayName === undefined) return;
    setError('');
    try {
      const origin = joining ? parseSessionLink(linkInput).origin : serviceOrigin(address, mode);
      if (!canConnect || (origin.startsWith('http:') && !plaintextConfirmed)) return;
      if (joining) { enter({ link: parseSessionLink(linkInput), displayName }); return; }
      if (selectedFiles.length && !check.attachments) throw new Error(t('请连接支持附件的协作服务。'));
      if (!current || !key.trim()) throw new Error('请输入服务创建密钥。');
      const { title, markdown } = current;
      const link = attempt.current?.origin === origin && attempt.current.mode === mode ? attempt.current : newRoomLink(mode, origin);
      attempt.current = link;
      const controller = new AbortController();
      pending.current = controller;
      setBusy(true);
      await createSharedCopy(link, key.trim(), title, markdown, controller.signal, check.maxTextBytes);
      if (!controller.signal.aborted) {
        rememberSharedService(mode, origin);
        enter({ link, displayName, selectedFiles });
      }
    } catch (reason) {
      if (!pending.current?.signal.aborted) setError(reason instanceof Error ? uiMessage(reason.message) : t('无法连接协作服务，请检查地址和网络。'));
    } finally {
      pending.current = null;
      setBusy(false);
    }
  }
  const showRemote = !joining && !hosting;
  return <><div className="modal-backdrop"><section ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby="collab-title" tabIndex={-1}>
    <header><h2 id="collab-title">{current ? t('文档协作') : t('加入共享文档')}</h2>
      <div className="collab-header-actions">{current && <button type="button" className="collab-text-button" disabled={busy} onClick={() => { setJoining(!joining); setError(''); setPlaintextConfirmed(false); }}>{joining ? t('返回') : t('通过邀请加入')}</button>}
        <button type="button" className="icon-button" aria-label={t('关闭')} disabled={busy} onClick={onClose}><X size={17}/></button></div></header>
    {showTabs && !joining && <div className="collab-switch" role="tablist" aria-label={t('服务位置')} ref={tabList} onKeyDown={navigateTabs}>
      {(['host', 'remote'] as const).map(id => <button key={id} id={'collab-tab-' + id} role="tab" type="button" aria-controls={'collab-panel-' + id}
        aria-selected={tab === id} tabIndex={tab === id ? 0 : -1} disabled={busy} onClick={() => setTab(id)}>{id === 'host' ? t('本机开房（局域网）') : t('远程服务器')}</button>)}
    </div>}
    {showTabs && current && <div id="collab-panel-host" role="tabpanel" aria-labelledby="collab-tab-host" hidden={!hosting}>
      <DesktopHostForm current={current} active={hosting} busy={busy} setBusy={setBusy} close={onClose} enter={enter} name={nameInput} setName={setNameInput}/>
    </div>}
    <div id="collab-panel-remote" role={showTabs && !joining ? 'tabpanel' : undefined} aria-labelledby={showTabs && !joining ? 'collab-tab-remote' : undefined} hidden={hosting}>
    {!hosting && <form onSubmit={submit}>
      <div className="collab-fields">
        {joining ? <>
          <label>{t('邀请链接')}<input ref={inviteField} type="url" required autoComplete="off" spellCheck={false} value={linkInput} aria-describedby="invite-detail" aria-invalid={checkedInvite && Boolean(linkInput) && !destination}
            onBlur={() => setCheckedInvite(true)} onChange={e => { setLinkInput(e.target.value); setCheckedInvite(e.target.value.includes('#session/')); setPlaintextConfirmed(false); }}/></label>
          {destination ? <p id="invite-detail" className="collab-detail">{check.desktopHost || destination.mode === 'lan' ? t('局域网服务') : t('远程服务器')} · {destination.origin}</p>
            : checkedInvite && linkInput.trim() ? <p id="invite-detail" className="collab-error" role="alert">{uiMessage(inviteError)}</p>
              : <p id="invite-detail" className="collab-summary">{t('粘贴分享者生成的完整邀请链接，在此应用中打开对应文档。')}</p>}
          <CollaborationServiceStatus check={check}/>
        </> : <>
          <p className="collab-summary">{t('将在所选服务器上创建「{0}」的独立正文副本。只有你选择的附件会随文档共享。', current?.title ?? '')}</p>
          {servers.length > 1 && <label>{t('已配置的服务器')}
            <select value={servers.includes(address) ? address : ''} disabled={busy} onChange={e => chooseAddress(e.target.value)}>
              <option value="">{t('输入其他地址')}</option>{servers.map(origin => <option key={origin} value={origin}>{origin}</option>)}
            </select></label>}
          <div className="collab-endpoint"><label>{t('服务地址')}<input type="url" required readOnly={busy} autoComplete="off" spellCheck={false} value={address} placeholder="https://collab.example.org" onChange={e => chooseAddress(e.target.value)}/></label>
            <CollaborationServiceStatus check={check}/>
            <button type="button" className="collab-text-button collab-configure" disabled={busy} onClick={() => setConfiguring(true)}>{t('配置远程服务器')}</button>
          </div>
          <label>{t('创建密钥')}<input type="password" required readOnly={busy} autoComplete="off" value={key} onChange={e => setKey(e.target.value)}/><small>{t('由服务管理员从数据目录的 create.key 提供。')}</small></label>
        </>}
        <div className="collab-endpoint">
          <label>{t('显示姓名（可选）')}<input type="text" autoComplete="off" readOnly={busy} value={nameInput}
            aria-invalid={displayName === undefined} aria-describedby="collab-name-hint" onChange={e => setNameInput(e.target.value)}/></label>
          {displayName === undefined
            ? <small id="collab-name-hint" className="collab-error" role="alert">{t('请输入可见文字，最多 {0} 个字符。', maxDisplayNameLength)}</small>
            : <small id="collab-name-hint">{t('别人将鼠标移到你的光标上时会看到此姓名。留空使用临时 ID。')}</small>}
        </div>
        {showRemote && current && <ShareReferencedFiles markdown={current.markdown} enabled={check.attachments} busy={busy} selected={selectedFiles} change={setSelectedFiles}/>}
        {cleartext && <label className="collab-consent"><input type="checkbox" checked={plaintextConfirmed} disabled={busy} onChange={e => setPlaintextConfirmed(e.target.checked)}/><span>{(joining ? destination?.mode : mode) === 'lan'
          ? t('此局域网连接使用明文。我确认只用合成测试内容。')
          : check.desktopHost ? t('我信任此局域网。同网设备可访问邀请地址；HTTP 明文传输正文、附件和邀请凭据。') : t('HTTP 会明文传输正文和访问凭据。我同意使用此连接。')}</span></label>}
        {error && <p className="collab-error" role="alert">{uiMessage(error)}</p>}
      </div>
      <footer><button type="button" className="secondary-button" disabled={busy} onClick={onClose}>{t('取消')}</button>
        <button type="submit" className="header-primary" disabled={busy || displayName === undefined || !canConnect || (cleartext && !plaintextConfirmed)}>{busy ? t('正在创建…') : joining ? t('加入会话') : t('确认创建共享副本')}</button></footer>
    </form>}</div>
  </section></div>{configuring && <CollaborationServers initialAddress={address} onClose={settingsClosed}/>}</>;
}

export default function CollaborationFlow(props: Props) {
  const [entry, setEntry] = useState<SessionEntry | null>(null);
  const original = useRef(location.href);
  function enter(next: SessionEntry) {
    if (next.link.origin === location.origin) history.replaceState(null, '', sessionUrl(next.link));
    setEntry(next);
  }
  function leave() {
    if (entry?.link.origin === location.origin && !props.invitation) history.replaceState(null, '', original.current);
    props.onClose();
  }
  return createPortal(entry ? <SharedWorkspace {...entry} onClose={leave} onPending={props.onPending}
    background={Boolean(props.background)} onLocalWorkspace={props.onLocalWorkspace}/> : <ConnectionForm {...props} enter={enter}/>, document.body);
}
