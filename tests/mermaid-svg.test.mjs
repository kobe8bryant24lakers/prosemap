import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDiamond } from '../lib/mermaid-svg.ts';

test('only a true decision counts as a diamond', () => {
  assert.equal(isDiamond('66.5,0 133,-66.5 66.5,-133 0,-66.5'), true);
  assert.equal(isDiamond('80,0 160,-30 80,-60 0,-30'), true); // wider than it is tall
  for (const [shape, points] of [
    ['slanted box', '-20,0 120,0 140,-40 0,-40'], ['trapezoid', '-20,0 160,0 140,-40 0,-40'], ['rectangle', '0,0 100,0 100,-40 0,-40'],
    ['hexagon', '10,0 90,0 100,-20 90,-40 10,-40 0,-20'], ['flag', '-20,0 100,0 100,-40 -20,-40 0,-20'], ['nothing', ''], ['broken', '0,0 1,x 2,2 3,3'],
  ]) assert.equal(isDiamond(points), false, shape);
});
