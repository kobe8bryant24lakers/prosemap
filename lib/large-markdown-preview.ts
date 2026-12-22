import { legacyTextBytes } from './collaboration-limits.ts';
import { liftEmbeddedImages } from './embedded-images.ts';

const sectionSize = 48 * 1024;
const sharedSectionSize = 24 * 1024;
const sharedSectionLines = 96;

// Scan one fence ahead so ordinary code and diagram blocks stay together.
// Even a single large block must not force an unbounded preview render.
function* closedFences(text: string, includeOversized: boolean) {
  const markers = /^ {0,3}(`{3,}|~{3,})([^\r\n]*)(?:\r?\n|$)/gm;
  let open: { from: number; marker: string } | undefined;
  for (const match of text.matchAll(markers)) {
    const [, marker, rest] = match;
    if (!open) {
      if (marker[0] !== '`' || !rest.includes('`')) open = { from: match.index, marker };
    } else if (marker[0] === open.marker[0] && marker.length >= open.marker.length && !rest.trim()) {
      const to = match.index + match[0].length;
      if (includeOversized || to - open.from <= 2 * sectionSize) yield { from: open.from, to };
      open = undefined;
    }
  }
  if (includeOversized && open) yield { from: open.from, to: text.length };
}

// Offsets come in source order. Count newlines only once, including CRLF
// sources, to keep diagram and outline positions relative to the full document.
function lineCounter(text: string) {
  let lineBreak = text.indexOf('\n'), lines = 0;
  return (offset: number) => {
    while (lineBreak >= 0 && lineBreak < offset) {
      lines++;
      lineBreak = text.indexOf('\n', lineBreak + 1);
    }
    return lines;
  };
}

// Only cut at a blank line before an unindented independent block. A long
// indivisible block can exceed the target, up to the existing fence budget.
function sharedPages(text: string) {
  const pages = [{ offset: 0, linesBefore: 0 }];
  if (text.length <= 2 * sharedSectionSize) return pages;
  // These constructs can depend on content outside their visible section.
  if (text.includes(']:') || /\]\(\s*<?#|<(?:[a-z][\w-]*(?:[\s/>])|[!?])/i.test(text)) return undefined;
  const boundaries = /\r?\n[ \t]*\r?\n(?=[^\s>])(?!(?:[-+*]|\d{1,9}[.)])(?:[ \t]|\r?$))/gm;
  const fences = closedFences(text, true);
  let fence = fences.next().value;
  const count = lineCounter(text);
  let lastSafe = pages[0];

  const considerBreak = (offset: number) => {
    const linesBefore = count(offset);
    let page = pages[pages.length - 1];
    if (offset - page.offset > sharedSectionSize || linesBefore - page.linesBefore > sharedSectionLines) {
      if (lastSafe.offset > page.offset) {
        pages.push(lastSafe);
        page = lastSafe;
      }
      if (offset - page.offset > 2 * sectionSize) return false;
    }
    lastSafe = { offset, linesBefore };
    return true;
  };
  for (const match of text.matchAll(boundaries)) {
    const position = match.index + match[0].length;
    while (fence && fence.to <= position) fence = fences.next().value;
    if (fence && fence.from < position && position < fence.to) continue;
    if (!considerBreak(position)) return undefined;
  }
  return considerBreak(text.length) ? pages : undefined;
}

// Keep the original import boundaries for local files, and for shared files
// whose Markdown cannot be rendered in smaller independent sections.
function importOffsets(text: string) {
  const offsets = [0];
  if (text.length * 3 <= legacyTextBytes
    || (text.length <= legacyTextBytes && new TextEncoder().encode(text).length <= legacyTextBytes)) return offsets;
  const fences = closedFences(text, false);
  let fence = fences.next().value;
  let offset = 0;
  while (offset + sectionSize < text.length) {
    const end = offset + sectionSize;
    const tail = text.slice(end - 4096, end);
    const paragraph = tail.lastIndexOf('\n\n');
    const newline = tail.lastIndexOf('\n');
    let next = paragraph >= 0 ? end - tail.length + paragraph + 2 : newline >= 0 ? end - tail.length + newline + 1 : end;
    if (/[\uDC00-\uDFFF]/.test(text[next])) next--;
    while (fence && fence.to <= next) fence = fences.next().value;
    if (fence && fence.from < next && next < fence.to) next = fence.from > offset ? fence.from : fence.to;
    if (next >= text.length) break;
    offsets.push(next);
    offset = next;
  }
  return offsets;
}

function textSections(text: string, shared: boolean) {
  if (shared) {
    const pages = sharedPages(text);
    if (pages) return pages;
  }
  const offsets = importOffsets(text);
  if (offsets.length === 1) return [{ offset: 0, linesBefore: 0 }];
  const count = lineCounter(text);
  return offsets.map(offset => ({ offset, linesBefore: count(offset) }));
}

// Image data does not count towards a page, so breaks fall between lines and
// not inside an image.
export function previewSections(source: string, shared = false) {
  const { text, sourceOffset } = liftEmbeddedImages(source);
  return textSections(text, shared).map(section => ({ ...section, offset: sourceOffset(section.offset) }));
}
