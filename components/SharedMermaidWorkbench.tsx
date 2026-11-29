import { useEffect, useRef, useState } from 'react';
import { createMermaidDocumentEdit, type MermaidTarget } from '@/lib/editor';
import { resolveSharedRange, type SharedRange } from '@/lib/shared-range';
import type { SharedSession } from '@/lib/collaboration-session';
import { t } from '@/lib/i18n';
import MermaidWorkbench from './MermaidWorkbench';
import ConfirmDialog, { type ConfirmationRequest } from './ConfirmDialog';
import type { useSharedModels } from './SharedModels';

export type DiagramDraft = { range: SharedRange; diagram: MermaidTarget };

export default function SharedMermaidWorkbench({ session, draft, models, close }: { session: SharedSession; draft: DiagramDraft;
  models: ReturnType<typeof useSharedModels>; close: () => void }) {
  const [confirmation, setConfirmation] = useState<ConfirmationRequest>();
  const pending = useRef<((ok: boolean) => void) | null>(null);
  useEffect(() => () => pending.current?.(false), []);
  function ask(request: ConfirmationRequest) {
    return new Promise<boolean>(resolve => { pending.current?.(false); pending.current = resolve; setConfirmation(request); });
  }
  function answer(ok: boolean) { pending.current?.(ok); pending.current = null; setConfirmation(undefined); }
  async function apply(source: string) {
    const position = resolveSharedRange(session.body, draft.range);
    if (!position) throw new Error(t('目标内容已变化。请重新选择并生成建议。'));
    const diagram = draft.diagram ? { ...draft.diagram, ...position } : null;
    const edit = createMermaidDocumentEdit(session.body.toString(), source, diagram, position.from);
    await session.replaceRange(draft.range, edit.replacement);
    close();
  }
  return <><MermaidWorkbench sessionId={1} config={models.config} modelSwitcher={models.switcher} inactive={models.open}
    contextDocuments={[]} contextPanel={<small>{t('共享图表的 AI 只使用本次指令和所选的图表源码。')}</small>}
    onPickContext={() => {}} onRemoveContext={() => {}} mode={draft.diagram ? 'edit' : 'create'} initialSource={draft.diagram?.source}
    onApply={apply} onClose={close} onOpenSettings={models.openSettings} onRequestConfirmation={ask} interactionSuspended={!!confirmation}
    confirmModelSend={source => ask({ title: t('发送到当前模型？'), message: t('将图表指令及 {0} 个源码字符发送给 {1}。', source.length, models.config.baseUrl), confirmLabel: t('确认发送') })}/>
    {confirmation && <ConfirmDialog {...confirmation} onConfirm={() => answer(true)} onCancel={() => answer(false)}/>}</>;
}
