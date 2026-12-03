import { KIT_CSS, KIT_SCRIPT } from './html-page-kit-templates';

/**
 * The fixed half of every HTML page code builds: the base stylesheet of each page kind (the default look, and the class
 * names a theme restyles) and the script that renders its data. Pages carry no text of their own: every word comes from
 * the data the script reads from #page-data. Nothing here is generated; a model only ever writes a theme stylesheet that
 * loads after it.
 */

const COMMON_CSS = `:root{--cio-ink:#1c2333;--cio-muted:#4a5466;--cio-line:#cfd6e2;--cio-edge:#858fa1;--cio-accent:#2f55c7;--cio-on-accent:#fff;--cio-soft:#edf1fc;--cio-surface:#fff;--cio-ok:#13683f;--cio-ok-bg:#e6f4ec;--cio-bad:#b3261e;--cio-bad-bg:#fceceb;--cio-radius:10px;--cio-font:system-ui,-apple-system,"Segoe UI",Roboto,"Helvetica Neue",Arial,sans-serif}
*{box-sizing:border-box}
html,body{background:#fff}
body{margin:0;color:var(--cio-ink);font:16px/1.45 var(--cio-font)}
.cio-page{max-width:880px;margin:0 auto;padding:20px 16px 24px;overflow-wrap:anywhere}
.cio-title{font-size:1.25rem;line-height:1.3;margin:0 0 6px}
.cio-subtitle{color:var(--cio-muted);margin:0 0 14px}
.cio-heading{font-size:1.05rem;line-height:1.3;margin:20px 0 10px}
.cio-label{font-weight:600;margin:14px 0 6px}
.cio-btn{min-height:44px;padding:9px 20px;font:inherit;font-weight:600;border:2px solid var(--cio-accent);border-radius:var(--cio-radius);cursor:pointer;background:var(--cio-accent);color:var(--cio-on-accent)}
.cio-btn-alt{background:var(--cio-surface);color:var(--cio-accent)}
.cio-chips{display:flex;flex-wrap:wrap;gap:6px;margin:0;padding:0;list-style:none}
.cio-chip{padding:3px 10px;border-radius:999px;background:var(--cio-soft);color:var(--cio-ink);font-size:.9rem}
.cio-list{margin:0;padding-inline-start:22px}
.cio-list li{margin:4px 0}
.cio-card{background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius);padding:12px 14px}
button:focus-visible,input:focus-visible,summary:focus-visible,[tabindex]:focus-visible{outline:3px solid var(--cio-ink);outline-offset:2px}
[hidden]{display:none!important}
`;

