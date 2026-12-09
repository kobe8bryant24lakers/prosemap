import assert from 'node:assert/strict';
import test from 'node:test';
import { unzipSync } from 'fflate';
import { buildSharedArchive, planSharedArchive } from '../lib/shared-archive.ts';
import { maxRoomAttachments, maxAttachmentBytes } from '../lib/collaboration-attachments.ts';
import { maxSharedTextBytes } from '../lib/collaboration-limits.ts';

function source(paths = [], markdown = '# Synthetic ZIP') {
  return {
    title: 'Synthetic', markdown, attachments: paths.map(path => ({ path, size: 3, mime: 'text/plain' })),
    assertReadable() {}, read: async () => new Blob([new Uint8Array([0, 1, 255])]),
  };
}

test('ZIP preserves Markdown and each original file, including unreferenced assets and nested paths', async () => {
  const input = source(['Synthetic-shared.md', '资料/初 稿/a.txt', '资料/复 稿/a.txt'], '合成 [稿](<资料/初 稿/a.txt>)\r\n[未共享](missing.pdf)');
  const plan = planSharedArchive(input);
  assert.deepEqual(plan.missing, ['missing.pdf']);
  assert.equal(plan.documentName, 'Synthetic-shared-2.md');
  const reports = [];
  const zip = await buildSharedArchive(plan, (done, total) => reports.push([done, total]));
  const files = unzipSync(new Uint8Array(await zip.arrayBuffer()));
  assert.deepEqual(Object.keys(files), [plan.documentName, ...input.attachments.map(asset => asset.path)]);
  assert.equal(Buffer.from(files[plan.documentName]).toString(), input.markdown);
  for (const asset of input.attachments) assert.deepEqual([...files[asset.path]], [0, 1, 255]);
  assert.deepEqual(reports, [[0, 3], [1, 3], [2, 3]]);
});

test('unsafe or ambiguous attachment paths stop the archive before any download', () => {
  for (const paths of [
    ['../bad.txt'], ['/bad.txt'], ['C:\\bad.txt'], ['tmp/CON.txt'], ['LPT1/ok.txt'], ['name./ok.txt'],
    ['name.txt', 'name.txt'], ['Notes.txt', 'notes.txt'], ['café/x.txt', 'cafe\u0301/y.txt'],
    ['note.md', 'note.md/other.txt'], ['Folder/file.txt', 'folder/other.txt'], ['a.txt/b.txt', 'a.txt'],
    ['界'.repeat(86) + '.txt'],
  ]) assert.throws(() => planSharedArchive(source(paths)), /path/i);
  const safe = planSharedArchive({ ...source(['Synthetic-shared.md/other.txt']), title: 'Synthetic' });
  assert.equal(safe.documentName, 'Synthetic-shared-2.md');
  assert.equal(planSharedArchive({ ...source(), title: '界'.repeat(100) }).archiveName, '界'.repeat(80) + '-shared.zip');
  for (const title of ['CON.name', '\ud800']) {
    assert.equal(planSharedArchive({ ...source(), title }).archiveName, 'document-shared.zip');
  }
});

test('room quotas and the exact Markdown byte limit apply before archiving', async () => {
  const input = source([], 'x'.repeat(maxSharedTextBytes));
  const zip = await buildSharedArchive(planSharedArchive(input), () => {});
  assert.equal(Object.keys(unzipSync(new Uint8Array(await zip.arrayBuffer()))).length, 1);
  assert.throws(() => planSharedArchive({ ...input, markdown: input.markdown + 'x' }));
  const paths = Array.from({ length: maxRoomAttachments + 1 }, (_, i) => i + '.txt');
  assert.throws(() => planSharedArchive(source(paths)));
  for (const size of [0, NaN, maxAttachmentBytes + 1]) {
    assert.throws(() => planSharedArchive({ ...source(), attachments: [{ path: 'size.txt', size }] }));
  }
  assert.throws(() => planSharedArchive({ ...source(), attachments: paths.slice(0, 7).map(path => ({ path, size: maxAttachmentBytes })) }));
});

test('an interrupted transfer, truncated attachment or lost permission never returns a ZIP', async () => {
  for (const read of [async () => { throw new Error(); }, async () => new Blob(['ab'])]) {
    const plan = planSharedArchive({ ...source(['synthetic.txt']), read });
    await assert.rejects(buildSharedArchive(plan, () => {}), /synthetic\.txt/);
  }
  let readable = true;
  const interrupted = source(['a.txt']);
  interrupted.assertReadable = () => { if (!readable) throw new Error('Synthetic disconnect'); };
  interrupted.read = async () => { readable = false; return new Blob(['abc']); };
  await assert.rejects(buildSharedArchive(planSharedArchive(interrupted), () => {}), /disconnect/);
});
