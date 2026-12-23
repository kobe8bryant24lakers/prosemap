'use client';

import { useLayoutEffect, useRef, type MouseEvent, type ReactNode, type Ref } from 'react';
import { ArrowLeft, BookOpen, Check, Columns2, LoaderCircle, PanelLeft, PenLine, Save, Scan, Settings } from 'lucide-react';
import { t } from '@/lib/i18n';
import { hasOverlayTitleBar } from '@/lib/desktop-window';
import { labelWithShortcut } from '@/lib/shortcuts';
import HeaderMenu, { type HeaderMenuItem } from './HeaderMenu';

export type ViewMode = 'split' | 'editor' | 'preview';

type SaveProps = {
  /** Where the document is kept, or null before its first save. */
  path: string | null;
  dirty: boolean;
  saving: boolean;
  onSave: () => void;
  /** The pressed Save button is gone; the keyboard needs somewhere to be. */
  onSaved: () => void;
};

type Props = SaveProps & {
  name: string;
  onNameChange: (name: string) => void;
  fileItems: HeaderMenuItem[];
  view: ViewMode;
  onViewChange: (view: ViewMode, event: MouseEvent<HTMLButtonElement>) => void;
  focusMode: boolean;
  onFocusChange: (next: boolean) => void;
  focusToggle: Ref<HTMLButtonElement>;
  sidebarOpen: boolean;
  onSidebarToggle: () => void;
  share: ReactNode;
  assistant: ReactNode;
  onSettings: () => void;
};

const views = [
  { id: 'editor', label: '编辑', icon: PenLine },
  { id: 'split', label: '双栏', icon: Columns2 },
  { id: 'preview', label: '阅读', icon: BookOpen },
] as const;

/** A button while the document on screen is not on disk, and a quiet note once it is. */
function SaveState({ path, dirty, saving, onSave, onSaved }: SaveProps) {
  const pending = dirty || saving || !path;
  const pressed = useRef(false);
  useLayoutEffect(() => {
    if (pending || !pressed.current) return;
    pressed.current = false;
    if (document.activeElement === document.body) onSaved();
  }, [pending, onSaved]);

  return <>
    {pending && <button type="button" className="header-primary" disabled={saving} aria-busy={saving} aria-label={t('保存')}
      title={labelWithShortcut(t('保存'), 'Mod+S')} onClick={() => { pressed.current = true; onSave(); }}>
      {saving ? <LoaderCircle size={15} className="is-spinning" aria-hidden="true" /> : <Save size={15} className="save-icon" aria-hidden="true" />}<span>{t('保存')}</span>
    </button>}
    <span className={`saved-state${pending ? ' visually-hidden' : ''}`} role="status" aria-atomic="true">
      {!pending && <Check size={14} aria-hidden="true" />}
      <span className="saved-state-label">{saving ? t('正在保存…') : dirty ? t('未保存') : path ? t('已保存') : t('尚未保存到文件')}</span>
    </span>
  </>;
}

/** The window's only bar: the document on the left, how you see it in the middle, tools on the right. */
export default function TopBar({ name, onNameChange, fileItems, view, onViewChange, focusMode, onFocusChange, focusToggle,
  sidebarOpen, onSidebarToggle, share, assistant, onSettings, ...save }: Props) {
  const focusLabel = view === 'preview' ? t('专注阅读') : t('专注写作');
  const document = <>
    <HeaderMenu className="file-menu" label={t('文件')} align="start" iconOnly items={fileItems} leading={toggle => (
      // Saving a document that has a file keeps the file's name, so its name opens the menu instead.
      <span className="document-name" data-value={name}>
        <input value={name} readOnly={Boolean(save.path)} title={save.path ?? name} aria-label={t('文档名称')}
          onChange={event => onNameChange(event.target.value)} onClick={save.path && !focusMode ? toggle : undefined} />
      </span>)} />
    <SaveState {...save} />
  </>;

  return <header className="topbar" data-tauri-drag-region={hasOverlayTitleBar() ? 'deep' : undefined}>
    <div className="topbar-start">
      {focusMode ? <button type="button" className="focus-exit" onClick={() => onFocusChange(false)} aria-label={t('退出专注')} aria-keyshortcuts="Escape">
        <ArrowLeft size={16} aria-hidden="true" /><span>{t('退出专注')}</span><kbd aria-hidden="true">Esc</kbd>
      </button> : <>
        <button type="button" className="icon-button sidebar-toggle" aria-label={t('侧边栏')} title={t('侧边栏')}
          aria-expanded={sidebarOpen} aria-controls="sidebar" onClick={onSidebarToggle}><PanelLeft size={17} aria-hidden="true" /></button>
        {document}
      </>}
    </div>
    {focusMode ? <div className="topbar-document">{document}</div>
      : <div className="view-mode-switch" role="group" aria-label={t('文档布局')}>
        {views.map(({ id, label, icon: Icon }) => <button type="button" key={id} aria-pressed={view === id} aria-label={t(label)}
          className={view === id ? 'active' : ''} onClick={event => onViewChange(id, event)}><Icon size={14} aria-hidden="true" /><span>{t(label)}</span></button>)}
      </div>}
    <div className="topbar-end">
      {!focusMode && <button ref={focusToggle} type="button" className="icon-button focus-toggle" onClick={() => onFocusChange(true)} aria-label={focusLabel} title={focusLabel}><Scan size={16} aria-hidden="true" /></button>}
      {!focusMode && share}
      {assistant}
      {!focusMode && <button type="button" className="icon-button header-settings" aria-label={t('设置')} title={t('设置')}
        onClick={event => { event.currentTarget.focus({ preventScroll: true }); onSettings(); }}><Settings size={17} aria-hidden="true" /></button>}
    </div>
  </header>;
}
