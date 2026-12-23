'use client';

import { useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { ChevronDown, ChevronRight, FilePlus2, FileText, FolderOpen, RefreshCw, Search, X } from 'lucide-react';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { buildFileTree, displayFileName, folderAncestors, initiallyExpanded, matchingFiles, type FileTreeNode } from '@/lib/file-tree';
import { shortcut } from '@/lib/shortcuts';
import type { LocalFileEntry, LocalWorkspace } from '@/lib/local-desktop';

type Props = {
  workspace: LocalWorkspace | null;
  activePath: string | null;
  refreshing: boolean;
  onNewDocument: () => void;
  onOpen: (entry: LocalFileEntry) => void;
  onChooseFolder: () => void;
  onRefresh: () => void;
};

/** The open folder as nested lists of buttons: folders first, each file by its own name. */
export default function FileTree({ workspace, activePath, refreshing, onNewDocument, onOpen, onChooseFolder, onRefresh }: Props) {
  const locale = useLocale();
  const [open, setOpen] = useState(true);
  const [query, setQuery] = useState<string | null>(null); // null while the search field is put away
  const searching = Boolean(query?.trim());
  const searchRef = useRef<HTMLInputElement>(null);
  const searchToggle = useRef<HTMLButtonElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const files = useMemo(() => workspace?.files ?? [], [workspace]);
  const tree = useMemo(() => buildFileTree(files), [files]);
  const matches = useMemo(() => matchingFiles(files, query ?? ''), [files, query]);
  const activeFile = files.find(file => file.path === activePath);
  const [expanded, setExpanded] = useState<ReadonlySet<string>>(() => initiallyExpanded(files, activePath));
  // Opening a file reveals it once; its folders can still be closed afterwards.
  const [revealed, setRevealed] = useState(activeFile?.path);
  if (activeFile && activeFile.path !== revealed) {
    setRevealed(activeFile.path);
    setExpanded(current => new Set([...current, ...folderAncestors(activeFile.relativePath)]));
  }
  useEffect(() => {
    listRef.current?.querySelector('[aria-current]')?.scrollIntoView({ block: 'nearest' });
  }, [revealed]);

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

  function toggleSearch() {
    if (query !== null) { setQuery(null); searchToggle.current?.focus(); return; }
    setOpen(true);
    setQuery('');
    requestAnimationFrame(() => searchRef.current?.focus());
  }
  const clearSearch = () => { setQuery(''); searchRef.current?.focus(); };

  // A folder can hold thousands of files, and the page renders on every key press.
  const openEntry = useRef(onOpen);
  useLayoutEffect(() => { openEntry.current = onOpen; });
  const rows = useMemo(() => {
    const fileRow = (entry: LocalFileEntry, name: string, folder?: string) => <button type="button" className={`file-row${entry.path === activePath ? ' active' : ''}`}
      aria-current={entry.path === activePath ? 'page' : undefined} title={entry.relativePath} onClick={() => openEntry.current(entry)}>
      <FileText size={15} aria-hidden="true" /><span>{name}</span>{folder && <small>{folder}</small>}
    </button>;
    const toggle = (path: string) => setExpanded(current => {
      const next = new Set(current);
      if (!next.delete(path)) next.add(path);
      return next;
    });
    const branch = (nodes: FileTreeNode[]) => <ul>{nodes.map(node => {
      if (node.kind === 'file') return <li key={node.entry.path}>{fileRow(node.entry, node.name)}</li>;
      const unfolded = expanded.has(node.path), Chevron = unfolded ? ChevronDown : ChevronRight;
      return <li key={`${node.path}/`}>
        <button type="button" className="folder-row" aria-expanded={unfolded} title={node.path} onClick={() => toggle(node.path)}><Chevron size={15} aria-hidden="true" /><span>{node.name}</span></button>
        {unfolded && branch(node.children)}
      </li>;
    })}</ul>;
    return searching ? <ul>{matches.map(entry => <li key={entry.path}>{fileRow(entry, displayFileName(entry.name), folderAncestors(entry.relativePath).at(-1))}</li>)}</ul> : branch(tree);
  }, [searching, matches, tree, expanded, activePath]);

  const limits = workspace?.scanLimits;
  return <aside id="local-files" className="sidebar-section file-explorer" aria-label={t('本地 Markdown 文件')}>
    <header>
      <button type="button" className="sidebar-heading" aria-expanded={open} title={workspace?.root} onClick={() => setOpen(current => !current)}><span>{workspace?.name ?? t('本地文件')}</span></button>
      {workspace && <>
        <button ref={searchToggle} type="button" className="icon-button" aria-label={t('搜索文件')} title={t('搜索文件')} aria-expanded={query !== null} onClick={toggleSearch}><Search size={14} aria-hidden="true" /></button>
        <button type="button" className="icon-button" aria-label={t('新建文档')} title={t('新建文档')} onClick={onNewDocument}><FilePlus2 size={14} aria-hidden="true" /></button>
        <button type="button" className="icon-button" aria-label={t('刷新文件')} title={t('刷新文件')} disabled={refreshing} aria-busy={refreshing} onClick={onRefresh}><RefreshCw size={14} className={refreshing ? 'is-spinning' : undefined} aria-hidden="true" /></button>
      </>}
    </header>
    {open && (workspace ? <>
      {query !== null && <div className="file-search">
        <Search size={14} aria-hidden="true" />
        <input ref={searchRef} value={query} onChange={event => setQuery(event.target.value)} aria-label={t('查找文件')}
          placeholder={t('文件名或路径')} autoComplete="off" spellCheck={false}
          onKeyDown={event => {
            if (event.key !== 'Escape' || event.nativeEvent.isComposing) return;
            event.preventDefault(); event.stopPropagation();
            if (query) clearSearch(); else toggleSearch();
          }} />
        {query && <button type="button" onClick={clearSearch} aria-label={t('清除文件搜索')} title={t('清除文件搜索')}><X size={14} aria-hidden="true" /></button>}
      </div>}
      {/* The count is worth a line only next to a search or a warning. */}
      <div className={`file-scan-status${searching || limits?.fileCount != null || limits?.depth != null ? '' : ' visually-hidden'}`}>
        <span role="status" aria-atomic="true">{searching
          ? t('找到 {0} / {1} 个文件', matches.length.toLocaleString(locale), files.length.toLocaleString(locale))
          : t('已列出 {0} 个文件', files.length.toLocaleString(locale))}</span>
        {limits?.fileCount != null && <p>{t('本次扫描达到 {0} 个文件上限，可能还有文件未显示。', limits.fileCount.toLocaleString(locale))}</p>}
        {limits?.depth != null && <p>{t('超过 {0} 层的子文件夹未扫描。', limits.depth)}</p>}
      </div>
      {matches.length ? <div ref={listRef} className="file-list" tabIndex={-1} onContextMenu={openMenu}>{rows}</div>
        : <div className="file-explorer-empty" tabIndex={-1} onContextMenu={openMenu}>
          <p>{searching ? t('没有匹配的文件') : t(limits?.depth != null ? '扫描范围内没有 Markdown 文件。' : '此文件夹中没有 Markdown 文件。')}</p>
          {searching && <button type="button" className="text-button" onClick={clearSearch}>{t('清除搜索')}</button>}
        </div>}
    </> : <div className="file-explorer-welcome" tabIndex={-1} onContextMenu={openMenu}>
      <p>{t('打开文件夹后，可在这里直接切换其中的 Markdown 文件。')}</p>
      <button type="button" className="secondary-button" onClick={onChooseFolder}><FolderOpen size={14} aria-hidden="true" />{t('选择文件夹')}</button>
    </div>)}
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
        <FilePlus2 size={15} aria-hidden="true" /><span>{t('新建文档')}</span><kbd aria-hidden="true">{shortcut('Mod+N')}</kbd>
      </button>
    </div>}
  </aside>;
}
