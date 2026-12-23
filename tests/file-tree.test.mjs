import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildFileTree, folderAncestors, initiallyExpanded, matchingFiles } from '../lib/file-tree.ts';

const files = (...paths) => paths.map(relativePath => ({ path: `/synthetic/${relativePath}`, name: relativePath.split(/[\\/]/).at(-1), relativePath }));
const outline = nodes => nodes.map(node => node.kind === 'folder' ? [node.name, outline(node.children)] : node.name);

test('folders come first, then files, each in alphabetical order whatever the case', () => {
  assert.deepEqual(outline(buildFileTree(files('zeta.md', 'docs/b.md', 'Alpha.md', 'Notes/x.md', 'docs/A/deep.md', 'docs/a.md'))),
    [['docs', [['A', ['deep']], 'a', 'b']], ['Notes', ['x']], 'Alpha', 'zeta']);
});

test('Windows paths build the same tree', () => {
  const tree = buildFileTree(files('docs\\guide\\start.md', 'README.md'));
  assert.deepEqual(outline(tree), [['docs', [['guide', ['start']]]], 'README']);
  assert.equal(tree[0].children[0].path, 'docs/guide');
});

test('only the usual extension is hidden, so two kinds of the same name stay apart', () => {
  assert.deepEqual(outline(buildFileTree(files('plan.md', 'plan.markdown', 'notes.MD', '.md'))), ['.md', 'notes', 'plan', 'plan.markdown']);
});

test('a file and a folder can share a name', () => {
  assert.deepEqual(outline(buildFileTree(files('docs/a.md', 'docs.md'))), [['docs', ['a']], 'docs']);
});

test('the open file is always reachable, and small folders start open', () => {
  assert.deepEqual(folderAncestors('docs/guide/start.md'), ['docs', 'docs/guide']);
  assert.deepEqual(folderAncestors('docs\\guide\\start.md'), ['docs', 'docs/guide']);
  assert.deepEqual(folderAncestors('README.md'), []);
  const few = files(...Array.from({ length: 40 }, (_, i) => `f${i % 4}/s/n${i}.md`)), many = files(...Array.from({ length: 41 }, (_, i) => `f${i % 4}/s/n${i}.md`));
  assert.deepEqual([...initiallyExpanded(few, null)].sort(), ['f0', 'f0/s', 'f1', 'f1/s', 'f2', 'f2/s', 'f3', 'f3/s']);
  assert.deepEqual([...initiallyExpanded(many, null)], []);
  assert.deepEqual([...initiallyExpanded(many, '/synthetic/f2/s/n2.md')], ['f2', 'f2/s']);
});

test('search matches any part of the path and ignores case and outer spaces', () => {
  const all = files('docs/Plan.md', 'docs/guide/start.md', '计划.md');
  assert.deepEqual(matchingFiles(all, '  DOCS/ ').map(file => file.relativePath), ['docs/Plan.md', 'docs/guide/start.md']);
  assert.deepEqual(matchingFiles(all, '计').map(file => file.relativePath), ['计划.md']);
  assert.deepEqual(matchingFiles(all, '   '), all);
});

test('two thousand files build without a noticeable wait', () => {
  const many = files(...Array.from({ length: 2000 }, (_, i) => `area-${i % 40}/topic-${i % 200}/note-${i}.md`));
  const started = performance.now();
  const tree = buildFileTree(many);
  assert.ok(performance.now() - started < 50, `${performance.now() - started}ms`);
  assert.equal(tree.length, 40);
});
