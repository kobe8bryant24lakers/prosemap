import assert from 'node:assert/strict';
import test from 'node:test';
import { Text } from '@codemirror/state';
import { countDocumentCharacters, countReadableCharacters } from '../lib/editor.ts';

test('visible character count ignores whitespace and includes source punctuation', () => {
  assert.equal(countReadableCharacters(' \n\t\r\u00a0'), 0);
  assert.equal(countReadableCharacters('中文 😀'), 3);
  assert.equal(countReadableCharacters('```js\nconst x = 1;\n```'), 17);
});

test('compound emoji and combining accents count as visible characters', () => {
  assert.equal(countReadableCharacters('👨‍👩‍👧‍👦 🇨🇳 👍🏽 e\u0301'), 4);
  assert.equal(countReadableCharacters('é'), countReadableCharacters('e\u0301'));
});

test('shared character counts stay exact across reused, split and joined editor lines', () => {
  let doc = Text.of(Array.from({ length: 200 }, (_, i) => 'Synthetic ' + i + ' 中文 🇨🇳 👨‍👩‍👧‍👦 e\u0301'));
  for (const insert of [Text.of(['x']), Text.of(['', '']), Text.of(['🏽']), Text.empty]) {
    assert.equal(countDocumentCharacters(doc), countReadableCharacters(doc.toString()));
    doc = doc.replace(doc.line(30).to - 1, doc.line(61).from + 3, insert);
  }
  assert.equal(countDocumentCharacters(doc), countReadableCharacters(doc.toString()));
});
