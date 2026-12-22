import type { ThemeChoice } from './theme';

/** Title bars and system dialogs follow the chosen theme too. Does nothing in a browser. */
export async function setNativeTheme(choice: ThemeChoice): Promise<void> {
  if (!('__TAURI_INTERNALS__' in globalThis)) return;
  try {
    const { getCurrentWindow } = await import('@tauri-apps/api/window');
    await getCurrentWindow().setTheme(choice === 'system' ? null : choice);
  } catch { /* The page already has its theme; only the window frame keeps the system's. */ }
}
