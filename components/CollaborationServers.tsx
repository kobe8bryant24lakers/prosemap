import { createPortal } from 'react-dom';
import { X } from 'lucide-react';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { useModalFocus } from '@/lib/use-modal-focus';
import CollaborationServerForm from './CollaborationServerForm';

/** The server list as its own dialog, for someone in the middle of sharing. */
export default function CollaborationServers({ onClose, initialAddress }: { onClose: (preferred?: string) => void; initialAddress?: string }) {
  useLocale();
  const dialog = useModalFocus(() => onClose());
  return createPortal(<div className="modal-backdrop collab-settings-backdrop"><section ref={dialog} className="collab-dialog" role="dialog" aria-modal="true" aria-labelledby="collab-server-title" tabIndex={-1}>
    <header><h2 id="collab-server-title">{t('远程协作服务器')}</h2><button className="icon-button" type="button" onClick={() => onClose()} aria-label={t('关闭')}><X size={17}/></button></header>
    <CollaborationServerForm initialAddress={initialAddress} onSaved={onClose} onCancel={() => onClose()}/>
  </section></div>, document.body);
}
