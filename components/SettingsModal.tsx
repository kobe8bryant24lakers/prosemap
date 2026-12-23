'use client';

import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import { X } from 'lucide-react';
import { setLocale, t, uiMessage } from '@/lib/i18n';
import type { ModelConfigStorage } from '@/lib/model-config';
import type { ModelProfiles } from '@/lib/model-profiles';
import { tabForKey } from '@/lib/tab-keys';
import { useLocale } from '@/lib/use-locale';
import { useModalFocus } from '@/lib/use-modal-focus';
import AppearancePicker from './AppearancePicker';
import CollaborationServerForm from './CollaborationServerForm';
import ModelSettings from './ModelSettings';

const tabs = ['general', 'models', 'sharing'] as const;
export type SettingsTab = typeof tabs[number];
const tabNames: Record<SettingsTab, string> = { general: '通用', models: 'AI 模型', sharing: '协作' };

type SettingsModalProps = {
  settings: ModelProfiles;
  storage: ModelConfigStorage;
  initialTab: SettingsTab;
  /** Set while the saved models cannot be shown yet; the other tabs work regardless. */
  models?: { error: string | null; onRetry: () => void };
  onSave: (settings: ModelProfiles) => void | Promise<void>;
  onClose: () => void;
};

export default function SettingsModal({ settings, storage, initialTab, models, onSave, onClose }: SettingsModalProps) {
  const locale = useLocale();
  const [tab, setTab] = useState<SettingsTab>(initialTab);
  const [saving, setSaving] = useState(false);
  const tabList = useRef<HTMLDivElement>(null);
  const dialogRef = useModalFocus(() => { if (!saving) onClose(); }, () => document.querySelector<HTMLElement>('.header-settings'));
  useEffect(() => { tabList.current?.querySelector<HTMLElement>('[aria-selected="true"]')?.focus({ preventScroll: true }); }, []);

  function moveTab(event: KeyboardEvent<HTMLDivElement>) {
    const next = tabForKey(event.key, tabs, tab);
    if (!next) return;
    event.preventDefault();
    setTab(next);
    tabList.current?.querySelector<HTMLElement>(`#settings-tab-${next}`)?.focus();
  }
  const panel = (id: SettingsTab) => ({ id: `settings-panel-${id}`, className: 'settings-panel', role: 'tabpanel', 'aria-labelledby': `settings-tab-${id}`, hidden: tab !== id });

  return <div className="modal-backdrop settings-backdrop" role="presentation">
    <section ref={dialogRef} className="settings-modal" role="dialog" aria-modal="true" aria-labelledby="settings-title" tabIndex={-1}>
      <header className="settings-header">
        <h2 id="settings-title">{t('设置')}</h2>
        <button type="button" className="icon-button" onClick={onClose} disabled={saving} aria-label={t('关闭设置')} title={t('关闭设置')}><X size={17} aria-hidden="true" /></button>
      </header>
      <div ref={tabList} className="settings-tabs" role="tablist" aria-label={t('设置')} onKeyDown={moveTab}>
        {tabs.map(id => <button key={id} type="button" id={`settings-tab-${id}`} role="tab" aria-selected={tab === id} aria-controls={`settings-panel-${id}`} tabIndex={tab === id ? 0 : -1} onClick={() => setTab(id)}>{t(tabNames[id])}</button>)}
      </div>

      <div {...panel('general')}>
        <div className="settings-scroll settings-body">
          <AppearancePicker />
          <div className="settings-row language-settings">
            <div><label htmlFor="interface-language">{t('界面语言')}</label><small id="interface-language-note">{t('文档内容不会被翻译。')}</small></div>
            <select id="interface-language" aria-describedby="interface-language-note" value={locale} onChange={event => setLocale(event.target.value === 'zh-CN' ? 'zh-CN' : 'en')}>
              <option value="en" lang="en">English</option>
              <option value="zh-CN" lang="zh-CN">简体中文</option>
            </select>
          </div>
        </div>
      </div>

      {/* Stays mounted, so a half-filled model is still there after a look at another tab. */}
      <div {...panel('models')}>
        {models ? <>
          <div className="settings-scroll settings-body models-status">
            <p role="status">{models.error ? uiMessage(models.error) : t('正在读取本机模型配置…')}</p>
            <p>{t('当前已保存的配置不会被修改。')} {t('你可以关闭此窗口继续编辑文档，稍后再查看。')}</p>
          </div>
          <footer className="settings-footer">
            <button type="button" className="secondary-button" onClick={onClose}>{t('关闭')}</button>
            {models.error && <button type="button" className="confirm-button" onClick={models.onRetry}>{t('重新读取')}</button>}
          </footer>
        </> : <ModelSettings settings={settings} storage={storage} saving={saving} onSavingChange={setSaving} onSave={onSave} onCancel={onClose} />}
      </div>

      {/* Checks the server it shows, so it waits until someone opens the tab. */}
      <div {...panel('sharing')}>{tab === 'sharing' && <CollaborationServerForm />}</div>
    </section>
  </div>;
}
