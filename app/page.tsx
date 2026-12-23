'use client';

import { initialDocument } from '@/lib/localized-content';
import { maxSharedTextBytes } from '@/lib/collaboration-limits';
import { documentLineEndings, normalizeDocumentText, serializeDocument } from '@/lib/document-line-endings';
import { minimalDocumentChanges } from '@/lib/document-changes';
import { t, uiMessage } from '@/lib/i18n';
import { desktopHost, localHostRunning, subscribeLocalHost } from '@/lib/desktop-host';
import { leavingChoices } from '@/lib/leaving-document';
import { useLocale } from '@/lib/use-locale';
import { useTheme } from '@/lib/use-theme';

import CodeMirror, { type ReactCodeMirrorRef } from '@uiw/react-codemirror';
import { applyMarkdownEdit, inlineCommand, baseEditorExtensions, editorTheme, searchLocale } from '@/lib/markdown-editor-commands';
import { lineMarkdownEdit, type MarkdownLineStyle } from '@/lib/markdown-editing';
import { Prec } from '@codemirror/state';
import { openSearchPanel } from '@codemirror/search';
import { EditorView, keymap, type ViewUpdate } from '@codemirror/view';
import { undo, redo, indentMore, isolateHistory } from '@codemirror/commands';
import { findCodeBlock, formatCode, UnsupportedCodeLanguageError } from '@/lib/code-blocks';
import { Check, FileDown, FilePlus2, FileText, Folder, FolderOpen, LogIn, RefreshCw, Sparkles, Users, Workflow, X } from 'lucide-react';
import { lazy, Suspense, useCallback, useDeferredValue, useEffect, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore, type MouseEvent } from 'react';
import AssistantPanel from '@/components/AssistantPanel';
import AiContextPanel from '@/components/AiContextPanel';
import { useAiProjectContext } from '@/lib/use-ai-project-context';
import { useAiConversation } from '@/lib/use-ai-conversation';
import { useDocumentQuestions } from '@/lib/use-document-questions';
import ConfirmDialog, { type ConfirmationRequest } from '@/components/ConfirmDialog';
import SaveChangesDialog, { type SaveChoice } from '@/components/SaveChangesDialog';
import DiffModal from '@/components/DiffModal';
import MarkdownPreview from '@/components/MarkdownPreview';
import HeaderMenu from '@/components/HeaderMenu';
import MarkdownFormattingToolbar from '@/components/MarkdownFormattingToolbar';
import SplitDivider from '@/components/SplitDivider';
import TopBar, { type ViewMode } from '@/components/TopBar';
import DocumentOutline from '@/components/DocumentOutline';
import FileTree from '@/components/FileTree';
import type { OutlineHeading } from '@/lib/document-outline';
import MermaidWorkbench from '@/components/MermaidWorkbench';
import SettingsModal, { type SettingsTab } from '@/components/SettingsModal';
import { isDesktopRuntime, streamAi } from '@/lib/ai-client';
import { createAiPrompts } from '@/lib/ai-writing-prompts';
import { applyTextEdits } from '@/lib/ai-text-edits';
import { liftImagesForAi } from '@/lib/ai-image-data';
import { mergeAiContextDocuments, type AiContextDocument } from '@/lib/ai-context';
import { onModelProfileChange, loadModelProfiles, saveModelProfiles, selectModelProfile, modelConfigStorage, type ModelConfigStorage } from '@/lib/model-config';
import { activeModelProfile, emptyModelConfig, emptyModelProfiles, type ModelProfiles } from '@/lib/model-profiles';
import ModelSwitcher from '@/components/ModelSwitcher';
import { parseMermaid } from '@/lib/mermaid-runtime';
import { mermaidSafetyError } from '@/lib/mermaid-workbench';
import { anchoredScrollTop } from '@/lib/scroll-sync';
import { markdownScrollTarget } from '@/lib/markdown-scroll';
import { clipboardImageFiles, imageMarkdown, MAX_PASTED_IMAGE_BYTES } from '@/lib/image-paste';
import {
  ACTION_LABELS,
  countDocumentCharacters,
  createMermaidDocumentEdit,
  findMermaidTarget,
  safeDocumentName,
  stripCodeFence,
  type AssistAction,
  type MermaidTarget,
  type Proposal,
  type SelectionRange,
} from '@/lib/editor';
import {
  pickLocalMarkdown,
  pickAiContextFiles,
  pickMarkdownFolder,
  listenLocalOpened,
  readLaunchTarget,
  readLocalMarkdown,
  refreshMarkdownFolder,
  saveLocalMarkdown,
  savePastedImage,
  type LocalDocument,
  type LocalFileEntry,
  type LocalWorkspace,
} from '@/lib/local-desktop';
import { includeSavedFile } from '@/lib/local-workspace';
import { shortcut } from '@/lib/shortcuts';

const CollaborationFlow = lazy(() => import('@/components/CollaborationFlow'));

function restoredViewMode(): ViewMode {
  try {
    const saved = window.localStorage.getItem('prosemap.viewMode');
    return saved === 'editor' || saved === 'preview' ? saved : 'split';
  } catch { return 'split'; }
}

const SIDEBAR_STORAGE_KEY = 'prosemap.sidebarOpen';

// Narrower than this, the sidebar lies over the text instead of beside it (see globals.css).
const sidebarCovers = () => window.matchMedia('(max-width: 820px)');

/** Open where there is room for it, until someone chooses. An outline left open before there was a sidebar counts as a choice. */
function restoredSidebar(): boolean {
  if (sidebarCovers().matches) return false;
  try {
    const saved = window.localStorage.getItem(SIDEBAR_STORAGE_KEY);
    if (saved !== null) return saved === 'true';
    if (window.localStorage.getItem('prosemap.outlineOpen') === 'true') return true;
  } catch { /* The width decides. */ }
  return window.innerWidth >= 1100;
}

// Layout changes rewrap prose and can reset WebKit's scroll box. Use the
// document line between the two visible block anchors, including inside tables.
function previewPosition(preview: HTMLElement, lines: number, restoreLine?: number) {
  const origin = preview.scrollTop - preview.getBoundingClientRect().top;
  const reading = restoreLine === undefined;
  const anchors = Array.from(preview.querySelectorAll<HTMLElement>('[data-source-line]'), node => {
    const line = Number(node.dataset.sourceLine) - 1, top = origin + node.getBoundingClientRect().top;
    return reading ? { source: top, target: line } : { source: line, target: top };
  });
  const height = preview.scrollHeight - preview.clientHeight, lastLine = Math.max(1, lines - 1);
  return reading ? anchoredScrollTop(preview.scrollTop, height, lastLine, anchors)
    : anchoredScrollTop(restoreLine, lastLine, height, anchors);
}

type MermaidWorkbenchSession = {
  id: number;
  documentRevision: number;
  sourceDocument: string;
  insertAt: number;
  target: NonNullable<MermaidTarget> | null;
};

type ReplaceableDocument = Omit<LocalDocument, 'path'> & { path: string | null };

// Either a yes-or-no question, or what to do with the edits of the document named here.
type Question = { request: ConfirmationRequest } | { unsaved: string; note: string };
type ActiveConfirmation = { id: number; question: Question };

type EditorSnapshot = {
  document: string;
  anchor: number;
  head: number;
};

type EditorSelection = {
  anchor: number;
  head: number;
};

// The shared extensions bring their own gutters.
const editorBasicSetup = { lineNumbers: false, foldGutter: false };

function normalizeMermaidStream(value: string): string {
  return value
    .replace(/^\s*```(?:mermaid)?\s*\r?\n?/i, '')
    .replace(/\r?\n?```\s*$/i, '')
    .trimStart();
}

async function validateMermaidSource(source: string) {
  const safetyError = mermaidSafetyError(source);
  if (safetyError) throw new Error(t(safetyError));
  try {
    await parseMermaid(source);
  } catch {
    throw new Error(t("AI 返回的 Mermaid 语法未通过校验，请重试或简化要求"));
  }
}

export default function AppEntry() {
  const [initialInvitation] = useState(() => location.hash.startsWith('#session/') ? location.href : null);
  useEffect(() => {
    // Pasting a second same-origin invitation navigates just the fragment.
    // A full navigation also runs the current draft's normal unload protection.
    function followInvite(event: HashChangeEvent) {
      if ([event.oldURL, event.newURL].some(url => new URL(url).hash.startsWith('#session/'))) location.reload();
    }
    window.addEventListener('hashchange', followInvite);
    return () => window.removeEventListener('hashchange', followInvite);
  }, []);
  return initialInvitation ? <Suspense fallback={null}><CollaborationFlow invitation={initialInvitation}
    onClose={() => location.replace(location.pathname)}/></Suspense> : <Home/>;
}

