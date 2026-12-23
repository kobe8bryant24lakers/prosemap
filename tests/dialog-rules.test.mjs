import assert from 'node:assert/strict';
import test from 'node:test';
import { leavingChoices } from '../lib/leaving-document.ts';
import { tabForKey } from '../lib/tab-keys.ts';

const nothing = { document: false, diagram: false, shared: false };

test('a document is left without a question when nothing is at risk', () => {
  for (const canSave of [true, false]) assert.equal(leavingChoices(nothing, canSave), 'leave');
});

test('saving is offered only when it keeps everything', () => {
  assert.equal(leavingChoices({ ...nothing, document: true }, true), 'save');
  assert.equal(leavingChoices({ ...nothing, document: true }, false), 'discard');
  for (const other of ['diagram', 'shared']) for (const document of [false, true]) {
    assert.equal(leavingChoices({ ...nothing, document, [other]: true }, true), 'discard', `${other}, document ${document}`);
  }
});

test('arrow keys, Home and End move through a row of tabs and wrap around', () => {
  const tabs = ['a', 'b', 'c'];
  assert.deepEqual(['ArrowRight', 'ArrowLeft', 'Home', 'End'].map(key => tabForKey(key, tabs, 'a')), ['b', 'c', 'a', 'c']);
  assert.equal(tabForKey('ArrowRight', tabs, 'c'), 'a');
  assert.equal(tabForKey('Enter', tabs, 'b'), undefined);
});
