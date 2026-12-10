import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// Interface sheets follow the shared scales. The workbench sheet follows the weight scale only:
// its canvas shapes and shadows are diagram styling (see DESIGN.md).
const interfaceSheets = ['app/globals.css', 'components/Collaboration.css', 'components/DocumentQuestions.css', 'components/AiConversation.css', 'components/AiContextPanel.css'];
const allSheets = [...interfaceSheets, 'components/MermaidWorkbench.css'];
const source = file => readFileSync(new URL(`../${file}`, import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const values = (file, property) => [...source(file).matchAll(new RegExp(`(?<![\\w-])${property}\\s*:\\s*([^;}]+)`, 'g'))].map(match => match[1].trim());

test('font weights come from the 400/500/600/700 scale', () => {
  for (const file of allSheets) {
    const weights = [...values(file, 'font-weight'), ...values(file, 'font').map(value => value.match(/^(\d{3})\b/)?.[1]).filter(Boolean)];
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
