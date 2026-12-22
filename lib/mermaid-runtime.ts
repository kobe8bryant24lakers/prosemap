import type { MermaidConfig, RenderResult } from 'mermaid';
import { mermaidThemeVariables } from './mermaid-palette';
import type { Theme } from './theme';

const MERMAID_CONFIG: MermaidConfig = {
  startOnLoad: false,
  securityLevel: 'strict',
  suppressErrorRendering: true,
  theme: 'base',
  fontFamily: 'Inter, PingFang SC, Microsoft YaHei, sans-serif',
  flowchart: { curve: 'basis', htmlLabels: true, padding: 16 },
};

let mermaidPromise: Promise<typeof import('mermaid')['default']> | null = null;
let configuredTheme: Theme | null = null;
let renders: Promise<unknown> = Promise.resolve();

async function getMermaid() {
  mermaidPromise ??= import('mermaid').then(({ default: mermaid }) => {
    mermaid.initialize(MERMAID_CONFIG);
    return mermaid;
  });
  return mermaidPromise;
}

export async function parseMermaid(source: string) {
  const mermaid = await getMermaid();
  return mermaid.parse(source);
}

/** Mermaid keeps one global theme. Renders take turns, so none starts in one theme and ends in another. */
export function renderMermaid(id: string, source: string, theme: Theme): Promise<RenderResult> {
  const turn = async () => {
    const mermaid = await getMermaid();
    if (configuredTheme !== theme) {
      mermaid.initialize({ ...MERMAID_CONFIG, themeVariables: mermaidThemeVariables(theme) });
      configuredTheme = theme;
    }
    return mermaid.render(id, source);
  };
  const result = renders.then(turn, turn);
  renders = result.catch(() => {});
  return result;
}
