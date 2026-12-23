import assert from 'node:assert/strict';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { build } from 'vite';

// For browsers without :is(), the build adds a copy of the rule with :-webkit-any(). That counts as a
// class whatever is inside, so ":is(ul, ol)" suddenly beats rules it loses to in the source, in every browser.
test('the build keeps every style rule as strong as it is in the source', async () => {
  const result = await build({ configFile: fileURLToPath(new URL('../vite.config.ts', import.meta.url)), logLevel: 'silent', build: { write: false } });
  const css = [result].flat().flatMap(({ output }) => output).filter(file => file.fileName.endsWith('.css')).map(file => String(file.source)).join('\n');
  assert.match(css, /\.markdown-body :is\(ul,ol\)/);
  assert.deepEqual([...new Set(css.match(/[^{}]*:-(?:webkit|moz)-any\([^{}]*/g) ?? [])], []);
});
