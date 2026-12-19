import FONT_DATA from './fonts.json';

export function hashStr(s) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export function rngFor(seed) {
  let a = typeof seed === 'number' ? seed : hashStr(String(seed));
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const CUSTOM_GLYPHS = {
  '→': '760|60,250,680,250;520,370,690,250,520,130',
  '←': '760|700,250,80,250;240,370,70,250,240,130',
  '≈': '640|60,330,160,380,300,320,440,270,580,320;60,170,160,220,300,160,440,110,580,160',
  '≠': '640|60,330,580,330;60,170,580,170;420,450,220,50',
  '≤': '640|560,460,80,300,560,140;80,40,560,40',
  '≥': '640|80,460,560,300,80,140;80,40,560,40',
  '·': '300|150,250,152,262,140,262,150,250',
  π: '680|60,430,620,440;200,440,180,0;450,440,470,60,540,0'
};

const fontCache = {};
export function getFont(key) {
  if (fontCache[key]) return fontCache[key];

  const raw = FONT_DATA[key];
  const glyphs = {};
  const parse = (spec) => {
    const [adv, body] = spec.split('|');
    const strokes = body ? body.split(';').map((s) => s.split(',').map(Number)) : [];
    const xs = strokes.flatMap((st) => st.filter((_, i) => i % 2 === 0));
    return { adv: +adv, strokes, minX: xs.length ? Math.min(...xs) : 0, maxX: xs.length ? Math.max(...xs) : +adv };
  };
  const font = {
    key,
    glyph(ch) {
      if (glyphs[ch]) return glyphs[ch];

      const spec = raw.g[ch] ?? CUSTOM_GLYPHS[ch] ?? raw.g['?'];
      glyphs[ch] = parse(spec);
      return glyphs[ch];
    }
  };
  fontCache[key] = font;
  return font;
}

const TIGHT = /[0-9$%.,:+=()]/;
const OPERATORS = { '->': '→', '<-': '←', '!=': '≠', '<=': '≤', '>=': '≥', '~=': '≈' };

/** Turn DSL text markup (x^2, H_2O, x^{n+1}, ->) into glyph records that remember their source offsets. */
export function parseMarkup(src) {
  const out = [];
  let i = 0;
  while (i < src.length) {
    const pair = src.slice(i, i + 2);
    if (OPERATORS[pair]) {
      out.push({ ch: OPERATORS[pair], s: i, e: i + 2, lvl: 0 });
      i += 2;
      continue;
    }

    const c = src[i];
    const next = src[i + 1];
    if ((c === '^' || c === '_') && next && next !== ' ') {
      const lvl = c === '^' ? 1 : -1;
      if (next === '{') {
        let close = src.indexOf('}', i + 2);
        if (close < 0) close = src.length;
        for (let k = i + 2; k < close; k++) out.push({ ch: src[k], s: k === i + 2 ? i : k, e: k + 1, lvl });
        i = close + 1;
      } else {
        out.push({ ch: next, s: i, e: i + 2, lvl });
        i += 2;
      }
      continue;
    }
    out.push({ ch: c, s: i, e: i + 1, lvl: 0 });
    i++;
  }
  return out;
}

export function polyLength(pts) {
  let len = 0;
  for (let i = 2; i < pts.length; i += 2) len += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return len;
}

/**
 * Lay out handwritten text as single-line strokes in local coordinates (top-left origin).
 * Returns strokes, per-glyph boxes (for span targeting), and the block size.
 */
export function layoutText(
  src,
  fontKey,
  em,
  { maxW = 1e9, align = 'left', seed = 'x', jitter = 1, lineGap = 1.0, tight = false } = {}
) {
  const font = getFont(fontKey);
  const rng = rngFor(seed);
  const glyphs = parseMarkup(src);
  const k = em / 1000;
  const items = glyphs.map((g) => {
    const scale = g.lvl ? 0.62 : 1;
    const gl = font.glyph(g.ch);
    const snug = tight && TIGHT.test(g.ch) && gl.strokes.length;
    const shift = snug ? 60 - gl.minX : 0;
    const adv = snug ? gl.maxX - gl.minX + 120 : gl.adv;
    return { ...g, gl, scale, shift, adv: adv * k * scale * (1 + (rng() - 0.5) * 0.04 * jitter) };
  });

  const words = [];
  let cur = [];
  for (const it of items) {
    if (it.ch === ' ') {
      if (cur.length) words.push(cur);
      words.push([it]);
      cur = [];
    } else cur.push(it);
  }
  if (cur.length) words.push(cur);

  const lines = [[]];
  let lineW = 0;
  for (const w of words) {
    const isSpace = w[0].ch === ' ';
    const ww = w.reduce((a, b) => a + b.adv, 0);
    if (!isSpace && lineW + ww > maxW && lines[lines.length - 1].some((x) => x.ch !== ' ')) {
      while (lines[lines.length - 1].length && lines[lines.length - 1].at(-1).ch === ' ') lines[lines.length - 1].pop();
      lines.push([]);
      lineW = 0;
    }
    if (isSpace && lineW === 0) continue;
    lines[lines.length - 1].push(...w);
    lineW += ww;
  }

  const lineH = em * 0.98 * lineGap;
  const ascent = em * 0.64;
  const strokes = [];
  const boxes = [];
  let width = 0;
  const widths = lines.map((l) => l.reduce((a, b) => a + b.adv, 0));
  const blockW = Math.min(maxW, Math.max(...widths, 1));
  lines.forEach((line, li) => {
    let x = align === 'center' ? (blockW - widths[li]) / 2 : 0;
    const base = ascent + li * lineH;
    for (const it of line) {
      const sc = k * it.scale;
      const yOff = it.lvl === 1 ? -em * 0.36 : it.lvl === -1 ? em * 0.14 : 0;
      const dy = (rng() - 0.5) * em * 0.03 * jitter + yOff;
      const rot = (rng() - 0.5) * 0.05 * jitter;
      const cx = x + it.adv / 2;
      const cy = base + dy - em * 0.25 * it.scale;
      const cos = Math.cos(rot),
        sin = Math.sin(rot);
      for (const s of it.gl.strokes) {
        const pts = new Array(s.length);
        for (let p = 0; p < s.length; p += 2) {
          const gx = x + (s[p] + it.shift) * sc - cx;
          const gy = base + dy - s[p + 1] * sc - cy;
          pts[p] = cx + gx * cos - gy * sin;
          pts[p + 1] = cy + gx * sin + gy * cos;
        }
        if (pts.length >= 4) strokes.push({ pts, glyph: boxes.length });
        else if (pts.length === 2)
          strokes.push({ pts: [pts[0], pts[1], pts[0] + 0.5, pts[1] + 0.5], glyph: boxes.length });
      }
      const top = base + yOff - em * 0.62 * it.scale;
      boxes.push({
        x0: x,
        x1: x + it.adv,
        y0: top,
        y1: base + yOff + em * 0.2 * it.scale,
        s: it.s,
        e: it.e,
        ch: it.ch,
        line: li,
        base
      });
      x += it.adv;
    }
    width = Math.max(width, x);
  });
  const height = ascent + (lines.length - 1) * lineH + em * 0.24;
  return {
    strokes,
    boxes,
    width: Math.max(width, blockW * (align === 'center' ? 1 : 0)),
    height,
    em,
    lines: lines.length
  };
}

/** Add a smooth hand wobble to a polyline. */
export function wobble(pts, amp, rng) {
  if (amp <= 0) return pts;

  const f1 = 0.008 + rng() * 0.01,
    f2 = 0.025 + rng() * 0.02,
    p1 = rng() * 6.28,
    p2 = rng() * 6.28;
  const out = pts.slice();
  let s = 0;
  for (let i = 0; i < pts.length; i += 2) {
    if (i > 0) s += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    const i0 = Math.max(0, i - 2),
      i1 = Math.min(pts.length - 2, i + 2);
    let nx = -(pts[i1 + 1] - pts[i0 + 1]),
      ny = pts[i1] - pts[i0];
    const nl = Math.hypot(nx, ny) || 1;
    nx /= nl;
    ny /= nl;
    const d = amp * (Math.sin(s * f1 + p1) * 0.7 + Math.sin(s * f2 + p2) * 0.3);
    out[i] += nx * d;
    out[i + 1] += ny * d;
  }
  return out;
}

export function densify(pts, step = 6) {
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) {
    const x0 = pts[i - 2],
      y0 = pts[i - 1],
      x1 = pts[i],
      y1 = pts[i + 1];
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let j = 1; j <= n; j++) out.push(x0 + ((x1 - x0) * j) / n, y0 + ((y1 - y0) * j) / n);
  }
  return out;
}

