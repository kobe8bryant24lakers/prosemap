import { READING_WIDTH } from './preview-tables.ts';

export const MERMAID_PREVIEW_MIN_ZOOM = 0.65;
export const MERMAID_PREVIEW_MAX_ZOOM = 1.8;
export const MERMAID_FULLSCREEN_MIN_ZOOM = 0.5;
export const MERMAID_FULLSCREEN_MAX_ZOOM = 3;
export const MERMAID_FULLSCREEN_MIN_FONT_PX = 12;
export const MERMAID_INLINE_MIN_FONT_PX = 10;
/** A readable inline diagram grows no taller than this share of the window (vh). */
export const MERMAID_INLINE_MAX_VIEWPORT_HEIGHT = 60;
/** While reading, a drawing wider than this would shrink below three quarters in the width of the text, of which its card takes 26px. It gets the wide size instead. */
export const MERMAID_WIDE_FROM = (READING_WIDTH - 26) / 0.75;

/** Fit-relative limits measured from the smallest visible diagram label. */
export function mermaidFullscreenZoomLimits(fontSizeAtFit: number) {
  const readable = Number.isFinite(fontSizeAtFit) && fontSizeAtFit > 0
    ? Math.ceil(MERMAID_FULLSCREEN_MIN_FONT_PX / fontSizeAtFit * 100 - 1e-7) / 100
    : MERMAID_FULLSCREEN_MIN_ZOOM;
  const min = Math.max(MERMAID_FULLSCREEN_MIN_ZOOM, readable);
  // A small window or a large diagram can need more than the normal 300%
  // ceiling just to reach readable text. Never put the ceiling below the floor.
  return { min, max: Math.max(MERMAID_FULLSCREEN_MAX_ZOOM, min) };
}

/**
 * Inline frame width in CSS px at which the smallest label renders at
 * MERMAID_INLINE_MIN_FONT_PX, capped at the diagram's natural width. Labels
 * scale with the rendered width, so one measurement at any width is enough.
 * Returns 0, meaning no floor, when the measurement is missing or invalid.
 */
export function mermaidReadableInlineWidth(intrinsicWidth: number, renderedWidth: number, smallestRenderedFontPx: number) {
  if (![intrinsicWidth, renderedWidth, smallestRenderedFontPx].every(value => Number.isFinite(value) && value > 0)) return 0;
  const readable = Math.ceil(renderedWidth * MERMAID_INLINE_MIN_FONT_PX / smallestRenderedFontPx * 100) / 100;
  return Math.min(intrinsicWidth, readable);
}

/** Over a diagram in the page, plain scrolling belongs to the page. */
export function wheelZooms(event: { ctrlKey: boolean; metaKey: boolean }): boolean {
  return event.ctrlKey || event.metaKey;
}

/** A pinch arrives as Control + wheel in much smaller steps than a real wheel. */
export function wheelZoomDelta(event: { ctrlKey: boolean; deltaY: number; deltaMode: number }): number {
  return event.ctrlKey && event.deltaMode === 0 && Math.abs(event.deltaY) < 40 ? event.deltaY * 4 : event.deltaY;
}

type PinchEvent = Event & { scale: number; clientX: number; clientY: number };

/** WebKit, the engine of the Mac app, reports a pinch as gesture events instead. */
export function onPinch(stage: HTMLElement, currentZoom: () => number, zoomTo: (zoom: number, at: { clientX: number; clientY: number }) => void) {
  let start = 1;
  const follow = (event: Event) => {
    event.preventDefault();
    if (event.type === 'gesturestart') start = currentZoom();
    else zoomTo(start * (event as PinchEvent).scale, event as PinchEvent);
  };
  const types = ['gesturestart', 'gesturechange', 'gestureend'];
  types.forEach(type => stage.addEventListener(type, follow, { passive: false }));
  return () => types.forEach(type => stage.removeEventListener(type, follow));
}

const WHEEL_LINE_HEIGHT = 18;
const MAX_WHEEL_DELTA = 180;
const WHEEL_ZOOM_SENSITIVITY = 0.0017;

/** Keep the diagram point under the pointer stationary while zooming. */
export function zoomMermaidViewport(
  pan: { x: number; y: number },
  currentZoom: number,
  nextZoom: number,
  pointer: { x: number; y: number },
) {
  const ratio = nextZoom / currentZoom;
  return { x: pointer.x - (pointer.x - pan.x) * ratio, y: pointer.y - (pointer.y - pan.y) * ratio };
}

export function mermaidFullscreenZoomFromWheel(
  currentZoom: number,
  deltaY: number,
  deltaMode = 0,
  pageHeight = 1,
  limits = { min: MERMAID_FULLSCREEN_MIN_ZOOM, max: MERMAID_FULLSCREEN_MAX_ZOOM },
) {
  return mermaidZoomFromWheel(
    currentZoom,
    deltaY,
    deltaMode,
    pageHeight,
    limits.min,
    limits.max,
  );
}

function mermaidZoomFromWheel(
  currentZoom: number,
  deltaY: number,
  deltaMode: number,
  pageHeight: number,
  minZoom: number,
  maxZoom: number,
) {
  const normalizedCurrentZoom = clampZoom(currentZoom, minZoom, maxZoom);
  if (!Number.isFinite(deltaY) || deltaY === 0) return normalizedCurrentZoom;

  const unit = deltaMode === 1
    ? WHEEL_LINE_HEIGHT
    : deltaMode === 2 ? Math.max(1, Number.isFinite(pageHeight) ? pageHeight : 1) : 1;
  const normalizedDelta = Math.max(-MAX_WHEEL_DELTA, Math.min(MAX_WHEEL_DELTA, deltaY * unit));
  return clampZoom(
    normalizedCurrentZoom * Math.exp(-normalizedDelta * WHEEL_ZOOM_SENSITIVITY),
    minZoom,
    maxZoom,
  );
}

function clampZoom(value: number, minZoom: number, maxZoom: number) {
  const normalized = Number.isFinite(value) ? value : 1;
  return Math.max(minZoom, Math.min(maxZoom, normalized));
}
