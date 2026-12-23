import type { Element, ElementContent, Root } from 'hast';

/** While reading, text, tables and drawings are this wide, in px. What cannot fit there gets the wide size (see app/globals.css). */
export const READING_WIDTH = 720;
const WIDE = 1040;

// Rough widths in em: a Chinese, Japanese or Korean character fills the square, a Latin letter about half of it.
const square = String.raw`\u1100-\u11ff\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe4f\uff00-\uff60\uffe0-\uffe6\p{Extended_Pictographic}`;
const squares = new RegExp(`[${square}]`, 'u'), words = new RegExp(String.raw`[^\s${square}]+`, 'gu');
const widthOf = (text: string) => [...text].reduce((width, character) => width + (squares.test(character) ? 1 : .56), 0);

// Text up to SHORT stays on one line, and up to PHRASE if the table fits even so. Longer text gets at least ROOM on each line.
const SHORT = 5, PHRASE = 10, ROOM = 6;
// A word stays whole, unless it is as long as a web address. Then it may break, but not into less than LEAST.
const WORD = 18, LEAST = 12;
// The size of the table's letters and the padding beside them in px, with something to spare for wider letters.
const needed = (columns: number[]) => columns.reduce((sum, width) => sum + width * 14 + 28, 2) * 1.04;

type Kind = 'line' | 'phrase' | 'text' | 'long';

const textOf = (node: ElementContent): string => node.type === 'text' ? node.value.replace(/\s+/g, ' ')
  : node.type !== 'element' ? '' : node.tagName === 'br' ? '\n' : node.children.map(textOf).join('');
const hasPicture = (node: Element): boolean => node.children.some(child => child.type === 'element' && (child.tagName === 'img' || hasPicture(child)));

/** How a cell may wrap, the least width it needs then, and what it needs to stay on one line where that is worth it. */
function needsOf(cell: Element): { kind: Kind; least: number; whole: number } {
  const lines = textOf(cell).split('\n').map(line => line.trim());
  const line = Math.max(...lines.map(widthOf)), word = Math.max(0, ...lines.flatMap(line => line.match(words) ?? []).map(widthOf));
  if (word > WORD) return { kind: 'long', least: LEAST, whole: LEAST };
  const least = Math.max(ROOM, word);
  if (hasPicture(cell) || (line > PHRASE && line !== word)) return { kind: 'text', least, whole: least };
  return line <= SHORT || line === word ? { kind: 'line', least: line, whole: line } : { kind: 'phrase', least, whole: line };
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
  const least: number[] = [], whole: number[] = [], phrases: Element[] = [];
  const visit = (node: Element) => {
    let column = 0;
    for (const child of node.children) {
      if (child.type !== 'element') continue;
      if (child.tagName !== 'td' && child.tagName !== 'th') { visit(child); continue; }
      const needs = needsOf(child), span = Number(child.properties.colSpan) || 1;
      child.properties.dataCell = needs.kind;
      if (needs.kind === 'phrase') phrases.push(child);
      if (needs.kind === 'long') addBreaks(child);
      if (span === 1) {
        least[column] = Math.max(least[column] ?? 0, needs.least);
        whole[column] = Math.max(whole[column] ?? 0, needs.whole);
      }
      column += span;
    }
  };
  visit(table);
  const wide = needed(least) > READING_WIDTH;
  if (wide) table.properties.dataWide = true;
  if (needed(whole) > (wide ? WIDE : READING_WIDTH)) for (const cell of phrases) cell.properties.dataCell = 'text';
}

/**
 * Marks how each cell may wrap, and which tables cannot fit into the width of the text even then.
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
