'use client';

import { t, uiMessage } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';

import { createContext, memo, useContext, useLayoutEffect, useMemo, useRef, useState, type ImgHTMLAttributes } from 'react';
import PreviewImage from './PreviewImage';
import { SharedAttachmentPreview } from './SharedAttachmentPreview';
import { isDesktopRuntime } from '@/lib/ai-client';
import { previewHeadingIds, isExternalPreviewLink, isRelativeFileLink } from '@/lib/preview-links';
import { openRelativeFile } from '@/lib/local-desktop';
import CodeBlock from './CodeBlock';
import { ChevronLeft, ChevronRight, FileText } from 'lucide-react';
import { previewSections } from '@/lib/large-markdown-preview';
import ReactMarkdown, { type Components } from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { previewHtmlSanitize, previewUrlTransform } from '@/lib/preview-html';
import { liftEmbeddedImages, restoreEmbeddedImages } from '@/lib/embedded-images';
import { createMermaidTarget, type MermaidTarget } from '@/lib/editor';
import { compactJsonPreviewIndentation, previewLineBreaks } from '@/lib/markdown-preview';
import { relativeFileLinks } from '@/lib/relative-file-links';
import MermaidDiagram from './MermaidDiagram';
import { previewSourceLines } from '@/lib/preview-source-lines';
import { previewTables } from '@/lib/preview-tables';

type MarkdownPreviewProps = {
  markdown: string;
  documentPath?: string | null;
  shared?: boolean;
  revealHeading?: { line: number };
  onEditMermaid?: (target: NonNullable<MermaidTarget>) => void;
};

const PreviewImg = ({ src, alt, title, width, height }: ImgHTMLAttributes<HTMLImageElement>) => {
  const { documentPath, shared } = useContext(PreviewContext);
  const source = typeof src === 'string' ? src : '';
  // Rooms load files as attachments. Image data is already in the document.
  if (shared && !source.startsWith('data:')) return <SharedAttachmentPreview src={source} alt={alt} width={width} height={height} image/>;
  return <PreviewImage src={source} alt={alt} title={title} width={width} height={height} documentPath={documentPath} shared={shared} />;
};

const PreviewContext = createContext<MarkdownPreviewProps & { offset: number }>({ markdown: '', offset: 0 });

const PreviewTable: Components['table'] = ({ node, ...props }) => (
  <div className="preview-table-scroll" role="group" aria-label={t('表格')} tabIndex={0} data-source-line={node?.properties.dataSourceLine} data-wide={node?.properties.dataWide}>
    <table {...props} data-source-line={undefined} data-wide={undefined} />
  </div>
);

const PreviewPre: Components['pre'] = ({ children, node }) => {
  const sourceLine = node?.properties.dataSourceLine;
  const code = node?.children.find((child) => child.type === 'element' && child.tagName === 'code');
  if (code?.type === 'element') {
    const language = /language-([^\s]+)/.exec(String(code.properties.className ?? ''))?.[1]?.toLowerCase() ?? '';
    if (language !== 'mermaid') {
      const source = code.children.map((child) => child.type === 'text' ? child.value : '').join('').replace(/\n$/, '');
      return <div data-source-line={sourceLine}><CodeBlock source={language === 'json' ? compactJsonPreviewIndentation(source) : source} language={language} /></div>;
    }
  }
  return <pre data-source-line={sourceLine}>{children}</pre>;
};

