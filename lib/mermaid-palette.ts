import type { Theme } from './theme';

// Mermaid mixes shades from real colours and cannot read CSS variables, so this
// repeats the tokens it needs. tests/mermaid-palette.test.mjs keeps both equal.
export const diagramPalettes: Record<Theme, Record<string, string>> = {
  light: {
    page: '#ffffff', side: '#e9f3f7', ink: '#0f2733', muted: '#4a6473', faint: '#5b7381', line: '#dde8ed', 'line-strong': '#b9cfd9',
    accent: '#0a6388', 'accent-soft': '#e3f1f7', 'accent-line': '#9ec7d8', 'on-accent': '#ffffff', ai: '#a0206b',
    sand: '#fbf2d8', 'sand-strong': '#f3cf6a', 'sand-line': '#a88428', step: '#e3f1f7', 'step-line': '#3f8dac', edge: '#4c7486',
    danger: '#a63a35', 'danger-soft': '#fdf0ee', selection: '#c9e2ec',
  },
  dark: {
    page: '#132630', side: '#0e1c24', ink: '#e6f1f6', muted: '#9cb6c3', faint: '#86a2b0', line: '#22404d', 'line-strong': '#34586a',
    accent: '#7accea', 'accent-soft': '#1b3b4a', 'accent-line': '#33697f', 'on-accent': '#0b2531', ai: '#f29bcb',
    sand: '#3b341d', 'sand-strong': '#6d5c22', 'sand-line': '#d0b260', step: '#1b3c4b', 'step-line': '#63b1ce', edge: '#8fb3c2',
    danger: '#f0a29c', 'danger-soft': '#3a2225', selection: '#2a5366',
  },
};

export function mermaidThemeVariables(theme: Theme): Record<string, string | boolean> {
  const c = diagramPalettes[theme];
  // Mind maps and timelines colour a branch and its line alike, so these need more body than a step.
  const branches = [c['accent-line'], c['sand-strong'], c.selection, c['line-strong']];
  const scale = Object.fromEntries(Array.from({ length: 12 }, (_, index) => [
    [`cScale${index}`, branches[index % branches.length]], [`cScaleLabel${index}`, c.ink], [`cScaleInv${index}`, c.edge],
  ]).flat());
  return {
    darkMode: theme === 'dark', fontSize: '14px', background: c.page,
    primaryColor: c.step, primaryTextColor: c.ink, primaryBorderColor: c['step-line'],
    secondaryColor: c.sand, secondaryTextColor: c.ink, secondaryBorderColor: c['sand-line'],
    tertiaryColor: c.side, tertiaryTextColor: c.ink, tertiaryBorderColor: c['line-strong'],
    lineColor: c.edge, textColor: c.ink, titleColor: c.ink, edgeLabelBackground: c.page, nodeTextColor: c.ink,
    clusterBkg: c.side, clusterBorder: c['line-strong'],
    noteBkgColor: c.sand, noteBorderColor: c['sand-line'], noteTextColor: c.ink,
    actorBkg: c.step, actorBorder: c['step-line'], actorTextColor: c.ink, actorLineColor: c['line-strong'],
    signalColor: c.edge, signalTextColor: c.ink, labelBoxBkgColor: c.side, labelBoxBorderColor: c['line-strong'], labelTextColor: c.ink, loopTextColor: c.ink,
    activationBkgColor: c['accent-soft'], activationBorderColor: c['step-line'], sequenceNumberColor: c.page,
    sectionBkgColor: c.side, altSectionBkgColor: c.page, sectionBkgColor2: c.side, gridColor: c['line-strong'], todayLineColor: c.ai,
    taskBkgColor: c.step, taskBorderColor: c['step-line'], taskTextColor: c.ink, taskTextDarkColor: c.ink, taskTextLightColor: c.ink, taskTextOutsideColor: c.ink,
    activeTaskBkgColor: c.selection, activeTaskBorderColor: c.accent, doneTaskBkgColor: c.line, doneTaskBorderColor: c.faint,
    critBkgColor: c['danger-soft'], critBorderColor: c.danger,
    git0: c.accent, gitBranchLabel0: c['on-accent'], ...scale,
  };
}

const ownColours = [
  /^\s*(?:style|classDef|linkStyle)\s+\S/m, // flowcharts, states and classes
  /^\s*(?:rect|box)\s+(?:#|rgba?\(|hsla?\()/m, // sequence backgrounds
  /%%\{\s*init(?:ialize)?\s*:[\s\S]*?\btheme/i, // directives
  /^\s*---[\s\S]*?^\s*theme(?:Variables|CSS)?\s*:[\s\S]*?^\s*---/m, // front matter
];

/** A diagram that chose its own colours keeps the light page they were chosen for. */
export function diagramSetsColours(source: string): boolean {
  return ownColours.some(pattern => pattern.test(source));
}