const KIND_CSS = {
  practice: `.cio-bar{display:flex;flex-wrap:wrap;justify-content:space-between;gap:4px 12px;color:var(--cio-muted);margin:0 0 14px}
.cio-bar p,.cio-prompt{margin:0}
.cio-prompt{margin:0 0 10px;font-weight:600}
.cio-grid{display:grid;grid-template-columns:1fr 1fr;gap:10px 16px}
@media (max-width:560px){.cio-grid{grid-template-columns:1fr}}
.cio-col{display:flex;flex-direction:column;gap:8px;min-width:0}
.cio-item{display:flex;align-items:center;gap:10px;width:100%;min-height:44px;padding:9px 12px;font:inherit;color:inherit;text-align:start;background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius);cursor:pointer}
.cio-item span{flex:1;min-width:0}
.cio-item[aria-pressed=true]{border-color:var(--cio-accent);background:var(--cio-soft)}
.cio-tag{flex:none;min-width:24px;height:24px;padding:0 6px;border-radius:12px;display:inline-flex;align-items:center;justify-content:center;font-size:.8rem;font-style:normal;font-weight:700;color:var(--cio-on-accent);background:var(--cio-accent)}
.cio-tag:empty{background:transparent;border:2px dashed var(--cio-line)}
.cio-steps{display:flex;flex-direction:column;gap:8px}
.cio-step{display:flex;align-items:center;gap:8px;padding-block:6px;padding-inline:12px 6px;border:2px solid var(--cio-line);border-radius:var(--cio-radius);background:var(--cio-surface)}
.cio-step span{flex:1;min-width:0}
.cio-move{flex:none;width:40px;height:40px;display:inline-flex;align-items:center;justify-content:center;background:var(--cio-surface);color:var(--cio-accent);border:2px solid var(--cio-line);border-radius:8px;cursor:pointer}
.cio-move svg{width:18px;height:18px}
.cio-practice [data-correct=true]{border-color:var(--cio-ok);background:var(--cio-ok-bg)}
.cio-practice [data-correct=false]{border-color:var(--cio-bad);background:var(--cio-bad-bg)}
.cio-foot{display:flex;flex-wrap:wrap;align-items:center;gap:10px;margin-top:16px}
.cio-result{margin:0;font-weight:600}
.cio-result:empty{display:none}
`,
  recap: `.cio-slide{min-height:160px;padding:22px 20px;border:2px solid var(--cio-line);border-radius:var(--cio-radius);background:var(--cio-surface)}
.cio-kicker{color:var(--cio-muted);margin:0 0 8px;font-weight:600}
.cio-slide .cio-title{font-size:1.5rem}
.cio-slide-title{font-size:1.2rem;line-height:1.3;margin:0 0 4px}
.cio-nav{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:10px;margin-top:14px}
.cio-counter{margin:0 auto;color:var(--cio-muted);font-variant-numeric:tabular-nums}
`,
  reference: `.cio-filter-row{display:flex;flex-direction:column;gap:4px;margin:0 0 6px;font-weight:600}
.cio-filter{font:inherit;font-weight:400;width:100%;min-height:44px;padding:8px 12px;border:2px solid var(--cio-edge);border-radius:var(--cio-radius);background:var(--cio-surface);color:var(--cio-ink)}
.cio-entries{display:flex;flex-direction:column;gap:8px}
.cio-entry{background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius);padding:10px 14px}
.cio-entry h3{font-size:1rem;line-height:1.3;margin:0 0 8px}
.cio-term{font-weight:700;margin:0 0 2px}
.cio-meaning{margin:0}
.cio-from{margin:6px 0 0;color:var(--cio-muted);font-size:.875rem}
.cio-proc>summary{display:flex;flex-direction:column;justify-content:center;gap:2px;min-height:44px;cursor:pointer;list-style-position:inside}
.cio-proc>summary::-webkit-details-marker{display:none}
.cio-proc-title{font-weight:700}
.cio-proc .cio-from{margin:0}
.cio-proc[open]>summary{margin-bottom:8px}
.cio-steplist{margin:0;padding-inline-start:22px}
.cio-steplist li{margin:4px 0}
.cio-step-heading{font-weight:600}
.cio-step-body{display:block}
.cio-table{border-collapse:collapse;width:100%}
.cio-table th,.cio-table td{padding:6px 8px;border-bottom:1px solid var(--cio-line);text-align:start;vertical-align:top}
.cio-cell-label{display:none}
@media (max-width:560px){.cio-table thead{display:none}.cio-table,.cio-table tbody,.cio-table tr,.cio-table th,.cio-table td{display:block}.cio-table tr{padding:6px 0;border-bottom:1px solid var(--cio-line)}.cio-table th,.cio-table td{border:0;padding:2px 0}.cio-table td{display:flex;justify-content:space-between;gap:12px}.cio-cell-label{display:inline;color:var(--cio-muted)}}
.cio-empty{color:var(--cio-muted);margin:12px 0 0}
.cio-more{margin-top:8px}
`,
  map: `.cio-hint{color:var(--cio-muted);margin:0 0 12px}
.cio-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
@media (min-width:768px){.cio-layout{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}.cio-layout>.cio-detail{position:sticky;top:12px}}
.cio-sections{display:flex;flex-direction:column;gap:16px}
.cio-map-section{border-inline-start:3px solid var(--cio-accent);padding-inline-start:12px}
.cio-map-section .cio-heading{margin:0 0 8px}
.cio-nodes{display:flex;flex-direction:column;gap:6px}
.cio-node{min-height:44px;padding:8px 12px;font:inherit;text-align:start;color:var(--cio-ink);background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius);cursor:pointer}
.cio-node[aria-pressed=true]{border-color:var(--cio-accent);background:var(--cio-soft)}
.cio-node-plain{margin:0;padding:8px 14px;color:var(--cio-muted)}
.cio-section-toggle{display:flex;flex-direction:column;align-items:flex-start;gap:2px;width:100%;min-height:44px;padding:6px 0;font:inherit;text-align:start;color:inherit;background:none;border:0;cursor:pointer}
.cio-count{font-size:.875rem;font-weight:400;color:var(--cio-muted)}
.cio-detail{margin:0}
.cio-detail h3{margin:0;font-size:1.05rem;line-height:1.3}
`,
  dashboard: `.cio-switch{display:flex;flex-wrap:wrap;align-items:center;gap:8px;margin:0 0 14px}
.cio-switch p{margin:0;font-weight:600}
.cio-measure,.cio-set{min-height:44px;padding:8px 14px;font:inherit;border:2px solid var(--cio-edge);border-radius:999px;background:var(--cio-surface);color:var(--cio-ink);cursor:pointer}
.cio-measure[aria-pressed=true],.cio-set[aria-pressed=true]{border-color:var(--cio-accent);background:var(--cio-accent);color:var(--cio-on-accent)}
.cio-figures{display:flex;flex-direction:column;gap:12px}
.cio-figure{display:grid;grid-template-columns:minmax(0,1fr) auto;gap:4px 12px;align-items:baseline}
.cio-figure-label,.cio-figure-value{margin:0}
.cio-figure-value{font-weight:700;font-size:1.15rem;font-variant-numeric:tabular-nums}
.cio-track{grid-column:1 / -1;display:block;width:100%;height:10px}
@media (max-width:560px){.cio-figure{grid-template-columns:1fr}}
.cio-track-bg{fill:var(--cio-soft)}
.cio-fill{fill:var(--cio-accent)}
`,
  ...KIT_CSS
} as const;

