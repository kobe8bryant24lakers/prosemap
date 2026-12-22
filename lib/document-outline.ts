import type { Element, Root, RootContent } from 'hast';
import { unified } from 'unified';
import remarkParse from 'remark-parse';
import remarkGfm from 'remark-gfm';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import { previewHtmlSanitize } from './preview-html.ts';
import { liftEmbeddedImages } from './embedded-images.ts';
import { previewSections } from './large-markdown-preview.ts';
import { uniqueHeadingId } from './preview-links.ts';
import { previewLineBreaks } from './markdown-preview.ts';
import { relativeFileLinks } from './relative-file-links.ts';

export type OutlineHeading = {
  id: string;
  title: string;
  level: number;
  line: number;
  children: OutlineHeading[];
};

// Match the preview's parser, sanitization and duplicate-heading IDs. In
// particular, fenced code is not a heading and raw HTML cannot forge IDs.
const processor = unified().use(remarkParse).use(remarkGfm).use(relativeFileLinks).use(previewLineBreaks)
  .use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw)
  .use(previewHtmlSanitize);

function headingText(node: RootContent): string {
  if (node.type === 'text') return node.value;
  if (node.type !== 'element') return '';
  if (node.tagName === 'img') return String(node.properties.alt ?? '');
  if (node.tagName === 'br') return ' ';
  return node.children.map(headingText).join('');
}

export function documentOutline(markdown: string): OutlineHeading[] {
  markdown = liftEmbeddedImages(markdown).text;
  const usedIds = new Set<string>();
  const headings: OutlineHeading[] = [];
  const parents: OutlineHeading[] = [];
  const visit = (node: Root | Element, linesBefore: number) => {
    if (node.type === 'element' && /^h[1-6]$/.test(node.tagName) && node.position) {
      const text = headingText(node);
      const id = uniqueHeadingId(node, usedIds);
      const heading: OutlineHeading = {
        id, title: text.replace(/\s+/g, ' ').trim(),
        level: Number(node.tagName[1]), line: linesBefore + node.position.start.line, children: [],
      };
      while (parents.length && parents.at(-1)!.level >= heading.level) parents.pop();
      (parents.at(-1)?.children ?? headings).push(heading);
      parents.push(heading);
    }
    for (const child of node.children) if (child.type === 'element') visit(child, linesBefore);
  };
  const sections = previewSections(markdown);
  for (const [index, section] of sections.entries()) {
    const source = markdown.slice(section.offset, sections[index + 1]?.offset);
    // Plain paragraphs in a large file do not need an HTML syntax tree.
    if (sections.length > 1 && !/#|<h[1-6][\s>]|[=-][ \t]*(?:\r?\n|$)/i.test(source)) continue;
    visit(processor.runSync(processor.parse(source), source) as Root, section.linesBefore);
  }
  return headings;
}

export function activeOutlineHeading(headings: OutlineHeading[], line: number): string | null {
  let active: string | null = null;
  const visit = (nodes: OutlineHeading[]) => {
    for (const node of nodes) {
      if (node.line > line) continue;
      active = node.id;
      visit(node.children);
    }
  };
  visit(headings);
  return active;
}

export type RouteStop = { heading: OutlineHeading; depth: number; state: 'passed' | 'current' | 'ahead' };

export function findOutlineHeading(headings: OutlineHeading[], id: string): OutlineHeading | null {
  for (const heading of headings) {
    const found = heading.id === id ? heading : findOutlineHeading(heading.children, id);
    if (found) return found;
  }
  return null;
}

/** The visible headings in reading order, as stops before, at and after the current one. */
export function outlineRoute(headings: OutlineHeading[], activeId: string | null, collapsed: ReadonlySet<string>): RouteStop[] {
  const stops: RouteStop[] = [];
  let current = -1;
  const visit = (nodes: OutlineHeading[], depth: number) => {
    for (const heading of nodes) {
      const closed = collapsed.has(heading.id);
      // A collapsed section stands in for the current section inside it.
      if (activeId !== null && (heading.id === activeId || (closed && findOutlineHeading(heading.children, activeId)))) current = stops.length;
      stops.push({ heading, depth, state: 'ahead' });
      if (!closed) visit(heading.children, depth + 1);
    }
  };
  visit(headings, 0);
  for (let index = 0; index <= current; index++) stops[index].state = index === current ? 'current' : 'passed';
  return stops;
}
