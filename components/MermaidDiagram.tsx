'use client';

import { t, uiMessage } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';

import DOMPurify from 'dompurify';
import { Check, Copy, Maximize2, PenLine, X, ZoomIn, ZoomOut } from 'lucide-react';
import { useCallback, useEffect, useId, useLayoutEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react';
import { createPortal } from 'react-dom';
import {
  MERMAID_FULLSCREEN_MAX_ZOOM,
  MERMAID_FULLSCREEN_MIN_ZOOM,
  MERMAID_INLINE_MAX_VIEWPORT_HEIGHT,
  MERMAID_PREVIEW_MAX_ZOOM,
  MERMAID_PREVIEW_MIN_ZOOM,
  mermaidFullscreenZoomFromWheel,
  mermaidFullscreenZoomLimits,
  mermaidReadableInlineWidth,
  onPinch,
  wheelZoomDelta,
  wheelZooms,
  zoomMermaidViewport,
} from '@/lib/mermaid-preview';
import { diagramSetsColours } from '@/lib/mermaid-palette';
import { renderMermaid } from '@/lib/mermaid-runtime';
import { finishMermaidSvg } from '@/lib/mermaid-svg';
import { useTheme } from '@/lib/use-theme';

type MermaidDiagramProps = {
  code: string;
  onEdit?: () => void;
  fillPane?: boolean;
};

type MermaidRenderState = {
  code: string;
  error: string;
  intrinsicHeight: number;
  intrinsicWidth: number;
  svg: string;
};

const EMPTY_RENDER_STATE: MermaidRenderState = {
  code: '',
  error: '',
  intrinsicHeight: 0,
  intrinsicWidth: 0,
  svg: '',
};

export default function MermaidDiagram({ code, onEdit, fillPane = false }: MermaidDiagramProps) {
  useLocale();
  const theme = useTheme();
  // Colours chosen in the source were chosen for a light page, so keep one under them.
  const paper = diagramSetsColours(code) ? 'light' : undefined;
  const diagramTheme = paper ?? theme;
  const reactId = useId();
  const fullscreenTitleId = `mermaid-fullscreen-${reactId.replace(/:/g, '')}`;
  const fullscreenBackdropRef = useRef<HTMLDivElement>(null);
  const fullscreenDialogRef = useRef<HTMLElement>(null);
  const inlineStageRef = useRef<HTMLSpanElement>(null);
  const inlineFrameRef = useRef<HTMLSpanElement>(null);
  const inlineZoomRef = useRef(1);
  const [inlinePan, setInlinePan] = useState({ x: 0, y: 0 });
  const inlinePanRef = useRef(inlinePan);
  const suppressClickRef = useRef(false);
  const fullscreenStageRef = useRef<HTMLDivElement>(null);
  const fullscreenCloseRef = useRef<HTMLButtonElement>(null);
  const fullscreenRenderSequenceRef = useRef(0);
  const [renderState, setRenderState] = useState<MermaidRenderState>(EMPTY_RENDER_STATE);
  const [fullscreenRenderState, setFullscreenRenderState] = useState<MermaidRenderState>(EMPTY_RENDER_STATE);
  const [readableWidth, setReadableWidth] = useState({ code: '', width: 0 });
  // Where the card cuts a diagram that is wider than it can be shown readably.
  const [cut, setCut] = useState({ tooWide: false, edges: '' });
  const [zoom, setZoom] = useState(1);
  const [fullscreenOpen, setFullscreenOpen] = useState(false);
  const [fullscreenZoom, setFullscreenZoom] = useState(1);
  const [fullscreenOverview, setFullscreenOverview] = useState(false);
  const fullscreenOverviewRef = useRef(false);
  const [fullscreenLimits, setFullscreenLimits] = useState({ min: MERMAID_FULLSCREEN_MIN_ZOOM, max: MERMAID_FULLSCREEN_MAX_ZOOM });
  const fullscreenLimitsRef = useRef(fullscreenLimits);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const panRef = useRef(pan);
  const dragRef = useRef<{ id: number; x: number; y: number; moved: boolean; fullscreen: boolean } | null>(null);
  const [panning, setPanning] = useState(false);
  const [copyState, setCopyState] = useState<'idle' | 'copied' | 'failed'>('idle');
  const copyRequestRef = useRef(0);
  const copyResetTimerRef = useRef<number | null>(null);
  const fullscreenZoomRef = useRef(fullscreenZoom);
  const currentRender = renderState.code === code ? renderState : null;
  const currentFullscreenRender = fullscreenRenderState.code === code ? fullscreenRenderState : null;
  const fullscreenSvg = currentFullscreenRender?.svg;
  const naturalWidth = fillPane ? currentRender?.intrinsicWidth : undefined;
  const actualSizeZoom = useCallback(() => {
    const fittedWidth = inlineFrameRef.current?.getBoundingClientRect().width;
    return naturalWidth && fittedWidth ? Math.max(1, naturalWidth / fittedWidth) : 1;
  }, [naturalWidth]);

  useEffect(() => () => {
    copyRequestRef.current += 1;
    if (copyResetTimerRef.current !== null) window.clearTimeout(copyResetTimerRef.current);
  }, []);

  useEffect(() => {
    fullscreenZoomRef.current = fullscreenZoom;
  }, [fullscreenZoom]);

  useEffect(() => {
    let active = true;
    const timer = window.setTimeout(async () => {
      try {
        const id = `prosemap-mermaid-${reactId.replace(/:/g, '')}-${Date.now()}`;
        const rendered = await renderMermaid(id, code, diagramTheme);
        if (!active) return;
        const clean = sanitizeMermaidSvg(rendered.svg);
        const dimensions = readMermaidSvgDimensions(clean);
        setRenderState({ code, error: '', intrinsicHeight: dimensions.height, intrinsicWidth: dimensions.width, svg: clean });
      } catch (reason) {
        if (!active) return;
        const message = reason instanceof Error ? reason.message : t("图表语法无法解析");
        setRenderState({ code, error: message.replace(/^Error:\s*/i, '').split('\n')[0], intrinsicHeight: 0, intrinsicWidth: 0, svg: '' });
      }
    }, 220);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [code, diagramTheme, reactId]);

  useEffect(() => {
    if (!fullscreenOpen) return;

    let active = true;
    const renderSequence = ++fullscreenRenderSequenceRef.current;
    const timer = window.setTimeout(async () => {
      try {
        const id = `prosemap-mermaid-fullscreen-${reactId.replace(/:/g, '')}-${Date.now()}-${renderSequence}`;
        const rendered = await renderMermaid(id, code, diagramTheme);
        if (!active || fullscreenRenderSequenceRef.current !== renderSequence) return;
        const clean = sanitizeMermaidSvg(rendered.svg);
        const dimensions = readMermaidSvgDimensions(clean);
        setFullscreenRenderState({ code, error: '', intrinsicHeight: dimensions.height, intrinsicWidth: dimensions.width, svg: clean });
      } catch (reason) {
        if (!active || fullscreenRenderSequenceRef.current !== renderSequence) return;
        const message = reason instanceof Error ? reason.message : t("图表语法无法解析");
        setFullscreenRenderState({ code, error: message.replace(/^Error:\s*/i, '').split('\n')[0], intrinsicHeight: 0, intrinsicWidth: 0, svg: '' });
      }
    }, 0);

    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [code, diagramTheme, fullscreenOpen, reactId]);

  useEffect(() => {
    if (!fullscreenOpen) return;

    const previouslyFocused = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const fullscreenRoot = fullscreenBackdropRef.current;
    const inertRootSnapshots = Array.from(document.body.children)
      .filter((element): element is HTMLElement => element instanceof HTMLElement && element !== fullscreenRoot)
      .map((element) => ({
        element,
        hadAttribute: element.hasAttribute('inert'),
        attributeValue: element.getAttribute('inert'),
      }));

    inertRootSnapshots.forEach(({ element }) => element.setAttribute('inert', ''));
    fullscreenCloseRef.current?.focus({ preventScroll: true });

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        event.stopImmediatePropagation();
        setFullscreenOpen(false);
        return;
      }

      if (event.key !== 'Tab') return;
      const dialog = fullscreenDialogRef.current;
      if (!dialog) return;
      const focusable = Array.from(dialog.querySelectorAll<HTMLElement>([
        'a[href]',
        'button:not([disabled])',
        'input:not([disabled])',
        'select:not([disabled])',
        'textarea:not([disabled])',
        '[tabindex]:not([tabindex="-1"])',
      ].join(','))).filter((element) => !element.hidden && element.getAttribute('aria-hidden') !== 'true');
      // Traverse explicitly: native/WebKit Tab preferences can skip buttons
      // even when they are valid controls in this modal.
      event.preventDefault();
      const index = focusable.indexOf(document.activeElement as HTMLElement);
      const nextIndex = index < 0 ? (event.shiftKey ? focusable.length - 1 : 0)
        : (index + (event.shiftKey ? -1 : 1) + focusable.length) % focusable.length;
      (focusable[nextIndex] ?? dialog).focus({ preventScroll: true });
    }

    window.addEventListener('keydown', handleKeyDown, true);
    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      inertRootSnapshots.forEach(({ element, hadAttribute, attributeValue }) => {
        if (hadAttribute) element.setAttribute('inert', attributeValue ?? '');
        else element.removeAttribute('inert');
      });
      previouslyFocused?.focus({ preventScroll: true });
    };
  }, [fullscreenOpen]);

  useLayoutEffect(() => {
    const stage = fullscreenStageRef.current;
    const inner = stage?.querySelector('.mermaid-fullscreen-stage-inner');
    if (!fullscreenOpen || !fullscreenSvg || !stage || !inner) return;
    let active = true;
    const measure = () => {
      if (!active) return;
      // React may replace the SVG inside dangerouslySetInnerHTML on a render.
      // Resolve the live node for each callback instead of measuring a detached
      // SVG retained from the first layout effect.
      const svg = stage.querySelector<SVGSVGElement>('.mermaid-fullscreen-svg > svg');
      if (!svg) return;
      const size = minimumRenderedFontSize(svg);
      const renderedZoom = Number.parseFloat(svg.parentElement!.style.width) / 100;
      const limits = mermaidFullscreenZoomLimits(size / renderedZoom);
      fullscreenLimitsRef.current = limits;
      setFullscreenLimits(previous => previous.min === limits.min && previous.max === limits.max ? previous : limits);
      if (fullscreenOverviewRef.current) {
        // Overview explicitly allows smaller text and keeps the whole diagram
        // centered when the viewport or rendered source changes.
        if (fullscreenZoomRef.current !== 1) {
          fullscreenZoomRef.current = 1;
          setFullscreenZoom(1);
        }
        if (panRef.current.x || panRef.current.y) {
          panRef.current = { x: 0, y: 0 };
          setPan(panRef.current);
        }
        return;
      }
      const nextZoom = Math.max(limits.min, Math.min(limits.max, fullscreenZoomRef.current));
      if (nextZoom === fullscreenZoomRef.current) return;
      panRef.current = zoomMermaidViewport(panRef.current, fullscreenZoomRef.current, nextZoom, { x: 0, y: 0 });
      setPan(panRef.current);
      fullscreenZoomRef.current = nextZoom;
      setFullscreenZoom(nextZoom);
    };
    // Measure the rendered SVG before paint, then remeasure the available
    // viewport (not the zoomed SVG) when the window changes size.
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(inner);
    void document.fonts.ready.then(measure);
    return () => { active = false; observer.disconnect(); };
  }, [fullscreenOpen, fullscreenSvg]);

  useEffect(() => {
    const stage = fullscreenStageRef.current;
    if (!fullscreenOpen || !stage || !fullscreenSvg) return;
    const activeStage = stage;

    function handleWheel(event: WheelEvent) {
      event.preventDefault();
      if (!Number.isFinite(event.deltaY) || event.deltaY === 0) return;
      zoomTo(mermaidFullscreenZoomFromWheel(
        fullscreenZoomRef.current,
        wheelZoomDelta(event),
        event.deltaMode,
        activeStage.clientHeight,
        fullscreenLimitsRef.current,
      ), event, event.deltaY > 0);
    }

    function zoomTo(nextZoom: number, event: { clientX: number; clientY: number }, out: boolean) {
      // A zoom-out gesture in overview must not jump inward to the readable
      // floor. Zooming in returns to the normal readable range.
      if (fullscreenOverviewRef.current && out && fullscreenZoomRef.current <= fullscreenLimitsRef.current.min) return;
      if (nextZoom === fullscreenZoomRef.current) return;
      fullscreenOverviewRef.current = false;
      setFullscreenOverview(false);

      const bounds = activeStage.getBoundingClientRect();
      const nextPan = zoomMermaidViewport(panRef.current, fullscreenZoomRef.current, nextZoom, {
        x: event.clientX - bounds.left - bounds.width / 2,
        y: event.clientY - bounds.top - bounds.height / 2,
      });
      panRef.current = nextPan;
      setPan(nextPan);
      fullscreenZoomRef.current = nextZoom;
      setFullscreenZoom(nextZoom);
    }

    activeStage.addEventListener('wheel', handleWheel, { passive: false });
    const stopPinch = onPinch(activeStage, () => fullscreenZoomRef.current, (zoom, at) => {
      const { min, max } = fullscreenLimitsRef.current;
      zoomTo(Math.max(min, Math.min(max, zoom)), at, zoom < fullscreenZoomRef.current);
    });
    return () => { activeStage.removeEventListener('wheel', handleWheel); stopPinch(); };
  }, [fullscreenOpen, fullscreenSvg]);

  useEffect(() => {
    const stage = inlineStageRef.current;
    if (!stage || !currentRender?.svg) return;
    const limits = () => ({ min: MERMAID_PREVIEW_MIN_ZOOM, max: Math.max(MERMAID_PREVIEW_MAX_ZOOM, actualSizeZoom()) });
    function handleWheel(event: WheelEvent) {
      // A diagram that fills its pane has no page behind it to scroll.
      if (!fillPane && !wheelZooms(event)) return;
      if (!Number.isFinite(event.deltaY) || event.deltaY === 0) return;
      event.preventDefault();
      zoomTo(mermaidFullscreenZoomFromWheel(inlineZoomRef.current, wheelZoomDelta(event), event.deltaMode, stage!.clientHeight, limits()), event);
    }
    function zoomTo(next: number, event: { clientX: number; clientY: number }) {
      const bounds = inlineFrameRef.current?.getBoundingClientRect();
      if (!bounds || next === inlineZoomRef.current) return;
      inlinePanRef.current = zoomMermaidViewport(inlinePanRef.current, inlineZoomRef.current, next, {
        x: event.clientX - bounds.left - bounds.width / 2,
        y: event.clientY - bounds.top - bounds.height / 2,
      });
      setInlinePan(inlinePanRef.current);
      inlineZoomRef.current = next;
      setZoom(next);
    }
    stage.addEventListener('wheel', handleWheel, { passive: false });
    const stopPinch = onPinch(stage, () => inlineZoomRef.current, (zoom, at) => {
      const { min, max } = limits();
      zoomTo(Math.max(min, Math.min(max, zoom)), at);
    });
    return () => { stage.removeEventListener('wheel', handleWheel); stopPinch(); };
  }, [currentRender?.svg, actualSizeZoom, fillPane]);

  function changeInlineZoom(adjustment: number | 'fit' | 'actual' = 'fit') {
    const actual = actualSizeZoom();
    let next = adjustment === 'actual' ? actual : 1;
    if (typeof adjustment === 'number') {
      next = Math.max(MERMAID_PREVIEW_MIN_ZOOM, Math.min(Math.max(MERMAID_PREVIEW_MAX_ZOOM, actual), inlineZoomRef.current + adjustment));
    }
    inlinePanRef.current = typeof adjustment !== 'number' ? { x: 0, y: 0 }
      : zoomMermaidViewport(inlinePanRef.current, inlineZoomRef.current, next, { x: 0, y: 0 });
    setInlinePan(inlinePanRef.current);
    inlineZoomRef.current = next;
    setZoom(next);
  }

  const stopPreviewPan = (event: ReactPointerEvent<HTMLElement>) => {
    if (dragRef.current?.id !== event.pointerId) return;
    dragRef.current = null;
    setPanning(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) event.currentTarget.releasePointerCapture(event.pointerId);
  };
  const previewPointerHandlers = {
    onPointerDown: (event: ReactPointerEvent<HTMLElement>) => {
      const fullscreen = event.currentTarget === fullscreenStageRef.current;
      if (event.button !== 0 || !(fullscreen ? fullscreenSvg : currentRender?.svg)) return;
      suppressClickRef.current = false;
      dragRef.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false, fullscreen };
    },
    onPointerMove: (event: ReactPointerEvent<HTMLElement>) => {
      const fullscreen = event.currentTarget === fullscreenStageRef.current;
      const drag = dragRef.current;
      if (!drag || drag.id !== event.pointerId || drag.fullscreen !== fullscreen) return;
      if (!(event.buttons & 1)) { stopPreviewPan(event); return; }
      const dx = event.clientX - drag.x, dy = event.clientY - drag.y;
      if (!drag.moved && Math.hypot(dx, dy) < 4) return;
      event.preventDefault();
      event.currentTarget.setPointerCapture(event.pointerId);
      suppressClickRef.current = true;
      setPanning(true);
      const ref = fullscreen ? panRef : inlinePanRef;
      ref.current = { x: ref.current.x + dx, y: ref.current.y + dy };
      (fullscreen ? setPan : setInlinePan)(ref.current);
      dragRef.current = { ...drag, x: event.clientX, y: event.clientY, moved: true };
    },
    onPointerUp: stopPreviewPan,
    onPointerCancel: stopPreviewPan,
    onLostPointerCapture: stopPreviewPan,
    onClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (suppressClickRef.current) { event.preventDefault(); event.stopPropagation(); }
    },
    onDoubleClickCapture: (event: React.MouseEvent<HTMLElement>) => {
      if (suppressClickRef.current) { event.preventDefault(); event.stopPropagation(); }
    },
  };

  async function copySource() {
    const request = ++copyRequestRef.current;
    if (copyResetTimerRef.current !== null) window.clearTimeout(copyResetTimerRef.current);
    setCopyState('idle');
    try {
      await navigator.clipboard.writeText(code);
      if (request === copyRequestRef.current) setCopyState('copied');
    } catch {
      if (request === copyRequestRef.current) setCopyState('failed');
    } finally {
      if (request === copyRequestRef.current) {
        copyResetTimerRef.current = window.setTimeout(() => setCopyState('idle'), 2000);
      }
    }
  }

  function openFullscreen() {
    fullscreenOverviewRef.current = false;
    setFullscreenOverview(false);
    const limits = { min: MERMAID_FULLSCREEN_MIN_ZOOM, max: MERMAID_FULLSCREEN_MAX_ZOOM };
    fullscreenLimitsRef.current = limits;
    setFullscreenLimits(limits);
    fullscreenZoomRef.current = 1;
    setFullscreenZoom(1);
    panRef.current = { x: 0, y: 0 };
    setPan(panRef.current);
    dragRef.current = null;
    setPanning(false);
    setFullscreenRenderState(EMPTY_RENDER_STATE);
    setFullscreenOpen(true);
  }

  function changeFullscreenZoom(delta: number) {
    fullscreenOverviewRef.current = false;
    setFullscreenOverview(false);
    const nextZoom = Math.max(
      fullscreenLimitsRef.current.min,
      Math.min(fullscreenLimitsRef.current.max, fullscreenZoomRef.current + delta),
    );
    panRef.current = zoomMermaidViewport(panRef.current, fullscreenZoomRef.current, nextZoom, { x: 0, y: 0 });
    setPan(panRef.current);
    fullscreenZoomRef.current = nextZoom;
    setFullscreenZoom(nextZoom);
  }

  function resetFullscreenZoom() {
    fullscreenOverviewRef.current = false;
    setFullscreenOverview(false);
    const fitZoom = Math.max(1, fullscreenLimitsRef.current.min);
    fullscreenZoomRef.current = fitZoom;
    setFullscreenZoom(fitZoom);
    panRef.current = { x: 0, y: 0 };
    setPan(panRef.current);
  }

  function showFullscreenOverview() {
    fullscreenOverviewRef.current = true;
    setFullscreenOverview(true);
    fullscreenZoomRef.current = 1;
    setFullscreenZoom(1);
    panRef.current = { x: 0, y: 0 };
    setPan(panRef.current);
  }

  const diagramSvg = currentRender?.svg;
  const portrait = Boolean(currentRender
    && currentRender.intrinsicHeight > currentRender.intrinsicWidth * 1.15);
  const intrinsicWidth = currentRender?.intrinsicWidth ?? 0;
  const measuresReadableWidth = Boolean(diagramSvg) && !fillPane && !portrait;

  useLayoutEffect(() => {
    const frame = inlineFrameRef.current;
    if (!measuresReadableWidth || !frame) return;
    // Labels scale with the frame, so one measurement at any width fixes the
    // floor for this source. A pane hidden during the first render (Editor
    // only) has no size yet: measure again once the frame has one.
    const measure = () => {
      const svg = frame.querySelector<SVGSVGElement>('.mermaid-svg > svg');
      const width = svg ? mermaidReadableInlineWidth(intrinsicWidth, svg.getBoundingClientRect().width, minimumRenderedFontSize(svg)) : 0;
      if (width) setReadableWidth(previous => previous.code === code && previous.width === width ? previous : { code, width });
      return width > 0;
    };
    if (measure()) return;
    const observer = new ResizeObserver(() => { if (measure()) observer.disconnect(); });
    observer.observe(frame);
    return () => observer.disconnect();
  }, [code, diagramSvg, intrinsicWidth, measuresReadableWidth]);

  const readableFloor = measuresReadableWidth && readableWidth.code === code ? readableWidth.width : 0;

  useLayoutEffect(() => {
    const stage = inlineStageRef.current;
    if (!stage || !diagramSvg || fillPane) return;
    const measure = () => {
      const shown = stage.getBoundingClientRect(), drawing = stage.querySelector('.mermaid-svg')!.getBoundingClientRect();
      const { paddingLeft, paddingRight } = getComputedStyle(stage);
      const tooWide = inlineFrameRef.current!.offsetWidth > stage.clientWidth - Number.parseFloat(paddingLeft) - Number.parseFloat(paddingRight) + 1;
      const edges = [drawing.left < shown.left - 1 && 'left', drawing.right > shown.right + 1 && 'right'].filter(Boolean).join(' ');
      setCut(previous => previous.tooWide === tooWide && previous.edges === edges ? previous : { tooWide, edges });
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(stage);
    return () => observer.disconnect();
  }, [diagramSvg, fillPane, readableFloor, zoom, inlinePan]);
  const inlineWidth = fillPane && currentRender?.intrinsicHeight && currentRender.intrinsicWidth
    ? `min(100cqw, ${100 * currentRender.intrinsicWidth / currentRender.intrinsicHeight}cqh, ${currentRender.intrinsicWidth}px)`
    : mermaidInlineWidth(currentRender, 1, portrait, readableFloor);

  return (
    <>
      <span className="mermaid-diagram" data-theme={paper} role="figure" aria-label={t("Mermaid 图表")}
        style={{ '--diagram-width': `${portrait ? 0 : intrinsicWidth}px` } as CSSProperties}>
        <span className="mermaid-toolbar diagram-actions">
          {/* Shown on hover and keyboard focus, in room the card always keeps for them. */}
          <span className="diagram-tools">
            <button type="button" onClick={() => changeInlineZoom(-0.15)} aria-label={t("缩小图表")} title={t("缩小")}>
              <ZoomOut size={14} />
            </button>
            <button type="button" className="diagram-zoom-value" onClick={() => changeInlineZoom()} aria-label={t("重置图表缩放，当前 {0}%", Math.round(zoom * 100))} title={fillPane ? t("适配预览窗口") : t("重置为 100%")}>
              {Math.round(zoom * 100)}%
            </button>
            <button type="button" onClick={() => changeInlineZoom(0.15)} aria-label={t("放大图表")} title={t("放大")}>
              <ZoomIn size={14} />
            </button>
            {fillPane && <button type="button" className="diagram-actual-size" disabled={!diagramSvg} onClick={() => changeInlineZoom('actual')}>{t('原始大小')}</button>}
            <button type="button" onClick={copySource} aria-label={t("复制 Mermaid 源码")} title={copyState === 'failed' ? t("复制失败") : t("复制源码")}>
              {copyState === 'copied' ? <Check size={14} /> : <Copy size={14} />}
            </button>
            <span role="status" style={copyState === 'failed' ? { color: 'var(--danger)' } : undefined}>{copyState === 'failed' ? t("复制失败") : copyState === 'copied' ? t("已复制") : ''}</span>
          </span>
          {onEdit && <button type="button" className="diagram-edit-action" onClick={onEdit} aria-label={t("在可视化画布中编辑图表")} title={t("在可视化画布中编辑")}>
            <PenLine size={13} aria-hidden="true" /><span>{t("编辑图表")}</span>
          </button>}
          <button type="button" onClick={(event) => { event.currentTarget.focus({ preventScroll: true }); openFullscreen(); }} disabled={!diagramSvg} aria-label={t("全屏查看图表")} title={t("全屏查看")}>
            <Maximize2 size={14} aria-hidden="true" />
          </button>
        </span>
        {currentRender?.error ? (
          <span className="mermaid-error">
            <strong>{t("图表暂时无法渲染")}</strong>
            <span>{uiMessage(currentRender.error)}</span>
            <code>{code}</code>
          </span>
        ) : diagramSvg ? (
          <span
            ref={inlineStageRef}
            className={`mermaid-canvas${onEdit ? ' editable' : ''}${panning ? ' is-panning' : ''}${cut.tooWide ? ' is-too-wide' : ''}`}
            data-cut={cut.edges || undefined}
            {...previewPointerHandlers}
            onDoubleClick={onEdit}
            title={onEdit ? t("双击进入可视化画布编辑") : undefined}
          >
            <span ref={inlineFrameRef} className="mermaid-inline-frame" style={{ width: inlineWidth, aspectRatio: `${currentRender!.intrinsicWidth} / ${currentRender!.intrinsicHeight}` }}>
              <span className={`mermaid-svg${portrait ? ' is-portrait' : ''}`} style={{
                width: `${zoom * 100}%`, left: `calc(${(1 - zoom) * 50}% + ${inlinePan.x}px)`,
                top: `calc(${(1 - zoom) * 50}% + ${inlinePan.y}px)`,
              }} dangerouslySetInnerHTML={{ __html: diagramSvg }} />
            </span>
            {cut.tooWide && <span className="diagram-hint">{t('拖动查看其余部分，或全屏打开')}</span>}
          </span>
        ) : (
          <span className="mermaid-loading"><i /><span>{t("正在绘制图表…")}</span></span>
        )}
      </span>

      {fullscreenOpen && typeof document !== 'undefined' ? createPortal(
        <div
          ref={fullscreenBackdropRef}
          className="mermaid-fullscreen-backdrop"
          role="presentation"
          onMouseDown={(event) => {
            if (event.target !== event.currentTarget) return;
            // Dismissal restores the opener; the same mousedown must not blur it.
            event.preventDefault();
            setFullscreenOpen(false);
          }}
        >
          <section ref={fullscreenDialogRef} className="mermaid-fullscreen-dialog" role="dialog" aria-modal="true" aria-labelledby={fullscreenTitleId} tabIndex={-1}>
            <header className="mermaid-fullscreen-header">
              <div>
                <span className="live-dot" />
                <strong id={fullscreenTitleId}>{t("Mermaid 单图查看")}</strong>
                <small aria-live="polite">{t(fullscreenOverview
                  ? "总览中：文字可能变小 · 放大或点击百分比返回可读视图"
                  : "滚轮缩放保留可读字号 · 拖动平移 · 点击百分比复位")}</small>
              </div>
              <div className="mermaid-fullscreen-actions">
                <button type="button" onClick={() => changeFullscreenZoom(-0.15)} disabled={!fullscreenSvg || fullscreenZoom <= fullscreenLimits.min + 1e-6} aria-label={t("缩小全屏图表")} title={t(fullscreenZoom <= fullscreenLimits.min + 1e-6 ? "已达到最小可读字号" : "缩小")}>
                  <ZoomOut size={16} />
                </button>
                <button type="button" className="diagram-zoom-value" onClick={resetFullscreenZoom} disabled={!fullscreenSvg} aria-label={t("重置全屏图表，当前 {0}%", Math.round(fullscreenZoom * 100))} title={t("居中并恢复可读缩放")}>
                  {Math.round(fullscreenZoom * 100)}%
                </button>
                <button type="button" onClick={() => changeFullscreenZoom(0.15)} disabled={!fullscreenSvg || fullscreenZoom >= fullscreenLimits.max - 1e-6} aria-label={t("放大全屏图表")} title={t("放大")}>
                  <ZoomIn size={16} />
                </button>
                <button type="button" className="mermaid-fullscreen-overview" onClick={showFullscreenOverview} disabled={!fullscreenSvg} title={t("完整显示图表，文字可能变小")}>
                  <Maximize2 size={14} /><span>{t("一屏总览")}</span>
                </button>
                <button ref={fullscreenCloseRef} type="button" className="mermaid-fullscreen-close" onClick={() => setFullscreenOpen(false)} aria-label={t("关闭全屏图表")} title={t("关闭（Esc）")}>
                  <X size={18} />
                </button>
              </div>
            </header>
            <div ref={fullscreenStageRef} data-theme={paper} className={`mermaid-fullscreen-stage${panning ? ' is-panning' : ''}`} title={t("滚动鼠标缩放，按住鼠标拖动画布")}
              {...previewPointerHandlers}
            >
              <div className="mermaid-fullscreen-stage-inner">
                {currentFullscreenRender?.error ? (
                  <span className="mermaid-error mermaid-fullscreen-error" role="alert">
                    <strong>{t("图表暂时无法渲染")}</strong>
                    <span>{uiMessage(currentFullscreenRender.error)}</span>
                    <code>{code}</code>
                  </span>
                ) : fullscreenSvg ? (
                  <span
                    className="mermaid-fullscreen-svg"
                    style={{
                      // Resize the SVG viewport so labels and strokes are repainted
                      // at the target resolution instead of scaling a cached layer.
                      width: `${fullscreenZoom * 100}%`,
                      height: `${fullscreenZoom * 100}%`,
                      left: `calc(${(1 - fullscreenZoom) * 50}% + ${pan.x}px)`,
                      top: `calc(${(1 - fullscreenZoom) * 50}% + ${pan.y}px)`,
                    }}
                    dangerouslySetInnerHTML={{ __html: fullscreenSvg }}
                  />
                ) : (
                  <span className="mermaid-loading mermaid-fullscreen-loading" role="status" aria-live="polite"><i aria-hidden="true" /><span>{t("正在准备全屏图表…")}</span></span>
                )}
              </div>
            </div>
          </section>
        </div>,
        document.body,
      ) : null}
    </>
  );
}

