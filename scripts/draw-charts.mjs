// Draws the product page's two nautical charts. One made-up height field gives the coast, the depth lines, the tints
// and the printed depths, so they always agree. Usage: node scripts/draw-charts.mjs
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';
const require = createRequire(import.meta.url);
const { contours } = require('d3-contour'), { line, curveBasisClosed } = require('d3-shape');

const random = seed => () => { seed |= 0; seed = seed + 0x6D2B79F5 | 0; let t = Math.imul(seed ^ seed >>> 15, 1 | seed); t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t; return ((t ^ t >>> 14) >>> 0) / 4294967296; };
const next = random(20260704), lattice = Array.from({ length: 4096 }, next);
const at = (i, j) => lattice[((i * 73) ^ (j * 179)) & 4095];
const fade = t => t * t * t * (t * (t * 6 - 15) + 10), mix = (a, b, t) => a + (b - a) * t;
const noise = (x, y) => { const i = Math.floor(x), j = Math.floor(y), u = fade(x - i), v = fade(y - j); return mix(mix(at(i + 90, j + 90), at(i + 91, j + 90), u), mix(at(i + 90, j + 91), at(i + 91, j + 91), u), v) * 2 - 1; };
const layers = (x, y, n = 4) => { let sum = 0, size = 1, scale = 1, total = 0; for (let k = 0; k < n; k++) { sum += size * noise(x * scale + k * 7.3, y * scale - k * 3.1); total += size; size *= .5; scale *= 2.03; } return sum / total; };

// Islands: centre, radii, turn and height. The words of the page sit on the left, so that side stays deep.
const islands = [[1624, 182, 146, 72, -.5, 1], [1478, 84, 60, 29, -.2, .86], [1780, 90, 84, 58, .7, .95], [1716, 350, 116, 60, .35, .98], [1850, 296, 60, 84, .1, .9], [1518, 312, 38, 23, -.7, .72], [1404, 176, 22, 13, .3, .6], [1352, 72, 17, 11, 0, .55], [1590, 436, 29, 16, .2, .62], [1816, 560, 118, 88, -.3, 1], [1660, 622, 42, 25, .5, .74], [1470, 540, 19, 12, 0, .55], [80, 1010, 270, 120, -.22, 1.05], [420, 1050, 96, 40, .1, .84], [610, 1010, 34, 18, -.3, .66], [250, 850, 40, 22, -.4, .68], [760, 1066, 22, 13, 0, .55]];
function height(x, y) {
  const wx = x + 46 * layers(x / 150, y / 150) + 22 * layers(x / 46 + 9, y / 46, 3), wy = y + 46 * layers(x / 150 + 31, y / 150 + 17) + 22 * layers(x / 46 - 5, y / 46 + 3, 3);
  let open = 1, land = 0;
  for (const [cx, cy, rx, ry, turn, top] of islands) {
    const c = Math.cos(turn), s = Math.sin(turn), dx = wx - cx, dy = wy - cy, d = Math.hypot((dx * c + dy * s) / rx, (-dx * s + dy * c) / ry);
    land = Math.max(land, top * (1.12 - d));
    open *= 1 - Math.exp(-Math.max(0, d - 1.12) * Math.sqrt(rx * ry) / (30 + rx * .44));
  }
  if (land > 0) return .02 + land * 1.1;
  return -.02 - 1.2 * Math.pow(open, .86) + (.24 * layers(x / 400 + 3, y / 400 + 8) + .06 * layers(x / 90, y / 90 + 40, 3)) * open;
}
const steps = [[0, 0], [-.09, 5], [-.20, 10], [-.31, 20], [-.43, 30], [-.56, 40], [-.70, 50], [-.84, 70], [-.98, 90], [-1.4, 150]];
const depth = h => { for (let k = 1; k < steps.length; k++) if (h > steps[k][0]) return Math.round(mix(steps[k - 1][1], steps[k][1], (steps[k - 1][0] - h) / (steps[k - 1][0] - steps[k][0]))); return 150; };
const tints = ['#98cddf', '#6bb3cd', '#459fbf', '#2b8fb2', '#1b82a7', '#12779d', '#0d6e94', '#0b678d'];
const LETTERS = 'font-family="Helvetica Neue,Helvetica,Arial,sans-serif"';

