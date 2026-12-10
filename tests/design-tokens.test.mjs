import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Interface sheets follow the shared scales. The workbench sheet follows the weight scale only:
// its canvas shapes and shadows are diagram styling (see DESIGN.md).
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
