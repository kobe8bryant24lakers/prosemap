const STORAGE_KEY = 'prosemap.split';
const EQUAL = 0.5;
export const MIN_PANE_WIDTH = 320;

/** The editor's share of the width, keeping both panes usable. */
export function clampSplitRatio(ratio: number, width: number): number {
  if (!Number.isFinite(ratio) || !(width >= MIN_PANE_WIDTH * 2)) return EQUAL;
  return Math.min((width - MIN_PANE_WIDTH) / width, Math.max(MIN_PANE_WIDTH / width, ratio));
}

export function savedSplitRatio(): number {
  try {
    const saved = Number.parseFloat(globalThis.localStorage?.getItem(STORAGE_KEY) ?? '');
    return saved > 0 && saved < 1 ? saved : EQUAL;
  } catch { return EQUAL; }
}

export function saveSplitRatio(ratio: number) {
  try { globalThis.localStorage?.setItem(STORAGE_KEY, String(Math.round(ratio * 10000) / 10000)); } catch { /* The position lasts for this session. */ }
}
