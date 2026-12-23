'use client';

import { useEffect, useId, useLayoutEffect, useRef, useState, type FocusEvent, type KeyboardEvent, type ReactNode } from 'react';
import { ChevronDown } from 'lucide-react';

export type HeaderMenuItem = {
  id: string;
  label: string;
  icon: ReactNode;
  shortcut?: string;
  title?: string;
  className?: string;
  disabled?: boolean;
  onSelect: () => void;
};

type Props = {
  label: string;
  icon?: ReactNode;
  className: string;
  items: HeaderMenuItem[];
  /** Which edge of the trigger the menu lines up with. */
  align?: 'start' | 'end';
  /** Shows the icon alone; the label stays as its name and tooltip. */
  iconOnly?: boolean;
  /** Something beside the trigger that opens the same menu, such as the document name. */
  leading?: (toggle: () => void) => ReactNode;
};

/**
 * A disclosure of ordinary buttons rather than an ARIA menu: items keep their
 * button role and names, Tab still works, and arrow keys move between them.
 */
export default function HeaderMenu({ label, icon, className, items, align = 'end', iconOnly = false, leading }: Props) {
  const [open, setOpen] = useState(false);
  const popoverId = useId();
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const pendingFocus = useRef<'first' | 'last' | null>(null);

  // Some items show only when the bar has no room for them.
  const enabledItems = () => Array.from(root.current?.querySelectorAll<HTMLButtonElement>('.header-menu-popover button:not(:disabled)') ?? [])
    .filter(button => button.getClientRects().length > 0);

  useLayoutEffect(() => {
    if (!open) return;
    const popover = root.current!.querySelector<HTMLElement>('.header-menu-popover')!;
    // A trigger near either edge must not push its menu out of the window.
    const { left, right } = popover.getBoundingClientRect(), edge = 8;
    const shift = Math.max(edge - left, Math.min(0, window.innerWidth - edge - right));
    if (shift) popover.style.transform = `translateX(${shift}px)`;
  }, [open]);

  useLayoutEffect(() => {
    if (!open || !pendingFocus.current) return;
    const buttons = enabledItems();
    (pendingFocus.current === 'first' ? buttons[0] : buttons.at(-1))?.focus({ preventScroll: true });
    pendingFocus.current = null;
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const closeOutside = (event: PointerEvent) => {
      if (!root.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('pointerdown', closeOutside, true);
    return () => document.removeEventListener('pointerdown', closeOutside, true);
  }, [open]);

  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) trigger.current?.focus({ preventScroll: true });
  }

  function select(item: HeaderMenuItem) {
    // Dialogs opened by the action restore focus to the element focused now.
    close(true);
    item.onSelect();
  }

  // Pressed on the trigger, on an item or on what stands beside the trigger.
  function onEscape(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key !== 'Escape' || !open) return;
    // Close only this popover; workspace-level Escape handling must not run.
    event.preventDefault();
    event.stopPropagation();
    close(true);
  }

  function onTriggerKeyDown(event: KeyboardEvent<HTMLButtonElement>) {
    if (event.key !== 'ArrowDown' && event.key !== 'ArrowUp') return;
    event.preventDefault();
    pendingFocus.current = event.key === 'ArrowDown' ? 'first' : 'last';
    if (open) {
      const buttons = enabledItems();
      (event.key === 'ArrowDown' ? buttons[0] : buttons.at(-1))?.focus({ preventScroll: true });
      pendingFocus.current = null;
    } else setOpen(true);
  }

  function onPopoverKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const buttons = enabledItems();
    const index = buttons.indexOf(document.activeElement as HTMLButtonElement);
    let next: HTMLButtonElement | undefined;
    if (event.key === 'ArrowDown') next = buttons[(index + 1) % buttons.length];
    else if (event.key === 'ArrowUp') next = buttons[(index - 1 + buttons.length) % buttons.length];
    else if (event.key === 'Home') next = buttons[0];
    else if (event.key === 'End') next = buttons.at(-1);
    else return;
    event.preventDefault();
    next?.focus({ preventScroll: true });
  }

  function onBlur(event: FocusEvent<HTMLDivElement>) {
    // WebKit does not focus a clicked button, so clicking an item blurs the
    // trigger with no related target. Clicks outside close via pointerdown.
    if (open && event.relatedTarget && !root.current?.contains(event.relatedTarget as Node)) setOpen(false);
  }

  return (
    <div ref={root} className={`header-menu ${className}`} data-align={align} onBlur={onBlur} onKeyDown={onEscape}>
      {leading?.(() => setOpen(current => !current))}
      <button ref={trigger} type="button" className={`${iconOnly ? 'icon-button' : 'header-button'} header-menu-trigger`} aria-label={label} title={label}
        aria-expanded={open} aria-controls={open ? popoverId : undefined}
        onClick={event => {
          // WebKit does not focus a clicked button, and Escape would not reach this menu.
          event.currentTarget.focus({ preventScroll: true });
          setOpen(current => !current);
        }} onKeyDown={onTriggerKeyDown}>
        {icon}{!iconOnly && <span>{label}</span>}{(!iconOnly || !icon) && <ChevronDown size={13} aria-hidden="true" className="header-menu-chevron" />}
      </button>
      {open && (
        <div id={popoverId} className="header-menu-popover" role="group" aria-label={label} data-tauri-drag-region="false" onKeyDown={onPopoverKeyDown}>
          {items.map(item => (
            <button key={item.id} type="button" className={item.className} disabled={item.disabled} title={item.title} onClick={() => select(item)}>
              {item.icon}<span>{item.label}</span>{item.shortcut && <kbd aria-hidden="true">{item.shortcut}</kbd>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
