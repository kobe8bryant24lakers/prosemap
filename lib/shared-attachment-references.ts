import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { RootContent } from 'mdast';
import { relativeFileLinks } from './relative-file-links.ts';
import { referencedAttachment } from './collaboration-attachments.ts';
import { previewSections } from './large-markdown-preview.ts';

const parser = unified().use(remarkParse).use(relativeFileLinks);

export function attachmentReferences(markdown: string): string[] {
  const paths = new Set<string>(), definitions = new Map<string, string>(), used = new Set<string>();
  function visit(node: RootContent) {
    if (node.type === 'definition') definitions.set(node.identifier, node.url);
    if (node.type === 'linkReference' || node.type === 'imageReference') used.add(node.identifier);
    if (node.type === 'image' || node.type === 'link') {
      const path = referencedAttachment(node.url);
      if (path) paths.add(path);
    }
    if ('children' in node) node.children.forEach(visit);
  }
  const sections = previewSections(markdown);
  for (const [i, section] of sections.entries()) {
    const text = markdown.slice(section.offset, sections[i + 1]?.offset);
    if (!text.includes(']')) continue;
    const tree = parser.parse(text);
    parser.runSync(tree, text);
    tree.children.forEach(visit);
  }
  for (const id of used) {
    const path = referencedAttachment(definitions.get(id) ?? '');
    if (path) paths.add(path);
  }
  return [...paths];
}
