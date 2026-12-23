'use client';

import { useEffect, useRef } from 'react';

const activeDialogs: HTMLElement[] = [];
// Portaled dialogs can unmount in either order. Restore a sibling only when
// the last dialog that made it inert has released it.
const inertSiblings = new WeakMap<HTMLElement, { owners: number; previous: string | null }>();
const focusableSelector = 'a[href], button, input, select, textarea, [contenteditable="true"], [tabindex]';

function available(element: HTMLElement) {
  return element.isConnected
    && !element.matches(':disabled')
    && !element.closest('[inert], [hidden], [aria-hidden="true"]')
    && element.getClientRects().length > 0;
}

/** Own focus only while this is the top dialog; preserve each ancestor's siblings. */
export function useModalFocus(
  onEscape: () => void,
  fallbackFocus?: () => HTMLElement | null,
  { captureEscape = true, preserveInitialFocus = false, active = true }: { captureEscape?: boolean; preserveInitialFocus?: boolean; active?: boolean } = {},
) {
  const dialogRef = useRef<HTMLElement>(null);
  // Capture before the opening render can make an underlying workbench inert.
  const openerRef = useRef<HTMLElement | null>(typeof document !== 'undefined' && document.activeElement instanceof HTMLElement ? document.activeElement : null);
  const callbacksRef = useRef({ onEscape, fallbackFocus, captureEscape, preserveInitialFocus });

  useEffect(() => {
    callbacksRef.current = { onEscape, fallbackFocus, captureEscape, preserveInitialFocus };
  }, [onEscape, fallbackFocus, captureEscape, preserveInitialFocus]);

  useEffect(() => {
    const mountedDialog = dialogRef.current;
    if (!mountedDialog || !active) return;
    const dialog: HTMLElement = mountedDialog;
    const opener = openerRef.current;
    const siblings: HTMLElement[] = [];
    let branch: HTMLElement = dialog;
    while (branch.parentElement) {
      for (const sibling of branch.parentElement.children) {
        // The strip that moves the window holds no controls and stays usable above a dialog.
        if (!(sibling instanceof HTMLElement) || sibling === branch || sibling.hasAttribute('data-above-dialogs')) continue;
        const entry = inertSiblings.get(sibling) ?? { owners: 0, previous: sibling.getAttribute('inert') };
        entry.owners++;
        inertSiblings.set(sibling, entry);
        siblings.push(sibling);
        sibling.setAttribute('inert', '');
      }
      branch = branch.parentElement;
      if (branch === document.body) break;
    }
    activeDialogs.push(dialog);

    const ownsFocus = () => activeDialogs.at(-1) === dialog && !dialog.closest('[inert]');
    const controls = () => Array.from(dialog.querySelectorAll<HTMLElement>(focusableSelector))
      .filter(element => element.tabIndex >= 0 && available(element));
    const focusFirst = () => (controls()[0] ?? dialog).focus({ preventScroll: true });
    const initialFocus = document.activeElement;
    if (!callbacksRef.current.preserveInitialFocus
      || !(initialFocus instanceof HTMLElement)
      || !dialog.contains(initialFocus)
      || !available(initialFocus)) focusFirst();

    function handleKeydown(event: KeyboardEvent) {
      if (!ownsFocus() || event.defaultPrevented) return;
      if (event.key === 'Escape' && callbacksRef.current.captureEscape) {
        event.preventDefault();
        event.stopImmediatePropagation();
        callbacksRef.current.onEscape();
        return;
      }
    }

    // WebKit can skip buttons in its native tab order. Move through the dialog's
    // controls explicitly, after editors have had a chance to consume Tab.
    function handleTab(event: KeyboardEvent) {
      if (!ownsFocus() || event.defaultPrevented || event.key !== 'Tab') return;
      const focusable = controls();
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const next = index < 0
        ? event.shiftKey ? focusable.at(-1) : focusable[0]
        : focusable[(index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length];
      event.preventDefault();
      // WebKit's native focus scroll can reveal only an input's caret, leaving
      // its border and text clipped by a fixed dialog footer. Reveal the whole
      // control after focusing without that browser-specific scroll.
      const target = next ?? dialog;
      target.focus({ preventScroll: true });
      target.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }

    function handleFocus(event: FocusEvent) {
      if (ownsFocus() && event.target instanceof Node && !dialog.contains(event.target)) focusFirst();
    }

    window.addEventListener('keydown', handleKeydown, true);
    window.addEventListener('keydown', handleTab);
    document.addEventListener('focusin', handleFocus);
    return () => {
      window.removeEventListener('keydown', handleKeydown, true);
      window.removeEventListener('keydown', handleTab);
      document.removeEventListener('focusin', handleFocus);
      const index = activeDialogs.lastIndexOf(dialog);
      if (index !== -1) activeDialogs.splice(index, 1);
      for (const sibling of siblings) {
        const entry = inertSiblings.get(sibling)!;
        if (--entry.owners > 0) continue;
        inertSiblings.delete(sibling);
        if (entry.previous === null) sibling.removeAttribute('inert');
        else sibling.setAttribute('inert', entry.previous);
      }
      const preferred = opener && opener !== document.body && available(opener) ? opener : callbacksRef.current.fallbackFocus?.();
      // An inline opener can unmount while a nested confirmation is visible.
      // Keep focus in the surviving modal instead of falling back to the editor behind it.
      const remainingDialog = activeDialogs.filter(available).at(-1)
        ?? Array.from(document.querySelectorAll<HTMLElement>('[role="dialog"][aria-modal="true"], [role="alertdialog"][aria-modal="true"]'))
          .filter(available).at(-1);
      const target = remainingDialog && (!preferred || !remainingDialog.contains(preferred))
        ? Array.from(remainingDialog.querySelectorAll<HTMLElement>(focusableSelector))
          .find(element => element.tabIndex >= 0 && available(element)) ?? remainingDialog
        : preferred;
      if (target && available(target)) target.focus({ preventScroll: true });
    };
  }, [active]);

  return dialogRef;
}
