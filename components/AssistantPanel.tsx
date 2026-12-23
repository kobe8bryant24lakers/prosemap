'use client';

import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { CornerDownLeft, KeyRound, PenLine, Plus, Sparkles, TextQuote, Workflow, X } from 'lucide-react';
import { t } from '@/lib/i18n';
import { labelWithShortcut } from '@/lib/shortcuts';
import { useLocale } from '@/lib/use-locale';
import { ACTION_LABELS, type AssistAction, type ModelConfig } from '@/lib/editor';
import { AiConversationFeed } from './AiConversation';
import AssistantComposer from './AssistantComposer';
import DocumentQuestions, { type DocumentQuestionsState } from './DocumentQuestions';
import type { useAiConversation } from '@/lib/use-ai-conversation';

type AssistantPanelProps = {
  mode: 'edit' | 'ask';
  onModeChange: (mode: 'edit' | 'ask') => void;
  questions: DocumentQuestionsState;
  onAsk: (question: string) => void;
  /** 'custom' means no quick action: the typed text is the whole request. */
  action: AssistAction;
  instruction: string;
  config: ModelConfig;
  modelSwitcher: ReactNode;
  selectionLength: number;
  /** Uses the whole document although some of it is selected. */
  wholeDocument: boolean;
  onWholeDocumentChange: (next: boolean) => void;
  hasMermaidTarget: boolean;
  referenceCount: number;
  references: ReactNode;
  conversation: ReturnType<typeof useAiConversation>;
  onActionChange: (action: AssistAction) => void;
  onInstructionChange: (instruction: string) => void;
  onOpenSettings: () => void;
  onRun: (instruction: string) => void;
  onClose: () => void;
};

const quickActions = [
  { action: 'polish', label: '润色', hint: '改善语气、清晰度与节奏', icon: Sparkles },
  { action: 'continue', label: '续写', hint: '沿用上下文自然补充内容', icon: PenLine },
  { action: 'summarize', label: '总结', hint: '提炼重点并保留关键信息', icon: TextQuote },
  { action: 'mermaid', label: '绘制图表', hint: '用自然语言创建或修改流程图、时序图与架构图', icon: Workflow },
] as const;

