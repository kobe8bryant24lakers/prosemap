import type { Element, ElementContent, Root } from 'hast';

// While reading, everything is this wide, in px. The rest of the sizes are in app/globals.css too: the letters of a table,
// the padding beside them, and the least room for longer text in em. A crowded table has smaller letters closer together.
const READING_WIDTH = 720;
const USUAL = { letter: 14, padding: 28, room: 6 }, DENSE = { letter: 13, padding: 16, room: 4.5 };

// Rough widths in em: a Chinese, Japanese or Korean character fills the square, a Latin letter about half of it.
const square = String.raw`\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\p{Extended_Pictographic}`;
const squares = new RegExp(`[${square}]`, 'u'), words = new RegExp(String.raw`[^\s${square}]+`, 'gu');
const widthOf = (text: string) => [...text].reduce((width, character) => width + (squares.test(character) ? 1 : .56), 0);

// Text up to SHORT stays on one line, and up to PHRASE if the table fits even so.
const SHORT = 5, PHRASE = 10;
// A word stays whole, unless it is as long as a web address. Then it may break, but not into less than LEAST.
const WORD = 18, LEAST = 12;

type Kind = 'line' | 'words' | 'phrase' | 'text' | 'long';
type Cell = { element: Element; column?: number; kind: Kind; line: number; word: number; piece: number };

const textOf = (node: ElementContent): string => node.type === 'text' ? node.value.replace(/\s+/g, ' ')
  : node.type !== 'element' ? '' : node.tagName === 'br' ? '\n' : node.children.map(textOf).join('');
const hasPicture = (node: Element): boolean => node.children.some(child => child.type === 'element' && (child.tagName === 'img' || hasPicture(child)));

/** How a cell may wrap, and the widths of its longest line, word and piece between spaces. */
function measure(element: Element): Omit<Cell, 'column'> {
  const lines = textOf(element).split('\n').map(line => line.trim()), longest = (texts: string[]) => Math.max(0, ...texts.map(widthOf));
  const line = longest(lines), word = longest(lines.flatMap(line => line.match(words) ?? [])), piece = longest(lines.flatMap(line => line.split(' ')));
  const kind = word > WORD ? 'long' : hasPicture(element) || (line > PHRASE && line !== word) ? 'text'
    : line === word || (line <= SHORT && line === piece) ? 'line' : line <= SHORT ? 'words' : 'phrase';
  return { element, kind, line, word, piece };
}

/** What a table needs in one of its two sizes, with something to spare for wider letters. */
function widthOfTable(cells: Cell[], size: typeof USUAL, whole: Kind[]) {
  const columns: number[] = [];
  for (const { column, kind, line, word, piece } of cells) if (column !== undefined) {
    const width = kind === 'line' || whole.includes(kind) ? line : kind === 'words' ? piece : kind === 'long' ? LEAST : Math.max(size.room, word);
    columns[column] = Math.max(columns[column] ?? 0, width);
  }
  return columns.reduce((sum, width) => sum + width * size.letter + size.padding, 2) * 1.04;
}

/** Lets a long address or path break after its slashes, rather than inside a name. */
function addBreaks(node: Element) {
  node.children = node.children.flatMap((child): ElementContent[] => {
    if (child.type === 'element' && child.tagName !== 'pre') addBreaks(child);
    if (child.type !== 'text') return [child];
    return (child.value.match(/[^/\\_]*[/\\_]+|[^/\\_]+/g) ?? []).flatMap((value, index): ElementContent[] =>
      [...(index ? [{ type: 'element' as const, tagName: 'wbr', properties: {}, children: [] }] : []), { type: 'text', value }]);
  });
}

function markTable(table: Element) {
  const cells: Cell[] = [];
  const visit = (node: Element) => {
    let column = 0;
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (child.tagName !== 'td' && child.tagName !== 'th') { visit(child); continue; }
      const span = Number(child.properties.colSpan) || 1;
      cells.push({ ...measure(child), column: span === 1 ? column : undefined });
      column += span;
    }
  };
  visit(table);
  const fits = (size: typeof USUAL, ...whole: Kind[]) => widthOfTable(cells, size, whole) <= READING_WIDTH;
  const phrases = fits(USUAL, 'words', 'phrase');
  for (const { element, kind } of cells) {
    element.properties.dataCell = kind === 'phrase' && !phrases ? 'text' : kind;
    if (kind === 'long') addBreaks(element);
  }
  if (phrases || fits(USUAL, 'words')) return;
  // Breaking short words is worth it only if the table then fits. Otherwise it scrolls anyway.
  table.properties.dataFit = !fits(DENSE, 'words') && fits(DENSE) ? 'tight' : 'dense';
}

/**
 * Marks how each cell may wrap, and which tables are too crowded for the width of the text at their usual size.
 * Run it after sanitization, so that a document cannot claim these marks for itself.
 */
export function previewTables() {
  return (tree: Root) => {
    const visit = (node: Root | Element) => {
      for (const child of node.children) {
        if (child.type !== 'element') continue;
        if (child.tagName === 'table') markTable(child);
        visit(child);
      }
    };
    visit(tree);
  };
}
