import { runProgram, sameTotal } from '@cio/course-builder';
import {
  checkPageTheme,
  compileHtmlPage,
  type TPageData,
  type TPageDataOf,
  type TPageHeights,
  type TPageKind,
  type TPageThemeReport,
  type TPracticeRound,
  PAGE_KINDS
} from '@cio/core/services/course-builder/html-pages';
import {
  PAGE_FIXTURES,
  pageHeightFixtures,
  type TFixtureName
} from '@cio/core/services/course-builder/html-page-fixtures';
import { HTML_PAGE_CONTENT_SECURITY_POLICY, HTML_PAGE_SANDBOX } from '@cio/core/utils/html-content';
import type { BrowserContext, Frame, Page } from 'playwright-core';

/**
 * Runs a function in a fresh browser context; the managed renderer's `withContext`, which closes the context and
 * rejects once `signal` aborts.
 */
export type OpenBrowserContext = <T>(
  run: (context: BrowserContext) => Promise<T>,
  options?: { signal?: AbortSignal }
) => Promise<T>;

const ORIGIN = 'https://page-harness.invalid';
const READY_MS = 3_000;
const STEP_MS = 1_500;
const FRAME_HEIGHT = 900;
const MIN_TARGET_PX = 24;
const MIN_CONTRAST = 4.5;
/** Non-text contrast of a field's or switch button's edge against the colour around it (WCAG 1.4.11). */
const MIN_EDGE_CONTRAST = 3;
/** Narrower, a long text wraps a word or two a line: the layout should stack instead. */
const MIN_TEXT_COLUMN_PX = 120;
/** How far a drawn bar may be from its value's share of the largest, as a share of the track. */
const BAR_TOLERANCE = 0.04;
const MAX_PROBLEMS = 20;

type Mode = 'pointer' | 'keyboard';

interface Run {
  name: TFixtureName;
  width: number;
  mode: Mode;
  layout?: boolean;
  contrast?: boolean;
  /** With prefers-reduced-motion: reduce. */
  still?: boolean;
}

/** Each fixture of every kind at the widths and with the input that matter for it. */
const RUNS: Run[] = [
  { name: 'small', width: 1024, mode: 'pointer', layout: true, contrast: true },
  { name: 'small', width: 360, mode: 'keyboard' },
  { name: 'large', width: 320, mode: 'pointer', layout: true, contrast: true },
  { name: 'large', width: 768, mode: 'pointer', layout: true },
  { name: 'rtl', width: 360, mode: 'pointer', layout: true },
  { name: 'hostile', width: 360, mode: 'pointer' },
  { name: 'small', width: 768, mode: 'keyboard', still: true }
];

/** Each page of a test-set lesson at phone, tablet and desktop widths, right-to-left and with reduced motion. */
const LESSON_RUNS: Run[] = [
  { name: 'small', width: 1024, mode: 'pointer', layout: true, contrast: true },
  { name: 'small', width: 768, mode: 'pointer', layout: true },
  { name: 'small', width: 360, mode: 'keyboard' },
  { name: 'large', width: 320, mode: 'pointer', layout: true, contrast: true },
  { name: 'rtl', width: 360, mode: 'pointer', layout: true },
  { name: 'small', width: 768, mode: 'keyboard', still: true }
];

/** The hooks of each kind a keyboard user reaches, each needing a visible focus style. */
const FOCUS_HOOKS: Record<TPageKind, string[]> = {
  practice: ['[data-term]', '[data-meaning]', '[data-move]', '[data-action]'],
  recap: ['[data-action="next"]'],
  reference: ['[data-filter]', '[data-procedure] > summary'],
  map: ['button[data-node]'],
  dashboard: ['[data-measure]', '[data-group]'],
  tryit: ['[data-choice]', '[data-case]'],
  challenge: ['[data-field]', '[data-show]', '[data-action]'],
  parts: ['[data-part]', '[data-action]']
};

interface KitLook {
  moving: number;
  picked: string | null;
  at: string | null;
  outcome: { shows: string | null; silent: boolean; text: string | null; live: string | null } | null;
  choices: Array<{ id: string; pressed: string | null }>;
  cases: Array<{ id: string; current: string | null }>;
  fields: Array<{ id: string; value: number }>;
  total: { value: number; text: string | null; live: string | null } | null;
  rows: Array<{ id: string; value: number | null; text: string | null; share: number | null }>;
  goals: Array<{ id: string; reached: string | null; text: string | null }>;
  progress: string | null;
  parts: Array<{ id: string; current: string | null; path: string | null }>;
  card: { shows: string | null; after: string | null; beside: boolean } | null;
}

/** The hues, 0 to 360, of an element's border and fill where they are coloured; grey, white and clear ones are left out. */
type Tone = number[];

interface Look {
  state: string | null;
  round: string | null;
  terms: Array<{ id: string; paired: string | null; correct: string | null; text: string; mark: string; tone: Tone }>;
  meanings: Array<{ id: string; text: string; mark: string }>;
  steps: Array<{ id: string; correct: string | null; moves: number; tone: Tone }>;
  actions: Record<string, boolean>;
  result: { correct: string | null; total: string | null; live: string | null } | null;
  slide: string | null;
  counter: string | null;
  entries: { total: number; visible: string[] };
  empty: boolean;
  detail: { node: string | null; text: string; after: string | null; beside: boolean } | null;
  nodes: Array<{ id: string; pressed: string | null }>;
  procedures: Array<{ id: string | null; open: boolean; stepsShown: boolean }>;
  more: Array<string | null>;
  sections: Array<{ id: string | null; expanded: string | null }>;
  fits: boolean;
  groups: Array<{ id: string; pressed: string | null }>;
  measures: Array<{ id: string; pressed: string | null }>;
  figures: Array<{ text: string; value: string | null; expected: number | null; drawn: number | null }>;
  text: string;
  pseudo: string;
  order: string[];
  dir: string;
  lang: string;
  layout: string[];
  contrast: string[];
  injected: string[];
  errors: string[];
}

/**
 * What the page shows and how its hooks stand, read inside the page's frame. A plain script so no compiler helper can
 * leak into it; `opts` says which costly checks to run.
 */
