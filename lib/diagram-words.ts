import { getLocale, type Locale } from './i18n.ts';

type Kind = 'flowchart' | 'sequence' | 'state' | 'class' | 'er' | 'mindmap' | 'gantt';

// English needs plurals. Chinese uses the names the editor already has.
const plurals: Record<Kind, [node: string, nodes: string, edge: string, edges: string]> = {
  flowchart: ['node', 'nodes', 'edge', 'edges'],
  sequence: ['participant', 'participants', 'message', 'messages'],
  state: ['state', 'states', 'transition', 'transitions'],
  class: ['class', 'classes', 'relation', 'relations'],
  er: ['entity', 'entities', 'relation', 'relations'],
  mindmap: ['topic', 'topics', 'link', 'links'],
  gantt: ['task', 'tasks', 'dependency', 'dependencies'],
};

/** "4 nodes · 1 edge". */
export function objectCounts(kind: Kind, nodes: number, edges: number, names: { node: string; edge: string }, locale: Locale = getLocale()): string {
  if (locale !== 'en') return `${nodes} 个${names.node} · ${edges} 条${names.edge}`;
  const [node, many, edge, manyEdges] = plurals[kind];
  return `${nodes} ${nodes === 1 ? node : many} · ${edges} ${edges === 1 ? edge : manyEdges}`;
}

/** An object's name inside a sentence: English drops the capital, and can add the article. */
export function inSentence(name: string, article = false, locale: Locale = getLocale()): string {
  if (locale !== 'en') return name;
  const word = name.charAt(0).toLowerCase() + name.slice(1);
  return article ? `${/^[aeiou]/.test(word) ? 'an' : 'a'} ${word}` : word;
}
