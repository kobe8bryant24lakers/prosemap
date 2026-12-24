import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { streamAi } from '@/lib/ai-client';
import { createAiPrompts } from '@/lib/ai-writing-prompts';
import { applyTextEdits } from '@/lib/ai-text-edits';
import { liftImagesForAi } from '@/lib/ai-image-data';
import { buildProposalReview } from '@/lib/proposal-review';
import { useModalFocus } from '@/lib/use-modal-focus';
import { shortenImageData } from '@/lib/embedded-images';
import { t, uiMessage } from '@/lib/i18n';
import type { ModelConfig } from '@/lib/editor';
import type { SharedRange } from '@/lib/shared-range';
import type { SharedSession } from '@/lib/collaboration-session';
import ProposalComparison from './ProposalComparison';
import ConfirmDialog from './ConfirmDialog';

const actions = { custom: '按要求修改', polish: '润色', continue: '续写', summarize: '总结', ask: '文档问答' } as const;
type Action = keyof typeof actions;

export default function SharedAiEditor({ session, target, config, close, settings }: { session: SharedSession; target: SharedRange;
  config: ModelConfig; close: () => void; settings: () => void }) {
  const [action, setAction] = useState<Action>('custom'), [instruction, setInstruction] = useState('');
  const [confirm, setConfirm] = useState(false), [busy, setBusy] = useState(false), [error, setError] = useState(''), [result, setResult] = useState<string>();
  const controller = useRef<AbortController | null>(null);
  const images = useMemo(() => liftImagesForAi(target.original), [target]);
  const dialog = useModalFocus(close);
  useEffect(() => () => controller.current?.abort(), []);
  const review = useMemo(() => result !== undefined && action !== 'ask' ? buildProposalReview(target.original, result, 1) : null, [target, result, action]);
  async function generate() {
    setConfirm(false); setBusy(true); setResult(undefined); setError('');
    const request = new AbortController(); controller.current = request;
    try {
      const prompt = action === 'ask'
        ? { system: 'Answer the question in the language of the user using only the supplied Markdown excerpt.', prompt: instruction + '\n\n' + images.text }
        : createAiPrompts(action, images.text, instruction, true, []);
      let content = '';
      await streamAi({ ...config, ...prompt, temperature: action === 'continue' ? 0.65 : 0.3, maxTokens: 4096 }, part => { content += part; }, request.signal);
      if (request.signal.aborted) return;
      if (!content.trim()) throw new Error(t('模型返回了空内容'));
      setResult(action === 'ask' ? shortenImageData(content) : images.restore(action === 'custom' ? applyTextEdits(images.text, content) : content));
    } catch (e) { if (!request.signal.aborted) setError(uiMessage(e instanceof Error ? e.message : String(e))); }
    finally { if (!request.signal.aborted) setBusy(false); }
  }
  async function apply() {
    if (result === undefined || action === 'ask') return;
    setBusy(true);
    try { await session.replaceRange(target, result); close(); }
    catch (e) { setError(e instanceof Error ? e.message : String(e)); setBusy(false); }
  }
  const native = '__TAURI_INTERNALS__' in window;
  return <div className="modal-backdrop"><section ref={dialog} className="collab-dialog shared-ai-dialog" role="dialog" aria-modal="true" aria-labelledby="shared-ai-title" tabIndex={-1}>
    <header><h2 id="shared-ai-title">{t('AI 改写')}</h2><button className="icon-button" aria-label={t('关闭')} onClick={close}><X size={17}/></button></header>
    <div className="collab-fields"><label>{t('处理方式')}<select value={action} disabled={busy} onChange={e => { setAction(e.target.value as Action); setResult(undefined); }}>
      {Object.entries(actions).map(([id, name]) => <option key={id} value={id}>{t(name)}</option>)}</select></label>
      <details><summary>{t('将发送的选区或段落')} · {images.text.length}</summary><pre className="shared-ai-source">{shortenImageData(target.original)}</pre></details>
      <label>{t('指令或问题')}<textarea value={instruction} disabled={busy} onChange={e => { setInstruction(e.target.value); setResult(undefined); }}/></label>
      {!native ? <p>{t('模型调用只能在 ProseMap 桌面应用中使用')}</p> : !config.model || !config.apiKey ? <button className="header-button" onClick={settings}>{t('模型设置')}</button> : <small>{config.model} · {config.baseUrl}</small>}
      {error && <p role="alert" className="collab-error">{uiMessage(error)}</p>}
      {review && <ProposalComparison review={review}/>}
      {result !== undefined && action === 'ask' && <p className="shared-ai-source">{result}</p>}
    </div><footer><button className="header-button is-ai" disabled={!native || !config.model || !config.apiKey || busy || !target.original.trim() || images.text.length > 100000 || ((action === 'custom' || action === 'ask') && !instruction.trim())}
      onClick={() => setConfirm(true)}>{busy ? t('处理中…') : t('生成建议')}</button>
      {review && <button className="header-primary" disabled={busy || session.state.role === 'read'} onClick={() => void apply()}>{t('应用到文档')}</button>}</footer>
  </section>{confirm && <ConfirmDialog title={t('发送到当前模型？')} message={t('将指令及所示的选区或段落发送给 {0}（{1}）。', config.model, config.baseUrl)}
    confirmLabel={t('确认发送')} onCancel={() => setConfirm(false)} onConfirm={() => void generate()}/>}</div>;
}
