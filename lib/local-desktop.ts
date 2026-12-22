import { isDesktopRuntime } from './ai-client';
import type { AiContextDocument, AiContextFolder } from './ai-context';
import { validatePastedImage } from './image-paste';

export type LocalDocument = {
  path: string;
  name: string;
  content: string;
};

export type LocalFileEntry = {
  path: string;
  name: string;
  relativePath: string;
};

export type LocalWorkspace = {
  root: string;
  name: string;
  files: LocalFileEntry[];
  scanLimits?: { fileCount: number | null; depth: number | null };
};

export type LaunchTarget =
  | { kind: 'file'; document: LocalDocument }
  | { kind: 'folder'; workspace: LocalWorkspace }
  | null;

async function desktopInvoke<T>(command: string, args?: Record<string, unknown>, beforeInvoke?: () => void): Promise<T> {
  const { invoke } = await import('@tauri-apps/api/core');
  beforeInvoke?.();
  return invoke<T>(command, args);
}

export async function pickLocalMarkdown(): Promise<LocalDocument | null> {
  if (!(await isDesktopRuntime())) return null;
  return desktopInvoke<LocalDocument | null>('pick_markdown_file');
}

export async function pickMarkdownFolder(): Promise<LocalWorkspace | null> {
  if (!(await isDesktopRuntime())) return null;
  return desktopInvoke<LocalWorkspace | null>('pick_markdown_folder');
}

/** Lists the folder again. Only a folder the user picked is allowed. */
export async function refreshMarkdownFolder(root: string): Promise<LocalWorkspace> {
  return desktopInvoke<LocalWorkspace>('refresh_markdown_folder', { root });
}

export async function pickAiContextFiles(): Promise<AiContextDocument[]> {
  if (!(await isDesktopRuntime())) return [];
  return desktopInvoke<AiContextDocument[]>('pick_ai_context_files');
}

export async function pickAiContextFolder(): Promise<AiContextFolder | null> {
  if (!(await isDesktopRuntime())) throw new Error('请在桌面应用中选择上下文文件夹');
  return desktopInvoke<AiContextFolder | null>('pick_ai_context_folder');
}

export async function refreshAiContextFolder(folderId: string): Promise<AiContextFolder> {
  return desktopInvoke<AiContextFolder>('refresh_ai_context_folder', { folderId });
}

export async function readAiContextFolderFiles(folderId: string, paths: string[]): Promise<AiContextDocument[]> {
  return desktopInvoke<AiContextDocument[]>('read_ai_context_folder_files', { folderId, paths });
}

export async function releaseAiContextFolder(folderId: string): Promise<void> {
  return desktopInvoke<void>('release_ai_context_folder', { folderId });
}

export async function readLocalMarkdown(path: string): Promise<LocalDocument> {
  return desktopInvoke<LocalDocument>('read_local_markdown', { path });
}

export async function saveLocalMarkdown(request: {
  path: string | null;
  suggestedName: string;
  content: string;
  expectedContent: string | null;
  pickerContext: string | null;
}): Promise<LocalDocument | null> {
  return desktopInvoke<LocalDocument | null>('save_local_markdown', request);
}

export async function openRelativeFile(documentPath: string, source: string): Promise<void> {
  if (!(await isDesktopRuntime())) throw new Error('请在桌面应用中打开本地文件链接。');
  return desktopInvoke('open_relative_file', { documentPath, source });
}

export type SavedImage = { relativePath: string; name: string };
export async function savePastedImage(documentPath: string, file: File, isCurrent: () => boolean = () => true): Promise<SavedImage> {
  const ensureCurrent = () => {
    if (!isCurrent()) throw new Error('粘贴位置或文档已变化，请重新粘贴图片。');
  };
  ensureCurrent();
  await validatePastedImage(file);
  ensureCurrent();
  const data = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1]);
    reader.onerror = () => reject(new Error('无法读取剪贴板图片'));
    reader.onabort = () => reject(new Error('无法读取剪贴板图片'));
    reader.readAsDataURL(file);
  });
  // Check after the IPC module loads too. Once native saving has started it
  // cannot be rolled back here; the caller must still check before insertion.
  return desktopInvoke('save_pasted_image', { documentPath, name: file.name, data }, ensureCurrent);
}

export async function readLaunchTarget(): Promise<LaunchTarget> {
  if (!(await isDesktopRuntime())) return null;
  return desktopInvoke<LaunchTarget>('read_launch_target');
}

export async function listenLocalOpened(
  onTarget: (target: Exclude<LaunchTarget, null>) => void,
  onError: (message: string) => void,
) {
  const { listen } = await import('@tauri-apps/api/event');
  const stopErrors = await listen<string>('local-open-error', event => onError(event.payload));
  try {
    const stopOpened = await listen<Exclude<LaunchTarget, null>>('local-opened', event => onTarget(event.payload));
    return () => { stopOpened(); stopErrors(); };
  } catch (reason) {
    stopErrors();
    throw reason;
  }
}
