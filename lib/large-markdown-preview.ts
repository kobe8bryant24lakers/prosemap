import { legacyTextBytes } from './collaboration-limits.ts';

const sectionSize = 48 * 1024;

// Scan one fence ahead so ordinary code and diagram blocks stay together.
// Even a single large block must not force an unbounded preview render.
function* closedFences(text: string) {
  const markers = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)(?:\r?\n|$)/gm;
  let open: { from: number; marker: string } | undefined;
  for (const match of text.matchAll(markers)) {
    const [, marker, rest] = match;
    if (!open) {
      if (marker[0] !== '`' || !rest.includes('`')) open = { from: match.index, marker };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && !rest.trim()) {
      const to = match.index + match[0].length;
      if (to - open.from <= 2 * sectionSize) yield { from: open.from, to };
      open = undefined;
    }
  }
}

// Keep the Markdown parser and rendered DOM bounded for large imports. Offsets
// refer to the original source so local canvas edits still target the right block.
export function previewSections(text: string) {
  const pages = [{ offset: 0, linesBefore: 0 }];
  if (text.length * 3 <= legacyTextBytes
    || (text.length <= legacyTextBytes && new TextEncoder().encode(text).length <= legacyTextBytes)) return pages;
  const fences = closedFences(text);
  let fence = fences.next().value;
  let offset = 0, linesBefore = 0;
  while (offset + sectionSize < text.length) {
    const end = offset + sectionSize;
    const tail = text.slice(end - 4096, end);
    const paragraph = tail.lastIndexOf('\n\n');
    const newline = tail.lastIndexOf('\n');
    let next = paragraph >= 0 ? end - tail.length + paragraph + 2 : newline >= 0 ? end - tail.length + newline + 1 : end;
    if (/[\uDC00-\uDFFF]/.test(text[next])) next--;
    while (fence && fence.to <= next) fence = fences.next().value;
    if (fence && fence.from < next && next < fence.to) {
      next = fence.from > offset ? fence.from : fence.to;
    }
    if (next >= text.length) break;
    for (let i = offset; i < next; i++) if (text.charCodeAt(i) === 10) linesBefore++;
    pages.push({ offset: next, linesBefore });
    offset = next;
  }
  return pages;
}
