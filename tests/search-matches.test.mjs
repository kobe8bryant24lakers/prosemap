import assert from 'node:assert/strict';
import { test } from 'node:test';
import { SearchQuery } from '@codemirror/search';
import { EditorState } from '@codemirror/state';
import { MATCH_LIMIT, matchPosition } from '../lib/search-matches.ts';

const state = (doc, anchor = 0, head = anchor) => EditorState.create({ doc, selection: { anchor, head } });
const find = (search, options = {}) => new SearchQuery({ search, ...options });

test('the selected match is counted from the top', () => {
  const doc = 'plan a plan\nplan the plan';
  assert.deepEqual(matchPosition(state(doc, 7, 11), find('plan')), { current: 2, total: 4, capped: false });
  assert.deepEqual(matchPosition(state(doc, 11, 7), find('plan')), { current: 2, total: 4, capped: false });
  assert.deepEqual(matchPosition(state(doc, 3), find('plan')), { current: 0, total: 4, capped: false });
});

test('case, whole words and expressions change what counts', () => {
  const doc = 'Plan plan planning 计划 计划书';
  assert.equal(matchPosition(state(doc), find('plan')).total, 3);
  assert.equal(matchPosition(state(doc), find('plan', { caseSensitive: true })).total, 2);
  assert.equal(matchPosition(state(doc), find('plan', { wholeWord: true })).total, 2);
  assert.equal(matchPosition(state(doc), find('计划')).total, 2);
  assert.equal(matchPosition(state(doc), find('pl.n+', { regexp: true })).total, 3);
});

test('counting stops at the limit', () => {
  assert.deepEqual(matchPosition(state('word '.repeat(1500)), find('word')), { current: 0, total: MATCH_LIMIT, capped: true });
  assert.deepEqual(matchPosition(state('word '.repeat(MATCH_LIMIT)), find('word')), { current: 0, total: MATCH_LIMIT, capped: false });
});

test('an empty, broken or empty-matching search finds nothing and never hangs', () => {
  const megabyte = state('Synthetic line of ordinary text.\n'.repeat(32_000));
  for (const [search, options] of [['', {}], ['(', { regexp: true }], ['q*', { regexp: true }], ['$', { regexp: true }]]) {
    const started = performance.now();
    assert.deepEqual(matchPosition(megabyte, find(search, options)), { current: 0, total: 0, capped: false }, search);
    assert.ok(performance.now() - started < 200, `${search}: ${(performance.now() - started).toFixed(0)}ms`);
  }
  assert.equal(matchPosition(state('aqqa q'), find('q*', { regexp: true })).total, 2);
});
