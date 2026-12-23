/**
 * Marks the page while someone is using the mouse, and the stylesheet hides the keyboard's focus
 * ring. Engines guess when to show that ring, and the Mac app's guesses wrong for anything a script
 * focuses: it can appear right after a click, or stay away once the arrow keys take over.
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