function Home() {
  const locale = useLocale();
  const theme = useTheme();
  const documentSessionRef = useRef(0);
  const documentSession = documentSessionRef.current;
  const [content, setContent] = useState(initialDocument);
  const [rawDocument, setRawDocument] = useState(initialDocument);
  // Defer content together with its document identity. A replaced document must
  // not expose the previous document's diagram actions while its preview lags.
  const previewSnapshot = useMemo(() => ({ content, session: documentSession }), [content, documentSession]);
  const deferredPreview = useDeferredValue(previewSnapshot);
  const previewContent = deferredPreview.content;
  const [documentName, setDocumentName] = useState(t("ProseMap 入门"));
  const [selection, setSelection] = useState<SelectionRange>({ from: 0, to: 0, text: '' });
  const [cursorLine, setCursorLine] = useState(1);
  const [workspaceView, setViewMode] = useState<ViewMode>(restoredViewMode);
  const [focusMode, setFocusMode] = useState(false);
  const focusToggleRef = useRef<HTMLButtonElement>(null);
  const focusReadingRef = useRef<number | null>(null);
  const leavingFocusRef = useRef(false);
  const viewMode = focusMode && workspaceView === 'split' ? 'editor' : workspaceView;
  const [assistantOpen, setAssistantOpen] = useState(false);
  const [focusAssistantOpen, setFocusAssistantOpen] = useState(false);
  const assistantVisible = focusMode ? focusAssistantOpen : assistantOpen;
  const [assistantMode, setAssistantMode] = useState<'edit' | 'ask'>('edit');
  const assistantOpener = useRef<HTMLElement | null>(null);
  const questions = useDocumentQuestions();
  const resetQuestions = questions.reset;
  const [assistantAction, setAssistantAction] = useState<AssistAction>('custom');
  const [assistantInstructionDrafts, setAssistantInstructionDrafts] = useState<Partial<Record<AssistAction, string>>>({});
  // Edits follow the selection until someone asks for the whole document; a new selection leads again.
  const [wholeDocument, setWholeDocument] = useState(false);
  const [mermaidWorkbench, setMermaidWorkbench] = useState<MermaidWorkbenchSession | null>(null);
  const [previewHeading, setPreviewHeading] = useState<{ line: number }>();
  const [roomInBackground, setRoomInBackground] = useState(false);
  const hostRunning = useSyncExternalStore(subscribeLocalHost, localHostRunning);
  useEffect(() => {
    if (!hostRunning) return;
    const timer = window.setInterval(() => { void desktopHost({ action: 'status' }).catch(() => {}); }, 5000);
    return () => window.clearInterval(timer);
  }, [hostRunning]);
  const [sharingDraft, setSharingDraft] = useState<{ title: string; markdown: string } | 'join' | null>(null);
  const sharedPendingRef = useRef(false);
  const sharedPending = useCallback((value: boolean) => { sharedPendingRef.current = value; }, []);
  const [settingsTab, setSettingsTab] = useState<SettingsTab | null>(null);
  const settingsOpen = settingsTab !== null;
  const [modelProfiles, setModelProfiles] = useState<ModelProfiles>(emptyModelProfiles);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [credentialStorage, setCredentialStorage] = useState<ModelConfigStorage>('memory');
  const [modelsLoadError, setModelsLoadError] = useState<string | null>(null);
  const [modelsLoadAttempt, setModelsLoadAttempt] = useState(0);
  const [modelsSaving, setModelsSaving] = useState(false);
  const modelsSavingRef = useRef(false);
  useEffect(() => onModelProfileChange(change => {
    configChangedRef.current = true;
    if ('settings' in change) { setModelProfiles(change.settings); setCredentialStorage(change.storage); }
    else setModelProfiles(previous => ({ ...previous, activeId: change.id }));
  }), []);
  const config = activeModelProfile(modelProfiles) ?? emptyModelConfig;
  const [proposal, setProposal] = useState<Proposal | null>(null);
  const [dragging, setDragging] = useState(false);
  const [localPath, setLocalPath] = useState<string | null>(null);
  const [localWorkspace, setLocalWorkspace] = useState<LocalWorkspace | null>(null);
  const [refreshingFiles, setRefreshingFiles] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(restoredSidebar);
  useEffect(() => {
    const query = sidebarCovers(), change = () => setSidebarOpen(restoredSidebar());
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  const [previewOutlineLine, setPreviewOutlineLine] = useState(1);
  const projectContext = useAiProjectContext();
  const resetProjectContext = projectContext.reset;
  const validateAttachmentCount = projectContext.validateAttachmentCount;
  const conversation = useAiConversation();
  const resetConversation = conversation.reset;
  const [aiContextDocuments, setAiContextDocuments] = useState<AiContextDocument[]>([]);
  const aiContextDocumentsRef = useRef<AiContextDocument[]>([]);
  const [isDirty, setIsDirty] = useState(false);
  const [isSaving, setIsSaving] = useState(false);
  const [toast, setToast] = useState<{ kind: 'success' | 'error' | 'info'; message: string } | null>(null);
  const [confirmation, setConfirmation] = useState<ActiveConfirmation | null>(null);
  const [editorView, setEditorView] = useState<EditorView | null>(null);
  const [readableCharacters, setReadableCharacters] = useState(0);
  const editorRef = useRef<ReactCodeMirrorRef>(null);
  const workbenchOpenSnapshotRef = useRef<EditorSnapshot | null>(null);
  const previewScrollRef = useRef<HTMLDivElement>(null);
  const syncPreviewFromEditorRef = useRef<(() => void) | null>(null);
  const previewReadingLineRef = useRef<number | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const toastTimerRef = useRef<number | null>(null);
  const proposalIdRef = useRef(0);
  const documentRevisionRef = useRef(0);
  const documentOpenRequestRef = useRef(0);
  const saveRequestIdRef = useRef(0);
  const workbenchSessionIdRef = useRef(0);
  const dirtyRef = useRef(false);
  const configChangedRef = useRef(false);
  const configLoadRef = useRef<Promise<[ModelProfiles | null, ModelConfigStorage]> | null>(null);
  const confirmationIdRef = useRef(0);
  const confirmationResolverRef = useRef<{ id: number; resolve: (choice: SaveChoice) => void } | null>(null);
  const closeConfirmationPendingRef = useRef(false);
  const activeWorkbenchSessionRef = useRef<number | null>(null);
  const workbenchPendingRef = useRef(false);
  const documentPathRef = useRef<string | null>(null);
  const savedContentRef = useRef<string | null>(null);
  const savePendingRef = useRef(false);
  // The save being written, and what leaving a document needs. Listeners that outlive a render read them here.
  const saveTaskRef = useRef<Promise<void>>(Promise.resolve());
  const currentDocumentRef = useRef<{ name: string; save: () => Promise<unknown> }>({ name: '', save: async () => {} });
  const imagePasteHandlerRef = useRef<((files: File[], view: EditorView) => void) | null>(null);
  const imagePasteQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingPastesRef = useRef(new Set<{ from: number; to: number; selected: string }>());

  const mermaidTarget = useMemo(() => findMermaidTarget(content, selection.from), [content, selection.from]);
  const configured = Boolean(config.apiKey && config.model);

  useEffect(() => {
    try { window.localStorage.setItem('prosemap.viewMode', workspaceView); } catch { /* Editing remains available if storage is disabled. */ }
  }, [workspaceView]);

  const changeFocus = useCallback((next: boolean) => {
    const preview = previewScrollRef.current, view = editorRef.current?.view;
    focusReadingRef.current = workspaceView === 'preview' && preview && view ? previewPosition(preview, view.state.doc.lines) : null;
    setFocusAssistantOpen(false);
    setFocusMode(next);
    leavingFocusRef.current = !next;
  }, [workspaceView]);

  useLayoutEffect(() => {
    // The centered column and assistant can change the width of an existing selection.
    if (viewMode !== 'preview') editorView?.requestMeasure();
  }, [editorView, viewMode, focusMode, assistantVisible]);

  useLayoutEffect(() => {
    const view = editorRef.current?.view, preview = previewScrollRef.current;
    if (focusMode) {
      if (viewMode === 'preview') preview?.focus({ preventScroll: true });
      else view?.focus();
    } else if (leavingFocusRef.current) {
      leavingFocusRef.current = false;
      focusToggleRef.current?.focus({ preventScroll: true });
    }
    const savedLine = focusReadingRef.current;
    focusReadingRef.current = null;
    if (savedLine !== null && view && preview) preview.scrollTop = previewPosition(preview, view.state.doc.lines, savedLine);
  }, [focusMode, viewMode]);

  useEffect(() => {
    if (!focusMode) return;

    function escapeFocus(event: KeyboardEvent) {
      // Search, IME and nested dialogs own their Escape before the workspace.
      if (event.key !== 'Escape' || event.defaultPrevented || event.isComposing || event.keyCode === 229 || event.repeat) return;
      if (document.querySelector('[aria-modal="true"], .editor-pane .cm-panel.cm-search')) return;
      event.preventDefault();
      if (focusAssistantOpen) {
        setFocusAssistantOpen(false);
        assistantOpener.current?.focus({ preventScroll: true });
        return;
      }
      changeFocus(false);
    }
    window.addEventListener('keydown', escapeFocus);
    return () => window.removeEventListener('keydown', escapeFocus);
  }, [focusMode, focusAssistantOpen, changeFocus]);

  const showToast = useCallback((kind: 'success' | 'error' | 'info', message: string) => {
    setToast({ kind, message });
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    toastTimerRef.current = window.setTimeout(() => setToast(null), kind === 'error' ? 8000 : 2800);
  }, []);

  const formatCurrentCodeBlock = useCallback(async () => {
    const view = editorRef.current?.view;
    if (!view) return;
    const document = view.state.doc;
    const block = findCodeBlock(document.toString(), view.state.selection.main.head);
    if (!block) { showToast('info', t("请将光标放入带有语言标记的顶层代码块中")); return; }
    try {
      const formatted = await formatCode(block.source, block.language);
      if (view.state.doc !== document || editorRef.current?.view !== view) {
        showToast('info', t("文档已变化，请重新格式化")); return;
      }
      view.dispatch({ changes: { from: block.from, to: block.to, insert: formatted }, selection: { anchor: block.from }, userEvent: 'input.format', annotations: isolateHistory.of('full') });
      view.focus();
      showToast('success', t("{0} 代码已格式化，可撤销", block.language.toUpperCase()));
    } catch (error) {
      if (view.state.doc !== document || editorRef.current?.view !== view) {
        showToast('info', t("文档已变化，请重新格式化")); return;
      }
      showToast('error', error instanceof UnsupportedCodeLanguageError
        ? t("暂不支持 {0} 自动格式化；仍可使用缩进和语法高亮。", error.language)
        : error instanceof Error ? t("格式化失败：{0}", error.message.split(/\r?\n/, 1)[0]) : t("格式化失败，请检查代码语法"));
    }
  }, [showToast]);
  const editorExtensions = useMemo(() => [...baseEditorExtensions, documentLineEndings(rawDocument), Prec.high(EditorView.domEventHandlers({
    keydown(event, view) {
      if (!view.hasFocus || event.altKey || !event.shiftKey || !(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'm') return false;
      // A shifted lowercase key can otherwise match CodeMirror's unshifted
      // Ctrl-m tab-focus command before its Mod-Shift-m binding is considered.
      event.preventDefault();
      setFocusMode(false);
      setAssistantMode('edit');
      setAssistantAction('mermaid');
      setAssistantOpen(true);
      return true;
    },
  })), EditorView.domEventHandlers({
    paste(event, view) {
      if (!event.clipboardData) return false;
      const files = clipboardImageFiles(event.clipboardData);
      if (!files.length) return false;
      event.preventDefault();
      imagePasteHandlerRef.current?.(files, view);
      return true;
    },
  }), searchLocale(locale), editorTheme(theme), keymap.of([
    { key: 'Mod-Shift-f', run: () => { void formatCurrentCodeBlock(); return true; } },
  ])], [formatCurrentCodeBlock, locale, rawDocument, theme]);

  const replaceAiContextDocuments = useCallback((documents: AiContextDocument[]) => {
    aiContextDocumentsRef.current = documents;
    setAiContextDocuments(documents);
  }, []);

  const addAiContextFiles = useCallback(async () => {
    const session = documentSessionRef.current;
    try {
      const picked = await pickAiContextFiles();
      if (session !== documentSessionRef.current || !picked.length) return;
      // Validate the complete batch against the latest list before committing it.
      const merged = mergeAiContextDocuments(aiContextDocumentsRef.current, picked);
      validateAttachmentCount(merged.length);
      replaceAiContextDocuments(merged);
      showToast('success', t("上下文资料已更新"));
    } catch (reason) {
      if (session !== documentSessionRef.current) return;
      showToast('error', typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("无法读取上下文文件"));
    }
  }, [validateAttachmentCount, replaceAiContextDocuments, showToast]);

  const removeAiContextFile = useCallback((path: string) => {
    replaceAiContextDocuments(aiContextDocumentsRef.current.filter((document) => document.path !== path));
  }, [replaceAiContextDocuments]);

  const updateDirtyState = useCallback((dirty: boolean) => {
    dirtyRef.current = dirty;
    setIsDirty(dirty);
  }, []);

  const handleEditorChange = useCallback((value: string) => {
    documentRevisionRef.current += 1;
    setContent(value);
    updateDirtyState(true);
  }, [updateDirtyState]);
  // Each opened document gets a new editor. Counting its text there and on edits
  // reuses the counts of unchanged lines.
  const handleEditorCreated = useCallback((view: EditorView) => {
    setEditorView(view);
    setReadableCharacters(countDocumentCharacters(view.state.doc));
  }, []);
  const handleEditorUpdate = useCallback((update: ViewUpdate) => {
    if (!update.selectionSet && !update.docChanged) return;
    if (update.docChanged) {
      setReadableCharacters(countDocumentCharacters(update.state.doc));
      for (const paste of pendingPastesRef.current) {
        const collapsed = paste.from === paste.to;
        paste.from = update.changes.mapPos(paste.from, 1);
        paste.to = collapsed ? paste.from : update.changes.mapPos(paste.to, -1);
      }
    }
    const main = update.state.selection.main;
    setSelection({ from: main.from, to: main.to, text: update.state.sliceDoc(main.from, main.to) });
    setCursorLine(update.state.doc.lineAt(main.head).number);
    if (update.selectionSet) setWholeDocument(false);
  }, []);

  const ask = useCallback((question: Question) => new Promise<SaveChoice>((resolve) => {
    const id = ++confirmationIdRef.current;
    const previous = confirmationResolverRef.current;
    confirmationResolverRef.current = { id, resolve };
    setConfirmation({ id, question });
    previous?.resolve('cancel');
  }), []);
  const askConfirmation = useCallback(async (request: ConfirmationRequest) => await ask({ request }) !== 'cancel', [ask]);

  const answerQuestion = useCallback((id: number, choice: SaveChoice) => {
    const pending = confirmationResolverRef.current;
    if (!pending || pending.id !== id) return;
    confirmationResolverRef.current = null;
    setConfirmation((current) => current?.id === id ? null : current);
    pending.resolve(choice);
  }, []);

  const handleWorkbenchPendingChanges = useCallback((sessionId: number, pending: boolean) => {
    if (activeWorkbenchSessionRef.current !== sessionId) return;
    workbenchPendingRef.current = pending;
  }, []);

  /** Asks what to do with unsaved work, and does it. True once nothing is left that leaving would lose by accident. */
  const resolveUnsaved = useCallback(async (leaving: 'new' | 'open' | 'close'): Promise<boolean> => {
    const closing = leaving === 'close';
    const risk = { document: dirtyRef.current, diagram: workbenchPendingRef.current, shared: closing && sharedPendingRef.current };
    const hosting = closing && localHostRunning() ? t('退出将停止本机协作服务并断开所有来宾。已保存的房间可在下次开房时恢复。') : '';
    const choices = leavingChoices(risk, '__TAURI_INTERNALS__' in window);
    if (choices === 'leave' && !hosting) return true;
    if (choices === 'save') {
      const choice = await ask({ unsaved: currentDocumentRef.current.name || t('未命名文档'), note: hosting });
      if (choice !== 'save') return choice === 'discard';
      // An earlier save may still be writing. Afterwards, save what it did not include.
      await saveTaskRef.current;
      if (dirtyRef.current) await currentDocumentRef.current.save();
      return !dirtyRef.current && !workbenchPendingRef.current;
    }
    if (closing) {
      const lost = risk.shared ? t("共享正文或附件尚未同步。关闭窗口将放弃待同步的内容和本机未保存的草稿。")
        : risk.document && risk.diagram ? t("当前文档和图表草稿都有尚未保存的修改。关闭后，这些修改将无法恢复。")
          : risk.diagram ? t("当前图表草稿尚未应用到文档。关闭后，这些修改将无法恢复。") : '';
      return askConfirmation({
        title: t("关闭 ProseMap？"),
        message: [lost, hosting].filter(Boolean).join(' '),
        confirmLabel: t(lost ? "放弃并关闭" : "关闭 ProseMap"),
        cancelLabel: t("继续编辑"),
        destructive: true,
      });
    }
    return askConfirmation({
      title: t("放弃未保存的修改？"),
      message: leaving === 'new'
        ? t("新建文档会丢弃当前未保存的修改。若要保留，请先保存当前文档。")
        : !risk.diagram ? t("当前文档的修改尚未保存。继续打开其他文档后，这些修改将无法恢复。")
          : risk.document ? t("当前文档和图表草稿都有尚未保存的修改。继续打开其他文档后，这些修改将无法恢复。")
            : t("当前图表草稿尚未应用到文档。继续打开其他文档后，这份草稿将无法恢复。"),
      confirmLabel: leaving === 'new' ? t("放弃并新建") : t("放弃并打开"),
      cancelLabel: t("继续编辑"),
      destructive: true,
    });
  }, [ask, askConfirmation]);

  useEffect(() => {
    let active = true;
    configLoadRef.current ??= Promise.all([loadModelProfiles(), modelConfigStorage()]);
    void configLoadRef.current
      .then(([saved, storage]) => {
        if (active && !configChangedRef.current) {
          setModelsLoadError(null);
          setCredentialStorage(storage);
          if (saved) setModelProfiles(saved);
        }
      })
      .catch((reason: unknown) => {
        if (active) {
          const message = typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("无法读取已保存的模型配置");
          setModelsLoadError(message);
          showToast('error', uiMessage(message));
        }
      }).finally(() => { if (active) setModelsLoading(false); });
    return () => { active = false; };
  }, [modelsLoadAttempt, showToast]);

  async function switchModel(id: string) {
    if (modelsLoading || modelsSavingRef.current || id === modelProfiles.activeId || !modelProfiles.profiles.some((profile) => profile.id === id)) return;
    modelsSavingRef.current = true;
    setModelsSaving(true);
    const next = { ...modelProfiles, activeId: id };
    try {
      await selectModelProfile(id);
      configChangedRef.current = true;
      setModelProfiles(next);
      showToast('success', t('已切换到 {0}', activeModelProfile(next)!.name));
    } catch (reason) {
      showToast('error', typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t('模型配置保存失败'));
    } finally {
      modelsSavingRef.current = false;
      setModelsSaving(false);
    }
  }

  const modelSwitcher = <ModelSwitcher settings={modelProfiles} disabled={modelsLoading || modelsSaving || settingsOpen} onSelect={(id) => void switchModel(id)} onManage={() => setSettingsTab('models')} />;

  const applyLocalDocument = useCallback((document: ReplaceableDocument, announcement: string | false = t("已打开 {0}", document.name)) => {
    setPreviewHeading(undefined);
    abortRef.current?.abort();
    abortRef.current = null;
    proposalIdRef.current += 1;
    documentSessionRef.current += 1;
    documentRevisionRef.current += 1;
    setProposal(null);
    setRawDocument(document.content);
    setContent(normalizeDocumentText(document.content));
    setDocumentName(safeDocumentName(document.name));
    setLocalPath(document.path);
    documentPathRef.current = document.path;
    savedContentRef.current = document.path ? document.content : null;
    replaceAiContextDocuments([]);
    resetProjectContext();
    resetConversation();
    resetQuestions();
    setAssistantInstructionDrafts({});
    setSelection({ from: 0, to: 0, text: '' });
    setCursorLine(1);
    updateDirtyState(false);
    activeWorkbenchSessionRef.current = null;
    workbenchPendingRef.current = false;
    setMermaidWorkbench(null);
    if (announcement) showToast('success', announcement);
  }, [replaceAiContextDocuments, resetProjectContext, resetConversation, resetQuestions, showToast, updateDirtyState]);

  const commitDocumentReplacement = useCallback(async (
    requestId: number,
    document: ReplaceableDocument | 'new',
    announcement?: string | false,
  ) => {
    if (requestId !== documentOpenRequestRef.current) return false;
    const unsaved = dirtyRef.current;
    if (!(await resolveUnsaved(document === 'new' ? 'new' : 'open'))) return false;
    if (requestId !== documentOpenRequestRef.current) return false;
    // Saved to the very file being opened: it is open already, and what was read before the save is older.
    if (unsaved && !dirtyRef.current && document !== 'new' && document.path === documentPathRef.current) return true;
    if (document === 'new') {
      applyLocalDocument({ path: null, name: t('未命名文档'), content: '' }, t('已新建空白文档'));
      // In narrow windows the side panels cover the writing surface.
      if (sidebarCovers().matches) {
        setSidebarOpen(false);
        setAssistantOpen(false);
        setFocusAssistantOpen(false);
      }
      returnToDocument();
    } else {
      applyLocalDocument(document, announcement);
    }
    return true;
  }, [applyLocalDocument, resolveUnsaved]);

  const newDocument = useCallback(() => {
    void commitDocumentReplacement(++documentOpenRequestRef.current, 'new');
  }, [commitDocumentReplacement]);

  const openFile = useCallback(async () => {
    const requestId = ++documentOpenRequestRef.current;
    try {
      const document = await pickLocalMarkdown();
      if (document) await commitDocumentReplacement(requestId, document);
    } catch (reason) {
      showToast('error', typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("文件打开失败，请重试"));
    }
  }, [commitDocumentReplacement, showToast]);

  const saveDocument = useCallback(async (saveAs = false) => {
    if (savePendingRef.current) return;
    savePendingRef.current = true;
    let finished = () => {};
    saveTaskRef.current = new Promise(resolve => { finished = resolve; });
    setIsSaving(true);
    const requestId = ++saveRequestIdRef.current;
    const documentSession = documentSessionRef.current;
    const documentRevision = documentRevisionRef.current;
    const path = saveAs ? null : localPath;
    const suggestedName = `${safeDocumentName(documentName.trim() || t('未命名文档'))}.md`;
    try {
      const state = editorRef.current?.view?.state;
      const snapshot = state ? serializeDocument(state)
        : content === normalizeDocumentText(rawDocument) ? rawDocument : content;
      const saved = await saveLocalMarkdown({
        path, suggestedName, content: snapshot,
        expectedContent: path ? savedContentRef.current : null,
        pickerContext: path ? null : localPath ?? localWorkspace?.root ?? null,
      });
      if (!saved) return;
      if (
        requestId !== saveRequestIdRef.current
        || documentSession !== documentSessionRef.current
      ) return;
      setLocalPath(saved.path);
      documentPathRef.current = saved.path;
      savedContentRef.current = saved.content;
      setDocumentName(safeDocumentName(saved.name));
      setLocalWorkspace(workspace => includeSavedFile(workspace, saved));
      const savedLatestRevision = documentRevision === documentRevisionRef.current;
      if (savedLatestRevision) updateDirtyState(false);
      showToast(
        savedLatestRevision ? 'success' : 'info',
        savedLatestRevision
          ? !saveAs && localPath ? t("文件已保存") : t("已保存为 {0}", saved.name)
          : t("已保存到 {0}，保存期间产生的新修改仍待保存", saved.name),
      );
      return saved;
    } catch (reason) {
      if (
        requestId !== saveRequestIdRef.current
        || documentSession !== documentSessionRef.current
      ) return;
      showToast('error', uiMessage(typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("文件保存失败，请重试")));
    } finally {
      savePendingRef.current = false;
      setIsSaving(false);
      finished();
    }
  }, [content, documentName, localPath, localWorkspace?.root, rawDocument, showToast, updateDirtyState]);
  useLayoutEffect(() => { currentDocumentRef.current = { name: documentName.trim(), save: () => saveDocument() }; }, [documentName, saveDocument]);

  const reloadDocument = useCallback(async () => {
    const path = documentPathRef.current;
    if (!path || savePendingRef.current) return;
    const session = documentSessionRef.current;
    const requestId = ++documentOpenRequestRef.current;
    if ((dirtyRef.current || workbenchPendingRef.current) && !(await askConfirmation({
      title: t("重新载入磁盘内容？"),
      message: t("当前未保存的文档修改和图表草稿将被丢弃。你也可以取消后先另存为，保留两份内容。"),
      confirmLabel: t("放弃修改并重新载入"),
      cancelLabel: t("继续编辑"),
      destructive: true,
    }))) return;
    const revision = documentRevisionRef.current;
    const workbenchSession = activeWorkbenchSessionRef.current;
    // Save As can change the current path without starting a new editing session.
    const current = () => requestId === documentOpenRequestRef.current
      && session === documentSessionRef.current && path === documentPathRef.current;
    if (!current()) return;
    try {
      const document = await readLocalMarkdown(path);
      if (!current()) return;
      if (revision !== documentRevisionRef.current || workbenchSession !== activeWorkbenchSessionRef.current || savePendingRef.current) {
        showToast('info', t("载入期间文档已变化，请重新载入"));
        return;
      }
      applyLocalDocument(document, t("已重新载入 {0}", document.name));
    } catch (reason) {
      if (current()) showToast('error', uiMessage(typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("文件读取失败，请重试")));
    }
  }, [applyLocalDocument, askConfirmation, showToast]);

  useEffect(() => { documentPathRef.current = localPath; }, [localPath]);
  useEffect(() => {
    imagePasteHandlerRef.current = (files, view) => {
      const session = documentSessionRef.current;
      const { from, to } = view.state.selection.main;
      const paste = { from, to, selected: view.state.sliceDoc(from, to) };
      pendingPastesRef.current.add(paste);
      const run = async () => {
        const current = () => session === documentSessionRef.current && editorRef.current?.view === view;
        try {
          if (!current()) return;
          if (!('__TAURI_INTERNALS__' in window)) throw new Error(t("请在桌面应用中粘贴图片，以保存到文档的 images 文件夹。"));
          if (files.length > 10 || files.some((file) => !file.size || file.size > MAX_PASTED_IMAGE_BYTES)) {
            throw new Error(t("每次最多粘贴 10 张图片，每张不超过 20 MB。"));
          }
          let path = documentPathRef.current;
          if (!path) {
            showToast('info', t("请先保存文档，图片将放入同目录的 images 文件夹。"));
            path = (await saveDocument())?.path ?? null;
          }
          if (!path || !current()) return;
          const locationUnchanged = () => current() && documentPathRef.current === path
            && paste.to >= paste.from && view.state.sliceDoc(paste.from, paste.to) === paste.selected;
          if (!locationUnchanged()) throw new Error(t("粘贴位置或文档已变化，请重新粘贴图片。"));
          showToast('info', t("正在保存图片…"));
          const references: string[] = [];
          let failure: unknown;
          for (const file of files) {
            if (!locationUnchanged()) break;
            try {
              const saved = await savePastedImage(path, file, locationUnchanged);
              references.push(imageMarkdown(saved.relativePath, file.name || 'image'));
            } catch (error) { failure = error; break; }
          }
          if (!locationUnchanged()) throw new Error(references.length
            ? t("文档已变化；已保存的图片保留在 images 中，请重新插入引用。")
            : t("粘贴位置或文档已变化，请重新粘贴图片。"));
          if (references.length) {
            const insert = references.join('\n');
            pendingPastesRef.current.delete(paste);
            view.dispatch({ changes: { from: paste.from, to: paste.to, insert }, selection: { anchor: paste.from + insert.length }, scrollIntoView: true, userEvent: 'input.paste', annotations: isolateHistory.of('full') });
            view.focus();
            showToast('success', t("已插入 {0} 张图片，保存在 images 文件夹", references.length));
          }
          if (failure) throw failure;
        } catch (error) {
          if (current()) showToast('error', uiMessage(error instanceof Error ? error.message : String(error)));
        } finally { pendingPastesRef.current.delete(paste); }
      };
      imagePasteQueueRef.current = imagePasteQueueRef.current.then(run, run);
    };
  }, [saveDocument, showToast]);

  // With the commit, not after it: the next key press already sees a file just saved or opened.
  useLayoutEffect(() => {
    function guardNativeEditorInput(event: Event) {
      const view = editorRef.current?.view;
      const active = document.activeElement;
      if (!view || !(event.target instanceof Node) || !view.contentDOM.contains(event.target)) return;
      const history = event instanceof InputEvent
        && (event.inputType === 'historyUndo' || event.inputType === 'historyRedo');
      // WKWebView may send native editing commands to the last contenteditable
      // selection even after it is hidden. Keep preview history available,
      // but never let a paste, cut, or other text input edit the hidden view.
      if (viewMode === 'preview' && !history) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      if (!history || view.contentDOM.contains(active)) return;
      // Browser undo can target the previously edited contenteditable even
      // while an unrelated input (with no local history) owns focus.
      if (active?.closest('input, textarea, select, [contenteditable="true"]')
        || document.querySelector('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]')) {
        event.preventDefault();
        event.stopPropagation();
      }
    }
    function handleShortcut(event: KeyboardEvent) {
      if (event.defaultPrevented || event.altKey) return;
      const command = event.metaKey || event.ctrlKey;
      if (!command) return;
      const key = event.key.toLowerCase();
      const dialogs = Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'));
      const workbenchOnly = dialogs.length === 1
        && dialogs[0].classList.contains('mermaid-workbench')
        && !dialogs[0].closest('[inert]');
      if (!dialogs.length && (key === 'z' || (key === 'y' && !event.metaKey && !event.shiftKey))) {
        const target = event.target instanceof Element ? event.target : null;
        // Text fields own their native history. With focus in the preview or
        // on a toolbar, route document history to the retained editor view.
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        const view = editorRef.current?.view;
        if (view) {
          event.preventDefault();
          (event.shiftKey || key === 'y' ? redo : undo)(view);
        }
        return;
      }
      if (key === 's' || ((key === 'o' || key === 'n') && !event.shiftKey)) {
        event.preventDefault();
        // Only ordinary Save can run behind the diagram workbench.
        if (dialogs.length && !(workbenchOnly && key === 's' && !event.shiftKey)) return;
        if (event.isComposing || event.keyCode === 229 || event.repeat) return;
        if (key === 'n') newDocument();
        else if (key === 's') void saveDocument(event.shiftKey);
        else void openFile();
        return;
      }
      if (!dialogs.length && event.shiftKey && key === 'm') {
        const target = event.target instanceof Element ? event.target : null;
        if (target?.closest('input, textarea, select, [contenteditable="true"]')) return;
        event.preventDefault();
        setFocusMode(false);
        setAssistantMode('edit');
        setAssistantAction('mermaid');
        setAssistantOpen(true);
      }
    }
    window.addEventListener('beforeinput', guardNativeEditorInput, true);
    window.addEventListener('paste', guardNativeEditorInput, true);
    window.addEventListener('cut', guardNativeEditorInput, true);
    window.addEventListener('keydown', handleShortcut);
    return () => {
      window.removeEventListener('beforeinput', guardNativeEditorInput, true);
      window.removeEventListener('paste', guardNativeEditorInput, true);
      window.removeEventListener('cut', guardNativeEditorInput, true);
      window.removeEventListener('keydown', handleShortcut);
    };
  }, [newDocument, openFile, saveDocument, viewMode]);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      const desktop = await isDesktopRuntime();
      if (!active) return;
      if (!desktop) return;

      try {
        const launchRequestId = ++documentOpenRequestRef.current;
        unlisten = await listenLocalOpened((target) => {
          if (!active) return;
          if (target.kind === 'file') {
            const requestId = ++documentOpenRequestRef.current;
            void commitDocumentReplacement(requestId, target.document);
          } else {
            setLocalWorkspace(target.workspace);
            setSidebarOpen(true);
            showToast('success', t("已打开文件夹 {0}", target.workspace.name));
          }
        }, (message) => {
          if (active) showToast('error', uiMessage(message));
        });
        if (!active) { unlisten(); return; }
        const target = await readLaunchTarget();
        if (!active || !target) return;
        if (target.kind === 'file') {
          await commitDocumentReplacement(launchRequestId, target.document, false);
        } else {
          setLocalWorkspace(target.workspace);
          setSidebarOpen(true);
        }
      } catch (reason) {
        if (active) showToast('error', uiMessage(typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("无法读取启动文件")));
      }
    })();
    return () => { active = false; unlisten?.(); };
  }, [commitDocumentReplacement, showToast]);

  useEffect(() => () => {
    abortRef.current?.abort();
    if (toastTimerRef.current) window.clearTimeout(toastTimerRef.current);
    confirmationResolverRef.current?.resolve('cancel');
    confirmationResolverRef.current = null;
  }, []);

  useEffect(() => {
    let active = true;
    let listening = false;
    function warnBeforeClose(event: BeforeUnloadEvent) {
      if (!dirtyRef.current && !workbenchPendingRef.current && !sharedPendingRef.current) return;
      event.preventDefault();
      event.returnValue = '';
    }
    void isDesktopRuntime().then((desktop) => {
      if (!active || desktop) return;
      window.addEventListener('beforeunload', warnBeforeClose);
      listening = true;
    });
    return () => {
      active = false;
      if (listening) window.removeEventListener('beforeunload', warnBeforeClose);
    };
  }, []);

  useEffect(() => {
    let active = true;
    let unlisten: (() => void) | undefined;
    void (async () => {
      if (!(await isDesktopRuntime()) || !active) return;
      const { getCurrentWindow } = await import('@tauri-apps/api/window');
      const currentWindow = getCurrentWindow();
      void desktopHost({ action: 'status' }).catch(() => {});
      const stopListening = await currentWindow.onCloseRequested(async (event) => {
        if (!dirtyRef.current && !workbenchPendingRef.current && !sharedPendingRef.current && !localHostRunning()) return;
        event.preventDefault();
        if (closeConfirmationPendingRef.current) return;
        closeConfirmationPendingRef.current = true;
        try {
          if (await resolveUnsaved('close')) await currentWindow.destroy();
        } catch (reason) {
          if (active) showToast('error', reason instanceof Error ? reason.message : t("无法关闭应用，请先保存文档后重试"));
        } finally {
          closeConfirmationPendingRef.current = false;
        }
      });
      if (!active) stopListening();
      else unlisten = stopListening;
    })().catch((reason: unknown) => {
      console.error(t("无法初始化窗口关闭保护"), reason);
      if (active) showToast('error', t("窗口关闭保护初始化失败，请先保存文档再退出"));
    });
    return () => { active = false; unlisten?.(); };
  }, [resolveUnsaved, showToast]);

  useEffect(() => {
    if (viewMode !== 'split') {
      syncPreviewFromEditorRef.current = null;
      return;
    }

    const editorScroller = editorView?.scrollDOM;
    const previewScroller = previewScrollRef.current;
    if (!editorScroller || !previewScroller) return;

    let animationFrame: number | null = null;
    let pendingSync: { source: HTMLElement; target: HTMLElement } | null = null;
    let suppressedScroll: { element: HTMLElement; expectedTop: number } | null = null;
    // The pane someone scrolls leads for a moment. The other one can still move by itself
    // afterwards, as lines drawn for the first time turn out taller than estimated. That
    // must bring it back in line, not pull the first pane away.
    let lead: { pane: HTMLElement; until: number } | null = null;
    const leading = () => lead && performance.now() < lead.until ? lead.pane : null;
    const takeLead = (pane: HTMLElement) => { lead = { pane, until: performance.now() + 150 }; };

    function isVisibleScroller(element: HTMLElement) {
      return element.clientHeight > 0
        && element.clientWidth > 0
        && element.getClientRects().length > 0;
    }

    function flushSync() {
      animationFrame = null;
      let request = pendingSync;
      pendingSync = null;
      if (!request || !isVisibleScroller(request.source) || !isVisibleScroller(request.target)) return;

      if (!editorView || !editorScroller || !previewScroller) return;
      if (previewReadingLineRef.current !== null) {
        previewScroller.scrollTop = previewPosition(previewScroller, editorView.state.doc.lines, previewReadingLineRef.current);
        previewReadingLineRef.current = null;
        request = { source: previewScroller, target: editorScroller };
      }
      const nextTop = markdownScrollTarget(editorView, previewScroller, request.source === editorScroller);
      if (Math.abs(request.target.scrollTop - nextTop) <= 1) return;

      suppressedScroll = { element: request.target, expectedTop: nextTop };
      request.target.scrollTop = nextTop;
      suppressedScroll.expectedTop = request.target.scrollTop;
    }

    function scheduleSync(source: HTMLElement, target: HTMLElement) {
      pendingSync = { source, target };
      if (animationFrame === null) animationFrame = window.requestAnimationFrame(flushSync);
    }

    function handleScroll(source: HTMLElement, target: HTMLElement) {
      if (suppressedScroll?.element === source) {
        if (Math.abs(source.scrollTop - suppressedScroll.expectedTop) <= 1) {
          suppressedScroll = null;
          return;
        }
        suppressedScroll = null;
      }
      if (leading() === target) { scheduleSync(target, source); return; }
      takeLead(source);
      scheduleSync(source, target);
    }

    const handleEditorScroll = () => handleScroll(editorScroller, previewScroller);
    const handlePreviewScroll = () => handleScroll(previewScroller, editorScroller);
    const syncPreviewFromEditor = () => leading() === previewScroller ? scheduleSync(previewScroller, editorScroller) : scheduleSync(editorScroller, previewScroller);
    // Someone turning to the other pane takes the lead with them at once.
    const inputs = ['wheel', 'pointerdown', 'touchstart', 'keydown'] as const;
    const leadFromEditor = () => takeLead(editorScroller), leadFromPreview = () => takeLead(previewScroller);
    for (const type of inputs) {
      editorScroller.addEventListener(type, leadFromEditor, { capture: true, passive: true });
      previewScroller.addEventListener(type, leadFromPreview, { capture: true, passive: true });
    }

    editorScroller.addEventListener('scroll', handleEditorScroll, { passive: true });
    previewScroller.addEventListener('scroll', handlePreviewScroll, { passive: true });
    syncPreviewFromEditorRef.current = syncPreviewFromEditor;
    syncPreviewFromEditor();
    // Images and Mermaid render asynchronously, independently of previewContent.
    const resizeObserver = new ResizeObserver(syncPreviewFromEditor);
    const article = previewScroller.querySelector('article');
    if (article) resizeObserver.observe(article);

    return () => {
      editorScroller.removeEventListener('scroll', handleEditorScroll);
      previewScroller.removeEventListener('scroll', handlePreviewScroll);
      for (const type of inputs) {
        editorScroller.removeEventListener(type, leadFromEditor, { capture: true });
        previewScroller.removeEventListener(type, leadFromPreview, { capture: true });
      }
      resizeObserver.disconnect();
      if (animationFrame !== null) window.cancelAnimationFrame(animationFrame);
      if (syncPreviewFromEditorRef.current === syncPreviewFromEditor) {
        syncPreviewFromEditorRef.current = null;
      }
    };
  }, [editorView, viewMode]);

  useEffect(() => {
    if (viewMode !== 'split') return;
    const animationFrame = window.requestAnimationFrame(() => syncPreviewFromEditorRef.current?.());
    return () => window.cancelAnimationFrame(animationFrame);
  }, [previewContent, viewMode]);

  // Reading in preview mode has no editor selection; track its visible heading.
  useEffect(() => {
    const preview = previewScrollRef.current;
    if (!sidebarOpen || viewMode !== 'preview' || !preview) return;
    let frame: number | null = null;
    const update = () => {
      frame = null;
      const top = preview.getBoundingClientRect().top + 32;
      let line = 1;
      for (const heading of preview.querySelectorAll<HTMLElement>('[data-heading-line]')) {
        if (!heading.getClientRects().length) continue;
        if (heading.getBoundingClientRect().top > top) break;
        line = Number(heading.dataset.headingLine);
      }
      setPreviewOutlineLine(line);
    };
    const onScroll = () => { if (frame === null) frame = window.requestAnimationFrame(update); };
    preview.addEventListener('scroll', onScroll, { passive: true });
    update();
    return () => { preview.removeEventListener('scroll', onScroll); if (frame !== null) window.cancelAnimationFrame(frame); };
  }, [sidebarOpen, viewMode, previewContent]);

  function navigateToHeading(heading: OutlineHeading) {
    const view = editorRef.current?.view;
    // A deferred outline must never move the caret using a different document.
    if (!view || view.state.doc.toString() !== previewContent) return;
    if (viewMode === 'preview') setPreviewHeading({ line: heading.line });
    const line = view.state.doc.line(heading.line);
    view.dispatch({ selection: { anchor: line.from },
      ...(viewMode !== 'preview' ? { effects: EditorView.scrollIntoView(line.from, { y: 'start', yMargin: 20 }) } : {}) });
    const preview = previewScrollRef.current;
    const target = preview?.querySelector<HTMLElement>(`[id="${CSS.escape(heading.id)}"]`);
    if (target && preview) {
      // A heading can live inside an HTML details block.
      for (let parent = target.parentElement; parent && parent !== preview; parent = parent.parentElement) {
        if (parent instanceof HTMLDetailsElement) parent.open = true;
      }
      if (viewMode === 'preview') {
        preview.scrollTop += target.getBoundingClientRect().top - preview.getBoundingClientRect().top - 20;
        setPreviewOutlineLine(heading.line);
      }
    }
    // Keep keyboard focus in the outline so successive headings are reachable.
  }

  function changeViewMode(nextMode: ViewMode) {
    const preview = previewScrollRef.current;
    if (viewMode === 'preview' && nextMode === 'split' && preview && editorView) {
      previewReadingLineRef.current = previewPosition(preview, editorView.state.doc.lines);
    } else {
      previewReadingLineRef.current = null;
    }
    setViewMode(nextMode);
  }

  function chooseView(nextMode: ViewMode, event: MouseEvent<HTMLButtonElement>) {
    // A pointer return from reading resumes writing at the retained selection.
    // Keyboard and assistive activation keep focus on the control.
    const resume = nextMode === 'editor' && viewMode === 'preview' && event.detail > 0;
    event.currentTarget.focus({ preventScroll: true });
    changeViewMode(nextMode);
    if (resume) returnToDocument();
  }

  function toggleSidebar() {
    setSidebarOpen(!sidebarOpen);
    if (sidebarCovers().matches) return;
    try { window.localStorage.setItem(SIDEBAR_STORAGE_KEY, String(!sidebarOpen)); }
    catch { /* The choice lasts for this session. */ }
  }

  function readEditorSnapshot(): EditorSnapshot {
    const view = editorRef.current?.view;
    if (!view) {
      return { document: content, anchor: selection.from, head: selection.to };
    }
    const main = view.state.selection.main;
    return {
      document: view.state.doc.toString(),
      anchor: main.anchor,
      head: main.head,
    };
  }

  function replaceRange(
    from: number,
    to: number,
    replacement: string,
    selectInside = false,
    restoredSelection?: EditorSelection,
  ) {
    replacement = normalizeDocumentText(replacement);
    const defaultAnchor = selectInside ? from : from + replacement.length;
    const defaultHead = selectInside ? from + replacement.length : defaultAnchor;
    const anchor = restoredSelection?.anchor ?? defaultAnchor;
    const head = restoredSelection?.head ?? defaultHead;
    const view = editorRef.current?.view;

    if (view && view.state.doc.toString() === content) {
      const changes = minimalDocumentChanges(content.slice(from, to), replacement, from);
      if (!changes) {
        showToast('error', t('改动过大，无法安全定位修改范围。请缩小修改范围后重试。'));
        return false;
      }
      view.dispatch({
        changes,
        selection: { anchor, head },
        effects: EditorView.scrollIntoView(head, { y: 'center' }),
        annotations: isolateHistory.of('full'),
      });
      view.focus();
      return true;
    }

    showToast('info', t('编辑器正在更新，请稍后重试。'));
    return false;
  }

  function formatSelection(before: string, after = before, placeholder = t("文字")) {
    const view = editorRef.current?.view;
    if (view) inlineCommand(before, after, placeholder)(view);
  }

  function formatLines(style: MarkdownLineStyle) {
    const view = editorRef.current?.view;
    if (!view) return;
    const { anchor, head } = view.state.selection.main;
    applyMarkdownEdit(view, lineMarkdownEdit(view.state.doc.toString(), anchor, head, style, t("文字")));
  }

  function indentSelection(command: typeof indentMore) {
    const view = editorRef.current?.view;
    if (!view) return;
    // Each toolbar press is one undo step, even when clicked in quick succession.
    view.dispatch({ annotations: isolateHistory.of('full') });
    command(view);
    view.dispatch({ annotations: isolateHistory.of('full') });
    view.focus();
  }

  function editorAction(action: (view: EditorView) => boolean) {
    const view = editorRef.current?.view;
    if (view) { action(view); view.focus(); }
  }

  function insertBlock(block: string) {
    const prefix = selection.from > 0 && content[selection.from - 1] !== '\n' ? '\n\n' : '';
    const suffix = selection.to < content.length && content[selection.to] !== '\n' ? '\n\n' : '\n';
    replaceRange(selection.from, selection.to, `${prefix}${block}${suffix}`, true);
  }

  async function loadFile(file: File) {
    if (!/\.(md|markdown|txt)$/i.test(file.name)) {
      showToast('error', t("请选择 .md、.markdown 或 .txt 文件"));
      return;
    }
    if (file.size > maxSharedTextBytes) {
      showToast('error', t("导入的 Markdown 文件不能超过 10 MiB。"));
      return;
    }
    const requestId = ++documentOpenRequestRef.current;
    try {
      const text = await file.text();
      await commitDocumentReplacement(
        requestId,
        { path: null, name: file.name, content: text },
        t("已导入 {0}", file.name),
      );
    } catch {
      showToast('error', t("文件读取失败，请重试"));
    }
  }

  async function openFolder() {
    try {
      const workspace = await pickMarkdownFolder();
      if (!workspace) return;
      setLocalWorkspace(workspace);
      setSidebarOpen(true);
      showToast('success', t("已打开文件夹 {0}", workspace.name));
    } catch (reason) {
      showToast('error', typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("文件夹打开失败，请重试"));
    }
  }

  async function refreshFiles() {
    const root = localWorkspace?.root;
    if (!root || refreshingFiles) return;
    setRefreshingFiles(true);
    try {
      const refreshed = await refreshMarkdownFolder(root);
      // Another folder may have been opened meanwhile.
      setLocalWorkspace(current => current?.root === root ? refreshed : current);
    } catch (reason) {
      showToast('error', uiMessage(typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t('无法刷新文件夹')));
    } finally {
      setRefreshingFiles(false);
    }
  }

  async function openWorkspaceFile(entry: LocalFileEntry) {
    const requestId = ++documentOpenRequestRef.current;
    // Reselecting the current file still supersedes an earlier pending open.
    if (entry.path === localPath) return;
    try {
      const document = await readLocalMarkdown(entry.path);
      await commitDocumentReplacement(requestId, document);
    } catch (reason) {
      showToast('error', typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("文件读取失败，请重试"));
    }
  }

  function closeAssistant() {
    if (focusMode) setFocusAssistantOpen(false);
    else setAssistantOpen(false);
    if (assistantOpener.current?.isConnected) assistantOpener.current.focus({ preventScroll: true });
  }

  function askDocument(question: string) {
    if (!configured || !question.trim()) return;
    const { document, anchor, head } = readEditorSnapshot();
    void questions.ask({
      question, config, selectionOnly: questions.useSelection,
      source: questions.useSelection ? document.slice(Math.min(anchor, head), Math.max(anchor, head)) : document,
      getReferences: () => projectContext.resolve(aiContextDocumentsRef.current),
    });
  }

  function returnToDocument() {
    setViewMode((current) => current === 'preview' ? 'editor' : current);
    window.requestAnimationFrame(() => editorRef.current?.view?.focus());
  }

  const resumeWriting = useCallback(() => editorRef.current?.view?.focus(), []);

  function captureWorkbenchInsertion() {
    workbenchOpenSnapshotRef.current = readEditorSnapshot();
  }

  function openMermaidWorkbench() {
    // Capture on pointer-down, before blur/selection updates caused by toolbar
    // focus. Keyboard activation reads the current CodeMirror selection.
    const captured = workbenchOpenSnapshotRef.current;
    workbenchOpenSnapshotRef.current = null;
    const current = readEditorSnapshot();
    const snapshot = captured?.document === current.document ? captured : current;
    openMermaidTarget(findMermaidTarget(snapshot.document, snapshot.head), snapshot);
  }

  function openMermaidTarget(target: MermaidTarget, editorSnapshot = readEditorSnapshot()) {
    setAssistantOpen(false);
    const id = ++workbenchSessionIdRef.current;
    activeWorkbenchSessionRef.current = id;
    workbenchPendingRef.current = false;
    setMermaidWorkbench({
      id,
      documentRevision: documentRevisionRef.current,
      sourceDocument: editorSnapshot.document,
      insertAt: target?.from ?? editorSnapshot.head,
      target,
    });
  }

  const openMermaidTargetRef = useRef(openMermaidTarget);
  useEffect(() => { openMermaidTargetRef.current = openMermaidTarget; });
  const editPreviewMermaid = useCallback((target: NonNullable<MermaidTarget>) => {
    const document = editorRef.current?.view?.state.doc.toString();
    if (document !== undefined && document.slice(target.from, target.to) !== target.fenced) {
      showToast('info', t("预览正在更新，请稍后再打开图表"));
      return;
    }
    openMermaidTargetRef.current(target);
  }, [showToast]);

  function closeMermaidWorkbench(sessionId: number) {
    if (activeWorkbenchSessionRef.current === sessionId) {
      activeWorkbenchSessionRef.current = null;
      workbenchPendingRef.current = false;
    }
    setMermaidWorkbench((current) => current?.id === sessionId ? null : current);
  }

  function applyMermaidWorkbench(sessionId: number, source: string) {
    if (!mermaidWorkbench || mermaidWorkbench.id !== sessionId) return;
    const currentDocument = editorRef.current?.view?.state.doc.toString() ?? content;
    if (
      documentRevisionRef.current !== mermaidWorkbench.documentRevision
      || currentDocument !== mermaidWorkbench.sourceDocument
    ) {
      showToast('error', t("文档已发生变化，请重新打开图表工作台"));
      return;
    }
    const edit = createMermaidDocumentEdit(
      mermaidWorkbench.sourceDocument,
      source,
      mermaidWorkbench.target,
      mermaidWorkbench.insertAt,
    );
    if (!replaceRange(
      edit.from,
      edit.to,
      edit.replacement,
      false,
      { anchor: edit.diagramFrom, head: edit.diagramFrom },
    )) return;
    closeMermaidWorkbench(sessionId);
    showToast('success', mermaidWorkbench.target ? t("图表已更新") : t("图表已插入文档"));
  }

  async function runAssistant(instruction: string) {
    if (!configured) {
      setSettingsTab('models');
      return;
    }

    const isMermaid = assistantAction === 'mermaid';
    const useSelection = selection.from !== selection.to && !wholeDocument;
    const target = isMermaid
      ? mermaidTarget
        ? { from: mermaidTarget.from, to: mermaidTarget.to, original: mermaidTarget.source, displayedOriginal: mermaidTarget.fenced }
        : { from: selection.from, to: selection.from, original: '', displayedOriginal: '' }
      : useSelection
        ? { from: selection.from, to: selection.to, original: content.slice(selection.from, selection.to), displayedOriginal: content.slice(selection.from, selection.to) }
        : { from: 0, to: content.length, original: content, displayedOriginal: content };

    const images = liftImagesForAi(target.original);
    if (images.text.length > 100_000) {
      showToast('error', t("AI 单次处理内容不能超过 10 万字符，请先选择较小范围"));
      return;
    }

    const id = ++proposalIdRef.current;
    const initial: Proposal = {
      id,
      action: assistantAction,
      title: ACTION_LABELS[assistantAction],
      original: target.displayedOriginal,
      modified: assistantAction === 'custom' ? target.original : '',
      reasoning: '',
      sourceDocument: content,
      documentRevision: documentRevisionRef.current,
      from: target.from,
      to: target.to,
      status: 'streaming',
    };
    setProposal(initial);
    setAssistantOpen(false);
    setFocusAssistantOpen(false);
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    let streamed = '';

    try {
      const references = await projectContext.resolve(aiContextDocumentsRef.current);
      if (controller.signal.aborted || proposalIdRef.current !== id) return;
      const prompts = createAiPrompts(assistantAction, images.text, instruction, !isMermaid && useSelection, references);
      prompts.system += '\n历史输出可能尚未应用或已被人工修改。以最新用户消息中的文档和处理范围为准，并延续历史中仍适用的要求。';
      const history = await conversation.prepare(
        config,
        Math.max(0, 140_000 - prompts.system.length - prompts.prompt.length),
        controller.signal,
        progress => setProposal(current => current?.id === id ? { ...current, phase: 'compressing', compressionProgress: progress } : current),
        () => proposalIdRef.current === id && documentRevisionRef.current === initial.documentRevision,
      );
      if (controller.signal.aborted || proposalIdRef.current !== id) return;
      if (documentRevisionRef.current !== initial.documentRevision) throw new Error(t('文档已发生变化，请重新生成建议'));
      setProposal(current => current?.id === id ? { ...current, phase: 'generating' } : current);
      setProposal(current => current?.id === id ? { ...current, requestContext: { omittedTurns: history.omittedTurns, includedReferenceCharacters: prompts.context.includedCharacters, omittedReferenceCharacters: prompts.context.omittedCharacters } } : current);
      await streamAi(
        {
          provider: config.provider,
          baseUrl: config.baseUrl,
          model: config.model,
          apiKey: config.apiKey,
          system: prompts.system,
          prompt: prompts.prompt,
          history: history.messages,
          temperature: assistantAction === 'continue' ? 0.65 : 0.3,
          maxTokens: 4096,
        },
        {
          onContentDelta: (chunk) => {
            if (controller.signal.aborted || proposalIdRef.current !== id) return;
            streamed += chunk;
            // A partial edit list is not a document. Keep the original preview
            // until the entire response and every anchor have been validated.
            if (assistantAction === 'custom') return;
            const modified = isMermaid
              ? `\`\`\`mermaid\n${normalizeMermaidStream(streamed)}\n\`\`\``
              : images.restore(streamed, { partial: true });
            setProposal((current) => current?.id === id ? { ...current, modified } : current);
          },
          onReasoningDelta: (chunk) => {
            if (controller.signal.aborted || proposalIdRef.current !== id) return;
            setProposal((current) => current?.id === id ? { ...current, reasoning: current.reasoning + chunk } : current);
          },
        },
        controller.signal,
      );

      const mermaidSource = isMermaid ? stripCodeFence(streamed) : '';
      if (!streamed.trim() || (isMermaid && !mermaidSource)) throw new Error(t("模型返回了空内容"));
      const finalText = isMermaid ? `\`\`\`mermaid\n${mermaidSource}\n\`\`\``
        : images.restore(assistantAction === 'custom' ? applyTextEdits(images.text, streamed) : streamed);
      if (isMermaid) await validateMermaidSource(mermaidSource);
      if (controller.signal.aborted || proposalIdRef.current !== id) return;
      if (documentRevisionRef.current !== initial.documentRevision) throw new Error(t('文档已发生变化，请重新生成建议'));
      const inserted = isMermaid && !mermaidTarget ? `\n\n${finalText}\n` : finalText;
      setProposal((current) => current?.id === id ? { ...current, modified: inserted, status: 'ready' } : current);
      conversation.append({ id: String(id), instruction: assistantAction === 'custom' ? instruction : `${t(ACTION_LABELS[assistantAction])}${instruction ? ': ' + instruction : ''}`, output: liftImagesForAi(finalText).text || t('（此建议将清空处理范围内的文字）'), status: 'proposed' });
    } catch (reason) {
      if (controller.signal.aborted) return;
      const message = typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("生成失败，请检查模型配置");
      setProposal((current) => current?.id === id ? { ...current, status: 'error', error: message } : current);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
    }
  }

  function stopGeneration() {
    abortRef.current?.abort();
    abortRef.current = null;
    setProposal((current) => current ? { ...current, status: 'error', error: t("生成已停止，文档没有被修改。") } : null);
  }

  function rejectProposal() {
    abortRef.current?.abort();
    abortRef.current = null;
    if (proposal) conversation.updateStatus(String(proposal.id), 'discarded');
    setProposal(null);
    if (proposal?.status !== 'ready' || proposal.original !== proposal.modified) showToast('info', t("已拒绝建议，原文保持不变"));
  }

  function acceptProposal() {
    if (!proposal || proposal.status !== 'ready') return;
    if (content !== proposal.sourceDocument || documentRevisionRef.current !== proposal.documentRevision) {
      conversation.updateStatus(String(proposal.id), 'discarded');
      setProposal(null);
      showToast('error', t("文档已发生变化，请重新生成建议"));
      return;
    }
    if (!replaceRange(proposal.from, proposal.to, proposal.modified)) return;
    conversation.updateStatus(String(proposal.id), 'applied');
    setProposal(null);
    showToast('success', t("已接受修改"));
  }

  const assistantToggle = <button type="button" className={`workspace-assistant-toggle${assistantVisible ? ' active' : ''}`}
    aria-label={t('AI 文字助手')} aria-expanded={assistantVisible} aria-controls="writing-assistant"
    onClick={event => {
      assistantOpener.current = event.currentTarget;
      if (focusMode) setFocusAssistantOpen(open => !open);
      else setAssistantOpen(open => !open);
      if (!assistantVisible) requestAnimationFrame(() => document.querySelector<HTMLElement>('#writing-assistant :is(textarea, .configure-callout)')?.focus({ preventScroll: true }));
    }}><Sparkles size={15} aria-hidden="true" /><span className="wide-label">{t('AI 助手')}</span><span className="compact-label">AI</span></button>;

  const share = roomInBackground ? <button type="button" className="header-button share-return" aria-label={t('返回共享文档')} title={t('返回共享文档')} onClick={() => setRoomInBackground(false)}><Users size={16} aria-hidden="true" /><span>{t('返回共享文档')}</span></button>
    : <HeaderMenu className="share-menu" label={t(hostRunning ? '本机开房中' : '共享')} icon={<Users size={16} aria-hidden="true" />} items={[
      { id: 'share', label: t(hostRunning ? '管理本机协作服务' : '共享此文档'), icon: <Users size={15} aria-hidden="true" />,
        onSelect: () => setSharingDraft({ title: safeDocumentName(documentName), markdown: editorRef.current?.view?.state.doc.toString() ?? content }) },
      { id: 'join', label: t('加入共享文档'), icon: <LogIn size={15} aria-hidden="true" />, onSelect: () => setSharingDraft('join') },
    ]} />;

  const diagramAction = mermaidTarget ? t('编辑当前图表') : t('新建图表');

  return (<>
    <main
      className={`app-shell view-${viewMode}${focusMode ? ' focus-mode' : ''}`}
      onDragEnter={(event) => { event.preventDefault(); setDragging(true); }}
      onDragOver={(event) => event.preventDefault()}
      onDragLeave={(event) => { if (event.currentTarget === event.target) setDragging(false); }}
      onDrop={(event) => { event.preventDefault(); setDragging(false); const file = event.dataTransfer.files[0]; if (file) void loadFile(file); }}
    >
      <TopBar name={documentName} onNameChange={setDocumentName} path={localPath} dirty={isDirty} saving={isSaving}
        onSave={() => void saveDocument()} onSaved={resumeWriting}
        fileItems={[
          { id: 'new-document', label: t('新建文档'), icon: <FilePlus2 size={15} aria-hidden="true" />, shortcut: shortcut('Mod+N'), onSelect: newDocument },
          { id: 'open-file', label: t('打开文件'), icon: <FolderOpen size={15} aria-hidden="true" />, shortcut: shortcut('Mod+O'), onSelect: () => void openFile() },
          { id: 'open-folder', label: t('打开文件夹'), icon: <Folder size={15} aria-hidden="true" />, onSelect: () => void openFolder() },
          { id: 'save-as', label: t('另存为'), icon: <FileDown size={15} aria-hidden="true" />, shortcut: shortcut('Mod+Shift+S'), disabled: isSaving, onSelect: () => void saveDocument(true) },
          ...(localPath ? [{ id: 'reload', label: t('重新载入'), icon: <RefreshCw size={15} aria-hidden="true" />, title: t('重新读取磁盘文件；未保存的修改会先确认'), onSelect: () => void reloadDocument() }] : []),
        ]}
        view={viewMode} onViewChange={chooseView}
        focusMode={focusMode} onFocusChange={changeFocus} focusToggle={focusToggleRef}
        sidebarOpen={sidebarOpen} onSidebarToggle={toggleSidebar}
        share={share} assistant={assistantToggle} onSettings={() => setSettingsTab(configured ? 'general' : 'models')} />

      <section className={`workspace ${assistantVisible ? 'with-assistant' : ''}`}>
        {sidebarOpen && <div id="sidebar" className="sidebar">
          <FileTree key={localWorkspace?.root ?? 'empty'} workspace={localWorkspace} activePath={localPath} refreshing={refreshingFiles}
            onNewDocument={newDocument} onOpen={entry => void openWorkspaceFile(entry)} onChooseFolder={() => void openFolder()} onRefresh={() => void refreshFiles()} />
          <DocumentOutline key={documentSessionRef.current} markdown={previewContent}
            activeLine={viewMode === 'preview' ? previewOutlineLine : cursorLine} onNavigate={navigateToHeading} />
        </div>}

        <div className="panes">
          <section className="editor-pane">
            <MarkdownFormattingToolbar history={forward => editorAction(forward ? redo : undo)} search={() => { const view = editorRef.current?.view; if (view) openSearchPanel(view); }}
              formatLines={formatLines} formatSelection={formatSelection} indentSelection={indentSelection} insertBlock={insertBlock} formatCurrentCodeBlock={formatCurrentCodeBlock}
              diagram={<button type="button" className="format-diagram" aria-label={diagramAction} title={diagramAction}
                onPointerDown={captureWorkbenchInsertion} onPointerCancel={() => { workbenchOpenSnapshotRef.current = null; }} onKeyDown={() => { workbenchOpenSnapshotRef.current = null; }}
                onClick={() => openMermaidWorkbench()}><Workflow size={15} aria-hidden="true" /><span>{t('图表')}</span></button>} />
            <div className="editor-surface">
              <CodeMirror
                key={documentSessionRef.current}
                ref={editorRef}
                onCreateEditor={handleEditorCreated}
                value={content}
                height="100%"
                extensions={editorExtensions}
                basicSetup={editorBasicSetup}
                onChange={handleEditorChange}
                onUpdate={handleEditorUpdate}
                theme="none"
                aria-label={t("Markdown 编辑器")}
              />
            </div>
            <p className="statusbar">{t('第 {0} 行 · {1} 字', cursorLine, readableCharacters.toLocaleString(locale))}</p>
          </section>

          {viewMode === 'split' && <SplitDivider />}

          <section className="preview-pane">
            <div ref={previewScrollRef} className="preview-scroll" role="region" aria-label={t('可视化预览')} tabIndex={focusMode && viewMode === 'preview' ? 0 : undefined}><MarkdownPreview key={JSON.stringify([documentSessionRef.current, localPath])} markdown={previewContent} documentPath={localPath} revealHeading={previewHeading} onEditMermaid={deferredPreview.session === documentSession ? editPreviewMermaid : undefined} /></div>
          </section>
        </div>

        {(assistantOpen || assistantVisible) ? (
          <AssistantPanel
            mode={assistantMode} onModeChange={setAssistantMode} questions={questions} onAsk={askDocument}
            action={assistantAction}
            instruction={assistantInstructionDrafts[assistantAction] ?? ''}
            config={config}
            modelSwitcher={modelSwitcher}
            selectionLength={selection.text.length}
            wholeDocument={wholeDocument}
            onWholeDocumentChange={setWholeDocument}
            hasMermaidTarget={Boolean(mermaidTarget)}
            referenceCount={aiContextDocuments.length + projectContext.paths.length}
            references={<AiContextPanel documents={aiContextDocuments} project={projectContext} onPickFiles={() => void addAiContextFiles()} onRemoveFile={removeAiContextFile} />}
            conversation={conversation}
            onActionChange={setAssistantAction}
            onInstructionChange={(instruction) => setAssistantInstructionDrafts((current) => ({ ...current, [assistantAction]: instruction }))}
            onOpenSettings={() => setSettingsTab('models')}
            onRun={runAssistant}
            onClose={closeAssistant}
          />
        ) : null}
      </section>

      {dragging ? <div className="drop-overlay"><span><FileDown size={28} /></span><strong>{t("松开即可导入 Markdown")}</strong><p>{t("支持 .md、.markdown 与 .txt，最大 10 MiB")}</p></div> : null}
      {mermaidWorkbench ? (
        <MermaidWorkbench
          key={mermaidWorkbench.id}
          sessionId={mermaidWorkbench.id}
          config={config}
          modelSwitcher={modelSwitcher}
          contextDocuments={aiContextDocuments}
          contextPanel={<AiContextPanel documents={aiContextDocuments} project={projectContext} onPickFiles={() => void addAiContextFiles()} onRemoveFile={removeAiContextFile} />}
          resolveContextDocuments={() => projectContext.resolve(aiContextDocumentsRef.current)}
          initialSource={mermaidWorkbench.target?.source}
          inactive={settingsOpen}
          mode={mermaidWorkbench.target ? 'edit' : 'create'}
          onApply={(source) => applyMermaidWorkbench(mermaidWorkbench.id, source)}
          onClose={() => closeMermaidWorkbench(mermaidWorkbench.id)}
          onOpenSettings={() => setSettingsTab('models')}
          onPickContext={() => void addAiContextFiles()}
          onRemoveContext={removeAiContextFile}
          onPendingChangesChange={handleWorkbenchPendingChanges}
          onRequestConfirmation={askConfirmation}
          interactionSuspended={Boolean(confirmation)}
        />
      ) : null}
      {settingsTab ? (
        <SettingsModal
          settings={modelProfiles}
          initialTab={settingsTab}
          models={modelsLoading || modelsSaving || modelsLoadError ? {
            error: modelsLoadError,
            onRetry: () => {
              configLoadRef.current = null;
              setModelsLoadError(null);
              setModelsLoading(true);
              setModelsLoadAttempt(attempt => attempt + 1);
            },
          } : undefined}
          storage={credentialStorage}
          onClose={() => setSettingsTab(null)}
          onSave={async (next) => {
            try {
              const storage = await saveModelProfiles(next);
              configChangedRef.current = true;
              setModelProfiles(next);
              setSettingsTab(null);
              showToast(
                storage === 'memory' ? 'info' : 'success',
                storage === 'system'
                  ? t("模型配置已加密保存到系统安全凭据库")
                  : t("配置仅保留在本次会话，退出后需重新填写"),
              );
            } catch (reason) {
              showToast('error', typeof reason === 'string' ? reason : reason instanceof Error ? reason.message : t("模型配置保存失败"));
            }
          }}
        />
      ) : null}
      {proposal ? <DiffModal key={proposal.id} proposal={proposal} onAccept={acceptProposal} onReject={rejectProposal} onStop={stopGeneration} onContinue={() => { setProposal(null); if (focusMode) setFocusAssistantOpen(true); else setAssistantOpen(true); setAssistantInstructionDrafts(current => ({ ...current, [assistantAction]: '' })); }} /> : null}
      {confirmation && ('unsaved' in confirmation.question
        ? <SaveChangesDialog key={confirmation.id} name={confirmation.question.unsaved} note={confirmation.question.note} onChoose={choice => answerQuestion(confirmation.id, choice)} />
        : <ConfirmDialog
          {...confirmation.question.request}
          onConfirm={() => answerQuestion(confirmation.id, 'discard')}
          onCancel={() => answerQuestion(confirmation.id, 'cancel')}
        />)}
      {toast ? <div className={`toast ${toast.kind}`} role="status">{toast.kind === 'success' ? <Check size={15} /> : toast.kind === 'error' ? <X size={15} /> : <FileText size={15} />}{uiMessage(toast.message)}</div> : null}
    </main>
    {sharingDraft && <Suspense fallback={null}><CollaborationFlow current={sharingDraft === 'join' ? undefined : sharingDraft}
      background={roomInBackground} onLocalWorkspace={pick => { setRoomInBackground(true); if (pick) void openFile(); }}
      onPending={sharedPending} onClose={() => { setSharingDraft(null); setRoomInBackground(false); }}/></Suspense>}
  </>);
}
