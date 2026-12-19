import { layoutText, rngFor, hashStr, polyLength, arcPts } from './geom.js';
import { iconStrokes, shapeStrokes, highlightStrokes } from './shapes.js';

export const W = 1600,
  H = 900,
  M = 110;

const EM = { heading: 112, body: 70, label: 56, formula: 124 };

function translateText(t, dx, dy) {
  return {
    strokes: t.strokes.map((s) => ({ pts: s.pts.map((v, i) => v + (i % 2 ? dy : dx)), glyph: s.glyph })),
    boxes: t.boxes.map((b) => ({ ...b, x0: b.x0 + dx, x1: b.x1 + dx, y0: b.y0 + dy, y1: b.y1 + dy })),
    bbox: { x0: dx, y0: dy, x1: dx + t.width, y1: dy + t.height }
  };
}

function bboxOfStrokes(strokes) {
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const s of strokes)
    for (let i = 0; i < s.pts.length; i += 2) {
      x0 = Math.min(x0, s.pts[i]);
      x1 = Math.max(x1, s.pts[i]);
      y0 = Math.min(y0, s.pts[i + 1]);
      y1 = Math.max(y1, s.pts[i + 1]);
    }
  return { x0, y0, x1, y1 };
}

const overlaps = (a, b, pad = 8) => a.x0 < b.x1 + pad && a.x1 > b.x0 - pad && a.y0 < b.y1 + pad && a.y1 > b.y0 - pad;

/** Timing of an element's pen path: each stroke gets a [t0,t1] on a natural clock, lifts move the pen between strokes. */
export function finalizeElement(el, speed) {
  let t = 0;
  let prev = null;
  for (const s of el.strokes) {
    s.len = Math.max(1, polyLength(s.pts));
    if (prev) {
      const gap = Math.hypot(s.pts[0] - prev.pts[prev.pts.length - 2], s.pts[1] - prev.pts[prev.pts.length - 1]);
      t += 0.03 + gap / 2600 + (s.glyph !== prev.glyph ? 0.012 : 0);
    }
    s.t0 = t;
    t += s.len / speed;
    s.t1 = t;
    prev = s;
  }
  el.natural = Math.max(0.25, t);
  return el;
}

/**
 * Deterministic, append-only layout for one scene. Ops are added in stream order; earlier
 * elements never move, so a scene can be drawn while later lines are still arriving.
 */
export class SceneBuilder {
  constructor(scene, theme) {
    this.scene = scene;
    this.theme = theme;
    this.els = new Map();
    this.list = [];
    this.cursor = 0;
    this.cols = { a: { y: 0, n: 0 }, b: { y: 0, n: 0 } };
    this.nodeCount = 0;
    this.notesY = 0;
    this.sideY = 0;
    this.slotCounts = { in: 0, out: 0, node: 0 };
    this.headingDone = false;
    this.chrome = this.makeChrome();
  }

  text(op, em, opts) {
    const run = (size) =>
      layoutText(op.text, this.theme.font, size, {
        seed: op.id + this.theme.key,
        jitter: this.theme.textJitter,
        tight: this.theme.tightNumerals,
        ...opts
      });
    if (op.role !== 'formula' || !opts?.maxW) return run(em);

    const single = run(em * 1);
    if (single.lines === 1) return single;

    const wide = layoutText(op.text, this.theme.font, em, {
      seed: op.id + this.theme.key,
      jitter: this.theme.textJitter,
      tight: this.theme.tightNumerals,
      ...opts,
      maxW: 1e9
    });
    return run((em * opts.maxW * 0.96) / wide.width);
  }

  makeChrome() {
    if (this.scene.layout !== 'compare') return [];

    const rng = rngFor(this.scene.id + 'div');
    const pts = Array.from({ length: 40 }, (_, i) => [
      W / 2 + Math.sin(i * 0.4) * 1.5 + (rng() - 0.5),
      200 + i * 16
    ]).flat();
    return [
      this.register({
        id: '_div_' + this.scene.id,
        kind: 'chrome',
        strokes: [{ pts, glyph: -1 }],
        tone: 'faint',
        width: this.theme.widths.label
      })
    ];
  }

