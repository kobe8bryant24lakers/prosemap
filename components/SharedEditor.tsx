import { useCallback, useDeferredValue, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { Eye, ListTree, Maximize2, PenLine, Sparkles, Workflow } from 'lucide-react';
import { t } from '@/lib/i18n';
import { countDocumentCharacters, findMermaidTarget, type MermaidTarget } from '@/lib/editor';
import { Compartment, EditorState, Prec } from '@codemirror/state';
import { EditorView, keymap, drawSelection, highlightActiveLine, highlightActiveLineGutter } from '@codemirror/view';
import { defaultKeymap } from '@codemirror/commands';
import { foldKeymap, bracketMatching } from '@codemirror/language';
import { autocompletion, closeBrackets, completionKeymap, closeBracketsKeymap } from '@codemirror/autocomplete';
import { openSearchPanel, searchKeymap } from '@codemirror/search';
import { yCollab, yUndoManagerKeymap } from 'y-codemirror.next';
import { UndoManager } from 'yjs';
import { type SharedSession } from '@/lib/collaboration-session';
import MarkdownPreview from './MarkdownPreview';
import { captureSharedRange, type SharedRange } from '@/lib/shared-range';
import { liftImagesForAi } from '@/lib/ai-image-data';
import SharedAiEditor from './SharedAiEditor';
import { useSharedModels } from './SharedModels';
import SharedMermaidWorkbench, { type DiagramDraft } from './SharedMermaidWorkbench';
import MarkdownFormattingToolbar from './MarkdownFormattingToolbar';
import DocumentOutline from './DocumentOutline';
import { applyMarkdownEdit, baseEditorExtensions, editorTheme, inlineCommand, searchLocale } from '@/lib/markdown-editor-commands';
import { lineMarkdownEdit } from '@/lib/markdown-editing';
import { findCodeBlock, formatCode } from '@/lib/code-blocks';
import { markdownScrollTarget } from '@/lib/markdown-scroll';
import { useLocale } from '@/lib/use-locale';
import { useTheme } from '@/lib/use-theme';

export default function SharedEditor({ session, locked }: { session: SharedSession; locked: boolean }) {
  const host = useRef<HTMLDivElement>(null);
  const editor = useRef<EditorView | null>(null);
  const history = useRef<UndoManager | null>(null);
  const previewPane = useRef<HTMLDivElement>(null);
  const [layout, setLayout] = useState<'split' | 'editor' | 'preview'>('split');
  const [focused, setFocused] = useState(false), [outline, setOutline] = useState(false), [syncScroll, setSyncScroll] = useState(false);
  const [revealHeading, setRevealHeading] = useState<{ line: number }>();
  const [cursorLine, setCursorLine] = useState(1);
  const locale = useLocale();
  const theme = useTheme();
  const [language] = useState(() => new Compartment());
  const [appearance] = useState(() => new Compartment());
  const focusToggle = useRef<HTMLButtonElement>(null);
  const models = useSharedModels();
  const [ai, setAi] = useState<SharedRange | null>(null);
  const [diagram, setDiagram] = useState<DiagramDraft | null>(null);
  const [toolError, setToolError] = useState('');
  const [text, setText] = useState(() => session.body.toString());
  const preview = useDeferredValue(text);
  const [readableCharacters, setReadableCharacters] = useState(0);
  useLayoutEffect(() => {
    let timer: number | undefined;
    const publish = () => {
      timer = undefined;
      setText(session.body.toString());
    };
    // Share one snapshot between a burst of local and remote edits. A fixed
    // window still advances the preview during continuous input.
    const changed = () => {
      if (timer !== undefined) return;
      if (session.body.length < 48 * 1024) publish();
      else timer = window.setTimeout(publish, 40);
    };
    publish();
    session.body.observe(changed);
    return () => { window.clearTimeout(timer); session.body.unobserve(changed); };
  }, [session]);
  useLayoutEffect(() => {
    const undo = locked ? false : new UndoManager(session.body, { trackedOrigins: new Set([session.confirmedEdit]) });
    const view = new EditorView({ parent: host.current!, state: EditorState.create({
      doc: session.body.toString(),
      extensions: [drawSelection(), highlightActiveLine(), highlightActiveLineGutter(), language.of([]), appearance.of([]), bracketMatching(), ...baseEditorExtensions,
        ...(locked ? [] : [autocompletion(), closeBrackets()]), EditorState.readOnly.of(locked), EditorView.editable.of(!locked),
        EditorView.updateListener.of(update => {
          if (!update.selectionSet && !update.docChanged) return;
          if (update.docChanged) setReadableCharacters(countDocumentCharacters(update.state.doc));
          const sel = update.state.selection.main;
          setCursorLine(update.state.doc.lineAt(sel.head).number);
        }),
        EditorView.contentAttributes.of({ 'aria-label': t('共享 Markdown 正文'), role: 'textbox', 'aria-readonly': String(locked), tabindex: '0' }),
        yCollab(session.body, session.awareness, { undoManager: undo }), Prec.high(keymap.of(locked ? [] : yUndoManagerKeymap)),
        keymap.of([...searchKeymap, ...foldKeymap, ...completionKeymap, ...closeBracketsKeymap, ...defaultKeymap])],
    }) });
    editor.current = view;
    setReadableCharacters(countDocumentCharacters(view.state.doc));
    history.current = undo || null;
    return () => { history.current = null; editor.current = null; view.destroy(); if (undo) undo.destroy(); };
  }, [session, locked, language, appearance]);
  useLayoutEffect(() => {
    if (layout !== 'preview') editor.current?.requestMeasure();
  }, [focused, layout, outline]);
  useLayoutEffect(() => { editor.current?.dispatch({ effects: language.reconfigure(searchLocale(locale)) }); }, [locale, language, locked, session]);
  useLayoutEffect(() => { editor.current?.dispatch({ effects: appearance.reconfigure(editorTheme(theme)) }); }, [theme, appearance, locked, session]);
  useEffect(() => {
    const view = editor.current;
    const left = editor.current?.scrollDOM, right = previewPane.current;
    if (!syncScroll || !view || !left || !right || layout !== 'split' || focused) return;
    let last: { element: HTMLElement; top: number } | undefined;
    function sync(from: HTMLElement, to: HTMLElement) {
      if (last?.element === from && Math.abs(last.top - from.scrollTop) <= 1) { last = undefined; return; }
      const next = markdownScrollTarget(view!, right!, from === left);
      if (Math.abs(next - to.scrollTop) > 1) { to.scrollTop = next; last = { element: to, top: to.scrollTop }; }
    }
    const a = () => sync(left, right), b = () => sync(right, left);
    left.addEventListener('scroll', a); right.addEventListener('scroll', b);
    const observer = new ResizeObserver(a);
    const article = right.querySelector('article');
    if (article) observer.observe(article);
    a();
    return () => { observer.disconnect(); left.removeEventListener('scroll', a); right.removeEventListener('scroll', b); };
  }, [layout, syncScroll, focused, session, locked]);
  async function formatBlock() {
    const view = editor.current;
    if (locked || !view) return;
    const block = findCodeBlock(view.state.doc.toString(), view.state.selection.main.head);
    if (!block) { setToolError(t('请将光标放入带有语言标记的顶层代码块中')); return; }
    const target = captureSharedRange(session.body, block.from, block.to);
    try { const formatted = await formatCode(block.source, block.language); await session.replaceRange(target, formatted); setToolError(''); }
    catch (e) { setToolError(e instanceof Error ? e.message : String(e)); }
  }
  function openAi() {
    const selection = editor.current?.state.selection.main;
    if (!selection || locked) return;
    const source = session.body.toString();
    let { from, to } = selection;
    if (from === to) {
      const before = source.lastIndexOf('\n\n', Math.max(0, from - 2));
      const after = source.indexOf('\n\n', from);
      from = before < 0 ? 0 : before + 2; to = after < 0 ? source.length : after;
    }
    if (liftImagesForAi(source.slice(from, to)).text.length > 100000) { setToolError(t('AI 单次处理内容不能超过 10 万字符，请先选择较小范围')); return; }
    setToolError(''); setAi(captureSharedRange(session.body, from, to));
  }
  const openDiagram = useCallback((target?: MermaidTarget) => {
    if (locked || !session.state.guardedEdits) return;
    const at = editor.current?.state.selection.main.head ?? session.body.length;
    const source = session.body.toString();
    const current = target === undefined ? findMermaidTarget(source, at) : target;
    if (current && source.slice(current.from, current.to) !== current.fenced) { setToolError(t('预览正在更新，请稍后再打开图表')); return; }
    setToolError(''); setDiagram({ diagram: current, range: captureSharedRange(session.body, current?.from ?? at, current?.to ?? at) });
  }, [locked, session]);
  function format(action: (view: EditorView) => void) {
    const view = editor.current;
    if (!view || locked) return;
    history.current?.stopCapturing();
    action(view);
    history.current?.stopCapturing();
    view.focus();
  }
  const shown = focused && layout === 'split' ? 'editor' : layout;
  return <div className="shared-editor-shell" data-focus={focused} onKeyDownCapture={event => {
    if (event.isDefaultPrevented() || event.nativeEvent.isComposing || event.altKey) return;
    const target = event.target as HTMLElement;
    if (!target.closest('[aria-modal=true]')?.classList.contains('shared-workspace')) return;
    const key = event.key.toLowerCase();
    if (key === 'escape' && focused && !editor.current?.dom.querySelector('.cm-panel.cm-search')) {
      event.preventDefault(); setFocused(false); focusToggle.current?.focus(); return;
    }
    if (!(event.metaKey || event.ctrlKey) || target.closest('input,textarea,select')) return;
    if (event.shiftKey && (key === 'm' || key === 'f') && !locked) {
      event.preventDefault();
      if (key === 'm') { setFocused(false); openDiagram(); } else void formatBlock();
    } else if (key === 'f' && !event.shiftKey && editor.current && shown !== 'preview') {
      event.preventDefault(); openSearchPanel(editor.current);
    } else if ((key === 'z' || key === 'y') && !locked && !editor.current?.contentDOM.contains(target)) {
      event.preventDefault();
      if (event.shiftKey || key === 'y') history.current?.redo(); else history.current?.undo();
    }
  }}><nav className="shared-editor-options" aria-label={t('文档布局')}>
    <button type="button" aria-pressed={outline} onClick={() => setOutline(!outline)}><ListTree size={14}/>{t('文档大纲')}</button>
    <div className="shared-view-options">{(['editor', 'split', 'preview'] as const).map(mode => <button type="button" key={mode} aria-pressed={layout === mode} onClick={() => setLayout(mode)}>{t(mode === 'editor' ? '纯编辑' : mode === 'split' ? '编辑与预览' : '可视化预览')}</button>)}</div>
    <button type="button" aria-pressed={syncScroll} disabled={shown !== 'split'} onClick={() => setSyncScroll(!syncScroll)}>{t('同步滚动')}</button>
    <button ref={focusToggle} type="button" aria-keyshortcuts="Escape" aria-pressed={focused} onClick={() => setFocused(!focused)}><Maximize2 size={14}/>{t(focused ? '退出专注' : '专注模式')}</button>
    {models.switcher}</nav>
    <div className="shared-editing-area">{outline && <DocumentOutline markdown={text} activeLine={cursorLine} onClose={() => setOutline(false)} onNavigate={h => {
      const view = editor.current; if (!view) return;
      const pos = view.state.doc.line(Math.min(h.line, view.state.doc.lines)).from;
      view.dispatch({ selection: { anchor: pos }, effects: EditorView.scrollIntoView(pos, { y: 'start' }) });
      if (shown === 'preview') setRevealHeading({ line: h.line });
      else view.focus();
    }}/>}<div className="shared-panes" data-layout={shown}>
    <section className="editor-pane"><header className="pane-header"><span className="pane-title"><PenLine size={15}/>{t('Markdown 正文')}</span>
      <button className="header-button is-ai" disabled={locked || !session.state.guardedEdits} title={!session.state.guardedEdits ? t('请先连接新版服务并等待正文同步。') : undefined}
        onClick={openAi}><Sparkles size={14}/>{t('AI 改写')}</button>
      <button className="header-button" disabled={locked || !session.state.guardedEdits} onClick={() => openDiagram()}><Workflow size={14}/>{t('Mermaid 可视化画布')}</button>
      </header><MarkdownFormattingToolbar locked={locked} history={forward => { if (forward) history.current?.redo(); else history.current?.undo(); editor.current?.focus(); }}
        search={() => { if (editor.current) openSearchPanel(editor.current); }} formatCurrentCodeBlock={() => void formatBlock()}
        formatSelection={(before, after, placeholder) => format(inlineCommand(before, after, placeholder))}
        formatLines={style => format(view => { const { anchor, head } = view.state.selection.main; applyMarkdownEdit(view, lineMarkdownEdit(view.state.doc.toString(), anchor, head, style, t('文字'))); })}
        indentSelection={format}
        insertBlock={block => format(view => { const { from, to } = view.state.selection.main; const doc = view.state.doc;
          const insert = (from && doc.sliceString(from - 1, from) !== '\n' ? '\n\n' : '') + block + (to < doc.length && doc.sliceString(to, to + 1) !== '\n' ? '\n\n' : '\n');
          applyMarkdownEdit(view, { from, to, insert, anchor: from + insert.length, head: from + insert.length }); })}/>
      <div ref={host} className="editor-surface"/><div className="shared-editor-stats">{t('第 {0} 行 · {1} 字符', cursorLine, readableCharacters.toLocaleString(locale))}</div></section>
    <section className="preview-pane"><header className="pane-header"><span className="pane-title"><Eye size={15}/>{t('可视化预览')}</span>
      {shown === 'preview' && <button className="header-button is-ai" disabled={locked || !session.state.guardedEdits} onClick={openAi}><Sparkles size={14}/>{t('AI 改写')}</button>}
      <button className="header-button" disabled={locked || !session.state.guardedEdits} onClick={() => openDiagram(null)}><Workflow size={14}/>{t('新建图表')}</button></header>
      <div className="preview-scroll" ref={previewPane}><MarkdownPreview markdown={preview} shared revealHeading={revealHeading} onEditMermaid={!locked && session.state.guardedEdits ? openDiagram : undefined}/></div></section>
  </div></div>{toolError && <p className="collab-error" role="status">{toolError}</p>}
    {ai && !locked && <SharedAiEditor session={session} config={models.config} target={ai} settings={models.openSettings} close={() => setAi(null)}/>}
    {diagram && !locked && <SharedMermaidWorkbench session={session} draft={diagram} models={models} close={() => setDiagram(null)}/>}
    {models.dialogs}</div>;
}
