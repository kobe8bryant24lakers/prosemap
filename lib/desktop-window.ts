import { isApplePlatform } from './shortcuts';
import type { ThemeChoice } from './theme';

const inDesktopApp = () => '__TAURI_INTERNALS__' in globalThis;
const currentWindow = async () => (await import('@tauri-apps/api/window')).getCurrentWindow();

/** On a Mac the window buttons sit inside the top bar (src-tauri/src/window_buttons.rs places them). */
export const hasOverlayTitleBar = () => inDesktopApp() && isApplePlatform();

/** Title bars and system dialogs follow the chosen theme too. Does nothing in a browser. */
export async function setNativeTheme(choice: ThemeChoice): Promise<void> {
  if (!inDesktopApp()) return;
  try {
    await (await currentWindow()).setTheme(choice === 'system' ? null : choice);
  } catch { /* The page already has its theme; only the window frame keeps the system's. */ }
}

/**
 * Marks the page while the window buttons cover its corner, so whatever fills the
 * window can keep clear of them. Full screen hides the buttons.
 */
export async function trackWindowButtons(): Promise<void> {
  if (!hasOverlayTitleBar()) return;
  const page = document.documentElement;
  page.toggleAttribute('data-window-buttons', true);
  // Dialogs cover the top bar. This strip above them still moves the window.
  const strip = document.createElement('div');
  strip.className = 'window-drag-strip';
  strip.setAttribute('data-tauri-drag-region', '');
  // Everything behind a dialog stops responding, except this.
  strip.setAttribute('data-above-dialogs', '');
  document.body.append(strip);
  try {
    const window = await currentWindow();
    const update = async () => { page.toggleAttribute('data-window-buttons', !await window.isFullscreen()); };
    await window.onResized(() => void update().catch(() => {}));
    await update();
  } catch { /* Without the window state, the space for the buttons stays. */ }
}