export function arcPts(cx, cy, rx, ry, a0, a1, step = 0.12, rot = 0) {
  const pts = [];
  const n = Math.max(2, Math.ceil(Math.abs(a1 - a0) / step));
  const cr = Math.cos(rot),
    sr = Math.sin(rot);
  for (let i = 0; i <= n; i++) {
    const a = a0 + ((a1 - a0) * i) / n;
    const x = Math.cos(a) * rx,
      y = Math.sin(a) * ry;
    pts.push(cx + x * cr - y * sr, cy + x * sr + y * cr);
  }
  return pts;
}

export function quadPts(x0, y0, cx, cy, x1, y1, n = 24) {
  const pts = [];
  for (let i = 0; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    pts.push(u * u * x0 + 2 * u * t * cx + t * t * x1, u * u * y0 + 2 * u * t * cy + t * t * y1);
  }
  return pts;
}

export function cubicPts(x0, y0, c1x, c1y, c2x, c2y, x1, y1, n = 10) {
  const pts = [];
  for (let i = 1; i <= n; i++) {
    const t = i / n,
      u = 1 - t;
    pts.push(
      u * u * u * x0 + 3 * u * u * t * c1x + 3 * u * t * t * c2x + t * t * t * x1,
      u * u * u * y0 + 3 * u * u * t * c1y + 3 * u * t * t * c2y + t * t * t * y1
    );
  }
  return pts;
}