const LOOK = String.raw`(opts) => {
  for (const animation of document.getAnimations()) if (animation.effect && animation.effect.getTiming().iterations !== Infinity) animation.finish();
  const visible = (el) => {
    if (!el || !el.isConnected) return false;
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) return false;
    if (parseFloat(getComputedStyle(el).fontSize) < 6) return false;
    return el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: true });
  };
  const attr = (el, name) => el.getAttribute(name);
  const markOf = (el) =>
    ['::before', '::after', '::marker']
      .map((part) => getComputedStyle(el, part).content.replace(/^["']|["']$/g, ''))
      .filter((content) => content && content !== 'none' && content !== 'normal')
      .join(' ');
  const toneOf = (el) => {
    const style = getComputedStyle(el);
    const hues = [];
    for (const value of [style.borderTopColor, style.backgroundColor]) {
      const m = value.match(/rgba?\(([^)]+)\)/);
      const p = m ? m[1].split(/[\s,\/]+/).filter(Boolean).map(Number) : null;
      if (!p || (p.length > 3 && p[3] < 0.1)) continue;
      const max = Math.max(p[0], p[1], p[2]), min = Math.min(p[0], p[1], p[2]);
      if (max - min < 24) continue;
      const hue = max === p[0] ? ((p[1] - p[2]) / (max - min)) % 6 : max === p[1] ? (p[2] - p[0]) / (max - min) + 2 : (p[0] - p[1]) / (max - min) + 4;
      hues.push((hue * 60 + 360) % 360);
    }
    return hues;
  };
  /** The page's text as a reader sees it: text nodes of visible elements only, never hidden ones. */
  const shownText = (root) => {
    const parts = [];
    const walk = (parent) => {
      for (const child of parent.childNodes) {
        if (child.nodeType === 3) parts.push(child.textContent || '');
        else if (child.nodeType === 1 && child !== root && visible(child)) walk(child);
      }
    };
    walk(root);
    return parts.join(' ');
  };
  const root = document.querySelector('[data-page]');
  const hooks = '[data-term],[data-meaning],[data-move],[data-action],button[data-node],[data-measure],[data-group],[data-filter],[data-procedure] > summary,[data-choice],[data-case],[data-field],[data-show],[data-part]';
  const textOf = (el) => (el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 40);
  const withText = [...document.body.querySelectorAll('*')].filter(
    (el) => visible(el) && [...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())
  );
  const layout = [];
  const contrast = [];
  const kinds = {};
  const once = (list, kind, text) => {
    if (kind in kinds) return;
    kinds[kind] = true;
    list.push(text);
  };
  if (opts.layout) {
    if (document.documentElement.scrollWidth > window.innerWidth + 1) {
      layout.push('the page scrolls sideways (' + document.documentElement.scrollWidth + ' px of content in ' + window.innerWidth + ' px)');
    }
    for (const el of document.body.querySelectorAll('*')) {
      if (!visible(el)) continue;
      const style = getComputedStyle(el);
      const clips = style.overflowX !== 'visible' || style.overflowY !== 'visible';
      if (clips && el.textContent.trim() && (el.scrollWidth > el.clientWidth + 1 || el.scrollHeight > el.clientHeight + 1)) {
        once(layout, 'clipped', 'text is clipped or scrolls inside "' + textOf(el) + '" (overflow ' + style.overflowX + '/' + style.overflowY + '); let it wrap and grow');
      }
    }
    for (const el of withText) {
      const rect = el.getBoundingClientRect();
      if (rect.left < -1 || rect.right > window.innerWidth + 1) once(layout, 'edge', '"' + textOf(el) + '" runs past the edge of the page');
      if (rect.width < opts.minColumn && el.textContent.trim().length > 60) {
        once(layout, 'narrow', '"' + textOf(el) + '" wraps in a column only ' + Math.round(rect.width) + ' px wide; keep every text at least ' + opts.minColumn + ' px wide (stack items in one column on narrow screens)');
      }
    }
    const targets = [...document.querySelectorAll(hooks)].filter(visible);
    for (const el of targets) {
      const rect = el.getBoundingClientRect();
      if (rect.width < opts.minTarget - 0.5 || rect.height < opts.minTarget - 0.5) {
        once(layout, 'small:' + rect.width + 'x' + rect.height, 'a button (' + (textOf(el) || el.outerHTML.slice(0, 60)) + ') is ' + Math.round(rect.width) + 'x' + Math.round(rect.height) + ' px; it must be at least ' + opts.minTarget + 'x' + opts.minTarget);
      }
    }
    for (let i = 0; i < targets.length; i++) {
      for (let j = i + 1; j < targets.length; j++) {
        const a = targets[i], b = targets[j];
        if (a.contains(b) || b.contains(a)) continue;
        const ra = a.getBoundingClientRect(), rb = b.getBoundingClientRect();
        const w = Math.min(ra.right, rb.right) - Math.max(ra.left, rb.left);
        const h = Math.min(ra.bottom, rb.bottom) - Math.max(ra.top, rb.top);
        if (w > 2 && h > 2) once(layout, 'overlap', 'two buttons overlap ("' + textOf(a) + '" and "' + textOf(b) + '")');
      }
    }
  }
  if (opts.contrast) {
    const parse = (value) => {
      const m = value.match(/rgba?\(([^)]+)\)/);
      if (!m) return null;
      const p = m[1].split(/[\s,\/]+/).filter(Boolean).map(Number);
      return [p[0], p[1], p[2], p.length > 3 ? p[3] : 1];
    };
    const over = (top, bottom) => [0, 1, 2].map((k) => top[k] * top[3] + bottom[k] * (1 - top[3])).concat(1);
    const lum = (c) => {
      const f = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); };
      return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]);
    };
    for (const el of withText) {
      const layers = [];
      let image = false;
      for (let node = el; node && node.nodeType === 1; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.backgroundImage !== 'none') { image = true; break; }
        const colour = parse(style.backgroundColor);
        if (colour && colour[3] > 0) layers.push(colour);
        if (colour && colour[3] >= 1) break;
      }
      if (image) {
        contrast.push('"' + textOf(el) + '" sits on a background image or gradient; put text on a solid colour');
        continue;
      }
      let back = [255, 255, 255, 1];
      for (let k = layers.length - 1; k >= 0; k--) back = over(layers[k], back);
      const fg = parse(getComputedStyle(el).color);
      if (!fg) continue;
      let opacity = 1;
      for (let node = el; node && node.nodeType === 1; node = node.parentElement) opacity *= Number(getComputedStyle(node).opacity);
      const front = over([fg[0], fg[1], fg[2], fg[3] * opacity], back);
      const a = lum(front), b = lum(back);
      const ratio = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (ratio < opts.minContrast) {
        contrast.push('"' + textOf(el) + '" has contrast ' + ratio.toFixed(2) + ':1 (' + getComputedStyle(el).color + ' on rgb(' + back.slice(0, 3).map(Math.round).join(', ') + ')); it must be at least ' + opts.minContrast + ':1');
      }
    }
    const behind = (start) => {
      const layers = [];
      for (let node = start; node && node.nodeType === 1; node = node.parentElement) {
        const colour = parse(getComputedStyle(node).backgroundColor);
        if (colour && colour[3] > 0) layers.push(colour);
        if (colour && colour[3] >= 1) break;
      }
      let back = [255, 255, 255, 1];
      for (let k = layers.length - 1; k >= 0; k--) back = over(layers[k], back);
      return back;
    };
    const versus = (x, y) => (Math.max(lum(x), lum(y)) + 0.05) / (Math.min(lum(x), lum(y)) + 0.05);
    const fields = [...document.querySelectorAll('input:not([type=range]):not([type=checkbox]), [data-measure][aria-pressed="false"], [data-group][aria-pressed="false"], [data-choice][aria-pressed="false"]')].filter(visible);
    for (const el of fields) {
      const style = getComputedStyle(el);
      const around = behind(el.parentElement);
      const sides = ['Top', 'Right', 'Bottom', 'Left'];
      const width = Math.min(...sides.map((side) => parseFloat(style['border' + side + 'Width']) || 0));
      const shown = sides.every((side) => style['border' + side + 'Style'] !== 'none' && style['border' + side + 'Style'] !== 'hidden');
      const border = parse(style.borderTopColor);
      const edge = width >= 1 && shown && border ? versus(over(border, around), around) : 1;
      const fill = versus(behind(el), around);
      if (Math.max(edge, fill) < opts.minEdge) {
        const name = el.matches('input') ? (el.matches('[data-field]') ? 'a number field' : 'the filter field') : 'an unselected switch button ("' + textOf(el) + '")';
        once(contrast, 'edge:' + (el.matches('input') ? 'input' : 'switch'), name + ' has an edge of only ' + Math.max(edge, fill).toFixed(2) + ':1 against the colour around it; give it a border or fill of at least ' + opts.minEdge + ':1');
      }
    }
  }
  const pseudo = [];
  for (const el of document.body.querySelectorAll('*')) {
    for (const part of ['::before', '::after', '::marker']) {
      const content = getComputedStyle(el, part).content;
      if (content && content !== 'none' && content !== 'normal') pseudo.push(content);
    }
    const marker = getComputedStyle(el).listStyleType;
    if (getComputedStyle(el).display === 'list-item' && /^["']/.test(marker)) pseudo.push(marker);
  }
  const order = [];
  const rtl = document.documentElement.getAttribute('dir') === 'rtl';
  for (const list of document.querySelectorAll('.cio-steps, .cio-col, .cio-list, .cio-steplist, .cio-entries, .cio-nodes, .cio-figures, .cio-chips, .cio-switch, .cio-sections, .cio-choices, .cio-cases, .cio-terms, .cio-goal-list, .cio-branch')) {
    const items = [...list.children].filter(visible);
    for (let k = 1; k < items.length; k++) {
      const a = items[k - 1].getBoundingClientRect();
      const b = items[k].getBoundingClientRect();
      const above = b.bottom <= a.top + 1;
      const level = b.top < a.bottom - 1 && a.top < b.bottom - 1;
      const before = level && (rtl ? b.left >= a.right - 1 : b.right <= a.left + 1);
      if (above || before) {
        once(order, 'order:' + list.className, 'the items of .' + String(list.className).split(' ')[0] + ' are shown out of their order (item ' + (k + 1) + ' comes before item ' + k + ' on screen)');
      }
    }
  }
  const injected = [];
  if (document.querySelector('[onerror],[onload],img[src="x"],a[href]')) injected.push('an element was created from data text');
  for (const script of document.querySelectorAll('script:not(#page-data)')) {
    if (/alert\(/.test(script.textContent || '')) injected.push('a script element was created from data text');
  }
  return {
    state: root && attr(root, 'data-state'),
    round: root && attr(root, 'data-round'),
    terms: [...document.querySelectorAll('[data-term]')].filter(visible).map((el) => ({ id: attr(el, 'data-term'), paired: attr(el, 'data-paired'), correct: attr(el, 'data-correct'), text: el.innerText, mark: markOf(el), tone: toneOf(el) })),
    meanings: [...document.querySelectorAll('[data-meaning]')].filter(visible).map((el) => ({ id: attr(el, 'data-meaning'), text: el.innerText, mark: markOf(el) })),
    steps: [...document.querySelectorAll('[data-step]')].filter(visible).map((el) => ({
      id: attr(el, 'data-step'),
      correct: attr(el, 'data-correct'),
      tone: toneOf(el),
      moves: [...el.querySelectorAll('[data-move="up"],[data-move="down"]')].filter(visible).length
    })),
    actions: Object.fromEntries(['check', 'retry', 'next', 'restart', 'prev', 'more'].map((name) => [name, [...document.querySelectorAll('[data-action="' + name + '"]')].some(visible)])),
    result: (() => {
      const el = document.querySelector('[data-result]');
      return el ? { correct: attr(el, 'data-correct'), total: attr(el, 'data-total'), live: attr(el, 'aria-live') } : null;
    })(),
    slide: root && attr(root, 'data-slide'),
    counter: (() => {
      const el = document.querySelector('[data-counter]');
      return el && visible(el) ? el.innerText.trim() : null;
    })(),
    entries: (() => {
      const all = [...document.querySelectorAll('[data-entry]')];
      return { total: all.length, visible: all.filter(visible).map((el) => el.innerText) };
    })(),
    empty: [...document.querySelectorAll('[data-empty]')].some(visible),
    detail: (() => {
      const el = document.querySelector('[data-detail]');
      if (!el || !visible(el)) return null;
      const before = el.previousElementSibling;
      const map = document.querySelector('.cio-sections');
      return {
        node: attr(el, 'data-node'),
        text: el.innerText,
        after: before && before.matches('button[data-node]') ? attr(before, 'data-node') : null,
        beside: !!map && Math.abs(el.getBoundingClientRect().top - map.getBoundingClientRect().top) < 40 && (el.getBoundingClientRect().left >= map.getBoundingClientRect().right - 1 || el.getBoundingClientRect().right <= map.getBoundingClientRect().left + 1)
      };
    })(),
    procedures: [...document.querySelectorAll('[data-procedure]')].filter(visible).map((el) => ({
      id: attr(el, 'data-procedure'),
      open: el.open === true,
      stepsShown: [...el.querySelectorAll('li')].some(visible)
    })),
    more: [...document.querySelectorAll('[data-action="more"]')].filter(visible).map((el) => attr(el, 'data-more')),
    sections: [...document.querySelectorAll('button[data-section]')].filter(visible).map((el) => ({ id: attr(el, 'data-section'), expanded: attr(el, 'aria-expanded') })),
    fits: document.documentElement.scrollHeight <= window.innerHeight + 1,
    groups: [...document.querySelectorAll('[data-group]')].filter(visible).map((el) => ({ id: attr(el, 'data-group'), pressed: attr(el, 'aria-pressed') })),
    nodes: [...document.querySelectorAll('button[data-node]')].filter(visible).map((el) => ({ id: attr(el, 'data-node'), pressed: attr(el, 'aria-pressed') })),
    measures: [...document.querySelectorAll('[data-measure]')].filter(visible).map((el) => ({ id: attr(el, 'data-measure'), pressed: attr(el, 'aria-pressed') })),
    figures: [...document.querySelectorAll('[data-figure]')].filter(visible).map((el) => {
      const bar = el.querySelector('[data-bar]');
      const track = bar && bar.ownerSVGElement;
      const value = el.querySelector('[data-value]');
      return {
        text: el.innerText,
        value: value && visible(value) ? value.innerText.trim() : null,
        expected: bar ? Number(attr(bar, 'data-bar')) : null,
        drawn: bar && track && track.getBoundingClientRect().width > 0 ? bar.getBoundingClientRect().width / track.getBoundingClientRect().width : null
      };
    }),
    text: shownText(document.body),
    pseudo: pseudo.join(' '),
    order,
    dir: document.documentElement.getAttribute('dir') || '',
    lang: document.documentElement.getAttribute('lang') || '',
    layout,
    contrast,
    injected,
    errors: window.__pageErrors || []
  };
}`;

