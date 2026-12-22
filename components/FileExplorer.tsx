'use client';

import { useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { FilePlus2, FileText, FolderOpen, Search, X } from 'lucide-react';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import type { LocalFileEntry, LocalWorkspace } from '@/lib/local-desktop';

type Props = {
  workspace: LocalWorkspace | null;
  activePath: string | null;
  onNewDocument: () => void;
  onOpen: (entry: LocalFileEntry) => void;
  onChooseFolder: () => void;
  /** Given where this is a panel of its own. */
  onClose?: () => void;
};

export default function FileExplorer({ workspace, activePath, onNewDocument, onOpen, onChooseFolder, onClose }: Props) {
  const locale = useLocale();
  const [query, setQuery] = useState('');
  const searchRef = useRef<HTMLInputElement>(null);
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const files = useMemo(() => workspace?.files.filter(entry =>
    entry.relativePath.toLocaleLowerCase().includes(normalizedQuery)) ?? [], [workspace, normalizedQuery]);
  const clearSearch = () => { setQuery(''); searchRef.current?.focus(); };
  const [menu, setMenu] = useState<{ x: number; y: number; origin: HTMLElement } | null>(null);
  const menuRef = useRef<HTMLDivElement>(null);

  function openMenu(event: MouseEvent<HTMLDivElement>) {
    // Leave file rows, empty-state controls and text selections to the WebView.
    if (event.target !== event.currentTarget) return;
    event.preventDefault();
    setMenu({ x: event.clientX, y: event.clientY, origin: event.currentTarget });
  }

  function closeMenu() {
    setMenu(null);
    menu?.origin.focus({ preventScroll: true });
  }

  useLayoutEffect(() => {
    const popup = menuRef.current;
    if (!menu || !popup) return;
    const { width, height } = popup.getBoundingClientRect();
    popup.style.left = `${Math.max(6, Math.min(menu.x, window.innerWidth - width - 6))}px`;
    popup.style.top = `${Math.max(6, Math.min(menu.y, window.innerHeight - height - 6))}px`;
    popup.querySelector('button')?.focus({ preventScroll: true });

    const dismiss = () => setMenu(null);
    const outside = (event: PointerEvent) => { if (!popup.contains(event.target as Node)) dismiss(); };
    document.addEventListener('pointerdown', outside, true);
    document.addEventListener('scroll', dismiss, true);
    window.addEventListener('resize', dismiss);
    window.addEventListener('blur', dismiss);
    return () => {
      document.removeEventListener('pointerdown', outside, true);
      document.removeEventListener('scroll', dismiss, true);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('blur', dismiss);
    };
  }, [menu]);

  return <aside id="local-files" className="file-explorer" aria-label={t('本地 Markdown 文件')}>
    <header>
      <FolderOpen size={17} aria-hidden="true" />
      <div><span>{t('本地文件夹')}</span><strong title={workspace?.root}>{workspace?.name ?? t('尚未打开文件夹')}</strong></div>
      {onClose && <button type="button" className="icon-button" onClick={onClose} aria-label={t('关闭文件列表')} title={t('关闭文件列表')}><X size={16} /></button>}
    </header>
    {workspace ? <>
      <div className="file-search">
        <label htmlFor="workspace-file-search"><Search size={14} aria-hidden="true" /><span>{t('查找文件')}</span></label>
        <div className="file-search-field">
          <input ref={searchRef} id="workspace-file-search" value={query} onChange={event => setQuery(event.target.value)}
            placeholder={t('文件名或路径')} autoComplete="off" spellCheck={false}
            onKeyDown={event => {
              if (event.key === 'Escape' && !event.nativeEvent.isComposing && query) {
                event.preventDefault(); event.stopPropagation(); clearSearch();
              }
            }} />
          {query && <button type="button" onClick={clearSearch} aria-label={t('清除文件搜索')} title={t('清除文件搜索')}><X size={14} /></button>}
        </div>
      </div>
      <div className="file-scan-status">
        <span role="status" aria-atomic="true">{normalizedQuery
          ? t('找到 {0} / {1} 个文件', files.length.toLocaleString(locale), workspace.files.length.toLocaleString(locale))
          : t('已列出 {0} 个文件', workspace.files.length.toLocaleString(locale))}</span>
        {workspace.scanLimits?.fileCount != null && <p>{t('本次扫描达到 {0} 个文件上限，可能还有文件未显示。', workspace.scanLimits.fileCount.toLocaleString(locale))}</p>}
        {workspace.scanLimits?.depth != null && <p>{t('超过 {0} 层的子文件夹未扫描。', workspace.scanLimits.depth)}</p>}
      </div>
      {files.length ? <div className="file-list" tabIndex={-1} onContextMenu={openMenu}>
        {files.map(entry => <button type="button" key={entry.path} className={entry.path === activePath ? 'active' : ''}
          aria-current={entry.path === activePath ? 'page' : undefined} onClick={() => onOpen(entry)} title={entry.relativePath}>
          <FileText size={15} aria-hidden="true" /><span>{entry.relativePath}</span>
        </button>)}
      </div> : <div className="file-explorer-empty" tabIndex={-1} onContextMenu={openMenu}>
        <p>{normalizedQuery ? t('没有匹配的文件') : t(workspace.scanLimits?.depth != null ? '扫描范围内没有 Markdown 文件。' : '此文件夹中没有 Markdown 文件。')}</p>
        {normalizedQuery && <button type="button" className="text-button" onClick={clearSearch}>{t('清除搜索')}</button>}
      </div>}
    </> : <div className="file-explorer-welcome" tabIndex={-1} onContextMenu={openMenu}>
      <FolderOpen size={28} aria-hidden="true" />
      <p>{t('打开文件夹后，可在这里直接切换其中的 Markdown 文件。')}</p>
      <button type="button" onClick={onChooseFolder}>{t('选择文件夹')}</button>
    </div>}
    {menu && <div ref={menuRef} className="header-menu-popover file-list-menu" role="menu" aria-label={t('本地文件')}
      onBlur={() => setMenu(null)} onKeyDown={event => {
        if (event.key === 'Escape') {
          event.preventDefault();
          event.stopPropagation();
          closeMenu();
        }
      }}>
      <button type="button" role="menuitem" onMouseDown={event => event.preventDefault()}
        onClick={() => { closeMenu(); onNewDocument(); }}>
        <FilePlus2 size={15} aria-hidden="true" /><span>{t('新建文档')}</span><kbd aria-hidden="true">⌘/Ctrl N</kbd>
      </button>
    </div>}
  </aside>;
}
