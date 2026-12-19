import rough from 'roughjs';
import { arcPts, quadPts, cubicPts, wobble, densify, rngFor } from './geom.js';

const TAU = Math.PI * 2;
const line = (...p) => densify(p, 5);
const circle = (cx, cy, r, a0 = -Math.PI / 2, turn = 1) => arcPts(cx, cy, r, r, a0, a0 + TAU * turn, 0.15);

/** Icon vocabulary for the sketch op: each icon is a list of pen strokes in a 100x100 box, in drawing order. */
export const ICONS = {
  sun: () => {
    const s = [circle(50, 50, 20, -2.2, 1.03)];
    for (let i = 0; i < 8; i++) {
      const a = (i / 8) * TAU - Math.PI / 2;
      s.push(line(50 + Math.cos(a) * 30, 50 + Math.sin(a) * 30, 50 + Math.cos(a) * 44, 50 + Math.sin(a) * 44));
    }
    return s;
  },
  leaf: () => [
    [...quadPts(14, 86, 12, 22, 86, 14, 20), ...quadPts(86, 14, 82, 82, 14, 86, 20).slice(2)],
    line(20, 80, 80, 20),
    line(38, 62, 38, 40),
    line(38, 62, 60, 62),
    line(55, 45, 55, 28),
    line(55, 45, 72, 45),
    line(14, 86, 4, 96)
  ],
  drop: () => [
    [
      ...quadPts(50, 8, 44, 34, 27.5, 55, 12),
      ...arcPts(50, 64, 24, 24, Math.PI * 1.12, -Math.PI * 0.12, 0.15).slice(2),
      ...quadPts(72.5, 55, 56, 34, 50, 8, 12).slice(2)
    ],
    arcPts(50, 64, 14, 14, Math.PI * 0.6, Math.PI * 0.95, 0.15)
  ],
  cloud: () => [
    [
      ...arcPts(28, 62, 16, 16, Math.PI * 0.5, Math.PI * 1.5),
      ...arcPts(44, 42, 18, 18, Math.PI * 1.1, Math.PI * 1.85).slice(2),
      ...arcPts(66, 44, 16, 16, Math.PI * 1.25, Math.PI * 2.1).slice(2),
      ...arcPts(76, 64, 14, 14, Math.PI * 1.5, Math.PI * 2.5).slice(2),
      ...line(76, 78, 28, 78).slice(2)
    ],
    arcPts(40, 60, 8, 8, Math.PI, Math.PI * 1.6)
  ],
  hexagon: () => {
    const pts = [];
    for (let i = 0; i <= 6; i++) {
      const a = (i / 6) * TAU - Math.PI / 2;
      pts.push(50 + Math.cos(a) * 38, 50 + Math.sin(a) * 38);
    }
    return [densify(pts, 5), circle(50, 50, 20, -1, 1.02)];
  },
  bubbles: () => [
    circle(36, 60, 20, -2, 1.02),
    circle(66, 36, 14, -2, 1.02),
    circle(72, 72, 9, -2, 1.02),
    arcPts(30, 54, 8, 8, Math.PI * 1.1, Math.PI * 1.5)
  ],
  coins: () => {
    const s = [];
    for (let i = 0; i < 3; i++) {
      const y = 74 - i * 16;
      s.push(arcPts(50, y, 32, 10, 0, TAU, 0.14));
      if (i === 0)
        s.push(line(18, y, 18, y + 10), arcPts(50, y + 10, 32, 10, 0, Math.PI, 0.14), line(82, y + 10, 82, y));
    }
    s.push(line(50, 18, 50, 30));
    return s;
  },
  chart: () => [
    line(14, 10, 14, 88, 92, 88),
    [18, 84, ...cubicPts(18, 84, 50, 82, 66, 70, 86, 20, 18)],
    line(76, 24, 86, 18, 88, 30)
  ],
  bulb: () => [
    [...arcPts(50, 40, 26, 26, Math.PI * 0.75, Math.PI * 2.25), ...line(68, 58, 62, 72).slice(2)],
    line(38, 58, 38, 72, 62, 72),
    line(40, 80, 60, 80),
    line(44, 88, 56, 88),
    line(44, 52, 50, 40, 56, 52)
  ],
  clock: () => [circle(50, 50, 38, -2, 1.03), line(50, 50, 50, 24), line(50, 50, 68, 58)],
  star: () => {
    const pts = [];
    for (let i = 0; i <= 5; i++) {
      const a = ((i * 2) / 5) * TAU - Math.PI / 2;
      pts.push(50 + Math.cos(a) * 42, 54 + Math.sin(a) * 42);
    }
    return [densify(pts, 5)];
  },
  book: () => [
    [
      ...quadPts(50, 24, 30, 14, 8, 22, 10),
      ...line(8, 22, 8, 80).slice(2),
      ...quadPts(8, 80, 30, 72, 50, 82, 10).slice(2)
    ],
    [
      ...quadPts(50, 24, 70, 14, 92, 22, 10),
      ...line(92, 22, 92, 80).slice(2),
      ...quadPts(92, 80, 70, 72, 50, 82, 10).slice(2)
    ],
    line(50, 24, 50, 82)
  ],
  person: () => [
    circle(50, 24, 13, -2, 1.03),
    line(50, 38, 50, 66),
    line(28, 50, 50, 44, 72, 50),
    line(34, 92, 50, 66, 66, 92)
  ],
  atom: () => [
    arcPts(50, 50, 42, 14, 0, TAU, 0.15, 0),
    arcPts(50, 50, 42, 14, 0, TAU, 0.15, Math.PI / 3),
    arcPts(50, 50, 42, 14, 0, TAU, 0.15, -Math.PI / 3),
    circle(50, 50, 5)
  ],
  globe: () => [
    circle(50, 50, 40, -2, 1.02),
    arcPts(50, 50, 16, 40, -Math.PI / 2, Math.PI * 1.5),
    line(10, 50, 90, 50),
    arcPts(50, 50, 36, 10, 0, Math.PI, 0.15)
  ],
  heart: () => [
    [
      50,
      86,
      ...cubicPts(50, 86, 10, 60, 4, 26, 28, 20, 12),
      ...cubicPts(28, 20, 42, 16, 50, 28, 50, 34, 8),
      ...cubicPts(50, 34, 50, 28, 58, 16, 72, 20, 8),
      ...cubicPts(72, 20, 96, 26, 90, 60, 50, 86, 12)
    ]
  ],
  note: () => [
    line(14, 14, 86, 14, 86, 86, 14, 86, 14, 14),
    line(28, 36, 72, 36),
    line(28, 52, 72, 52),
    line(28, 68, 56, 68)
  ]
};

