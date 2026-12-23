import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';
import { clampSplitRatio, savedSplitRatio, saveSplitRatio } from '../lib/split-ratio.ts';

let values, fails;
beforeEach(() => {
  values = new Map(); fails = false;
  const guard = action => (...args) => { if (fails) throw new Error('Unavailable'); return action(...args); };
  Object.defineProperty(globalThis, 'localStorage', { configurable: true, value: { getItem: guard(key => values.get(key) ?? null), setItem: guard((key, value) => values.set(key, String(value))) } });
});
afterEach(() => { delete globalThis.localStorage; });

test('neither pane gets narrower than 320px while both fit', () => {
  assert.equal(clampSplitRatio(0.1, 1000), 0.32);
  assert.equal(clampSplitRatio(0.9, 1000), 0.68);
  assert.equal(clampSplitRatio(0.45, 1000), 0.45);
  assert.equal(clampSplitRatio(0.3, 640), 0.5);
});

test('too little room or a bad value gives equal panes', () => {
  assert.equal(clampSplitRatio(0.3, 500), 0.5);
  assert.equal(clampSplitRatio(Number.NaN, 1000), 0.5);
  assert.equal(clampSplitRatio(0.3, Number.NaN), 0.5);
});

test('the position is remembered, and damaged or missing storage gives equal panes', () => {
  assert.equal(savedSplitRatio(), 0.5);
  saveSplitRatio(0.4123);
  assert.equal(savedSplitRatio(), 0.4123);
  for (const bad of ['wide', '0', '1', '-0.2', '7']) { values.set('prosemap.split', bad); assert.equal(savedSplitRatio(), 0.5, bad); }
  fails = true;
  assert.equal(savedSplitRatio(), 0.5);
  assert.doesNotThrow(() => saveSplitRatio(0.4));
});