// A view shows the field from a point, at a scale: the whole archipelago, or one harbour.
function draw({ W, H, x0 = 0, y0 = 0, zoom = 1, quiet, over = () => '', fine = .9 }) {
  const step = 9, nx = Math.round(W / step) + 1, ny = Math.round(H / step) + 1, field = new Float64Array(nx * ny);
  const here = (X, Y) => height(x0 + X / zoom, y0 + Y / zoom), put = (x, y) => [(x - x0) * zoom, (y - y0) * zoom];
  for (let j = 0; j < ny; j++) for (let i = 0; i < nx; i++) field[j * nx + i] = here(i * step, j * step);
  const simplify = pts => {
    const keep = new Uint8Array(pts.length), todo = [[0, pts.length - 1]]; keep[0] = keep[pts.length - 1] = 1;
    while (todo.length) {
      const [a, b] = todo.pop(), [ax, ay] = pts[a], [bx, by] = pts[b], length = Math.hypot(bx - ax, by - ay); let far = 0, k0 = 0;
      for (let k = a + 1; k < b; k++) { const d = length < 1e-6 ? Math.hypot(pts[k][0] - ax, pts[k][1] - ay) : Math.abs((bx - ax) * (ay - pts[k][1]) - (ax - pts[k][0]) * (by - ay)) / length; if (d > far) { far = d; k0 = k; } }
      if (far > fine) { keep[k0] = 1; todo.push([a, k0], [k0, b]); }
    }
    return pts.filter((_, k) => keep[k]);
  };
  const curve = line().curve(curveBasisClosed).digits(0);
  const trace = (value, smallest = 480) => contours().size([nx, ny]).smooth(true).contour(field, value).coordinates.flat()
    .map(ring => ring.map(([x, y]) => [(x - .5) * step, (y - .5) * step]))
    .filter(ring => Math.abs(ring.reduce((sum, [x, y], k) => { const [px, py] = ring[k ? k - 1 : ring.length - 1]; return sum + px * y - x * py; }, 0) / 2) > smallest)
    .map(ring => { const middle = ring.length >> 1; return curve([...simplify(ring.slice(0, middle + 1)), ...simplify(ring.slice(middle)).slice(1, -1)]); }).join('');
  let svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}" width="${W}" height="${H}"><rect width="${W}" height="${H}" fill="#0a6388"/>`;
  steps.slice(1, 9).reverse().forEach(([value], k) => { svg += `<path d="${trace(value)}" fill="${tints[7 - k]}" stroke="#d8eef6" stroke-opacity="${(.13 + k * .035).toFixed(2)}" stroke-width="${k % 2 ? 1.1 : .8}"/>`; });
  svg += `<path d="${trace(0, 160)}" fill="#f6e2a9" stroke="#0f2733" stroke-width="1.5"/>`;
  for (const value of [.22, .46, .72, 1]) svg += `<path d="${trace(value, 110)}" fill="${value > .6 ? '#eccf83' : 'none'}" fill-opacity=".45" stroke="#a88428" stroke-opacity=".55" stroke-width=".9"/>`;
  // Printed depths: evenly spread, true to the field, clear of the coast and of the page's words.
  const pick = random(77), spots = [];
  for (let tries = 0; tries < 9000 && spots.length < 190; tries++) {
    const x = 20 + pick() * (W - 40), y = 20 + pick() * (H - 40), h = here(x, y);
    if (h > -.05 || quiet(x, y) || spots.some(([a, b]) => Math.hypot(a - x, b - y) < 68)) continue;
    if ([[9, 0], [-9, 0], [0, 9], [0, -9]].every(([a, b]) => here(x + a, y + b) < -.03)) spots.push([x, y, depth(h)]);
  }
  svg += `<g fill="#e4f4fa" fill-opacity=".5" ${LETTERS} font-style="italic" font-size="12" text-anchor="middle">${spots.map(([x, y, d]) => `<text x="${x.toFixed(0)}" y="${y.toFixed(0)}">${d}</text>`).join('')}</g>`;
  return `${svg}${over({ W, H, put })}</svg>`;
}

