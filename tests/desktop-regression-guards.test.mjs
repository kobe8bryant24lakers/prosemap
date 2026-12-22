import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

// Structural guards complement (not replace) the native Computer Use regressions.
const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8');

test('native user Quit is routed through the interceptable window close path', () => {
  const source = read('../src-tauri/src/lib.rs');
  const route = source.slice(source.indexOf('if let tauri::RunEvent::ExitRequested'), source.indexOf('if let tauri::RunEvent::Opened'));
  assert.match(route, /code: None/);
  assert.match(route, /get_webview_window\("main"\)/);
  assert.match(route, /api\.prevent_exit\(\)/);
  assert.match(route, /window\.close\(\)/);
  assert.doesNotMatch(route, /window\.destroy\(|app_handle\.exit\(/);
  assert.match(source, /install_guarded_quit_menu\(app\.handle\(\)\)/);
  assert.match(source, /"guarded-quit"/);
  assert.match(source, /CmdOrCtrl\+Q/);
  assert.match(source, /\.on_menu_event\(/);
});

test('canvas deletion restores focus before the selected controls unmount', () => {
  const source = read('../components/MermaidCanvasEditor.tsx');
  const removal = source.slice(source.indexOf('function removeSelection()'), source.indexOf('function updateNode('));
  assert.match(removal, /setSelection\(null\)/);
  assert.match(removal, /editorRef\.current\?\.focus\(\{ preventScroll: true \}\)/);
});

test('formatting that leaves the bar is in More from the same width, and nothing is squeezed', () => {
  const css = read('../app/globals.css');
  for (const group of ['insert', 'lists', 'text']) {
    const leaves = css.match(new RegExp(`max-width: ([\\d.]+)px\\) \\{ \\.format-group\\[data-group="${group}"\\] \\{ display: none`))?.[1];
    const listed = css.match(new RegExp(`min-width: ([\\d.]+)px\\) \\{ \\.header-menu-popover \\.folded-${group} \\{ display: none`))?.[1];
    assert.equal((Number(leaves) + 0.1).toFixed(1), Number(listed).toFixed(1), group);
  }
  assert.match(css.match(/\.format-group button[^{]*\{([^}]+)\}/)?.[1], /flex: none/);
});

test('the Mac and development windows keep the shared settings and add only the title bar', () => {
  const window = (name) => JSON.parse(read(`../src-tauri/${name}.json`)).app.windows[0];
  // A platform file replaces the whole window list, so its copy must not drift from the shared one.
  for (const name of ['tauri.macos.conf', 'tauri.dev.conf']) assert.deepEqual({ ...window(name), title: '' }, {
    ...window('tauri.conf'), title: '', titleBarStyle: 'Overlay', hiddenTitle: true, trafficLightPosition: { x: 20, y: 25 },
  }, name);
});