/** Problems with each hook's focus: not focusable, or no visible change when focused. */
const FOCUS = String.raw`(selectors) => {
  const keys = ['outline-style', 'outline-width', 'outline-color', 'box-shadow', 'border-color', 'background-color', 'color', 'transform', 'text-decoration-line'];
  const snapshot = (el) => keys.map((key) => getComputedStyle(el).getPropertyValue(key)).join('|');
  const problems = [];
  for (const selector of selectors) {
    const el = document.querySelector(selector);
    if (!el) continue;
    if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
    const before = snapshot(el);
    el.focus();
    if (document.activeElement !== el) { problems.push(selector + ' cannot take keyboard focus; use a <button type="button">'); continue; }
    if (snapshot(el) === before) problems.push(selector + ' looks the same focused as unfocused; give it a :focus-visible outline');
  }
  if (document.activeElement && document.activeElement.blur) document.activeElement.blur();
  return problems;
}`;

/** The visual kit's state, read inside the page's frame: what is picked and shown, and what moved since the last read. */
const KIT_LOOK = String.raw`() => {
  const moving = document.getAnimations().filter((animation) => animation.playState === 'running').length;
  for (const animation of document.getAnimations()) if (animation.effect && animation.effect.getTiming().iterations !== Infinity) animation.finish();
  const visible = (el) => !!el && el.isConnected && el.getBoundingClientRect().width >= 1 && el.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  const attr = (el, name) => el.getAttribute(name);
  const text = (el) => (el ? el.innerText.replace(/\s+/g, ' ').trim() : null);
  const root = document.querySelector('[data-page]');
  const outcome = document.querySelector('[data-outcome]');
  const total = document.querySelector('[data-total]');
  const card = document.querySelector('[data-detail]');
  const tree = document.querySelector('.cio-tree');
  return {
    moving,
    picked: root && attr(root, 'data-picked'),
    at: root && attr(root, 'data-at'),
    outcome: outcome && visible(outcome) ? { shows: attr(outcome, 'data-shows'), silent: outcome.hasAttribute('data-silent'), text: text(outcome.querySelector('.cio-outcome-text')), live: attr(outcome, 'aria-live') } : null,
    choices: [...document.querySelectorAll('button[data-choice]')].filter(visible).map((el) => ({ id: attr(el, 'data-choice'), pressed: attr(el, 'aria-pressed') })),
    cases: [...document.querySelectorAll('button[data-case]')].filter(visible).map((el) => ({ id: attr(el, 'data-case'), current: attr(el, 'aria-current') })),
    fields: [...document.querySelectorAll('[data-field]')].filter(visible).map((el) => ({ id: attr(el, 'data-field'), value: el.type === 'checkbox' ? (el.checked ? 1 : 0) : Number(el.value) })),
    total: total && visible(total) ? { value: Number(attr(total, 'data-total')), text: text(total), live: attr(total, 'aria-live') } : null,
    rows: [...document.querySelectorAll('[data-row]')].filter(visible).map((el) => {
      const value = el.querySelector('[data-value]');
      const fill = el.querySelector('.cio-meter-fill');
      const track = fill && fill.parentElement;
      return { id: attr(el, 'data-row'), value: value ? Number(attr(value, 'data-value')) : null, text: text(value), share: track && track.getBoundingClientRect().width > 0 ? fill.getBoundingClientRect().width / track.getBoundingClientRect().width : null };
    }),
    goals: [...document.querySelectorAll('[data-goal]')].filter(visible).map((el) => ({ id: attr(el, 'data-goal'), reached: attr(el, 'data-reached'), text: text(el.querySelector('.cio-goal-text')) })),
    progress: text(document.querySelector('[data-progress]')),
    parts: [...document.querySelectorAll('button[data-part]')].filter(visible).map((el) => ({ id: attr(el, 'data-part'), current: attr(el, 'aria-current'), path: attr(el, 'data-path') })),
    card: card && visible(card) ? {
      shows: attr(card, 'data-shows'),
      after: card.previousElementSibling && card.previousElementSibling.matches('button[data-part]') ? attr(card.previousElementSibling, 'data-part') : null,
      beside: !!tree && (card.getBoundingClientRect().left >= tree.getBoundingClientRect().right - 1 || card.getBoundingClientRect().right <= tree.getBoundingClientRect().left + 1)
    } : null
  };
}`;

const ERROR_RECORDER = `window.__pageErrors = [];
window.addEventListener('error', (event) => window.__pageErrors.push(String(event.message || event.error)));
window.addEventListener('unhandledrejection', (event) => window.__pageErrors.push(String(event.reason)));`;

/** Tags one visible element of each class that holds text of its own, for the paint check; returns how many. */
const INK_TARGETS = String.raw`(limit) => {
  const seen = new Set();
  let count = 0;
  for (const el of document.body.querySelectorAll('*')) {
    if (count >= limit) break;
    if (!(el instanceof HTMLElement) || ![...el.childNodes].some((node) => node.nodeType === 3 && node.textContent.trim())) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 8 || rect.height < 8 || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true })) continue;
    const key = el.tagName + '.' + el.className;
    if (seen.has(key)) continue;
    seen.add(key);
    el.setAttribute('data-harness-ink', String(count++));
  }
  return count;
}`;
const INK_LIMIT = 16;

class Stop extends Error {}

const words = (text: string) => (text.toLowerCase().match(/\p{L}[\p{L}\p{M}]*/gu) ?? []) as string[];
const squash = (text: string) => text.replace(/\s+/g, ' ').trim().toLowerCase();
const fill = (text: string, values: Record<string, string | number>) =>
  text.replace(/\{(\w+)\}/g, (all, key: string) => (key in values ? String(values[key]) : all));

/** Every string of the data, labels included: the only words a page may show. */
function dataStrings(value: unknown): string[] {
  if (typeof value === 'string') return [value];
  if (Array.isArray(value)) return value.flatMap(dataStrings);
  if (value && typeof value === 'object') return Object.values(value).flatMap(dataStrings);

  return [];
}

/** One page of the harness: the compiled page in an iframe with the production sandbox, served with the production CSP. */
class HarnessPage {
  readonly problems: string[] = [];
  private frame!: Frame;
  private inked = false;

  constructor(
    private readonly page: Page,
    private readonly label: string
  ) {}

  problem(text: string): void {
    this.problems.push(`${this.label}: ${text}`);
  }

  fail(text: string): never {
    this.problem(text);
    throw new Stop(text);
  }

  async open(path: string, width: number, state: string, frameHeight = FRAME_HEIGHT): Promise<void> {
    await this.page.setViewportSize({ width, height: frameHeight });
    await this.page.goto(`${ORIGIN}/?page=${encodeURIComponent(path)}&height=${frameHeight}`);
    const handle = await this.page.waitForSelector('iframe', { timeout: READY_MS });
    const frame = await handle.contentFrame();
    if (!frame) this.fail('the page did not load');
    this.frame = frame;
    await frame
      .waitForSelector(`[data-page][data-state="${state}"]`, { timeout: READY_MS, state: 'attached' })
      .catch(() => this.fail(`the page did not reach state "${state}" within 3 seconds of loading`));
  }

  look(options: { layout?: boolean; contrast?: boolean } = {}): Promise<Look> {
    return this.frame.evaluate(
      `(${LOOK})(${JSON.stringify({ ...options, minTarget: MIN_TARGET_PX, minContrast: MIN_CONTRAST, minEdge: MIN_EDGE_CONTRAST, minColumn: MIN_TEXT_COLUMN_PX })})`
    );
  }

  kitLook(): Promise<KitLook> {
    return this.frame.evaluate(`(${KIT_LOOK})()`);
  }

  async kitUntil(what: string, check: (look: KitLook) => boolean): Promise<KitLook> {
    const deadline = Date.now() + STEP_MS;
    for (;;) {
      const look = await this.kitLook();
      if (check(look)) return look;
      if (Date.now() > deadline) this.fail(what);
      await this.page.waitForTimeout(50);
    }
  }

  async press(selector: string, key: string): Promise<void> {
    await this.frame
      .locator(selector)
      .first()
      .focus({ timeout: STEP_MS })
      .catch(() => this.fail(`${selector} cannot be focused`));
    await this.page.keyboard.press(key);
  }

  /** Moves a slider as a pointer drag ends: its value set and its input event fired. */
  async slide(selector: string, value: number): Promise<void> {
    await this.frame
      .locator(selector)
      .first()
      .evaluate(
        (el: HTMLInputElement, to: number) => {
          el.value = String(to);
          el.dispatchEvent(new Event('input', { bubbles: true }));
        },
        value,
        { timeout: STEP_MS }
      )
      .catch(() => this.fail(`${selector} cannot be moved`));
  }

  focusProblems(selectors: string[]): Promise<string[]> {
    return this.frame.evaluate(`(${FOCUS})(${JSON.stringify(selectors)})`);
  }

  async until(what: string, check: (look: Look) => boolean): Promise<Look> {
    const deadline = Date.now() + STEP_MS;
    for (;;) {
      const look = await this.look();
      if (check(look)) return look;
      if (Date.now() > deadline) this.fail(what);
      await this.page.waitForTimeout(50);
    }
  }

  async activate(selector: string, mode: Mode, key: 'Enter' | ' ' = 'Enter'): Promise<void> {
    const target = this.frame.locator(selector).first();
    if (mode === 'pointer') {
      await target
        .click({ timeout: STEP_MS })
        .catch(() => this.fail(`${selector} cannot be clicked (missing, hidden, or covered by another element)`));
      return;
    }

    await target.focus({ timeout: STEP_MS }).catch(() => this.fail(`${selector} cannot be focused`));
    await this.page.keyboard.press(key === ' ' ? 'Space' : key);
  }

