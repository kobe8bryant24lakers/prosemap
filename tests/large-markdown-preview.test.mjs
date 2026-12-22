import assert from 'node:assert/strict';
import test from 'node:test';
import { previewSections } from '../lib/large-markdown-preview.ts';

test('large previews keep ordinary Mermaid and tilde fences together at a page break', () => {
  for (const marker of ['```', '~~~~']) {
    const prefix = 'x'.repeat(48 * 1024 - 64) + '\n\n';
    const fence = marker + 'mermaid\nflowchart LR\n\n A[Synthetic staged diagram] --> B[Synthetic final node]\n' + marker + '\n';
    const source = prefix + fence + 'Synthetic tail. '.repeat(150000);
    const pages = previewSections(source);
    const texts = pages.map((page, i) => source.slice(page.offset, pages[i + 1]?.offset));
    assert.ok(texts.some(text => text.includes(fence)));
    assert.equal(texts.join(''), source);
    assert.ok(texts.every(text => text.length <= 2 * 48 * 1024));
    assert.equal(pages.find(page => page.offset === prefix.length)?.linesBefore, 2);
  }
});

test('an oversized single fence keeps bounded, lossless preview sections', () => {
  const source = '```text\n' + 'x'.repeat(2 * 1024 * 1024) + '\n```';
  const pages = previewSections(source);
  const lengths = pages.map((page, i) => (pages[i + 1]?.offset ?? source.length) - page.offset);
  assert.ok(lengths.length > 1 && lengths.every(n => n > 0 && n <= 2 * 48 * 1024));
  assert.equal(lengths.reduce((a, b) => a + b, 0), source.length);
});

test('shared previews bound render work on both sides of two MiB and keep source positions', () => {
  for (const newline of ['\n', '\r\n']) {
    const block = '# Synthetic chapter' + newline.repeat(2) + 'Synthetic text. '.repeat(40) + newline.repeat(2);
    for (const length of [2 ** 21 - 1, 2 ** 21, 2 ** 21 + 1]) {
      const source = block.repeat(Math.floor(length / block.length)) + 'x'.repeat(length % block.length);
      const pages = previewSections(source, true);
      assert.ok(pages.length > 1);
      let lines = 0;
      for (let i = 0; i < pages.length; i++) {
        const section = source.slice(pages[i].offset, pages[i + 1]?.offset);
        assert.equal(pages[i].linesBefore, lines);
        assert.ok(section.length > 0 && section.length <= 24 * 1024);
        lines += section.split('\n').length - 1;
      }
      if (length <= 2 ** 21) assert.equal(previewSections(source).length, 1);
    }
  }
});

test('early shared pagination preserves Markdown that depends on another section', () => {
  const middle = 'Synthetic text. '.repeat(50).concat('\n\n').repeat(100);
  const longTable = '| A | B |\n| --- | --- |\n' + '| content | synthetic |\n'.repeat(2300);
  for (const text of [
    '![Image][asset]\n\n' + middle + '[asset]: attachments/synthetic.png',
    'A footnote[^x]\n\n' + middle + '[^x]: Synthetic footnote.',
    '[Jump](<#target>)\n\n' + middle + '# Target',
    '<details>\n\n' + middle + '</details>',
    '- Synthetic list\n\n    ' + middle.replaceAll('\n\n', '\n\n    '),
    longTable,
    '```mermaid\n' + middle,
  ]) {
    assert.deepEqual(previewSections(text, true), [{ offset: 0, linesBefore: 0 }]);
  }
});

test('shared chapters containing ordinary loose lists and quotes still get bounded pages', () => {
  const list = '- Synthetic first item\n\n- Synthetic second item\n\n  Continued second item.';
  const quote = '> Synthetic quote.\n>\n> Another quote paragraph.';
  const chapter = '# Synthetic heading\n\n' + list + '\n\n' + quote + '\n\n' + 'Synthetic plain text. '.repeat(30) + '\n\n';
  const source = chapter.repeat(Math.floor((2 ** 21) / chapter.length));
  const padded = source.padEnd(2 ** 21, 'x');
  const offsets = previewSections(padded, true);
  const pages = offsets.map((p, i) => padded.slice(p.offset, offsets[i + 1]?.offset));
  assert.ok(pages.length > 1 && pages.every(page => page.length <= 24 * 1024));
  assert.equal(pages.reduce((n, page) => n + page.split(list).length - 1, 0), source.split(list).length - 1);
  assert.equal(pages.reduce((n, page) => n + page.split(quote).length - 1, 0), source.split(quote).length - 1);
});

test('many short structural blocks stay within a shared page line budget', () => {
  const chapter = '## Synthetic heading\n\n- One\n- Two\n\n> Quoted.\n\n| A | B |\n| --- | --- |\n| A | B |\n\nSynthetic close.\n\n';
  const source = chapter.repeat(10000);
  const pages = previewSections(source, true);
  assert.ok(pages.length > 1);
  for (const [i, page] of pages.entries()) {
    const section = source.slice(page.offset, pages[i + 1]?.offset);
    assert.ok(section.split('\n').length - 1 <= 96);
    assert.ok(section.length <= 24 * 1024);
  }
});

const image = (bytes) => 'data:image/png;base64,' + Buffer.alloc(bytes, 'Synthetic pixels').toString('base64');

test('a short document stays on one page however much image data it holds', () => {
  const inline = `## Synthetic\n\n![Figure](${image(300 * 1024)})\n\n`.repeat(8);
  const reference = '![Figure][figure]\n\n'.repeat(8) + `[figure]: <${image(3 * 1024 * 1024)}>\n`;
  for (const source of [inline, reference]) {
    assert.ok(source.length > 3 * 1024 * 1024);
    for (const shared of [false, true]) assert.deepEqual(previewSections(source, shared), [{ offset: 0, linesBefore: 0 }]);
  }
});

test('pages of a long document never cut an image and keep source positions', () => {
  const figure = `![Figure](${image(60 * 1024)})`;
  const chapter = '# Synthetic chapter\n\n' + 'Synthetic text. '.repeat(400) + '\n\n';
  const source = (chapter.repeat(10) + figure + '\n\n').repeat(35);
  for (const shared of [false, true]) {
    const pages = previewSections(source, shared);
    const texts = pages.map((page, i) => source.slice(page.offset, pages[i + 1]?.offset));
    assert.ok(pages.length > 1);
    assert.equal(texts.join(''), source);
    assert.equal(texts.reduce((count, text) => count + text.split(figure).length - 1, 0), 35);
    assert.ok(texts.every(text => text.replaceAll(figure, '').length <= 2 * 48 * 1024));
    assert.deepEqual(pages.map(page => page.linesBefore), pages.map(page => source.slice(0, page.offset).split('\n').length - 1));
  }
});
