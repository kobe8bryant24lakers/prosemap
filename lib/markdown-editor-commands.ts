import { EditorView, keymap } from '@codemirror/view';
import { EditorState, Prec } from '@codemirror/state';
import { indentWithTab, isolateHistory } from '@codemirror/commands';
import { search } from '@codemirror/search';
import { indentUnit, syntaxHighlighting } from '@codemirror/language';
import { markdown as markdownLanguage } from '@codemirror/lang-markdown';
import { classHighlighter } from '@lezer/highlight';
import { languages } from './code-blocks';
import { inlineMarkdownEdit, type MarkdownEdit } from './markdown-editing';
import { t } from './i18n';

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
// Keep search state installed when React reconfigures the editor (e.g. locale changes).
// Markdown commands take precedence over default bindings such as Mod-i
// (selectParentSyntax), while remaining scoped to this editor's focus.
export const baseEditorExtensions = [search(), Prec.high(keymap.of([
  { key: 'Mod-b', run: inlineCommand('**') },
  { key: 'Mod-i', run: inlineCommand('*') },
  { key: 'Mod-k', run: inlineCommand('[', '](https://)', '链接文字') },
])), markdownLanguage({ codeLanguages: languages }), indentUnit.of('  '), syntaxHighlighting(classHighlighter), keymap.of([indentWithTab]), EditorView.lineWrapping];

export function searchLocale(locale: string) {
  return EditorState.phrases.of(locale === 'zh-CN' ? {
    'Find': '查找', 'Replace': '替换为', 'next': '下一个', 'previous': '上一个', 'all': '全选匹配',
    'match case': '区分大小写', 'regexp': '正则表达式', 'by word': '全词匹配',
    'replace': '替换', 'replace all': '全部替换', 'close': '关闭查找',
    'current match': '当前匹配', 'on line': '所在行', 'No matches': '没有匹配项',
  } : {});
}
