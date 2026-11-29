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
