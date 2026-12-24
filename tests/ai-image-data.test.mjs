import assert from 'node:assert/strict';
import test from 'node:test';
import { appendAiContext } from '../lib/ai-context.ts';
import { aiInputWithoutImageData, liftImagesForAi } from '../lib/ai-image-data.ts';
import { applyTextEdits } from '../lib/ai-text-edits.ts';
import { shortenImageData } from '../lib/embedded-images.ts';

const image = (type, bytes, text = 'Synthetic pixels') => `data:image/${type};base64,` + Buffer.alloc(bytes, text).toString('base64');
const photo = image('png', 60 * 1024), drawing = image('svg+xml', 3000, 'Synthetic drawing');
const source = `# Plan\n\n![Photo](${photo} "Title") here.\n\n<img src="${drawing}" alt="Drawing">\n\n![Again][photo]\n\n[photo]: <${photo}>\n`;

test('a model gets a short name in place of the data of each image, and its answer gets the data back', () => {
  const { text, restore } = liftImagesForAi(source);
  assert.ok(text.length < 260, `${text.length} characters`);
  assert.doesNotMatch(text, /base64|data:/);
  const names = text.match(/embedded-image-[\w.-]+/g);
  assert.equal(names.length, 3);
  assert.equal(names[0], names[2], 'the same image has the same name');
  assert.notEqual(names[0], names[1]);
  assert.match(names[0], /^embedded-image-[\da-f]{8}-60KB\.png$/);
  assert.match(names[1], /-3KB\.svg$/);
  assert.equal(restore(text), source);
  assert.equal(restore(text.replace('here', 'there')), source.replace('here', 'there'));
  // Names do not depend on the rest of the text, so a conversation can refer to them later.
  assert.ok(liftImagesForAi(`Other text ![Photo](${photo})`).text.includes(names[0]));
});

test('an answer may leave an image out, but a changed name is refused', () => {
  const { text, restore } = liftImagesForAi(source), [name] = text.match(/embedded-image-[\w.-]+/);
  assert.equal(restore('# Plan\n\nNo pictures.'), '# Plan\n\nNo pictures.');
  for (const changed of [name.slice(0, -6) + '.png', name.replace('embedded', 'Embedded'), 'embedded-image-1.png']) {
    assert.throws(() => restore(text.replace(name, changed)), /内嵌图片/, changed);
  }
  // Half a name at the end of an answer that is still arriving is no reason to stop.
  assert.equal(restore(`Text ![Photo](${name.slice(0, 20)}`, { partial: true }), `Text ![Photo](${name.slice(0, 20)}`);
  // A document may contain such a name as ordinary text.
  const own = liftImagesForAi('A file called embedded-image-1.png.');
  assert.equal(own.restore('One file called embedded-image-1.png.'), 'One file called embedded-image-1.png.');
});

test('edits to parts of a document find their place beside an image', () => {
  const { text, restore } = liftImagesForAi(source), line = text.split('\n')[2];
  const answer = JSON.stringify({ edits: [{ oldText: line, newText: line.replace('here', 'there') }] });
  assert.equal(restore(applyTextEdits(text, answer)), source.replace('here', 'there'));
});

test('no part of a request contains image data', () => {
  const input = aiInputWithoutImageData({ system: `System ${photo}`, prompt: source, history: [{ role: 'user', content: `Question ${drawing}` }, { role: 'assistant', content: source }], model: 'synthetic' });
  assert.doesNotMatch(JSON.stringify(input), /base64,/);
  assert.equal(input.model, 'synthetic');
  assert.match(input.system, /原样保留/, 'the model learns what the names are');
  const plain = { system: 'System', prompt: 'No image', history: [], model: 'synthetic' };
  assert.deepEqual(aiInputWithoutImageData(plain), plain);
});

test('a reference file with large images fits whole', () => {
  const { prompt, context } = appendAiContext('Question', [{ path: '/synthetic.md', name: 'synthetic.md', content: `${source}The last words.\n` }]);
  assert.equal(context.omittedCharacters, 0);
  assert.match(prompt, /The last words\./);
  assert.doesNotMatch(prompt, /base64,/);
});

test('people see the format and size of an image instead of its name', () => {
  assert.equal(shortenImageData(liftImagesForAi(`![Photo](${photo})`).text), '![Photo](base64 PNG · 60 KB)');
});