  async type(selector: string, text: string): Promise<void> {
    await this.frame
      .locator(selector)
      .first()
      .fill(text, { timeout: STEP_MS })
      .catch(() => this.fail(`${selector} cannot be typed into (missing, hidden, or covered by another element)`));
  }

  /**
   * Texts that are not painted, checked once a page: for one element of each class that holds text, making its glyphs
   * clear must change the picture of its box. Text under another element's outline, shadow or overlay changes
   * nothing, and neither does text the colour of what is behind it.
   */
  async unpaintedTexts(): Promise<string[]> {
    if (this.inked) return [];
    this.inked = true;

    const count = await this.frame.evaluate<number>(`(${INK_TARGETS})(${INK_LIMIT})`);
    const unpainted: string[] = [];
    for (let index = 0; index < count; index += 1) {
      const target = this.frame.locator(`[data-harness-ink="${index}"]`);
      const picture = () => target.screenshot({ animations: 'disabled', caret: 'hide', timeout: STEP_MS });
      const glyphs = (clear: boolean) =>
        target.evaluate((el: HTMLElement, hide: boolean) => {
          for (const property of ['color', '-webkit-text-fill-color', 'text-shadow']) {
            if (hide) el.style.setProperty(property, property === 'text-shadow' ? 'none' : 'transparent', 'important');
            else el.style.removeProperty(property);
          }
        }, clear);
      try {
        const before = await picture();
        await glyphs(true);
        const after = await picture();
        await glyphs(false);
        if (before.equals(after))
          unpainted.push(await target.evaluate((el: HTMLElement) => (el.textContent ?? '').trim().slice(0, 40)));
      } catch {
        // an element the page redrew between the two pictures proves nothing either way
      }
    }
    await this.frame.evaluate(() => {
      for (const el of document.querySelectorAll('[data-harness-ink]')) el.removeAttribute('data-harness-ink');
    });

    return unpainted;
  }

  /** The style rules the browser parsed from the theme's own stylesheet, the second one, inside @media rules too. */
  themeRules(): Promise<number> {
    return this.frame.evaluate(() => {
      const sheet = document.styleSheets[1];
      if (!sheet) return 0;
      let count = 0;
      for (const rule of sheet.cssRules) count += rule instanceof CSSMediaRule ? rule.cssRules.length : 1;
      return count;
    });
  }

  async scrollHeight(): Promise<number> {
    return this.frame.evaluate(() => document.documentElement.scrollHeight);
  }
}

/** The view's own checks: its data text shown verbatim, no other words, language and direction, layout and contrast. */
async function checkView(page: HarnessPage, data: TPageData, shown: string[], run: Run, when = ''): Promise<Look> {
  const look = await page.look({ layout: run.layout, contrast: run.contrast });
  const text = squash(look.text);
  for (const value of shown) {
    if (value.trim() && !text.includes(squash(value)))
      page.problem(`the data text "${value.slice(0, 60)}" is not visible verbatim${when}`);
  }

  const allowed = new Set(dataStrings(data).flatMap(words));
  const foreign = [...new Set([...words(look.text), ...words(look.pseudo)])].filter((word) => !allowed.has(word));
  if (foreign.length) {
    page.problem(`words that are not in the data are visible (${foreign.slice(0, 8).join(', ')}); show only data text`);
  }

  if (look.lang !== data.lang || look.dir !== data.dir) page.problem('<html> lang and dir are not set from the data');
  for (const value of [...look.layout, ...look.contrast, ...look.order])
    page.problem(`${run.width} px${when}: ${value}`);
  if (run.name === 'hostile') for (const value of look.injected) page.problem(value);
  if (run.contrast) {
    for (const value of await page.unpaintedTexts())
      page.problem(`${run.width} px${when}: the text "${value}" is not painted; nothing may cover it`);
  }

  return look;
}

/** The strings a learner must see in the current view of a practice round. */
function practiceShown(data: TPageDataOf<'practice'>, round: TPracticeRound): string[] {
  return round.type === 'match'
    ? [data.title, data.labels.matchInstruction, ...round.pairs.flatMap((pair) => [pair.term, pair.meaning])]
    : [data.title, data.labels.orderInstruction, round.prompt, ...round.steps.map((step) => step.text)];
}

async function playPractice(page: HarnessPage, data: TPageDataOf<'practice'>, run: Run): Promise<void> {
  for (const [index, round] of data.rounds.entries()) {
    await page.until(
      `round ${index} does not show in state "playing" with data-round="${index}"`,
      (current) => current.state === 'playing' && current.round === String(index)
    );
    const look = await checkView(page, data, practiceShown(data, round), run);
    if (!look.actions.check) page.fail('[data-action="check"] is not visible while playing');
    if (look.result?.live !== 'polite') page.problem('[data-result] needs aria-live="polite"');

    if (round.type === 'match') await playMatch(page, round, run, look);
    else await playOrder(page, round, run, look);

    await page.activate('[data-action="next"]', run.mode);
  }

  const done = await page.until(
    'after the last round, next does not lead to state "done"',
    (look) => look.state === 'done'
  );
  if (!done.actions.restart) page.fail('[data-action="restart"] is not visible when done');
  await page.activate('[data-action="restart"]', run.mode);
  const restarted = await page.until(
    'restart does not return to round 0 in state "playing"',
    (look) => look.state === 'playing' && look.round === '0'
  );
  if (restarted.terms.some((term) => term.paired)) page.problem('after restart, terms are still paired');
}

async function checkAndRead(page: HarnessPage, run: Run): Promise<Look> {
  await page.activate('[data-action="check"]', run.mode);
  const checked = await page.until('check does not lead to state "checked"', (look) => look.state === 'checked');
  if (run.layout || run.contrast) {
    const detailed = await page.look({ layout: run.layout, contrast: run.contrast });
    for (const text of [...detailed.layout, ...detailed.contrast]) page.problem(`${run.width} px after check: ${text}`);
  }
  if (!checked.actions.next) page.fail('[data-action="next"] is not visible after a check');

  return checked;
}

const GREEN = (hue: number) => hue >= 70 && hue <= 185;
const RED = (hue: number) => hue >= 335 || hue <= 30;

/** After a check, a right answer must look green and a wrong one red: a theme may restyle feedback, never swap it. */
function feedbackTones(page: HarnessPage, entries: Array<{ correct: string | null; tone: Tone }>): void {
  for (const entry of entries) {
    const right = entry.correct === 'true';
    if (entry.correct !== 'true' && entry.correct !== 'false') continue;
    if (entry.tone.some(right ? GREEN : RED) && !entry.tone.some(right ? RED : GREEN)) continue;
    page.problem(
      `after a check, a ${right ? 'right' : 'wrong'} answer is not ${right ? 'green' : 'red'} (its border and fill have the hues ${entry.tone.map(Math.round).join(', ') || 'none'}); keep --cio-ok green and --cio-bad red`
    );
    return;
  }
}

function score(page: HarnessPage, look: Look, expected: number, total: number): void {
  if (look.result?.total !== String(total)) {
    page.fail(`[data-result] data-total is "${look.result?.total}" after a check; it must be ${total}`);
  }
  if (look.result?.correct !== String(expected)) {
    page.fail(
      `[data-result] data-correct is "${look.result?.correct}" but ${expected} of ${total} are right: the check scores wrongly`
    );
  }
}

async function playMatch(
  page: HarnessPage,
  round: Extract<TPracticeRound, { type: 'match' }>,
  run: Run,
  first: Look
): Promise<void> {
  const ids = round.pairs.map((pair) => pair.id);
  const seen = new Set(first.terms.map((term) => term.id));
  const seenMeanings = new Set(first.meanings.map((meaning) => meaning.id));
  if (ids.some((id) => !seen.has(id) || !seenMeanings.has(id))) {
    page.fail(
      'every term needs a visible [data-term="<pair id>"] and every meaning a visible [data-meaning="<pair id>"]'
    );
  }
  if (first.terms.some((term) => term.paired)) page.fail('terms are already paired when the round starts');
  const extra = (text: string, own: string) => squash(text).replace(squash(own), '').trim();
  const giveaways = round.pairs.filter((pair) => {
    const termEntry = first.terms.find((entry) => entry.id === pair.id);
    const meaningEntry = first.meanings.find((entry) => entry.id === pair.id);
    const term = extra(termEntry?.text ?? '', pair.term);
    const meaning = extra(meaningEntry?.text ?? '', pair.meaning);
    const mark = termEntry?.mark ?? '';
    const carriers = [...first.terms, ...first.meanings].filter((entry) => entry.mark === mark).length;

    return (term !== '' && term === meaning) || (mark !== '' && mark === meaningEntry?.mark && carriers === 2);
  });
  if (giveaways.length >= 2) {
    page.fail(
      'before anything is paired, a term and its meaning alone show the same number or mark, which gives the answer away'
    );
  }

  const pair = async (term: string, meaning: string) => {
    await page.activate(`[data-term="${term}"]`, run.mode, 'Enter');
    await page.activate(`[data-meaning="${meaning}"]`, run.mode, ' ');
    await page.until(
      `activating term ${term} then meaning ${meaning} does not set data-paired="${meaning}" on the term`,
      (look) => look.terms.some((entry) => entry.id === term && entry.paired === meaning)
    );
  };

  const wrong = ids.map((id, index) => (index < 2 ? ids[1 - index] : id));
  for (const [index, id] of ids.entries()) await pair(id, wrong[index]);
  const missed = await checkAndRead(page, run);
  score(page, missed, ids.length - 2, ids.length);
  for (const term of missed.terms) {
    const right = String(wrong[ids.indexOf(term.id)] === term.id);
    if (term.correct !== right)
      page.fail(`after a check, [data-term="${term.id}"] has data-correct="${term.correct}"; it must be "${right}"`);
  }
  feedbackTones(page, missed.terms);
  if (!missed.actions.retry) page.fail('[data-action="retry"] is not visible after a check with mistakes');

  await page.activate('[data-action="retry"]', run.mode);
  await page.until('retry does not return to state "playing" on the same round', (look) => look.state === 'playing');
  for (const id of ids) await pair(id, id);
  score(page, await checkAndRead(page, run), ids.length, ids.length);
}

