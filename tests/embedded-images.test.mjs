import assert from 'node:assert/strict';
import test from 'node:test';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import { isEmbeddedImage, liftEmbeddedImages, restoreEmbeddedImages, shortenImageData } from '../lib/embedded-images.ts';
import { previewLineBreaks } from '../lib/markdown-preview.ts';
import { previewHtmlSanitize } from '../lib/preview-html.ts';
import { relativeFileLinks } from '../lib/relative-file-links.ts';

const image = (bytes) => 'data:image/png;base64,' + Buffer.alloc(bytes, 'Synthetic pixels').toString('base64');

function parse(source, plugins = []) {
  const processor = unified().use(remarkParse).use(remarkGfm).use(relativeFileLinks).use(previewLineBreaks)
    .use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw).use(previewHtmlSanitize).use(plugins);
  return processor.runSync(processor.parse(source), source);
}

// The expected tree comes from the ordinary parse of the whole source.
function assertSameTree(source) {
  const lifted = liftEmbeddedImages(source);
  assert.deepEqual(parse(lifted.text, [[restoreEmbeddedImages, lifted]]), parse(source), source.slice(0, 80));
}

test('a document parsed without its image data has the same content and source positions', () => {
  const figure = image(9000);
  const lines = [
    '# Synthetic ![heading](' + image(30) + ') title', '',
    `Before ![inline](${image(900)}) between ![second](${image(45)} "Title") after.`, 'Next line.', '',
    `![reference][figure] and <img src="${image(600)}" alt="HTML" width="40"> and [report](./synthetic report.csv)`, '',
    '| Table | Image |', '| --- | --- |', `| cell | ![cell](${image(120)}) |`, '',
    `> - Quoted ![nested](${image(90)})`, '>', '>   ```mermaid', '>   flowchart LR', '>     A --> B', '>   ```', '',
    '```html', `<img src="${image(700)}">`, '```', '',
    `Shown as text: \`${image(60)}\` and ${image(33)}.`, '',
    '```mermaid', 'flowchart LR', '  A --> B', '```', '',
    `[figure]: <${figure}> "Synthetic figure"`,
  ];
  for (const newline of ['\n', '\r\n']) {
    const source = lines.join(newline);
    assert.ok(JSON.stringify(parse(source)).includes(figure));
    assert.ok(liftEmbeddedImages(source).text.length < 1200);
    assertSameTree(source);
  }
});

test('unusual image data comes back exactly as written', () => {
  const data = image(60);
  for (const source of [
    'No images, only data:image/png and ;base64, as words.',
    '![Empty](data:image/png;base64,)',
    `![Looks like a stand-in](data:image/png;base64,0.) ![real](${data})`,
    `![Encoded digits follow](${data}&#49;&#50;) text`,
    `![Real](${data}) ![Encoded digit without data](data:image/png;base64,&#48;.)`,
    `![Digits follow](${data}123) ${data}.5`,
    `![Parameter](data:image/png;name=synthetic.png;base64,${data.slice(22)})`,
    `![Vector](data:image/svg+xml;base64,${data.slice(22)})`,
    `<p><img src="data:image/png;base64,AAAA\nBBBB" alt="${data}" title="${data}"></p>\n\n![After](${data})`,
    `[Link](${data}) then **bold ![inside](${data})** and ~~struck ${data}~~`,
    `${data}${data} ![Adjacent](${data})![again](${data})`,
    ...['a', '1', '/', '='].flatMap(last => [`~~${data}${last}~~word`, `**${data}${last}**word`]),
  ]) assertSameTree(source);
});

test('local previews take any base64 image, and rooms only the formats they show as attachments', () => {
  for (const type of ['png', 'jpeg', 'jpg', 'gif', 'webp', 'svg+xml', 'avif', 'bmp', 'x-icon']) {
    const source = `data:image/${type};base64,U3ludGhldGlj`;
    assert.equal(isEmbeddedImage(source), true, type);
    assert.equal(isEmbeddedImage(source, true), ['png', 'jpeg', 'jpg', 'gif', 'webp'].includes(type), type);
  }
  for (const source of ['', 'figure.png', 'https://example.com/figure.png', 'data:text/html;base64,PGI+', 'data:image/svg+xml,%3Csvg%3E', 'data:image/png,U3ludGhldGlj']) {
    assert.equal(isEmbeddedImage(source), false, source);
  }
});

test('where people read the source, image data is named by its format and size', () => {
  const data = (type, bytes) => `data:image/${type};base64,` + Buffer.alloc(bytes, 'Synthetic pixels').toString('base64');
  for (const [source, shown] of [
    [`![A](${data('png', 24 * 1024)} "Title")`, '![A](base64 PNG · 24 KB "Title")'],
    [`<img src="${data('svg+xml;charset=utf-8', 100)}">`, '<img src="base64 SVG · 1 KB">'],
    [`![A](${data('x-icon', 3 * 1024 * 1024)}) and ![B](${data('jpeg', 1.4 * 1024 * 1024)})`, '![A](base64 ICON · 3 MB) and ![B](base64 JPEG · 1.4 MB)'],
    [`[figure]: <${data('vnd.microsoft.icon', 2048)}>`, '[figure]: <base64 ICON · 2 KB>'],
  ]) assert.equal(shortenImageData(source), shown);
  // Shorter than its name, or not an image.
  for (const source of ['![A](data:image/png;base64,AAAA)', '![A](./synthetic.png)', `[A](data:text/plain;base64,${'QUJD'.repeat(40)})`]) assert.equal(shortenImageData(source), source);
});
