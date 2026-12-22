'use client';

import { useEffect, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, X } from 'lucide-react';
import { activeOutlineHeading, documentOutline, findOutlineHeading, outlineRoute, type OutlineHeading } from '@/lib/document-outline';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';

type Props = {
  markdown: string;
  activeLine: number;
  onNavigate: (heading: OutlineHeading) => void;
  /** Given where the outline is a panel of its own. */
  onClose?: () => void;
};

const LONG_DOCUMENT = 20_000;

/** Reading a long document takes a moment, so its outline follows once typing pauses. */
function useOutline(markdown: string) {
  const [settled, setSettled] = useState(markdown);
  const source = markdown.length > LONG_DOCUMENT ? settled : markdown;
  useEffect(() => {
    if (source === markdown) return;
    const timer = window.setTimeout(() => setSettled(markdown), 300);
    return () => window.clearTimeout(timer);
  }, [source, markdown]);
  return { source, headings: useMemo(() => documentOutline(source), [source]) };
}

/** The document as a route: a stop for each section, coloured up to where you are. */
export default function DocumentOutline({ markdown, activeLine, onNavigate, onClose }: Props) {
  useLocale();
  const [open, setOpen] = useState(true);
  const { source, headings } = useOutline(markdown);
  const [collapsed, setCollapsed] = useState<ReadonlySet<string>>(() => new Set());
  const stops = useMemo(() => outlineRoute(headings, activeOutlineHeading(headings, activeLine), collapsed), [headings, activeLine, collapsed]);
  const toggle = (id: string) => setCollapsed(previous => {
    const next = new Set(previous);
    if (!next.delete(id)) next.add(id);
    return next;
  });

  function navigate(heading: OutlineHeading) {
    // Lines may have moved since a long document was last read.
    const current = source === markdown ? heading : findOutlineHeading(documentOutline(markdown), heading.id);
    if (current) onNavigate(current);
  }

  return <aside id="document-outline" className="sidebar-section document-outline" aria-label={t('文档大纲')}>
    <header>
      {onClose ? <><strong className="sidebar-heading">{t('大纲')}</strong>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t('收起大纲')} title={t('收起大纲')}><X size={15} aria-hidden="true" /></button></>
        : <button type="button" className="sidebar-heading" aria-expanded={open} onClick={() => setOpen(current => !current)}><span>{t('大纲')}</span></button>}
    </header>
    {(open || onClose) && (stops.length ? <nav className="outline-list" aria-label={t('章节导航')}>
      <ol>{stops.map(({ heading, depth, state }) => {
        const title = heading.title || t('无标题');
        const closed = collapsed.has(heading.id);
        return <li key={heading.id} className={`outline-row${state === 'current' ? ' active' : ''}`} data-state={state} data-depth={Math.min(depth, 4)} data-minor={heading.level > 2 || undefined}>
          <button type="button" className="outline-link" title={title} aria-current={state === 'current' ? 'location' : undefined} onClick={() => navigate(heading)}>
            <span className="visually-hidden">H{heading.level} </span>{title}</button>
          {heading.children.length > 0 && <button type="button" className="outline-disclosure" aria-expanded={!closed}
            aria-label={closed ? t('展开 {0}', title) : t('收起 {0}', title)} onClick={() => toggle(heading.id)}>
            {closed ? <ChevronRight size={14} aria-hidden="true" /> : <ChevronDown size={14} aria-hidden="true" />}</button>}
        </li>;
      })}</ol>
    </nav> : <p className="outline-empty">{t('暂无标题。使用 Markdown 标题（# 至 ######）创建大纲。')}</p>)}
  </aside>;
}