async function playOrder(
  page: HarnessPage,
  round: Extract<TPracticeRound, { type: 'order' }>,
  run: Run,
  first: Look
): Promise<void> {
  const ids = round.steps.map((step) => step.id);
  const order = (look: Look) => look.steps.map((step) => step.id);
  if (first.steps.length !== ids.length || ids.some((id) => !order(first).includes(id))) {
    page.fail('every step needs a visible [data-step="<step id>"]');
  }
  if (first.steps.some((step) => step.moves < 2))
    page.fail('every step needs a visible [data-move="up"] and [data-move="down"] button');
  if (order(first).join() === ids.join())
    page.fail('the steps start in the correct order; shuffle them so they never do');

  const right = order(first).filter((id, index) => ids[index] === id).length;
  const missed = await checkAndRead(page, run);
  score(page, missed, right, ids.length);
  for (const [index, step] of missed.steps.entries()) {
    const expected = String(ids[index] === step.id);
    if (step.correct !== expected)
      page.fail(`after a check, [data-step="${step.id}"] has data-correct="${step.correct}"; it must be "${expected}"`);
  }
  feedbackTones(page, missed.steps);
  if (!missed.actions.retry) page.fail('[data-action="retry"] is not visible after a check with mistakes');
  await page.activate('[data-action="retry"]', run.mode);
  let look = await page.until(
    'retry does not return to state "playing" on the same round',
    (current) => current.state === 'playing'
  );

  for (let moves = 0; order(look).join() !== ids.join(); moves += 1) {
    if (moves > ids.length * ids.length) page.fail('the move buttons do not reorder the steps');
    const current = order(look);
    const at = current.findIndex((id, index) => ids[index] !== id);
    const id = ids[at];
    const from = current.indexOf(id);
    await page.activate(`[data-step="${id}"] [data-move="up"]`, run.mode, ' ');
    look = await page.until(
      `[data-move="up"] of [data-step="${id}"] does not move it up one place`,
      (next) => order(next).indexOf(id) === from - 1
    );
  }
  score(page, await checkAndRead(page, run), ids.length, ids.length);
}

/** The strings of each slide of a recap deck, in order. */
function recapSlides(data: TPageDataOf<'recap'>): string[][] {
  return [
    [data.labels.title, data.title, ...data.sections.map((section) => section.title)],
    ...data.sections.map((section) => [
      section.title,
      data.labels.youCanNow,
      ...section.points,
      ...(section.terms.length ? [data.labels.keyTerms, ...section.terms] : [])
    ]),
    ...(data.outcomes.length ? [[data.labels.outcomes, ...data.outcomes]] : [])
  ];
}

/** Walks a recap deck forward with next and back with previous, checking each slide, its counter and its buttons. */
async function playRecap(page: HarnessPage, data: TPageDataOf<'recap'>, run: Run): Promise<void> {
  const slides = recapSlides(data);
  for (const [index, shown] of slides.entries()) {
    const look = await page.until(
      `slide ${index} does not show with data-slide="${index}"`,
      (current) => current.slide === String(index)
    );
    const counter = fill(data.labels.slide, { n: index + 1, total: slides.length });
    await checkView(page, data, [...shown, counter], run, `, slide ${index + 1}`);
    if (look.counter !== counter) page.problem(`the slide counter shows "${look.counter}"; it must show "${counter}"`);
    if (look.actions.prev !== index > 0) page.fail(`[data-action="prev"] must be visible on every slide but the first`);
    if (look.actions.next !== index < slides.length - 1)
      page.fail(`[data-action="next"] must be visible on every slide but the last`);
    if (index < slides.length - 1) await page.activate('[data-action="next"]', run.mode);
  }
  await page.activate('[data-action="prev"]', run.mode);
  await page.until('previous does not go back one slide', (look) => look.slide === String(slides.length - 2));
}

/** Every string a quick reference shows before it is filtered. */
function referenceShown(data: TPageDataOf<'reference'>): string[] {
  return [
    data.labels.title,
    data.title,
    data.labels.filter,
    ...(data.terms.length ? [data.labels.terms] : []),
    ...data.terms
      .slice(0, data.fold?.terms ?? data.terms.length)
      .flatMap((term) => [term.term, term.meaning, fill(data.labels.taughtIn, { lesson: term.lesson })]),
    ...(data.fold?.terms === undefined ? [] : [fill(data.labels.showAll, { n: data.terms.length })]),
    ...(data.procedures.length ? [data.labels.procedures] : []),
    ...data.procedures
      .slice(0, data.fold?.procedures ?? data.procedures.length)
      .flatMap((procedure) => [procedure.title, fill(data.labels.taughtIn, { lesson: procedure.lesson })]),
    ...(data.fold?.procedures === undefined ? [] : [fill(data.labels.showAll, { n: data.procedures.length })]),
    ...(data.tables.length ? [data.labels.figures] : []),
    ...data.tables.flatMap((table) => [
      table.caption,
      ...table.columns,
      ...table.rows.flatMap((row) => [row.label, ...row.values])
    ])
  ];
}

/** Shows every entry, then filters on a term (its entry stays, others may go), on nonsense (none stay) and clears. */
async function playReference(page: HarnessPage, data: TPageDataOf<'reference'>, run: Run): Promise<void> {
  const lists = (['terms', 'procedures'] as const).filter((list) => data.fold?.[list] !== undefined);
  const behindOf = (list: (typeof lists)[number]) => data[list].length - (data.fold?.[list] ?? data[list].length);
  const behind = behindOf('terms') + behindOf('procedures');
  const folds = (look: Look) => JSON.stringify([...look.more].sort()) === JSON.stringify([...lists].sort());
  const first = await checkView(page, data, referenceShown(data), run);
  if (!first.entries.total || first.entries.visible.length !== first.entries.total - behind)
    page.fail('every [data-entry] must be visible before filtering, but the rows behind each "show all"');
  if (first.empty) page.fail('[data-empty] is visible before filtering');
  if (first.procedures.length !== data.procedures.length - behindOf('procedures'))
    page.fail('every procedure before the fold needs a visible <details data-procedure="<procedure id>">');
  if (!folds(first))
    page.fail('each folded list, and only those, needs its own visible [data-action="more"][data-more="<list>"]');
  if (first.procedures.some((procedure) => procedure.open || procedure.stepsShown))
    page.problem('procedures must start collapsed, their steps hidden until opened');

  const procedure = data.procedures[0];
  if (procedure) {
    const steps = procedure.steps.flatMap((step) => [step.heading, step.body]);
    await page.activate(`[data-procedure="${procedure.id}"] > summary`, run.mode);
    await page.until(
      `opening procedure ${procedure.id} does not show its steps`,
      (look) => !!look.procedures.find((entry) => entry.id === procedure.id && entry.open && entry.stepsShown)
    );
    await checkView(page, data, steps, run, `, procedure ${procedure.id} open`);
    await page.activate(`[data-procedure="${procedure.id}"] > summary`, run.mode);
    await page.until(
      `closing procedure ${procedure.id} does not hide its steps`,
      (look) => !!look.procedures.find((entry) => entry.id === procedure.id && !entry.open && !entry.stepsShown)
    );

    const inside = procedure.steps.map((step) => step.body || step.heading).find((text) => text.trim().length > 3);
    if (inside) {
      await page.type('[data-filter]', inside);
      await page.until(
        `filtering on a step of procedure ${procedure.id} does not show and open it`,
        (look) => !!look.procedures.find((entry) => entry.id === procedure.id && entry.open && entry.stepsShown)
      );
      await page.type('[data-filter]', '');
      await page.until('clearing the filter does not collapse the procedures it opened', (look) =>
        look.procedures.every((entry) => !entry.open)
      );
    }
  }

  const probe = data.terms[0]?.term ?? data.procedures[0]?.title ?? data.tables[0]?.rows[0].label ?? '';
  await page.type('[data-filter]', probe);
  const filtered = await page.until(`filtering on "${probe.slice(0, 40)}" does not keep its entry visible`, (look) =>
    look.entries.visible.some((entry) => squash(entry).includes(squash(probe)))
  );
  if (filtered.entries.visible.some((entry) => !squash(entry).includes(squash(probe))))
    page.problem('filtering keeps entries visible that do not contain the filter text');

  await page.type('[data-filter]', 'zzqqxxjj');
  await page.until(
    'a filter that matches nothing does not hide every entry and show [data-empty]',
    (look) => look.empty && !look.entries.visible.length
  );
  await checkView(page, data, [data.labels.noMatches], run, ' with no matches');

  await page.type('[data-filter]', '');
  await page.until(
    'clearing the filter does not show every entry again',
    (look) => look.entries.visible.length === look.entries.total - behind && !look.empty
  );
  if (!behind) return;

  const lastTerm = data.terms[data.terms.length - 1];
  const probes = [
    ...(behindOf('terms') ? [lastTerm.term] : []),
    ...(behindOf('procedures') ? [data.procedures[data.procedures.length - 1].title] : [])
  ];
  for (const text of probes) {
    await page.type('[data-filter]', text);
    await page.until(`filtering on the folded row "${text.slice(0, 40)}" does not show it`, (look) =>
      look.entries.visible.some((entry) => squash(entry).includes(squash(text)))
    );
    await page.type('[data-filter]', '');
    await page.until(
      'clearing the filter does not fold the rows again',
      (look) => look.entries.visible.length === look.entries.total - behind && folds(look)
    );
  }

  let left = behind;
  for (const list of lists) {
    left -= behindOf(list);
    await page.activate(`[data-action="more"][data-more="${list}"]`, run.mode);
    await page.until(
      `"show all" of the ${list} does not show every row of that list and hide itself`,
      (look) => look.entries.visible.length === look.entries.total - left && !look.more.includes(list)
    );
    await checkView(
      page,
      data,
      list === 'terms' ? data.terms.map((term) => term.term) : data.procedures.map((procedure) => procedure.title),
      run,
      `, all ${list} shown`
    );
  }
}

/**
 * Checks the map, then selects each lesson (the first three of a large one) and checks what the detail shows. A map
 * taller than its frame must be an accordion below 768 px, and wider whenever the open map does not fit: only the
 * selected lesson's section open, the others showing their title and lesson count and opening when activated.
 */