export default function AssistantPanel({
  mode, onModeChange, questions, onAsk, action, instruction, config, modelSwitcher, selectionLength, wholeDocument, onWholeDocumentChange,
  hasMermaidTarget, referenceCount, references, conversation, onActionChange, onInstructionChange, onOpenSettings, onRun, onClose,
}: AssistantPanelProps) {
  const locale = useLocale();
  const [referencesOpen, setReferencesOpen] = useState(false);
  const history = useRef<HTMLDivElement>(null);
  const configured = Boolean(config.apiKey && config.model);
  const asking = mode === 'ask', drawing = action === 'mermaid';
  const instructionRequired = action === 'custom' || drawing;
  const ready = configured && (!instructionRequired || Boolean(instruction.trim()));
  const placeholder = drawing
    ? hasMermaidTarget ? t('例如：把审批环节改成财务与法务并行，再汇总到负责人') : t('例如：创建一个包含登录、校验、成功和失败分支的流程图')
    : action === 'custom' ? t('描述你想要的修改…') : t('补充要求（可选），例如：更简洁、使用专业语气…');
  const { turns, memory } = conversation;
  useLayoutEffect(() => { if (history.current) history.current.scrollTop = history.current.scrollHeight; }, [turns, asking]);

  const nothingToClear = asking ? questions.busy || (!questions.turns.length && !questions.pending && !questions.memory) : !turns.length && !memory;
  const selected = t('已选中 {0} 个字符', selectionLength.toLocaleString(locale));
  const scope = <div className="compose-context" id="assistant-scope" role="status" aria-atomic="true">
    {action !== 'custom' && <span className="visually-hidden">{t(ACTION_LABELS[action])} · </span>}
    {drawing ? <span>{hasMermaidTarget ? t('将修改光标所在的 Mermaid 图') : t('将在光标位置创建新图')}</span>
      : selectionLength ? <select className="composer-scope" aria-label={t('处理范围')} value={wholeDocument ? 'document' : 'selection'} onChange={event => onWholeDocumentChange(event.target.value === 'document')}>
        <option value="selection">{selected}</option>
        <option value="document">{t('全文')}</option>
      </select>
        : <span>{t('全文')}</span>}
  </div>;
  const composer = { referenceCount, referencesOpen, onToggleReferences: () => setReferencesOpen(open => !open), model: modelSwitcher };

  return (
    <aside id="writing-assistant" className="assistant-panel" aria-label={t('AI 助手')}>
      <header className="assistant-header">
        <strong className="assistant-title">{t('AI 助手')}</strong>
        <button type="button" className="assistant-new" disabled={nothingToClear} onClick={asking ? questions.reset : conversation.reset}>
          <Plus size={14} aria-hidden="true" />{asking ? t('新问答') : t('新对话')}</button>
        <button type="button" className="icon-button" onClick={onClose} aria-label={t('关闭 AI 助手')} title={t('关闭 AI 助手')}><X size={16} aria-hidden="true" /></button>
      </header>
      <div className="assistant-mode-switch" role="group" aria-label={t('助手模式')}>
        <button type="button" aria-pressed={!asking} onClick={() => onModeChange('edit')}>{t('编辑文档')}</button>
        <button type="button" aria-pressed={asking} onClick={() => onModeChange('ask')}>{t('文档问答')}</button>
      </div>
      {asking ? <DocumentQuestions questions={questions} configured={configured} selected={selectionLength > 0 ? selected : ''} onAsk={onAsk} composer={composer} />
        : <div ref={history} className="assistant-scroll" role="region" aria-label={t('AI 对话记录')} tabIndex={0}><AiConversationFeed turns={turns} memory={memory} /></div>}
      {referencesOpen && configured && <div id="assistant-references" className="assistant-references">{references}</div>}
      {!configured ? <footer className="assistant-compose">
        <button type="button" className="configure-callout" onClick={event => { event.currentTarget.focus({ preventScroll: true }); onOpenSettings(); }}>
          <KeyRound size={16} aria-hidden="true" /><span><strong>{t('先连接一个模型')}</strong><small>{t('支持 OpenAI-compatible 与 Anthropic Claude')}</small></span>
        </button>
      </footer> : !asking && <footer className="assistant-compose">
        <div className="assistant-actions" role="group" aria-label={t('快捷操作')}>
          {quickActions.map(({ action: itemAction, label, hint, icon: Icon }) => <button type="button" key={itemAction} aria-pressed={action === itemAction} title={t(hint)}
            onClick={() => onActionChange(action === itemAction ? 'custom' : itemAction)}><Icon size={15} aria-hidden="true" />{t(label)}</button>)}
        </div>
        <AssistantComposer {...composer} scope={scope} submit={<button type="button" className="run-button" title={labelWithShortcut(t('生成建议'), 'Mod+Enter')} onClick={() => onRun(instruction.trim())} disabled={!ready}>
          {t('生成建议')}<CornerDownLeft size={13} aria-hidden="true" /></button>}>
          <label htmlFor="ai-instruction" className="visually-hidden">{instructionRequired ? t('告诉 AI 你的要求') : t('补充要求')}</label>
          <textarea id="ai-instruction" value={instruction} onChange={event => onInstructionChange(event.target.value)} placeholder={placeholder} rows={3}
            aria-describedby="assistant-scope" aria-keyshortcuts="Meta+Enter Control+Enter"
            onKeyDown={event => {
              if (event.key !== 'Enter' || !(event.metaKey || event.ctrlKey) || event.shiftKey || event.altKey) return;
              event.preventDefault();
              if (event.nativeEvent.isComposing || event.keyCode === 229) return;
              if (ready) onRun(instruction.trim());
            }} />
        </AssistantComposer>
        <p className="compose-footnote">{t('每处修改都由你确认后才会写入文档。')}</p>
      </footer>}
    </aside>
  );
}
