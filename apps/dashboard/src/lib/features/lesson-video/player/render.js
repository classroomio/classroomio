import { getStroke } from 'perfect-freehand';
import { densify } from './geom.js';
import { W, H } from './layout.js';

const NS = 'http://www.w3.org/2000/svg';
const svgEl = (tag, attrs = {}, parent) => {
  const n = document.createElementNS(NS, tag);
  for (const k in attrs) n.setAttribute(k, attrs[k]);
  if (parent) parent.appendChild(n);
  return n;
};

/** A theme is render parameters only: board, ink, stroke style, jitter, font, pen. Layout rules and timing stay the same. */
export const THEMES = {
  chalk: {
    key: 'chalk',
    name: 'Chalkboard',
    font: 'EMSReadability',
    textScale: 1,
    textJitter: 1.3,
    penSpeed: 1100,
    renderer: 'line',
    wobble: 1.8,
    roughness: 1.5,
    bowing: 1.4,
    multiStroke: true,
    widths: { heading: 5.6, body: 4.6, label: 4, formula: 5, shape: 4.6 },
    colors: {
      ink: '#f3f1e9',
      heading: '#fff6cf',
      accent: '#f5d76e',
      good: '#a6e3a1',
      bad: '#f6a5a5',
      faint: 'rgba(243,241,233,.32)',
      highlight: '#f5d76e'
    },
    hlOpacity: 0.26,
    inkFilter: 'url(#chalk)',
    hlBlend: 'normal'
  },
  tablet: {
    key: 'tablet',
    name: 'Tablet ink',
    font: 'EMSReadabilityItalic',
    textScale: 1,
    textJitter: 0.6,
    penSpeed: 1200,
    renderer: 'freehand',
    wobble: 0.6,
    roughness: 0.45,
    bowing: 0.5,
    multiStroke: false,
    widths: { heading: 6.4, body: 5.2, label: 4.6, formula: 5.8, shape: 5 },
    colors: {
      ink: '#1c1c1e',
      heading: '#1c1c1e',
      accent: '#2f6bdf',
      good: '#1f9d55',
      bad: '#d93f3f',
      faint: '#c9c9cf',
      highlight: '#ffd426'
    },
    hlOpacity: 0.5,
    inkFilter: '',
    hlBlend: 'multiply'
  },
  notebook: {
    key: 'notebook',
    name: 'Sketch notebook',
    font: 'EMSFelix',
    textScale: 1.04,
    textJitter: 1,
    penSpeed: 1000,
    tightNumerals: true,
    renderer: 'line',
    wobble: 1.3,
    roughness: 1.1,
    bowing: 1,
    multiStroke: true,
    widths: { heading: 4.2, body: 3.5, label: 3.1, formula: 3.9, shape: 3.3 },
    colors: {
      ink: '#1e3a8a',
      heading: '#172554',
      accent: '#c2410c',
      good: '#15803d',
      bad: '#b91c1c',
      faint: '#94a3b8',
      highlight: '#fde047'
    },
    hlOpacity: 0.6,
    inkFilter: 'url(#ballpoint)',
    hlBlend: 'multiply'
  }
};

