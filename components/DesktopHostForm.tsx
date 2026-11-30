import { useEffect, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { desktopHost, stopHostMessage, type HostNetwork, type HostStatus } from '@/lib/desktop-host';
import { normalizeDisplayName, maxDisplayNameLength } from '@/lib/collaboration-display-name';
import type { SessionLink } from '@/lib/collaboration-address';
import type { SelectedAttachment } from '@/lib/collaboration-attachments';
import { maxSharedTextBytes } from '@/lib/collaboration-limits';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { useModalFocus } from '@/lib/use-modal-focus';
import { ShareReferencedFiles } from './SharedAttachments';
import ConfirmDialog from './ConfirmDialog';

export default function DesktopHostForm({ current, back, close, enter }: {
  current: { title: string; markdown: string }; back: () => void; close: () => void;
  enter: (entry: { link: SessionLink; displayName: string; selectedFiles?: SelectedAttachment[]; localHost: true }) => void;
}) {
  useLocale();
  const [networks, setNetworks] = useState<HostNetwork[]>([]);
  const [address, setAddress] = useState('');
  const [status, setStatus] = useState<HostStatus>();
  const [name, setName] = useState(''), [consent, setConsent] = useState(false), [busy, setBusy] = useState(false);
  const [selectedFiles, setSelectedFiles] = useState<SelectedAttachment[]>([]);
  const [error, setError] = useState(''), [stopping, setStopping] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const room = useRef('');
  const dialog = useModalFocus(() => { if (!busy) close(); });
  const displayName = normalizeDisplayName(name);
  useEffect(() => {
    let live = true;
    Promise.all([desktopHost({ action: 'networks' }), desktopHost({ action: 'status' })]).then(([options, next]) => {
      if (!live) return;
      setNetworks(options); setStatus(next);
      setAddress(previous => next.running ? new URL(next.origin).hostname.replace(/^\[|\]$/g, '')
        : options.some(n => n.address === previous) ? previous : options[0]?.address ?? '');
    }).catch(e => { if (live) setError(e.message); });
    const poll = setInterval(() => {
      void desktopHost({ action: 'status' }).then(next => { if (live) setStatus(next); }).catch(e => { if (live) setError(e.message); });
    }, 4000);
    return () => { live = false; clearInterval(poll); };
  }, [attempt]);
  async function act(action: 'start' | 'create' | 'stop' | 'open', id = '') {
    if (busy) return;
    setBusy(true); setError('');
    try {
      if (action === 'stop') { setStatus(await desktopHost({ action })); setConsent(false); return; }
      if (!address || !consent || displayName === undefined) return;
      if (action === 'start') { setStatus(await desktopHost({ action, address, consent: true })); return; }
      if (action === 'create' && new TextEncoder().encode(current.markdown).length > maxSharedTextBytes) throw new Error(t('共享正文不能超过 10 MiB（UTF-8）。'));
      if (!room.current) room.current = Array.from(crypto.getRandomValues(new Uint8Array(16)), b => b.toString(16).padStart(2, '0')).join('');
      const link = action === 'open' ? await desktopHost({ action, room: id })
        : await desktopHost({ action, address, consent: true, room: room.current, title: current.title, markdown: current.markdown });
      enter({ link, displayName, selectedFiles: action === 'create' ? selectedFiles : [], localHost: true });
    } catch (e) { setError(e instanceof Error ? e.message : String(e)); }
    finally { setBusy(false); }
  }
  const canStart = !!status && !!address && consent && displayName !== undefined && !busy;
  return <div className="modal-backdrop"><section ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby="local-room-title" tabIndex={-1}>
    <header><h2 id="local-room-title">{t('本机开房（局域网）')}</h2><button className="icon-button" disabled={busy} aria-label={t('关闭')} onClick={close}><X size={17}/></button></header>
    <div className="collab-fields">
      <p role="status">{status?.running ? t('本机服务运行中：{0}', status.origin) : status ? t('本机服务已停止') : t('正在检测服务…')}</p>
      {status?.message === 'network-changed' && <p role="status">{t('原网络已断开。请刷新网络并重新启动。')}</p>}
      {status?.running && <><button type="button" className="collab-text-button" disabled={busy} onClick={() => setStopping(true)}>{t('停止本机服务')}</button>
        {status.message && <small>{t('服务地址已变化，请重新复制邀请。')}</small>}</>}
      {!status?.running && <><label>{t('共享网络')}<select value={address} disabled={busy} onChange={e => { setAddress(e.target.value); setConsent(false); }}>
        {networks.map(n => <option key={n.name+n.address} value={n.address}>{n.name} · {n.address}</option>)}</select></label>
        {status && !networks.length && <p role="status">{t('没有可用的局域网地址。请连接可信的 Wi-Fi 或以太网后刷新。')}</p>}
        <button type="button" className="collab-text-button" disabled={busy} onClick={() => { setError(''); setAttempt(n => n+1); }}>{t('刷新网络')}</button></>}
      <label>{t('显示姓名（可选）')}<input value={name} disabled={busy} onChange={e=>setName(e.target.value)} aria-invalid={displayName === undefined}/></label>
      {displayName === undefined && <small>{t('请输入可见文字，最多 {0} 个字符。',maxDisplayNameLength)}</small>}
      <ShareReferencedFiles markdown={current.markdown} enabled busy={busy} selected={selectedFiles} change={setSelectedFiles}/>
      <label className="collab-consent"><input type="checkbox" disabled={busy} checked={consent} onChange={e => setConsent(e.target.checked)}/><span>{t('我信任此局域网。同网设备可访问邀请地址；HTTP 明文传输正文、附件和邀请凭据。')}</span></label>
      {!!status?.rooms.length && <section><h3>{t('已保存的房间')}</h3>{status.rooms.map(r=><button key={r.id} type="button" className="collab-text-button" disabled={!canStart} onClick={()=>void act('open',r.id)}>{t('打开房间「{0}」',r.title)}</button>)}</section>}
      <p className="collab-summary">{t('将为「{0}」创建独立共享副本。退出应用或电脑休眠会中断同步。',current.title)}</p>
      {error && <p role="alert" className="collab-error">{error}</p>}
    </div>
    <footer><button type="button" className="header-button" disabled={busy} onClick={back}>{t('返回')}</button>
      {!status?.running && <button type="button" className="header-button" disabled={!canStart} onClick={()=>void act('start')}>{t('启动并恢复房间')}</button>}
      <button type="button" className="header-primary" disabled={!canStart} onClick={()=>void act('create')}>{busy ? t('正在创建…') : t('开房并共享此文档')}</button></footer>
  </section>{stopping && <ConfirmDialog title={t('停止本机服务？')} message={t(stopHostMessage)} confirmLabel={t('停止本机服务')} onCancel={()=>setStopping(false)} onConfirm={()=>{setStopping(false);void act('stop');}}/>}</div>;
}
