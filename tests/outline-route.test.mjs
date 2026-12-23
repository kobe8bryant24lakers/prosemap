import assert from 'node:assert/strict';
import { test } from 'node:test';
import { activeOutlineHeading, documentOutline, findOutlineHeading, outlineRoute } from '../lib/document-outline.ts';

const source = '# Start\n\n## First\n\n### Inside\n\n## Second\n\n#### Skipped level\n\n## Last\n';
const headings = documentOutline(source);
const route = (line, collapsed = []) => outlineRoute(headings, activeOutlineHeading(headings, line), new Set(collapsed)).map(stop => [stop.heading.title, stop.depth, stop.state]);

test('stops before the current section are passed and later ones are ahead', () => {
  assert.deepEqual(route(3), [['Start', 0, 'passed'], ['First', 1, 'current'], ['Inside', 2, 'ahead'], ['Second', 1, 'ahead'], ['Skipped level', 2, 'ahead'], ['Last', 1, 'ahead']]);
  assert.deepEqual(route(11).map(stop => stop[2]), ['passed', 'passed', 'passed', 'passed', 'passed', 'current']);
});

test('a skipped level is one step deeper than its parent, not several', () => {
  assert.deepEqual(outlineRoute(documentOutline('# Top\n\n#### Deep\n'), null, new Set()).map(stop => stop.depth), [0, 1]);
});

test('a collapsed section stands in for the section inside it', () => {
  assert.deepEqual(route(5, ['first']), [['Start', 0, 'passed'], ['First', 1, 'current'], ['Second', 1, 'ahead'], ['Skipped level', 2, 'ahead'], ['Last', 1, 'ahead']]);
});

test('nothing is reached before the first heading, and no headings make no route', () => {
  assert.deepEqual(outlineRoute(headings, null, new Set()).map(stop => stop.state), Array(6).fill('ahead'));
  assert.deepEqual(outlineRoute(documentOutline('Plain text only.\n'), null, new Set()), []);
});

test('a heading is found again by its id after the lines above it change', () => {
  assert.equal(findOutlineHeading(documentOutline(`New first line.\n\n${source}`), 'inside').line, 7);
  assert.equal(findOutlineHeading(headings, 'gone'), null);
});
