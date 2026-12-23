/**
 * Marks the page while someone is using the mouse, and the stylesheet hides the keyboard's focus
 * ring. The engine of the Mac app draws that ring around whatever a script focuses, even right
 * after a click.
 */
export function trackPointer(): void {
  const page = document.documentElement;
  window.addEventListener('pointerdown', () => page.toggleAttribute('data-pointer', true), true);
  window.addEventListener('keydown', event => {
    // Shortcuts and held modifiers go with the mouse as well.
    if (event.metaKey || event.ctrlKey || event.altKey || event.key === 'Shift') return;
    page.toggleAttribute('data-pointer', false);
  }, true);
}
