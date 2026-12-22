import type { Root, RootContent } from 'hast';
import type { Point } from 'unist';

// Base64 image data can run to megabytes that mean nothing to Markdown. Swap
// each run for its number before paging and parsing, then put it back in the
// parsed tree. Data never contains a line break, so line numbers do not change.
const dataPrefix = String.raw`(data:image\/[\w.+-]+(?:;[\w.+=-]+)*;base64,)`;
const imageData = new RegExp(dataPrefix + String.raw`([A-Za-z\d+/=]*)`, 'g');
const imageNumber = new RegExp(dataPrefix + String.raw`(\d+)\.`, 'g');
const imageStart = new RegExp('^' + dataPrefix, 'i');

// Rooms show only the image formats that they also show as attachments.
export function isEmbeddedImage(source: string, shared = false) {
  return imageStart.test(source) && (!shared || /^data:image\/(?:png|jpe?g|gif|webp);/i.test(source));
}

export function withoutImageData(source: string) {
  return source.replace(imageData, '$1');
}

export function liftEmbeddedImages(source: string) {
  const images: string[] = [];
  const ends: number[] = [];
  const shifts = [0];
  const text = source.replace(imageData, (_match, prefix: string, data: string, at: number) => {
    // Markdown reads a closing ** or ~~ by the character before it, so keep the
    // last one. The dot separates it from the number.
    const number = `${images.push(data.slice(0, -1)) - 1}.${data.slice(-1)}`;
    const shift = shifts[shifts.length - 1];
    ends.push(at - shift + prefix.length + number.length);
    shifts.push(shift + data.length - number.length);
    return prefix + number;
  });
  const sourceOffset = (offset: number) => {
    let low = 0;
    let high = ends.length;
    while (low < high) {
      const middle = (low + high) >>> 1;
      if (ends[middle] <= offset) low = middle + 1; else high = middle;
    }
    return offset + shifts[low];
  };
  return { text, images, sourceOffset };
}

// Use after sanitizing: the tree then matches one parsed from the full source.
export function restoreEmbeddedImages({ images, sourceOffset }: ReturnType<typeof liftEmbeddedImages>) {
  if (!images.length) return;
  const restore = (value: string) => value.replace(imageNumber, (match, prefix: string, number: string) => {
    const data = images[Number(number)];
    return data === undefined ? match : prefix + data;
  });
  const move = (point: Point): Point => {
    if (point.offset === undefined) return point;
    const offset = sourceOffset(point.offset);
    const lineStart = sourceOffset(point.offset - point.column + 1);
    return { line: point.line, column: offset - lineStart + 1, offset };
  };
  const visit = (node: Root | RootContent) => {
    if (node.position) node.position = { start: move(node.position.start), end: move(node.position.end) };
    if (node.type === 'text') node.value = restore(node.value);
    if (node.type === 'element') {
      for (const [name, value] of Object.entries(node.properties)) {
        if (typeof value === 'string') node.properties[name] = restore(value);
      }
    }
    if ('children' in node) for (const child of node.children) visit(child);
  };
  return (tree: Root) => visit(tree);
}
