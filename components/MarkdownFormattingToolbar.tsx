import { type ReactNode } from 'react';
import { Bold, Brush, Code2, Ellipsis, Heading2, IndentDecrease, IndentIncrease, Italic, Link as LinkIcon, List, ListChecks, Quote, Redo2, Search, SquareCode, Table2, Undo2 } from 'lucide-react';
import { indentMore, indentLess } from '@codemirror/commands';
import { t } from '@/lib/i18n';
import { labelWithShortcut, shortcut } from '@/lib/shortcuts';
import type { MarkdownLineStyle } from '@/lib/markdown-editing';
import HeaderMenu from './HeaderMenu';

type Props = {
  locked?: boolean; diagram?: ReactNode;
  history: (redo: boolean) => void; search: () => void;
  formatLines: (style: MarkdownLineStyle) => void;
  formatSelection: (before: string, after: string, placeholder?: string) => void;
  indentSelection: (command: typeof indentMore) => void;
  insertBlock: (block: string) => void; formatCurrentCodeBlock: () => void;
};
type Command = { label: string; icon: typeof Bold; keys?: string; run: () => void };

/**
 * One row at every width. As the editor narrows, whole groups move from the bar
 * into More, last group first (container queries in globals.css), so the text
 * below never shifts.
 */
export default function MarkdownFormattingToolbar({ locked = false, diagram, history, search, formatLines, formatSelection, indentSelection, insertBlock, formatCurrentCodeBlock }: Props) {
  const groups: Array<{ id: 'text' | 'lists' | 'insert'; commands: Command[] }> = [
    { id: 'text', commands: [
      { label: t('二级标题'), icon: Heading2, run: () => formatLines('heading') },
      { label: t('粗体'), icon: Bold, keys: 'Mod+B', run: () => formatSelection('**', '**') },
      { label: t('斜体'), icon: Italic, keys: 'Mod+I', run: () => formatSelection('*', '*') },
      { label: t('链接'), icon: LinkIcon, keys: 'Mod+K', run: () => formatSelection('[', '](https://)', t('链接文字')) },
      { label: t('行内代码'), icon: Code2, run: () => formatSelection('`', '`', t('代码')) },
    ] },
    { id: 'lists', commands: [
      { label: t('列表'), icon: List, run: () => formatLines('list') },
      { label: t('任务清单'), icon: ListChecks, run: () => formatLines('task') },
      { label: t('引用'), icon: Quote, run: () => formatLines('quote') },
    ] },
    { id: 'insert', commands: [
      { label: t('插入表格'), icon: Table2, run: () => insertBlock(t('| 列一 | 列二 |\n| --- | --- |\n| 内容 | 内容 |')) },
      { label: t('插入代码块'), icon: SquareCode, run: () => insertBlock('```json\n{\n  "name": "ProseMap"\n}\n```') },
    ] },
  ];
  const always: Command[] = [
    { label: t('增加缩进'), icon: IndentIncrease, keys: 'Tab', run: () => indentSelection(indentMore) },
    { label: t('减少缩进'), icon: IndentDecrease, keys: 'Shift+Tab', run: () => indentSelection(indentLess) },
    { label: t('格式化代码块'), icon: Brush, keys: 'Mod+Shift+F', run: () => void formatCurrentCodeBlock() },
  ];
  const tooltip = ({ label, keys }: Command) => keys ? labelWithShortcut(label, keys) : label;
  const item = (command: Command, className?: string) => ({ id: command.label, label: command.label, icon: <command.icon size={15} aria-hidden="true" />,
    shortcut: command.keys && shortcut(command.keys), className, disabled: locked, onSelect: command.run });

  return (
    <div className="format-bar" role="group" aria-label={t('格式工具栏')} onMouseDown={(event) => event.preventDefault()}>
      <div className="format-groups">{groups.map(group => <div className="format-group" data-group={group.id} key={group.id}>
        {group.commands.map(command => <button type="button" key={command.label} disabled={locked} onClick={command.run} title={tooltip(command)} aria-label={command.label}><command.icon size={16} aria-hidden="true" /></button>)}
      </div>)}</div>
      {diagram}
      <HeaderMenu className="format-more" label={t('更多格式')} align="start" iconOnly icon={<Ellipsis size={16} aria-hidden="true" />} items={[
        ...groups.flatMap(group => group.commands.map(command => item(command, `folded-${group.id}`))),
        ...always.map(command => item(command)),
      ]} />
      <div className="format-group history-actions">
        <button type="button" disabled={locked} onClick={() => history(false)} title={labelWithShortcut(t('撤销'), 'Mod+Z')} aria-label={t('撤销')}><Undo2 size={16} aria-hidden="true" /></button>
        <button type="button" disabled={locked} onClick={() => history(true)} title={labelWithShortcut(t('重做'), 'Mod+Shift+Z')} aria-label={t('重做')}><Redo2 size={16} aria-hidden="true" /></button>
        <button type="button" onClick={search} title={labelWithShortcut(t('查找与替换'), 'Mod+F')} aria-label={t('查找与替换')}><Search size={16} aria-hidden="true" /></button>
      </div>
    </div>
  );
}
