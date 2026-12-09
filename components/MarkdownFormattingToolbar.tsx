import { useState, type ReactNode } from 'react';
import { Bold, Braces, Brush, ChevronDown, Code2, Heading2, IndentDecrease, IndentIncrease, Italic, Link as LinkIcon, List, ListChecks, Quote, Redo2, Search, Table2, Undo2 } from 'lucide-react';
import { indentMore, indentLess } from '@codemirror/commands';
import { t } from '@/lib/i18n';
import type { MarkdownLineStyle } from '@/lib/markdown-editing';

type Props = {
  locked?: boolean; optionsId?: string; diagram?: ReactNode;
  history: (redo: boolean) => void; search: () => void;
  formatLines: (style: MarkdownLineStyle) => void;
  formatSelection: (before: string, after: string, placeholder?: string) => void;
  indentSelection: (command: typeof indentMore) => void;
  insertBlock: (block: string) => void; formatCurrentCodeBlock: () => void;
};

export default function MarkdownFormattingToolbar({ locked = false, optionsId = 'markdown-format-options', diagram, history, search, formatLines, formatSelection, indentSelection, insertBlock, formatCurrentCodeBlock }: Props) {
  const [compactFormatsOpen, setCompactFormatsOpen] = useState(false);
  return (
    <div className="format-actions" role="group" aria-label={t("格式工具栏")} onMouseDown={(event) => event.preventDefault()}>
      <div className="format-group history-actions">
        <button type="button" disabled={locked} onClick={() => history(false)} title={t("撤销（⌘/Ctrl Z）")} aria-label={t("撤销")}><Undo2 size={15} /></button>
        <button type="button" disabled={locked} onClick={() => history(true)} title={t("重做（⌘/Ctrl Shift Z）")} aria-label={t("重做")}><Redo2 size={15} /></button>
        <button type="button" onClick={search} title={t("查找与替换（⌘/Ctrl F）")} aria-label={t("查找与替换")}><Search size={15} /></button>
      </div>
      <button type="button" className="format-disclosure" aria-expanded={compactFormatsOpen} aria-controls={optionsId} onClick={() => setCompactFormatsOpen(open => !open)}>{t('格式')}<ChevronDown size={13} aria-hidden="true" /></button>
      <div id={optionsId} className="format-options">
        <div className="format-group">
          <button type="button" disabled={locked} onClick={() => formatLines('heading')} title={t("二级标题")} aria-label={t("二级标题")}><Heading2 size={15} /></button>
          <button type="button" disabled={locked} onClick={() => formatSelection('**', '**')} title={t("粗体") + " (⌘/Ctrl B)"} aria-label={t("粗体")}><Bold size={15} /></button>
          <button type="button" disabled={locked} onClick={() => formatSelection('*', '*')} title={t("斜体") + " (⌘/Ctrl I)"} aria-label={t("斜体")}><Italic size={15} /></button>
          <button type="button" disabled={locked} onClick={() => formatSelection('[', '](https://)', t("链接文字"))} title={t("链接") + " (⌘/Ctrl K)"} aria-label={t("链接")}><LinkIcon size={15} /></button>
          <button type="button" disabled={locked} onClick={() => formatSelection('`', '`', t("代码"))} title={t("行内代码")} aria-label={t("行内代码")}><Code2 size={15} /></button>
        </div>
        <div className="format-group">
          <button type="button" disabled={locked} onClick={() => formatLines('list')} title={t("列表")} aria-label={t("列表")}><List size={15} /></button>
          <button type="button" disabled={locked} onClick={() => formatLines('task')} title={t("任务清单")} aria-label={t("任务清单")}><ListChecks size={15} /></button>
          <button type="button" disabled={locked} onClick={() => indentSelection(indentMore)} title={t("增加缩进")} aria-label={t("增加缩进")}><IndentIncrease size={15} /></button>
          <button type="button" disabled={locked} onClick={() => indentSelection(indentLess)} title={t("减少缩进")} aria-label={t("减少缩进")}><IndentDecrease size={15} /></button>
          <button type="button" disabled={locked} onClick={() => formatLines('quote')} title={t("引用")} aria-label={t("引用")}><Quote size={15} /></button>
        </div>
        <div className="format-group">
          <button type="button" disabled={locked} onClick={() => insertBlock(t('| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |'))} title={t("表格")} aria-label={t("插入表格")}><Table2 size={15} /></button>
          <button type="button" disabled={locked} onClick={() => insertBlock('```json\n{\n  "name": "ProseMap"\n}\n```')} title={t("插入 JSON 代码块（可修改语言标记）")} aria-label={t("插入代码块")}><Braces size={15} /></button>
          <button type="button" disabled={locked} onClick={() => void formatCurrentCodeBlock()} title={t("格式化当前代码块（⌘/Ctrl+Shift+F）")} aria-label={t("格式化代码块")}><Brush size={15} /></button>
        </div>
      </div>
      {/* Outside the collapsible options: it stays one click away when they fold. */}
      {diagram}
    </div>
  );
}
