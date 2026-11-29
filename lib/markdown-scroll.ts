import type { EditorView } from '@codemirror/view';
import { anchoredScrollTop } from './scroll-sync';

export function markdownScrollTarget(editorView: EditorView, previewScroller: HTMLElement, fromEditor: boolean) {
  const editorScroller = editorView.scrollDOM;
  const editorOrigin = editorView.documentTop - editorScroller.getBoundingClientRect().top + editorScroller.scrollTop;
  const previewOrigin = previewScroller.scrollTop - previewScroller.getBoundingClientRect().top;
  const anchors = Array.from(previewScroller.querySelectorAll<HTMLElement>('[data-source-line]')).flatMap(element => {
    const line = Number(element.dataset.sourceLine);
    if (!Number.isInteger(line) || line < 1 || line > editorView.state.doc.lines) return [];
    const editorTop = editorOrigin + editorView.lineBlockAt(editorView.state.doc.line(line).from).top;
    const previewTop = previewOrigin + element.getBoundingClientRect().top;
    return [{ source: fromEditor ? editorTop : previewTop, target: fromEditor ? previewTop : editorTop }];
  });
  const source = fromEditor ? editorScroller : previewScroller;
  const target = fromEditor ? previewScroller : editorScroller;
  return anchoredScrollTop(source.scrollTop, source.scrollHeight - source.clientHeight, target.scrollHeight - target.clientHeight, anchors);
}
