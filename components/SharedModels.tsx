import { useEffect, useState } from 'react';
import { onModelProfileChange, loadModelProfiles, modelConfigStorage, saveModelProfiles, selectModelProfile, type ModelConfigStorage } from '@/lib/model-config';
import { activeModelProfile, emptyModelConfig, emptyModelProfiles } from '@/lib/model-profiles';
import { uiMessage } from '@/lib/i18n';
import ModelSwitcher from './ModelSwitcher';
import SettingsModal from './SettingsModal';
import CollaborationServers from './CollaborationServers';

export function useSharedModels() {
  const [profiles, setProfiles] = useState(emptyModelProfiles);
  const [storage, setStorage] = useState<ModelConfigStorage>('memory');
  const [open, setOpen] = useState(false), [servers, setServers] = useState(false), [error, setError] = useState('');
  useEffect(() => {
    let current = true;
    void Promise.all([loadModelProfiles(), modelConfigStorage()]).then(([saved, mode]) => {
      if (current) { if (saved) setProfiles(saved); setStorage(mode); }
    }).catch(e => { if (current) setError(String(e)); });
    return () => { current = false; };
  }, []);
  useEffect(() => onModelProfileChange(change => {
    if ('settings' in change) { setProfiles(change.settings); setStorage(change.storage); }
    else setProfiles(previous => ({ ...previous, activeId: change.id }));
  }), []);
  const config = activeModelProfile(profiles) ?? emptyModelConfig;
  const switcher = <ModelSwitcher settings={profiles} disabled={open} onSelect={id => {
    void selectModelProfile(id).then(() => setProfiles(prev => ({ ...prev, activeId: id }))).catch(e => setError(String(e)));
  }} onManage={() => setOpen(true)}/>;
  const dialogs = <>{open && <SettingsModal settings={profiles} storage={storage} onClose={() => setOpen(false)} onCollaborationServers={() => setServers(true)} onSave={async next => {
    setStorage(await saveModelProfiles(next)); setProfiles(next); setOpen(false);
  }}/>} {servers && <CollaborationServers initialAddress="" onClose={() => setServers(false)}/>}
    {error && <p role="alert">{uiMessage(error)}</p>}</>;
  return { config, switcher, dialogs, open, openSettings: () => setOpen(true) };
}