export type TPageTemplateKind = keyof typeof KIND_CSS;

/** The base stylesheet of a page kind: the shared rules and the kind's own, which a theme loads after. */
export function pageBaseCss(kind: TPageTemplateKind): string {
  return COMMON_CSS + KIND_CSS[kind];
}

/** Every base rule of every kind, as a theme request shows them. */
export const ALL_BASE_CSS = COMMON_CSS + Object.values(KIND_CSS).join('');

const PRELUDE = String.raw`var data = JSON.parse(document.getElementById('page-data').textContent);
var L = data.labels;
var root = document.querySelector('[data-page]');
document.documentElement.lang = data.lang;
document.documentElement.dir = data.dir;
function el(tag, attrs, text) {
  var node = document.createElement(tag);
  for (var key in attrs) node.setAttribute(key, attrs[key]);
  if (text != null) node.textContent = text;
  return node;
}
function svg(tag, attrs) {
  var node = document.createElementNS('http://www.w3.org/2000/svg', tag);
  for (var key in attrs) node.setAttribute(key, attrs[key]);
  return node;
}
function fill(text, values) {
  return text.replace(/\{(\w+)\}/g, function (all, key) { return key in values ? String(values[key]) : all; });
}
function clear(node) { while (node.firstChild) node.removeChild(node.firstChild); }
function list(parent, items) {
  var ul = el('ul', { class: 'cio-list' });
  items.forEach(function (item) { ul.appendChild(el('li', {}, item)); });
  parent.appendChild(ul);
}
function chips(parent, items) {
  var ul = el('ul', { class: 'cio-chips' });
  items.forEach(function (item) { ul.appendChild(el('li', { class: 'cio-chip' }, item)); });
  parent.appendChild(ul);
}
`;