async function playMap(page: HarnessPage, data: TPageDataOf<'map'>, run: Run): Promise<void> {
  const lessons = data.sections.flatMap((section) => section.lessons);
  const selectable = lessons.filter((lesson) => lesson.points.length || lesson.terms.length);
  const sectionOf = (id: string) =>
    data.sections.findIndex((section) => section.lessons.some((lesson) => lesson.id === id));
  const opening = selectable[0] ? sectionOf(selectable[0].id) : 0;
  const start = await page.look();
  const accordion = !!data.accordion && (run.width < 768 || !start.fits || start.sections.length > 0);
  if (data.accordion && run.width < 768 && !start.sections.length)
    page.fail('below 768 px, a map taller than its frame needs a button[data-section="<index>"] for each section');
  if (data.accordion && run.width >= 768 && !start.sections.length && !start.fits)
    page.problem('from 768 px wide, an open map taller than its frame must become an accordion');
  const shownSections = (open: number) =>
    data.sections.flatMap((section, index) => [
      section.title,
      ...(accordion ? [fill(data.labels.lessons, { n: section.lessons.length })] : []),
      ...(!accordion || index === open ? section.lessons.map((lesson) => lesson.title) : [])
    ]);
  const expanded = (look: Look, open: number) =>
    look.sections.length === data.sections.length &&
    look.sections.every((entry) => (entry.expanded === 'true') === (entry.id === String(open)));
  const first = await checkView(
    page,
    data,
    [data.labels.title, data.title, data.labels.hint, ...shownSections(opening)],
    run
  );
  if (accordion && !expanded(first, opening))
    page.fail(
      `an accordion map must open with only section ${opening}, the selected lesson's, expanded (aria-expanded="true")`
    );
  const reachable = selectable.filter((lesson) => !accordion || sectionOf(lesson.id) === opening);
  if (reachable.some((lesson) => !first.nodes.some((node) => node.id === lesson.id)))
    page.fail(
      'every lesson with objectives or key terms needs a visible button[data-node="<lesson id>"] in its open section'
    );
  if (accordion && first.nodes.some((node) => sectionOf(node.id) !== opening))
    page.problem('the lessons of a closed section must be hidden');
  if (first.nodes.some((node) => !selectable.some((lesson) => lesson.id === node.id)))
    page.problem('a lesson with no objectives and no key terms must not be a button');

  if (accordion) {
    const other = data.sections.findIndex(
      (section, index) =>
        index !== opening && section.lessons.some((lesson) => lesson.points.length || lesson.terms.length)
    );
    if (other >= 0) {
      const lesson = selectable.find((entry) => sectionOf(entry.id) === other)!;
      await page.activate(`button[data-section="${other}"]`, run.mode);
      const look = await page.until(
        `activating section ${other} does not open it alone and select its first lesson`,
        (current) => expanded(current, other) && current.detail?.node === lesson.id
      );
      if (look.nodes.some((node) => sectionOf(node.id) !== other))
        page.problem('opening a section must close the others');
      await checkView(page, data, shownSections(other), run, `, section ${other} open`);
      await page.activate(`button[data-section="${opening}"]`, run.mode);
      await page.until(`activating section ${opening} does not open it again`, (current) => expanded(current, opening));
    }
  }

  for (const [index, lesson] of reachable.slice(0, 3).entries()) {
    if (index > 0) await page.activate(`button[data-node="${lesson.id}"]`, run.mode);
    const look = await page.until(
      index
        ? `selecting lesson ${lesson.id} does not show [data-detail] with data-node="${lesson.id}"`
        : `the first lesson ${lesson.id} is not selected with its [data-detail] shown when the page opens`,
      (current) => current.detail?.node === lesson.id
    );
    if (look.nodes.find((node) => node.id === lesson.id)?.pressed !== 'true')
      page.problem(`the selected lesson's button does not have aria-pressed="true"`);
    if (run.width >= 768 && !look.detail?.beside)
      page.problem('from 768 px wide, [data-detail] must sit beside the lessons, in a column of its own');
    if (run.width < 768 && look.detail?.after !== lesson.id)
      page.problem('below 768 px, [data-detail] must open right under the selected lesson');
    await checkView(
      page,
      data,
      [
        lesson.title,
        ...(lesson.points.length ? [data.labels.objectives, ...lesson.points] : []),
        ...(lesson.terms.length ? [data.labels.keyTerms, ...lesson.terms] : [])
      ],
      run,
      `, lesson ${lesson.id} selected`
    );
  }
}

/** Shows each measure in turn and checks its figures and that each bar is drawn to its value's share. */
async function playDashboard(page: HarnessPage, data: TPageDataOf<'dashboard'>, run: Run): Promise<void> {
  const measures = data.groups[0].measures;
  for (const [groupIndex, group] of data.groups.entries()) {
    if (groupIndex > 0) {
      await page.activate(`[data-group="${group.id}"]`, run.mode);
      await page.activate(`[data-measure="${measures[0].id}"]`, run.mode);
    }
    for (const [index, measure] of group.measures.entries()) {
      if (index > 0) await page.activate(`[data-measure="${measure.id}"]`, run.mode);
      const look = await page.until(
        `group ${group.id}, measure ${measure.id} is not shown pressed`,
        (current) =>
          current.measures.find((entry) => entry.id === measure.id)?.pressed === 'true' &&
          (data.groups.length === 1 || current.groups.find((entry) => entry.id === group.id)?.pressed === 'true')
      );
      if (look.measures.length !== measures.length)
        page.fail('every measure needs a visible [data-measure="<measure id>"] button');
      if (data.groups.length > 1 && look.groups.length !== data.groups.length)
        page.fail('every group needs a visible [data-group="<group id>"] button');
      await checkView(
        page,
        data,
        [
          data.title,
          data.labels.measure,
          ...measures.map((entry) => entry.name),
          ...(data.groups.length > 1 ? data.groups.map((entry) => entry.name ?? '') : []),
          ...group.rows,
          ...measure.shown
        ],
        run,
        `, group ${group.id}, measure ${measure.id}`
      );
      if (look.figures.length !== group.rows.length) page.fail('every row needs a visible [data-figure]');
      for (const [row, figure] of look.figures.entries()) {
        if (figure.value !== measure.shown[row])
          page.problem(`row ${row + 1} shows "${figure.value}"; it must show "${measure.shown[row]}"`);
        if (
          figure.drawn === null ||
          figure.expected === null ||
          Math.abs(figure.drawn - Math.max(figure.expected, 0.01)) > BAR_TOLERANCE
        )
          page.problem(
            `the bar of row ${row + 1} is not drawn to its value (a theme must not size .cio-fill or .cio-track)`
          );
      }
    }
  }
}

/** Under reduced motion nothing may move: a kit page holds every change still. */
function heldStill(page: HarnessPage, look: KitLook, run: Run, when: string): void {
  if (run.still && look.moving)
    page.problem(
      `${when}, something moves although the learner prefers reduced motion; hold every transition under prefers-reduced-motion: reduce`
    );
}

/**
 * Checks a try-it page: it opens on the first case, picking each case and then each choice shows the outcome of the
 * first case that holds for what is picked, and a combination no case covers says the lesson does not say.
 */
async function playTryit(page: HarnessPage, data: TPageDataOf<'tryit'>, run: Run): Promise<void> {
  const picked = data.conditions.map((condition, index) => data.cases[0].when[index] ?? condition.choices[0].id);
  const holds = (combo: string[]) =>
    data.cases.find((entry) => entry.when.every((choice, index) => choice === null || choice === combo[index])) ?? null;
  const expectShown = async (when: string) => {
    const entry = holds(picked);
    const look = await page.kitUntil(
      `${when}, [data-outcome] does not show ${entry ? `case ${entry.id}` : 'that the lesson does not say'} (data-shows) for the choices ${picked.join(' ')}`,
      (current) => current.picked === picked.join(' ') && current.outcome?.shows === (entry?.id ?? '')
    );
    const expected = entry ? entry.then : data.labels.silent;
    if (squash(look.outcome?.text ?? '') !== squash(expected))
      page.problem(`${when}, the outcome reads "${look.outcome?.text}"; it must read "${expected.slice(0, 60)}"`);
    if (look.outcome?.silent === !!entry)
      page.problem(`${when}, [data-outcome] must have data-silent exactly when no case holds`);
    if (look.choices.some((choice) => (choice.pressed === 'true') !== picked.includes(choice.id)))
      page.problem(`${when}, only the picked choices may have aria-pressed="true"`);
    if (look.cases.some((shown) => (shown.current === 'true') !== (shown.id === entry?.id)))
      page.problem(`${when}, only the case shown may have aria-current="true"`);
    heldStill(page, look, run, when);

    return look;
  };

  await checkView(
    page,
    data,
    [
      data.title,
      data.labels.hint,
      ...data.conditions.flatMap((condition) => [
        condition.label ?? '',
        ...condition.choices.map((choice) => choice.text)
      ]),
      data.labels.outcome,
      data.labels.cases,
      ...data.cases.map((entry) => entry.then)
    ],
    run
  );
  const opening = await expectShown('when the page opens');
  if (opening.outcome?.live !== 'polite') page.problem('[data-outcome] needs aria-live="polite"');
  if (opening.choices.length !== data.conditions.reduce((count, condition) => count + condition.choices.length, 0))
    page.fail('every choice needs a visible button[data-choice="<choice id>"]');
  if (opening.cases.length !== data.cases.length) page.fail('every case needs a visible button[data-case="<case id>"]');

  for (const entry of data.cases) {
    await page.activate(`button[data-case="${entry.id}"]`, run.mode);
    entry.when.forEach((choice, index) => {
      if (choice) picked[index] = choice;
    });
    await expectShown(`after case ${entry.id} is picked`);
  }
  for (const [index, condition] of data.conditions.entries()) {
    for (const choice of condition.choices) {
      await page.activate(`button[data-choice="${choice.id}"]`, run.mode);
      picked[index] = choice.id;
      await expectShown(`after choice ${choice.id} is picked`);
    }
  }

  const combos = data.conditions.reduce<string[][]>(
    (all, condition) => all.flatMap((combo) => condition.choices.map((choice) => [...combo, choice.id])),
    [[]]
  );
  const uncovered = combos.find((combo) => !holds(combo));
  if (!uncovered) return;
  for (const [index, choice] of uncovered.entries()) {
    await page.activate(`button[data-choice="${choice}"]`, run.mode);
    picked[index] = choice;
  }
  await expectShown('for a combination no case covers');
  await checkView(page, data, [data.labels.silent], run, ', on a combination no case covers');
}

