import type { LocalFileEntry } from './local-desktop.ts';

export type FileTreeFolder = { kind: 'folder'; name: string; path: string; children: FileTreeNode[] };
export type FileTreeFile = { kind: 'file'; name: string; entry: LocalFileEntry };
export type FileTreeNode = FileTreeFolder | FileTreeFile;

const SMALL_FOLDER = 40;
const segments = (relativePath: string) => relativePath.split(/[\\/]/);
/** Every file here is Markdown, so only another extension says something new. */
export const displayFileName = (name: string) => name.replace(/(.)\.md$/i, '$1');

export function buildFileTree(files: LocalFileEntry[]): FileTreeNode[] {
  const root: FileTreeFolder = { kind: 'folder', name: '', path: '', children: [] };
  const folders = new Map([['', root]]);
  for (const entry of files) {
    const parts = segments(entry.relativePath);
    let parent = root;
    for (const name of parts.slice(0, -1)) {
      const path = parent.path ? `${parent.path}/${name}` : name;
      let folder = folders.get(path);
      if (!folder) {
        folder = { kind: 'folder', name, path, children: [] };
        folders.set(path, folder);
        parent.children.push(folder);
      }
      parent = folder;
    }
    parent.children.push({ kind: 'file', name: displayFileName(parts.at(-1)!), entry });
  }
  const order = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  for (const folder of folders.values()) {
    folder.children.sort((a, b) => a.kind === b.kind ? order.compare(a.name, b.name) : a.kind === 'folder' ? -1 : 1);
  }
  return root.children;
}

/** Folder paths from the outside in, for either separator. */
export function folderAncestors(relativePath: string): string[] {
  const parts = segments(relativePath).slice(0, -1);
  return parts.map((_, index) => parts.slice(0, index + 1).join('/'));
}

export function initiallyExpanded(files: LocalFileEntry[], activePath: string | null): Set<string> {
  const shown = files.length <= SMALL_FOLDER ? files : files.filter(file => file.path === activePath);
  return new Set(shown.flatMap(file => folderAncestors(file.relativePath)));
}

export function matchingFiles(files: LocalFileEntry[], query: string): LocalFileEntry[] {
  const wanted = query.trim().toLocaleLowerCase();
  return wanted ? files.filter(file => file.relativePath.toLocaleLowerCase().includes(wanted)) : files;
}
