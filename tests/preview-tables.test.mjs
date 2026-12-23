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
const fit = (...rows) => /<table data-fit="(\w+)">/.exec(render(table(...rows)))?.[1];
const row = (count, text) => Array.from({ length: count }, (_, index) => `${text}${index}`);

test('a short text in a table stays on one line, and so does a number, a date or a name', () => {
  for (const text of ['3', 'Draft', '负责人', '自动保存', '12,345.67', '2026-12-23', '2026-12-23T14:05', '`lib/tables.ts`', '**Done**', 'ProseMap_0.22.2.dmg', '`components/MarkdownPreview.tsx`']) assert.equal(kind(text), 'line', text);
});

test('so do a few short words, which only a crowded table may break', () => {
  for (const text of ['Not yet', '100 GB', '¥99 每月', 'Signs it<br>and pack']) assert.equal(kind(text), 'words', text);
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

test('a table that cannot fit at the usual size gets smaller letters, and breaks short words only if that makes it fit', () => {
  const sentence = 'Lets two people write in the same paragraph and shows where the other one is';
  assert.equal(fit(['Step', 'Days'], ['Draft', '3']), undefined);
  assert.equal(fit(row(6, 'Topic '), row(6, sentence)), undefined);
  assert.equal(fit(['名称', '类型', '必填', '默认值', '说明'], ['timeout', 'number', '否', '3000', '请求的最长等待时间，超过以后会自动取消并提示用户']), undefined);
  assert.equal(fit(row(9, 'Topic '), row(9, 'Planning ahead')), 'dense');
  assert.equal(fit(row(12, 'Month '), row(12, '1234')), 'tight');
  // Too much for any size: it scrolls, so nothing needs to be squeezed.
  assert.equal(fit(row(20, 'Column '), row(20, 'Value ')), 'dense');
});

test('a document cannot claim these marks for itself', () => {
  const output = render('<table data-fit="tight"><tr><td data-cell="long">Synthetic</td><td></td></tr></table>');
  assert.doesNotMatch(output, /data-fit|long/);
  assert.match(output, /<td data-cell="line">Synthetic<\/td><td data-cell="line"><\/td>/);
});
