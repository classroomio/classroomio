import { ICON_NAMES } from './shapes.js';

export const LAYOUTS = ['title', 'bullets', 'compare', 'flow', 'definition', 'formula', 'diagram'];
export const ROLES = ['heading', 'body', 'label', 'formula'];
export const SHAPES = ['box', 'circle', 'arrow', 'underline', 'bracket', 'check', 'cross', 'strike'];
const VISUAL = new Set(['write', 'draw', 'sketch', 'highlight']);
const WIPE = 0.6;

const norm = (w) => w.toLowerCase().replace(/[^a-z0-9$%]/g, '');

export function wordsOf(text) {
  return [...text.matchAll(/[A-Za-z0-9$%'’.]+/g)]
    .map((m) => {
      const w = m[0].replace(/\.+$/, '');
      return { w, cs: m.index, ce: m.index + w.length };
    })
    .filter((x) => x.w.length);
}

/** Estimated word timings for engines that give no timestamps up front (browser speech). */
export function estimateWords(text, rate = 1) {
  const words = wordsOf(text);
  let t = 0.12;
  for (const w of words) {
    const d = (w.w.length * 0.058 + 0.1) / rate;
    w.t0 = t;
    w.t1 = t + d;
    t += d;
    const after = text.slice(w.ce, w.ce + 2);
    if (/^[,;]/.test(after)) t += 0.2 / rate;
    else if (/^[.?!:]/.test(after)) t += 0.38 / rate;
  }
  return { words, dur: t + 0.15 };
}

export function timedWords(text, segWords) {
  return segWords.map(([cs, ce, t0, t1]) => ({ w: text.slice(cs, ce), cs, ce, t0, t1 }));
}

/**
 * Incremental script model: validates each JSONL line as it arrives and folds it into scenes and beats.
 * A beat is one narration segment (say) plus the visual ops that follow it.
 */
export class ScriptModel {
  constructor() {
    this.lines = [];
    this.scenes = [];
    this.beats = [];
    this.ids = new Map();
    this.meta = null;
    this.done = false;
    this.autoN = 0;
  }

  get scene() {
    return this.scenes.at(-1);
  }

  get beat() {
    return this.beats.at(-1);
  }

  newScene(obj, lineIdx) {
    const scene = {
      idx: this.scenes.length,
      id: obj.id || 's' + (this.scenes.length + 1),
      layout: obj.layout,
      kind: obj.kind,
      n: obj.n,
      in: obj.in,
      out: obj.out,
      ops: [],
      firstBeat: this.beats.length
    };
    this.scenes.push(scene);
    this.closeBeat();
    this.beats.push({ i: this.beats.length, kind: 'scene', scene, ops: [], lineIdx, closed: false, ready: false });
    return scene;
  }

  closeBeat() {
    const b = this.beat;
    if (b && !b.closed) b.closed = true;
  }

  /** Validate and apply one raw line. Returns { status: 'ok'|'warn'|'rejected', msg, obj }. */
  ingest(raw) {
    const entry = { raw, idx: this.lines.length, status: 'ok', msg: '' };
    this.lines.push(entry);
    let obj;
    try {
      obj = JSON.parse(raw);
    } catch {
      return this.reject(entry, 'invalid JSON (line skipped)');
    }
    if (obj && typeof obj.t !== 'string' && typeof obj.draw === 'string') {
      obj.t = 'draw';
      obj.shape = obj.shape || obj.draw;
    }
    if (!obj || typeof obj.t !== 'string') return this.reject(entry, 'missing "t"');

    if (obj.t === 'draw' && !obj.target && obj.from) obj.target = obj.from;

    entry.obj = obj;
    const warn = (m) => {
      entry.status = 'warn';
      entry.msg = m;
    };
    switch (obj.t) {
      case 'meta':
        this.meta = obj;
        return entry;
      case 'scene': {
        if (!LAYOUTS.includes(obj.layout)) {
          warn('unknown layout "' + obj.layout + '", using bullets');
          obj.layout = 'bullets';
        }
        this.newScene(obj, entry.idx);
        entry.beat = this.beat.i;
        return entry;
      }
      case 'clear': {
        const prev = this.scene;
        this.newScene(
          { id: (prev?.id || 's') + '+', layout: prev?.layout || 'bullets', kind: prev?.kind, n: prev?.n },
          entry.idx
        );
        entry.beat = this.beat.i;
        return entry;
      }
      case 'say': {
        if (typeof obj.text !== 'string' || !obj.text.trim()) return this.reject(entry, 'say without text');

        if (!this.scene) {
          this.newScene({ layout: 'bullets' }, entry.idx);
          warn('say before any scene: opened a bullets scene');
        }
        this.closeBeat();
        this.beats.push({
          i: this.beats.length,
          kind: 'say',
          scene: this.scene,
          text: obj.text,
          ops: [],
          lineIdx: entry.idx,
          closed: false,
          ready: false
        });
        entry.beat = this.beat.i;
        return entry;
      }
      case 'end':
        this.closeBeat();
        this.done = true;
        return entry;
      default:
        if (!VISUAL.has(obj.t)) return this.reject(entry, 'unknown op "' + obj.t + '"');
    }

    if (!this.scene) {
      this.newScene({ layout: 'bullets' }, entry.idx);
      warn('op before any scene: opened a bullets scene');
    }
    const scene = this.scene;
    if (!obj.id) obj.id = '_' + obj.t[0] + ++this.autoN;
    if (this.ids.has(obj.id)) return this.reject(entry, 'duplicate id ' + obj.id);

    const local = (id) => this.ids.get(id)?.scene === scene.idx;
    if (obj.t === 'write') {
      if (typeof obj.text !== 'string' || !obj.text.trim()) return this.reject(entry, 'write without text');

      if (!ROLES.includes(obj.role)) {
        if (obj.role) warn('unknown role "' + obj.role + '", using body');
        obj.role = 'body';
      }
      if (obj.near && !local(obj.near)) return this.reject(entry, 'near "' + obj.near + '" is not on this board');
    }
    if (obj.t === 'draw') {
      if (!SHAPES.includes(obj.shape)) return this.reject(entry, 'unknown shape "' + obj.shape + '"');
      if (!local(obj.target)) return this.reject(entry, 'target "' + obj.target + '" is not on this board');
      if (obj.to && !local(obj.to)) return this.reject(entry, 'to "' + obj.to + '" is not on this board');
    }
    if (obj.t === 'highlight' && !local(obj.target))
      return this.reject(entry, 'target "' + obj.target + '" is not on this board');
    if (obj.t === 'sketch' && !ICON_NAMES.includes(obj.icon)) warn('unknown icon "' + obj.icon + '", drew a note card');

    const beat = this.beat;
    if (
      obj.at &&
      beat.kind === 'say' &&
      !wordsOf(beat.text).some((w) => norm(w.w).startsWith(norm(obj.at.split(' ')[0])))
    ) {
      warn('"at":"' + obj.at + '" not in narration, timed automatically');
    }
    this.ids.set(obj.id, { scene: scene.idx, t: obj.t });
    scene.ops.push(obj);
    beat.ops.push(obj);
    obj._line = entry.idx;
    obj._beat = beat.i;
    entry.beat = beat.i;
    return entry;
  }

  reject(entry, msg) {
    entry.status = 'rejected';
    entry.msg = msg;
    return entry;
  }

  /** Undo a line the layout engine could not place (keeps model and board consistent). */
  dropOp(obj, msg) {
    const entry = this.lines[obj._line];
    entry.status = 'rejected';
    entry.msg = msg;
    const scene = this.scenes.find((s) => s.ops.includes(obj));
    if (scene) scene.ops.splice(scene.ops.indexOf(obj), 1);
    const beat = this.beats[obj._beat];
    if (beat) beat.ops.splice(beat.ops.indexOf(obj), 1);
    this.ids.delete(obj.id);
  }
}

function findAnchor(words, at, from) {
  if (!at) return -1;

  const key = norm(at.split(' ')[0]);
  if (!key) return -1;

  const match = (w) => (key.length <= 2 ? norm(w.w) === key : norm(w.w).startsWith(key));
  for (let i = from; i < words.length; i++) if (match(words[i])) return i;
  for (let i = 0; i < from; i++) if (match(words[i])) return i;
  return -1;
}

/**
 * Place each op of a beat on the narration clock. Ops start on their anchor word; un-anchored ops are spread
 * between anchors. One pen: an op never starts before the previous one finishes. Pen speed flexes so drawing
 * fills the narration instead of racing ahead or lagging behind. While a beat is already playing and new ops
 * stream in, items that have started keep their timing and new ones start no earlier than the playhead.
 */
export function scheduleBeat(beat, elementsById, narration, isFirstScene, keepBefore = -1) {
  const items = [];
  if (beat.kind === 'scene') {
    let t = isFirstScene ? 0.05 : WIPE;
    for (const el of beat.chrome || []) {
      items.push({ el, s: t, e: t + Math.min(0.7, el.natural) });
      t += 0.7;
    }
    for (const op of beat.ops) {
      const el = elementsById.get(op.id);
      if (!el) continue;

      items.push({ el, s: t, e: t + el.natural });
      t += el.natural + 0.1;
    }
    beat.items = items;
    beat.words = [];
    beat.narrDur = 0;
    beat.dur = Math.max(isFirstScene ? 0.1 : WIPE + 0.1, t);
    return beat;
  }

  const { words, dur } = narration;
  beat.words = words;
  beat.narrDur = dur;
  const ops = beat.ops.map((op) => ({ op, el: elementsById.get(op.id) })).filter((x) => x.el);
  let from = 0;
  const anchors = ops.map(({ op }) => {
    const wi = findAnchor(words, op.at, from);
    if (wi < 0) return null;

    from = wi + 1;
    return words[wi].t0;
  });
  const speechStart = words[0]?.t0 ?? 0.1;
  const speechEnd = words.at(-1)?.t1 ?? dur;
  for (let i = 0; i < ops.length; i++) {
    if (anchors[i] != null) continue;

    let j = i;
    while (j < ops.length && anchors[j] == null) j++;
    const lo = i === 0 ? speechStart : anchors[i - 1];
    const hi = j < ops.length ? anchors[j] : speechEnd - 0.4;
    const span = j - i + (i === 0 ? 0 : 1);
    for (let k = i; k < j; k++) anchors[k] = lo + ((hi - lo) * (k - i + (i === 0 ? 0 : 1))) / Math.max(1, span);
    i = j - 1;
  }
  const kept = new Map(
    (beat.items || []).filter((it) => keepBefore >= 0 && it.s <= keepBefore).map((it) => [it.el, it])
  );
  let penFree = Math.max(0, keepBefore);
  for (let i = 0; i < ops.length; i++) {
    const { el } = ops[i];
    const old = kept.get(el);
    if (old) {
      items.push(old);
      penFree = Math.max(penFree, old.e + 0.06);
      continue;
    }
    const want = anchors[i];
    const next = i + 1 < ops.length ? Math.max(anchors[i + 1], want + 0.3) : Math.max(speechEnd, want + 0.6);
    const s = Math.max(want, penFree);
    const windowLen = next - s - 0.08;
    const d = Math.min(Math.max(windowLen, el.natural / 2.4), el.natural * 1.7);
    items.push({ el, s, e: s + Math.max(0.2, d), anchor: want, late: s - want });
    penFree = s + Math.max(0.2, d) + 0.06;
  }
  beat.items = items;
  beat.dur = Math.max(dur + 0.2, penFree + 0.25);
  return beat;
}
