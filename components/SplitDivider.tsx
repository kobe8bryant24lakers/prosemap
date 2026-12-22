'use client';

import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from 'react';
import { t } from '@/lib/i18n';
import { useLocale } from '@/lib/use-locale';
import { clampSplitRatio, savedSplitRatio, saveSplitRatio } from '@/lib/split-ratio';

const STEP = 0.02;

/** Shares the width of its parent between the panes on either side, through the --split property. */
export default function SplitDivider() {
  useLocale();
  const divider = useRef<HTMLDivElement>(null);
  const [ratio, setRatio] = useState(savedSplitRatio);
  const [dragging, setDragging] = useState(false);
  useLayoutEffect(() => { divider.current?.parentElement?.style.setProperty('--split', String(ratio)); }, [ratio]);

  const bounds = () => divider.current!.parentElement!.getBoundingClientRect();
  function move(next: number) {
    const clamped = clampSplitRatio(next, bounds().width);
    setRatio(clamped);
    saveSplitRatio(clamped);
  }
  function onPointerDown(event: PointerEvent<HTMLDivElement>) {
    if (event.button !== 0) return;
    event.preventDefault();
    event.currentTarget.focus({ preventScroll: true });
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
  }
  function onPointerMove(event: PointerEvent<HTMLDivElement>) {
    if (!dragging) return;
    const { left, width } = bounds();
    move((event.clientX - left) / width);
  }
  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const next = { ArrowLeft: ratio - STEP, ArrowRight: ratio + STEP, Home: 0, End: 1, Enter: 0.5 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    move(next);
  }

  return <div ref={divider} className={`split-divider${dragging ? ' is-dragging' : ''}`} role="separator" tabIndex={0}
    aria-orientation="vertical" aria-label={t('调整编辑器和预览的宽度')} title={t('拖动调整宽度，双击恢复等宽')}
    aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(ratio * 100)}
    onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={() => setDragging(false)} onLostPointerCapture={() => setDragging(false)}
    onDoubleClick={() => move(0.5)} onKeyDown={onKeyDown} />;
}