export const ICON_NAMES = Object.keys(ICONS).filter((k) => k !== 'note');

export function iconStrokes(name, x, y, size, rng, amp) {
  const make = ICONS[name] || ICONS.note;
  const k = size / 100;
  return make().map((s) =>
    wobble(
      s.map((v, i) => (i % 2 ? y + v * k : x + v * k)),
      amp,
      rng
    )
  );
}

const gen = rough.generator();

function roughToStrokes(drawable) {
  const strokes = [];
  for (const set of drawable.sets) {
    let cur = null,
      px = 0,
      py = 0;
    for (const op of set.ops) {
      if (op.op === 'move') {
        cur = [op.data[0], op.data[1]];
        strokes.push(cur);
        px = op.data[0];
        py = op.data[1];
      } else if (op.op === 'lineTo') {
        cur.push(op.data[0], op.data[1]);
        px = op.data[0];
        py = op.data[1];
      } else if (op.op === 'bcurveTo') {
        const d = op.data;
        cur.push(...cubicPts(px, py, d[0], d[1], d[2], d[3], d[4], d[5], 10));
        px = d[4];
        py = d[5];
      }
    }
  }
  return strokes.filter((s) => s.length >= 4);
}

function roughOpts(theme, seed) {
  return {
    roughness: theme.roughness,
    bowing: theme.bowing,
    seed: (seed % 2147483646) + 1,
    disableMultiStroke: !theme.multiStroke,
    preserveVertices: false
  };
}