  register(el) {
    if (!el.bbox) el.bbox = bboxOfStrokes(el.strokes);
    finalizeElement(el, this.theme.penSpeed * (el.kind === 'write' ? 1 : 1.25));
    this.els.set(el.id, el);
    this.list.push(el);
    return el;
  }

  occupied(except) {
    return this.list.filter((e) => e.id !== except && e.kind !== 'highlight' && e.kind !== 'chrome').map((e) => e.bbox);
  }

  boxesFor(target, span) {
    if (!span || !target.boxes) return [target.bbox];

    const src = target.op.text;
    const at = src.indexOf(span);
    if (at < 0) return [target.bbox];

    const hit = target.boxes.filter((b) => b.s >= at && b.s < at + span.length && b.ch !== ' ');
    if (!hit.length) return [target.bbox];

    const byLine = new Map();
    for (const b of hit) {
      const cur = byLine.get(b.line);
      byLine.set(
        b.line,
        cur
          ? {
              ...cur,
              x0: Math.min(cur.x0, b.x0),
              x1: Math.max(cur.x1, b.x1),
              y0: Math.min(cur.y0, b.y0),
              y1: Math.max(cur.y1, b.y1)
            }
          : { ...b }
      );
    }
    return [...byLine.values()];
  }

  /** Place one visual op. Returns the element, or throws an Error with a reason the validator shows. */
  add(op) {
    const L = this.scene.layout;
    if (op.t === 'write') return this.addWrite(op, L);
    if (op.t === 'sketch') return this.addSketch(op, L);
    if (op.t === 'draw') return this.addDraw(op);
    if (op.t === 'highlight') return this.addHighlight(op);
    throw new Error('not a visual op');
  }

  emFor(role) {
    return EM[role] * this.theme.textScale;
  }

  addWrite(op, L) {
    const role = op.role;
    if (op.near) return this.addNearLabel(op);

    const em = this.emFor(role);
    let place;
    if (role === 'heading' && !op.col) place = this.placeHeading(op, L, em);
    else if (L === 'title') place = this.flowDown(op, em, { x: M, w: W - 2 * M, align: 'center', gap: 34, start: 300 });
    else if (L === 'bullets')
      place = this.flowDown(op, em, { x: M + 70, w: 1020, gap: 38, start: 250, bullet: role === 'body' });
    else if (L === 'definition')
      place = this.flowDown(op, em, { x: M + 40, w: 860, gap: 44, start: 270, bar: role === 'body' });
    else if (L === 'compare') place = this.placeColumn(op, em, role);
    else if (L === 'flow') place = role === 'label' ? this.placeNote(op, em) : this.placeNode(op, em);
    else if (L === 'formula')
      place =
        role === 'formula'
          ? this.flowDown(op, em, { x: M, w: W - 2 * M, align: 'center', gap: 110, start: 330 })
          : this.flowDown(op, em, { x: 470, w: 900, gap: 26, start: 380 });
    else if (L === 'diagram') place = op.slot ? this.placeDiagramSlot(op, em, null) : this.placeNote(op, em);
    else place = this.flowDown(op, em, { x: M, w: W - 2 * M, gap: 30, start: 250 });
    return this.register({
      id: op.id,
      kind: 'write',
      op,
      role,
      ...place,
      tone: role === 'heading' && L !== 'title' ? 'heading' : 'ink',
      width: this.theme.widths[role]
    });
  }

  placeHeading(op, L, em) {
    const centered = L === 'title' || L === 'compare' || L === 'flow' || L === 'formula' || L === 'diagram';
    const big = L === 'title' ? 1.18 : L === 'diagram' ? 0.72 : 1;
    const t = this.text(op, em * big, { maxW: W - 2 * M, align: centered ? 'center' : 'left' });
    const top = L === 'title' ? 300 : L === 'diagram' ? 36 : 64;
    const x = centered ? (W - t.width) / 2 : M;
    const placed = translateText(t, x, top);
    this.cursor = Math.max(this.cursor, placed.bbox.y1 + (L === 'title' ? 40 : 70));
    this.headingDone = true;
    return placed;
  }

