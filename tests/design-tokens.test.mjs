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
