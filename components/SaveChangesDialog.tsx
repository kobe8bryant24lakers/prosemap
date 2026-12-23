'use client';

import { useEffect, useId, useRef } from 'react';
import { createPortal } from 'react-dom';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { useModalFocus } from '@/lib/use-modal-focus';

export type SaveChoice = 'save' | 'discard' | 'cancel';

/** Asked before leaving a document whose edits are not on disk. */
export default function SaveChangesDialog({ name, note, onChoose }: { name: string; note?: string; onChoose: (choice: SaveChoice) => void }) {
  useLocale();
  const titleId = useId(), messageId = useId();
  const save = useRef<HTMLButtonElement>(null);
  const dialog = useModalFocus(() => onChoose('cancel'), () => document.querySelector<HTMLElement>('.cm-content'));
  useEffect(() => { save.current?.focus({ preventScroll: true }); }, []);
  return createPortal(<div className="confirmation-backdrop" role="presentation" onMouseDown={event => {
    if (event.target !== event.currentTarget) return;
    // Preserve the focus restored when this dialog unmounts.
    event.preventDefault();
    onChoose('cancel');
  }}>
    <section ref={dialog} className="confirmation-dialog save-changes" role="alertdialog" aria-modal="true" aria-labelledby={titleId} aria-describedby={messageId} tabIndex={-1}>
      <h2 id={titleId}>{t('保存对“{0}”的修改？', name)}</h2>
      <p id={messageId}>{t('如果不保存，修改将会丢失。')}{note ? ` ${note}` : ''}</p>
      <footer>
        <button type="button" className="save-changes-discard" onClick={() => onChoose('discard')}>{t('不保存')}</button>
        <button type="button" className="secondary-button" onClick={() => onChoose('cancel')}>{t('取消')}</button>
        <button ref={save} type="button" className="confirm-button" onClick={() => onChoose('save')}>{t('保存')}</button>
      </footer>
    </section>
  </div>, document.body);
}
