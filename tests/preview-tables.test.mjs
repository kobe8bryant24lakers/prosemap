import assert from 'node:assert/strict';
import test from 'node:test';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import rehypeRaw from 'rehype-raw';
import remarkGfm from 'remark-gfm';
import { previewHtmlSanitize } from '../lib/preview-html.ts';
import { previewTables } from '../lib/preview-tables.ts';

const render = markdown => renderToStaticMarkup(createElement(ReactMarkdown, {
  remarkPlugins: [remarkGfm], rehypePlugins: [rehypeRaw, previewHtmlSanitize, previewTables],
}, markdown));
const table = (...rows) => [rows[0], rows[0].map(() => '---'), ...rows.slice(1)].map(row => `| ${row.join(' | ')} |`).join('\n');
const kind = text => /<td data-cell="(\w+)">/.exec(render(table(['Synthetic'], [text])))?.[1];
const isWide = (...rows) => /<table data-wide="true">/.test(render(table(...rows)));
const row = (count, text) => Array.from({ length: count }, (_, index) => `${text}${index}`);

test('a short text in a table stays on one line, and so does a number, a date or a name', () => {
  for (const text of ['3', 'Draft', 'Not yet', '100 GB', '负责人', '自动保存', '12,345.67', '2026-12-23', '2026-12-23T14:05', '`lib/tables.ts`', '**Done**', 'ProseMap_0.22.2.dmg', '`components/MarkdownPreview.tsx`']) assert.equal(kind(text), 'line', text);
});

test('a phrase stays on one line too, if the whole table still fits', () => {
  for (const text of ['In progress', 'Meeting room 2', '计划在下一版提供']) assert.equal(kind(text), 'phrase', text);
  assert.match(render(table(row(4, 'Topic '), row(4, 'Meeting room '))), /<td data-cell="phrase">/);
  assert.match(render(table(row(6, 'Topic '), row(6, 'Meeting room '))), /<td data-cell="text">/);
});

test('a longer text wraps, and only a word that no column could hold may break', () => {
  for (const text of ['Keeps a copy of the text every few seconds', '每隔几秒保存一次正文，重新打开后可以继续编辑', '`npm run desktop:build` signs it', '![Synthetic](synthetic.png)']) assert.equal(kind(text), 'text', text);
  for (const text of ['https://example.org/a/path/that/keeps/going', 'See `components/collaboration/SharedSession.tsx` first']) assert.equal(kind(text), 'long', text);
});

test('a word that may break does so after a slash if it can', () => {
  assert.match(render(table(['Synthetic'], ['`components/collaboration/SharedSession.tsx`'])), /<code>components\/<wbr\/>collaboration\/<wbr\/>SharedSession.tsx<\/code>/);
  assert.match(render(table(['Synthetic'], ['[Synthetic](https://example.org/a) https://example.org/a/path/that/keeps/going'])), /<a href="https:\/\/example.org\/a">Synthetic<\/a>/);
  assert.doesNotMatch(render(table(['Synthetic'], ['`lib/tables.ts` and/or this'])), /wbr/);
});

test('a line break in a cell starts a new line, so each line counts by itself', () => {
  assert.equal(kind('Signs it<br>and pack'), 'line');
});

test('a table is wide only if it cannot fit beside the text, even with its text wrapped', () => {
  const sentence = 'Lets two people write in the same paragraph and shows where the other one is';
  assert.equal(isWide(['Step', 'Days'], ['Draft', '3']), false);
  assert.equal(isWide(row(6, 'Topic '), row(6, sentence)), false);
  assert.equal(isWide(['名称', '类型', '必填', '默认值', '说明'], ['timeout', 'number', '否', '3000', '请求的最长等待时间，超过以后会自动取消并提示用户']), false);
  assert.equal(isWide(row(9, 'Topic '), row(9, sentence)), true);
  assert.equal(isWide(row(20, 'Column '), row(20, 'Value ')), true);
});

test('a document cannot claim these marks for itself', () => {
  const output = render('<table data-wide="true"><tr><td data-cell="long">Synthetic</td><td></td></tr></table>');
  assert.doesNotMatch(output, /data-wide|long/);
  assert.match(output, /<td data-cell="line">Synthetic<\/td><td data-cell="line"><\/td>/);
});
