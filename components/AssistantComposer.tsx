import type { ReactNode } from 'react';
import { Paperclip } from 'lucide-react';
import { t } from '@/lib/i18n';

type Props = {
  /** What will be sent along with the text, and how much of it. */
  scope: ReactNode;
  referenceCount: number;
  referencesOpen: boolean;
  onToggleReferences: () => void;
  model: ReactNode;
  submit: ReactNode;
  children: ReactNode;
};

/** The box you type to the AI in, with everything that goes along in view before it is sent. */
export default function AssistantComposer({ scope, referenceCount, referencesOpen, onToggleReferences, model, submit, children }: Props) {
  return <div className="composer">
    <div className="composer-row">
      {scope}
      <button type="button" className="composer-references" aria-expanded={referencesOpen} aria-controls="assistant-references" onClick={onToggleReferences}>
        <Paperclip size={13} aria-hidden="true" />{t('参考资料')}{referenceCount > 0 && <b>{referenceCount}</b>}
      </button>
    </div>
    {children}
    <div className="composer-row">{model}{submit}</div>
  </div>;
}