  flowDown(op, em, { x, w, align = 'left', gap, start, bullet, bar }) {
    const y = Math.max(this.cursor, start);
    const t = this.text(op, em, { maxW: w, align });
    const dx = align === 'center' ? x + (w - t.width) / 2 : x;
    const placed = translateText(t, dx, y);
    if (bullet) {
      const by = y + em * 0.36;
      const rng = rngFor(op.id + 'b');
      placed.strokes.unshift({ pts: arcPts(x - 38 + rng() * 2, by + 4, 6, 6, -2, 4.6, 0.5), glyph: -1 });
    }
    if (bar) {
      placed.strokes.unshift({
        pts: Array.from({ length: 12 }, (_, i) => [
          x - 30 + Math.sin(i) * 1.2,
          y + 4 + (i * (t.height - 4)) / 11
        ]).flat(),
        glyph: -1
      });
    }
    this.cursor = placed.bbox.y1 + gap;
    return placed;
  }

  placeColumn(op, em, role) {
    const col = op.col === 'b' ? 'b' : op.col === 'a' ? 'a' : this.cols.a.n <= this.cols.b.n ? 'a' : 'b';
    const c = this.cols[col];
    const x0 = col === 'a' ? M : W / 2 + 50,
      cw = W / 2 - M - 50;
    const top = Math.max(c.y, 200);
    c.n++;
    if (role === 'heading') {
      const t = this.text(op, em * 0.86, { maxW: cw, align: 'center' });
      const placed = translateText(t, x0 + (cw - t.width) / 2, top);
      c.y = placed.bbox.y1 + 60;
      return placed;
    }

    const t = this.text(op, em * 0.92, { maxW: cw - 60 });
    const placed = translateText(t, x0 + 50, top);
    const by = top + em * 0.33;
    placed.strokes.unshift({ pts: [x0 + 8, by, x0 + 22, by - 2, x0 + 34, by + 1], glyph: -1 });
    c.y = placed.bbox.y1 + 40;
    return placed;
  }

  placeNode(op, em) {
    const n = Math.max(1, Math.min(6, this.scene.n || 4));
    const i = this.nodeCount++;
    const slotW = (W - 2 * M) / n;
    const cx = M + slotW * ((i % n) + 0.5);
    const cy = 420 + Math.floor(i / n) * 250;
    const t = this.text(op, em * 1.08, { maxW: slotW - 70, align: 'center' });
    const placed = translateText(t, cx - t.width / 2, cy - t.height / 2);
    this.notesY = Math.max(this.notesY, cy + 170);
    return placed;
  }

  placeNote(op, em) {
    const y = Math.max(this.notesY, this.scene.layout === 'diagram' ? 790 : 600, this.cursor);
    const t = this.text(op, em, { maxW: 1100, align: 'center' });
    const placed = translateText(t, (W - t.width) / 2, y);
    this.notesY = placed.bbox.y1 + 30;
    return placed;
  }

  slotPos(slot) {
    const sc = this.scene;
    if (sc.kind === 'io' || (!sc.kind && (slot === 'in' || slot === 'out'))) {
      if (slot === 'center') return { cx: W / 2, cy: 400, size: 210 };

      const side = slot === 'out' ? 'out' : 'in';
      const n = Math.max(1, sc[side] || 3);
      const i = this.slotCounts[side]++;
      return { cx: side === 'in' ? 290 : W - 290, cy: 420 + (i - (n - 1) / 2) * 215, size: 112 };
    }
    if (slot === 'center') return { cx: W / 2, cy: 470, size: 190 };

    const n = Math.max(3, sc.n || 6);
    const i = this.slotCounts.node++;
    const a = -Math.PI / 2 + (i / n) * Math.PI * 2;
    return { cx: W / 2 + Math.cos(a) * 520, cy: 470 + Math.sin(a) * 290, size: 120 };
  }

