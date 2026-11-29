import { legacyTextBytes } from './collaboration-limits.ts';

// Keep the Markdown parser and rendered DOM bounded for large imports. Offsets
// refer to the original source so local canvas edits still target the right block.
export function previewSections(text: string) {
  const pages = [{ offset: 0, linesBefore: 0 }];
  if (text.length * 3 <= legacyTextBytes
    || (text.length <= legacyTextBytes && new TextEncoder().encode(text).length <= legacyTextBytes)) return pages;
  const size = 48 * 1024;
  let offset = 0, linesBefore = 0;
  while (offset + size < text.length) {
    const end = offset + size;
    const tail = text.slice(end - 4096, end);
    const paragraph = tail.lastIndexOf('\n\n');
    const newline = tail.lastIndexOf('\n');
    let next = paragraph >= 0 ? end - tail.length + paragraph + 2 : newline >= 0 ? end - tail.length + newline + 1 : end;
    if (/[\uDC00-\uDFFF]/.test(text[next])) next--;
    for (let i = offset; i < next; i++) if (text.charCodeAt(i) === 10) linesBefore++;
    pages.push({ offset: next, linesBefore });
    offset = next;
  }
  return pages;
}
