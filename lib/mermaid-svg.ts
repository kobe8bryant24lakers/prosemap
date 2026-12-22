/** Four corners, each straight above, below or beside the middle: a decision rather than a slanted box. */
export function isDiamond(points: string): boolean {
  const values = points.trim().split(/[\s,]+/).map(Number);
  if (values.length !== 8 || !values.every(Number.isFinite)) return false;
  const onAxis = (axis: number[]) => {
    const low = Math.min(...axis), size = Math.max(...axis) - low;
    return axis.map(value => Math.abs(value - low - size / 2) <= size * 0.02);
  };
  const acrossMiddle = onAxis(values.filter((_, index) => index % 2 === 0)), downMiddle = onAxis(values.filter((_, index) => index % 2));
  return acrossMiddle.every((middle, index) => middle !== downMiddle[index]);
}

/** Finishes a rendered, sanitised diagram for the page. Its layout and the author's own styles stay. */
export function finishMermaidSvg(root: ParentNode): void {
  // WebKit does not pass a label's vertical alignment on to the lines inside it.
  for (const label of root.querySelectorAll('text[dominant-baseline]')) {
    for (const line of label.querySelectorAll('tspan:not([dominant-baseline])')) line.setAttribute('dominant-baseline', label.getAttribute('dominant-baseline')!);
  }
  for (const shape of root.querySelectorAll<SVGPolygonElement>('.node polygon')) {
    if (!isDiamond(shape.getAttribute('points') ?? '') || shape.style.fill) continue;
    shape.style.fill = 'var(--sand)';
    if (!shape.style.stroke) shape.style.stroke = 'var(--sand-line)';
  }
  for (const box of root.querySelectorAll('.node > rect, .cluster > rect, rect.actor')) {
    const given = Number(box.getAttribute('rx') ?? 0);
    // Rounded nodes stay visibly rounder than plain ones; pills keep their ends.
    const radius = given === 0 || box.matches('.actor') ? 8 : given <= 5 ? 14 : given;
    box.setAttribute('rx', String(radius));
    box.setAttribute('ry', String(radius));
  }
}