function defs(svg) {
  const d = svgEl('defs', {}, svg);
  d.innerHTML = `
    <filter id="chalk" x="-2%" y="-2%" width="104%" height="104%">
      <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves="2" seed="4" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" xChannelSelector="R" yChannelSelector="G" result="d"/>
      <feTurbulence type="fractalNoise" baseFrequency="1.7" numOctaves="1" seed="9" result="g"/>
      <feColorMatrix in="g" type="matrix" values="0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 0 -2.4 1.75" result="mask"/>
      <feComposite in="d" in2="mask" operator="in"/>
    </filter>
    <filter id="ballpoint" x="-2%" y="-2%" width="104%" height="104%">
      <feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="2" result="n"/>
      <feDisplacementMap in="SourceGraphic" in2="n" scale="0.9" xChannelSelector="R" yChannelSelector="G"/>
    </filter>
    <filter id="slate" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.65" numOctaves="3" seed="7"/>
      <feColorMatrix type="matrix" values="0 0 0 0 1 0 0 0 0 1 0 0 0 0 1 0 0 0 0.09 0"/>
    </filter>
    <filter id="smudge" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="38"/></filter>
    <filter id="paper" x="0" y="0" width="100%" height="100%">
      <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves="2" seed="3"/>
      <feColorMatrix type="matrix" values="0 0 0 0 0.45 0 0 0 0 0.35 0 0 0 0 0.2 0 0 0 0.07 0"/>
    </filter>
    <pattern id="dots" width="40" height="40" patternUnits="userSpaceOnUse"><circle cx="20" cy="20" r="1.7" fill="#d2d2d7"/></pattern>
    <pattern id="rules" width="${W}" height="52" patternUnits="userSpaceOnUse" y="18"><line x1="0" y1="51" x2="${W}" y2="51" stroke="#bcd0ec" stroke-width="1.6"/></pattern>
    <clipPath id="wipe"><rect id="wipe-rect" x="0" y="-2000" width="${W}" height="6000"/></clipPath>`;
}

function background(g, theme) {
  g.innerHTML = '';
  if (theme.key === 'chalk') {
    const grad = svgEl('linearGradient', { id: 'slateGrad', x1: 0, y1: 0, x2: 1, y2: 1 }, g);
    svgEl('stop', { offset: 0, 'stop-color': '#2d4038' }, grad);
    svgEl('stop', { offset: 1, 'stop-color': '#1b2823' }, grad);
    svgEl('rect', { width: W, height: H, fill: 'url(#slateGrad)' }, g);
    for (const [cx, cy, rx, ry, o] of [
      [380, 260, 300, 120, 0.05],
      [1180, 640, 360, 140, 0.045],
      [900, 180, 260, 90, 0.035]
    ]) {
      svgEl('ellipse', { cx, cy, rx, ry, fill: '#fff', opacity: o, filter: 'url(#smudge)' }, g);
    }
    svgEl('rect', { width: W, height: H, filter: 'url(#slate)' }, g);
  } else if (theme.key === 'tablet') {
    svgEl('rect', { width: W, height: H, fill: '#fbfbf9' }, g);
    svgEl('rect', { width: W, height: H, fill: 'url(#dots)' }, g);
  } else {
    svgEl('rect', { width: W, height: H, fill: '#fbf6e8' }, g);
    svgEl('rect', { width: W, height: H, fill: 'url(#rules)' }, g);
    svgEl('line', { x1: 96, y1: 0, x2: 96, y2: H, stroke: '#eaa3a3', 'stroke-width': 2 }, g);
    svgEl('rect', { width: W, height: H, filter: 'url(#paper)' }, g);
    for (let y = 90; y < H; y += 180)
      svgEl('circle', { cx: 42, cy: y, r: 13, fill: '#e9e1cf', stroke: '#d8ccb3', 'stroke-width': 1.5 }, g);
  }
}

function penShape(g, theme) {
  g.innerHTML = '';
  const body = svgEl('g', { transform: 'rotate(-58)' }, g);
  if (theme.key === 'chalk') {
    svgEl('rect', { x: 2, y: -9, width: 96, height: 18, rx: 6, fill: '#f2efe6' }, body);
    svgEl('rect', { x: 2, y: 2, width: 96, height: 7, rx: 3, fill: '#d8d4c8' }, body);
    svgEl('path', { d: 'M0,-6 L6,-9 L6,9 L0,6 Z', fill: '#e6e2d6' }, body);
  } else if (theme.key === 'tablet') {
    svgEl(
      'rect',
      { x: 30, y: -6, width: 250, height: 18, rx: 8, fill: 'rgba(0,0,0,.12)', transform: 'translate(10,14)' },
      body
    );
    svgEl('path', { d: 'M0,0 L30,-8 L30,8 Z', fill: '#c8c8cc' }, body);
    svgEl('path', { d: 'M0,0 L8,-2.2 L8,2.2 Z', fill: '#6b6b70' }, body);
    svgEl(
      'rect',
      { x: 30, y: -9, width: 250, height: 18, rx: 4, fill: '#f7f7f8', stroke: '#d6d6da', 'stroke-width': 1.2 },
      body
    );
    svgEl('rect', { x: 150, y: -9, width: 60, height: 4, fill: '#e3e3e6' }, body);
  } else {
    svgEl('path', { d: 'M0,0 L16,-6 L16,6 Z', fill: '#9aa0a6' }, body);
    svgEl('rect', { x: 16, y: -8, width: 40, height: 16, rx: 3, fill: '#2f3e9e' }, body);
    svgEl(
      'rect',
      { x: 56, y: -7, width: 150, height: 14, rx: 3, fill: '#e8edf7', stroke: '#9fb0d6', 'stroke-width': 1 },
      body
    );
    svgEl('rect', { x: 196, y: -7, width: 16, height: 14, rx: 3, fill: '#2f3e9e' }, body);
  }
}

