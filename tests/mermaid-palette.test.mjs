import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { diagramPalettes, diagramSetsColours, mermaidThemeVariables } from '../lib/mermaid-palette.ts';

const css = readFileSync(new URL('../app/globals.css', import.meta.url), 'utf8');
const token = (theme, name) => {
  const block = theme === 'light' ? css.slice(css.indexOf(':root, [data-theme="light"] {')) : css.slice(css.indexOf('\n[data-theme="dark"] {'));
  return block.match(new RegExp(`--${name}:\\s*(#[\\da-f]{6})`, 'i'))?.[1];
};

test('the diagram palette is the interface palette in both themes', () => {
  for (const theme of ['light', 'dark']) for (const [name, value] of Object.entries(diagramPalettes[theme])) assert.equal(value, token(theme, name), `${theme} --${name}`);
});

test('dark diagrams never fall back to Mermaid defaults for mind maps', () => {
  // Mermaid derives these scales itself and turns them black in dark mode.
  for (const theme of ['light', 'dark']) {
    const variables = mermaidThemeVariables(theme), palette = Object.values(diagramPalettes[theme]);
    for (let index = 0; index < 12; index++) for (const name of [`cScale${index}`, `cScaleLabel${index}`]) assert.ok(palette.includes(variables[name]), `${theme} ${name} is ${variables[name]}`);
  }
  assert.equal(mermaidThemeVariables('dark').darkMode, true);
  assert.equal(mermaidThemeVariables('light').darkMode, false);
});

const luminance = hex => {
  const [r, g, b] = [1, 3, 5].map(at => Number.parseInt(hex.slice(at, at + 2), 16) / 255).map(v => v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a, b) => { const [high, low] = [luminance(a), luminance(b)].sort((x, y) => y - x); return (high + 0.05) / (low + 0.05); };

test('charts use the palette too: labels stay readable, and neighbouring slices differ', () => {
  for (const theme of ['light', 'dark']) {
    const v = mermaidThemeVariables(theme), palette = Object.values(diagramPalettes[theme]);
    for (let index = 0; index < 8; index++) {
      assert.ok(contrast(v[`git${index}`], v[`gitBranchLabel${index}`]) >= 4.5, `${theme} git branch ${index}`);
      assert.ok(contrast(v[`cScale${index}`], v[`cScaleLabel${index}`]) >= 4.5, `${theme} scale ${index}`);
    }
    for (let index = 1; index <= 12; index++) {
      assert.ok(contrast(v[`pie${index}`], v.pieSectionTextColor) >= 4.5, `${theme} pie ${index}`);
      assert.notEqual(v[`pie${index}`], v[`pie${index % 12 + 1}`], `${theme} pie ${index} and the next`);
    }
    for (const colour of [...v.xyChart.plotColorPalette.split(', '), v.xyChart.titleColor, v.excludeBkgColor]) assert.ok(palette.includes(colour), `${theme} ${colour}`);
    assert.ok(contrast(v.xyChart.plotColorPalette.split(', ')[0], diagramPalettes[theme].page) >= 3, `${theme} bars`);
  }
});

test('a diagram that sets its own colours is recognised', () => {
  for (const source of [
    'flowchart LR\n  A --> B\n  style A fill:#f9f', 'flowchart LR\n  classDef hot fill:#f00\n  A:::hot', 'flowchart LR\n  A --> B\n  linkStyle 0 stroke:#f00',
    "%%{init: {'theme': 'forest'}}%%\nflowchart LR\n  A", '---\nconfig:\n  theme: forest\n---\nflowchart LR\n  A', 'sequenceDiagram\n  rect rgb(200, 220, 240)\n  A->>B: Hi\n  end',
  ]) assert.equal(diagramSetsColours(source), true, source);
  for (const source of ['flowchart LR\n  A[style guide] --> B[classDef notes]', 'flowchart LR\n  A --> B %% style A fill:#f9f', 'sequenceDiagram\n  A->>B: rect rgb', '---\ntitle: Plain\n---\nflowchart LR\n  A'])
    assert.equal(diagramSetsColours(source), false, source);
});
