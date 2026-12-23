import { EditorView, keymap, lineNumbers } from '@codemirror/view';
import { EditorState, Prec, type Extension } from '@codemirror/state';
import { indentWithTab, isolateHistory } from '@codemirror/commands';
import { search } from '@codemirror/search';
import { foldGutter, indentUnit, syntaxHighlighting } from '@codemirror/language';
import { markdown, markdownLanguage } from '@codemirror/lang-markdown';
import { classHighlighter } from '@lezer/highlight';
import { languages } from './code-blocks';
import { shortImageData } from './editor-image-data';
import { searchPanel } from './editor-search-panel';
import { inlineMarkdownEdit, type MarkdownEdit } from './markdown-editing';
import { t } from './i18n';
import type { Theme } from './theme';

export function applyMarkdownEdit(view: EditorView, edit: MarkdownEdit) {
  view.dispatch({ changes: { from: edit.from, to: edit.to, insert: edit.insert }, selection: { anchor: edit.anchor, head: edit.head }, scrollIntoView: true, userEvent: 'input.format', annotations: isolateHistory.of('full') });
  view.focus();
  return true;
}
export function inlineCommand(before: string, after = before, placeholder = '文字') {
  return (view: EditorView) => {
    if (view.state.readOnly) return false;
    const { anchor, head } = view.state.selection.main;
    return applyMarkdownEdit(view, inlineMarkdownEdit(view.state.doc.toString(), anchor, head, before, after, t(placeholder)));
  };
}
/** Line numbers, then fold arrows, which show while the pointer is over them (see globals.css). */
const gutters = [lineNumbers(), foldGutter({
  markerDOM(open) {
    const arrow = document.createElement('span');
    arrow.className = open ? 'fold-arrow' : 'fold-arrow is-folded';
    arrow.title = t(open ? '折叠此段' : '展开此段');
    return arrow;
  },
})];

// Keep search state installed when React reconfigures the editor (e.g. locale changes).
// Markdown commands take precedence over default bindings such as Mod-i
// (selectParentSyntax), while remaining scoped to this editor's focus.
export const baseEditorExtensions = [gutters, search({ top: true, createPanel: searchPanel }), Prec.high(keymap.of([
  { key: 'Mod-b', run: inlineCommand('**') },
  { key: 'Mod-i', run: inlineCommand('*') },
  { key: 'Mod-k', run: inlineCommand('[', '](https://)', '链接文字') },
])), markdown({ base: markdownLanguage, codeLanguages: languages }), indentUnit.of('  '), syntaxHighlighting(classHighlighter), keymap.of([indentWithTab]), EditorView.lineWrapping, shortImageData];

/** Tells CodeMirror which theme is on, and gives its own popups and matches the app's colours. */
export function editorTheme(theme: Theme): Extension {
  return EditorView.theme({
    '.cm-tooltip': { border: '1px solid var(--line-strong)', borderRadius: 'var(--radius-md)', backgroundColor: 'var(--raised)', color: 'var(--ink)', boxShadow: 'var(--shadow-md)', overflow: 'hidden' },
    '.cm-tooltip-autocomplete > ul > li[aria-selected]': { backgroundColor: 'var(--accent-soft)', color: 'var(--accent)' },
    '.cm-searchMatch': { borderRadius: '3px', backgroundColor: 'var(--sand)', boxShadow: 'inset 0 0 0 1px var(--sand-line)' },
    '.cm-searchMatch.cm-searchMatch-selected': { backgroundColor: 'var(--sand-strong)' },
    '.cm-selectionMatch': { backgroundColor: 'var(--accent-soft)' },
    '&.cm-focused .cm-matchingBracket': { backgroundColor: 'var(--selection)', color: 'inherit' },
    '.cm-foldPlaceholder': { border: '1px solid var(--line-strong)', backgroundColor: 'var(--tint)', color: 'var(--muted)' },
  }, { dark: theme === 'dark' });
}

/** What CodeMirror itself reads out while searching; the find bar has its own labels. */
export function searchLocale(locale: string) {
  return EditorState.phrases.of(locale === 'zh-CN' ? {
    'current match': '当前匹配', 'on line': '所在行', 'replaced match on line $': '已替换第 $ 行的匹配', 'replaced $ matches': '已替换 $ 处匹配',
  } : {});
}