  placeDiagramSlot(op, em, iconName) {
    const pos = this.slotPos(op.slot);
    const strokes = [];
    let bottom = pos.cy;
    if (iconName) {
      const rng = rngFor(op.id + this.theme.key);
      for (const pts of iconStrokes(
        iconName,
        pos.cx - pos.size / 2,
        pos.cy - pos.size / 2,
        pos.size,
        rng,
        this.theme.wobble * 0.8
      ))
        strokes.push({ pts, glyph: -1 });
      bottom = pos.cy + pos.size / 2 + 14;
    }
    let boxes;
    const label = iconName ? op.label : op.text;
    if (label) {
      const t = this.text({ ...op, text: label }, iconName ? this.emFor('label') * 0.95 : em, {
        maxW: 380,
        align: 'center'
      });
      const placed = translateText(t, pos.cx - t.width / 2, iconName ? bottom : pos.cy - t.height / 2);
      strokes.push(...placed.strokes.map((s) => ({ ...s, glyph: s.glyph + 1000 })));
      boxes = placed.boxes;
    }
    return { strokes, boxes };
  }

  addSketch(op, L) {
    const icon = op.icon;
    if (L === 'diagram' && op.slot !== 'aside') {
      const placed = this.placeDiagramSlot({ ...op, slot: op.slot || 'node' }, this.emFor('label'), icon);
      return this.register({ id: op.id, kind: 'sketch', op, ...placed, tone: 'ink', width: this.theme.widths.shape });
    }

    let x, y, size;
    if (op.slot === 'aside' || L === 'flow' || L === 'formula') {
      size = 150;
      x = W - M - size - 20;
      y = H - size - 170 - this.sideY;
      this.sideY += size + 40;
    } else if (L === 'title') {
      size = 160;
      const first = !this.list.some((e) => e.kind === 'sketch');
      x = first ? W / 2 - size / 2 : W - M - size;
      y = first ? 80 : H - size - 80;
    } else if (L === 'compare') {
      const col = op.col === 'b' ? 'b' : 'a',
        c = this.cols[col];
      size = 130;
      x = (col === 'a' ? W / 4 : (3 * W) / 4) - size / 2;
      y = Math.max(c.y, 220);
      c.y = y + size + 40;
    } else {
      size = L === 'definition' ? 230 : 200;
      x = W - M - size - 30;
      y = 230 + this.sideY;
      this.sideY += size + 70;
    }
    const rng = rngFor(op.id + this.theme.key);
    const strokes = iconStrokes(icon, x, y, size, rng, this.theme.wobble * 0.8).map((pts) => ({ pts, glyph: -1 }));
    let boxes;
    if (op.label) {
      const t = this.text({ ...op, text: op.label }, this.emFor('label'), { maxW: 320, align: 'center' });
      const placed = translateText(t, x + size / 2 - t.width / 2, y + size + 12);
      strokes.push(...placed.strokes.map((s) => ({ ...s, glyph: s.glyph + 1000 })));
      boxes = placed.boxes;
    }
    return this.register({
      id: op.id,
      kind: 'sketch',
      op,
      strokes,
      boxes,
      tone: 'ink',
      width: this.theme.widths.shape
    });
  }