/** Sketchy shape strokes around or between boxes ({x0,y0,x1,y1}). */
export function shapeStrokes(shape, box, toBox, theme, seedStr) {
  const rng = rngFor(seedStr);
  const seed = Math.floor(rng() * 1e9);
  const amp = theme.wobble;
  const w = box.x1 - box.x0,
    h = box.y1 - box.y0;
  const cx = (box.x0 + box.x1) / 2,
    cy = (box.y0 + box.y1) / 2;
  switch (shape) {
    case 'underline': {
      const y = box.y1 + 8;
      return roughToStrokes(
        gen.curve(
          [
            [box.x0 - 6, y + 2],
            [cx, y + 5 + rng() * 4],
            [box.x1 + 10, y - 2]
          ],
          roughOpts(theme, seed)
        )
      );
    }
    case 'strike':
      return roughToStrokes(gen.line(box.x0 - 8, cy + 2, box.x1 + 8, cy - 3, roughOpts(theme, seed)));
    case 'box': {
      const p = 14;
      return roughToStrokes(gen.rectangle(box.x0 - p, box.y0 - p, w + p * 2, h + p * 2, roughOpts(theme, seed)));
    }
    case 'circle': {
      const rx = w / 2 + 10 + Math.min(22, w * 0.1),
        ry = h / 2 + 8 + Math.min(14, h * 0.15);
      const a0 = -2.5 + rng() * 0.4;
      const pts = [];
      const n = 72;
      for (let i = 0; i <= n * 1.1; i++) {
        const a = a0 + (i / n) * TAU;
        const grow = 1 + (i / n) * 0.06;
        const wob = 1 + Math.sin(a * 2 + seed) * 0.03;
        pts.push(cx + Math.cos(a) * rx * grow * wob, cy + Math.sin(a) * ry * grow * wob);
      }
      return [wobble(pts, amp, rng)];
    }
    case 'check': {
      const s = Math.max(30, Math.min(56, h));
      const x = box.x1 + 30,
        y = cy;
      return [wobble(densify([x, y, x + s * 0.32, y + s * 0.42, x + s, y - s * 0.6], 5), amp * 0.6, rng)];
    }
    case 'cross': {
      return [
        wobble(densify([box.x0 - 6, box.y0 - 4, box.x1 + 6, box.y1 + 4], 5), amp, rng),
        wobble(densify([box.x1 + 6, box.y0 - 4, box.x0 - 6, box.y1 + 4], 5), amp, rng)
      ];
    }
    case 'bracket': {
      const x = box.x0 - 26,
        y0 = box.y0 - 4,
        y1 = box.y1 + 4,
        m = (y0 + y1) / 2;
      const pts = [
        x + 14,
        y0,
        ...quadPts(x + 14, y0, x, y0, x, y0 + 18, 6).slice(2),
        ...densify([x, y0 + 18, x, m - 12], 6).slice(2),
        ...quadPts(x, m - 12, x, m, x - 12, m, 5).slice(2),
        ...quadPts(x - 12, m, x, m, x, m + 12, 5).slice(2),
        ...densify([x, m + 12, x, y1 - 18], 6).slice(2),
        ...quadPts(x, y1 - 18, x, y1, x + 14, y1, 6).slice(2)
      ];
      return [wobble(pts, amp * 0.5, rng)];
    }
    case 'arrow': {
      const target = toBox || { x0: box.x1 + 160, x1: box.x1 + 160, y0: cy, y1: cy };
      const a = { x: cx, y: cy },
        b = { x: (target.x0 + target.x1) / 2, y: (target.y0 + target.y1) / 2 };
      const p0 = clipToBox(b, a, box, 16),
        p1 = clipToBox(a, b, target, 20);
      const dx = p1.x - p0.x,
        dy = p1.y - p0.y,
        len = Math.hypot(dx, dy) || 1;
      const bow = (rng() < 0.5 ? -1 : 1) * Math.min(40, len * 0.08);
      const mx = (p0.x + p1.x) / 2 - (dy / len) * bow,
        my = (p0.y + p1.y) / 2 + (dx / len) * bow;
      const shaft = wobble(quadPts(p0.x, p0.y, mx, my, p1.x, p1.y, Math.max(8, Math.round(len / 8))), amp * 0.6, rng);
      const ang = Math.atan2(p1.y - my, p1.x - mx);
      const hl = Math.min(30, Math.max(16, len * 0.22)),
        spread = 0.5;
      const head = densify(
        [
          p1.x - Math.cos(ang - spread) * hl,
          p1.y - Math.sin(ang - spread) * hl,
          p1.x,
          p1.y,
          p1.x - Math.cos(ang + spread) * hl,
          p1.y - Math.sin(ang + spread) * hl
        ],
        4
      );
      return [shaft, head];
    }
    default:
      return [];
  }
}

function clipToBox(from, to, box, pad) {
  const x0 = box.x0 - pad,
    x1 = box.x1 + pad,
    y0 = box.y0 - pad,
    y1 = box.y1 + pad;
  const dx = to.x - from.x,
    dy = to.y - from.y;
  let t = 1;
  const candidates = [];
  if (dx) candidates.push((x0 - from.x) / dx, (x1 - from.x) / dx);
  if (dy) candidates.push((y0 - from.y) / dy, (y1 - from.y) / dy);
  for (const c of candidates) {
    if (c <= 0 || c > 1) continue;
    const x = from.x + dx * c,
      y = from.y + dy * c;
    if (x >= x0 - 0.01 && x <= x1 + 0.01 && y >= y0 - 0.01 && y <= y1 + 0.01) t = Math.min(t, c);
  }
  return { x: from.x + dx * t, y: from.y + dy * t };
}

export function highlightStrokes(boxes, isText) {
  if (!isText) {
    const b = boxes[0];
    const cx = (b.x0 + b.x1) / 2,
      cy = (b.y0 + b.y1) / 2;
    const r = Math.max(b.x1 - b.x0, b.y1 - b.y0) / 2 + 10;
    return { strokes: [arcPts(cx, cy, r, r, -Math.PI / 2, Math.PI * 1.55, 0.1)], width: 26 };
  }

  const strokes = boxes.map((b) => {
    const h = b.y1 - b.y0;
    const y = b.y0 + h * 0.55;
    return densify([b.x0 - 6, y + 3, b.x1 + 8, y - 2], 8);
  });
  const h = boxes[0].y1 - boxes[0].y0;
  return { strokes, width: h * 0.62 };
}
