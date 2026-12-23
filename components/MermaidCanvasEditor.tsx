'use client';

import { arrangeCanvasSelection, moveCanvasSelection, nodesInCanvasRect, toggleCanvasSelection, type CanvasArrangement } from '@/lib/canvas-selection';
import { canvasEdgeScroll, initialCanvasView } from '@/lib/canvas-viewport';
import { insertSequenceMessage, sequenceInsertionIndex } from '@/lib/sequence-insertion';
import { canvasEdgeGeometries } from '@/lib/canvas-edge-geometry';
import { placeCanvasCopies } from '@/lib/canvas-placement';
import { CANVAS_CONNECTION_MESSAGES, canvasConnectionIssue, connectionWouldCycle, validCanvasConnectionTarget, type CanvasConnectionIssue } from '@/lib/canvas-connection';
import { sequenceCanvasResizeUpdate } from '@/lib/canvas-resize';
import { canvasPointerDragMoved } from '@/lib/canvas-pointer';
import { reconcileCanvasHistorySelection, type CanvasHistorySelection as Selection } from '@/lib/canvas-history-selection';
import { beginCanvasLabelEdit, cancelCanvasLabelEdit, canvasLabelKeyAction, type CanvasLabelEdit } from '@/lib/canvas-label-edit';
import { t } from '@/lib/i18n';
import { inSentence, objectCounts } from '@/lib/diagram-words';
import { useLocale } from '@/lib/use-locale';
import CanvasObjectFinder, { type CanvasObject } from './CanvasObjectFinder';

import {
  Hand,
  Copy,
  ArrowDown,
  ArrowLeft,
  ArrowRight,
  ArrowUp,
  Circle,
  Database,
  Diamond,
  Link2,
  Maximize2,
  MousePointer2,
  Pencil,
  Search,
  SlidersHorizontal,
  Settings2,
  ScanSearch,
  Plus,
  RefreshCcw,
  Redo2,
  Square,
  Trash2,
  Undo2,
  ZoomIn,
  ZoomOut,
} from 'lucide-react';
import {
  useCallback,
  useEffect,
  useId,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent as ReactMouseEvent,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  nextMermaidNodeId,
  ganttDateFormat,
  suggestGanttStart,
  type MermaidEdgeStyle,
  type MermaidFlowDirection,
  type MermaidFlowEdge,
  type MermaidFlowGraph,
  type MermaidFlowNode,
  type MermaidNodeShape,
} from '@/lib/mermaid-workbench';
import {
  expandedMermaidCanvasStage,
  reconcileMermaidCanvasNodes,
  reconcileMermaidCanvasGroups,
  graphLayoutSignature,
  graphNodeGeometrySignature,
  layoutMermaidGraph,
  mermaidCanvasFitZoom,
  mermaidCanvasLayoutBounds,
  mermaidCanvasNodeSize,
  placeMermaidCanvasNode,
  placeMermaidCanvasGroup,
  mermaidGroupBounds,
  mermaidSequenceLifelineHeight,
  mermaidSequenceMessageVisual,
  resizeMermaidSequenceLifeline,
  snapMermaidCanvasNode,
  MERMAID_STAGE_PADDING,
  MIN_MERMAID_CANVAS_ZOOM,
  MIN_MERMAID_STAGE_HEIGHT,
  MIN_MERMAID_STAGE_WIDTH,
  type MermaidCanvasAlignmentGuides,
  type MermaidCanvasLayout,
  type MermaidCanvasNodePositions,
  type MermaidCanvasPoint,
  type MermaidCanvasResizeHandle,
  type MermaidSequenceMessageMarker,
} from '@/lib/mermaid-canvas-layout';

type MermaidCanvasEditorProps = {
  active?: boolean;
  suspended?: boolean;
  externalRevision?: number;
  graph: MermaidFlowGraph;
  onChange: (graph: MermaidFlowGraph, editBase?: MermaidFlowGraph) => boolean;
};

/** Rejected labels remain editable without becoming graph or history state. */
function InlineLabelInput({ value, revision, active, onStart, onChange, onFinish, label, placeholder }: {
  value: string;
  revision: MermaidFlowGraph;
  active: boolean;
  onStart: () => void;
  onChange: (value: string) => boolean;
  onFinish: (cancel?: boolean, focusCanvas?: boolean) => void;
  label: string;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState({ value, revision, invalid: false });
  if (draft.revision !== revision) setDraft({ value, revision, invalid: false });
  const current = draft.revision === revision ? draft : { value, invalid: false };
  const started = useRef(false);
  const wasActive = useRef(active);
  useLayoutEffect(() => {
    // Switching editing modes ends this inline session. The source contains
    // only accepted changes; a hidden rejected draft must not outlive its error.
    if (wasActive.current && !active) onFinish(false, false);
    wasActive.current = active;
  }, [active, onFinish]);
  return <input autoFocus autoCapitalize="none" autoCorrect="off" spellCheck={false}
    value={current.value} aria-invalid={current.invalid} aria-label={label} placeholder={placeholder}
    onPointerDown={(event) => event.stopPropagation()}
    onClick={(event) => event.stopPropagation()}
    onFocus={(event) => {
      if (!started.current) { started.current = true; onStart(); }
      event.currentTarget.select();
    }}
    onPaste={(event) => {
      const pasted = event.clipboardData.getData('text/plain');
      if (!/[\r\n]/.test(pasted)) return;
      // Single-line inputs normalize pasted line breaks before onChange. Send
      // the unmodified text through validation and keep the accepted label.
      event.preventDefault();
      const input = event.currentTarget;
      const nextValue = current.value.slice(0, input.selectionStart ?? 0)
        + pasted + current.value.slice(input.selectionEnd ?? current.value.length);
      const accepted = onChange(nextValue);
      setDraft({ value: current.value, revision, invalid: !accepted });
    }}
    onChange={(event) => {
      const nextValue = event.target.value;
      const accepted = onChange(nextValue);
      setDraft({ value: nextValue, revision, invalid: !accepted });
    }}
    onBlur={() => { if (!current.invalid) onFinish(false, false); }}
    onKeyDown={(event) => {
      event.stopPropagation();
      const action = canvasLabelKeyAction(event.nativeEvent);
      if (!action) return;
      event.preventDefault();
      if (action === 'cancel' || !current.invalid) onFinish(action === 'cancel');
    }} />;
}

/** Keep incomplete input editable without adding rejected graphs to source/history. */
function GanttInput({ value, revision, onChange, onFocus, onBlur, disabled, placeholder }: {
  value: string;
  revision: MermaidFlowGraph;
  onChange: (value: string) => boolean;
  onFocus?: () => void;
  onBlur?: () => void;
  disabled?: boolean;
  placeholder?: string;
}) {
  const [draft, setDraft] = useState({ value, revision, invalid: false });
  if (draft.revision !== revision) setDraft({ value, revision, invalid: false });
  return <input value={draft.revision === revision ? draft.value : value}
    autoCapitalize="none" autoCorrect="off" spellCheck={false}
    disabled={disabled} placeholder={placeholder} aria-invalid={draft.invalid}
    onFocus={onFocus} onBlur={onBlur}
    onChange={(event) => {
      const nextValue = event.target.value;
      const accepted = onChange(nextValue);
      setDraft({ value: nextValue, revision, invalid: !accepted });
    }} />;
}

type Point = MermaidCanvasPoint;
type NodePositions = MermaidCanvasNodePositions;

function safeCanvasRecord<T>(source?: Record<string, T>): Record<string, T> {
  return Object.assign(Object.create(null) as Record<string, T>, source);
}
type CanvasSnapshot = { graph: MermaidFlowGraph; layout: MermaidCanvasLayout };
type CanvasPropertyEdit = { key: string; snapshot: CanvasSnapshot; undo: CanvasSnapshot[]; redo: CanvasSnapshot[] };
type Marquee = { pointerId: number; start: Point; end: Point; initial: string[] };
type DragState = {
  id: string;
  pointerId: number;
  offsetX: number;
  offsetY: number;
  startClientX: number;
  startClientY: number;
  moved: boolean;
  lastPosition?: Point;
  initialPositions: NodePositions;
  ids: string[];
};
type ConnectionDrag = {
  from: string;
  pointerId: number;
  origin: Point;
  pointer: Point;
  target: string | null;
  source: 'connector' | 'lifeline';
  startClientX: number;
  startClientY: number;
  moved: boolean;
};
type ResizeState = {
  id: string;
  pointerId: number;
  handle: MermaidCanvasResizeHandle;
  startPosition: Point;
  startSize: { width: number; height: number };
  startClientX: number;
  startClientY: number;
  moved: boolean;
};
type CanvasViewStyle = 'standard' | 'handdrawn';
type QuickAddDirection = 'top' | 'right' | 'bottom' | 'left';
type CanvasNodePresetId =
  | 'flow-process'
  | 'flow-decision'
  | 'flow-data'
  | 'flow-terminal'
  | 'sequence-participant'
  | 'sequence-actor'
  | 'state-state'
  | 'state-start'
  | 'state-end'
  | 'class-class'
  | 'er-entity'
  | 'mind-topic'
  | 'gantt-task'
  | 'gantt-milestone';
type CanvasNodePreset = {
  id: CanvasNodePresetId;
  label: string;
  description: string;
  icon: typeof Square;
  requiresSelection?: boolean;
};
type AddNodeOptions = {
  parentId?: string;
  direction?: QuickAddDirection;
  presetId?: CanvasNodePresetId;
  edgeDirection?: 'from-parent' | 'to-parent';
  editLabel?: boolean;
  idPrefix?: string;
  node?: Pick<MermaidFlowNode, 'label' | 'shape' | 'data'>;
};
type PanState = {
  pointerId: number;
  startX: number;
  startY: number;
  scrollLeft: number;
  scrollTop: number;
  captured: boolean;
};
type ViewportTarget =
  | { kind: 'anchor'; canvasX: number; canvasY: number; viewportX: number; viewportY: number }
  | { kind: 'center'; canvasX: number; canvasY: number };
type PendingViewport = { target: ViewportTarget; expectedZoom: number };
type NodeData = NonNullable<MermaidFlowNode['data']>;

const STAGE_WIDTH = MIN_MERMAID_STAGE_WIDTH;
const STAGE_HEIGHT = MIN_MERMAID_STAGE_HEIGHT;
const MIN_ZOOM = MIN_MERMAID_CANVAS_ZOOM;
const MAX_ZOOM = 2;

const SHAPE_OPTIONS: Array<{ value: MermaidNodeShape; label: string; icon: typeof Square }> = [
  { value: 'rectangle', get label() { return t("矩形"); }, icon: Square },
  { value: 'rounded', get label() { return t("圆角"); }, icon: Square },
  { value: 'terminal', get label() { return t("起止"); }, icon: Circle },
  { value: 'decision', get label() { return t("判断"); }, icon: Diamond },
  { value: 'circle', get label() { return t("圆形"); }, icon: Circle },
  { value: 'database', get label() { return t("数据"); }, icon: Database },
];

const NODE_PRESETS: Record<MermaidFlowGraph['kind'], CanvasNodePreset[]> = {
  flowchart: [
    { id: 'flow-process', get label() { return t("流程"); }, get description() { return t("添加处理步骤"); }, icon: Square },
    { id: 'flow-decision', get label() { return t("判断"); }, get description() { return t("添加条件分支"); }, icon: Diamond },
    { id: 'flow-data', get label() { return t("数据"); }, get description() { return t("添加数据或存储"); }, icon: Database },
    { id: 'flow-terminal', get label() { return t("起止"); }, get description() { return t("添加开始或结束"); }, icon: Circle },
  ],
  sequence: [
    { id: 'sequence-participant', get label() { return t("参与者"); }, get description() { return t("添加系统或组件"); }, icon: Square },
    { id: 'sequence-actor', get label() { return t("角色"); }, get description() { return t("添加用户或外部角色"); }, icon: Circle },
  ],
  state: [
    { id: 'state-state', get label() { return t("状态"); }, get description() { return t("添加普通状态"); }, icon: Square },
    { id: 'state-start', get label() { return t("起点"); }, get description() { return t("连接到当前状态"); }, icon: Circle, requiresSelection: true },
    { id: 'state-end', get label() { return t("终点"); }, get description() { return t("从当前状态连接"); }, icon: Circle, requiresSelection: true },
  ],
  class: [{ id: 'class-class', get label() { return t("类"); }, get description() { return t("添加类或接口"); }, icon: Square }],
  er: [{ id: 'er-entity', get label() { return t("实体"); }, get description() { return t("添加数据实体"); }, icon: Database }],
  mindmap: [{ id: 'mind-topic', get label() { return t("主题"); }, get description() { return t("添加子主题"); }, icon: Circle }],
  gantt: [
    { id: 'gantt-task', get label() { return t("任务"); }, get description() { return t("添加普通任务"); }, icon: Square },
    { id: 'gantt-milestone', get label() { return t("里程碑"); }, get description() { return t("添加里程碑任务"); }, icon: Diamond },
  ],
};

const EDGE_OPTIONS: Array<{ value: MermaidEdgeStyle; label: string }> = [
  { value: 'arrow', get label() { return t("箭头"); } },
  { value: 'line', get label() { return t("直线"); } },
  { value: 'dotted', get label() { return t("虚线"); } },
  { value: 'thick', get label() { return t("强调"); } },
];

const DIRECTION_OPTIONS: Array<{ value: MermaidFlowDirection; label: string; icon: typeof ArrowDown }> = [
  { value: 'TD', get label() { return t("向下"); }, icon: ArrowDown },
  { value: 'LR', get label() { return t("向右"); }, icon: ArrowRight },
  { value: 'BT', get label() { return t("向上"); }, icon: ArrowUp },
  { value: 'RL', get label() { return t("向左"); }, icon: ArrowLeft },
];

const QUICK_ADD_OPTIONS: Array<{ value: QuickAddDirection; label: string; icon: typeof ArrowDown }> = [
  { value: 'top', get label() { return t("在上方创建并连接"); }, icon: ArrowUp },
  { value: 'right', get label() { return t("在右侧创建并连接"); }, icon: ArrowRight },
  { value: 'bottom', get label() { return t("在下方创建并连接"); }, icon: ArrowDown },
  { value: 'left', get label() { return t("在左侧创建并连接"); }, icon: ArrowLeft },
];

const KIND_COPY: Record<MermaidFlowGraph['kind'], {
  node: string;
  nodes: string;
  edge: string;
  edges: string;
  add: string;
  connect: string;
  empty: string;
  newLabel: string;
}> = {
  flowchart: { get node() { return t("节点"); }, get nodes() { return t("节点"); }, get edge() { return t("连线"); }, get edges() { return t("连线"); }, get add() { return t("节点"); }, get connect() { return t("连线模式"); }, get empty() { return t("添加第一个节点"); }, get newLabel() { return t("新节点"); } },
  sequence: { get node() { return t("参与者"); }, get nodes() { return t("参与者"); }, get edge() { return t("消息"); }, get edges() { return t("消息"); }, get add() { return t("参与者"); }, get connect() { return t("发送消息"); }, get empty() { return t("添加第一个参与者"); }, get newLabel() { return t("新参与者"); } },
  state: { get node() { return t("状态"); }, get nodes() { return t("状态"); }, get edge() { return t("转换"); }, get edges() { return t("转换"); }, get add() { return t("状态"); }, get connect() { return t("添加转换"); }, get empty() { return t("添加第一个状态"); }, get newLabel() { return t("新状态"); } },
  class: { get node() { return t("类"); }, get nodes() { return t("类"); }, get edge() { return t("关系"); }, get edges() { return t("关系"); }, get add() { return t("类"); }, get connect() { return t("添加关系"); }, get empty() { return t("添加第一个类"); }, get newLabel() { return t("新类"); } },
  er: { get node() { return t("实体"); }, get nodes() { return t("实体"); }, get edge() { return t("关系"); }, get edges() { return t("关系"); }, get add() { return t("实体"); }, get connect() { return t("添加关系"); }, get empty() { return t("添加第一个实体"); }, get newLabel() { return t("新实体"); } },
  mindmap: { get node() { return t("主题"); }, get nodes() { return t("主题"); }, get edge() { return t("父子关系"); }, get edges() { return t("父子关系"); }, get add() { return t("主题"); }, get connect() { return t("设置父子"); }, get empty() { return t("添加根主题"); }, get newLabel() { return t("新主题"); } },
  gantt: { get node() { return t("任务"); }, get nodes() { return t("任务"); }, get edge() { return t("依赖"); }, get edges() { return t("依赖"); }, get add() { return t("任务"); }, get connect() { return t("添加依赖"); }, get empty() { return t("添加第一个任务"); }, get newLabel() { return t("新任务"); } },
};

const SEQUENCE_MESSAGE_OPTIONS = [
  { value: '->>', get label() { return t("实线消息"); } },
  { value: '-->>', get label() { return t("返回消息"); } },
  { value: '->', get label() { return t("开放箭头"); } },
  { value: '-->', get label() { return t("虚线开放箭头"); } },
  { value: '-)', get label() { return t("异步消息"); } },
  { value: '--)', get label() { return t("异步返回"); } },
  { value: '-x', get label() { return t("失败消息"); } },
  { value: '--x', get label() { return t("虚线失败"); } },
  { value: '<<->>', get label() { return t("双向消息"); } },
  { value: '<<-->>', get label() { return t("虚线双向"); } },
] as const;

const CLASS_RELATION_OPTIONS = [
  { value: '-->', get label() { return t("关联"); } },
  { value: '--', get label() { return t("连接"); } },
  { value: '<|--', get label() { return t("继承"); } },
  { value: '*--', get label() { return t("组合"); } },
  { value: 'o--', get label() { return t("聚合"); } },
  { value: '..>', get label() { return t("依赖"); } },
  { value: '..|>', get label() { return t("实现"); } },
  { value: '..', get label() { return t("虚线连接"); } },
] as const;

const ER_CARDINALITIES = [
  { value: 'one', get label() { return t("一"); } },
  { value: 'zero-one', get label() { return t("零或一"); } },
  { value: 'one-many', get label() { return t("一或多"); } },
  { value: 'zero-many', get label() { return t("零或多"); } },
] as const;

type ErCardinality = typeof ER_CARDINALITIES[number]['value'];

const ER_LEFT_TOKEN: Record<ErCardinality, string> = {
  one: '||',
  'zero-one': '|o',
  'one-many': '}|',
  'zero-many': '}o',
};

const ER_RIGHT_TOKEN: Record<ErCardinality, string> = {
  one: '||',
  'zero-one': 'o|',
  'one-many': '|{',
  'zero-many': 'o{',
};

const GANTT_STATUS_OPTIONS = [
  { value: 'active', get label() { return t("进行中"); } },
  { value: 'done', get label() { return t("已完成"); } },
  { value: 'crit', get label() { return t("关键"); } },
  { value: 'milestone', get label() { return t("里程碑"); } },
] as const;

const nodeSize = mermaidCanvasNodeSize;

function clampPosition(
  node: MermaidFlowNode,
  point: Point,
  kind: MermaidFlowGraph['kind'],
  stageSize = { width: STAGE_WIDTH, height: STAGE_HEIGHT },
): Point {
  const size = nodeSize(node, kind);
  return {
    x: Math.max(18, Math.min(stageSize.width - size.width - 18, point.x)),
    y: Math.max(18, Math.min(stageSize.height - size.height - 18, point.y)),
  };
}

function clampSequenceParticipantPosition(
  graph: MermaidFlowGraph,
  positions: NodePositions,
  node: MermaidFlowNode,
  desiredX: number,
  stageSize: { width: number; height: number },
): Point {
  const current = positions[node.id] ?? { x: 18, y: 58 };
  const size = nodeSize(node, graph.kind);
  return {
    // Participants can cross one another while dragging. Their declaration
    // order is reconciled on pointer-up, instead of making the object appear
    // stuck between its former neighbours.
    x: Math.max(18, Math.min(stageSize.width - size.width - 18, desiredX)),
    y: current.y,
  };
}

function clampZoom(value: number) {
  return Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, Math.round(value * 1000) / 1000));
}

function layoutOffsetWithin(element: HTMLElement, ancestor: HTMLElement) {
  let x = 0;
  let y = 0;
  let current: HTMLElement | null = element;
  while (current && current !== ancestor) {
    x += current.offsetLeft;
    y += current.offsetTop;
    current = current.offsetParent as HTMLElement | null;
  }
  if (current === ancestor) return { x, y };
  const ancestorRect = ancestor.getBoundingClientRect();
  const elementRect = element.getBoundingClientRect();
  return {
    x: elementRect.left - ancestorRect.left + ancestor.scrollLeft,
    y: elementRect.top - ancestorRect.top + ancestor.scrollTop,
  };
}

function applyViewportTarget(viewport: HTMLDivElement, stage: HTMLDivElement, target: ViewportTarget, zoom: number) {
  const stageOffset = layoutOffsetWithin(stage, viewport);
  viewport.scrollLeft = Math.max(0, stageOffset.x + target.canvasX * zoom
    - (target.kind === 'anchor' ? target.viewportX : viewport.clientWidth / 2));
  viewport.scrollTop = Math.max(0, stageOffset.y + target.canvasY * zoom
    - (target.kind === 'anchor' ? target.viewportY : viewport.clientHeight / 2));
}

function nextEdgeId(edges: MermaidFlowEdge[]) {
  let index = edges.length + 1;
  const existing = new Set(edges.map((edge) => edge.id));
  while (existing.has(`edge-${index}`)) index += 1;
  return `edge-${index}`;
}

function defaultNode(kind: MermaidFlowGraph['kind'], id: string, graph: MermaidFlowGraph, selectedNode: MermaidFlowNode | null): MermaidFlowNode {
  const base: MermaidFlowNode = { id, label: KIND_COPY[kind].newLabel, shape: 'rectangle' };
  if (kind === 'sequence') return { ...base, data: { ref: id, sequenceType: 'participant' } };
  if (kind === 'state') return { ...base, shape: 'rounded', data: { ref: id, stateRole: 'state' } };
  if (kind === 'class' || kind === 'er') return { ...base, data: { ref: id, details: [] } };
  if (kind === 'mindmap') return { ...base, shape: 'rounded', data: { ref: id, mindRoot: graph.nodes.length === 0 } };
  if (kind === 'gantt') {
    const fallbackSection = selectedNode?.data?.ganttSection
      ?? [...graph.nodes].reverse().find((node) => node.data?.ganttSection)?.data?.ganttSection
      ?? t("未分组");
    return {
      ...base,
      data: {
        ref: id,
        ganttSection: fallbackSection,
        ganttStatuses: [],
        ganttStart: suggestGanttStart(graph),
        ganttTiming: ['1d'],
      },
    };
  }
  return base;
}