  addNearLabel(op) {
    const target = this.els.get(op.near);
    if (!target) throw new Error('near: unknown id ' + op.near);

    const boxes = this.boxesFor(target, op.span);
    const b = boxes.reduce((a, c) => ({
      x0: Math.min(a.x0, c.x0),
      y0: Math.min(a.y0, c.y0),
      x1: Math.max(a.x1, c.x1),
      y1: Math.max(a.y1, c.y1)
    }));
    const em = this.emFor('label');
    const side = op.side || 'below';
    const room = side === 'right' ? W - 40 - (b.x1 + 52) : side === 'left' ? b.x0 - 52 - 40 : 520;
    const t = this.text(op, em, { maxW: Math.max(220, room), align: side === 'right' ? 'left' : 'center' });
    const cx = (b.x0 + b.x1) / 2,
      cy = (b.y0 + b.y1) / 2;
    let x = side === 'right' ? b.x1 + 52 : side === 'left' ? b.x0 - 52 - t.width : cx - t.width / 2;
    let y = side === 'above' ? b.y0 - 26 - t.height : side === 'below' ? b.y1 + 34 : cy - t.height / 2;
    x = Math.max(40, Math.min(W - 40 - t.width, x));
    const others = this.occupied(op.near);
    for (let guard = 0; guard < 12; guard++) {
      const box = { x0: x, y0: y, x1: x + t.width, y1: y + t.height };
      const hit = others.find((o) => overlaps(o, box));
      if (!hit) break;

      y = side === 'above' ? hit.y0 - 14 - t.height : hit.y1 + 14;
    }
    return this.register({
      id: op.id,
      kind: 'write',
      op,
      role: 'label',
      ...translateText(t, x, y),
      tone: 'accent',
      width: this.theme.widths.label
    });
  }

  addDraw(op) {
    const target = this.els.get(op.target);
    if (!target) throw new Error('target not on this board: ' + op.target);

    const to = op.to ? this.els.get(op.to) : null;
    if (op.to && !to) throw new Error('to not on this board: ' + op.to);

    const boxes = this.boxesFor(target, op.span);
    const box = boxes.reduce((a, c) => ({
      x0: Math.min(a.x0, c.x0),
      y0: Math.min(a.y0, c.y0),
      x1: Math.max(a.x1, c.x1),
      y1: Math.max(a.y1, c.y1)
    }));
    const toBox = to
      ? this.boxesFor(to, op.toSpan).reduce((a, c) => ({
          x0: Math.min(a.x0, c.x0),
          y0: Math.min(a.y0, c.y0),
          x1: Math.max(a.x1, c.x1),
          y1: Math.max(a.y1, c.y1)
        }))
      : null;
    const strokes = shapeStrokes(op.shape, box, toBox, this.theme, op.id + this.theme.key).map((pts) => ({
      pts,
      glyph: -1
    }));
    let labelBoxes;
    if (op.label && op.shape === 'arrow') {
      const shaft = strokes[0].pts;
      const mid = Math.floor(shaft.length / 4) * 2;
      const t = this.text({ ...op, text: op.label }, this.emFor('label') * 0.82, { maxW: 260, align: 'center' });
      const shaftLen = Math.hypot(shaft[shaft.length - 2] - shaft[0], shaft[shaft.length - 1] - shaft[1]);
      const below = t.width > shaftLen * 0.95;
      const placed = translateText(
        t,
        shaft[mid] - t.width / 2,
        below ? shaft[mid + 1] + 22 : shaft[mid + 1] - t.height - 14
      );
      strokes.push(...placed.strokes.map((s) => ({ ...s, glyph: s.glyph + 1000 })));
      labelBoxes = placed.boxes;
    }
    const tone = op.shape === 'check' ? 'good' : op.shape === 'cross' || op.shape === 'strike' ? 'bad' : 'accent';
    return this.register({
      id: op.id,
      kind: 'draw',
      op,
      strokes,
      boxes: labelBoxes,
      tone,
      width: this.theme.widths.shape
    });
  }

  addHighlight(op) {
    const target = this.els.get(op.target);
    if (!target) throw new Error('target not on this board: ' + op.target);

    const isText = target.kind === 'write';
    const hl = highlightStrokes(this.boxesFor(target, op.span), isText);
    return this.register({
      id: op.id,
      kind: 'highlight',
      op,
      strokes: hl.strokes.map((pts) => ({ pts, glyph: -1 })),
      tone: 'highlight',
      width: hl.width
    });
  }
}

export function seedOf(s) {
  return hashStr(s);
}