const polar = (cx, cy, r, degrees) => [cx + r * Math.sin(degrees * Math.PI / 180), cy - r * Math.cos(degrees * Math.PI / 180)].map(v => v.toFixed(1));
const grid = (W, H, xs, ys) => `<path d="${xs.map(x => `M${x} 0V${H}`).join('')}${ys.map(y => `M0 ${y}H${W}`).join('')}" stroke="#e4f4fa" stroke-opacity=".13" fill="none"/>`;
const ticks = (cx, cy, r, turn, every, [small, middle, large]) => { let d = ''; for (let k = 0; k < 360; k += every) d += `M${polar(cx, cy, r, k + turn)}L${polar(cx, cy, r - (k % 10 === 0 ? large : k % 5 === 0 ? middle : small), k + turn)}`; return d; };
const numbers = (cx, cy, r, turn, every, size) => { let t = ''; for (let k = 0; k < 360; k += every) { const [x, y] = polar(cx, cy, r, k + turn); t += `<text x="${x}" y="${y}" font-size="${size}" transform="rotate(${k + turn} ${x} ${y})">${String(k).padStart(3, '0')}</text>`; } return t; };
const rose = (x, y, r, turn) => `<g stroke="#fbd3e6" fill="none"><path d="${ticks(x, y, r, 0, 1, [6, 10, 15])}"/><circle cx="${x}" cy="${y}" r="${r}"/><circle cx="${x}" cy="${y}" r="${r - 34}" stroke-opacity=".7"/><path d="${ticks(x, y, r - 46, turn, 2, [5, 8, 12])}" stroke-opacity=".8"/><circle cx="${x}" cy="${y}" r="${r - 46}" stroke-opacity=".8"/><circle cx="${x}" cy="${y}" r="${r - 76}" stroke-opacity=".45"/><path d="M${x} ${y - r - 24}V${y + r + 8}M${x - r - 8} ${y}H${x + r + 8}" stroke-opacity=".55"/><path d="M${polar(x, y, r - 46, turn)}L${polar(x, y, r - 46, turn + 180)}" stroke-opacity=".5"/></g><path d="M${x} ${y - r - 42}l6 18-6-5-6 5z" fill="#fbd3e6"/><g fill="#fbd3e6" ${LETTERS} text-anchor="middle">${numbers(x, y, r - 27, 0, 30, 11)}${numbers(x, y, r - 69, turn, 90, 9.5)}</g>`;
// The course draws itself once; without motion it is simply there.
const course = (points, put) => {
  const p = points.map(([x, y]) => put(x, y).map(v => +v.toFixed(0))), last = p.at(-1);
  return `<style>.c{stroke-dasharray:1;animation:c 1.7s .35s cubic-bezier(.4,0,.2,1) backwards}.p{animation:p .4s backwards}@keyframes c{from{stroke-dashoffset:1}}@keyframes p{from{opacity:0}}@media(prefers-reduced-motion:reduce){.c,.p{animation:none}}</style><path class="c" pathLength="1" d="M${p.map(q => q.join(' ')).join('L')}" fill="none" stroke="#f3cf6a" stroke-width="2.8" stroke-linejoin="round"/>${p.slice(1, -1).map(([x, y], k) => `<circle class="p" style="animation-delay:${(.75 + k * .38).toFixed(2)}s" cx="${x}" cy="${y}" r="6.5" fill="#0f7499" stroke="#f3cf6a" stroke-width="2.8"/>`).join('')}<circle class="p" style="animation-delay:1.95s" cx="${last[0]}" cy="${last[1]}" r="9.5" fill="#f3cf6a" stroke="#0f2733" stroke-width="1.8"/>`;
};

const harbour = [1482, 262], legs = [[1236, 660], [1322, 520], [1402, 436], [1430, 336], harbour];
const folder = new URL('../website/assets/', import.meta.url);
const ROSE = [1266, 310, 150];
const sheets = {
  'chart.svg': draw({ W: 1800, H: 1100, quiet: (x, y) => (x > 150 && x < 1125 && y < (x < 860 ? 820 : 565)) || (Math.hypot(x - ROSE[0], y - ROSE[1]) < 182 && Math.hypot(x - ROSE[0], y - ROSE[1]) > 70),
    over: ({ W, H, put }) => grid(W, H, [300, 700, 1100, 1500], [190, 540, 890]) + rose(...ROSE, -7) + course(legs, put) }),
  'harbour.svg': draw({ W: 1800, H: 820, zoom: 2.3, x0: harbour[0] - 1420 / 2.3, y0: harbour[1] - 268 / 2.3, fine: .8, quiet: (x, y) => x > 84 && x < 1010 && y < 380,
    over: ({ W, H, put }) => grid(W, H, [240, 780, 1320], [130, 580]) + course([[1330, 520], [1396, 408], [1432, 330], harbour], put) }),
};
for (const [name, svg] of Object.entries(sheets)) { writeFileSync(new URL(name, folder), svg); console.log(name, `${(svg.length / 1024).toFixed(0)} KB`); }
