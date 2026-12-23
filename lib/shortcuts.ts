import { getLocale } from './i18n.ts';

export function isApplePlatform(): boolean {
  return typeof navigator !== 'undefined' && /mac|iphone|ipad/i.test(navigator.platform ?? '');
}

// Apple writes modifiers first, in this order, without separators.
const appleModifiers = ['Alt', 'Shift', 'Mod'];
const appleSigns: Record<string, string> = { Alt: '⌥', Shift: '⇧', Mod: '⌘', Enter: '↩' };

/** Keys as the current system writes them: 'Mod+Shift+S' is ⇧⌘S or Ctrl+Shift+S. */
export function shortcut(keys: string): string {
  const parts = keys.split('+');
  if (!isApplePlatform()) return parts.map(part => part === 'Mod' ? 'Ctrl' : part).join('+');
  return [...appleModifiers.filter(key => parts.includes(key)), ...parts.filter(part => !appleModifiers.includes(part))]
    .map(part => appleSigns[part] ?? part).join('');
}

export function labelWithShortcut(label: string, keys: string): string {
  return getLocale() === 'en' ? `${label} (${shortcut(keys)})` : `${label}（${shortcut(keys)}）`;
}
