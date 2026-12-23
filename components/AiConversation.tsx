'use client';

import { Check, MessageSquare, RotateCcw, Sparkles } from 'lucide-react';
import type { AiConversationTurn } from '@/lib/ai-conversation';
import type { AiConversationMemory } from '@/lib/ai-compaction';
import { shortenImageData } from '@/lib/embedded-images';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import './AiConversation.css';

type AiConversationProps = {
  turns: AiConversationTurn[];
  onReset: () => void;
  disabled?: boolean;
  omittedTurns?: number;
  memory?: AiConversationMemory | null;
};

export default function AiConversation({ turns, memory = null, onReset, disabled = false }: AiConversationProps) {
  useLocale();
  return (
    <section className="ai-conversation" aria-label={t('AI 对话记录')}>
      <header>
        <strong><MessageSquare size={14} /> {t('连续对话')}</strong>
        <button type="button" onClick={onReset} disabled={disabled || (!turns.length && !memory)} title={t('清空对话记录，保留当前内容')}>
          <RotateCcw size={12} /> {t('新对话')}
        </button>
      </header>
      <History turns={turns} memory={memory} />
      <footer>
        <div>{t('对话仅保存在当前会话中。')}</div>
        <div>{t('历史较长时，会用当前模型自动压缩为摘要，保留最近对话；压缩会增加模型请求。')}</div>
      </footer>
    </section>
  );
}

/** The turns alone, for a panel that brings its own header and scrolling. */
export function AiConversationFeed({ turns, memory = null }: Pick<AiConversationProps, 'turns' | 'memory'>) {
  useLocale();
  return <div className="ai-conversation is-feed"><History turns={turns} memory={memory} feed /></div>;
}

function History({ turns, memory, feed = false }: { turns: AiConversationTurn[]; memory: AiConversationMemory | null; feed?: boolean }) {
  if (!turns.length && !memory) return feed
    ? <div className="ai-conversation-empty"><h3>{t('想怎样修改这篇文档？')}</h3><p>{t('可连续提出修改要求，AI 会参考本次会话的历史。')}</p><p>{t('对话仅保存在当前会话中。')}</p><p>{t('历史较长时，会用当前模型自动压缩为摘要，保留最近对话；压缩会增加模型请求。')}</p></div>
    : <p className="ai-conversation-empty">{t('可连续提出修改要求，AI 会参考本次会话的历史。')}</p>;
  return <>
    {memory ? <details className="ai-conversation-memory">
      <summary>{t('已压缩 {0} 轮较早对话', memory.compactedTurns)}</summary>
      <p>{t('摘要由模型生成，可能遗漏细节；当前文档和最新要求优先。')}</p>
      <pre>{memory.summary}</pre>
    </details> : null}
    {turns.length ? (
      <ol className="ai-conversation-turns">
        {turns.map((turn, index) => (
          <li key={turn.id}>
            <p className="ai-conversation-instruction">{turn.instruction}</p>
            <details open={feed && index === turns.length - 1}>
              <summary>
                {feed && <Sparkles size={14} aria-hidden="true" />}
                <span>{feed ? t('修改建议') : t('查看生成内容')}</span>
                <small>{feed && turn.status === 'applied' && <Check size={12} aria-hidden="true" />}{turn.status === 'applied' ? t('已应用') : turn.status === 'discarded' ? t('已放弃') : t('待应用')}</small>
              </summary>
              <pre>{shortenImageData(turn.output)}</pre>
            </details>
          </li>
        ))}
      </ol>
    ) : null}
  </>;
}
