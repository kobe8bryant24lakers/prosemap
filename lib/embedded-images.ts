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

// Shorter data needs no other name.
const LONG = 40;

function describe(prefix: string, data: string) {
  const format = (/^data:image\/(?:x-|vnd\.(?:[\w-]+\.)*)?([\w-]+)/i.exec(prefix)?.[1] ?? 'image').toLowerCase();
  const bytes = Math.floor(data.replace(/=+$/, '').length * 3 / 4), megabytes = bytes / 1024 / 1024;
  return { format, size: megabytes < 1 ? `${Math.ceil(bytes / 1024)} KB` : `${Number(megabytes.toFixed(1))} MB` };
}
const nameOf = ({ format, size }: { format: string; size: string }) => `base64 ${format.toUpperCase()} · ${size}`;

/** Where a text holds the data of an image, and what people see there instead: its format and size. */
export function imageDataIn(source: string) {
  return [...source.matchAll(imageData)].flatMap(({ 0: url, 1: prefix, 2: data, index }) => {
    if (data.length < LONG) return [];
    const kind = describe(prefix, data);
    return [{ from: index, to: index + url.length, name: nameOf(kind), ...kind }];
  });
}

/** Markdown source for people to read, with a short name in place of the data of each image, or of its name in an AI request. */
export function shortenImageData(source: string) {
  return source.replace(imageData, (url, prefix: string, data: string) => data.length < LONG ? url : nameOf(describe(prefix, data)))
    .replace(/embedded-image-[\da-f]{8}-([\d.]+)(KB|MB)\.([\w-]+)/g, (_name, amount: string, unit: string, format: string) => nameOf({ format, size: `${amount} ${unit}` }));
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
