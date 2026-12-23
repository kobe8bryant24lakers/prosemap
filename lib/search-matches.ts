import type { SearchQuery } from '@codemirror/search';
import type { EditorState } from '@codemirror/state';

export const MATCH_LIMIT = 1000;
// An expression such as x* matches nothing at every position. Looking on past this many
// empty matches would keep a long document busy without finding much.
const EMPTY_LIMIT = 200_000;

export type MatchPosition = { current: number; total: number; capped: boolean };

/** Which match is selected and how many there are, counting no further than the limit. */
export function matchPosition(state: EditorState, query: SearchQuery, limit = MATCH_LIMIT): MatchPosition {
  const position = { current: 0, total: 0, capped: false };
  if (!query.valid) return position;
  const { from, to } = state.selection.main;
  const cursor = query.getCursor(state);
  let empty = 0;
  for (let next = cursor.next(); !next.done; next = cursor.next()) {
    const match = next.value;
    if (match.from === match.to) {
      if (++empty > EMPTY_LIMIT) break;
      continue;
    }
    if (position.total === limit) { position.capped = true; break; }
    position.total++;
    if (match.from === from && match.to === to) position.current = position.total;
  }
  return position;
}
