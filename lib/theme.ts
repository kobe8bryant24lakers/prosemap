export type Theme = 'light' | 'dark';
export type ThemeChoice = 'system' | Theme;
export const THEME_STORAGE_KEY = 'prosemap.theme';

const listeners = new Set<() => void>();
const systemDark = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

function savedChoice(): ThemeChoice {
  try {
    const saved = globalThis.localStorage?.getItem(THEME_STORAGE_KEY);
    return saved === 'light' || saved === 'dark' ? saved : 'system';
  } catch {
    return 'system';
  }
}

let choice = savedChoice();

// Without a mark the stylesheet follows the system by itself, so the first
// paint is right. A choice marks <html>, and the tokens follow the mark.
function markPage() {
  if (typeof document === 'undefined') return;
  if (choice === 'system') delete document.documentElement.dataset.theme;
  else document.documentElement.dataset.theme = choice;
}

const notify = () => listeners.forEach(listener => listener());
markPage();
systemDark?.addEventListener('change', () => { if (choice === 'system') notify(); });

export function themeChoice(): ThemeChoice { return choice; }

export function resolvedTheme(): Theme {
  return choice === 'system' ? (systemDark?.matches ? 'dark' : 'light') : choice;
}

export function setThemeChoice(next: ThemeChoice) {
  choice = next;
  try { globalThis.localStorage?.setItem(THEME_STORAGE_KEY, next); } catch { /* The choice lasts for this session. */ }
  markPage();
  notify();
}

/** Hears choices, and system changes while the app follows the system. */
export function subscribeTheme(listener: () => void) {
  listeners.add(listener);
  return () => { listeners.delete(listener); };
}