function applyNodePreset(node: MermaidFlowNode, presetId?: CanvasNodePresetId): MermaidFlowNode {
  if (!presetId) return node;
  if (presetId === 'flow-process') return { ...node, label: t("新流程"), shape: 'rectangle' };
  if (presetId === 'flow-decision') return { ...node, label: t("新判断"), shape: 'decision' };
  if (presetId === 'flow-data') return { ...node, label: t("新数据"), shape: 'database' };
  if (presetId === 'flow-terminal') return { ...node, label: t("开始 / 结束"), shape: 'terminal' };
  if (presetId === 'sequence-participant') {
    return { ...node, label: t("新参与者"), shape: 'rectangle', data: { ...node.data, sequenceType: 'participant' } };
  }
  if (presetId === 'sequence-actor') {
    return { ...node, label: t("新角色"), shape: 'terminal', data: { ...node.data, sequenceType: 'actor' } };
  }
  if (presetId === 'state-state') {
    return { ...node, label: t("新状态"), shape: 'rounded', data: { ...node.data, stateRole: 'state' } };
  }
  if (presetId === 'state-start') {
    return { ...node, label: t("开始"), shape: 'circle', data: { ...node.data, ref: '[*]', stateRole: 'start' } };
  }
  if (presetId === 'state-end') {
    return { ...node, label: t("结束"), shape: 'circle', data: { ...node.data, ref: '[*]', stateRole: 'end' } };
  }
  if (presetId === 'class-class') return { ...node, label: t("新类"), shape: 'rectangle', data: { ...node.data, details: [] } };
  if (presetId === 'er-entity') return { ...node, label: t("新实体"), shape: 'rectangle', data: { ...node.data, details: [] } };
  if (presetId === 'mind-topic') return { ...node, label: t("新主题"), shape: 'rounded' };
  if (presetId === 'gantt-milestone') {
    const statuses = new Set(node.data?.ganttStatuses ?? []);
    statuses.add('milestone');
    return { ...node, label: t("新里程碑"), shape: 'rounded', data: { ...node.data, ganttStatuses: [...statuses], ganttTiming: ['0d'] } };
  }
  if (presetId === 'gantt-task') return { ...node, label: t("新任务"), shape: 'rounded' };
  return node;
}

function defaultQuickPreset(kind: MermaidFlowGraph['kind']): CanvasNodePresetId {
  if (kind === 'flowchart') return 'flow-process';
  if (kind === 'sequence') return 'sequence-participant';
  if (kind === 'state') return 'state-state';
  if (kind === 'class') return 'class-class';
  if (kind === 'er') return 'er-entity';
  if (kind === 'mindmap') return 'mind-topic';
  return 'gantt-task';
}

function defaultEdge(kind: MermaidFlowGraph['kind'], id: string, from: string, to: string): MermaidFlowEdge {
  if (kind === 'sequence') return { id, from, to, label: t("新消息"), style: 'arrow', data: { token: '->>' } };
  if (kind === 'state') return { id, from, to, label: '', style: 'arrow', data: { token: '-->' } };
  if (kind === 'class') return { id, from, to, label: '', style: 'arrow', data: { token: '-->' } };
  if (kind === 'er') return { id, from, to, label: '', style: 'line', data: { token: '||--o{' } };
  if (kind === 'mindmap') return { id, from, to, label: '', style: 'line', data: { token: 'child' } };
  if (kind === 'gantt') return { id, from, to, label: '', style: 'dotted', data: { token: 'after' } };
  return { id, from, to, label: '', style: 'arrow' };
}

function parseClassToken(token = '-->') {
  const match = token.match(/^(?:"([^"]*)"\s+)?(<\|--|\*--|o--|-->|--|\.\.\|>|\.\.>|\.\.)(?:\s+"([^"]*)")?$/);
  return {
    fromMultiplicity: match?.[1],
    relation: match?.[2] ?? '-->',
    toMultiplicity: match?.[3],
  };
}

type ClassRelationMarker = 'none' | 'open' | 'triangle' | 'diamond' | 'filled-diamond';

function classRelationMarkers(relation: string): [ClassRelationMarker, ClassRelationMarker] {
  switch (relation) {
    case '<|--': return ['triangle', 'none'];
    case '*--': return ['filled-diamond', 'none'];
    case 'o--': return ['diamond', 'none'];
    case '..|>': return ['none', 'triangle'];
    case '-->':
    case '..>': return ['none', 'open'];
    default: return ['none', 'none'];
  }
}

function classRelationLabel(token = '-->') {
  const relation = parseClassToken(token).relation;
  return CLASS_RELATION_OPTIONS.find((option) => option.value === relation)?.label ?? relation;
}

function replaceClassRelation(token: string | undefined, relation: string) {
  const parsed = parseClassToken(token);
  return `${parsed.fromMultiplicity ? `"${parsed.fromMultiplicity}" ` : ''}${relation}${parsed.toMultiplicity ? ` "${parsed.toMultiplicity}"` : ''}`;
}