function eraserShape(g, theme) {
  g.innerHTML = '';
  const fill = theme.key === 'chalk' ? '#8a6a48' : theme.key === 'tablet' ? '#ffffff' : '#f2b8c6';
  svgEl(
    'rect',
    { x: -40, y: -70, width: 80, height: 140, rx: 12, fill, stroke: 'rgba(0,0,0,.25)', 'stroke-width': 2 },
    g
  );
  if (theme.key === 'chalk') svgEl('rect', { x: -40, y: -70, width: 80, height: 40, rx: 10, fill: '#3d3d3d' }, g);
}

function linePath(pts) {
  let d = 'M' + pts[0].toFixed(1) + ' ' + pts[1].toFixed(1);
  for (let i = 2; i < pts.length; i += 2) d += 'L' + pts[i].toFixed(1) + ' ' + pts[i + 1].toFixed(1);
  return d;
}

function outlinePath(outline) {
  if (!outline.length) return '';

  let d = 'M' + outline[0][0].toFixed(1) + ' ' + outline[0][1].toFixed(1);
  for (let i = 1; i < outline.length; i++) d += 'L' + outline[i][0].toFixed(1) + ' ' + outline[i][1].toFixed(1);
  return d + 'Z';
}

function freehandPoints(pts) {
  const dense = densify(pts, 4);
  const out = [];
  for (let i = 0; i < dense.length; i += 2) {
    const i0 = Math.max(0, i - 4),
      i1 = Math.min(dense.length - 2, i + 4);
    const ax = dense[i] - dense[i0],
      ay = dense[i + 1] - dense[i0 + 1],
      bx = dense[i1] - dense[i],
      by = dense[i1 + 1] - dense[i + 1];
    const turn = Math.abs(Math.atan2(ax * by - ay * bx, ax * bx + ay * by)) || 0;
    out.push([dense[i], dense[i + 1], Math.min(0.95, 0.5 + turn * 0.35)]);
  }
  return out;
}

function freehandOpts(width, last) {
  return {
    size: width * 1.45,
    thinning: 0.5,
    smoothing: 0.55,
    streamline: 0.3,
    simulatePressure: false,
    last,
    start: { taper: 0, cap: true },
    end: { taper: 0, cap: true }
  };
}

function pointAt(pts, cum, len) {
  for (let i = 1; i < cum.length; i++) {
    if (cum[i] >= len) {
      const seg = cum[i] - cum[i - 1] || 1;
      const t = (len - cum[i - 1]) / seg;
      return [
        pts[(i - 1) * 2] + (pts[i * 2] - pts[(i - 1) * 2]) * t,
        pts[(i - 1) * 2 + 1] + (pts[i * 2 + 1] - pts[(i - 1) * 2 + 1]) * t
      ];
    }
  }
  return [pts[pts.length - 2], pts[pts.length - 1]];
}

function cumulative(pts) {
  const cum = [0];
  for (let i = 2; i < pts.length; i += 2)
    cum.push(cum[cum.length - 1] + Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]));
  return cum;
}