const PreviewCode: Components['code'] = ({ className, children, node, ...props }) => {
  const { markdown, onEditMermaid, shared, offset } = useContext(PreviewContext);
  const language = /language-([^\s]+)/.exec(className ?? '')?.[1]?.toLowerCase();
  const value = String(children).replace(/\n$/, '');
  if (language === 'mermaid') {
    // Resource-bearing diagram directives can request assets during layout, before SVG sanitization.
    if (shared && /(?:^\s*---|%%\{|<(?!(?:br\s*\/?>))|\b(?:img|image|icon|href|src)\s*[:=]|\burl\s*\(|^\s*(?:click|link)\s)/im.test(value)) {
      return <span className="preview-image-error">{t('包含外部资源或自定义配置的图表仅显示源码。')}</span>;
    }
    const from = node?.position?.start.offset;
    const to = node?.position?.end.offset;
    const target = onEditMermaid && typeof from === 'number' && typeof to === 'number'
      ? createMermaidTarget(markdown, offset + from, offset + to, value)
      : null;
    return (
      <MermaidDiagram
        code={value}
        onEdit={target && onEditMermaid ? () => onEditMermaid(target) : undefined}
      />
    );
  }
  if (language === 'json') {
    return <code className={className} {...props}>{compactJsonPreviewIndentation(String(children))}</code>;
  }
  return <code className={className} {...props}>{children}</code>;
};

function MarkdownPreview({ markdown, documentPath, onEditMermaid, shared, revealHeading }: MarkdownPreviewProps) {
  useLocale();
  const [linkError, setLinkError] = useState('');
  const sections = useMemo(() => previewSections(markdown, shared), [markdown, shared]);
  const article = useRef<HTMLElement>(null);
  const [selection, setSelection] = useState<{ page: number; heading?: { line: number } }>({ page: 0 });
  const nextSection = revealHeading ? sections.findIndex(section => section.linesBefore >= revealHeading.line) : -1;
  const page = revealHeading && selection.heading !== revealHeading
    ? (nextSection < 0 ? sections.length - 1 : Math.max(0, nextSection - 1))
    : Math.min(selection.page, sections.length - 1);
  const setSelected = (page: number) => setSelection({ page, heading: revealHeading });
  useLayoutEffect(() => {
    if (!revealHeading) return;
    const target = article.current?.querySelector<HTMLElement>('[data-heading-line="' + revealHeading.line + '"]');
    const pane = article.current?.closest('.preview-scroll');
    if (target && pane) {
      for (let parent = target.parentElement; parent && parent !== pane; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      pane.scrollTop += target.getBoundingClientRect().top - pane.getBoundingClientRect().top - 20;
    }
  }, [revealHeading]);
  const { offset, linesBefore } = sections[page];
  const visible = markdown.slice(offset, sections[page + 1]?.offset);
  const context = useMemo(() => ({ markdown, documentPath, onEditMermaid, shared, offset }), [markdown, documentPath, onEditMermaid, shared, offset]);
  if (!markdown.trim()) {
    return (
      <div className="preview-empty">
        <span><FileText size={23} /></span>
        <strong>{shared ? t("共享文档有正文后，这里会显示预览。") : t("预览会出现在这里")}</strong>
        {!shared && <p>{t("从左侧开始写 Markdown，内容会实时呈现。")}</p>}
      </div>
    );
  }

  return (
    <PreviewContext.Provider value={context}>{sections.length > 1 && <nav className="preview-pagination" aria-label={t('分段预览')}>
      <button className="icon-button" disabled={page === 0} aria-label={t('上一段预览')} onClick={() => setSelected(page - 1)}><ChevronLeft size={16}/></button>
      <span>{t('分段预览 {0} / {1}', page + 1, sections.length)}</span>
      <button className="icon-button" disabled={page === sections.length - 1} aria-label={t('下一段预览')} onClick={() => setSelected(page + 1)}><ChevronRight size={16}/></button>
    </nav>}<article ref={article} className="markdown-body">
      <>{linkError && <div className="preview-link-error" role="alert">{uiMessage(linkError)}</div>}<PageContent visible={visible} linesBefore={linesBefore} shared={shared} documentPath={documentPath} setLinkError={setLinkError}/></>
    </article></PreviewContext.Provider>
  );
}

// Updates on other pages can change the full source without changing the
// visible Markdown. Keep its parse tree while context consumers (including
// Mermaid edit targets) continue to receive the current source and offset.
const PageContent = memo(function PageContent({ visible, linesBefore, shared, documentPath, setLinkError }: {
  visible: string;
  linesBefore: number;
  shared?: boolean;
  documentPath?: string | null;
  setLinkError: (message: string) => void;
}) {
  useLocale();
  const components: Components = {
    img: PreviewImg,
    a({ children, href, title, style }) {
      if (shared && href && !href.startsWith('#') && !isExternalPreviewLink(href)) {
        return <SharedAttachmentPreview src={href}>{children}</SharedAttachmentPreview>;
      }
      return <a href={href} title={title} style={style} target={href?.startsWith('#') ? undefined : '_blank'} rel="noreferrer noopener" onClick={async (event) => {
        setLinkError('');
        if (href?.startsWith('#')) {
          event.preventDefault();
          try {
            const id = decodeURIComponent(href.slice(1));
            const target = Array.from(event.currentTarget.closest('article')?.querySelectorAll('[id]') ?? []).find((element) => element.id === id);
            if (target) requestAnimationFrame(() => {
              // Clearing a previous link error changes the article height.
              // Scroll after that DOM update so the heading remains visible.
              if (target.isConnected) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
            });
            else setLinkError(t("未找到对应的文档标题"));
          } catch { setLinkError(t("标题链接无效")); }
          return;
        }
        if (href && isRelativeFileLink(href)) {
          event.preventDefault();
          if (!documentPath) { setLinkError(t("请先保存 Markdown 文档，再打开相对路径文件。")); return; }
          try {
            await openRelativeFile(documentPath, href);
          } catch (error) { setLinkError(uiMessage(error instanceof Error ? error.message : String(error))); }
          return;
        }
        if (!href || !isExternalPreviewLink(href)) {
          event.preventDefault();
          setLinkError(t("暂不支持此链接类型，请使用完整网页地址或页内标题链接。"));
          return;
        }
        // Prevent default before awaiting desktop detection; browser windows must
        // still be opened synchronously within the user gesture.
        if ('__TAURI_INTERNALS__' in window) {
          event.preventDefault();
          try {
            if (await isDesktopRuntime()) {
              const { invoke } = await import('@tauri-apps/api/core');
              await invoke('open_external_url', { url: href });
            }
          } catch { setLinkError(t("无法打开链接，请检查系统默认浏览器或邮件应用。")); }
        }
      }}>{children}</a>;
    },
    pre: PreviewPre,
    code: PreviewCode,
    table: PreviewTable,
  };

  const lifted = liftEmbeddedImages(visible);
  return <ReactMarkdown remarkPlugins={[remarkGfm, [relativeFileLinks, { roomImages: shared }], previewLineBreaks]} rehypePlugins={[rehypeRaw, [previewHtmlSanitize, { shared }], [restoreEmbeddedImages, lifted], [previewHeadingIds, linesBefore], [previewSourceLines, linesBefore], previewTables]} urlTransform={previewUrlTransform} components={components}>{lifted.text}</ReactMarkdown>;
});

export default memo(MarkdownPreview);
