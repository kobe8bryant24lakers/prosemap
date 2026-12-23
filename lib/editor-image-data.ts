import { SearchQuery, setSearchQuery } from '@codemirror/search';
import { EditorSelection, EditorState, Prec, StateField, type Range, type SelectionRange, type StateCommand, type Text } from '@codemirror/state';
import { Decoration, EditorView, keymap, WidgetType, type DecorationSet } from '@codemirror/view';
import { imageDataIn } from './embedded-images';
import { t } from './i18n';

class ImageName extends WidgetType {
  constructor(readonly name: string) { super(); }
  eq(other: ImageName) { return other.name === this.name; }
  // Clicks and drags belong to the editor, as on the text around it.
  ignoreEvent() { return false; }
  toDOM() {
    const label = document.createElement('span');
    label.className = 'cm-image-data';
    label.textContent = this.name;
    // Asked for each time, because the language can change while the label stays.
    label.addEventListener('mouseenter', () => { label.title = t('图片的 base64 数据仍完整保存在文档中，这里只显示格式和大小。'); });
    return label;
  }
}

function namesIn(doc: Text, from: number, to: number) {
  const names: Range<Decoration>[] = [];
  for (let parts = doc.iterRange(from, to), at = from; !parts.next().done; at += parts.value.length) {
    if (parts.lineBreak) continue;
    for (const image of imageDataIn(parts.value)) names.push(Decoration.replace({ widget: new ImageName(image.name) }).range(at + image.from, at + image.to));
  }
  return names;
}

const imageNames = StateField.define<DecorationSet>({
  create: state => Decoration.set(namesIn(state.doc, 0, state.doc.length)),
  update(names, transaction) {
    if (!transaction.docChanged) return names;
    const doc = transaction.newDoc;
    let next = names.map(transaction.changes);
    // Data never spans lines, so only the lines that changed can hold something new.
    transaction.changes.iterChangedRanges((_fromBefore, _toBefore, from, to) => {
      const start = doc.lineAt(from).from, end = doc.lineAt(to).to;
      next = next.update({ filterFrom: start, filterTo: end, filter: () => false, add: namesIn(doc, start, end) });
    });
    return next;
  },
  // The caret steps over a label, and deleting takes it as a whole.
  provide: field => [EditorView.decorations.from(field), EditorView.atomicRanges.of(view => view.state.field(field, false) ?? Decoration.none)],
});

// Whatever sets a selection, it holds all of an image's data or none of it. A double click on the label
// would otherwise select one hidden word, and typing would break the image.
const selectWholeData = EditorState.transactionFilter.of(transaction => {
  if (!transaction.selection || transaction.docChanged) return transaction;
  const names = transaction.startState.field(imageNames), { ranges, mainIndex } = transaction.newSelection;
  const whole = ranges.map(range => {
    let { from, to } = range;
    names.between(from, to, (start, end) => {
      if (from > start && from < end) from = start;
      if (to > start && to < end) to = range.empty ? start : end;
    });
    return from === range.from && to === range.to ? range : range.anchor > range.head ? EditorSelection.range(to, from) : EditorSelection.range(from, to);
  });
  return whole.every((range, index) => range === ranges[index]) ? transaction
    : [transaction, { selection: EditorSelection.create(whole, mainIndex), sequential: true }];
});

// A match may take in a whole image, but never a part of the data that nobody sees.
const outsideImageData = (_match: string, state: EditorState, from: number, to: number) => {
  let outside = true;
  state.field(imageNames, false)?.between(from, to, (start, end) => {
    if ((from > start && from < end) || (to > start && to < end)) outside = false;
  });
  return outside;
};
// Every search gets that rule, including the ones CodeMirror starts itself.
const searchOutsideImageData = EditorState.transactionExtender.of(({ effects }) => {
  const query = effects.reduce<SearchQuery | null>((last, effect) => effect.is(setSearchQuery) ? effect.value : last, null);
  return query && query.test !== outsideImageData ? { effects: setSearchQuery.of(new SearchQuery({ ...query, test: outsideImageData })) } : null;
});

// CodeMirror's own versions of the next two would also put a cursor inside the data, for example at the "image"
// in data:image/png, and what is typed there would break the image unseen.
function* occurrences(state: EditorState, wholeWord: boolean, from = 0, to = state.doc.length) {
  const { main } = state.selection;
  const matches = new SearchQuery({ search: state.sliceDoc(main.from, main.to), literal: true, caseSensitive: true, wholeWord, test: outsideImageData }).getCursor(state, from, to);
  for (let match = matches.next(); !match.done; match = matches.next()) yield EditorSelection.range(match.value.from, match.value.to);
}
const selectNextOccurrence: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection, text = state.sliceDoc(main.from, main.to), word = state.wordAt(main.head), last = ranges[ranges.length - 1];
  // Without a selection CodeMirror first selects the word at each cursor.
  if (ranges.some(range => range.empty || state.sliceDoc(range.from, range.to) !== text)) return false;
  const wholeWord = word?.from === main.from && word.to === main.to;
  for (const [from, to] of [[last.to, state.doc.length], [0, last.from]]) for (const next of occurrences(state, wholeWord, from, to)) {
    if (ranges.some(range => range.from === next.from)) continue;
    dispatch(state.update({ selection: state.selection.addRange(next, false), effects: EditorView.scrollIntoView(next.to) }));
    return true;
  }
  return true;
};
const selectAllOccurrences: StateCommand = ({ state, dispatch }) => {
  const { main, ranges } = state.selection, found: SelectionRange[] = [];
  if (ranges.length > 1 || main.empty) return false;
  for (const next of occurrences(state, false)) if (found.push(next) > 1000) return true;
  dispatch(state.update({ selection: EditorSelection.create(found, Math.max(0, found.findIndex(range => range.from === main.from))), userEvent: 'select.search.matches' }));
  return true;
};

/** Shows the base64 data of an image as one short label. The document itself keeps all of it. */
export const shortImageData = [imageNames, selectWholeData, searchOutsideImageData, Prec.high(keymap.of([
  { key: 'Mod-d', run: selectNextOccurrence, preventDefault: true },
  { key: 'Mod-Shift-l', run: selectAllOccurrences, preventDefault: true },
]))];
