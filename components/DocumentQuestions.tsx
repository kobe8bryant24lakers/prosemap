import { CornerDownLeft, ListChecks, Square } from 'lucide-react';
import { memo, useLayoutEffect, useRef, type ComponentProps } from 'react';
import ReactMarkdown from 'react-markdown';
import { shortenImageData } from '@/lib/embedded-images';
import remarkGfm from 'remark-gfm';
import { t } from '@/lib/i18n';
import { labelWithShortcut } from '@/lib/shortcuts';
import type { useDocumentQuestions } from '@/lib/use-document-questions';
import AssistantComposer from './AssistantComposer';
import './DocumentQuestions.css';

export type DocumentQuestionsState = ReturnType<typeof useDocumentQuestions>;
type Props = {
  questions: DocumentQuestionsState;
  configured: boolean;
  /** Says what is selected in the document, or is empty when nothing is. */
  selected: string;
  composer: Omit<ComponentProps<typeof AssistantComposer>, 'scope' | 'submit' | 'children'>;
  onAsk: (question: string) => void;
};

const markdownElements = ['p', 'strong', 'em', 'del', 'ul', 'ol', 'li', 'blockquote', 'h1', 'h2', 'h3', 'h4', 'h5', 'h6', 'pre', 'code', 'table', 'thead', 'tbody', 'tr', 'th', 'td', 'hr', 'br'];
const Answer = memo(function Answer({ text }: { text: string }) {
  return <div className="question-answer"><ReactMarkdown remarkPlugins={[remarkGfm]} skipHtml allowedElements={markdownElements} unwrapDisallowed>{shortenImageData(text)}</ReactMarkdown></div>;
});

export default function DocumentQuestions({ questions, configured, selected, composer, onAsk }: Props) {
  const { turns, memory, pending, busy, draft, setDraft, useSelection } = questions;
  const feed = useRef<HTMLDivElement>(null);
  const follow = useRef(true);
  const lastQuestion = useRef<string | undefined>(undefined);
  const scopeReady = !useSelection || Boolean(selected);
  const empty = !turns.length && !pending && !memory;
  useLayoutEffect(() => {
    if (pending && lastQuestion.current !== pending.question) follow.current = true;
    lastQuestion.current = pending?.question;
    if (follow.current && feed.current) feed.current.scrollTop = feed.current.scrollHeight;
  }, [turns, pending]);

  function send(value: string) {
    if (busy || !configured || !value.trim() || !scopeReady) return;
    follow.current = true;
    onAsk(value);
  }

  return <>
    <div ref={feed} className="question-history" role="region" aria-label={t('问答记录')} tabIndex={0}
      onScroll={e => { const el = e.currentTarget; follow.current = el.scrollHeight - el.clientHeight - el.scrollTop < 28; }}>
      {empty && <div className="question-empty"><h3>{t('想了解文档的哪一部分？')}</h3><p>{t('可以询问某个细节，也可以先读一份摘要。')}</p><p>{t('回答保存在本次文档会话中')}</p></div>}
      {memory && <details className="question-memory"><summary>{t('已压缩 {0} 轮较早对话', memory.compactedTurns)}</summary><Answer text={memory.summary} /></details>}
      {turns.map(turn => <section className="question-exchange" key={turn.id}>
        <h3>{turn.instruction}</h3><Answer text={turn.output} />
        {turn.truncatedReferences && <small>{t('参考资料已截断，本次包含 {0} 个字符。', turn.truncatedReferences.includedCharacters.toLocaleString())}</small>}
      </section>)}
      {pending && <section className="question-exchange"><h3>{pending.question}</h3>
        {pending.text && <div className="question-stream">{pending.text}</div>}
        {pending.truncatedReferences && <small>{t('参考资料已截断，本次包含 {0} 个字符。', pending.truncatedReferences.includedCharacters.toLocaleString())}</small>}
        {busy ? <p className="question-status" role="status">{pending.phase === 'compressing' ? t('正在整理较早的问答…') : t('正在回答…')}</p>
          : <div className="question-feedback"><p role={pending.phase === 'error' ? 'alert' : 'status'}>{pending.phase === 'error' ? pending.message : t('回答已停止。')}</p>
            <button type="button" disabled={!configured || !scopeReady} onClick={() => send(pending.question)}>{t('重新提问')}</button></div>}
      </section>}
      <span className="visually-hidden" role="status">{!pending && turns.length ? t('回答已完成') : ''}</span>
    </div>
    {configured && <footer className="assistant-compose">
      <div className="assistant-actions" role="group" aria-label={t('快捷操作')}>
        <button type="button" disabled={busy || !scopeReady} onClick={() => send(useSelection ? t('请总结选区的主要内容。') : t('请总结这篇文档的主要内容。'))}><ListChecks size={15} aria-hidden="true" />{t('总结要点')}</button>
      </div>
      <AssistantComposer {...composer} scope={<div className="compose-context">
        <select className="composer-scope" aria-label={t('提问范围')} value={useSelection ? 'selection' : 'document'} disabled={busy} onChange={e => questions.setUseSelection(e.target.value === 'selection')}>
          <option value="document">{t('全文')}</option><option value="selection" disabled={!selected}>{selected || t('当前选区')}</option>
        </select>
      </div>} submit={busy
        ? <button type="button" className="run-button" onClick={questions.stop}><Square size={12} aria-hidden="true" />{t('停止回答')}</button>
        : <button type="button" className="run-button" title={labelWithShortcut(t('发送问题'), 'Mod+Enter')} onClick={() => send(draft)} disabled={!draft.trim() || !scopeReady}>{t('发送问题')}<CornerDownLeft size={13} aria-hidden="true" /></button>}>
        <label htmlFor="document-question" className="visually-hidden">{turns.length ? t('继续追问') : t('你的问题')}</label>
        <textarea id="document-question" rows={2} value={draft} onChange={e => setDraft(e.target.value)}
          placeholder={t('输入关于文档的问题…')} aria-keyshortcuts="Meta+Enter Control+Enter" onKeyDown={e => {
            if (e.key !== 'Enter' || !(e.ctrlKey || e.metaKey) || e.altKey || e.shiftKey) return;
            e.preventDefault();
            if (!e.nativeEvent.isComposing && e.keyCode !== 229 && !e.repeat) send(draft);
          }} />
      </AssistantComposer>
      {!scopeReady && <p className="compose-footnote" role="status">{t('请选中一段正文，或将提问范围切换为全文。')}</p>}
    </footer>}
  </>;
}
