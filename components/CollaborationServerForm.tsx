import { useState, type FormEvent } from 'react';
import { Trash2 } from 'lucide-react';
import { t, uiMessage } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { configureRemoteService, remoteServices } from '@/lib/collaboration-preferences';
import { useCollaborationService } from '@/lib/use-collaboration-service';
import CollaborationServiceStatus from './CollaborationServiceStatus';
import './Collaboration.css';

/** The sharing servers this device remembers. The first one is used unless someone picks another. */
export default function CollaborationServerForm({ initialAddress = '', onSaved, onCancel }: { initialAddress?: string; onSaved?: (preferred: string) => void; onCancel?: () => void }) {
  useLocale();
  const [servers, setServers] = useState(remoteServices);
  const [address, setAddress] = useState(initialAddress || servers[0] || '');
  const [error, setError] = useState('');
  const [saved, setSaved] = useState(false);
  const check = useCollaborationService(address, 'remote');
  function edit(next: string) { setAddress(next); setError(''); setSaved(false); }
  function save(event: FormEvent) {
    event.preventDefault();
    try {
      const next = configureRemoteService(address, 'prefer');
      setServers(next); setError(''); setSaved(true);
      onSaved?.(next[0]);
    } catch (reason) { setError((reason as Error).message); }
  }
  function remove(origin: string) {
    try {
      const next = configureRemoteService(origin, 'remove');
      setServers(next);
      if (address === origin) setAddress(next[0] ?? '');
      setError(''); setSaved(false);
    } catch (reason) { setError((reason as Error).message); }
  }
  return <form className="collab-server-form" onSubmit={save}><div className="settings-scroll collab-fields">
    <p className="collab-summary">{t('服务器地址保存在此设备。共享时使用默认地址，加入时使用邀请中的地址。')}</p>
    <div className="collab-endpoint">
      <label>{t('服务地址（HTTP 或 HTTPS）')}<input type="url" autoComplete="off" spellCheck={false} required value={address} placeholder="https://collab.example.org" onChange={e => edit(e.target.value)}/></label>
      <CollaborationServiceStatus check={check}/>
    </div>
    {servers.length > 0 && <div className="collab-server-list"><h3>{t('已配置的服务器')}</h3><ul>{servers.map((origin, index) =>
      <li key={origin}><button type="button" className="collab-server-address" onClick={() => edit(origin)}>{origin}</button>
        {index === 0 && <small>{t('默认')}</small>}
        <button type="button" className="icon-button" aria-label={t('移除服务器 {0}', origin)} title={t('移除服务器 {0}', origin)} onClick={() => remove(origin)}><Trash2 size={15}/></button>
      </li>)}</ul></div>}
    {error && <p role="alert" className="collab-error">{uiMessage(error)}</p>}
  </div><footer className="settings-footer">
    <span className="collab-server-saved" role="status">{saved && !onSaved ? t('已设为默认服务器') : ''}</span>
    {onCancel && <button className="secondary-button" type="button" onClick={onCancel}>{t('关闭')}</button>}
    <button className="header-primary" type="submit" disabled={!check.origin}>{t('保存为默认服务器')}</button>
  </footer></form>;
}
