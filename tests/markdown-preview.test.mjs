import assert from 'node:assert/strict';
import test from 'node:test';

import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import { previewHtmlSanitize, previewUrlTransform } from '../lib/preview-html.ts';
import { previewHeadingIds } from '../lib/preview-links.ts';
import { previewSourceLines } from '../lib/preview-source-lines.ts';
import { compactJsonPreviewIndentation, previewLineBreaks } from '../lib/markdown-preview.ts';

const renderPreview = (markdown) => renderToStaticMarkup(createElement(
  ReactMarkdown, {
    remarkPlugins: [remarkGfm, previewLineBreaks],
    rehypePlugins: [rehypeRaw, previewHtmlSanitize, previewHeadingIds],
  }, markdown,
));

test('scroll anchors use parsed top-level source positions, never supplied attributes', () => {
  const output = renderToStaticMarkup(createElement(ReactMarkdown, {
    remarkPlugins: [remarkGfm],
    rehypePlugins: [rehypeRaw, previewHtmlSanitize, previewSourceLines],
  }, '# Synthetic\n\n<p data-source-line="999"><span data-source-line="888">Synthetic</span></p>\n\n```text\nsynthetic\n```\n\n- first\n- second'));
  assert.deepEqual([...output.matchAll(/data-source-line="(\d+)"/g)].map(match => Number(match[1])), [1, 3, 5, 9]);
  assert.doesNotMatch(output, /888|999/);
});

test('preview renders inline HTML and block HTML alongside Markdown', () => {
  assert.equal(renderPreview('**粗体**<br>H<sub>2</sub>O 和 <sup>2</sup>'),
    '<p><strong>粗体</strong><br/>H<sub>2</sub>O 和 <sup>2</sup></p>');
  assert.equal(renderPreview('<details open><summary>详情</summary><p>内容</p></details>'),
    '<details open=""><summary>详情</summary><p>内容</p></details>');
  assert.equal(renderPreview('<table><tr><td>单元格</td></tr></table>'),
    '<table><tbody><tr><td>单元格</td></tr></tbody></table>');
});

test('preview filters executable HTML, event handlers and unsafe URLs', () => {
  const output = renderPreview('<script>alert(1)</script><iframe src="https://example.com"></iframe>\n\n<a href="javascript:alert(1)" onclick="alert(1)">链接</a><img src="x" onerror="alert(1)">');
  assert.doesNotMatch(output, /script|iframe|onclick|onerror|javascript:|alert\(1\)/i);
  assert.match(output, /<a>链接<\/a>/);
  assert.match(output, /<img src="x"\/>/);
});

test('image data in the document reaches images in every Markdown form, and nothing else', () => {
  const render = (markdown) => renderToStaticMarkup(createElement(ReactMarkdown, {
    remarkPlugins: [remarkGfm], rehypePlugins: [rehypeRaw, previewHtmlSanitize], urlTransform: previewUrlTransform,
  }, markdown));
  const data = 'data:image/png;base64,U3ludGhldGlj';
  for (const source of [`![Synthetic](${data})`, `![Synthetic][figure]\n\n[figure]: <${data}>`, `<p><img src="${data}" alt="Synthetic"></p>`]) {
    assert.equal(render(source).trim(), `<p><img src="${data}" alt="Synthetic"/></p>`);
  }
  for (const source of [`[Synthetic](${data})`, `<a href="${data}">Synthetic</a>`, `<blockquote cite="${data}">Synthetic</blockquote>`,
    '![Synthetic](javascript:alert(1))', '<img src="file:///synthetic.png">', `<iframe src="${data}"></iframe>`]) {
    assert.doesNotMatch(render(source), /data:|javascript:|file:/);
  }
});

test('preview preserves literal text and background colors on HTML spans', () => {
  for (const color of ['red', 'rebeccapurple', '#f00', '#f008', '#ff0000', '#ff000080', 'rgb(255, 0, 0)', 'rgba(255, 0, 0, 0.5)', 'rgb(255 0 0 / 50%)', 'hsl(120deg 100% 50%)']) {
    assert.equal(renderPreview(`<span style="color: ${color}">彩色文字</span>`),
      `<p><span style="color:${color}">彩色文字</span></p>`);
  }
  assert.equal(renderPreview('<span style=" COLOR : red ; background-color: #fff; ">颜色</span>'),
    '<p><span style="color:red;background-color:#fff">颜色</span></p>');
  assert.equal(renderPreview('<span style="color: red">红色<span style="color: blue">蓝色</span></span>'),
    '<p><span style="color:red">红色<span style="color:blue">蓝色</span></span></p>');
});