function replaceClassMultiplicity(token: string | undefined, side: 'from' | 'to', value: string) {
  const parsed = parseClassToken(token);
  const safeValue = value.replace(/["\r\n]/g, '').trim();
  const fromMultiplicity = side === 'from' ? safeValue || undefined : parsed.fromMultiplicity;
  const toMultiplicity = side === 'to' ? safeValue || undefined : parsed.toMultiplicity;
  return `${fromMultiplicity ? `"${fromMultiplicity}" ` : ''}${parsed.relation}${toMultiplicity ? ` "${toMultiplicity}"` : ''}`;
}

function reverseClassToken(token?: string) {
  const parsed = parseClassToken(token);
  return `${parsed.toMultiplicity ? `"${parsed.toMultiplicity}" ` : ''}${parsed.relation}${parsed.fromMultiplicity ? ` "${parsed.fromMultiplicity}"` : ''}`;
}

function parseErToken(token = '||--o{'): { from: ErCardinality; to: ErCardinality; identifying: boolean } {
  const match = token.match(/^(\|\||\|o|\}\||\}o)(--|\.\.)(\|\||o\||\|\{|o\{)$/);
  if (!match) return { from: 'one', to: 'zero-many', identifying: true };
  const from = (Object.entries(ER_LEFT_TOKEN).find(([, value]) => value === match[1])?.[0] ?? 'one') as ErCardinality;
  const to = (Object.entries(ER_RIGHT_TOKEN).find(([, value]) => value === match[3])?.[0] ?? 'zero-many') as ErCardinality;
  return { from, to, identifying: match[2] === '--' };
}

function makeErToken(from: ErCardinality, to: ErCardinality, identifying: boolean) {
  return `${ER_LEFT_TOKEN[from]}${identifying ? '--' : '..'}${ER_RIGHT_TOKEN[to]}`;
}

function reverseErToken(token?: string) {
  const parsed = parseErToken(token);
  return makeErToken(parsed.to, parsed.from, parsed.identifying);
}

function erRelationLabel(token?: string) {
  const parsed = parseErToken(token);
  const from = ER_CARDINALITIES.find((option) => option.value === parsed.from)?.label;
  const to = ER_CARDINALITIES.find((option) => option.value === parsed.to)?.label;
  return `${from} → ${to}`;
}

function nodeDisplayLabel(node: MermaidFlowNode, kind: MermaidFlowGraph['kind']) {
  // Pseudostates have no source label. Translate their UI name without changing
  // graph data or translating ordinary state names supplied by the user.
  if (kind === 'state') {
    if (node.data?.stateRole === 'start') return t("开始");
    if (node.data?.stateRole === 'end') return t("结束");
  }
  return node.label;
}

function nodeMeta(node: MermaidFlowNode, kind: MermaidFlowGraph['kind']) {
  if (kind === 'sequence') return node.data?.sequenceType === 'actor' ? t("角色") : t("参与者");
  if (kind === 'state') {
    if (node.data?.stateRole === 'start') return t("开始状态");
    if (node.data?.stateRole === 'end') return t("结束状态");
    return t("状态");
  }
  if (kind === 'class') return t("类 · {0}", node.data?.ref ?? node.id);
  if (kind === 'er') return t("实体 · {0}", node.data?.ref ?? node.id);
  if (kind === 'mindmap') return node.data?.mindRoot ? t("根主题") : t("子主题");
  if (kind === 'gantt') {
    const statuses = node.data?.ganttStatuses ?? [];
    const status = statuses.includes('done') ? t("已完成") : statuses.includes('active') ? t("进行中") : statuses.includes('milestone') ? t("里程碑") : t("任务");
    return `${node.data?.ganttSection || t("未分组")} · ${status}`;
  }
  return node.id;
}

function nextSemanticRef(nodes: MermaidFlowNode[], prefix: string) {
  const used = new Set(nodes.flatMap((node) => [node.id, node.data?.ref].filter((value): value is string => Boolean(value))));
  let index = nodes.length + 1;
  while (used.has(`${prefix}${index}`)) index += 1;
  return `${prefix}${index}`;
}

function ensureGanttStarts(graph: MermaidFlowGraph, nodes: MermaidFlowNode[], edges: MermaidFlowEdge[]) {
  const candidateGraph = { ...graph, nodes, edges };
  // Keep the previous schedule anchor even when this edit removes or converts
  // the final independent task; candidateGraph would otherwise suggest today.
  const fallbackStart = suggestGanttStart(graph) || suggestGanttStart(candidateGraph);
  if (!fallbackStart) return nodes;
  const dependentIds = new Set(edges.map((edge) => edge.to));
  return nodes.map((node) => dependentIds.has(node.id) || node.data?.ganttStart
    ? node
    : { ...node, data: { ...node.data, ganttStart: fallbackStart } });
}

export default function MermaidCanvasEditor({ active = true, suspended = false, externalRevision = 0, graph, onChange }: MermaidCanvasEditorProps) {
  useLocale();
  const canvasId = useId().replace(/:/g, '');
  const markerId = `canvas-arrow-${canvasId}`;
  const crossMarkerId = `canvas-cross-${canvasId}`;
  const asyncMarkerId = `canvas-async-${canvasId}`;
  const sketchFilterId = `canvas-sketch-${canvasId}`;
  const viewportRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const revealNodeRef = useRef<string | null>(null);
  const selectionAnchorRef = useRef<{ left: number; top: number } | null>(null);
  const quickAddPressRef = useRef<HTMLButtonElement | null>(null);
  const labelEditRef = useRef<CanvasLabelEdit<CanvasSnapshot> | null>(null);
  const editorRef = useRef<HTMLDivElement>(null);
  const [canvasLayout, setCanvasLayout] = useState<MermaidCanvasLayout>(() => layoutMermaidGraph(graph));
  const { positions, routes, width: stageWidth, height: stageHeight } = canvasLayout;
  const [handTool, setHandTool] = useState(false);
  const [finderOpen, setFinderOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const finderTrigger = useRef<HTMLButtonElement>(null);
  const finderOpener = useRef<HTMLElement | null>(null);
  const closeFinder = useCallback(() => setFinderOpen(false), []);
  const [marquee, setMarquee] = useState<Marquee | null>(null);
  const marqueeRef = useRef<Marquee | null>(null);
  const [selection, setSelection] = useState<Selection>(null);
  const [editingNodeId, setEditingNodeId] = useState<string | null>(null);
  const [editingEdgeId, setEditingEdgeId] = useState<string | null>(null);
  const [dragging, setDragging] = useState<DragState | null>(null);
  const [resizing, setResizing] = useState<ResizeState | null>(null);
  const [connectionDrag, setConnectionDrag] = useState<ConnectionDrag | null>(null);
  const [connectMode, setConnectMode] = useState(false);
  const [connectingFrom, setConnectingFrom] = useState<string | null>(null);
  const [connectionIssue, setConnectionIssue] = useState<CanvasConnectionIssue | null>(null);
  const [zoom, setZoom] = useState(0.9);
  const [canvasStyle, setCanvasStyle] = useState<CanvasViewStyle>('standard');
  const [snapToGrid, setSnapToGrid] = useState(true);
  const [alignmentGuides, setAlignmentGuides] = useState<MermaidCanvasAlignmentGuides>({});
  const [spacePressed, setSpacePressed] = useState(false);
  const [panning, setPanning] = useState(false);
  const [historyStatus, setHistoryStatus] = useState({ undo: 0, redo: 0 });
  const groupBounds = mermaidGroupBounds(graph, positions);
  const nodeSignature = graph.nodes.map((node) => node.id).join('|');
  const layoutSignature = graphLayoutSignature(graph);
  const nodeGeometrySignature = graphNodeGeometrySignature(graph);
  const previousGraphShape = useRef({
    kind: graph.kind,
    direction: graph.direction,
    nodeSignature,
    layoutSignature,
    nodeGeometrySignature,
  });
  const shouldCenterViewport = useRef(true);
  const shouldAutoFitViewport = useRef(true);
  const initialViewportRef = useRef(true);
  const blankClickCountRef = useRef(0);
  const pointerStartedOnObject = useRef(false);
  const zoomRef = useRef(zoom);
  const spacePressedRef = useRef(false);
  const panStateRef = useRef<PanState | null>(null);
  const draggingRef = useRef<DragState | null>(null);
  const resizingRef = useRef<ResizeState | null>(null);
  const connectionDragRef = useRef<ConnectionDrag | null>(null);
  const suppressConnectionClickRef = useRef(false);
  const interactionCaptureRef = useRef<{ pointerId: number; element: HTMLElement | SVGElement } | null>(null);
  const didPanRef = useRef(false);
  const pendingViewportRef = useRef<PendingViewport | null>(null);
  const zoomAtPointRef = useRef<(nextZoom: number, clientX: number, clientY: number) => void>(() => undefined);
  const undoStackRef = useRef<CanvasSnapshot[]>([]);
  const redoStackRef = useRef<CanvasSnapshot[]>([]);
  const propertyEditRef = useRef<CanvasPropertyEdit | null>(null);
  const gestureHistoryRef = useRef<{ pointerId: number; snapshot: CanvasSnapshot; undo: CanvasSnapshot[]; redo: CanvasSnapshot[] } | null>(null);
  const onChangeRef = useRef(onChange);
  const currentGraphRef = useRef(graph);
  const layoutRef = useRef(canvasLayout);
  const restoredGraphRef = useRef<MermaidFlowGraph | null>(null);
  useLayoutEffect(() => { layoutRef.current = canvasLayout; }, [canvasLayout]);
  const pointerHandlersRef = useRef<{ move: (event: PointerEvent) => void; up: (event: PointerEvent) => void; cancel: (event: PointerEvent) => void } | null>(null);
  const addConnectionRef = useRef<(from: string, to: string, timelineY?: number) => void>(() => undefined);
  const beginConnectionFromRef = useRef<(nodeId: string) => void>(() => undefined);

  useLayoutEffect(() => {
    currentGraphRef.current = graph;
    onChangeRef.current = onChange;
  }, [graph, onChange]);

  function updateHistoryStatus() {
    setHistoryStatus({ undo: undoStackRef.current.length, redo: redoStackRef.current.length });
  }

  const finishPropertyEdit = useCallback(() => {
    const edit = propertyEditRef.current;
    propertyEditRef.current = null;
    if (!edit || JSON.stringify(currentGraphRef.current) !== JSON.stringify(edit.snapshot.graph)) return;
    // Local text undo can return to the starting value. An empty transaction
    // must neither leave an extra canvas undo step nor discard an older redo.
    undoStackRef.current = edit.undo;
    redoStackRef.current = edit.redo;
    layoutRef.current = edit.snapshot.layout;
    setCanvasLayout(edit.snapshot.layout);
    setHistoryStatus({ undo: edit.undo.length, redo: edit.redo.length });
  }, []);
  const propertyInputEvents = { onFocus: finishPropertyEdit, onBlur: finishPropertyEdit };

  function recordCanvasHistory() {
    finishPropertyEdit();
    undoStackRef.current.push({ graph: currentGraphRef.current, layout: layoutRef.current });
    if (undoStackRef.current.length > 80) undoStackRef.current.shift();
    redoStackRef.current = [];
    updateHistoryStatus();
  }

  function recordGestureHistory(pointerId: number) {
    if (gestureHistoryRef.current) return;
    finishPropertyEdit();
    gestureHistoryRef.current = {
      pointerId, snapshot: { graph: currentGraphRef.current, layout: layoutRef.current },
      undo: [...undoStackRef.current], redo: [...redoStackRef.current],
    };
    recordCanvasHistory();
  }

  function commitGraph(nextGraph: MermaidFlowGraph, recordHistory = true, insertionDirection?: MermaidFlowGraph['direction'], editBase?: MermaidFlowGraph) {
    const current = currentGraphRef.current;
    // The parent serializes first; a rejected edit must never enter undo/redo.
    if (!onChange(nextGraph, editBase)) return false;
    if (JSON.stringify(current) === JSON.stringify(nextGraph)) return true;
    if (recordHistory) {
      recordCanvasHistory();
    }
    const groupedLayout = reconcileMermaidCanvasGroups(current, nextGraph, layoutRef.current, insertionDirection);
    if (groupedLayout) {
      layoutRef.current = groupedLayout;
      setCanvasLayout(groupedLayout);
      shouldCenterViewport.current = true;
      shouldAutoFitViewport.current = true;
    }
    currentGraphRef.current = nextGraph;
    updateHistoryStatus();
    return true;
  }

  function commitPropertyGraph(key: string, nextGraph: MermaidFlowGraph) {
    if (propertyEditRef.current?.key !== key) finishPropertyEdit();
    const firstChange = !propertyEditRef.current;
    const changed = JSON.stringify(currentGraphRef.current) !== JSON.stringify(nextGraph);
    const edit = firstChange && changed ? {
      key, snapshot: { graph: currentGraphRef.current, layout: layoutRef.current },
      undo: [...undoStackRef.current], redo: [...redoStackRef.current],
    } : null;
    const accepted = commitGraph(nextGraph, firstChange, undefined, propertyEditRef.current?.snapshot.graph);
    // Rejected drafts and unchanged values do not consume the first boundary.
    if (accepted && edit) propertyEditRef.current = edit;
    return accepted;
  }

  function undoGraphChange() {
    finishPropertyEdit();
    const cancelledGesture = gestureHistoryRef.current !== null;
    cancelPointerInteractions();
    if (cancelledGesture) return;
    const previous = undoStackRef.current.pop();
    if (!previous) return;
    redoStackRef.current.push({ graph: currentGraphRef.current, layout: layoutRef.current });
    currentGraphRef.current = previous.graph;
    restoredGraphRef.current = previous.graph === graph ? null : previous.graph;
    layoutRef.current = previous.layout;
    setCanvasLayout(previous.layout);
    labelEditRef.current = null;
    setSelection(current => reconcileCanvasHistorySelection(current, previous.graph));
    setEditingNodeId(null);
    setEditingEdgeId(null);
    updateHistoryStatus();
    onChange(previous.graph);
  }

  function redoGraphChange() {
    finishPropertyEdit();
    const cancelledGesture = gestureHistoryRef.current !== null;
    cancelPointerInteractions();
    if (cancelledGesture) return;
    const next = redoStackRef.current.pop();
    if (!next) return;
    undoStackRef.current.push({ graph: currentGraphRef.current, layout: layoutRef.current });
    currentGraphRef.current = next.graph;
    restoredGraphRef.current = next.graph === graph ? null : next.graph;
    layoutRef.current = next.layout;
    setCanvasLayout(next.layout);
    labelEditRef.current = null;
    setSelection(current => reconcileCanvasHistorySelection(current, next.graph));
    setEditingNodeId(null);
    setEditingEdgeId(null);
    updateHistoryStatus();
    onChange(next.graph);
  }

  function setPositions(update: NodePositions | ((current: NodePositions) => NodePositions)) {
    setCanvasLayout((current) => {
      const next = safeCanvasRecord(typeof update === 'function' ? update(current.positions) : update);
      const moved = new Set(Object.keys(next).filter((id) => next[id].x !== current.positions[id]?.x || next[id].y !== current.positions[id]?.y));
      const routes = safeCanvasRecord(current.routes);
      for (const edge of currentGraphRef.current.edges) {
        if (moved.has(edge.from) || moved.has(edge.to)) delete routes[edge.id];
      }
      return { ...current, positions: next, routes, ...expandedMermaidCanvasStage(currentGraphRef.current, next, current) };
    });
  }

  const releaseInteractionCapture = useCallback((pointerId?: number) => {
    const capture = interactionCaptureRef.current;
    if (!capture || (pointerId !== undefined && capture.pointerId !== pointerId)) return;
    interactionCaptureRef.current = null;
    try {
      if (capture.element.hasPointerCapture(capture.pointerId)) capture.element.releasePointerCapture(capture.pointerId);
    } catch {
      // Pointer capture may already have been released by the WebView.
    }
  }, []);

  const captureInteractionPointer = useCallback((element: HTMLElement | SVGElement, pointerId: number) => {
    releaseInteractionCapture();
    try {
      element.setPointerCapture(pointerId);
      interactionCaptureRef.current = { pointerId, element };
    } catch {
      interactionCaptureRef.current = null;
    }
  }, [releaseInteractionCapture]);

  const finishMarqueeByPointerId = useCallback((pointerId?: number) => {
    const box = marqueeRef.current;
    if (!box || (pointerId !== undefined && box.pointerId !== pointerId)) return;
    marqueeRef.current = null;
    setMarquee(null);
    const viewport = viewportRef.current;
    try {
      if (viewport?.hasPointerCapture(box.pointerId)) viewport.releasePointerCapture(box.pointerId);
    } catch {
      // The WebView may already have released capture outside the viewport.
    }
    window.setTimeout(() => { didPanRef.current = false; }, 0);
  }, []);

  const cancelPointerInteractions = useCallback((pointerId?: number) => {
    quickAddPressRef.current = null;
    const gesture = gestureHistoryRef.current;
    if (gesture && (pointerId === undefined || gesture.pointerId === pointerId)) {
      gestureHistoryRef.current = null;
      const changedGraph = currentGraphRef.current !== gesture.snapshot.graph;
      currentGraphRef.current = gesture.snapshot.graph;
      layoutRef.current = gesture.snapshot.layout;
      setCanvasLayout(gesture.snapshot.layout);
      undoStackRef.current = gesture.undo;
      redoStackRef.current = gesture.redo;
      setHistoryStatus({ undo: gesture.undo.length, redo: gesture.redo.length });
      if (changedGraph) {
        restoredGraphRef.current = gesture.snapshot.graph;
        onChangeRef.current(gesture.snapshot.graph);
      }
    }
    finishMarqueeByPointerId(pointerId);
    const activeDrag = draggingRef.current;
    if (activeDrag && (pointerId === undefined || activeDrag.pointerId === pointerId)) {
      draggingRef.current = null;
      setDragging(null);
      setAlignmentGuides({});
    }
    const activeResize = resizingRef.current;
    if (activeResize && (pointerId === undefined || activeResize.pointerId === pointerId)) {
      resizingRef.current = null;
      setResizing(null);
    }
    const activeConnection = connectionDragRef.current;
    if (activeConnection && (pointerId === undefined || activeConnection.pointerId === pointerId)) {
      if (activeConnection.source === 'lifeline') suppressConnectionClickRef.current = true;
      connectionDragRef.current = null;
      setConnectionDrag(null);
    }
    releaseInteractionCapture(pointerId);
  }, [releaseInteractionCapture, finishMarqueeByPointerId]);

  const finishViewportPanByPointerId = useCallback((pointerId?: number) => {
    const pan = panStateRef.current;
    if (!pan || (pointerId !== undefined && pan.pointerId !== pointerId)) return;
    const viewport = viewportRef.current;
    panStateRef.current = null;
    setPanning(false);
    try {
      if (viewport?.hasPointerCapture(pan.pointerId)) viewport.releasePointerCapture(pan.pointerId);
    } catch {
      // Pointer capture may already have been released by the WebView.
    }
    window.setTimeout(() => { didPanRef.current = false; }, 0);
  }, []);

  const externalRevisionRef = useRef(externalRevision);
  useLayoutEffect(() => {
    if (externalRevisionRef.current === externalRevision) return;
    externalRevisionRef.current = externalRevision;
    // The source editor has committed a new graph. Old canvas undo snapshots
    // must never silently overwrite that external edit.
    gestureHistoryRef.current = null;
    cancelPointerInteractions();
    finishViewportPanByPointerId();
    undoStackRef.current = [];
    redoStackRef.current = [];
    propertyEditRef.current = null;
    labelEditRef.current = null;
    setHistoryStatus({ undo: 0, redo: 0 });
    setSelection(null);
    setEditingNodeId(null);
    setEditingEdgeId(null);
    setConnectingFrom(null);
    setConnectMode(false);
    setConnectionIssue(null);
  }, [externalRevision, cancelPointerInteractions, finishViewportPanByPointerId]);

  function applyAutomaticLayout() {
    finishPropertyEdit();
    const nextLayout = layoutMermaidGraph(graph);
    // Repeating the same arrangement may recenter the view, but it must not
    // consume an undo step or discard a redo that still applies to the graph.
    if (JSON.stringify(nextLayout) !== JSON.stringify(layoutRef.current)) {
      recordCanvasHistory();
    }
    layoutRef.current = nextLayout;
    shouldCenterViewport.current = true;
    shouldAutoFitViewport.current = true;
    setCanvasLayout(nextLayout);
  }

  useLayoutEffect(() => {
    if (!active || suspended) return;
    if (editorRef.current?.contains(document.activeElement)) return;
    editorRef.current?.focus({ preventScroll: true });
  }, [active, suspended]);

  useEffect(() => {
    const previous = previousGraphShape.current;
    const kindChanged = previous.kind !== graph.kind;
    const directionChanged = previous.direction !== graph.direction;
    const nodesChanged = previous.nodeSignature !== nodeSignature;
    const layoutChanged = previous.layoutSignature !== layoutSignature;
    const nodeGeometryChanged = !nodesChanged && previous.nodeGeometrySignature !== nodeGeometrySignature;
    previousGraphShape.current = {
      kind: graph.kind,
      direction: graph.direction,
      nodeSignature,
      layoutSignature,
      nodeGeometrySignature,
    };
    if (restoredGraphRef.current === graph) {
      restoredGraphRef.current = null;
      return;
    }
    if (kindChanged || directionChanged) {
      shouldCenterViewport.current = true;
    }
    if (kindChanged || directionChanged) {
      shouldAutoFitViewport.current = true;
    }
    if (kindChanged) {
      undoStackRef.current = [];
      redoStackRef.current = [];
      propertyEditRef.current = null;
      updateHistoryStatus();
      setSelection(null);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      cancelPointerInteractions();
      setConnectMode(false);
      setConnectionIssue(null);
      setConnectingFrom(null);
    }
    if (kindChanged || directionChanged) {
      setCanvasLayout(layoutMermaidGraph(graph));
    } else if (nodeGeometryChanged) {
      setCanvasLayout((current) => {
        // Geometry changes come from direct manipulation (resize) or inline
        // editing. Keep the manually arranged positions stable even after the
        // pointer is released; an automatic collision layout here makes the
        // object jump away from the cursor at the end of a resize.
        return {
          ...current,
          ...expandedMermaidCanvasStage(graph, current.positions, current),
          routes: safeCanvasRecord(),
        };
      });
    } else if (nodesChanged) {
      setCanvasLayout((current) => reconcileMermaidCanvasNodes(graph, current));
    } else if (layoutChanged) {
      if (graph.kind === 'sequence') {
        const laidOut = layoutMermaidGraph(graph);
        // Parsed source can change outside the canvas; reconcile that external graph while retaining manual positions.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setCanvasLayout((current) => {
          const next = safeCanvasRecord<Point>();
          let maxX = 0;
          for (const node of graph.nodes) {
            const position = current.positions[node.id] ?? laidOut.positions[node.id];
            if (!position) continue;
            next[node.id] = position;
            maxX = Math.max(maxX, position.x + nodeSize(node, graph.kind).width);
          }
          return {
            positions: next,
            routes: safeCanvasRecord(),
            width: Math.max(laidOut.width, Math.ceil(maxX + MERMAID_STAGE_PADDING)),
            height: laidOut.height,
          };
        });
        return;
      }
      // Preserve manually arranged nodes during ordinary canvas edits. Routes
      // are invalidated so changed edges fall back to live geometry until the
      // user explicitly chooses “自动排列”.
      setCanvasLayout((current) => ({ ...current, routes: safeCanvasRecord() }));
    }
  }, [cancelPointerInteractions, graph, layoutSignature, nodeGeometrySignature, nodeSignature]);

  useLayoutEffect(() => {
    if (!active) {
      finishPropertyEdit();
      cancelPointerInteractions();
      finishViewportPanByPointerId(panStateRef.current?.pointerId);
      return;
    }
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage || !viewport.clientWidth || !viewport.clientHeight) return;
    const pendingViewport = pendingViewportRef.current;
    if (pendingViewport) {
      if (Math.abs(zoom - pendingViewport.expectedZoom) > 0.0005) return;
      applyViewportTarget(viewport, stage, pendingViewport.target, pendingViewport.expectedZoom);
      pendingViewportRef.current = null;
      shouldCenterViewport.current = false;
      return;
    }
    if (!shouldCenterViewport.current) return;
    const visibleNodes = graph.nodes.filter((node) => positions[node.id]);
    if (!visibleNodes.length) {
      applyViewportTarget(viewport, stage, {
        kind: 'center',
        canvasX: stageWidth / 2,
        canvasY: stageHeight / 2,
      }, zoom);
      shouldCenterViewport.current = false;
      return;
    }
    const bounds = mermaidCanvasLayoutBounds(graph, canvasLayout);
    if (shouldAutoFitViewport.current) {
      shouldAutoFitViewport.current = false;
      const fittedZoom = mermaidCanvasFitZoom(bounds, viewport.clientWidth, viewport.clientHeight, 0.9);
      const initial = initialViewportRef.current ? initialCanvasView(bounds, viewport.clientWidth, viewport.clientHeight) : null;
      initialViewportRef.current = false;
      const nextZoom = initial?.zoom ?? fittedZoom;
      const target: ViewportTarget = {
        kind: 'center',
        canvasX: initial?.x ?? (bounds.minX + bounds.maxX) / 2,
        canvasY: initial?.y ?? (bounds.minY + bounds.maxY) / 2,
      };
      pendingViewportRef.current = { target, expectedZoom: nextZoom };
      if (Math.abs(nextZoom - zoom) <= 0.0005) {
        applyViewportTarget(viewport, stage, target, nextZoom);
        pendingViewportRef.current = null;
        shouldCenterViewport.current = false;
      } else {
        zoomRef.current = nextZoom;
        setZoom(nextZoom);
      }
      return;
    }
    applyViewportTarget(viewport, stage, {
      kind: 'center',
      canvasX: (bounds.minX + bounds.maxX) / 2,
      canvasY: (bounds.minY + bounds.maxY) / 2,
    }, zoom);
    shouldCenterViewport.current = false;
  }, [active, cancelPointerInteractions, canvasLayout, finishPropertyEdit, finishViewportPanByPointerId, graph, positions, stageHeight, stageWidth, zoom]);

  useLayoutEffect(() => {
    if (!suspended) return;
    finishPropertyEdit();
    spacePressedRef.current = false;
    cancelPointerInteractions();
    finishViewportPanByPointerId(panStateRef.current?.pointerId);
  }, [cancelPointerInteractions, finishPropertyEdit, finishViewportPanByPointerId, suspended]);

  useEffect(() => {
    if (!active || suspended) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    let frame = 0;
    let wheelDelta = 0;
    let anchor = { x: 0, y: 0 };
    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      if (!event.ctrlKey && !event.metaKey) {
        const unit = event.deltaMode === 1 ? 18 : event.deltaMode === 2 ? viewport!.clientHeight : 1;
        viewport!.scrollLeft += (event.shiftKey ? event.deltaY : event.deltaX) * unit;
        viewport!.scrollTop += (event.shiftKey ? 0 : event.deltaY) * unit;
        return;
      }
      if (!event.deltaY) return;
      const unit = event.deltaMode === WheelEvent.DOM_DELTA_LINE
        ? 18
        : event.deltaMode === WheelEvent.DOM_DELTA_PAGE ? viewport!.clientHeight : 1;
      const delta = Math.max(-180, Math.min(180, event.deltaY * unit));
      wheelDelta += delta;
      anchor = { x: event.clientX, y: event.clientY };
      if (!frame) frame = requestAnimationFrame(() => {
        frame = 0;
        zoomAtPointRef.current(zoomRef.current * Math.exp(-wheelDelta * 0.0017), anchor.x, anchor.y);
        wheelDelta = 0;
      });
    }
    viewport.addEventListener('wheel', handleWheel, { passive: false });
    return () => { cancelAnimationFrame(frame); viewport.removeEventListener('wheel', handleWheel); };
  }, [active, suspended]);

  useEffect(() => {
    const viewport = viewportRef.current;
    function releaseSpace(event: KeyboardEvent) {
      if (event.code !== 'Space') return;
      spacePressedRef.current = false;
      setSpacePressed(false);
    }
    function resetTransientNavigation() {
      spacePressedRef.current = false;
      finishViewportPanByPointerId(panStateRef.current?.pointerId);
      cancelPointerInteractions();
      setSpacePressed(false);
    }
    window.addEventListener('keyup', releaseSpace);
    window.addEventListener('blur', resetTransientNavigation);
    return () => {
      window.removeEventListener('keyup', releaseSpace);
      window.removeEventListener('blur', resetTransientNavigation);
      const interactionCapture = interactionCaptureRef.current;
      interactionCaptureRef.current = null;
      try {
        if (interactionCapture?.element.hasPointerCapture(interactionCapture.pointerId)) {
          interactionCapture.element.releasePointerCapture(interactionCapture.pointerId);
        }
      } catch {
        // Pointer capture may already have been released during unmount.
      }
      const activePan = panStateRef.current;
      panStateRef.current = null;
      try {
        if (activePan && viewport?.hasPointerCapture(activePan.pointerId)) {
          viewport.releasePointerCapture(activePan.pointerId);
        }
      } catch {
        // Pointer capture may already have been released during unmount.
      }
    };
  }, [cancelPointerInteractions, finishViewportPanByPointerId]);

  useLayoutEffect(() => {
    function canvasPoint(clientX: number, clientY: number) {
      const rect = stageRef.current?.getBoundingClientRect();
      if (!rect) return { x: 0, y: 0 };
      return { x: (clientX - rect.left) / zoom, y: (clientY - rect.top) / zoom };
    }

    function connectionTargetAt(clientX: number, clientY: number) {
      const element = document.elementFromPoint(clientX, clientY);
      return element?.closest('[data-mermaid-node-id]')?.getAttribute('data-mermaid-node-id') ?? null;
    }

    function handlePointerMove(event: PointerEvent) {
      const point = canvasPoint(event.clientX, event.clientY);
      const activeDrag = draggingRef.current;
      if (activeDrag && event.pointerId === activeDrag.pointerId) {
        const moved = canvasPointerDragMoved(activeDrag, event, 3);
        if (!moved) return;
        if (!activeDrag.moved) {
          recordGestureHistory(event.pointerId);
          const movedDrag = { ...activeDrag, moved: true };
          draggingRef.current = movedDrag;
          setDragging(movedDrag);
        }
        const node = graph.nodes.find((candidate) => candidate.id === activeDrag.id);
        if (node) {
          const desired = { x: point.x - activeDrag.offsetX, y: point.y - activeDrag.offsetY };
          const snapGraph = activeDrag.ids.length > 1
            ? { ...graph, nodes: graph.nodes.filter((other) => other.id === node.id || !activeDrag.ids.includes(other.id)) }
            : graph;
          const snapped = snapToGrid && !event.altKey
            ? snapMermaidCanvasNode(snapGraph, positions, node, desired, true, 6 / zoom)
            : { point: desired, guides: {} };
          const growingStage = { width: Infinity, height: Infinity };
          const nextPosition = graph.kind === 'sequence'
            ? clampSequenceParticipantPosition(
              graph,
              positions,
              node,
              snapped.point.x,
              growingStage,
            )
            : clampPosition(
              node,
              snapped.point,
              graph.kind,
              growingStage,
            );
          let actualPosition = nextPosition;
          if (activeDrag.ids.length > 1) {
            const start = activeDrag.initialPositions[activeDrag.id];
            const movedPositions = moveCanvasSelection(graph, activeDrag.initialPositions, activeDrag.ids, nextPosition.x - start.x, nextPosition.y - start.y, growingStage);
            actualPosition = movedPositions[activeDrag.id];
            setPositions(movedPositions);
          } else setPositions((current) => ({ ...current, [activeDrag.id]: nextPosition }));
          setAlignmentGuides({
            x: actualPosition.x === snapped.point.x ? snapped.guides.x : undefined,
            y: graph.kind !== 'sequence' && actualPosition.y === snapped.point.y ? snapped.guides.y : undefined,
          });
          draggingRef.current = { ...activeDrag, moved: true, lastPosition: actualPosition };
        }
      }
      const activeResize = resizingRef.current;
      if (activeResize && event.pointerId === activeResize.pointerId) {
        const moved = canvasPointerDragMoved(activeResize, event, 2);
        if (!moved) return;
        if (!activeResize.moved) recordGestureHistory(event.pointerId);
        const rawDelta = {
          x: (event.clientX - activeResize.startClientX) / zoom,
          y: (event.clientY - activeResize.startClientY) / zoom,
        };
        const delta = snapToGrid && !event.altKey
          ? { x: Math.round(rawDelta.x / 10) * 10, y: Math.round(rawDelta.y / 10) * 10 }
          : rawDelta;
        const resized = resizeMermaidSequenceLifeline(
          activeResize.startPosition,
          activeResize.startSize,
          activeResize.handle,
          delta,
        );
        const node = graph.nodes.find((candidate) => candidate.id === activeResize.id);
        if (!node) return;
        const resizeUpdate = sequenceCanvasResizeUpdate(node, activeResize.handle, resized, { width: stageWidth, height: stageHeight });
        const nextResize = { ...activeResize, moved: true };
        resizingRef.current = nextResize;
        if (!activeResize.moved) setResizing(nextResize);
        setCanvasLayout((current) => ({
          ...current,
          positions: safeCanvasRecord({ ...current.positions, [activeResize.id]: resized.position }),
          routes: safeCanvasRecord(),
          width: Math.max(current.width, resizeUpdate.width),
          height: Math.max(current.height, resizeUpdate.height),
        }));
        commitGraph({
          ...graph,
          nodes: graph.nodes.map((candidate) => candidate.id === activeResize.id ? resizeUpdate.node : candidate),
        }, false);
      }
      const activeConnection = connectionDragRef.current;
      if (activeConnection && event.pointerId === activeConnection.pointerId) {
        const moved = canvasPointerDragMoved(activeConnection, event, 4);
        const nextConnection = {
          ...activeConnection,
          pointer: point,
          target: validCanvasConnectionTarget(graph, activeConnection.from, connectionTargetAt(event.clientX, event.clientY)),
          moved,
        };
        connectionDragRef.current = nextConnection;
        setConnectionDrag(nextConnection);
      }
    }

    function handlePointerUp(event: PointerEvent) {
      finishMarqueeByPointerId(event.pointerId);
      finishViewportPanByPointerId(event.pointerId);
      const activeDrag = draggingRef.current;
      if (activeDrag?.pointerId === event.pointerId) {
        draggingRef.current = null;
        setDragging(null);
        setAlignmentGuides({});
        if (activeDrag.moved && activeDrag.lastPosition && graph.kind === 'sequence') {
          const effectivePositions = { ...positions, [activeDrag.id]: activeDrag.lastPosition };
          const originalOrder = new Map(graph.nodes.map((node, index) => [node.id, index]));
          const nodes = [...graph.nodes].sort((left, right) => {
            const leftPosition = effectivePositions[left.id];
            const rightPosition = effectivePositions[right.id];
            if (!leftPosition || !rightPosition) return (originalOrder.get(left.id) ?? 0) - (originalOrder.get(right.id) ?? 0);
            const leftCenter = leftPosition.x + nodeSize(left, graph.kind).width / 2;
            const rightCenter = rightPosition.x + nodeSize(right, graph.kind).width / 2;
            return leftCenter - rightCenter || (originalOrder.get(left.id) ?? 0) - (originalOrder.get(right.id) ?? 0);
          });
          if (nodes.some((node, index) => node.id !== graph.nodes[index]?.id)) commitGraph({ ...graph, nodes }, false);
        }
      }
      const activeResize = resizingRef.current;
      if (activeResize?.pointerId === event.pointerId) {
        resizingRef.current = null;
        setResizing(null);
      }
      const activeConnection = connectionDragRef.current;
      if (activeConnection?.pointerId === event.pointerId) {
        connectionDragRef.current = null;
        setConnectionDrag(null);
        const moved = activeConnection.moved;
        if (activeConnection.source === 'lifeline') suppressConnectionClickRef.current = moved;
        if (!moved) {
          if (activeConnection.source === 'lifeline') {
            setSelection({ kind: 'node', id: activeConnection.from });
            setEditingEdgeId(null);
          } else {
            beginConnectionFromRef.current(activeConnection.from);
          }
        } else {
          // Keep the raw hit here so an invalid drop can explain why it failed.
          const target = connectionTargetAt(event.clientX, event.clientY);
          if (target) {
            addConnectionRef.current(activeConnection.from, target, activeConnection.origin.y);
          }
        }
      }
      if (gestureHistoryRef.current?.pointerId === event.pointerId) gestureHistoryRef.current = null;
      releaseInteractionCapture(event.pointerId);
    }

    function handlePointerCancel(event: PointerEvent) {
      finishViewportPanByPointerId(event.pointerId);
      cancelPointerInteractions(event.pointerId);
    }

    pointerHandlersRef.current = { move: handlePointerMove, up: handlePointerUp, cancel: handlePointerCancel };
  });

  useEffect(() => {
    let frame = 0;
    let pending: PointerEvent | null = null;
    let lastPointer: PointerEvent | null = null;
    let previousTime = 0;
    const flush = (time: number) => {
      frame = 0;
      const pointer = lastPointer;
      const interaction = draggingRef.current ?? connectionDragRef.current;
      const viewport = viewportRef.current;
      let scrolled = false;
      const crossedThreshold = pointer && interaction
        && canvasPointerDragMoved(interaction, pointer, draggingRef.current ? 3 : 4);
      if (pointer && interaction?.pointerId === pointer.pointerId && crossedThreshold && viewport) {
        const rect = viewport.getBoundingClientRect();
        const delta = canvasEdgeScroll({ x: pointer.clientX - rect.left, y: pointer.clientY - rect.top },
          { width: viewport.clientWidth, height: viewport.clientHeight }, previousTime ? time - previousTime : 16.67);
        const beforeX = viewport.scrollLeft, beforeY = viewport.scrollTop;
        viewport.scrollLeft += delta.x;
        viewport.scrollTop += delta.y;
        scrolled = beforeX !== viewport.scrollLeft || beforeY !== viewport.scrollTop;
        if (scrolled) pending = pointer;
      }
      previousTime = time;
      if (pending) pointerHandlersRef.current?.move(pending);
      pending = null;
      if (scrolled) frame = requestAnimationFrame(flush);
    };
    const move = (event: PointerEvent) => {
      const interaction = draggingRef.current ?? resizingRef.current ?? connectionDragRef.current;
      if (interaction?.pointerId !== event.pointerId) return;
      pending = event;
      lastPointer = event;
      if (!frame) frame = requestAnimationFrame(flush);
    };
    const up = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      frame = 0;
      lastPointer = null;
      previousTime = 0;
      // A quick drag may release before its pressed move reaches a frame. Start
      // it from that move, then finish at the release position. A release alone
      // must not start a drag and snap an otherwise stationary click.
      const lastMove = pending;
      pending = null;
      if (lastMove?.pointerId === event.pointerId) pointerHandlersRef.current?.move(lastMove);
      const interaction = draggingRef.current ?? resizingRef.current ?? connectionDragRef.current;
      if (interaction?.pointerId === event.pointerId) pointerHandlersRef.current?.move(event);
      pointerHandlersRef.current?.up(event);
    };
    const cancel = (event: PointerEvent) => {
      cancelAnimationFrame(frame);
      pending = null;
      lastPointer = null;
      previousTime = 0;
      frame = 0;
      pointerHandlersRef.current?.cancel(event);
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    return () => {
      cancelAnimationFrame(frame);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', cancel);
    };
  }, []);

  const supportsMultiSelect = ['flowchart', 'class', 'er'].includes(graph.kind);
  const selectedIds = selection?.kind === 'node' ? (selection.ids ?? [selection.id]).filter((id) => graph.nodes.some((node) => node.id === id)) : [];
  const selectedNode = selection?.kind === 'node' && selectedIds.length === 1 ? graph.nodes.find((node) => node.id === selection.id) ?? null : null;
  const selectedEdge = selection?.kind === 'edge' ? graph.edges.find((edge) => edge.id === selection.id) ?? null : null;
  const nodePresets = NODE_PRESETS[graph.kind];
  const selectedNodeIndex = selectedNode ? graph.nodes.findIndex((node) => node.id === selectedNode.id) : -1;
  const connectingNode = connectingFrom ? graph.nodes.find((node) => node.id === connectingFrom) ?? null : null;
  const copy = KIND_COPY[graph.kind];
  const selectedErRelation = selectedEdge && graph.kind === 'er' ? parseErToken(selectedEdge.data?.token) : null;
  const selectedClassRelation = selectedEdge && graph.kind === 'class' ? parseClassToken(selectedEdge.data?.token) : null;
  const selectedSequenceIndex = selectedEdge && graph.kind === 'sequence' ? graph.edges.findIndex((edge) => edge.id === selectedEdge.id) : -1;
  const selectedGanttHasDependency = Boolean(selectedNode && graph.kind === 'gantt'
    && graph.edges.some((edge) => edge.to === selectedNode.id));
  const selectedGanttStart = selectedNode && graph.kind === 'gantt' && !selectedGanttHasDependency
    ? selectedNode.data?.ganttStart ?? suggestGanttStart(graph)
    : selectedNode?.data?.ganttStart ?? '';
  const selectedNodeIncoming = selectedNode ? graph.edges.filter((edge) => edge.to === selectedNode.id).length : 0;
  const selectedNodeOutgoing = selectedNode ? graph.edges.filter((edge) => edge.from === selectedNode.id).length : 0;
  const selectedEdgeTouchesStatePseudo = Boolean(selectedEdge && graph.kind === 'state'
    && graph.nodes.some((node) => (node.id === selectedEdge.from || node.id === selectedEdge.to)
      && node.data?.stateRole !== 'state'));
  const mindmapRoot = graph.kind === 'mindmap' ? graph.nodes.find((node) => node.data?.mindRoot) : null;
  const canRenameSelectedNode = Boolean(selectedNode
    && !(graph.kind === 'state' && selectedNode.data?.stateRole !== 'state'));
  const canReverseSelectedEdge = Boolean(selectedEdge && graph.kind !== 'mindmap' && !selectedEdgeTouchesStatePseudo);
  const canRemoveSelectedEdge = Boolean(selectedEdge
    && !(graph.kind === 'mindmap' && selectedEdge.from === mindmapRoot?.id)
    && !selectedEdgeTouchesStatePseudo);
  const edgeSupportsLabel = graph.kind === 'flowchart' || graph.kind === 'sequence' || graph.kind === 'state' || graph.kind === 'class' || graph.kind === 'er';
  const quickAddDirections: QuickAddDirection[] = !selectedNode
    ? []
    : graph.kind === 'sequence' || graph.kind === 'mindmap' || graph.kind === 'gantt'
      ? ['right']
      : graph.kind === 'state' && selectedNode.data?.stateRole !== 'state'
        ? []
        : ['top', 'right', 'bottom', 'left'];
  const edgeGeometries = useMemo(
    () => canvasEdgeGeometries(graph, positions, routes, stageHeight),
    [graph, positions, routes, stageHeight],
  );

  function sequenceMarkerUrl(marker: MermaidSequenceMessageMarker) {
    if (marker === 'none') return undefined;
    const id = marker === 'cross' ? crossMarkerId : marker === 'async' ? asyncMarkerId : markerId;
    return `url(#${id})`;
  }

  function pointFromEvent(event: { clientX: number; clientY: number }): Point {
    const rect = stageRef.current?.getBoundingClientRect();
    if (!rect) return { x: stageWidth / 2, y: stageHeight / 2 };
    return { x: (event.clientX - rect.left) / zoom, y: (event.clientY - rect.top) / zoom };
  }

  function addConnection(from: string, to: string, timelineY?: number) {
    const issue = canvasConnectionIssue(graph, from, to);
    setConnectionIssue(issue);
    if (issue) return;
    const edge = defaultEdge(graph.kind, nextEdgeId(graph.edges), from, to);
    const edges = graph.kind === 'mindmap'
      ? [...graph.edges.filter((candidate) => candidate.to !== to), edge]
      : [...graph.edges, edge];
    const nodes = graph.kind === 'mindmap'
      ? graph.nodes.map((node) => node.id === to ? { ...node, data: { ...node.data, mindRoot: false } } : node)
      : graph.kind === 'gantt'
        ? graph.nodes.map((node) => node.id === to ? { ...node, data: { ...node.data, ganttStart: '' } } : node)
      : graph.nodes;
    commitGraph(graph.kind === 'sequence' && timelineY !== undefined
      ? insertSequenceMessage(graph, edge, sequenceInsertionIndex(graph, edgeGeometries, timelineY))
      : { ...graph, nodes, edges });
    setSelection({ kind: 'edge', id: edge.id });
    if (graph.kind === 'sequence') setEditingEdgeId(edge.id);
    setConnectingFrom(connectMode ? to : null);
  }

  function addNode(point?: Point, options?: AddNodeOptions) {
    // A quick-arrow press captures the parent's screen anchor. Creating a new
    // object deliberately reveals that object; restoring the parent anchor
    // afterwards would undo the reveal scroll.
    selectionAnchorRef.current = null;
    const prefix = graph.kind === 'sequence' ? 'Participant'
      : graph.kind === 'state' ? 'State'
        : graph.kind === 'class' ? 'Class'
          : graph.kind === 'er' ? 'ENTITY'
            : graph.kind === 'mindmap' ? 'Mind'
              : graph.kind === 'gantt' ? 'Task' : 'N';
    const id = nextMermaidNodeId(graph.nodes, options?.idPrefix ?? prefix, graph.data?.groups);
    const node = { ...applyNodePreset(defaultNode(graph.kind, id, graph, selectedNode), options?.presetId), ...options?.node };
    if (!options?.node && graph.kind === 'flowchart' && selectedNode?.data?.groupId) node.data = { ...node.data, groupId: selectedNode.data.groupId };
    const automaticMindParent = graph.kind === 'mindmap' && graph.nodes.length
      ? selectedNode?.id ?? graph.nodes.find((candidate) => candidate.data?.mindRoot)?.id ?? graph.nodes[0].id
      : undefined;
    const parentId = options?.parentId ?? automaticMindParent;
    if (graph.kind === 'gantt' && parentId) node.data = { ...node.data, ganttStart: '' };
    const parentPosition = parentId ? positions[parentId] : undefined;
    const fallbackIndex = graph.nodes.length;
    const size = nodeSize(node, graph.kind);
    const fallback = parentPosition
      ? { x: parentPosition.x + 250, y: parentPosition.y + ((fallbackIndex % 3) - 1) * 92 }
      : { x: stageWidth / 2 - size.width / 2 + (fallbackIndex % 4) * 18, y: stageHeight / 2 - size.height / 2 + (fallbackIndex % 4) * 18 };
    const parentEdge = parentId
      ? options?.edgeDirection === 'to-parent'
        ? defaultEdge(graph.kind, nextEdgeId(graph.edges), id, parentId)
        : defaultEdge(graph.kind, nextEdgeId(graph.edges), parentId, id)
      : null;
    const nextGraph: MermaidFlowGraph = {
      ...graph,
      nodes: [...graph.nodes, node],
      edges: parentEdge ? [...graph.edges, parentEdge] : graph.edges,
    };
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    const viewportRect = viewport?.getBoundingClientRect();
    const stageRect = stage?.getBoundingClientRect();
    const visibleCenter = viewport && viewportRect && stageRect
      ? { x: (viewportRect.left + viewport.clientWidth / 2 - stageRect.left) / zoom - size.width / 2,
          y: (viewportRect.top + viewport.clientHeight / 2 - stageRect.top) / zoom - size.height / 2 }
      : fallback;
    const desired = point ? { x: point.x - size.width / 2, y: point.y - size.height / 2 }
      : graph.kind === 'sequence' && graph.nodes.length
        ? { x: Math.max(...graph.nodes.map((other) => (positions[other.id]?.x ?? 0) + nodeSize(other, graph.kind).width)) + 76, y: 58 }
        : parentPosition ? fallback : visibleCenter;
    // Make room at the stage's leading edges before applying a directional
    // placement limit. Translate the whole scene so existing relative positions
    // are preserved, and keep the original layout in the undo snapshot.
    const offset = {
      x: options?.direction === 'left' ? Math.max(0, 18 - desired.x) : 0,
      y: options?.direction === 'top' ? Math.max(0, 18 - desired.y) : 0,
    };
    const preferred = { x: desired.x + offset.x, y: desired.y + offset.y };
    const shifted = (source: NodePositions) => safeCanvasRecord(Object.fromEntries(Object.entries(source).map(([key, p]) => [key, { x: p.x + offset.x, y: p.y + offset.y }])));
    const limits = options?.direction === 'right' ? { minX: preferred.x }
      : options?.direction === 'bottom' ? { minY: preferred.y }
        : options?.direction === 'left' ? { maxX: preferred.x }
          : options?.direction === 'top' ? { maxY: preferred.y } : {};
    const position = placeMermaidCanvasNode(graph, shifted(positions), node, preferred, limits);
    setCanvasLayout((current) => {
      const nextPositions = safeCanvasRecord({ ...shifted(current.positions), [id]: position });
      return { ...current, positions: nextPositions, ...expandedMermaidCanvasStage(nextGraph, nextPositions, current) };
    });
    revealNodeRef.current = id;
    if (graph.kind === 'sequence') {
      const nextPositions = { ...positions, [id]: position };
      nextGraph.nodes.sort((a, b) => nextPositions[a.id].x - nextPositions[b.id].x);
    }
    const insertionDirection = options?.direction === 'right' ? 'LR'
      : options?.direction === 'bottom' ? 'TB'
        : options?.direction === 'left' ? 'RL'
          : options?.direction === 'top' ? 'BT' : undefined;
    commitGraph(nextGraph, true, insertionDirection);
    setSelection({ kind: 'node', id });
    setEditingNodeId(options?.editLabel === false || options?.presetId === 'state-start' || options?.presetId === 'state-end' ? null : id);
    setEditingEdgeId(null);
  }

  function quickAddPoint(fromId: string, direction: QuickAddDirection, presetId?: CanvasNodePresetId) {
    const sourceNode = graph.nodes.find((node) => node.id === fromId);
    const sourcePosition = positions[fromId];
    if (!sourceNode || !sourcePosition) return undefined;
    const nextId = nextMermaidNodeId(graph.nodes, graph.kind === 'sequence' ? 'Participant' : 'N', graph.data?.groups);
    const candidate = applyNodePreset(defaultNode(graph.kind, nextId, graph, sourceNode), presetId);
    const sourceSize = nodeSize(sourceNode, graph.kind);
    const candidateSize = nodeSize(candidate, graph.kind);
    const horizontalGap = 112;
    const verticalGap = 92;
    const sourceCenter = {
      x: sourcePosition.x + sourceSize.width / 2,
      y: sourcePosition.y + sourceSize.height / 2,
    };
    if (direction === 'left') return { x: sourceCenter.x - sourceSize.width / 2 - candidateSize.width / 2 - horizontalGap, y: sourceCenter.y };
    if (direction === 'top') return { x: sourceCenter.x, y: sourceCenter.y - sourceSize.height / 2 - candidateSize.height / 2 - verticalGap };
    if (direction === 'bottom') return { x: sourceCenter.x, y: sourceCenter.y + sourceSize.height / 2 + candidateSize.height / 2 + verticalGap };
    return { x: sourceCenter.x + sourceSize.width / 2 + candidateSize.width / 2 + horizontalGap, y: sourceCenter.y };
  }

  function addConnectedNode(
    fromId: string,
    direction: QuickAddDirection = 'right',
    presetId?: CanvasNodePresetId,
    edgeDirection: AddNodeOptions['edgeDirection'] = 'from-parent',
  ) {
    addNode(quickAddPoint(fromId, direction, presetId), {
      parentId: fromId,
      direction,
      presetId,
      edgeDirection,
    });
  }

  function addPresetNode(preset: CanvasNodePreset) {
    if (preset.id === 'state-start' || preset.id === 'state-end') {
      if (!selectedNode || selectedNode.data?.stateRole !== 'state') return;
      addConnectedNode(
        selectedNode.id,
        preset.id === 'state-start' ? 'top' : 'bottom',
        preset.id,
        preset.id === 'state-start' ? 'to-parent' : 'from-parent',
      );
      return;
    }
    addNode(undefined, { presetId: preset.id });
  }

  function addMindmapSibling(nodeId: string) {
    const parentId = graph.edges.find((edge) => edge.to === nodeId)?.from;
    if (parentId) addConnectedNode(parentId, 'bottom', 'mind-topic');
    else addConnectedNode(nodeId, 'right', 'mind-topic');
  }

  function addGanttParallel(nodeId: string, presetId: CanvasNodePresetId = 'gantt-task') {
    const point = quickAddPoint(nodeId, 'bottom', presetId);
    addNode(point, { presetId });
  }

  function addSequenceMessageToNeighbor(nodeId: string, offset: -1 | 1) {
    const index = graph.nodes.findIndex((node) => node.id === nodeId);
    const target = graph.nodes[index + offset];
    if (target) addConnection(nodeId, target.id);
  }

  function duplicateSelectedNode() {
    if (!selectedNode || (graph.kind === 'state' && selectedNode.data?.stateRole !== 'state')) return;
    const prefix = graph.kind === 'sequence' ? 'Participant'
      : graph.kind === 'state' ? 'State'
        : graph.kind === 'class' ? 'Class'
          : graph.kind === 'er' ? 'ENTITY'
            : graph.kind === 'mindmap' ? 'Mind'
              : graph.kind === 'gantt' ? 'Task' : 'N';
    const id = nextMermaidNodeId(graph.nodes, prefix, graph.data?.groups);
    const data = selectedNode.data ? {
      ...selectedNode.data,
      ref: nextSemanticRef(graph.nodes, prefix),
      details: selectedNode.data.details ? [...selectedNode.data.details] : undefined,
      ganttStatuses: selectedNode.data.ganttStatuses ? [...selectedNode.data.ganttStatuses] : undefined,
      ganttTiming: selectedNode.data.ganttTiming ? [...selectedNode.data.ganttTiming] : undefined,
      ...(graph.kind === 'gantt' ? { ganttStart: selectedNode.data.ganttStart || suggestGanttStart(graph) } : {}),
      mindRoot: false,
    } : undefined;
    const duplicate: MermaidFlowNode = {
      ...selectedNode,
      id,
      label: t("{0} 副本", selectedNode.label || copy.node),
      data,
    };
    const parentId = graph.kind === 'mindmap'
      ? graph.edges.find((edge) => edge.to === selectedNode.id)?.from ?? mindmapRoot?.id
      : undefined;
    const edge = parentId ? defaultEdge('mindmap', nextEdgeId(graph.edges), parentId, id) : null;
    const nextGraph = {
      ...graph,
      nodes: [...graph.nodes, duplicate],
      edges: edge ? [...graph.edges, edge] : graph.edges,
    };
    const nextPositions = placeCanvasCopies(graph, positions, [{ node: duplicate, sourceId: selectedNode.id }]);
    if (graph.kind === 'sequence') nextGraph.nodes.sort((a, b) => nextPositions[a.id].x - nextPositions[b.id].x);
    commitGraph(nextGraph);
    revealNodeRef.current = id;
    setCanvasLayout((current) => ({ ...current, positions: nextPositions, routes: safeCanvasRecord(), ...expandedMermaidCanvasStage(nextGraph, nextPositions, current) }));
    setSelection({ kind: 'node', id });
    setEditingNodeId(null);
    editorRef.current?.focus({ preventScroll: true });
  }

  function nudgeSelectedNode(dx: number, dy: number) {
    const growingStage = { width: Infinity, height: Infinity };
    revealNodeRef.current = selectedIds[0] ?? null;
    if (selectedIds.length > 1) {
      applyArrangement(moveCanvasSelection(graph, positions, selectedIds, dx, dy, growingStage));
      return;
    }
    if (!selectedNode) return;
    const current = positions[selectedNode.id];
    if (!current) return;
    const next = graph.kind === 'sequence'
      ? clampSequenceParticipantPosition(graph, positions, selectedNode, current.x + dx, growingStage)
      : clampPosition(selectedNode, { x: current.x + dx, y: current.y + dy }, graph.kind, growingStage);
    applyArrangement({ ...positions, [selectedNode.id]: next });
  }

  function addGroup() {
    const groups = graph.data?.groups ?? [];
    let index = groups.length + 1;
    while (groups.some((group) => group.id === `Group${index}`) || graph.nodes.some((node) => node.id === `Group${index}`)) index += 1;
    const id = `Group${index}`;
    const nextGraph = { ...graph, data: { ...graph.data, groups: [...groups, { id, label: graph.data?.diagramType === 'usecase' ? t("系统边界") : t("新包") }] } };
    const viewport = viewportRef.current;
    const viewportRect = viewport?.getBoundingClientRect();
    const stageRect = stageRef.current?.getBoundingClientRect();
    const preferred = viewport && viewportRect && stageRect
      ? { x: (viewportRect.left + viewport.clientWidth / 2 - stageRect.left) / zoomRef.current - 110,
          y: (viewportRect.top + viewport.clientHeight / 2 - stageRect.top) / zoomRef.current - 60 }
      : { x: 70, y: 70 };
    const point = placeMermaidCanvasGroup(graph, layoutRef.current.positions, preferred);
    if (!commitGraph(nextGraph)) return;
    const nextPositions = safeCanvasRecord({ ...layoutRef.current.positions, [id]: point });
    const nextLayout = { ...layoutRef.current, positions: nextPositions, ...expandedMermaidCanvasStage(nextGraph, nextPositions, layoutRef.current) };
    shouldCenterViewport.current = true;
    shouldAutoFitViewport.current = true;
    layoutRef.current = nextLayout;
    setCanvasLayout(nextLayout);
  }

  function removeGroup(id: string) {
    const groups = graph.data?.groups ?? [];
    const parentId = groups.find((group) => group.id === id)?.parentId;
    commitGraph({ ...graph,
      nodes: graph.nodes.map((node) => node.data?.groupId === id ? { ...node, data: { ...node.data, groupId: parentId } } : node),
      data: { ...graph.data, groups: groups.filter((group) => group.id !== id).map((group) => group.parentId === id ? { ...group, parentId } : group) },
    });
  }

  function addUseCaseObject(actor: boolean) {
    addNode(undefined, {
      idPrefix: actor ? 'Actor' : 'UseCase',
      node: {
        label: actor ? t("«actor» 新参与者") : t("新用例"),
        shape: actor ? 'rectangle' : 'terminal',
        data: !actor && graph.data?.groups?.[0]
          ? { groupId: selectedNode?.data?.groupId ?? graph.data.groups[0].id }
          : undefined,
      },
    });
  }

  function applyArrangement(next: NodePositions) {
    if (JSON.stringify(next) === JSON.stringify(positions)) return;
    recordCanvasHistory();
    setPositions(next);
    editorRef.current?.focus({ preventScroll: true });
  }

  function selectNodes(ids: string[]) {
    setSelection(ids.length ? { kind: 'node', id: ids[0], ids } : null);
  }

  function arrangeSelection(mode: CanvasArrangement) {
    applyArrangement(arrangeCanvasSelection(graph, positions, selectedIds, mode));
  }

  function duplicateSelection() {
    if (selectedIds.length < 2) { duplicateSelectedNode(); return; }
    const nodes = [...graph.nodes];
    const edges = [...graph.edges];
    const mapping = new Map<string, string>();
    const copies: Array<{ node: MermaidFlowNode; sourceId: string }> = [];
    for (const original of graph.nodes.filter((node) => selectedIds.includes(node.id))) {
      const id = nextMermaidNodeId(nodes, 'N', graph.data?.groups);
      mapping.set(original.id, id);
      const node = { ...original, id, data: original.data ? { ...original.data, ref: nextSemanticRef(nodes, 'N') } : undefined };
      copies.push({ node, sourceId: original.id });
      nodes.push(node);
    }
    for (const edge of graph.edges) {
      const from = mapping.get(edge.from), to = mapping.get(edge.to);
      if (from && to) edges.push({ ...edge, id: nextEdgeId(edges), from, to });
    }
    const nextPositions = placeCanvasCopies(graph, positions, copies);
    commitGraph({ ...graph, nodes, edges });
    revealNodeRef.current = copies[0]?.node.id ?? null;
    setCanvasLayout((current) => ({ ...current, positions: nextPositions, routes: safeCanvasRecord(), ...expandedMermaidCanvasStage({ ...graph, nodes }, nextPositions, current) }));
    selectNodes([...mapping.values()]);
    editorRef.current?.focus({ preventScroll: true });
  }

  function removeSelection() {
    if (!selection) return;
    if (selectedIds.length > 1 && supportsMultiSelect) {
      commitGraph({ ...graph, nodes: graph.nodes.filter((node) => !selectedIds.includes(node.id)), edges: graph.edges.filter((edge) => !selectedIds.includes(edge.from) && !selectedIds.includes(edge.to)) });
      setSelection(null);
      editorRef.current?.focus({ preventScroll: true });
      return;
    }
    if (selection.kind === 'node') {
      const removedNode = graph.nodes.find((node) => node.id === selection.id);
      if (!removedNode || ((graph.kind === 'mindmap' || graph.kind === 'gantt') && graph.nodes.length === 1)) return;
      let nodes = graph.nodes.filter((node) => node.id !== selection.id);
      let edges = graph.edges.filter((edge) => edge.from !== selection.id && edge.to !== selection.id);
      if (graph.kind === 'mindmap' && nodes.length) {
        const childIds = graph.edges.filter((edge) => edge.from === selection.id).map((edge) => edge.to);
        const previousParentId = graph.edges.find((edge) => edge.to === selection.id)?.from;
        let rootId = nodes.find((node) => node.data?.mindRoot)?.id;
        if (removedNode.data?.mindRoot || !rootId) {
          const incoming = new Set(edges.map((edge) => edge.to));
          rootId = childIds.find((id) => nodes.some((node) => node.id === id) && !incoming.has(id))
            ?? nodes.find((node) => !incoming.has(node.id))?.id
            ?? nodes[0].id;
          nodes = nodes.map((node) => ({ ...node, data: { ...node.data, mindRoot: node.id === rootId } }));
        }
        const attachTo = previousParentId && nodes.some((node) => node.id === previousParentId) ? previousParentId : rootId;
        if (attachTo) {
          const incoming = new Set(edges.map((edge) => edge.to));
          const rootsToAttach = removedNode.data?.mindRoot
            ? nodes.filter((node) => node.id !== rootId && !incoming.has(node.id)).map((node) => node.id)
            : childIds.filter((id) => id !== attachTo && nodes.some((node) => node.id === id) && !incoming.has(id));
          for (const childId of rootsToAttach) {
            const edge = defaultEdge('mindmap', nextEdgeId(edges), attachTo, childId);
            edges = [...edges, edge];
            incoming.add(childId);
          }
        }
      }
      if (graph.kind === 'state') {
        const validPseudoIds = new Set(nodes.filter((node) => {
          if (node.data?.stateRole === 'state') return true;
          const incoming = edges.filter((edge) => edge.to === node.id).length;
          const outgoing = edges.filter((edge) => edge.from === node.id).length;
          return node.data?.stateRole === 'start' ? incoming === 0 && outgoing === 1 : incoming === 1 && outgoing === 0;
        }).map((node) => node.id));
        nodes = nodes.filter((node) => validPseudoIds.has(node.id));
        edges = edges.filter((edge) => validPseudoIds.has(edge.from) && validPseudoIds.has(edge.to));
      }
      if (graph.kind === 'gantt') nodes = ensureGanttStarts(graph, nodes, edges);
      commitGraph({
        ...graph,
        nodes,
        edges,
      });
    } else {
      const edge = graph.edges.find((candidate) => candidate.id === selection.id);
      if (!edge) return;
      if (graph.kind === 'mindmap') {
        const root = graph.nodes.find((node) => node.data?.mindRoot);
        if (!root || edge.from === root.id) return;
        commitGraph({
          ...graph,
          edges: graph.edges.map((candidate) => candidate.id === edge.id ? { ...candidate, from: root.id } : candidate),
        });
      } else {
        if (graph.kind === 'state' && selectedEdgeTouchesStatePseudo) return;
        const edges = graph.edges.filter((candidate) => candidate.id !== edge.id);
        const nodes = graph.kind === 'gantt' ? ensureGanttStarts(graph, graph.nodes, edges) : graph.nodes;
        commitGraph({ ...graph, nodes, edges });
      }
    }
    setSelection(null);
    setEditingNodeId(null);
    setEditingEdgeId(null);
    // Deleting the focused node (or its inspector) would otherwise leave focus
    // on document.body, outside our keyboard handler. Move it before unmount.
    editorRef.current?.focus({ preventScroll: true });
  }

  function startInlineLabel() {
    // A newly opened input owns a fresh transaction. Refocusing the same
    // rejected draft must keep its existing accepted-edit rollback snapshot.
    labelEditRef.current = null;
    onChange(currentGraphRef.current);
  }

  function updateInlineLabel(kind: 'node' | 'edge', id: string, label: string) {
    const current = (kind === 'node' ? graph.nodes : graph.edges).find((item) => item.id === id);
    if (!current) return false;
    const key = `${kind}:${id}`;
    const next = kind === 'node'
      ? { ...graph, nodes: graph.nodes.map((node) => node.id === id ? { ...node, label } : node) }
      : { ...graph, edges: graph.edges.map((edge) => edge.id === id ? { ...edge, label } : edge) };
    const firstChange = labelEditRef.current?.key !== key;
    const edit = firstChange && current.label !== label ? beginCanvasLabelEdit(key,
      { graph: currentGraphRef.current, layout: layoutRef.current }, undoStackRef.current, redoStackRef.current) : null;
    // Rejected drafts cannot consume the first accepted undo boundary. Even an
    // unchanged label is validated so repairing back to it clears the error.
    const accepted = commitGraph(next, firstChange);
    if (accepted && edit) labelEditRef.current = edit;
    return accepted;
  }

  function finishInlineLabel(cancel = false, focusCanvas = true) {
    const edit = labelEditRef.current;
    labelEditRef.current = null;
    if (cancel && edit) {
      const restored = cancelCanvasLabelEdit(edit);
      currentGraphRef.current = restored.snapshot.graph;
      layoutRef.current = restored.snapshot.layout;
      restoredGraphRef.current = restored.snapshot.graph === graph ? null : restored.snapshot.graph;
      undoStackRef.current = restored.undo;
      redoStackRef.current = restored.redo;
      setCanvasLayout(restored.snapshot.layout);
      updateHistoryStatus();
      onChange(restored.snapshot.graph);
    } else if (cancel) {
      // A session containing only rejected text has no history snapshot, but
      // Escape must still dismiss its validation error.
      onChange(currentGraphRef.current);
    }
    setEditingNodeId(null);
    setEditingEdgeId(null);
    if (focusCanvas) editorRef.current?.focus({ preventScroll: true });
  }

  function updateNode(id: string, update: Partial<MermaidFlowNode>) {
    commitGraph({ ...graph, nodes: graph.nodes.map((node) => node.id === id ? { ...node, ...update } : node) });
  }

  function updateEdge(id: string, update: Partial<MermaidFlowEdge>) {
    commitGraph({ ...graph, edges: graph.edges.map((edge) => edge.id === id ? { ...edge, ...update } : edge) });
  }

  function canRetargetEdge(edge: MermaidFlowEdge, side: 'from' | 'to', nodeId: string) {
    const candidate = { ...edge, [side]: nodeId };
    if (!graph.nodes.some((node) => node.id === nodeId)) return false;
    if (graph.kind === 'mindmap' || graph.kind === 'gantt') {
      if (candidate.from === candidate.to) return false;
      const otherEdges = graph.edges.filter((item) => item.id !== edge.id);
      if (graph.kind === 'mindmap') {
        const rootId = graph.nodes.find((node) => node.data?.mindRoot)?.id;
        if (candidate.to === rootId || otherEdges.some((item) => item.to === candidate.to)) return false;
      }
      if (graph.kind === 'gantt' && otherEdges.some((item) => item.from === candidate.from && item.to === candidate.to)) return false;
      return !connectionWouldCycle(otherEdges, candidate.from, candidate.to);
    }
    if (graph.kind === 'state') {
      const currentTouchesPseudo = graph.nodes.some((node) => (node.id === edge.from || node.id === edge.to) && node.data?.stateRole !== 'state');
      if (currentTouchesPseudo) return false;
      const candidateEdges = graph.edges.map((item) => item.id === edge.id ? candidate : item);
      return graph.nodes.every((node) => {
        if (node.data?.stateRole === 'state') return true;
        const incoming = candidateEdges.filter((item) => item.to === node.id).length;
        const outgoing = candidateEdges.filter((item) => item.from === node.id).length;
        return node.data?.stateRole === 'start' ? incoming === 0 && outgoing === 1 : incoming === 1 && outgoing === 0;
      });
    }
    return true;
  }

  function retargetEdge(id: string, side: 'from' | 'to', nodeId: string) {
    const edge = graph.edges.find((item) => item.id === id);
    if (!edge || !canRetargetEdge(edge, side, nodeId)) return;
    const nextEdge = { ...edge, [side]: nodeId };
    const edges = graph.edges.map((item) => item.id === id ? nextEdge : item);
    let nodes = graph.nodes;
    if (graph.kind === 'gantt') {
      nodes = graph.nodes.map((node) => node.id === nextEdge.to
        ? { ...node, data: { ...node.data, ganttStart: '' } }
        : node);
      nodes = ensureGanttStarts(graph, nodes, edges);
    }
    commitGraph({ ...graph, nodes, edges });
  }

  function updateNodeData(id: string, update: Partial<NodeData>, propertyKey?: string) {
    const previousRef = graph.nodes.find((node) => node.id === id)?.data?.ref ?? id;
    let nodes = graph.nodes.map((node) => node.id === id ? { ...node, data: { ...node.data, ...update } } : node);
    if (graph.kind === 'gantt' && update.ref !== undefined && update.ref !== previousRef) {
      // End-at-task expressions are references too, independent of after edges.
      nodes = nodes.map((node) => node.data?.ganttTiming ? { ...node, data: { ...node.data,
        ganttTiming: node.data.ganttTiming.map((timing) => timing.replace(/^(\s*until\s+)(.*)$/, (_match, prefix: string, refs: string) =>
          prefix + refs.replace(/\S+/g, (ref) => ref === previousRef ? update.ref! : ref))),
      } } : node);
    }
    const next = {
      ...graph,
      nodes,
    };
    return propertyKey ? commitPropertyGraph(propertyKey, next) : commitGraph(next);
  }

  function updateNodeDetail(id: string, index: number, value: string) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    const details = [...(node.data?.details ?? [])];
    details[index] = value;
    updateNodeData(id, { details }, `node:${id}:detail:${index}`);
  }

  function addNodeDetail(id: string) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    const details = [...(node.data?.details ?? []), graph.kind === 'class' ? '+newMember()' : 'string new_field'];
    updateNodeData(id, { details });
  }

  function removeNodeDetail(id: string, index: number) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (!node) return;
    updateNodeData(id, { details: (node.data?.details ?? []).filter((_, detailIndex) => detailIndex !== index) });
  }

  function updateEdgeToken(id: string, token: string, propertyKey?: string) {
    const next = {
      ...graph,
      edges: graph.edges.map((edge) => {
        if (edge.id !== id) return edge;
        const style: MermaidEdgeStyle = graph.kind === 'sequence'
          ? token.includes('--') ? 'dotted' : 'arrow'
          : graph.kind === 'class'
            ? parseClassToken(token).relation.startsWith('..')
              ? 'dotted'
              : parseClassToken(token).relation === '--' ? 'line' : 'arrow'
            : edge.style;
        return { ...edge, style, data: { ...edge.data, token } };
      }),
    };
    return propertyKey ? commitPropertyGraph(propertyKey, next) : commitGraph(next);
  }

  function moveEdge(id: string, offset: -1 | 1) {
    const index = graph.edges.findIndex((edge) => edge.id === id);
    const target = index + offset;
    if (index < 0 || target < 0 || target >= graph.edges.length) return;
    const edges = [...graph.edges];
    [edges[index], edges[target]] = [edges[target], edges[index]];
    commitGraph({ ...graph, edges });
  }

  function reverseSelectedEdge() {
    if (!selectedEdge) return;
    if (graph.kind === 'mindmap' || selectedEdgeTouchesStatePseudo) return;
    const otherEdges = graph.edges.filter((edge) => edge.id !== selectedEdge.id);
    if (graph.kind === 'gantt') {
      const issue = canvasConnectionIssue({ ...graph, edges: otherEdges }, selectedEdge.to, selectedEdge.from);
      setConnectionIssue(issue);
      if (issue) return;
    }
    const token = graph.kind === 'er'
      ? reverseErToken(selectedEdge.data?.token)
      : graph.kind === 'class' ? reverseClassToken(selectedEdge.data?.token) : selectedEdge.data?.token;
    let nodes = graph.nodes;
    const edges = graph.edges.map((edge) => edge.id === selectedEdge.id
      ? { ...edge, from: edge.to, to: edge.from, data: token ? { ...edge.data, token } : edge.data }
      : edge);
    if (graph.kind === 'gantt') {
      nodes = nodes.map((node) => node.id === selectedEdge.from
        ? { ...node, data: { ...node.data, ganttStart: '' } }
        : node);
      nodes = ensureGanttStarts(graph, nodes, edges);
    }
    commitGraph({
      ...graph,
      nodes,
      edges,
    });
  }

  function toggleGanttStatus(id: string, status: string) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    const statuses = node?.data?.ganttStatuses ?? [];
    updateNodeData(id, { ganttStatuses: statuses.includes(status) ? statuses.filter((value) => value !== status) : [...statuses, status] });
  }

  function updateGanttTiming(id: string, index: number, value: string) {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    const timing = [...(node?.data?.ganttTiming ?? [])];
    timing[index] = value;
    return updateNodeData(id, { ganttTiming: timing }, `node:${id}:timing:${index}`);
  }

  function changeStateRole(id: string, role: 'start' | 'end' | 'state') {
    const node = graph.nodes.find((candidate) => candidate.id === id);
    if (!node || graph.kind !== 'state') return;
    const incoming = graph.edges.filter((edge) => edge.to === id).length;
    const outgoing = graph.edges.filter((edge) => edge.from === id).length;
    if (role === 'start' && (incoming !== 0 || outgoing !== 1)) return;
    if (role === 'end' && (incoming !== 1 || outgoing !== 0)) return;
    const wasPseudo = node.data?.stateRole === 'start' || node.data?.stateRole === 'end';
    const ref = role === 'state'
      ? wasPseudo ? nextSemanticRef(graph.nodes, 'State') : node.data?.ref ?? node.id
      : '[*]';
    setEditingNodeId(null);
    commitGraph({
      ...graph,
      nodes: graph.nodes.map((candidate) => candidate.id === id ? {
        ...candidate,
        label: role === 'start' ? t("开始") : role === 'end' ? t("结束") : nodeDisplayLabel(candidate, graph.kind),
        shape: role === 'state' ? 'rounded' : 'circle',
        data: { ...candidate.data, ref, stateRole: role },
      } : candidate),
    });
  }

  function handleNodePointerDown(event: ReactPointerEvent<HTMLDivElement>, node: MermaidFlowNode) {
    if (event.button !== 0 || editingNodeId === node.id || connectMode || handTool || spacePressedRef.current) return;
    event.stopPropagation();
    // Keep the pressed object under the pointer when its inspector appears.
    editorRef.current?.focus({ preventScroll: true });
    const stageRect = stageRef.current?.getBoundingClientRect();
    if (stageRect) selectionAnchorRef.current = { left: stageRect.left, top: stageRect.top };
    const point = pointFromEvent(event);
    const position = positions[node.id] ?? { x: 0, y: 0 };
    cancelPointerInteractions();
    setAlignmentGuides({});
    const additive = supportsMultiSelect && (event.shiftKey || event.metaKey || event.ctrlKey);
    const ids = additive ? selectedIds.includes(node.id) ? selectedIds.filter((id) => id !== node.id) : [...selectedIds, node.id]
      : selectedIds.includes(node.id) ? selectedIds : [node.id];
    selectNodes(ids);
    setEditingEdgeId(null);
    if (additive) return;
    const nextDrag = {
      id: node.id,
      pointerId: event.pointerId,
      initialPositions: positions,
      ids,
      offsetX: point.x - position.x,
      offsetY: point.y - position.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    draggingRef.current = nextDrag;
    setDragging(nextDrag);
    captureInteractionPointer(event.currentTarget, event.pointerId);
  }

  function activateNode(node: MermaidFlowNode) {
    if (connectMode) {
      if (connectingFrom) {
        addConnection(connectingFrom, node.id);
        return;
      }
      setConnectionIssue(null);
      setConnectingFrom(node.id);
    }
    setSelection({ kind: 'node', id: node.id });
    setEditingEdgeId(null);
  }

  function handleNodeClick(event: ReactMouseEvent<HTMLDivElement>, node: MermaidFlowNode) {
    event.stopPropagation();
    if (connectMode && event.detail > 1) return;
    // Accessibility activation has no pointerdown. Select it here as well,
    // without replaying selection for ordinary pointer clicks or drags.
    if (connectMode || event.detail === 0) activateNode(node);
  }

  function handleSequenceLifelineClick(event: ReactMouseEvent<HTMLElement | SVGElement>, node: MermaidFlowNode, selectWhenIdle = false) {
    event.stopPropagation();
    const suppressed = suppressConnectionClickRef.current;
    suppressConnectionClickRef.current = false;
    // A completed/cancelled drag can still emit a click. It must not append a
    // second message; keyboard activation (detail 0) is a separate action.
    if (suppressed && event.detail > 0) return;
    if (connectMode && event.detail > 1) return;
    if ((connectMode || selectWhenIdle) && !handTool && !spacePressedRef.current) activateNode(node);
  }

  function beginConnectionFrom(nodeId: string) {
    setConnectionIssue(null);
    setConnectMode(true);
    setConnectingFrom(nodeId);
    setSelection({ kind: 'node', id: nodeId });
    setEditingNodeId(null);
    setEditingEdgeId(null);
  }

  useLayoutEffect(() => {
    addConnectionRef.current = addConnection;
    beginConnectionFromRef.current = beginConnectionFrom;
  });

  function handleCanvasDoubleClick(event: ReactMouseEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    const independentBlankPair = blankClickCountRef.current === 2;
    blankClickCountRef.current = 0;
    if (!independentBlankPair
      || handTool || spacePressedRef.current || target.closest('[data-mermaid-node-id], [data-mermaid-edge-id], .canvas-edge-label')) return;
    addNode(pointFromEvent(event));
  }

  function openFinder(from: HTMLElement) {
    finderOpener.current = from;
    setFinderOpen(true);
  }

  function dismissFinder() {
    closeFinder();
    (finderOpener.current ?? editorRef.current)?.focus({ preventScroll: true });
  }

  function locateObject(object: CanvasObject, focusFields = false) {
    const node = object.kind === 'node' ? graph.nodes.find(item => item.id === object.id) : null;
    const position = node && positions[node.id], size = node && nodeSize(node, graph.kind);
    const target = position && size
      ? { x: position.x + size.width / 2, y: position.y + size.height / 2 }
      : edgeGeometries.get(object.id)?.label;
    if (!target) return;
    closeFinder();
    setHandTool(false);
    setConnectMode(false);
    setConnectingFrom(null);
    setConnectionIssue(null);
    setEditingNodeId(null);
    setEditingEdgeId(null);
    setSelection({ kind: object.kind, id: object.id });
    setZoomWithTarget(zoomRef.current, { kind: 'center', canvasX: target.x, canvasY: target.y });
    // A keyboard search leads straight into the selected object's controls.
    // Pointer selection leaves subsequent canvas shortcuts available.
    if (focusFields) requestAnimationFrame(() => {
      const pane = editorRef.current?.querySelector<HTMLElement>('.canvas-selection-panel');
      const first = pane?.querySelector<HTMLElement>('.canvas-semantic-inspector input:not(:disabled), .canvas-semantic-inspector select:not(:disabled)')
        ?? pane?.querySelector<HTMLElement>('button:not(:disabled), select:not(:disabled)');
      (first ?? editorRef.current)?.focus({ preventScroll: true });
      if (pane && first) {
        const field = first.getBoundingClientRect(), panel = pane.getBoundingClientRect();
        if (field.top < panel.top || field.bottom > panel.bottom) pane.scrollTop += field.top - panel.top - 6;
      }
    });
    else editorRef.current?.focus({ preventScroll: true });
  }

  function handleEditorKeyDown(event: ReactKeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement;
    if (target.closest('.canvas-finder')) return;
    if (event.key === 'Tab' && target.closest('.canvas-editor-toolbar, .canvas-selection-panel')) return;
    const isControl = target.matches('input, textarea, select') || target.isContentEditable;
    const pointerInteraction = draggingRef.current || resizingRef.current || connectionDragRef.current
      || marqueeRef.current || panStateRef.current;
    const historyKey = (event.metaKey || event.ctrlKey) && ['z', 'y'].includes(event.key.toLowerCase());
    if (pointerInteraction && event.key !== 'Escape' && !historyKey) {
      event.preventDefault();
      return;
    }
    if (event.metaKey || event.ctrlKey) {
      if (!isControl && !event.altKey && !event.shiftKey && !event.nativeEvent.isComposing && event.key.toLowerCase() === 'f') {
        event.preventDefault();
        openFinder(target);
        return;
      }
      if (!isControl && event.key.toLowerCase() === 'a') {
        event.preventDefault();
        if (supportsMultiSelect) selectNodes(graph.nodes.map((node) => node.id));
        return;
      }
      if (!isControl && event.key.toLowerCase() === 'z') {
        event.preventDefault();
        if (event.shiftKey) redoGraphChange();
        else undoGraphChange();
        return;
      }
      if (!isControl && event.key.toLowerCase() === 'y') {
        event.preventDefault();
        redoGraphChange();
        return;
      }
      if (!isControl && event.key.toLowerCase() === 'd' && selectedIds.length) {
        event.preventDefault();
        duplicateSelection();
        return;
      }
      if (!isControl && (event.key === '+' || event.key === '=' || event.code === 'NumpadAdd')) {
        event.preventDefault();
        zoomAroundViewportCenter(zoomRef.current + 0.1);
        return;
      }
      // The native Ctrl+Shift+Minus path can report two em dashes. Keep this
      // alias narrow so other layouts' physical Minus keys retain their meaning.
      const localizedMinus = event.key === '\u2014\u2014' && event.code === 'Minus'
        && event.ctrlKey && event.shiftKey && !event.metaKey && !event.altKey
        && !event.nativeEvent.isComposing;
      if (!isControl && (event.key === '-' || event.key === '_' || event.code === 'NumpadSubtract' || localizedMinus)) {
        event.preventDefault();
        zoomAroundViewportCenter(zoomRef.current - 0.1);
        return;
      }
      if (!isControl && (event.key === '0' || event.code === 'Numpad0')) {
        event.preventDefault();
        zoomAroundViewportCenter(1);
        return;
      }
    }
    if (!isControl && !event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'f') {
      event.preventDefault();
      fitContent(MAX_ZOOM, event.shiftKey);
      return;
    }
    if (!isControl && !event.metaKey && !event.ctrlKey && !event.altKey && event.key === '0') {
      event.preventDefault();
      zoomAroundViewportCenter(1);
      return;
    }
    if (!isControl && target.tagName !== 'BUTTON' && event.code === 'Space') {
      event.preventDefault();
      spacePressedRef.current = true;
      setSpacePressed(true);
      return;
    }
    if (event.key === 'Escape') {
      const isFormControl = target.matches('input, textarea, select') || target.isContentEditable;
      const hasCanvasState = Boolean(
        dragging || resizing || connectionDrag || marqueeRef.current || panStateRef.current || panning
        || connectingFrom || connectMode || editingNodeId || editingEdgeId || selection,
      );
      if (!isFormControl && !hasCanvasState) return;
      event.preventDefault();
      event.stopPropagation();
      if (isFormControl) target.blur();
      finishViewportPanByPointerId(panStateRef.current?.pointerId);
      cancelPointerInteractions();
      setConnectingFrom(null);
      setConnectMode(false);
      setConnectionIssue(null);
      setEditingNodeId(null);
      setEditingEdgeId(null);
      setSelection(null);
      return;
    }
    if (isControl || (target.tagName === 'BUTTON' && event.key === 'Enter')) return;
    if (!event.metaKey && !event.ctrlKey && !event.altKey && ['v', 'h'].includes(event.key.toLowerCase())) {
      setHandTool(event.key.toLowerCase() === 'h');
      setConnectMode(false);
      setConnectionIssue(null);
      event.preventDefault();
      return;
    }
    if (selectedIds.length && ['ArrowUp', 'ArrowRight', 'ArrowDown', 'ArrowLeft'].includes(event.key)) {
      event.preventDefault();
      const distance = event.shiftKey ? 10 : 1;
      nudgeSelectedNode(
        event.key === 'ArrowLeft' ? -distance : event.key === 'ArrowRight' ? distance : 0,
        event.key === 'ArrowUp' ? -distance : event.key === 'ArrowDown' ? distance : 0,
      );
      return;
    }
    if (event.key === 'Tab' && !event.shiftKey && selectedNode && quickAddDirections.length) {
      event.preventDefault();
      addConnectedNode(selectedNode.id, 'right');
      return;
    }
    if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'n') {
      event.preventDefault();
      addNode();
      return;
    }
    if (!event.metaKey && !event.ctrlKey && !event.altKey && event.key.toLowerCase() === 'c' && selectedNode) {
      event.preventDefault();
      beginConnectionFrom(selectedNode.id);
      return;
    }
    if ((event.key === 'Delete' || event.key === 'Backspace') && selection) {
      event.preventDefault();
      removeSelection();
    } else if (event.key === 'Enter' && selection?.kind === 'node'
      && !(graph.kind === 'state' && selectedNode?.data?.stateRole !== 'state')) {
      event.preventDefault();
      setEditingNodeId(selection.id);
    } else if (event.key === 'Enter' && selection?.kind === 'edge' && edgeSupportsLabel) {
      event.preventDefault();
      setEditingEdgeId(selection.id);
    }
  }

  function startConnectionDrag(
    event: ReactPointerEvent<HTMLElement | SVGElement>,
    nodeId: string,
    source: ConnectionDrag['source'] = 'connector',
  ) {
    if (event.button !== 0 || handTool || spacePressedRef.current) return;
    event.preventDefault();
    event.stopPropagation();
    cancelPointerInteractions();
    suppressConnectionClickRef.current = false;
    setConnectionIssue(null);
    setSelection({ kind: 'node', id: nodeId });
    setEditingNodeId(null);
    setEditingEdgeId(null);
    const origin = pointFromEvent(event);
    const nextConnection = {
      from: nodeId,
      pointerId: event.pointerId,
      origin,
      pointer: origin,
      target: null,
      source,
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    connectionDragRef.current = nextConnection;
    setConnectionDrag(nextConnection);
    captureInteractionPointer(event.currentTarget, event.pointerId);
  }

  function startResizeDrag(
    event: ReactPointerEvent<HTMLButtonElement>,
    node: MermaidFlowNode,
    handle: MermaidCanvasResizeHandle,
  ) {
    if (event.button !== 0 || graph.kind !== 'sequence' || handTool || spacePressedRef.current) return;
    const position = positions[node.id];
    if (!position) return;
    event.preventDefault();
    event.stopPropagation();
    cancelPointerInteractions();
    setSelection({ kind: 'node', id: node.id });
    setEditingNodeId(null);
    setEditingEdgeId(null);
    const nextResize: ResizeState = {
      id: node.id,
      pointerId: event.pointerId,
      handle,
      startPosition: position,
      startSize: {
        width: nodeSize(node, graph.kind).width,
        height: mermaidSequenceLifelineHeight(node, stageHeight, position.y),
      },
      startClientX: event.clientX,
      startClientY: event.clientY,
      moved: false,
    };
    resizingRef.current = nextResize;
    setResizing(nextResize);
    captureInteractionPointer(event.currentTarget, event.pointerId);
  }

  function setZoomWithTarget(nextZoom: number, target: ViewportTarget) {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage) return;
    const normalized = clampZoom(nextZoom);
    pendingViewportRef.current = { target, expectedZoom: normalized };
    if (Math.abs(normalized - zoom) <= 0.0005) {
      applyViewportTarget(viewport, stage, target, normalized);
      pendingViewportRef.current = null;
      shouldCenterViewport.current = false;
      return;
    }
    zoomRef.current = normalized;
    setZoom(normalized);
  }

  function zoomAtPoint(nextZoom: number, clientX: number, clientY: number) {
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!viewport || !stage) return;
    // At a zoom limit, preserve the existing scroll position. Reapplying an
    // unchanged anchor can accumulate rounding of fractional layout offsets.
    // Explicit fit/reset still uses setZoomWithTarget to reposition the view.
    if (Math.abs(clampZoom(nextZoom) - zoom) <= 0.0005) return;
    const viewportRect = viewport.getBoundingClientRect();
    const stageRect = stage.getBoundingClientRect();
    const viewportX = Math.max(0, Math.min(viewport.clientWidth, clientX - viewportRect.left));
    const viewportY = Math.max(0, Math.min(viewport.clientHeight, clientY - viewportRect.top));
    const currentZoom = zoom;
    setZoomWithTarget(nextZoom, {
      kind: 'anchor',
      canvasX: Math.max(0, Math.min(stageWidth, (clientX - stageRect.left) / currentZoom)),
      canvasY: Math.max(0, Math.min(stageHeight, (clientY - stageRect.top) / currentZoom)),
      viewportX,
      viewportY,
    });
  }

  useLayoutEffect(() => {
    zoomRef.current = zoom;
    zoomAtPointRef.current = zoomAtPoint;
  });

  function zoomAroundViewportCenter(nextZoom: number) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const rect = viewport.getBoundingClientRect();
    zoomAtPoint(nextZoom, rect.left + viewport.clientWidth / 2, rect.top + viewport.clientHeight / 2);
  }

  function fitContent(maxZoom = MAX_ZOOM, selectedOnly = false) {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const focusGraph = selectedOnly && selectedIds.length ? {
      ...graph, nodes: graph.nodes.filter((node) => selectedIds.includes(node.id)),
      edges: [], data: { ...graph.data, groups: undefined },
    } : graph;
    const bounds = mermaidCanvasLayoutBounds(focusGraph, canvasLayout);
    const nextZoom = mermaidCanvasFitZoom(bounds, viewport.clientWidth, viewport.clientHeight, maxZoom);
    setZoomWithTarget(nextZoom, {
      kind: 'center',
      canvasX: (bounds.minX + bounds.maxX) / 2,
      canvasY: (bounds.minY + bounds.maxY) / 2,
    });
  }

  // Resize and tab changes preserve the user's zoom. F / “适配” explicitly
  // refits; an inspector opening must never zoom the object under the pointer.
  useLayoutEffect(() => {
    const id = revealNodeRef.current;
    if (!id || !positions[id]) return;
    revealNodeRef.current = null;
    const viewport = viewportRef.current;
    // Sequence lifeline hit targets share this ID but have zero width.
    // Reveal the full participant card rather than only its center line.
    const element = stageRef.current?.querySelector<HTMLElement>(`.mermaid-canvas-node[data-mermaid-node-id="${CSS.escape(id)}"]`);
    if (!viewport || !element) return;
    const rect = element.getBoundingClientRect();
    const view = viewport.getBoundingClientRect();
    const inset = 36;
    if (rect.left < view.left + inset) viewport.scrollLeft -= view.left + inset - rect.left;
    else if (rect.right > view.right - inset) viewport.scrollLeft += rect.right - view.right + inset;
    if (rect.top < view.top + inset) viewport.scrollTop -= view.top + inset - rect.top;
    else if (rect.bottom > view.bottom - inset) viewport.scrollTop += rect.bottom - view.bottom + inset;
  }, [positions]);

  // Revealing a wrapping inspector must not move a node away from the second
  // click of a double-click or from the pointer that just started dragging it.
  useLayoutEffect(() => {
    const anchor = selectionAnchorRef.current;
    selectionAnchorRef.current = null;
    const viewport = viewportRef.current;
    const stage = stageRef.current;
    if (!anchor || !viewport || !stage) return;
    const rect = stage.getBoundingClientRect();
    viewport.scrollLeft += rect.left - anchor.left;
    viewport.scrollTop += rect.top - anchor.top;
  });

  function handleViewportPointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.button === 0 || event.button === 1) editorRef.current?.focus({ preventScroll: true });
    const target = event.target as Element;
    const directPan = event.button === 0 && !target.closest(
      '[data-mermaid-node-id], [data-mermaid-edge-id], button, input, textarea, select, a, [contenteditable="true"]',
    );
    if (directPan && supportsMultiSelect && !handTool && !spacePressedRef.current && !connectMode) {
      const start = pointFromEvent(event);
      const next = { pointerId: event.pointerId, start, end: start, initial: event.shiftKey || event.metaKey || event.ctrlKey ? selectedIds : [] };
      marqueeRef.current = next;
      setMarquee(next);
      didPanRef.current = false;
      event.currentTarget.setPointerCapture(event.pointerId);
      event.preventDefault();
      return;
    }
    const shouldPan = event.button === 1 || (event.button === 0 && (spacePressedRef.current || handTool || directPan));
    if (!shouldPan || dragging || resizing || connectionDrag) return;
    const viewport = viewportRef.current;
    if (!viewport) return;
    const captureImmediately = event.button === 1 || spacePressedRef.current;
    // Keep an ordinary blank click/double-click available for clearing the
    // selection or adding a node. Direct left-button panning is captured only
    // after the pointer crosses the movement threshold below.
    if (captureImmediately) event.preventDefault();
    event.stopPropagation();
    didPanRef.current = false;
    panStateRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      scrollLeft: viewport.scrollLeft,
      scrollTop: viewport.scrollTop,
      captured: captureImmediately,
    };
    if (captureImmediately) {
      try {
        viewport.setPointerCapture(event.pointerId);
        setPanning(true);
      } catch {
        panStateRef.current = null;
        setPanning(false);
      }
    }
  }

  function handleViewportPointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    const box = marqueeRef.current;
    if (box && box.pointerId === event.pointerId) {
      // A lost/retargeted release must not turn a later hover into selection.
      if ((event.buttons & 1) === 0) {
        finishMarqueeByPointerId(event.pointerId);
        return;
      }
      const end = pointFromEvent(event);
      const moved = Math.hypot(end.x - box.start.x, end.y - box.start.y) * zoom > 3;
      if (moved) {
        didPanRef.current = true;
        const next = { ...box, end };
        marqueeRef.current = next;
        setMarquee(next);
        selectNodes(toggleCanvasSelection(box.initial, nodesInCanvasRect(graph, positions, box.start, end, event.altKey)));
      }
      return;
    }
    const pan = panStateRef.current;
    const viewport = viewportRef.current;
    if (!pan || pan.pointerId !== event.pointerId || !viewport) return;
    if (event.buttons === 0) {
      finishViewportPanByPointerId(event.pointerId);
      return;
    }
    const deltaX = event.clientX - pan.startX;
    const deltaY = event.clientY - pan.startY;
    const crossedThreshold = Math.abs(deltaX) > 3 || Math.abs(deltaY) > 3;
    if (!pan.captured && !crossedThreshold) return;
    event.preventDefault();
    if (!pan.captured) {
      try {
        viewport.setPointerCapture(event.pointerId);
        pan.captured = true;
        setPanning(true);
      } catch {
        finishViewportPanByPointerId(event.pointerId);
        return;
      }
    }
    if (crossedThreshold) didPanRef.current = true;
    viewport.scrollLeft = pan.scrollLeft - deltaX;
    viewport.scrollTop = pan.scrollTop - deltaY;
  }

  function finishViewportPan(event: ReactPointerEvent<HTMLDivElement>) {
    finishMarqueeByPointerId(event.pointerId);
    finishViewportPanByPointerId(event.pointerId);
  }

  return (
    <div
      className={`mermaid-canvas-editor canvas-style-${canvasStyle}`}
      ref={editorRef}
      role="region"
      aria-label={t("Mermaid 可视化画布编辑器")}
      tabIndex={0}
      onKeyDown={handleEditorKeyDown}
    >
      <div className="canvas-editor-toolbar" role="group" aria-label={t('画布编辑工具')} onMouseDown={(event) => {
        // Let an inline label blur and finish before the clicked tool runs.
        // Property fields retain focus so their existing toolbar/history flow stays intact.
        if ((event.target as Element).closest('button') && !editingNodeId && !editingEdgeId) event.preventDefault();
      }}>
        <div className="canvas-primary-tools">
        <div className="canvas-tool-group" role="group" aria-label={t("画布工具")}>
          <button type="button" className={!handTool && !connectMode ? 'active' : ''} aria-pressed={!handTool && !connectMode} title={t("选择工具（V）")} onClick={() => { setHandTool(false); setConnectMode(false); setConnectionIssue(null); }}><MousePointer2 size={14} />{t("选择")}</button>
          <button type="button" className={handTool ? 'active' : ''} aria-pressed={handTool} title={t("平移工具（H），或按住空格拖动")} onClick={() => { setHandTool(true); setConnectMode(false); setConnectionIssue(null); }}><Hand size={14} />{t("平移")}</button>
        </div>
        <div className="canvas-tool-group history-tools" role="group" aria-label={t("编辑历史")}>
          <button type="button" onClick={undoGraphChange} disabled={!historyStatus.undo} title={t("撤销（⌘/Ctrl Z）")} aria-label={t("撤销")}><Undo2 size={14} /></button>
          <button type="button" onClick={redoGraphChange} disabled={!historyStatus.redo} title={t("重做（⌘/Ctrl Shift Z）")} aria-label={t("重做")}><Redo2 size={14} /></button>
        </div>
        <div className="canvas-tool-group primary-tools">
          <button type="button" onClick={() => addNode()}><Plus size={15} /> {copy.add}</button>
          <button
            type="button"
            className={connectMode ? 'active' : ''}
            onClick={() => {
              setConnectionIssue(null);
              setHandTool(false);
              if (connectMode) {
                setConnectMode(false);
                setConnectingFrom(null);
              } else if (selectedNode) {
                beginConnectionFrom(selectedNode.id);
              } else {
                setConnectMode(true);
                setConnectingFrom(null);
              }
            }}
            aria-pressed={connectMode}
          >
            <Link2 size={15} /> {copy.connect}
          </button>

        </div>

        <div className="canvas-command-group">
          <button type="button" ref={finderTrigger} aria-label={t('查找图中对象')} title={t('查找图中对象') + ' (⌘/Ctrl F)'} aria-expanded={finderOpen && active && !suspended} onClick={event => { if (finderOpen) dismissFinder(); else openFinder(event.currentTarget); }}><Search size={15} aria-hidden="true" /><span>{t('查找')}</span></button>
          <button type="button" className="canvas-tools-disclosure" aria-expanded={toolsOpen} aria-controls={canvasId + '-tools'} onClick={() => setToolsOpen(open => !open)}><SlidersHorizontal size={15} aria-hidden="true" />{t('更多工具')}</button>
        </div>
        <div className="canvas-zoom-tools" role="group" aria-label={t("画布缩放")}>
          <button type="button" onClick={() => zoomAroundViewportCenter(zoomRef.current - 0.1)} aria-label={t("缩小画布")} title={t("缩小（⌘/Ctrl -）")}><ZoomOut size={15} /></button>
          <button type="button" className="canvas-zoom-value" onClick={() => zoomAroundViewportCenter(1)} aria-label={t("当前缩放 {0}%，点击重置", Math.round(zoom * 100))} title={t("重置为 100%（0 或 ⌘/Ctrl 0）")}>{Math.round(zoom * 100)}%</button>
          <button type="button" onClick={() => zoomAroundViewportCenter(zoomRef.current + 0.1)} aria-label={t("放大画布")} title={t("放大（⌘/Ctrl +）")}><ZoomIn size={15} /></button>
          <button type="button" className="canvas-fit-button" onClick={() => fitContent()} title={t("适配全部内容（F）")}><Maximize2 size={14} />  {t("适配")}</button>
          <button type="button" disabled={!selectedIds.length} onClick={() => fitContent(MAX_ZOOM, true)} title={t("适配选中对象（Shift F）")}>{t("选区")}</button>
        </div>
      </div>

      <div id={canvasId + '-tools'} className={'canvas-tool-shelf' + (toolsOpen ? ' open' : '')}>
        <div className="canvas-tool-group"><button type="button" onClick={applyAutomaticLayout} title={t("重新排列{0}", inSentence(copy.nodes))}><RefreshCcw size={14} />  {t("自动排列")}</button></div>
        {graph.kind === 'flowchart' ? <div className="canvas-tool-group"><button type="button" onClick={addGroup}>{graph.data?.diagramType === 'usecase' ? t("系统边界") : t("包 / 分组")}</button></div> : null}
        {graph.data?.diagramType === 'usecase' ? <div className="canvas-tool-group">
          <button type="button" onClick={() => addUseCaseObject(true)}>{t("参与者")}</button>
          <button type="button" onClick={() => addUseCaseObject(false)}>{t("用例")}</button>
        </div> : null}
        {/* Use cases have buttons of their own above, so the general shapes take less room. */}
        <div className={`canvas-node-library${graph.data?.diagramType === 'usecase' ? ' icons-only' : ''}`} role="group" aria-label={t("{0}库", copy.node)}>
          {nodePresets.map((preset) => {
            const Icon = preset.icon;
            const disabled = Boolean(preset.requiresSelection && (!selectedNode || selectedNode.data?.stateRole !== 'state'));
            return (
              <button
                type="button"
                key={preset.id}
                disabled={disabled}
                onClick={() => addPresetNode(preset)}
                title={`${preset.description}${preset.requiresSelection ? t("（先选择普通状态）") : ''}`}
              >
                <Icon size={13} /><span>{preset.label}</span>
              </button>
            );
          })}
        </div>

        {graph.kind === 'flowchart' || graph.kind === 'state' ? (
          <div className="canvas-direction-tools" role="group" aria-label={t("图表方向")}>
            {DIRECTION_OPTIONS.map(({ value, label, icon: Icon }) => (
              <button
                type="button"
                key={value}
                className={graph.direction === value || (graph.direction === 'TB' && value === 'TD') ? 'active' : ''}
                aria-pressed={graph.direction === value || (graph.direction === 'TB' && value === 'TD')}
                onClick={() => commitGraph({ ...graph, direction: value })}
                aria-label={label}
                title={label}
              >
                <Icon size={15} aria-hidden="true" />
              </button>
            ))}
          </div>
        ) : null}

        <div className="canvas-assist-tools" role="group" aria-label={t("画布辅助")}>
          <button type="button" className={snapToGrid ? 'active' : ''} onClick={() => setSnapToGrid((value) => !value)} aria-pressed={snapToGrid} title={t("拖动时吸附到网格和其他对象")}><Square size={12} />  {t("吸附")}</button>
        </div>

        <div className="canvas-style-tools" role="group" aria-label={t("画布风格")}>
          <button type="button" className={canvasStyle === 'standard' ? 'active' : ''} onClick={() => setCanvasStyle('standard')} aria-pressed={canvasStyle === 'standard'}><Square size={13} />  {t("标准")}</button>
          <button type="button" className={canvasStyle === 'handdrawn' ? 'active' : ''} onClick={() => setCanvasStyle('handdrawn')} aria-pressed={canvasStyle === 'handdrawn'}><Pencil size={13} />  {t("手绘")}</button>
        </div>

      </div>
      </div>
      {finderOpen && active && !suspended && <CanvasObjectFinder graph={graph} nodeName={copy.node} edgeName={copy.edge}
        labelFor={nodeDisplayLabel} trigger={finderTrigger} onPick={locateObject} onClose={closeFinder} onDismiss={dismissFinder} />}
      <div className="canvas-edit-body">
      <aside className="canvas-selection-panel" aria-label={t('对象属性')}>
        <header className="canvas-properties-heading"><Settings2 size={15} aria-hidden="true" /><strong>{t('对象属性')}</strong>
          <span>{selectedNode ? copy.node : selectedEdge ? copy.edge : ''}</span></header>
        <div className="canvas-context-bar" aria-live="polite" onMouseDown={(event) => { if ((event.target as Element).closest('button')) event.preventDefault(); }}>
          {connectMode ? (
            <>
              <span className="canvas-selection-title"><Link2 size={13} /><b>{connectingNode ? t("起点：{0}", nodeDisplayLabel(connectingNode, graph.kind) || connectingNode.id) : t("添加{0}", inSentence(copy.edge))}</b></span>
              <span className="canvas-context-divider" />
              <span className="canvas-connect-guidance">
                {connectingNode
                  ? t("点击目标{0}{1}完成{2}；可连续添加", inSentence(copy.node), graph.kind === 'sequence' ? t("或其生命线") : '', inSentence(copy.edge))
                  : t("先点击一个{0}作为起点", inSentence(copy.node, true))}
              </span>
              {connectingNode ? <button type="button" onClick={() => { setConnectionIssue(null); setConnectingFrom(null); setSelection(null); }}>{t("重选起点")}</button> : null}
              <button type="button" onClick={() => { setConnectionIssue(null); setConnectMode(false); setConnectingFrom(null); }}>{t("完成")}</button>
            </>
          ) : selectedIds.length > 1 ? (
            <>
              <span className="canvas-selection-title"><b>{t("已选择 {0} 个对象", selectedIds.length)}</b></span>
              <button type="button" onClick={() => arrangeSelection('left')}>{t("左对齐")}</button>
              <button type="button" onClick={() => arrangeSelection('center')}>{t("水平居中")}</button>
              <button type="button" onClick={() => arrangeSelection('top')}>{t("顶端对齐")}</button>
              <button type="button" onClick={() => arrangeSelection('middle')}>{t("垂直居中")}</button>
              <button type="button" disabled={selectedIds.length < 3} onClick={() => arrangeSelection('horizontal')}>{t("水平分布")}</button>
              <button type="button" disabled={selectedIds.length < 3} onClick={() => arrangeSelection('vertical')}>{t("垂直分布")}</button>
              <button type="button" onClick={duplicateSelection} title={t("复制选中对象（⌘/Ctrl D）")}><Copy size={13} />{t("复制")}</button>
              <button type="button" className="danger" onClick={removeSelection}><Trash2 size={13} />{t("删除")}</button>
            </>
          ) : selectedNode ? (
            <>
              <span className="canvas-selection-title"><MousePointer2 size={13} /><b>{nodeDisplayLabel(selectedNode, graph.kind) || selectedNode.id}</b></span>
              {graph.data?.groups?.length ? <label className="canvas-group-membership">{t("所属包 / 边界")} <select aria-label={t("所属包 / 边界")} value={selectedNode.data?.groupId ?? ''} onChange={(event) => updateNodeData(selectedNode.id, { groupId: event.target.value || undefined })}>
                <option value="">{t("外部")}</option>
                {graph.data.groups.map((group) => <option key={group.id} value={group.id}>{group.label}</option>)}
              </select></label> : null}
              <span className="canvas-context-divider" />
              {canRenameSelectedNode ? <button type="button" onClick={() => setEditingNodeId(selectedNode.id)}><Pencil size={13} />  {t("改名")}</button> : null}
              {!(graph.kind === 'state' && selectedNode.data?.stateRole !== 'state') ? <button type="button" onClick={duplicateSelectedNode} title={t("复制（⌘/Ctrl D）")}><Plus size={13} />  {t("复制")}</button> : null}
              {graph.kind === 'flowchart' ? (
                <div className="canvas-shape-tools" role="group" aria-label={t("节点形状")}>
                  <span className="canvas-property-label" aria-hidden="true">{t("节点形状")}</span>
                  {SHAPE_OPTIONS.map(({ value, label, icon: Icon }) => (
                    <button
                      type="button"
                      key={value}
                      className={selectedNode.shape === value ? 'active' : ''} aria-pressed={selectedNode.shape === value}
                      onClick={() => updateNode(selectedNode.id, { shape: value })}
                      title={label}
                      aria-label={label}
                    >
                      <Icon size={13} /><span>{label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
              {graph.kind === 'flowchart' ? (
                <div className="canvas-shape-tools" role="group" aria-label={t("在其后添加")}>
                  <span className="canvas-property-label" aria-hidden="true">{t("在其后添加")}</span>
                  <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'flow-process')}><ArrowRight size={13} />  {t("下游流程")}</button>
                  <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'bottom', 'flow-decision')}><Diamond size={13} />  {t("分支判断")}</button>
                </div>
              ) : null}
              {graph.kind === 'sequence' ? (
                <div className="canvas-semantic-tools" role="group" aria-label={t("参与者类型")}>
                  <button type="button" className={selectedNode.data?.sequenceType === 'actor' ? 'active' : ''} onClick={() => updateNodeData(selectedNode.id, { sequenceType: 'actor' })}>{t("角色")}</button>
                  <button type="button" className={selectedNode.data?.sequenceType !== 'actor' ? 'active' : ''} onClick={() => updateNodeData(selectedNode.id, { sequenceType: 'participant' })}>{t("参与者")}</button>
                  <button type="button" onClick={() => beginConnectionFrom(selectedNode.id)}><Link2 size={13} />  {t("从这里发消息")}</button>
                  <button type="button" disabled={selectedNodeIndex <= 0} onClick={() => addSequenceMessageToNeighbor(selectedNode.id, -1)}><ArrowLeft size={13} />  {t("发给上一个")}</button>
                  <button type="button" disabled={selectedNodeIndex < 0 || selectedNodeIndex >= graph.nodes.length - 1} onClick={() => addSequenceMessageToNeighbor(selectedNode.id, 1)}><ArrowRight size={13} />  {t("发给下一个")}</button>
                  <button type="button" onClick={() => addConnection(selectedNode.id, selectedNode.id)}>{t("自消息")}</button>
                  <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'sequence-participant')}><Plus size={13} />  {t("新参与者并发送")}</button>
                </div>
              ) : null}
              {graph.kind === 'state' ? (
                <div className="canvas-semantic-tools" role="group" aria-label={t("状态类型")}>
                  <button type="button" className={selectedNode.data?.stateRole === 'state' ? 'active' : ''} onClick={() => changeStateRole(selectedNode.id, 'state')}>{t("普通状态")}</button>
                  <button type="button" className={selectedNode.data?.stateRole === 'start' ? 'active' : ''} disabled={selectedNode.data?.stateRole !== 'start' && (selectedNodeIncoming !== 0 || selectedNodeOutgoing !== 1)} onClick={() => changeStateRole(selectedNode.id, 'start')}>{t("开始")}</button>
                  <button type="button" className={selectedNode.data?.stateRole === 'end' ? 'active' : ''} disabled={selectedNode.data?.stateRole !== 'end' && (selectedNodeIncoming !== 1 || selectedNodeOutgoing !== 0)} onClick={() => changeStateRole(selectedNode.id, 'end')}>{t("结束")}</button>
                  {selectedNode.data?.stateRole === 'state' ? <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'state-state')}><ArrowRight size={13} />  {t("下一状态")}</button> : null}
                  {selectedNode.data?.stateRole === 'state' ? <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'top', 'state-start', 'to-parent')}><Circle size={12} />  {t("添加起点")}</button> : null}
                  {selectedNode.data?.stateRole === 'state' ? <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'bottom', 'state-end')}><Circle size={12} />  {t("添加终点")}</button> : null}
                </div>
              ) : null}
              {graph.kind === 'mindmap' ? (
                <div className="canvas-semantic-tools" role="group" aria-label={t("主题结构")}>
                  <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'mind-topic')}><Plus size={13} />  {t("子主题")}</button>
                  <button type="button" onClick={() => addMindmapSibling(selectedNode.id)}><ArrowDown size={13} />  {t("同级主题")}</button>
                </div>
              ) : null}
              {graph.kind === 'gantt' ? (
                <div className="canvas-semantic-tools" role="group" aria-label={t("任务结构")}>
                  <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'gantt-task')}><ArrowRight size={13} />  {t("后续任务")}</button>
                  <button type="button" onClick={() => addGanttParallel(selectedNode.id)}><ArrowDown size={13} />  {t("并行任务")}</button>
                  <button type="button" onClick={() => addGanttParallel(selectedNode.id, 'gantt-milestone')}><Diamond size={12} />  {t("里程碑")}</button>
                </div>
              ) : null}
              {graph.kind === 'class' ? <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'class-class')}><Plus size={13} />  {t("关联类")}</button> : null}
              {graph.kind === 'er' ? <button type="button" onClick={() => addConnectedNode(selectedNode.id, 'right', 'er-entity')}><Plus size={13} />  {t("关联实体")}</button> : null}
              <button type="button" className="danger" disabled={(graph.kind === 'mindmap' || graph.kind === 'gantt') && graph.nodes.length === 1} onClick={removeSelection}><Trash2 size={13} />  {t("删除")}</button>
            </>
          ) : selectedEdge ? (
            <>
              <span className="canvas-selection-title"><Link2 size={13} /><b>{selectedEdge.label || t("已选{0}", inSentence(copy.edge))}</b></span>
              <span className="canvas-context-divider" />
              {edgeSupportsLabel ? <button type="button" onClick={() => setEditingEdgeId(selectedEdge.id)}><Pencil size={13} /> {t(selectedEdge.label ? "改{0}" : "加{0}", inSentence(t(graph.kind === 'sequence' ? "消息" : "说明")))}</button> : null}
              {graph.kind === 'flowchart' ? (
                <div className="canvas-edge-style-tools" role="group" aria-label={t("连线样式")}>
                  {EDGE_OPTIONS.map(({ value, label }) => (
                    <button type="button" key={value} className={selectedEdge.style === value ? 'active' : ''} aria-pressed={selectedEdge.style === value} onClick={() => updateEdge(selectedEdge.id, { style: value })}>{label}</button>
                  ))}
                </div>
              ) : null}
              {graph.kind === 'sequence' ? (
                <div className="canvas-semantic-tools" role="group" aria-label={t("消息顺序")}>
                  <label className="canvas-context-select"><span>{t("类型")}</span><select value={selectedEdge.data?.token ?? '->>'} onChange={(event) => updateEdgeToken(selectedEdge.id, event.target.value)}>{SEQUENCE_MESSAGE_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                  <button type="button" disabled={selectedSequenceIndex <= 0} onClick={() => moveEdge(selectedEdge.id, -1)}><ArrowUp size={13} />  {t("提前")}</button>
                  <button type="button" disabled={selectedSequenceIndex < 0 || selectedSequenceIndex >= graph.edges.length - 1} onClick={() => moveEdge(selectedEdge.id, 1)}><ArrowDown size={13} />  {t("延后")}</button>
                </div>
              ) : null}
              {canReverseSelectedEdge ? <button type="button" onClick={reverseSelectedEdge}><RefreshCcw size={13} />  {t("反向{0}", inSentence(copy.edge))}</button> : null}
              {canRemoveSelectedEdge ? <button type="button" className="danger" onClick={removeSelection}><Trash2 size={13} /> {graph.kind === 'mindmap' ? t("移到根主题") : t("删除")}</button> : null}
            </>
          ) : (
            <div className="canvas-idle-hint"><strong>{t('选择一个{0}或{1}', inSentence(copy.node, true), inSentence(copy.edge))}</strong>
              <span>{t('在图上点选，或按名称查找。')}</span>
              <button type="button" onClick={event => openFinder(event.currentTarget)}><ScanSearch size={15} aria-hidden="true" />{t('查找对象')}</button>
            </div>
          )}
        </div>

        {selectedNode && (graph.kind === 'class' || graph.kind === 'er') ? (
          <div className="canvas-semantic-inspector canvas-details-inspector">
            <span className="canvas-inspector-heading">{graph.kind === 'class' ? t("类成员") : t("实体字段")}</span>
            <div className="canvas-detail-list">
              {(selectedNode.data?.details ?? []).map((detail, index) => (
                <label key={`${selectedNode.id}-detail-editor-${index}`}>
                  <span>{index + 1}</span>
                  <input
                    {...propertyInputEvents}
                    value={detail}
                    onChange={(event) => updateNodeDetail(selectedNode.id, index, event.target.value)}
                    placeholder={graph.kind === 'class' ? t("+String id 或 +save()") : 'string id PK'}
                    aria-label={`${graph.kind === 'class' ? t("类成员") : t("实体字段")} ${index + 1}`}
                  />
                  <button type="button" className="canvas-detail-remove" onClick={() => removeNodeDetail(selectedNode.id, index)} aria-label={t("删除第 {0} 项", index + 1)}><Trash2 size={12} /></button>
                </label>
              ))}
              <button type="button" className="canvas-detail-add" onClick={() => addNodeDetail(selectedNode.id)}><Plus size={12} aria-hidden="true" />{t("添加{0}", inSentence(t(graph.kind === 'class' ? "成员" : "字段")))}</button>
            </div>
          </div>
        ) : null}

        {selectedNode && graph.kind === 'gantt' ? (
          <div className="canvas-semantic-inspector canvas-gantt-inspector">
            <label><span>{t("分组")}</span><input {...propertyInputEvents} value={selectedNode.data?.ganttSection ?? ''} onChange={(event) => updateNodeData(selectedNode.id, { ganttSection: event.target.value }, `node:${selectedNode.id}:section`)} placeholder={t("例如：设计")} /></label>
            <label><span>{t("任务 ID")}</span><GanttInput {...propertyInputEvents} key={`${selectedNode.id}-ref`} revision={graph} value={selectedNode.data?.ref ?? selectedNode.id} onChange={(value) => updateNodeData(selectedNode.id, { ref: value }, `node:${selectedNode.id}:ref`)} placeholder={t("唯一 ID")} /></label>
            <label><span>{t("开始")}</span><GanttInput {...propertyInputEvents} key={`${selectedNode.id}-start`} revision={graph} disabled={selectedGanttHasDependency} value={selectedGanttStart} onChange={(value) => updateNodeData(selectedNode.id, { ganttStart: value }, `node:${selectedNode.id}:start`)} placeholder={selectedGanttHasDependency ? t("由依赖关系决定") : ganttDateFormat(graph)} /></label>
            <label><span>{t("工期 / 结束")}</span><GanttInput {...propertyInputEvents} key={`${selectedNode.id}-timing`} revision={graph} value={selectedNode.data?.ganttTiming?.[0] ?? '1d'} onChange={(value) => updateGanttTiming(selectedNode.id, 0, value)} placeholder={t("例如：5d 或 2026-01-10")} /></label>
            <div className="canvas-gantt-statuses" role="group" aria-label={t("任务状态")}>
              <span>{t("状态")}</span>
              {GANTT_STATUS_OPTIONS.map((option) => (
                <button type="button" key={option.value} aria-pressed={selectedNode.data?.ganttStatuses?.includes(option.value) ?? false} className={selectedNode.data?.ganttStatuses?.includes(option.value) ? 'active' : ''} onClick={() => toggleGanttStatus(selectedNode.id, option.value)}>{option.label}</button>
              ))}
            </div>
          </div>
        ) : null}

        {selectedEdge ? (
          <div className="canvas-semantic-inspector canvas-edge-inspector">
            {!selectedEdgeTouchesStatePseudo ? (
              <>
                <label>
                  <span>{graph.kind === 'mindmap' ? t("父主题") : graph.kind === 'gantt' ? t("前置任务") : t("起点")}</span>
                  <select value={selectedEdge.from} onChange={(event) => retargetEdge(selectedEdge.id, 'from', event.target.value)}>
                    {graph.nodes.map((node) => <option key={node.id} value={node.id} disabled={!canRetargetEdge(selectedEdge, 'from', node.id)}>{nodeDisplayLabel(node, graph.kind) || node.id}</option>)}
                  </select>
                </label>
                <label>
                  <span>{graph.kind === 'mindmap' ? t("子主题") : graph.kind === 'gantt' ? t("后续任务") : t("终点")}</span>
                  <select value={selectedEdge.to} onChange={(event) => retargetEdge(selectedEdge.id, 'to', event.target.value)}>
                    {graph.nodes.map((node) => <option key={node.id} value={node.id} disabled={!canRetargetEdge(selectedEdge, 'to', node.id)}>{nodeDisplayLabel(node, graph.kind) || node.id}</option>)}
                  </select>
                </label>
              </>
            ) : <span className="canvas-inspector-note">{t("开始或结束状态的连接端点由状态语义固定")}</span>}
            {graph.kind === 'class' && selectedClassRelation ? (
              <>
                <label><span>{t("关系类型")}</span><select value={selectedClassRelation.relation} onChange={(event) => updateEdgeToken(selectedEdge.id, replaceClassRelation(selectedEdge.data?.token, event.target.value))}>{CLASS_RELATION_OPTIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <label><span>{t("起点多重性")}</span><input {...propertyInputEvents} value={selectedClassRelation.fromMultiplicity ?? ''} onChange={(event) => updateEdgeToken(selectedEdge.id, replaceClassMultiplicity(selectedEdge.data?.token, 'from', event.target.value), `edge:${selectedEdge.id}:fromMultiplicity`)} placeholder={t("例如 1")} /></label>
                <label><span>{t("终点多重性")}</span><input {...propertyInputEvents} value={selectedClassRelation.toMultiplicity ?? ''} onChange={(event) => updateEdgeToken(selectedEdge.id, replaceClassMultiplicity(selectedEdge.data?.token, 'to', event.target.value), `edge:${selectedEdge.id}:toMultiplicity`)} placeholder={t("例如 0..*")} /></label>
              </>
            ) : null}
            {graph.kind === 'er' && selectedErRelation ? (
              <>
                <label><span>{t("起点基数")}</span><select value={selectedErRelation.from} onChange={(event) => updateEdgeToken(selectedEdge.id, makeErToken(event.target.value as ErCardinality, selectedErRelation.to, selectedErRelation.identifying))}>{ER_CARDINALITIES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <label><span>{t("终点基数")}</span><select value={selectedErRelation.to} onChange={(event) => updateEdgeToken(selectedEdge.id, makeErToken(selectedErRelation.from, event.target.value as ErCardinality, selectedErRelation.identifying))}>{ER_CARDINALITIES.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}</select></label>
                <label><span>{t("关系")}</span><select value={selectedErRelation.identifying ? 'identifying' : 'non-identifying'} onChange={(event) => updateEdgeToken(selectedEdge.id, makeErToken(selectedErRelation.from, selectedErRelation.to, event.target.value === 'identifying'))}><option value="identifying">{t("标识关系")}</option><option value="non-identifying">{t("非标识关系")}</option></select></label>
              </>
            ) : null}
            {graph.kind === 'class' ? <span className="canvas-inspector-note">{classRelationLabel(selectedEdge.data?.token)}  {t("· 可直接更换连接两端")}</span> : null}
          </div>
        ) : null}


      {graph.kind === 'sequence' && graph.data?.sequenceItems ? <details className="canvas-groups-panel canvas-sequence-structure">
        <summary>{t("时序控制结构已保留")}</summary>
        <p>{t("画布可编辑参与者与消息；分支、循环、注释和激活指令按原顺序保留。新增消息追加到末尾，控制结构请在源码页调整。")}</p>
        <pre>{graph.data.sequenceItems.filter((item) => item.kind === 'directive').map((item) => item.source).join('\n')}</pre>
      </details> : null}
      {graph.data?.groups?.length ? <details className="canvas-groups-panel">
        <summary>{t("包与系统边界（")}{graph.data.groups.length}）</summary>
        <div>{graph.data.groups.map((group) => <div key={group.id}>
          <input {...propertyInputEvents} aria-label={t("分组名称 {0}", group.id)} value={group.label} onChange={(event) => commitPropertyGraph(`group:${group.id}:label`, { ...graph, data: { ...graph.data, groups: graph.data!.groups!.map((entry) => entry.id === group.id ? { ...entry, label: event.target.value } : entry) } })} />
          <select aria-label={t("父级分组 {0}", group.id)} value={group.parentId ?? ''} onChange={(event) => commitGraph({ ...graph, data: { ...graph.data, groups: graph.data!.groups!.map((entry) => entry.id === group.id ? { ...entry, parentId: event.target.value || undefined } : entry) } })}>
            <option value="">{t("顶层")}</option>
            {graph.data!.groups!.filter((candidate) => {
              let current: typeof candidate | undefined = candidate;
              while (current) {
                if (current.id === group.id) return false;
                current = graph.data!.groups!.find((entry) => entry.id === current?.parentId);
              }
              return true;
            }).map((entry) => <option key={entry.id} value={entry.id}>{entry.label}</option>)}
          </select>
          <button type="button" onClick={() => removeGroup(group.id)} aria-label={t("解散分组 {0}", group.label)} title={t("保留内容并移到父级")}>{t("解散")}</button>
        </div>)}</div>
      </details> : null}

      </aside>
      <div
        className={`canvas-editor-viewport${connectMode ? ' connect-mode' : ''}${(spacePressed || handTool) && !panning ? ' pan-ready' : ''}${supportsMultiSelect && !handTool ? ' selection-mode' : ''}${panning ? ' is-panning' : ''}`}
        onPointerDownCapture={(event) => {
          quickAddPressRef.current = null;
          pointerStartedOnObject.current = !!(event.target as Element).closest('[data-mermaid-node-id], [data-mermaid-edge-id]');
          if (!pointerStartedOnObject.current) return;
          const rect = stageRef.current?.getBoundingClientRect();
          if (rect) selectionAnchorRef.current = { left: rect.left, top: rect.top };
        }}
        ref={viewportRef}
        onPointerDown={handleViewportPointerDown}
        onPointerMove={handleViewportPointerMove}
        onPointerUp={finishViewportPan}
        onPointerCancel={finishViewportPan}
        onLostPointerCapture={finishViewportPan}
        onClickCapture={(event) => {
          const blank = !pointerStartedOnObject.current && !didPanRef.current
            && !(event.target as Element).closest('[data-mermaid-node-id], [data-mermaid-edge-id], .canvas-edge-label, button, input, textarea, select');
          // Require two independent blank clicks. A retargeted object/drag
          // release must not create, but a new blank pair needs no cooldown.
          blankClickCountRef.current = event.detail === 1 ? (blank ? 1 : 0)
            : event.detail === 2 && blankClickCountRef.current === 1 && blank ? 2 : 0;
          if (!didPanRef.current) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onClick={(event) => {
          const target = event.target as HTMLElement;
          // Ignore a click retargeted from an object, but let a new blank
          // pointer gesture clear selection immediately after an object click.
          if (pointerStartedOnObject.current
            || target.closest('[data-mermaid-node-id], [data-mermaid-edge-id], .canvas-edge-label')) return;
          setSelection(null);
          setEditingNodeId(null);
          setEditingEdgeId(null);
        }}
        onDoubleClick={handleCanvasDoubleClick}
        onAuxClick={(event) => { if (event.button === 1) event.preventDefault(); }}
      >
        <div className="canvas-editor-stage-center">
          <div className="canvas-editor-scaled-stage" style={{ width: stageWidth * zoom, height: stageHeight * zoom }}>
            <div
              className="canvas-editor-stage"
              ref={stageRef}
              style={{ width: stageWidth, height: stageHeight, transform: `scale(${zoom})` }}
          >
            {marquee ? <div className="canvas-marquee" style={{ left: Math.min(marquee.start.x, marquee.end.x), top: Math.min(marquee.start.y, marquee.end.y), width: Math.abs(marquee.end.x - marquee.start.x), height: Math.abs(marquee.end.y - marquee.start.y) }} /> : null}
            {(graph.data?.groups ?? []).map((group) => {
              const bounds = groupBounds[group.id];
              return <div key={group.id} className={`canvas-group-boundary${graph.data?.diagramType === 'package' ? ' is-package' : ''}`} style={{ left: bounds.minX, top: bounds.minY, width: bounds.maxX - bounds.minX, height: bounds.maxY - bounds.minY }}><span>{group.label}</span></div>;
            })}
            <svg className="canvas-edge-layer" width={stageWidth} height={stageHeight} aria-hidden="true">
              <defs>
                <marker id={markerId} markerWidth="9" markerHeight="9" refX="8" refY="4.5" orient="auto-start-reverse" markerUnits="strokeWidth">
                  <path d="M 0 0 L 9 4.5 L 0 9 z" />
                </marker>
                <marker id={crossMarkerId} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="strokeWidth">
                  <path className="canvas-marker-cross" d="M 1 1 L 8 8 M 8 1 L 1 8" />
                </marker>
                <marker id={asyncMarkerId} markerWidth="10" markerHeight="10" refX="8" refY="5" orient="auto" markerUnits="strokeWidth">
                  <path className="canvas-marker-async" d="M 1 1 L 8 5 L 1 9" />
                </marker>
                {(['open', 'triangle', 'diamond', 'filled-diamond'] as const).map((shape) => {
                  const diamond = shape === 'diamond' || shape === 'filled-diamond';
                  return <marker key={shape} id={`canvas-class-${shape}-${canvasId}`} markerWidth={diamond ? 13 : 11} markerHeight="10" refX={diamond ? 11 : 9} refY="5" orient="auto-start-reverse" markerUnits="strokeWidth">
                    <path className={`canvas-marker-class ${shape}`} d={diamond ? 'M 1 5 L 6 1 L 11 5 L 6 9 Z' : `M 1 1 L 9 5 L 1 9${shape === 'triangle' ? ' Z' : ''}`} />
                  </marker>;
                })}
                {ER_CARDINALITIES.map(({ value }) => {
                  const many = value.endsWith('many'), zero = value.startsWith('zero');
                  const path = many
                    ? `M 10 6 L 17 1 M 10 6 L 17 11${zero ? '' : ' M 4 1 V 11'}`
                    : zero ? 'M 15 1 V 11' : 'M 10 1 V 11 M 15 1 V 11';
                  return <marker key={value} id={`canvas-er-${value}-${canvasId}`} markerWidth="19" markerHeight="12" refX="18" refY="6" orient="auto-start-reverse" markerUnits="strokeWidth">
                    <path className="canvas-marker-er" d={path} />
                    {zero ? <circle className="canvas-marker-er circle" cx="4" cy="6" r="3" /> : null}
                  </marker>;
                })}
                <filter id={sketchFilterId} filterUnits="userSpaceOnUse" x={-120} y={-120} width={stageWidth + 240} height={stageHeight + 240} colorInterpolationFilters="sRGB">
                  <feTurbulence type="fractalNoise" baseFrequency="0.015 0.075" numOctaves="1" seed="7" result="sketchNoise" />
                  <feDisplacementMap in="SourceGraphic" in2="sketchNoise" scale="1.35" xChannelSelector="R" yChannelSelector="G" />
                </filter>
              </defs>
              <g className="canvas-drawing-layer" style={canvasStyle === 'handdrawn' ? { filter: `url(#${sketchFilterId})` } : undefined}>
                {graph.kind === 'sequence' ? graph.nodes.map((node) => {
                  const position = positions[node.id];
                  if (!position) return null;
                  const size = nodeSize(node, graph.kind);
                  const lifelineHeight = mermaidSequenceLifelineHeight(node, stageHeight, position.y);
                  const x = position.x + size.width / 2;
                  const selected = selectedIds.includes(node.id);
                  const connectionTarget = connectionDrag?.target === node.id;
                  return (
                    <line
                      key={`lifeline-${node.id}`}
                      className={`canvas-sequence-lifeline${selected ? ' selected' : ''}${connectionTarget ? ' connection-target' : ''}`}
                      x1={x}
                      x2={x}
                      y1={position.y + size.height}
                      y2={position.y + lifelineHeight}
                    />
                  );
                }) : null}
                {graph.edges.map((edge) => {
                  const geometry = edgeGeometries.get(edge.id);
                  if (!geometry) return null;
                  const selected = selection?.kind === 'edge' && selection.id === edge.id;
                  const rawRelation = graph.kind === 'class' ? parseClassToken(edge.data?.token).relation : edge.data?.token ?? '';
                  const sequenceVisual = graph.kind === 'sequence' ? mermaidSequenceMessageVisual(rawRelation) : null;
                  const classMarkers = graph.kind === 'class' ? classRelationMarkers(rawRelation) : null;
                  const erRelation = graph.kind === 'er' ? parseErToken(rawRelation) : null;
                  const tokenDashed = sequenceVisual?.dashed ?? (erRelation ? !erRelation.identifying : rawRelation.startsWith('..'));
                  const markerEnd = graph.kind === 'flowchart'
                    ? edge.style !== 'line'
                    : graph.kind === 'state' || graph.kind === 'gantt';
                  const classMarkerUrl = (marker: ClassRelationMarker) => marker === 'none' ? undefined : `url(#canvas-class-${marker}-${canvasId})`;
                  const erMarkerUrl = (cardinality: ErCardinality) => `url(#canvas-er-${cardinality}-${canvasId})`;
                  const markerStartUrl = sequenceVisual
                    ? sequenceMarkerUrl(sequenceVisual.startMarker)
                    : classMarkers ? classMarkerUrl(classMarkers[0]) : erRelation ? erMarkerUrl(erRelation.from) : undefined;
                  const markerEndUrl = sequenceVisual
                    ? sequenceMarkerUrl(sequenceVisual.endMarker)
                    : classMarkers ? classMarkerUrl(classMarkers[1]) : erRelation ? erMarkerUrl(erRelation.to) : markerEnd ? `url(#${markerId})` : undefined;
                  const markerShapeKey = sequenceVisual
                    ? `${sequenceVisual.startMarker}:${sequenceVisual.endMarker}`
                    : classMarkers ? classMarkers.join(':') : erRelation ? `er:${erRelation.from}:${erRelation.to}`
                      : graph.kind === 'flowchart' ? `flow:${markerEnd ? 'arrow' : 'none'}` : undefined;
                  return (
                    <g key={edge.id} className={`canvas-edge kind-${graph.kind} ${edge.style}${tokenDashed ? ' token-dashed' : ''}${selected ? ' selected' : ''}`} data-mermaid-edge-id={edge.id}>
                      {/* WebKit can retain stale marker paint after an attribute change.
                          Replace only the visible path when its marker shapes change. */}
                      <path key={markerShapeKey} className="canvas-edge-visible" d={geometry.path} markerStart={markerStartUrl} markerEnd={markerEndUrl} />
                      <path
                        className="canvas-edge-hit"
                        d={geometry.path}
                        onClick={(event) => { event.stopPropagation(); setSelection({ kind: 'edge', id: edge.id }); setEditingNodeId(null); }}
                        onDoubleClick={(event) => { event.stopPropagation(); setSelection({ kind: 'edge', id: edge.id }); if (edgeSupportsLabel) setEditingEdgeId(edge.id); }}
                      />
                    </g>
                  );
                })}
                {graph.kind === 'sequence' ? graph.nodes.map((node) => {
                  const position = positions[node.id];
                  if (!position) return null;
                  const size = nodeSize(node, graph.kind);
                  const lifelineHeight = mermaidSequenceLifelineHeight(node, stageHeight, position.y);
                  const x = position.x + size.width / 2;
                  return (
                    <line
                      key={`lifeline-hit-${node.id}`}
                      className={`canvas-sequence-lifeline-hit${connectionDrag?.target === node.id ? ' connection-target' : ''}`}
                      data-mermaid-node-id={node.id}
                      x1={x}
                      x2={x}
                      y1={position.y + size.height}
                      y2={position.y + lifelineHeight}
                      vectorEffect="non-scaling-stroke"
                      onPointerDown={(event) => startConnectionDrag(event, node.id, 'lifeline')}
                      onPointerCancel={(event) => cancelPointerInteractions(event.pointerId)}
                      onLostPointerCapture={(event) => cancelPointerInteractions(event.pointerId)}
                      onClick={(event) => handleSequenceLifelineClick(event, node, true)}
                    />
                  );
                }) : null}
                {connectionDrag ? (() => {
                  let end = connectionDrag.pointer;
                  if (graph.kind === 'sequence' && connectionDrag.target) {
                    const targetNode = graph.nodes.find((node) => node.id === connectionDrag.target);
                    const targetPosition = positions[connectionDrag.target];
                    if (targetNode && targetPosition) {
                      const targetSize = nodeSize(targetNode, graph.kind);
                      end = {
                        x: targetPosition.x + targetSize.width / 2,
                        y: connectionDrag.origin.y,
                      };
                    }
                  }
                  return <path className="canvas-edge-preview" d={`M ${connectionDrag.origin.x} ${connectionDrag.origin.y} L ${end.x} ${end.y}`} markerEnd={`url(#${markerId})`} />;
                })() : null}
              </g>
            </svg>

            {alignmentGuides.x !== undefined ? <div className="canvas-alignment-guide vertical" style={{ left: alignmentGuides.x, height: stageHeight }} /> : null}
            {alignmentGuides.y !== undefined ? <div className="canvas-alignment-guide horizontal" style={{ top: alignmentGuides.y, width: stageWidth }} /> : null}

            {graph.edges.map((edge, edgeIndex) => {
              const geometry = edgeGeometries.get(edge.id);
              const semanticLabel = graph.kind === 'sequence' || graph.kind === 'class' || graph.kind === 'er' || graph.kind === 'gantt';
              if (!geometry || (!semanticLabel && !edge.label && editingEdgeId !== edge.id && selection?.id !== edge.id)) return null;
              const editing = editingEdgeId === edge.id;
              const fallbackLabel = graph.kind === 'sequence'
                ? t("消息")
                : graph.kind === 'class'
                  ? classRelationLabel(edge.data?.token)
                  : graph.kind === 'er'
                    ? erRelationLabel(edge.data?.token)
                    : graph.kind === 'gantt' ? t("依赖") : graph.kind === 'mindmap' ? copy.edge : t("添加说明");
              return (
                <div
                  key={`label-${edge.id}`}
                  className={`canvas-edge-label kind-${graph.kind}${selection?.kind === 'edge' && selection.id === edge.id ? ' selected' : ''}`}
                  style={{ left: geometry.label.x, top: geometry.label.y }}
                  data-mermaid-edge-id={edge.id}
                  onClick={(event) => { event.stopPropagation(); setSelection({ kind: 'edge', id: edge.id }); }}
                  onDoubleClick={(event) => { event.stopPropagation(); if (edgeSupportsLabel) setEditingEdgeId(edge.id); }}
                >
                  {graph.kind === 'sequence' ? <small className="canvas-edge-order">{edgeIndex + 1}</small> : null}
                  {editing ? (
                    <InlineLabelInput
                      revision={graph}
                      active={active}
                      value={edge.label}
                      onStart={startInlineLabel}
                      onChange={(value) => updateInlineLabel('edge', edge.id, value)}
                      onFinish={finishInlineLabel}
                      placeholder={t("{0}说明", copy.edge)}
                      label={t("{0}说明", copy.edge)}
                    />
                  ) : <span>{edge.label || fallbackLabel}</span>}
                  {graph.kind === 'class' && edge.label ? <small>{classRelationLabel(edge.data?.token)}</small> : null}
                  {graph.kind === 'er' && edge.label ? <small>{erRelationLabel(edge.data?.token)}</small> : null}
                </div>
              );
            })}

            {graph.nodes.map((node) => {
              const position = positions[node.id];
              if (!position) return null;
              const size = nodeSize(node, graph.kind);
              const lifelineHeight = graph.kind === 'sequence'
                ? mermaidSequenceLifelineHeight(node, stageHeight, position.y)
                : size.height;
              const selected = selectedIds.includes(node.id);
              const displayLabel = nodeDisplayLabel(node, graph.kind);
              const editing = editingNodeId === node.id;
              const connectionOrigin = connectingFrom === node.id || connectionDrag?.from === node.id;
              const connectionTarget = connectionDrag?.target === node.id;
              const nodeDragging = dragging?.id === node.id && dragging.moved;
              const nodeResizing = resizing?.id === node.id;
              const semanticClasses = [
                `kind-${graph.kind}`,
                graph.kind === 'sequence' ? `sequence-${node.data?.sequenceType ?? 'participant'}` : '',
                graph.kind === 'state' ? `role-${node.data?.stateRole ?? 'state'}` : '',
                graph.kind === 'mindmap' && node.data?.mindRoot ? 'mind-root' : '',
                ...(graph.kind === 'gantt' ? (node.data?.ganttStatuses ?? []).map((status) => `gantt-${status}`) : []),
              ].filter(Boolean).join(' ');
              return (
                <div
                  key={node.id}
                  className={`mermaid-canvas-node shape-${node.shape} ${semanticClasses}${selected ? ' selected' : ''}${connectionOrigin ? ' connection-origin' : ''}${connectionTarget ? ' connection-target' : ''}${nodeDragging ? ' is-dragging' : ''}${nodeResizing ? ' is-resizing' : ''}`}
                  style={{ left: position.x, top: position.y, width: size.width, height: size.height }}
                  data-mermaid-node-id={node.id}
                  onPointerDown={(event) => handleNodePointerDown(event, node)}
                  onPointerCancel={(event) => cancelPointerInteractions(event.pointerId)}
                  onLostPointerCapture={(event) => cancelPointerInteractions(event.pointerId)}
                  onClick={(event) => handleNodeClick(event, node)}
                  onContextMenu={(event) => {
                    // macOS also opens a native menu after Control-click selection.
                    const textOrControl = (event.target as Element).closest('input, textarea, select, button, a, [contenteditable="true"]');
                    if (supportsMultiSelect && event.ctrlKey && !handTool && !spacePressedRef.current && !connectMode && !textOrControl) {
                      event.preventDefault();
                    }
                  }}
                  onDoubleClick={(event) => {
                    event.stopPropagation();
                    if (connectMode) return;
                    setSelection({ kind: 'node', id: node.id });
                    if (!(graph.kind === 'state' && node.data?.stateRole !== 'state')) setEditingNodeId(node.id);
                  }}
                  role="button"
                  aria-label={`${displayLabel} ${copy.node}`}
                  aria-pressed={selected}
                  tabIndex={-1}
                >
                  {graph.kind === 'sequence' && !editing ? (
                    <div
                      className="canvas-sequence-hover-region"
                      style={{ top: size.height, height: Math.max(1, lifelineHeight - size.height) }}
                      data-mermaid-node-id={node.id}
                      role="button"
                      tabIndex={-1}
                      aria-label={t("选择 {0} 对象生命线", displayLabel)}
                      onPointerDown={(event) => {
                        if (event.button !== 0 || handTool || spacePressedRef.current) return;
                        event.preventDefault();
                        event.stopPropagation();
                        cancelPointerInteractions();
                        setSelection({ kind: 'node', id: node.id });
                        setEditingNodeId(null);
                        setEditingEdgeId(null);
                      }}
                      onClick={(event) => {
                        event.stopPropagation();
                        if (!handTool && !spacePressedRef.current) activateNode(node);
                      }}
                      onDoubleClick={(event) => event.stopPropagation()}
                    >
                      <button
                        type="button"
                        className="canvas-sequence-lifeline-connector"
                        data-mermaid-node-id={node.id}
                        onPointerDown={(event) => startConnectionDrag(event, node.id, 'lifeline')}
                        onPointerCancel={(event) => cancelPointerInteractions(event.pointerId)}
                        onLostPointerCapture={(event) => cancelPointerInteractions(event.pointerId)}
                        onClick={(event) => handleSequenceLifelineClick(event, node)}
                        aria-label={t("从 {0} 生命线拖动创建消息", displayLabel)}
                        title={t("拖动生命线创建消息")}
                      />
                    </div>
                  ) : null}
                  {selected && graph.kind === 'sequence' ? (
                    <div
                      className="canvas-sequence-selection-column"
                      style={{ height: lifelineHeight + 14 }}
                      aria-hidden="true"
                    />
                  ) : null}
                  <div className="canvas-node-content">
                    {editing ? (
                      <InlineLabelInput
                        revision={graph}
                        active={active}
                        value={node.label}
                        onStart={startInlineLabel}
                        onChange={(value) => updateInlineLabel('node', node.id, value)}
                        onFinish={finishInlineLabel}
                        label={t("{0}名称", copy.node)}
                      />
                    ) : <span className="canvas-node-title">{displayLabel || node.id}</span>}
                    <small className="canvas-node-meta">{nodeMeta(node, graph.kind)}</small>
                    {(graph.kind === 'class' || graph.kind === 'er') ? (
                      <div className="canvas-node-details">
                        {(node.data?.details ?? []).length
                          ? (node.data?.details ?? []).slice(0, 6).map((detail, index) => <span key={`${node.id}-detail-${index}`}>{detail || '\u00a0'}</span>)
                          : <em>{graph.kind === 'class' ? t("暂无成员") : t("暂无字段")}</em>}
                      </div>
                    ) : null}
                    {graph.kind === 'gantt' ? (
                      <div className="canvas-node-gantt-meta">
                        <span>{node.data?.ganttStart || t("未设开始")} · {node.data?.ganttTiming?.filter(Boolean).join(' → ') || t("未设工期")}</span>
                      </div>
                    ) : null}
                  </div>
                  {graph.kind === 'sequence' && !editing ? (
                    <div
                      className="canvas-node-resize-frame"
                      style={{ height: lifelineHeight + 14 }}
                      aria-label={t("调整 {0} 对象生命线大小", displayLabel)}
                    >
                      {([
                        ['west', t("左边缘"), t("横向调整宽度")],
                        ['east', t("右边缘"), t("横向调整宽度")],
                        ['south-west', t("左下角"), t("同时调整宽度与长度")],
                        ['south', t("底部边缘"), t("纵向调整生命线长度")],
                        ['south-east', t("右下角"), t("同时调整宽度与长度")],
                      ] as const).map(([handle, label, action]) => (
                        <button
                          type="button"
                          key={handle}
                          className={`canvas-node-resize-handle handle-${handle}`}
                          data-resize-handle={handle}
                          onPointerDown={(event) => startResizeDrag(event, node, handle)}
                          onPointerCancel={(event) => cancelPointerInteractions(event.pointerId)}
                          onLostPointerCapture={(event) => cancelPointerInteractions(event.pointerId)}
                          onClick={(event) => event.stopPropagation()}
                          aria-label={t("从{0}{1} {2}", label, action, displayLabel)}
                          title={t("拖动{0}{1}", label, action)}
                        />
                      ))}
                    </div>
                  ) : null}
                  {graph.kind === 'sequence' && !editing ? (
                    <div className="canvas-node-connection-points" aria-label={t("从 {0} 拖动创建消息", displayLabel)}>
                      {(['top', 'right', 'bottom', 'left'] as const).map((side) => (
                        <button
                          type="button"
                          key={side}
                          className={`canvas-node-connection-point point-${side}`}
                          data-connection-side={side}
                          onPointerDown={(event) => startConnectionDrag(event, node.id)}
                          onPointerCancel={(event) => cancelPointerInteractions(event.pointerId)}
                          onLostPointerCapture={(event) => cancelPointerInteractions(event.pointerId)}
                          onClick={(event) => event.stopPropagation()}
                          aria-label={t("从 {0} 的{1}连接点拖动创建消息", displayLabel, side === 'top' ? t("上方") : side === 'right' ? t("右侧") : side === 'bottom' ? t("下方") : t("左侧"))}
                          title={t("拖动以连接（Drag to connect）")}
                        />
                      ))}
                    </div>
                  ) : null}
                  {selected && selectedIds.length === 1 && quickAddDirections.length ? (
                    <div className="canvas-node-quick-add" aria-label={t("围绕 {0} 快速创建", displayLabel)}>
                      {QUICK_ADD_OPTIONS.filter((option) => quickAddDirections.includes(option.value)).map(({ value, label, icon: Icon }) => (
                        <button
                          type="button"
                          key={value}
                          className={`quick-add-${value}`}
                          onPointerDown={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            if (event.button === 0) quickAddPressRef.current = event.currentTarget;
                          }}
                          onPointerCancel={() => { quickAddPressRef.current = null; }}
                          onClick={(event) => {
                            event.stopPropagation();
                            // A real press on this button is intentional even
                            // immediately after selection. Reject a click that
                            // was retargeted here when the inspector moved it.
                            const pressedHere = quickAddPressRef.current === event.currentTarget;
                            quickAddPressRef.current = null;
                            if (event.detail !== 0 && !pressedHere) return;
                            addConnectedNode(node.id, value, defaultQuickPreset(graph.kind));
                          }}
                          aria-label={`${label}${copy.node}`}
                          title={t("{0}{1}（Tab 可快速向右创建）", label, copy.node)}
                        >
                          <Icon size={12} />
                        </button>
                      ))}
                    </div>
                  ) : null}
                  {selected && selectedIds.length === 1 && graph.kind !== 'sequence' ? (
                    <button
                      type="button"
                      className="canvas-node-connector"
                      onPointerDown={(event) => startConnectionDrag(event, node.id)}
                      onPointerCancel={(event) => cancelPointerInteractions(event.pointerId)}
                      onLostPointerCapture={(event) => cancelPointerInteractions(event.pointerId)}
                      onClick={(event) => event.stopPropagation()}
                      aria-label={t("从 {0} 创建{1}", displayLabel, inSentence(copy.edge))}
                      title={t("点击后再选目标，或直接拖到另一{0}", inSentence(copy.node))}
                    >
                      <Plus size={13} />
                    </button>
                  ) : null}
                </div>
              );
            })}

            {!graph.nodes.length ? (
              <button type="button" className="canvas-empty-action" onClick={(event) => { event.stopPropagation(); addNode(); }}>
                <Plus size={22} /><strong>{copy.empty}</strong><span>{t("也可以双击画布任意位置")}</span>
              </button>
            ) : null}
            </div>
          </div>
        </div>
      </div>
      </div>
      {connectionIssue && <div className="canvas-navigation-hint canvas-connection-error"><span role="status">{t(CANVAS_CONNECTION_MESSAGES[connectionIssue])}</span></div>}
      <div className="canvas-editor-status">
        <span>{objectCounts(graph.kind, graph.nodes.length, graph.edges.length, copy)}</span>
        <span>{graph.kind === 'sequence' ? t("点击参与者或生命线选择 · ") : ''}{t("Tab 创建并连接 · C 连线 · N 新建 · V 选择 · H 平移 · F 适配")}</span>
      </div>
    </div>
  );
}
