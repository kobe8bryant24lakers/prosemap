import * as Y from 'yjs';

export type SharedRange = { from: Y.RelativePosition; to: Y.RelativePosition; original: string };

export function captureSharedRange(body: Y.Text, start: number, end: number): SharedRange {
  // Include insertions exactly at either edge of a nonempty proposal. A word
  // appended to the target paragraph while the model runs is a conflict too.
  const from = Y.createRelativePositionFromTypeIndex(body, start, start === end ? 0 : -1);
  return { from, to: start === end ? from : Y.createRelativePositionFromTypeIndex(body, end, 0), original: body.toString().slice(start, end) };
}

export function resolveSharedRange(body: Y.Text, target: SharedRange) {
  if (!body.doc) return;
  const a = Y.createAbsolutePositionFromRelativePosition(target.from, body.doc);
  const b = Y.createAbsolutePositionFromRelativePosition(target.to, body.doc);
  if (!a || !b || a.type !== body || b.type !== body || a.index > b.index || body.toString().slice(a.index, b.index) !== target.original) return;
  return { from: a.index, to: b.index };
}