test('preview filters unsafe and unrelated CSS while retaining safe colors', () => {
  assert.equal(renderPreview('<span onclick="alert(1)" style="position: fixed; color: red; background-image: url(https://example.com/track); z-index: 99999">文字</span>'),
    '<p><span style="color:red">文字</span></p>');
  for (const value of ['expression(alert(1))', 'url(javascript:alert(1))', 'var(--app-color)', 'r\\65 d', 'rgb(0 0 0); position: fixed']) {
    const output = renderPreview(`<span style="background-color: ${value}">文字</span>`);
    assert.doesNotMatch(output, /expression|alert|url\(|var\(|position|fixed|\\65/);
  }
  assert.equal(renderPreview('<span style="color: expression(alert(1)); background-color: url(https://example.com/track)">文字</span>'),
    '<p><span>文字</span></p>');
  assert.equal(renderPreview('`<span style="color: red">文字</span>`'),
    '<p><code>&lt;span style=&quot;color: red&quot;&gt;文字&lt;/span&gt;</code></p>');
});

test('preview leaves HTML in code blocks escaped and headings linkable', () => {
  assert.equal(renderPreview('```html\n<div>示例</div>\n```'),
    '<pre><code class="language-html">&lt;div&gt;示例&lt;/div&gt;\n</code></pre>');
  assert.equal(renderPreview('## 标题 <em>强调</em>'),
    '<h2 id="标题-强调" data-heading-line="1">标题 <em>强调</em></h2>');
});

test('preview preserves single line endings including Windows line endings', () => {
  for (const ending of ['\n', '\r\n', '\r']) {
    assert.equal(renderPreview(`第一行${ending}第二行`), '<p>第一行<br/>\n第二行</p>');
  }
});

test('preview preserves breaks inside formatted text, list items and quotes', () => {
  assert.equal(renderPreview('**第一行\n第二行**'), '<p><strong>第一行<br/>\n第二行</strong></p>');
  assert.equal(renderPreview('- 第一行\n  第二行'), '<ul>\n<li>第一行<br/>\n第二行</li>\n</ul>');
  assert.equal(renderPreview('> 第一行\n> 第二行'), '<blockquote>\n<p>第一行<br/>\n第二行</p>\n</blockquote>');
});

test('preview keeps paragraph boundaries and existing hard breaks', () => {
  assert.equal(renderPreview('第一段\n\n第二段'), '<p>第一段</p>\n<p>第二段</p>');
  for (const suffix of ['  ', '\\']) {
    assert.equal(renderPreview(`第一行${suffix}\n第二行`), '<p>第一行<br/>\n第二行</p>');
  }
});

test('preview leaves code and Mermaid contents unchanged', () => {
  for (const language of ['text', 'mermaid', 'json']) {
    assert.equal(renderPreview(`\`\`\`${language}\nfirst\nsecond\n\`\`\``),
      `<pre><code class="language-${language}">first\nsecond\n</code></pre>`);
  }
  assert.equal(renderPreview('`first\nsecond`'), '<p><code>first second</code></p>');
});

test('JSON preview compacts common four-space indentation to two spaces', () => {
  const source = [
    '{',
    '    "nested": {',
    '        "items": [',
    '            1',
    '        ]',
    '    }',
    '}',
  ].join('\n');
  const expected = [
    '{',
    '  "nested": {',
    '    "items": [',
    '      1',
    '    ]',
    '  }',
    '}',
  ].join('\n');

  assert.equal(compactJsonPreviewIndentation(source), expected);
});

test('JSON preview preserves two-space indentation and exact value syntax', () => {
  const source = [
    '{',
    '  "id": 9007199254740993,',
    '  "id": 1e3',
    '}',
    '',
  ].join('\r\n');

  assert.equal(compactJsonPreviewIndentation(source), source);
});

test('JSON preview displays tab indentation as two spaces', () => {
  const source = '{\n\t"nested": {\n\t\t"ready": true\n\t}\n}';
  const expected = '{\n  "nested": {\n    "ready": true\n  }\n}';

  assert.equal(compactJsonPreviewIndentation(source), expected);
});

test('JSON preview keeps equivalent tab and two-space indentation aligned', () => {
  const source = '{\n\t"fromTab": true,\n  "fromSpaces": true\n}';
  const expected = '{\n  "fromTab": true,\n  "fromSpaces": true\n}';

  assert.equal(compactJsonPreviewIndentation(source), expected);
});

test('invalid JSON preview remains byte-for-byte unchanged', () => {
  const source = '{\n    // JSONC stays untouched\n    "ready": true,\n}';

  assert.equal(compactJsonPreviewIndentation(source), source);
});
