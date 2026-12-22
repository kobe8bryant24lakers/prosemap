import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';

// Interface sheets follow the shared scales. The workbench sheet follows the weight scale only:
// its canvas shapes are diagram styling (see DESIGN.md). Colour comes from the tokens everywhere.
const interfaceSheets = ['app/globals.css', 'components/Collaboration.css', 'components/DocumentQuestions.css', 'components/AiConversation.css', 'components/AiContextPanel.css'];
const allSheets = [...interfaceSheets, 'components/MermaidWorkbench.css'];
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const values = (file, property) => [...source(file).matchAll(new RegExp(`(?<![\\w-])${property}\\s*:\\s*([^;}]+)`, 'g'))].map(match => match[1].trim());

// Weights set by a font shorthand: unitless numbers and weight keywords, skipping quoted families and line heights.
const fontShorthandWeights = value => value.replace(/(["']).*?\1/g, '').replace(/\/\s*\S+/g, '')
  .split(/[\s,]+/).filter(token => /^([1-9]\d*|bold|bolder|lighter)$/.test(token));

test('the weight guard reads every weight a font shorthand can set', () => {
  const shorthands = ['italic 600 14px/1.4 var(--font-sans)', 'normal small-caps 550 1em serif', 'bold 1em serif', '700 20px/1 Georgia, "Songti SC", serif',
    '600 13px "Synthetic 700", sans-serif', '13px/1.7 "SFMono-Regular", Consolas, monospace', '14px / 2 system-ui', 'var(--font-caption)/1.5 system-ui', 'inherit'];
  assert.deepEqual(shorthands.map(fontShorthandWeights), [['600'], ['550'], ['bold'], ['700'], ['600'], [], [], [], []]);
});

test('font weights come from the 400/500/600/700 scale', () => {
  for (const file of allSheets) {
    const weights = [...values(file, 'font-weight'), ...values(file, 'font').flatMap(fontShorthandWeights)];
    for (const weight of weights) assert.ok(['400', '500', '600', '700', 'inherit'].includes(weight), `${file}: font-weight ${weight}`);
  }
});

test('interface corner radii come from the radius tokens', () => {
  for (const file of interfaceSheets) for (const value of values(file, 'border-radius'))
    for (const part of value.split(/[\s/]+/)) assert.match(part, /^(0|50%|inherit|var\(--radius-(xs|sm|md|lg|xl|pill)\))$/, `${file}: border-radius ${value}`);
});

// Select boxes in the interface replace the native control and draw the shared chevron.
const selectBoxes = ['.language-switcher', '.language-settings select', '.model-switcher select', '.assistant-compact-action select', '.question-tools select', '.collab-fields select'];
const rules = () => interfaceSheets.flatMap(file => [...source(file).matchAll(/([^{}]+)\{([^{}]*)\}/g)]
  .map(([, selectors, body]) => ({ selectors: selectors.split(',').map(selector => selector.trim()), body })));

test('interface select boxes draw their own control, and only select boxes get the chevron', () => {
  const all = rules();
  for (const box of selectBoxes) assert.ok(all.some(rule => rule.selectors.includes(box) && /appearance:\s*none/.test(rule.body) && /var\(--select-chevron\)/.test(rule.body)), `${box} keeps the native control`);
  for (const rule of all.filter(rule => /var\(--select-chevron\)/.test(rule.body) && !rule.selectors.includes(':root')))
    assert.deepEqual(rule.selectors.filter(selector => !selectBoxes.includes(selector)), [], 'the chevron is drawn on a non-select');
});

// Colour lives in three blocks: light, dark for a dark system, and dark by choice.
// A part of the page can carry its own data-theme, such as a diagram drawn for a light page.
const lightSelector = ':root, [data-theme="light"]', systemDark = '@media (prefers-color-scheme: dark)', chosenDark = '\n[data-theme="dark"]';
function blockAt(css, selector, from = 0) {
  const start = css.indexOf(`${selector} {`, from);
  assert.ok(start >= 0, `missing block ${selector}`);
  let depth = 0;
  for (let at = css.indexOf('{', start); at < css.length; at++) {
    if (css[at] === '{') depth++;
    else if (css[at] === '}' && --depth === 0) return { start, end: at + 1, body: css.slice(css.indexOf('{', start) + 1, at) };
  }
  throw new Error(`unclosed block ${selector}`);
}
const tokens = body => Object.fromEntries([...body.matchAll(/(--[\w-]+)\s*:\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
const globals = source('app/globals.css');
const blocks = () => {
  const light = blockAt(globals, lightSelector), system = blockAt(globals, systemDark), chosen = blockAt(globals, chosenDark);
  return { light, system, chosen, inner: blockAt(system.body, ':root:not([data-theme="light"])') };
};
const colour = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?|oklch|oklab)\(|(?<![\w-])(?:white|black)(?![\w-])/i;

test('no stylesheet writes a colour outside the token blocks', () => {
  const { light, system, chosen } = blocks();
  const rest = [light, system, chosen].sort((a, b) => b.start - a.start).reduce((css, block) => css.slice(0, block.start) + css.slice(block.end), globals);
  for (const file of allSheets) {
    const css = file === 'app/globals.css' ? rest : source(file);
    for (const [, body] of css.matchAll(/\{([^{}]*)\}/g)) for (const declaration of body.split(';'))
      assert.equal(colour.exec(declaration.slice(declaration.indexOf(':') + 1))?.[0], undefined, `${file}: ${declaration.trim()}`);
  }
});

test('no component or library writes a colour, except the diagram palette', () => {
  const files = ['app/page.tsx', ...['components', 'lib'].flatMap(folder => readdirSync(new URL(`../${folder}`, import.meta.url)).filter(name => /\.tsx?$/.test(name)).map(name => `${folder}/${name}`))];
  for (const file of files.filter(name => name !== 'lib/mermaid-palette.ts'))
    // Mermaid writes characters as #124; so a three-digit colour followed by a semicolon is not one.
    assert.equal(/(?<=['"`\s:(])#(?:[\da-f]{6}\b|[\da-f]{3}(?=['"`\s,)]))|\brgba?\(\d/i.exec(source(file))?.[0], undefined, file);
});

test('dark is written once for the system and once by choice, and both agree', () => {
  const { light, inner, chosen } = blocks();
  assert.deepEqual(tokens(inner.body), tokens(chosen.body));
  const isColour = value => colour.test(value);
  const missing = Object.entries(tokens(light.body)).filter(([name, value]) => isColour(value) && !(name in tokens(chosen.body))).map(([name]) => name);
  assert.deepEqual(missing, [], 'colours without a dark value');
});

test('every token used is defined', () => {
  const defined = new Set(allSheets.flatMap(file => Object.keys(tokens(source(file)))));
  for (const file of allSheets) for (const [, name] of source(file).matchAll(/var\((--[\w-]+)/g))
    assert.ok(defined.has(name), `${file}: ${name} is not defined`);
});

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };
const on = (name, ...surfaces) => surfaces.map(surface => [name, surface]);
const textPairs = [
  ...on('ink', 'page', 'bar', 'side', 'raised', 'tint', 'well', 'thumb', 'accent-soft', 'ai-soft', 'sand', 'sand-strong', 'step', 'selection'), ...on('body', 'page', 'side', 'raised', 'tint', 'code'),
  ...on('muted', 'page', 'bar', 'side', 'raised', 'tint', 'well', 'accent-soft', 'ai-soft'), ...on('faint', 'page', 'raised', 'tint', 'code'),
  ...on('accent', 'page', 'bar', 'side', 'raised', 'tint', 'accent-soft'), ...on('ai', 'page', 'bar', 'raised', 'well', 'ai-soft'), ...on('danger', 'page', 'raised', 'danger-soft'), ...on('success', 'page', 'raised'), ...on('sand-ink', 'page', 'raised', 'sand'),
  ['on-primary', 'primary'], ['on-primary', 'primary-hover'], ['on-accent', 'accent'], ['on-ai', 'ai'], ['on-danger', 'danger'], ['diff-add-ink', 'diff-add'], ['diff-remove-ink', 'diff-remove'],
  ...['keyword', 'string', 'number', 'property', 'type', 'variable'].flatMap(kind => on(`tok-${kind}`, 'page', 'tint', 'code')),
];
const outlinePairs = [...on('step-line', 'page'), ...on('sand-line', 'page'), ...on('edge', 'page'), ...on('faint', 'page'), ...on('accent', 'page', 'bar', 'side', 'raised', 'tint', 'well', 'accent-soft')];

test('text and meaningful outlines keep their contrast in both themes', () => {
  const { light, chosen } = blocks();
  for (const [theme, values] of [['light', tokens(light.body)], ['dark', tokens(chosen.body)]])
    for (const [pairs, minimum] of [[textPairs, 4.5], [outlinePairs, 3]]) for (const [front, back] of pairs) {
      assert.match(values[`--${front}`] ?? '', /^#[\da-f]{6}$/i, `${theme}: --${front} is a plain colour`);
      assert.match(values[`--${back}`] ?? '', /^#[\da-f]{6}$/i, `${theme}: --${back} is a plain colour`);
      const value = contrast(values[`--${front}`], values[`--${back}`]);
      assert.ok(value >= minimum, `${theme}: --${front} on --${back} is ${value.toFixed(2)}, needs ${minimum}`);
    }
});