/** SVG board: one <g id="scene-…"> per scene and one <g id="el-…"> per element, so the board stays addressable. */
export class Board {
  constructor(svg) {
    this.svg = svg;
    svg.setAttribute('viewBox', '0 0 ' + W + ' ' + H);
    defs(svg);
    this.bg = svgEl('g', { id: 'board-bg' }, svg);
    this.scenesG = svgEl('g', { id: 'scenes' }, svg);
    this.eraser = svgEl('g', { id: 'eraser', style: 'display:none', 'pointer-events': 'none' }, svg);
    this.pen = svgEl('g', { id: 'pen', style: 'display:none', 'pointer-events': 'none' }, svg);
    this.penInner = svgEl('g', {}, this.pen);
    this.sceneNodes = new Map();
  }

  setTheme(theme) {
    this.theme = theme;
    background(this.bg, theme);
    penShape(this.penInner, theme);
    eraserShape(this.eraser, theme);
    this.scenesG.innerHTML = '';
    this.sceneNodes.clear();
  }

  sceneNode(scene) {
    let n = this.sceneNodes.get(scene.idx);
    if (n) return n;

    const g = svgEl(
      'g',
      { id: 'scene-' + scene.id, class: 'scene', 'data-layout': scene.layout, style: 'display:none' },
      this.scenesG
    );
    const cam = svgEl('g', { class: 'cam' }, g);
    const hl = svgEl('g', { class: 'hl-layer', style: 'mix-blend-mode:' + this.theme.hlBlend }, cam);
    const ink = svgEl('g', { class: 'ink-layer' }, cam);
    if (this.theme.inkFilter) ink.setAttribute('filter', this.theme.inkFilter);
    n = { g, cam, hl, ink, shown: false, camY: 0, wiping: false };
    this.sceneNodes.set(scene.idx, n);
    return n;
  }

  /** Create DOM for an element; paths start hidden and are revealed by setProgress. */
  mount(scene, el) {
    const node = this.sceneNode(scene);
    const theme = this.theme;
    const layer = el.kind === 'highlight' ? node.hl : node.ink;
    const g = svgEl(
      'g',
      { id: 'el-' + el.id, class: 'el kind-' + el.kind, 'data-id': el.id, style: 'display:none' },
      layer
    );
    const color = el.kind === 'highlight' ? theme.colors.highlight : theme.colors[el.tone] || theme.colors.ink;
    const width =
      el.kind === 'highlight' ? el.width : el.width * (el.role === 'heading' && scene.layout === 'title' ? 1.15 : 1);
    if (el.kind !== 'highlight' && el.kind !== 'chrome') {
      const b = el.bbox;
      svgEl(
        'rect',
        { class: 'hit', x: b.x0 - 10, y: b.y0 - 10, width: b.x1 - b.x0 + 20, height: b.y1 - b.y0 + 20, rx: 10 },
        g
      );
    }
    el.dom = g;
    el.paths = el.strokes.map((s) => {
      s.cum = cumulative(s.pts);
      s.p = -1;
      if (theme.renderer === 'freehand' && el.kind !== 'highlight') {
        if (s.len < 10) {
          const r = width * 0.8,
            cx = s.pts[0],
            cy = s.pts[1];
          s.fh = [
            [cx, cy, 0.5],
            [cx, cy, 0.5]
          ];
          s.full =
            'M' +
            (cx - r) +
            ' ' +
            cy +
            'a' +
            r +
            ' ' +
            r +
            ' 0 1 0 ' +
            2 * r +
            ' 0a' +
            r +
            ' ' +
            r +
            ' 0 1 0 ' +
            -2 * r +
            ' 0Z';
          s.dot = true;
        } else {
          s.fh = freehandPoints(s.pts);
          s.full = outlinePath(getStroke(s.fh, freehandOpts(width, true)));
        }
        return svgEl('path', { d: '', fill: color, 'data-mode': 'fh' }, g);
      }
      return svgEl(
        'path',
        {
          d: linePath(s.pts),
          fill: 'none',
          stroke: color,
          'stroke-width': width,
          'stroke-linecap': el.kind === 'highlight' && theme.key !== 'chalk' ? 'butt' : 'round',
          'stroke-linejoin': 'round',
          'stroke-dasharray': s.len + ' ' + (s.len + 20),
          'stroke-dashoffset': s.len,
          opacity: el.kind === 'highlight' ? theme.hlOpacity : 1
        },
        g
      );
    });
    el.width2 = width;
    el.f = -1;
  }