function minimumRenderedFontSize(svg: SVGSVGElement) {
  let smallest = Infinity;
  for (const label of svg.querySelectorAll<SVGGraphicsElement>('text, foreignObject')) {
    const elements: Element[] = [label, ...label.querySelectorAll('*')];
    for (const element of elements) {
      // Use actual text runs, including styled tspans and HTML labels, rather
      // than a parent font size that may be overridden by its children.
      if (![...element.childNodes].some(node => node.nodeType === Node.TEXT_NODE && node.textContent?.trim())) continue;
      const style = getComputedStyle(element);
      const bounds = element.getBoundingClientRect();
      if (style.display === 'none' || style.visibility !== 'visible' || style.opacity === '0' || !bounds.width || !bounds.height) continue;
      const matrix = element instanceof SVGGraphicsElement ? element.getScreenCTM() : label.getScreenCTM();
      if (!matrix) continue;
      const size = Number.parseFloat(style.fontSize) * Math.min(Math.hypot(matrix.a, matrix.b), Math.hypot(matrix.c, matrix.d));
      if (Number.isFinite(size) && size > 0) smallest = Math.min(smallest, size);
    }
  }
  return smallest;
}

function readMermaidSvgDimensions(svg: string) {
  const openingTag = svg.match(/<svg\b[^>]*>/i)?.[0] ?? '';
  const viewBox = openingTag.match(/\bviewBox\s*=\s*["']([^"']+)["']/i)?.[1]
    ?.trim()
    .split(/[\s,]+/)
    .map(Number);
  if (viewBox?.length === 4 && viewBox.every(Number.isFinite) && viewBox[2] > 0 && viewBox[3] > 0) {
    return { width: viewBox[2], height: viewBox[3] };
  }

  const width = Number.parseFloat(openingTag.match(/\bwidth\s*=\s*["']([\d.]+)/i)?.[1] ?? '0');
  const height = Number.parseFloat(openingTag.match(/\bheight\s*=\s*["']([\d.]+)/i)?.[1] ?? '0');
  return {
    width: Number.isFinite(width) && width > 0 ? width : 0,
    height: Number.isFinite(height) && height > 0 ? height : 0,
  };
}

function mermaidInlineWidth(render: MermaidRenderState | null, zoom: number, portrait: boolean, readableFloor = 0) {
  const zoomedPercent = Math.round(zoom * 10000) / 100;
  if (!render?.intrinsicWidth) return `${zoomedPercent}%`;
  const zoomedNaturalWidth = Math.round(render.intrinsicWidth * zoom * 100) / 100;
  if (!portrait) {
    const width = `min(${zoomedPercent}%, ${zoomedNaturalWidth}px)`;
    if (!(readableFloor > 0 && render.intrinsicHeight > 0)) return width;
    // A wide diagram's frame may outgrow the column. The stage clips the rest
    // and drag-to-pan reveals it; the aspect ratio keeps the full height, so
    // the floor stops where that height would leave the window.
    const heightCap = Math.round(MERMAID_INLINE_MAX_VIEWPORT_HEIGHT * render.intrinsicWidth / render.intrinsicHeight * 100) / 100;
    return `max(${width}, min(${readableFloor}px, ${heightCap}vh))`;
  }

  const portraitPercent = Math.round(76 * zoom * 100) / 100;
  const portraitFloor = Math.round(320 * zoom * 100) / 100;
  const portraitCeiling = Math.round(560 * zoom * 100) / 100;
  return `min(${zoomedPercent}%, ${zoomedNaturalWidth}px, ${portraitCeiling}px, max(${portraitFloor}px, ${portraitPercent}%))`;
}

function sanitizeMermaidSvg(svg: string) {
  const clean = DOMPurify.sanitize(svg, {
    USE_PROFILES: { html: true, svg: true, svgFilters: true },
    // Mermaid renders rich node and edge labels inside SVG foreignObject
    // elements. Keep that integration point while DOMPurify continues to
    // sanitize the nested XHTML and its attributes.
    ADD_TAGS: ['foreignObject'],
    ADD_ATTR: ['dominant-baseline'],
    HTML_INTEGRATION_POINTS: { foreignobject: true },
    RETURN_DOM_FRAGMENT: true,
  });
  // Diagram links are unsupported even before a draft is applied. Keep the
  // anchor wrapper: Mermaid can place the node's transform on it. Removing
  // href only on anchors also preserves internal SVG <use> references.
  for (const anchor of clean.querySelectorAll('a')) {
    anchor.removeAttribute('href');
    anchor.removeAttribute('xlink:href');
    anchor.removeAttributeNS('http://www.w3.org/1999/xlink', 'href');
    anchor.removeAttribute('target');
    anchor.removeAttribute('tabindex');
    if (anchor.getAttribute('role') === 'link') anchor.removeAttribute('role');
  }
  finishMermaidSvg(clean);
  const container = document.createElement('div');
  container.append(clean);
  return container.innerHTML;
}
