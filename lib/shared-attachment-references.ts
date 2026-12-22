import { unified } from 'unified';
import remarkParse from 'remark-parse';
import type { RootContent } from 'mdast';
import type { Element, Root } from 'hast';
import remarkRehype from 'remark-rehype';
import rehypeRaw from 'rehype-raw';
import { previewHtmlSanitize } from './preview-html.ts';
import { relativeFileLinks } from './relative-file-links.ts';
import { referencedAttachment } from './collaboration-attachments.ts';
import { liftEmbeddedImages } from './embedded-images.ts';
import { previewSections } from './large-markdown-preview.ts';

const parser = unified().use(remarkParse).use(relativeFileLinks, { roomImages: true });

const htmlParser = unified().use(remarkParse).use(remarkRehype, { allowDangerousHtml: true }).use(rehypeRaw).use(previewHtmlSanitize, { shared: true });

export function attachmentReferences(markdown: string): string[] {
  markdown = liftEmbeddedImages(markdown).text;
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
    if (/<(?:img|a)\s/i.test(text)) {
      const visitHtml = (node: Root | Element) => {
        if (node.type === 'element' && (node.tagName === 'img' || node.tagName === 'a')) {
          const url = node.properties[node.tagName === 'img' ? 'src' : 'href'];
          const path = typeof url === 'string' && referencedAttachment(url);
          if (path) paths.add(path);
        }
        for (const child of node.children) if (child.type === 'element') visitHtml(child);
      };
      visitHtml(htmlParser.runSync(htmlParser.parse(text), text) as Root);
    }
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
