import assert from 'node:assert/strict';
import { afterEach, test } from 'node:test';
import { labelWithShortcut, shortcut } from '../lib/shortcuts.ts';
import { setLocale } from '../lib/i18n.ts';

const original = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
const on = platform => Object.defineProperty(globalThis, 'navigator', { configurable: true, value: { platform } });
afterEach(() => { Object.defineProperty(globalThis, 'navigator', original); setLocale('en'); });

test('keys are written the way each system writes them', () => {
  on('MacIntel');
  assert.deepEqual(['Mod+N', 'Mod+Shift+S', 'Mod+Enter', 'Shift+Tab'].map(shortcut), ['⌘N', '⇧⌘S', '⌘↩', '⇧Tab']);
  for (const platform of ['Win32', 'Linux x86_64']) {
    on(platform);
    assert.deepEqual(['Mod+N', 'Mod+Shift+S', 'Mod+Enter', 'Shift+Tab'].map(shortcut), ['Ctrl+N', 'Ctrl+Shift+S', 'Ctrl+Enter', 'Shift+Tab']);
  }
});

test('a label carries its keys in the brackets of its language', () => {
  on('MacIntel');
  assert.equal(labelWithShortcut('Undo', 'Mod+Z'), 'Undo (⌘Z)');
  setLocale('zh-CN');
  assert.equal(labelWithShortcut('撤销', 'Mod+Z'), '撤销（⌘Z）');
});
