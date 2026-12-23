import assert from 'node:assert/strict';
import { afterEach, beforeEach, test } from 'node:test';

// The page is reduced to what the module touches: storage, the system setting and <html>.
let values, dark, systemListeners, root, storageFails;
const stub = (name, value) => Object.defineProperty(globalThis, name, { configurable: true, writable: true, value });
beforeEach(() => {
  values = new Map(); dark = false; systemListeners = new Set(); storageFails = false; root = { dataset: {} };
  const guard = action => (...args) => { if (storageFails) throw new Error('Unavailable'); return action(...args); };
  stub('localStorage', { getItem: guard(key => values.get(key) ?? null), setItem: guard((key, value) => values.set(key, value)), removeItem: guard(key => values.delete(key)) });
  stub('matchMedia', () => ({ get matches() { return dark; }, addEventListener: (_type, listener) => systemListeners.add(listener), removeEventListener: (_type, listener) => systemListeners.delete(listener) }));
  stub('document', { documentElement: root });
});
afterEach(() => { for (const name of ['localStorage', 'matchMedia', 'document']) delete globalThis[name]; });
let copy = 0;
const load = () => import(`../lib/theme.ts?copy=${copy++}`); // a fresh module is a fresh app start
const systemTurns = next => { dark = next; for (const listener of systemListeners) listener(); };

test('a first start follows the system and leaves the page unmarked', async () => {
  const theme = await load();
  assert.equal(theme.themeChoice(), 'system');
  assert.equal(theme.resolvedTheme(), 'light');
  assert.equal(root.dataset.theme, undefined);
  systemTurns(true);
  assert.equal(theme.resolvedTheme(), 'dark');
});

test('a choice applies at once, is saved, and wins over the system at the next start', async () => {
  (await load()).setThemeChoice('dark');
  assert.equal(root.dataset.theme, 'dark');
  root.dataset = {};
  const restarted = await load();
  assert.equal(restarted.themeChoice(), 'dark');
  assert.equal(restarted.resolvedTheme(), 'dark');
  assert.equal(root.dataset.theme, 'dark', 'the saved choice marks the page before anything renders');
  restarted.setThemeChoice('system');
  assert.equal(root.dataset.theme, undefined);
  assert.equal(restarted.resolvedTheme(), 'light');
});

test('a damaged or unreadable saved choice falls back to the system', async () => {
  values.set('prosemap.theme', 'sepia');
  assert.equal((await load()).themeChoice(), 'system');
  storageFails = true;
  const theme = await load();
  assert.equal(theme.themeChoice(), 'system');
  theme.setThemeChoice('dark');
  assert.equal(theme.resolvedTheme(), 'dark', 'the choice still applies for this session');
});

test('listeners hear choices and system changes until they leave', async () => {
  const theme = await load();
  const heard = [];
  const leave = theme.subscribeTheme(() => heard.push(theme.resolvedTheme()));
  systemTurns(true);
  theme.setThemeChoice('light');
  leave();
  theme.setThemeChoice('dark');
  assert.deepEqual(heard, ['dark', 'light']);
});