  /** Reveal an element to fraction f of its pen path. Returns the pen tip while the pen is on this element. */
  setProgress(el, f) {
    if (!el.dom) return null;

    const visible = f > 0;
    if (el.f < 0 || el.f > 0 !== visible) el.dom.style.display = visible ? '' : 'none';
    if (f === el.f) return null;

    el.f = f;
    if (!visible) {
      el.strokes.forEach((s) => {
        s.p = -1;
      });
      return null;
    }

    const tn = f * el.natural;
    let tip = null;
    el.strokes.forEach((s, i) => {
      const p = tn >= s.t1 ? 1 : tn <= s.t0 ? 0 : (tn - s.t0) / (s.t1 - s.t0);
      if (p > 0 && p < 1) tip = pointAt(s.pts, s.cum, s.len * p);
      if (p === s.p) return;

      s.p = p;
      const path = el.paths[i];
      if (path.dataset.mode === 'fh') {
        if (p >= 1 || (s.dot && p > 0)) path.setAttribute('d', s.full);
        else if (p <= 0) path.setAttribute('d', '');
        else {
          const n = Math.max(2, Math.ceil(s.fh.length * p));
          path.setAttribute('d', outlinePath(getStroke(s.fh.slice(0, n), freehandOpts(el.width2, false))));
        }
      } else {
        path.setAttribute('stroke-dashoffset', s.len * (1 - p));
        path.style.visibility = p <= 0 ? 'hidden' : '';
      }
    });
    if (!tip && f < 1) {
      for (let i = 1; i < el.strokes.length; i++) {
        const a = el.strokes[i - 1],
          b = el.strokes[i];
        if (tn > a.t1 && tn < b.t0) {
          const k = (tn - a.t1) / (b.t0 - a.t1);
          tip = [
            a.pts[a.pts.length - 2] + (b.pts[0] - a.pts[a.pts.length - 2]) * k,
            a.pts[a.pts.length - 1] + (b.pts[1] - a.pts[a.pts.length - 1]) * k,
            true
          ];
          break;
        }
      }
      if (!tip && tn <= el.strokes[0].t0) tip = [el.strokes[0].pts[0], el.strokes[0].pts[1], true];
    }
    return tip;
  }

  showScene(scene, on) {
    const n = this.sceneNode(scene);
    if (n.shown === on) return;

    n.shown = on;
    n.g.style.display = on ? '' : 'none';
  }

  setCamera(scene, y) {
    const n = this.sceneNode(scene);
    if (Math.abs(n.camY - y) < 0.2) return;

    n.camY = y;
    n.cam.setAttribute('transform', 'translate(0,' + (-y).toFixed(1) + ')');
  }

  setWipe(scene, x) {
    const n = scene ? this.sceneNode(scene) : null;
    if (x == null) {
      for (const node of this.sceneNodes.values())
        if (node.wiping) {
          node.g.removeAttribute('clip-path');
          node.wiping = false;
        }
      this.eraser.style.display = 'none';
      return;
    }
    if (!n.wiping) {
      n.g.setAttribute('clip-path', 'url(#wipe)');
      n.wiping = true;
    }
    this.svg.querySelector('#wipe-rect').setAttribute('x', x);
    this.eraser.style.display = '';
    this.eraser.setAttribute(
      'transform',
      'translate(' + (x - 10) + ',' + (H / 2 + Math.sin(x / 90) * 260) + ') rotate(' + Math.sin(x / 60) * 8 + ')'
    );
  }

  setPen(pos, camY) {
    if (!pos) {
      this.pen.style.display = 'none';
      return;
    }

    this.pen.style.display = '';
    const lift = pos[2] ? -8 : 0;
    this.pen.setAttribute(
      'transform',
      'translate(' + pos[0].toFixed(1) + ',' + (pos[1] - camY + lift).toFixed(1) + ')'
    );
  }
}