/** A number as a challenge page writes it: its decimals, group and decimal marks, a minus sign, and its unit when asked. */
function amountText(data: TPageDataOf<'challenge'>, value: number, withUnit = true): string {
  const fixed = Math.abs(value).toFixed(data.numbers.decimals);
  const [digits, fraction] = fixed.split('.');
  const group = data.numbers.group === ' ' ? '\u00a0' : data.numbers.group;
  const whole = group && digits.length > 3 ? digits.replace(/\B(?=(\d{3})+(?!\d))/g, group) : digits;
  const text =
    (value < 0 && Number(fixed) !== 0 ? '\u2212' : '') + whole + (fraction ? data.numbers.decimal + fraction : '');
  const unit = withUnit ? data.result.unit : undefined;
  if (!unit) return text;

  return data.result.unitBefore ? `${unit}\u00a0${text}` : `${text}\u00a0${unit}`;
}

/**
 * Checks a challenge page against the formula run in code: it opens on the worked example, each goal's Show me sets its
 * inputs and reaches it, the counter counts what was reached, every slider goes to both ends of its range within the
 * limits, a number box and a toggle change the total, each bar is drawn to its share, and reset returns to the example.
 */
async function playChallenge(page: HarnessPage, data: TPageDataOf<'challenge'>, run: Run): Promise<void> {
  const values: Record<string, number> = { ...data.example.inputs };
  const reached = new Set<string>();
  const labelOf = (key: string) => data.inputs.find((input) => input.id === key)?.label ?? '';
  const goalText = (goal: (typeof data.goals)[number]) =>
    fill(goal.changed.length === 1 ? data.labels.goalOne : data.labels.goalTwo, {
      input: labelOf(goal.changed[0]),
      other: labelOf(goal.changed[1] ?? ''),
      total: amountText(data, goal.total)
    });
  const room = (key: string) =>
    Math.min(
      Infinity,
      ...data.limits
        .filter((limit) => limit.inputs.includes(key))
        .map((limit) => limit.max - limit.inputs.reduce((sum, other) => (other === key ? sum : sum + values[other]), 0))
    );
  const set = (key: string, value: number) => {
    const input = data.inputs.find((entry) => entry.id === key)!;
    const ranged = input.control === 'slider' ? Math.min(input.max!, Math.max(input.min!, value)) : value;
    const most = room(key);
    const places = Math.max(0, Math.round(-Math.log10(input.step)));
    values[key] = ranged > most ? Number((Math.floor(most / input.step + 1e-9) * input.step).toFixed(places)) : ranged;
  };
  const expectState = async (when: string) => {
    const parts = data.terms.map((term) => runProgram(term.program, values));
    const sum = parts.reduce((total, part) => total + part, 0);
    for (const goal of data.goals) if (sameTotal(sum, goal.total)) reached.add(goal.id);
    const look = await page.kitUntil(
      `${when}, the inputs do not show ${JSON.stringify(values)} with the total ${sum} in [data-total]`,
      (current) =>
        !!current.total &&
        sameTotal(current.total.value, sum) &&
        current.fields.length === data.inputs.length &&
        current.fields.every((field) => sameTotal(field.value, values[field.id]))
    );
    if (squash(look.total?.text ?? '') !== squash(amountText(data, sum)))
      page.problem(`${when}, the total reads "${look.total?.text}"; it must read "${amountText(data, sum)}"`);
    const largest = Math.max(...parts.map(Math.abs)) || 1;
    for (const [index, row] of look.rows.entries()) {
      if (
        row.value === null ||
        !sameTotal(row.value, parts[index]) ||
        squash(row.text ?? '') !== squash(amountText(data, parts[index]))
      )
        page.problem(`${when}, row ${index + 1} shows "${row.text}"; it must show "${amountText(data, parts[index])}"`);
      if (row.share === null || Math.abs(row.share - Math.abs(parts[index]) / largest) > BAR_TOLERANCE)
        page.problem(
          `${when}, the bar of row ${index + 1} is not drawn to its share (a theme must not size .cio-meter or .cio-meter-fill)`
        );
    }
    if (look.goals.some((goal) => (goal.reached === 'true') !== reached.has(goal.id)))
      page.problem(
        `${when}, data-reached="true" must mark exactly the goals reached so far (${[...reached].join(', ') || 'none'})`
      );
    const progress = fill(data.labels.reached, { n: reached.size, total: data.goals.length });
    if (squash(look.progress ?? '') !== squash(progress))
      page.problem(`${when}, the goal counter reads "${look.progress}"; it must read "${progress}"`);
    heldStill(page, look, run, when);

    return look;
  };

  await checkView(
    page,
    data,
    [
      data.title,
      data.labels.hint,
      ...data.inputs.flatMap((input) => [input.label, input.unit ?? '']),
      ...data.terms.flatMap((term) => [term.label, term.note ?? '']),
      data.result.label,
      amountText(data, data.example.result),
      data.labels.goals,
      fill(data.labels.reached, { n: 0, total: data.goals.length }),
      ...data.goals.flatMap((goal) => [goalText(goal), data.labels.showMe]),
      data.labels.reset
    ],
    run
  );
  const opening = await expectState('when the page opens on the worked example');
  if (opening.total?.live !== 'polite') page.problem('[data-total] needs aria-live="polite"');
  if (opening.rows.length !== data.terms.length) page.fail('every term needs a visible [data-row]');
  if (opening.goals.length !== data.goals.length) page.fail('every goal needs a visible [data-goal]');
  if (opening.goals.some((goal, index) => squash(goal.text ?? '') !== squash(goalText(data.goals[index]))))
    page.problem("each goal must read its label with the total written the lesson's way");

  for (const goal of data.goals) {
    await page.activate(`[data-show="${goal.id}"]`, run.mode);
    Object.assign(values, goal.inputs);
    await expectState(`after Show me on goal ${goal.id}`);
    await checkView(page, data, [data.labels.done], run, `, goal ${goal.id} shown`);
  }
  await page.activate('[data-action="reset"]', run.mode);
  Object.assign(values, data.example.inputs);
  await expectState('after reset');

  for (const input of data.inputs) {
    const selector = `[data-field="${input.id}"]`;
    if (input.control === 'toggle') {
      await page.activate(selector, run.mode, ' ');
      set(input.id, 1 - values[input.id]);
      await expectState(`after toggling ${input.id}`);
      continue;
    }
    if (input.control === 'slider') {
      for (const end of ['min', 'max'] as const) {
        if (run.mode === 'keyboard') await page.press(selector, end === 'min' ? 'Home' : 'End');
        else await page.slide(selector, input[end]!);
        set(input.id, input[end]!);
        await expectState(`with ${input.id} at the ${end === 'min' ? 'low' : 'high'} end of its range`);
      }
      continue;
    }
    const places = Math.max(0, Math.round(-Math.log10(input.step)));
    const next = Number((values[input.id] + input.step).toFixed(places));
    await page.type(selector, String(next));
    set(input.id, next);
    await expectState(`after typing ${next} into ${input.id}`);
  }
  await page.activate('[data-action="reset"]', run.mode);
  Object.assign(values, data.example.inputs);
  await expectState('after reset from free play');
}

/**
 * Checks a parts page: it opens on the first part, next walks every part in order with its counter, place in the whole,
 * role and own parts, the last offers start again, a part's button and previous go to that part, and in keyboard use
 * the arrow key that points forward goes on. From 768 px the part sits beside the tree, below it under its button.
 */