const KIND_SCRIPT = {
  practice: String.raw`var round = 0, state = 'playing', pairs = {}, selected = null, order = [], meanings = [], scores = [];
function shuffled(ids) {
  var copy = ids.slice();
  for (var i = copy.length - 1; i > 0; i--) {
    var j = Math.floor(Math.random() * (i + 1)), t = copy[i];
    copy[i] = copy[j];
    copy[j] = t;
  }
  if (copy.join() === ids.join()) copy.push(copy.shift());
  return copy;
}
function arrow(up) {
  var icon = svg('svg', { viewBox: '0 0 24 24', 'aria-hidden': 'true' });
  icon.appendChild(svg('path', { d: up ? 'M12 5l-7 7h4.5v7h5v-7H19z' : 'M12 19l7-7h-4.5V5h-5v7H5z', fill: 'currentColor' }));
  return icon;
}
function current() { return data.rounds[round]; }
function find(items, id) { return items.filter(function (x) { return x.id === id; })[0]; }
function begin(index) {
  round = index;
  state = 'playing';
  pairs = {};
  selected = null;
  var r = current();
  if (r.type === 'match') meanings = shuffled(r.pairs.map(function (p) { return p.id; }));
  else order = shuffled(r.steps.map(function (s) { return s.id; }));
  render();
}
function score() {
  var r = current(), right = 0, items = r.type === 'match' ? r.pairs : r.steps;
  items.forEach(function (item, index) {
    if (r.type === 'match' ? pairs[item.id] === item.id : order[index] === item.id) right++;
  });
  return { correct: right, total: items.length };
}
function partnerOf(meaningId) {
  for (var key in pairs) if (pairs[key] === meaningId) return key;
  return null;
}
function pairNumber(termId) {
  var r = current(), n = 0;
  for (var i = 0; i < r.pairs.length; i++) {
    if (pairs[r.pairs[i].id]) n++;
    if (r.pairs[i].id === termId) return pairs[termId] ? String(n) : '';
  }
  return '';
}
function render(focus) {
  var r = current(), checked = state === 'checked', playing = state !== 'done';
  root.setAttribute('data-state', state);
  root.setAttribute('data-round', String(round));
  clear(root);
  root.appendChild(el('h1', { class: 'cio-title' }, data.title));
  var bar = el('div', { class: 'cio-bar' });
  if (playing) bar.appendChild(el('p', {}, r.type === 'match' ? L.matchInstruction : L.orderInstruction));
  if (playing && data.rounds.length > 1) bar.appendChild(el('p', {}, fill(L.round, { n: round + 1, total: data.rounds.length })));
  root.appendChild(bar);
  if (playing && r.type === 'match') {
    var grid = el('div', { class: 'cio-grid' }), terms = el('div', { class: 'cio-col' }), defs = el('div', { class: 'cio-col' });
    r.pairs.forEach(function (p) {
      var b = el('button', { type: 'button', class: 'cio-item', 'data-term': p.id, 'aria-pressed': String(selected === p.id) });
      if (pairs[p.id]) b.setAttribute('data-paired', pairs[p.id]);
      if (checked) b.setAttribute('data-correct', String(pairs[p.id] === p.id));
      b.appendChild(el('span', {}, p.term));
      b.appendChild(el('i', { class: 'cio-tag', 'aria-hidden': 'true' }, pairNumber(p.id)));
      b.addEventListener('click', function () {
        if (state !== 'playing') return;
        selected = selected === p.id ? null : p.id;
        render('[data-term="' + p.id + '"]');
      });
      terms.appendChild(b);
    });
    meanings.forEach(function (meaningId) {
      var partner = partnerOf(meaningId);
      var b = el('button', { type: 'button', class: 'cio-item', 'data-meaning': meaningId });
      b.appendChild(el('i', { class: 'cio-tag', 'aria-hidden': 'true' }, partner ? pairNumber(partner) : ''));
      b.appendChild(el('span', {}, find(r.pairs, meaningId).meaning));
      b.addEventListener('click', function () {
        if (state !== 'playing' || !selected) return;
        var earlier = partnerOf(meaningId);
        if (earlier) delete pairs[earlier];
        pairs[selected] = meaningId;
        selected = null;
        render('[data-meaning="' + meaningId + '"]');
      });
      defs.appendChild(b);
    });
    grid.appendChild(terms);
    grid.appendChild(defs);
    root.appendChild(grid);
  }
  if (playing && r.type === 'order') {
    root.appendChild(el('p', { class: 'cio-prompt' }, r.prompt));
    var steps = el('div', { class: 'cio-steps' });
    order.forEach(function (stepId, index) {
      var row = el('div', { class: 'cio-step', 'data-step': stepId });
      if (checked) row.setAttribute('data-correct', String(r.steps[index].id === stepId));
      row.appendChild(el('span', {}, find(r.steps, stepId).text));
      [['up', L.moveUp, -1], ['down', L.moveDown, 1]].forEach(function (m) {
        var b = el('button', { type: 'button', class: 'cio-move', 'data-move': m[0], 'aria-label': m[1] });
        b.appendChild(arrow(m[0] === 'up'));
        b.addEventListener('click', function () {
          var from = order.indexOf(stepId), to = from + m[2];
          if (state !== 'playing' || to < 0 || to >= order.length) return;
          order[from] = order[to];
          order[to] = stepId;
          render('[data-step="' + stepId + '"] [data-move="' + m[0] + '"]');
        });
        row.appendChild(b);
      });
      steps.appendChild(row);
    });
    root.appendChild(steps);
  }
  var foot = el('div', { class: 'cio-foot' });
  var result = el('p', { class: 'cio-result', 'data-result': '', 'aria-live': 'polite' });
  var shown = checked ? score() : null;
  if (state === 'done') {
    shown = scores.reduce(function (sum, x) { return { correct: sum.correct + x.correct, total: sum.total + x.total }; }, { correct: 0, total: 0 });
  }
  if (shown) {
    result.setAttribute('data-correct', String(shown.correct));
    result.setAttribute('data-total', String(shown.total));
    result.textContent = fill(L.result, shown);
  }
  function action(name, text, alt, run) {
    var b = el('button', { type: 'button', class: alt ? 'cio-btn cio-btn-alt' : 'cio-btn', 'data-action': name }, text);
    b.addEventListener('click', run);
    foot.appendChild(b);
  }
  if (state === 'playing') action('check', L.check, false, function () {
    scores[round] = score();
    state = 'checked';
    render('[data-action="next"]');
  });
  if (checked && shown.correct < shown.total) action('retry', L.retry, true, function () {
    if (current().type === 'match') for (var key in pairs) if (pairs[key] !== key) delete pairs[key];
    state = 'playing';
    render('[data-action="check"]');
  });
  if (checked) action('next', L.next, false, function () {
    if (round + 1 < data.rounds.length) return begin(round + 1);
    state = 'done';
    render('[data-action="restart"]');
  });
  if (state === 'done') action('restart', L.restart, false, function () {
    scores = [];
    begin(0);
  });
  foot.appendChild(result);
  root.appendChild(foot);
  var target = focus && root.querySelector(focus);
  if (target) target.focus();
}
begin(0);
`,
  recap: String.raw`var slides = [{ type: 'title' }];
data.sections.forEach(function (section) { slides.push({ type: 'section', section: section }); });
if (data.outcomes.length) slides.push({ type: 'outcomes' });
var at = 0;
function go(index, focus) {
  if (index < 0 || index >= slides.length) return;
  at = index;
  render(focus);
}
function render(focus) {
  var s = slides[at], counter = fill(L.slide, { n: at + 1, total: slides.length });
  root.setAttribute('data-state', 'ready');
  root.setAttribute('data-slide', String(at));
  clear(root);
  var slide = el('section', { class: 'cio-slide', 'data-slide': String(at), 'aria-label': counter });
  if (s.type === 'title') {
    slide.appendChild(el('p', { class: 'cio-kicker' }, L.title));
    slide.appendChild(el('h1', { class: 'cio-title' }, data.title));
    list(slide, data.sections.map(function (section) { return section.title; }));
  } else if (s.type === 'section') {
    slide.appendChild(el('h2', { class: 'cio-slide-title' }, s.section.title));
    slide.appendChild(el('p', { class: 'cio-label' }, L.youCanNow));
    list(slide, s.section.points);
    if (s.section.terms.length) {
      slide.appendChild(el('p', { class: 'cio-label' }, L.keyTerms));
      chips(slide, s.section.terms);
    }
  } else {
    slide.appendChild(el('h2', { class: 'cio-slide-title' }, L.outcomes));
    list(slide, data.outcomes);
  }
  root.appendChild(slide);
  var nav = el('div', { class: 'cio-nav' });
  var prev = el('button', { type: 'button', class: 'cio-btn cio-btn-alt', 'data-action': 'prev' }, L.previous);
  var next = el('button', { type: 'button', class: 'cio-btn', 'data-action': 'next' }, L.next);
  prev.hidden = at === 0;
  next.hidden = at === slides.length - 1;
  prev.addEventListener('click', function () { go(at - 1, at - 1 === 0 ? 'next' : 'prev'); });
  next.addEventListener('click', function () { go(at + 1, at + 1 === slides.length - 1 ? 'prev' : 'next'); });
  nav.appendChild(prev);
  nav.appendChild(el('p', { class: 'cio-counter', 'data-counter': '' }, counter));
  nav.appendChild(next);
  root.appendChild(nav);
  var target = focus && root.querySelector('[data-action="' + focus + '"]');
  if (target) target.focus();
}
root.addEventListener('keydown', function (event) {
  var forward = data.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  var back = data.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (event.key === forward) go(at + 1, at + 1 === slides.length - 1 ? 'prev' : 'next');
  if (event.key === back) go(at - 1, at - 1 === 0 ? 'next' : 'prev');
});
render();
`,
  reference: String.raw`function norm(text) { return String(text).toLocaleLowerCase().replace(/\s+/g, ' ').trim(); }
var groups = [];
function entry(build) {
  var node = el('div', { class: 'cio-entry', 'data-entry': '' });
  build(node);
  return node;
}
function group(title, entries) {
  if (!entries.length) return null;
  var section = el('section', { class: 'cio-group' });
  section.appendChild(el('h2', { class: 'cio-heading' }, title));
  var holder = el('div', { class: 'cio-entries' });
  entries.forEach(function (node) { holder.appendChild(node); });
  section.appendChild(holder);
  root.appendChild(section);
  groups.push({ section: section, entries: entries });
  return section;
}
var fold = data.fold || {};
var expanded = { terms: fold.terms === undefined, procedures: fold.procedures === undefined };
function folded(node) { var list = node.getAttribute('data-folded'); return !!list && !expanded[list]; }
function foldAt(list, node, index) {
  if (fold[list] === undefined || index < fold[list]) return;
  node.setAttribute('data-folded', list);
  node.hidden = true;
}
root.setAttribute('data-state', 'ready');
root.appendChild(el('h1', { class: 'cio-title' }, L.title));
root.appendChild(el('p', { class: 'cio-subtitle' }, data.title));
var label = el('label', { class: 'cio-filter-row' });
label.appendChild(el('span', {}, L.filter));
var input = el('input', { type: 'search', class: 'cio-filter', 'data-filter': '', autocomplete: 'off' });
label.appendChild(input);
root.appendChild(label);
var terms = group(L.terms, data.terms.map(function (t, index) {
  return entry(function (node) {
    foldAt('terms', node, index);
    node.appendChild(el('p', { class: 'cio-term' }, t.term));
    node.appendChild(el('p', { class: 'cio-meaning' }, t.meaning));
    node.appendChild(el('p', { class: 'cio-from' }, fill(L.taughtIn, { lesson: t.lesson })));
  });
}));
var procedures = group(L.procedures, data.procedures.map(function (p, index) {
  return entry(function (node) {
    foldAt('procedures', node, index);
    var details = el('details', { class: 'cio-proc', 'data-procedure': p.id });
    var summary = el('summary', {});
    summary.appendChild(el('span', { class: 'cio-proc-title' }, p.title));
    summary.appendChild(el('span', { class: 'cio-from' }, fill(L.taughtIn, { lesson: p.lesson })));
    details.appendChild(summary);
    var ol = el('ol', { class: 'cio-steplist' });
    p.steps.forEach(function (step) {
      var li = el('li', {});
      li.appendChild(el('span', { class: 'cio-step-heading' }, step.heading));
      if (step.body) li.appendChild(el('span', { class: 'cio-step-body' }, step.body));
      ol.appendChild(li);
    });
    details.appendChild(ol);
    node.appendChild(details);
  });
}));
group(L.figures, data.tables.map(function (t) {
  return entry(function (node) {
    if (t.caption) node.appendChild(el('h3', {}, t.caption));
    var table = el('table', { class: 'cio-table' });
    var head = el('thead', {}), row = el('tr', {});
    row.appendChild(el('th', { scope: 'col' }, t.label));
    t.columns.forEach(function (column) { row.appendChild(el('th', { scope: 'col' }, column)); });
    head.appendChild(row);
    table.appendChild(head);
    var body = el('tbody', {});
    t.rows.forEach(function (r) {
      var tr = el('tr', {});
      tr.appendChild(el('th', { scope: 'row' }, r.label));
      r.values.forEach(function (value, index) {
        var td = el('td', {});
        td.appendChild(el('span', { class: 'cio-cell-label' }, t.columns[index]));
        td.appendChild(el('span', {}, value));
        tr.appendChild(td);
      });
      body.appendChild(tr);
    });
    table.appendChild(body);
    node.appendChild(table);
  });
}));
var more = [];
[['terms', terms], ['procedures', procedures]].forEach(function (pair) {
  var list = pair[0];
  if (!pair[1] || expanded[list]) return;
  var button = el('button', { type: 'button', class: 'cio-btn cio-btn-alt cio-more', 'data-action': 'more', 'data-more': list }, fill(L.showAll, { n: data[list].length }));
  button.addEventListener('click', function () {
    expanded[list] = true;
    filter();
  });
  pair[1].appendChild(button);
  more.push({ list: list, button: button });
});
var empty = el('p', { class: 'cio-empty', 'data-empty': '', hidden: '' }, L.noMatches);
root.appendChild(empty);
function filter() {
  var query = norm(input.value), shown = 0;
  more.forEach(function (m) { m.button.hidden = expanded[m.list] || !!query; });
  groups.forEach(function (g) {
    var any = false;
    g.entries.forEach(function (node) {
      var hit = query ? norm(node.textContent).indexOf(query) >= 0 : !folded(node);
      node.hidden = !hit;
      if (hit) { any = true; shown++; }
      var details = node.querySelector('details');
      if (!details) return;
      var inside = !!query && hit && norm(details.querySelector('summary').textContent).indexOf(query) < 0;
      if (inside && !details.open) { details.open = true; details.setAttribute('data-opened', ''); }
      if (!inside && details.hasAttribute('data-opened')) { details.open = false; details.removeAttribute('data-opened'); }
    });
    g.section.hidden = !any;
  });
  empty.hidden = shown > 0;
}
input.addEventListener('input', filter);
`,
  map: String.raw`root.setAttribute('data-state', 'ready');
root.appendChild(el('h1', { class: 'cio-title' }, L.title));
root.appendChild(el('p', { class: 'cio-subtitle' }, data.title));
var hint = el('p', { class: 'cio-hint', 'data-hint': '' }, L.hint);
root.appendChild(hint);
var layout = el('div', { class: 'cio-layout' });
var map = el('div', { class: 'cio-sections' });
var detail = el('div', { class: 'cio-detail cio-card', 'data-detail': '', 'aria-live': 'polite' });
var wide = window.matchMedia('(min-width: 768px)');
var chosen = null;
function place() {
  var button = chosen && root.querySelector('button[data-node="' + chosen.id + '"]');
  if (wide.matches || !button) layout.appendChild(detail);
  else button.parentNode.insertBefore(detail, button.nextSibling);
}
var parts = [], partOf = {}, accordion = null;
function update(open) {
  parts.forEach(function (part) {
    part.open = part === open;
    part.nodes.hidden = accordion && !part.open;
    if (part.toggle) part.toggle.setAttribute('aria-expanded', String(!accordion || part.open));
  });
}
function heading(part) {
  clear(part.heading);
  part.toggle = null;
  if (!accordion) {
    part.heading.textContent = part.section.title;
    return;
  }
  part.toggle = el('button', { type: 'button', class: 'cio-section-toggle', 'data-section': String(part.index), 'aria-expanded': 'false' });
  part.toggle.appendChild(el('span', { class: 'cio-section-name' }, part.section.title));
  part.toggle.appendChild(el('span', { class: 'cio-count' }, fill(L.lessons, { n: part.section.lessons.length })));
  part.toggle.addEventListener('click', function () {
    update(part);
    if (part.first && (!chosen || partOf[chosen.id] !== part)) select(part.first);
  });
  part.heading.appendChild(part.toggle);
}
function mode(on) {
  if (on === accordion) return;
  accordion = on;
  parts.forEach(heading);
  update(chosen ? partOf[chosen.id] : parts[0]);
}
function arrange() {
  if (!data.accordion) return mode(false);
  if (!wide.matches) return mode(true);
  mode(false);
  mode(document.documentElement.scrollHeight > window.innerHeight + 1);
}
function select(lesson) {
  chosen = lesson;
  if (accordion && !partOf[lesson.id].open) update(partOf[lesson.id]);
  root.setAttribute('data-selected', lesson.id);
  [].forEach.call(root.querySelectorAll('button.cio-node'), function (node) {
    node.setAttribute('aria-pressed', String(node.getAttribute('data-node') === lesson.id));
  });
  clear(detail);
  detail.setAttribute('data-node', lesson.id);
  detail.appendChild(el('h3', {}, lesson.title));
  if (lesson.points.length) {
    detail.appendChild(el('p', { class: 'cio-label' }, L.objectives));
    list(detail, lesson.points);
  }
  if (lesson.terms.length) {
    detail.appendChild(el('p', { class: 'cio-label' }, L.keyTerms));
    chips(detail, lesson.terms);
  }
  place();
}
var first = null;
data.sections.forEach(function (section, index) {
  var box = el('section', { class: 'cio-map-section' });
  var nodes = el('div', { class: 'cio-nodes' });
  var part = { index: index, section: section, heading: el('h2', { class: 'cio-heading' }), nodes: nodes, first: null, open: true, toggle: null };
  parts.push(part);
  box.appendChild(part.heading);
  section.lessons.forEach(function (lesson) {
    if (!lesson.points.length && !lesson.terms.length) {
      nodes.appendChild(el('p', { class: 'cio-node-plain' }, lesson.title));
      return;
    }
    var button = el('button', { type: 'button', class: 'cio-node', 'data-node': lesson.id, 'aria-pressed': 'false' }, lesson.title);
    button.addEventListener('click', function () { select(lesson); });
    nodes.appendChild(button);
    partOf[lesson.id] = part;
    if (!part.first) part.first = lesson;
    if (!first) first = lesson;
  });
  box.appendChild(nodes);
  map.appendChild(box);
});
layout.appendChild(map);
layout.appendChild(detail);
root.appendChild(layout);
mode(false);
if (first) select(first);
else detail.hidden = true;
arrange();
if (wide.addEventListener) wide.addEventListener('change', function () { place(); arrange(); });
`,
  dashboard: String.raw`root.setAttribute('data-state', 'ready');
root.appendChild(el('h1', { class: 'cio-title' }, data.title));
var group = 0, measure = 0;
function switcher(cls, hook, items, pick) {
  var box = el('div', { class: 'cio-switch', role: 'group', 'aria-label': L.measure });
  items.forEach(function (item, index) {
    var attrs = { type: 'button', class: cls, 'aria-pressed': 'false' };
    attrs[hook] = item.id;
    var button = el('button', attrs, item.name);
    button.addEventListener('click', function () { pick(index); });
    box.appendChild(button);
  });
  return box;
}
if (data.groups.length > 1) {
  var groupBox = switcher('cio-set', 'data-group', data.groups, function (index) { group = index; show(); });
  groupBox.setAttribute('aria-label', data.title);
  root.appendChild(groupBox);
}
var choice = switcher('cio-measure', 'data-measure', data.groups[0].measures, function (index) { measure = index; show(); });
choice.insertBefore(el('p', {}, L.measure), choice.firstChild);
root.appendChild(choice);
var figures = el('div', { class: 'cio-figures', 'aria-live': 'polite' });
root.appendChild(figures);
function press(selector, attr, id) {
  [].forEach.call(root.querySelectorAll(selector), function (node) {
    node.setAttribute('aria-pressed', String(node.getAttribute(attr) === id));
  });
}
function show() {
  var g = data.groups[group], m = g.measures[measure];
  var max = Math.max.apply(null, m.values.map(function (value) { return Math.abs(value); })) || 1;
  root.setAttribute('data-shown', g.id + ':' + m.id);
  press('.cio-set', 'data-group', g.id);
  press('.cio-measure', 'data-measure', m.id);
  clear(figures);
  g.rows.forEach(function (label, row) {
    var figure = el('div', { class: 'cio-figure', 'data-figure': String(row) });
    figure.appendChild(el('p', { class: 'cio-figure-label' }, label));
    figure.appendChild(el('p', { class: 'cio-figure-value', 'data-value': '' }, m.shown[row]));
    var track = svg('svg', { class: 'cio-track', viewBox: '0 0 100 10', preserveAspectRatio: 'none', 'aria-hidden': 'true' });
    track.appendChild(svg('rect', { class: 'cio-track-bg', x: '0', y: '0', width: '100', height: '10', rx: '2' }));
    track.appendChild(svg('rect', { class: 'cio-fill', 'data-bar': String(Math.abs(m.values[row]) / max), x: '0', y: '0', width: String(Math.max(1, (Math.abs(m.values[row]) / max) * 100)), height: '10', rx: '2' }));
    figure.appendChild(track);
    figures.appendChild(figure);
  });
}
show();
`,
  ...KIT_SCRIPT
} satisfies Record<TPageTemplateKind, string>;

/** The script of a page kind: the shared helpers, then the kind's own rendering, run once the data element exists. */
export function pageScript(kind: TPageTemplateKind): string {
  return `(function () {\n${PRELUDE}${KIND_SCRIPT[kind]}})();`;
}