async function playParts(page: HarnessPage, data: TPageDataOf<'parts'>, run: Run): Promise<void> {
  const last = data.parts.length - 1;
  const partOf = (key: string) => data.parts.find((part) => part.id === key);
  const above = (part: (typeof data.parts)[number]) => {
    const list: typeof data.parts = [];
    for (let up = part.parent ? partOf(part.parent) : undefined; up; up = up.parent ? partOf(up.parent) : undefined)
      list.unshift(up);
    return list;
  };
  const expectAt = async (index: number, when: string) => {
    const part = data.parts[index];
    const path = above(part);
    const children = data.parts.filter((other) => other.parent === part.id);
    const look = await page.kitUntil(
      `${when}, part ${part.id} is not shown in [data-detail] (data-shows) with data-at="${index}"`,
      (current) => current.at === String(index) && current.card?.shows === part.id
    );
    if (look.parts.some((shown) => (shown.current === 'true') !== (shown.id === part.id)))
      page.problem(`${when}, only the current part's button may have aria-current="true"`);
    if (look.parts.some((shown) => (shown.path === 'true') !== path.some((up) => up.id === shown.id)))
      page.problem(`${when}, data-path="true" must mark exactly the parts the current part sits in`);
    if (run.width >= 768 && !look.card?.beside)
      page.problem('from 768 px wide, [data-detail] must sit beside the parts, in a column of its own');
    if (run.width < 768 && look.card?.after !== part.id)
      page.problem('below 768 px, [data-detail] must open right under the current part');
    const view = await checkView(
      page,
      data,
      [
        fill(data.labels.step, { n: index + 1, total: data.parts.length }),
        part.name,
        [data.whole, ...path.map((up) => up.name)].join(' \u203a '),
        ...(part.role ? [part.role] : []),
        ...(children.length ? [data.labels.contains, ...children.map((child) => child.name)] : [])
      ],
      run,
      `, part ${part.id}`
    );
    if (view.actions.prev !== index > 0) page.fail('[data-action="prev"] must be visible on every part but the first');
    if (view.actions.next !== index < last)
      page.fail('[data-action="next"] must be visible on every part but the last');
    if (view.actions.restart !== (index === last))
      page.fail('[data-action="restart"] must be visible on the last part only');
    heldStill(page, look, run, when);
  };

  await checkView(page, data, [data.title, data.labels.hint, data.whole, ...data.parts.map((part) => part.name)], run);
  await expectAt(0, 'when the page opens');
  for (let index = 1; index <= last; index += 1) {
    await page.activate('[data-action="next"]', run.mode);
    await expectAt(index, `after next to part ${index + 1}`);
  }
  await page.activate('[data-action="restart"]', run.mode);
  await expectAt(0, 'after start again');
  await page.activate(`button[data-part="${data.parts[last].id}"]`, run.mode);
  await expectAt(last, `after part ${data.parts[last].id} is picked`);
  await page.activate('[data-action="prev"]', run.mode);
  await expectAt(last - 1, 'after previous');
  if (run.mode !== 'keyboard') return;
  await page.press(`button[data-part="${data.parts[0].id}"]`, data.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
  await expectAt(last, 'after the arrow key that points forward');
}

async function play(page: HarnessPage, data: TPageData, run: Run): Promise<void> {
  if (data.kind === 'practice') await playPractice(page, data, run);
  if (data.kind === 'recap') await playRecap(page, data, run);
  if (data.kind === 'reference') await playReference(page, data, run);
  if (data.kind === 'map') await playMap(page, data, run);
  if (data.kind === 'dashboard') await playDashboard(page, data, run);
  if (data.kind === 'tryit') await playTryit(page, data, run);
  if (data.kind === 'challenge') await playChallenge(page, data, run);
  if (data.kind === 'parts') await playParts(page, data, run);
  if (run.mode === 'keyboard') for (const text of await page.focusProblems(FOCUS_HOOKS[data.kind])) page.problem(text);
}

/**
 * Opens the page in its tallest state and returns its height: checked, or the fullest slide; a map opens with a lesson
 * selected, and an accordion map with its first section open.
 */
async function measure(page: HarnessPage, data: TPageData): Promise<number> {
  const heights = [await page.scrollHeight()];
  if (data.kind === 'practice') {
    await page.activate('[data-action="check"]', 'pointer');
    await page.until('check does not lead to state "checked"', (look) => look.state === 'checked');
    heights.push(await page.scrollHeight());
  }
  if (data.kind === 'recap') {
    for (let index = 1; index < data.sections.length + 1 + (data.outcomes.length ? 1 : 0); index += 1) {
      await page.activate('[data-action="next"]', 'pointer');
      await page.until('next does not move to the next slide', (look) => look.slide === String(index));
      heights.push(await page.scrollHeight());
    }
  }
  if (data.kind === 'tryit') {
    for (const entry of data.cases) {
      await page.activate(`button[data-case="${entry.id}"]`, 'pointer');
      heights.push(await page.scrollHeight());
    }
  }
  if (data.kind === 'challenge') {
    for (const goal of data.goals) {
      await page.activate(`[data-show="${goal.id}"]`, 'pointer');
      heights.push(await page.scrollHeight());
    }
  }
  if (data.kind === 'parts') {
    for (let index = 1; index < data.parts.length; index += 1) {
      await page.activate('[data-action="next"]', 'pointer');
      heights.push(await page.scrollHeight());
    }
  }

  return Math.max(...heights);
}

type Visit = (
  label: string,
  data: TPageData,
  width: number,
  frameHeight: number,
  drive: (page: HarnessPage) => Promise<void>,
  still?: boolean
) => Promise<void>;

/**
 * Opens a browser context for the harness, with every network request blocked and recorded, and runs \`plan\`, whose
 * visits compile a page with \`theme\` into the production sandbox and drive it; returns every problem found.
 */
async function inHarness(
  openContext: OpenBrowserContext,
  theme: { css: string; heights: TPageHeights },
  checked: { rules: number } | null,
  plan: (visit: Visit) => Promise<void>,
  signal?: AbortSignal
): Promise<string[]> {
  return openContext(
    async (context) => {
      const pages = new Map<string, string>();
      const requests: string[] = [];
      const dialogs: string[] = [];
      await context.addInitScript(ERROR_RECORDER);
      await context.route('**/*', async (route) => {
        const url = new URL(route.request().url());
        if (url.origin === ORIGIN && url.pathname === '/') {
          const src = url.searchParams.get('page') ?? '';
          const height = Number(url.searchParams.get('height')) || FRAME_HEIGHT;

          return route.fulfill({
            contentType: 'text/html',
            body: `<!doctype html><html><body style="margin:0"><iframe sandbox="${HTML_PAGE_SANDBOX}" src="${src}" style="display:block;border:0;width:100%;height:${height}px"></iframe></body></html>`
          });
        }
        const html = url.origin === ORIGIN ? pages.get(url.pathname) : undefined;
        if (html !== undefined) {
          return route.fulfill({
            contentType: 'text/html; charset=utf-8',
            headers: { 'Content-Security-Policy': HTML_PAGE_CONTENT_SECURITY_POLICY },
            body: html
          });
        }
        if (!(url.origin === ORIGIN && url.pathname === '/favicon.ico')) requests.push(route.request().url());

        return route.abort('blockedbyclient');
      });

      const found: string[] = [];
      const visit: Visit = async (label, data, width, frameHeight, drive, still = false) => {
        const path = `/page/${pages.size}`;
        pages.set(path, compileHtmlPage(data, theme).html);
        const tab = await context.newPage();
        if (still) await tab.emulateMedia({ reducedMotion: 'reduce' });
        const errors: string[] = [];
        tab.on('console', (message) => {
          if (message.type() === 'error') errors.push(message.text());
        });
        tab.on('pageerror', (error) => errors.push(error.message));
        tab.on('dialog', (dialog) => {
          dialogs.push(dialog.message());
          void dialog.dismiss().catch(() => undefined);
        });
        const page = new HarnessPage(tab, label);
        try {
          await page.open(path, width, data.kind === 'practice' ? 'playing' : 'ready', frameHeight);
          if (checked && pages.size === 1) {
            const rules = await page.themeRules();
            if (rules !== checked.rules)
              page.problem(`the browser reads ${rules} rules in the theme where the check read ${checked.rules}`);
          }
          await drive(page);
          const recorded = await page.look().catch(() => null);
          errors.push(...(recorded?.errors ?? []));
        } catch (error) {
          if (!(error instanceof Stop))
            page.problem(
              `the test could not drive the page (${error instanceof Error ? error.message.split('\n')[0] : String(error)})`
            );
        } finally {
          await tab.close().catch(() => undefined);
        }
        for (const text of new Set(errors)) page.problem(`console error or exception: ${text.slice(0, 200)}`);
        found.push(...page.problems);
      };

      await plan(visit);

      for (const url of new Set(requests))
        found.push(`the page made a network request (${url.slice(0, 120)}); it must make none`);
      for (const message of new Set(dialogs)) found.push(`the page opened a dialog ("${message.slice(0, 80)}")`);

      return found;
    },
    { signal }
  );
}

const capped = (problems: string[]) => {
  const unique = [...new Set(problems)];

  return unique.length > MAX_PROBLEMS
    ? [...unique.slice(0, MAX_PROBLEMS), `and ${unique.length - MAX_PROBLEMS} more`]
    : unique;
};

/**
 * Checks a theme with \`checkPageTheme\` (its problems come back without opening a browser), then drives every page kind
 * with it, as the check wrote it back, through its contract in a headless browser, with every network request blocked
 * and recorded: four fixtures a kind (small, large at the length limits, right-to-left, hostile) at 320 to 1024 px, by
 * pointer and by keyboard, with reduced motion, and the large fixture just below and at each width the theme's media
 * queries change at; then measures each kind's height at several sizes at 360 px. Besides text, layout, contrast and
 * focus, it checks that the browser parsed as many rules as the check did and that lists show their items in their
 * order. Problems are worded for the model, which gets them back for a repair. An empty theme runs the base stylesheet
 * alone; \`signal\` stops the run.
 */
export async function verifyPageTheme(
  openContext: OpenBrowserContext,
  css: string,
  signal?: AbortSignal
): Promise<TPageThemeReport> {
  const heights: TPageHeights = {};
  const checked = css.trim() ? checkPageTheme(css) : null;
  if (checked?.problems.length) return { ok: false, problems: checked.problems, heights };
  const theme = { css: checked?.css ?? '', heights: {} };
  const covered = new Set(RUNS.map((run) => run.width));
  const breakpointRuns: Run[] = [
    ...new Set((checked?.breakpoints ?? []).flatMap((width) => [width - 1, width]).filter((width) => width >= 320))
  ]
    .filter((width) => !covered.has(width))
    .map((width) => ({ name: 'large', width, mode: 'pointer', layout: true, contrast: true }));

  const problems = await inHarness(
    openContext,
    theme,
    checked,
    async (visit) => {
      for (const kind of PAGE_KINDS)
        for (const run of [...RUNS, ...breakpointRuns]) {
          const data = PAGE_FIXTURES[kind][run.name] as TPageData;
          await visit(
            `${kind} page, ${run.name} fixture, ${run.width} px, ${run.mode}${run.still ? ', reduced motion' : ''}`,
            data,
            run.width,
            FRAME_HEIGHT,
            (page) => play(page, data, run),
            run.still
          );
        }

      for (const { key, size, data } of pageHeightFixtures()) {
        await visit(`height of ${key} at size ${size}`, data, 360, 200, async (page) => {
          (heights[key] ??= {})[String(size)] = await measure(page, data);
        });
      }
    },
    signal
  );
  const found = capped(problems);

  return { ok: found.length === 0, problems: found, heights };
}

/**
 * Drives pages built from real lessons with the base stylesheet through the same checks as \`verifyPageTheme\`, at
 * phone, tablet and desktop widths, right-to-left and with reduced motion; returns their problems, empty when none.
 */
export async function verifyLessonPages(
  openContext: OpenBrowserContext,
  pages: Array<{ lesson: string; data: TPageData }>,
  signal?: AbortSignal
): Promise<string[]> {
  const problems = await inHarness(
    openContext,
    { css: '', heights: {} },
    null,
    async (visit) => {
      for (const { lesson, data } of pages)
        for (const run of LESSON_RUNS) {
          const shown = run.name === 'rtl' ? ({ ...data, dir: 'rtl' } as TPageData) : data;
          await visit(
            `${lesson} ${data.kind} page, ${run.width} px, ${run.mode}${run.name === 'rtl' ? ', right-to-left' : ''}${run.still ? ', reduced motion' : ''}`,
            shown,
            run.width,
            FRAME_HEIGHT,
            (page) => play(page, shown, run),
            run.still
          );
        }
    },
    signal
  );

  return capped(problems);
}
