/**
 * The fixed half of the visual kit's pages: the base stylesheet and the script of each kind, which render the data the
 * page carries in #page-data with the shared helpers of `html-page-templates.ts`. Every word comes from that data;
 * only a real change of state is animated, and a learner who prefers reduced motion gets none.
 */

const STILL = '@media (prefers-reduced-motion:reduce){*{transition:none!important}}\n';

export const KIT_CSS = {
  tryit: `.cio-hint{color:var(--cio-muted);margin:0 0 16px}
.cio-pickers{display:flex;flex-direction:column;gap:14px;margin:0 0 16px}
.cio-condition .cio-label{margin:0 0 6px}
.cio-choices{display:flex;flex-wrap:wrap;gap:8px}
.cio-choice{min-height:44px;max-width:100%;padding:8px 16px;font:inherit;text-align:start;color:var(--cio-ink);background:var(--cio-surface);border:2px solid var(--cio-edge);border-radius:22px;cursor:pointer}
.cio-choice[aria-pressed=true]{color:var(--cio-on-accent);background:var(--cio-accent);border-color:var(--cio-accent)}
.cio-outcome{margin:0 0 6px;border-color:var(--cio-accent);border-inline-start-width:6px;transition:background-color .4s}
.cio-outcome[data-fresh]{background:var(--cio-soft);transition:none}
.cio-outcome .cio-label{margin:0 0 4px;color:var(--cio-muted);font-size:.875rem}
.cio-outcome-text{margin:0;font-size:1.125rem;font-weight:600;line-height:1.4}
.cio-outcome[data-silent]{border-color:var(--cio-line);border-style:dashed}
.cio-outcome[data-silent] .cio-outcome-text{color:var(--cio-muted);font-weight:400}
.cio-cases{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.cio-case{display:flex;flex-direction:column;gap:6px;width:100%;min-height:44px;padding:10px 14px;font:inherit;text-align:start;color:var(--cio-ink);background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius);cursor:pointer}
.cio-case[aria-current=true]{border-color:var(--cio-accent);background:var(--cio-soft)}
.cio-case-when{display:flex;flex-wrap:wrap;gap:6px}
.cio-case-when:empty{display:none}
.cio-case-choice{padding:2px 10px;border-radius:999px;background:var(--cio-soft);border:1px solid var(--cio-line);font-size:.875rem;font-weight:600}
.cio-case[aria-current=true] .cio-case-choice{background:var(--cio-surface)}
${STILL}`,
  challenge: `.cio-hint{color:var(--cio-muted);margin:0 0 16px}
.cio-calc{display:grid;grid-template-columns:minmax(0,1fr);gap:16px;margin:0 0 20px}
@media (min-width:720px){.cio-calc{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}}
.cio-inputs{display:flex;flex-direction:column;gap:14px}
.cio-input{display:flex;flex-direction:column;gap:6px;min-width:0}
.cio-field-label{font-weight:600}
.cio-field{display:flex;flex-wrap:wrap;align-items:center;gap:10px}
.cio-num{width:10em;max-width:100%;min-height:44px;padding:8px 12px;font:inherit;font-variant-numeric:tabular-nums;color:var(--cio-ink);background:var(--cio-surface);border:2px solid var(--cio-edge);border-radius:var(--cio-radius)}
.cio-slider{flex:1 1 160px;min-width:0;min-height:44px;margin:0;accent-color:var(--cio-accent)}
.cio-readout{min-width:3ch;font-weight:700;font-variant-numeric:tabular-nums}
.cio-unit{color:var(--cio-muted)}
.cio-toggle-row{display:flex;align-items:center;gap:10px;min-height:44px;font-weight:600;cursor:pointer}
.cio-toggle{flex:none;width:24px;height:24px;margin:0;accent-color:var(--cio-accent)}
.cio-breakdown{padding:14px 16px}
.cio-terms{display:flex;flex-direction:column;gap:12px;margin:0;padding:0;list-style:none}
.cio-term-row{display:flex;flex-wrap:wrap;align-items:baseline;gap:4px 12px}
.cio-term-label{flex:1 1 12em;min-width:0;font-weight:600}
.cio-term-value{flex:none;margin-inline-start:auto;font-weight:600;font-variant-numeric:tabular-nums;text-align:end;white-space:nowrap}
.cio-term-note{flex:1 1 100%;margin:0;color:var(--cio-muted);font-size:.875rem}
.cio-meter{flex:1 1 100%;display:block;height:8px;border-radius:4px;background:var(--cio-soft);overflow:hidden}
.cio-meter-fill{display:block;height:100%;border-radius:4px;background:var(--cio-accent);transition:width .25s ease-out}
.cio-meter-fill[data-sign=neg]{background:var(--cio-bad)}
.cio-total{display:flex;flex-wrap:wrap;align-items:baseline;justify-content:space-between;gap:4px 12px;margin-top:14px;padding-top:12px;border-top:2px solid var(--cio-line)}
.cio-total-label{font-weight:700}
.cio-total-value{padding:0 6px;border-radius:6px;font-size:1.5rem;font-weight:700;font-variant-numeric:tabular-nums;transition:background-color .4s}
.cio-total-value[data-fresh]{background:var(--cio-soft);transition:none}
.cio-goals .cio-heading{margin-top:0}
.cio-progress{margin:0 0 10px;color:var(--cio-muted);font-weight:600}
.cio-goal-list{display:flex;flex-direction:column;gap:8px;margin:0;padding:0;list-style:none}
.cio-goal{display:flex;flex-wrap:wrap;align-items:center;gap:8px 12px;padding:10px 14px;background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius)}
.cio-goal-text{flex:1 1 200px;margin:0}
.cio-goal[data-reached=true]{border-color:var(--cio-ok);background:var(--cio-ok-bg)}
.cio-goal-state{font-weight:700;color:var(--cio-ok)}
.cio-goal-state::before{content:"✓ "}
.cio-foot{display:flex;flex-wrap:wrap;gap:10px;margin-top:16px}
${STILL}`,
  parts: `.cio-hint{color:var(--cio-muted);margin:0 0 16px}
.cio-parts-layout{display:grid;grid-template-columns:minmax(0,1fr);gap:16px}
@media (min-width:768px){.cio-parts-layout{grid-template-columns:minmax(0,1fr) minmax(0,1fr);align-items:start}.cio-parts-layout>.cio-part-card{position:sticky;top:12px}}
.cio-tree{min-width:0}
.cio-whole{display:inline-block;max-width:100%;margin:0;padding:6px 14px;border-radius:var(--cio-radius);color:var(--cio-surface);background:var(--cio-ink);font-weight:700}
.cio-branch{margin:0;padding:6px 0 0;padding-inline-start:18px;list-style:none;border-inline-start:2px solid var(--cio-line);margin-inline-start:14px}
.cio-branch>li{margin:0 0 8px}
.cio-branch>li:last-child{margin:0}
.cio-part{min-height:44px;max-width:100%;padding:8px 14px;font:inherit;text-align:start;color:var(--cio-ink);background:var(--cio-surface);border:2px solid var(--cio-line);border-radius:var(--cio-radius);cursor:pointer;transition:background-color .25s,border-color .25s,color .25s}
.cio-part[data-path=true]{border-color:var(--cio-accent)}
.cio-part[aria-current=true]{color:var(--cio-on-accent);background:var(--cio-accent);border-color:var(--cio-accent)}
.cio-branch .cio-part-card{margin:8px 0 0}
.cio-part-card{transition:background-color .4s}
.cio-part-card[data-fresh]{background:var(--cio-soft);transition:none}
.cio-counter{margin:0 0 4px;color:var(--cio-muted);font-size:.875rem;font-variant-numeric:tabular-nums}
.cio-part-name{margin:0 0 4px;font-size:1.125rem;line-height:1.3}
.cio-path{margin:0 0 10px;color:var(--cio-muted);font-size:.875rem}
.cio-role{margin:0}
.cio-part-card .cio-label{margin:10px 0 6px}
.cio-nav{display:flex;flex-wrap:wrap;gap:10px;margin-top:14px}
${STILL}`
} as const;

const FRESH = String.raw`var still = window.matchMedia('(prefers-reduced-motion: reduce)');
function fresh(node) {
  if (still.matches) return;
  node.setAttribute('data-fresh', '');
  setTimeout(function () { node.removeAttribute('data-fresh'); }, 60);
}
`;

export const KIT_SCRIPT = {
  tryit:
    FRESH +
    String.raw`root.setAttribute('data-state', 'ready');
var picked = data.conditions.map(function (condition, index) { return data.cases[0].when[index] || condition.choices[0].id; });
var choiceText = {};
data.conditions.forEach(function (condition) {
  condition.choices.forEach(function (choice) { choiceText[choice.id] = choice.text; });
});
root.appendChild(el('h1', { class: 'cio-title' }, data.title));
root.appendChild(el('p', { class: 'cio-hint' }, L.hint));
var pickers = el('div', { class: 'cio-pickers' });
data.conditions.forEach(function (condition, index) {
  var names = condition.choices.map(function (choice) { return choice.text; }).join(' / ');
  var group = el('div', { class: 'cio-condition', role: 'group', 'aria-label': condition.label || names });
  if (condition.label) group.appendChild(el('p', { class: 'cio-label' }, condition.label));
  var row = el('div', { class: 'cio-choices' });
  condition.choices.forEach(function (choice) {
    var button = el('button', { type: 'button', class: 'cio-choice', 'data-choice': choice.id, 'aria-pressed': 'false' }, choice.text);
    button.addEventListener('click', function () {
      picked[index] = choice.id;
      show(true);
    });
    row.appendChild(button);
  });
  group.appendChild(row);
  pickers.appendChild(group);
});
root.appendChild(pickers);
var outcome = el('div', { class: 'cio-outcome cio-card', 'data-outcome': '', 'aria-live': 'polite' });
root.appendChild(outcome);
root.appendChild(el('h2', { class: 'cio-heading' }, L.cases));
var cases = el('ul', { class: 'cio-cases' });
data.cases.forEach(function (entry) {
  var item = el('li', {});
  var button = el('button', { type: 'button', class: 'cio-case', 'data-case': entry.id, 'aria-current': 'false' });
  var when = el('span', { class: 'cio-case-when' });
  entry.when.forEach(function (choice) { if (choice) when.appendChild(el('span', { class: 'cio-case-choice' }, choiceText[choice])); });
  button.appendChild(when);
  button.appendChild(el('span', { class: 'cio-case-then' }, entry.then));
  button.addEventListener('click', function () {
    entry.when.forEach(function (choice, index) { if (choice) picked[index] = choice; });
    show(true);
  });
  item.appendChild(button);
  cases.appendChild(item);
});
root.appendChild(cases);
var shown = null;
function matching() {
  return data.cases.filter(function (entry) {
    return entry.when.every(function (choice, index) { return choice === null || choice === picked[index]; });
  })[0] || null;
}
function show(changed) {
  var entry = matching(), key = entry ? entry.id : '';
  root.setAttribute('data-picked', picked.join(' '));
  [].forEach.call(root.querySelectorAll('button[data-choice]'), function (button) {
    button.setAttribute('aria-pressed', String(picked.indexOf(button.getAttribute('data-choice')) >= 0));
  });
  [].forEach.call(root.querySelectorAll('button[data-case]'), function (button) {
    button.setAttribute('aria-current', String(button.getAttribute('data-case') === key));
  });
  clear(outcome);
  outcome.setAttribute('data-shows', key);
  if (entry) outcome.removeAttribute('data-silent');
  else outcome.setAttribute('data-silent', '');
  outcome.appendChild(el('p', { class: 'cio-label' }, L.outcome));
  outcome.appendChild(el('p', { class: 'cio-outcome-text' }, entry ? entry.then : L.silent));
  if (changed && key !== shown) fresh(outcome);
  shown = key;
}
show(false);
`,
  challenge:
    FRESH +
    String.raw`root.setAttribute('data-state', 'ready');
var N = data.numbers, values = Object.create(null), reached = Object.create(null), fields = Object.create(null), last = null;
function same(a, b) { return isFinite(a) && isFinite(b) && Math.abs(a - b) <= 1e-9 * Math.max(1, Math.abs(a), Math.abs(b)); }
function run(program) {
  var stack = [];
  program.forEach(function (step) {
    if (typeof step === 'number') return stack.push(step);
    if (step.charAt(0) === '$') return stack.push(values[step.slice(1)] || 0);
    if (step === 'neg') return stack.push(-stack.pop());
    if (step === '?') {
      var otherwise = stack.pop(), then = stack.pop();
      return stack.push(stack.pop() ? then : otherwise);
    }
    if (/^(max|min):/.test(step)) return stack.push(Math[step.slice(0, 3)].apply(null, stack.splice(stack.length - Number(step.slice(4)))));
    var right = stack.pop(), left = stack.pop();
    stack.push(step === '+' ? left + right : step === '-' ? left - right : step === '*' ? left * right : left / right);
  });
  return stack[0] || 0;
}
function written(value, decimals) {
  var parts = Math.abs(value).toFixed(decimals).split('.'), whole = parts[0];
  if (N.group && whole.length > 3) whole = whole.replace(/\B(?=(\d{3})+(?!\d))/g, N.group === ' ' ? '\u00a0' : N.group);
  return (value < 0 && Number(parts.join('.')) !== 0 ? '\u2212' : '') + whole + (parts[1] ? N.decimal + parts[1] : '');
}
function amount(value) {
  var text = written(value, N.decimals), unit = data.result.unit;
  if (!unit) return text;
  return data.result.unitBefore ? unit + '\u00a0' + text : text + '\u00a0' + unit;
}
function inputOf(key) { return data.inputs.filter(function (input) { return input.id === key; })[0]; }
function places(step) { return Math.max(0, Math.round(-Math.log(step) / Math.LN10)); }
function room(key) {
  var most = Infinity;
  data.limits.forEach(function (limit) {
    if (limit.inputs.indexOf(key) < 0) return;
    var others = limit.inputs.reduce(function (total, other) { return other === key ? total : total + values[other]; }, 0);
    most = Math.min(most, limit.max - others);
  });
  return most;
}
function set(key, value) {
  var input = inputOf(key);
  if (input.control === 'slider') value = Math.min(input.max, Math.max(input.min, value));
  var most = room(key);
  if (value > most) value = Number((Math.floor(most / input.step + 1e-9) * input.step).toFixed(places(input.step)));
  values[key] = value;
}
function start() { data.inputs.forEach(function (input) { values[input.id] = data.example.inputs[input.id]; }); }
start();
root.appendChild(el('h1', { class: 'cio-title' }, data.title));
root.appendChild(el('p', { class: 'cio-hint' }, L.hint));
var calc = el('div', { class: 'cio-calc' });
var inputs = el('div', { class: 'cio-inputs' });
data.inputs.forEach(function (input) {
  var row = el('div', { class: 'cio-input', 'data-input': input.id });
  var fieldId = 'cio-field-' + input.id;
  if (input.control === 'toggle') {
    var toggle = el('label', { class: 'cio-toggle-row' });
    var check = el('input', { type: 'checkbox', class: 'cio-toggle', id: fieldId, 'data-field': input.id });
    check.addEventListener('change', function () {
      set(input.id, check.checked ? 1 : 0);
      update();
    });
    toggle.appendChild(check);
    toggle.appendChild(el('span', {}, input.label));
    row.appendChild(toggle);
    fields[input.id] = { node: check, readout: null };
  } else {
    row.appendChild(el('label', { class: 'cio-field-label', for: fieldId }, input.label));
    var line = el('div', { class: 'cio-field' });
    var slider = input.control === 'slider';
    var attrs = { id: fieldId, type: slider ? 'range' : 'number', class: slider ? 'cio-slider' : 'cio-num', step: String(input.step), 'data-field': input.id };
    if (slider) {
      attrs.min = String(input.min);
      attrs.max = String(input.max);
    } else attrs.inputmode = input.step < 1 ? 'decimal' : 'numeric';
    var field = el('input', attrs);
    field.addEventListener('input', function () {
      if (field.value === '' || !isFinite(Number(field.value))) return;
      set(input.id, Number(field.value));
      update(field);
    });
    line.appendChild(field);
    var readout = slider ? el('span', { class: 'cio-readout', 'aria-hidden': 'true' }) : null;
    if (readout) line.appendChild(readout);
    if (input.unit) line.appendChild(el('span', { class: 'cio-unit' }, input.unit));
    row.appendChild(line);
    fields[input.id] = { node: field, readout: readout };
  }
  inputs.appendChild(row);
});
calc.appendChild(inputs);
var card = el('div', { class: 'cio-breakdown cio-card' });
var terms = el('ul', { class: 'cio-terms' });
var rows = data.terms.map(function (term) {
  var item = el('li', { class: 'cio-term-row', 'data-row': term.id });
  item.appendChild(el('span', { class: 'cio-term-label' }, term.label));
  var value = el('span', { class: 'cio-term-value', 'data-value': '' });
  item.appendChild(value);
  if (term.note) item.appendChild(el('p', { class: 'cio-term-note' }, term.note));
  var track = el('div', { class: 'cio-meter', 'aria-hidden': 'true' });
  var bar = el('span', { class: 'cio-meter-fill' });
  track.appendChild(bar);
  item.appendChild(track);
  terms.appendChild(item);
  return { term: term, value: value, bar: bar };
});
card.appendChild(terms);
var totalRow = el('div', { class: 'cio-total' });
totalRow.appendChild(el('span', { class: 'cio-total-label' }, data.result.label));
var total = el('span', { class: 'cio-total-value', 'data-total': '', 'aria-live': 'polite' });
totalRow.appendChild(total);
card.appendChild(totalRow);
calc.appendChild(card);
root.appendChild(calc);
var goals = el('section', { class: 'cio-goals' });
goals.appendChild(el('h2', { class: 'cio-heading' }, L.goals));
var progress = el('p', { class: 'cio-progress', 'data-progress': '', 'aria-live': 'polite' });
goals.appendChild(progress);
var goalList = el('ol', { class: 'cio-goal-list' });
var goalRows = data.goals.map(function (goal) {
  var item = el('li', { class: 'cio-goal', 'data-goal': goal.id, 'data-reached': 'false' });
  var other = goal.changed[1] ? inputOf(goal.changed[1]).label : '';
  var text = fill(goal.changed.length === 1 ? L.goalOne : L.goalTwo, { input: inputOf(goal.changed[0]).label, other: other, total: amount(goal.total) });
  item.appendChild(el('p', { class: 'cio-goal-text' }, text));
  var state = el('span', { class: 'cio-goal-state', hidden: '' }, L.done);
  item.appendChild(state);
  var show = el('button', { type: 'button', class: 'cio-btn cio-btn-alt', 'data-show': goal.id }, L.showMe);
  show.addEventListener('click', function () {
    data.inputs.forEach(function (input) { values[input.id] = goal.inputs[input.id]; });
    update();
  });
  item.appendChild(show);
  goalList.appendChild(item);
  return { goal: goal, item: item, state: state };
});
goals.appendChild(goalList);
root.appendChild(goals);
var foot = el('div', { class: 'cio-foot' });
var reset = el('button', { type: 'button', class: 'cio-btn cio-btn-alt', 'data-action': 'reset' }, L.reset);
reset.addEventListener('click', function () {
  start();
  update();
});
foot.appendChild(reset);
root.appendChild(foot);
function update(source) {
  var parts = rows.map(function (row) { return run(row.term.program); });
  var sum = parts.reduce(function (a, b) { return a + b; }, 0);
  var largest = Math.max.apply(null, parts.map(Math.abs)) || 1;
  rows.forEach(function (row, index) {
    row.value.textContent = amount(parts[index]);
    row.value.setAttribute('data-value', String(parts[index]));
    row.bar.style.width = (Math.abs(parts[index]) / largest) * 100 + '%';
    row.bar.setAttribute('data-sign', parts[index] < 0 ? 'neg' : 'pos');
  });
  total.textContent = amount(sum);
  total.setAttribute('data-total', String(sum));
  if (last !== null && !same(last, sum)) fresh(total);
  last = sum;
  data.inputs.forEach(function (input) {
    var field = fields[input.id];
    if (input.control === 'toggle') {
      field.node.checked = values[input.id] === 1;
      return;
    }
    if (field.node !== source || Number(field.node.value) !== values[input.id]) field.node.value = String(values[input.id]);
    if (input.control === 'number') {
      var most = room(input.id);
      if (most === Infinity) field.node.removeAttribute('max');
      else field.node.max = String(most);
    }
    if (field.readout) field.readout.textContent = written(values[input.id], places(input.step));
  });
  var count = 0;
  goalRows.forEach(function (row) {
    var kept = data.inputs.every(function (input) { return row.goal.changed.indexOf(input.id) >= 0 || same(values[input.id], data.example.inputs[input.id]); });
    if (kept && same(sum, row.goal.total)) reached[row.goal.id] = true;
    var done = !!reached[row.goal.id];
    if (done) count++;
    row.item.setAttribute('data-reached', String(done));
    row.state.hidden = !done;
  });
  progress.textContent = fill(L.reached, { n: count, total: data.goals.length });
  root.setAttribute('data-reached', String(count));
}
update();
`,
  parts:
    FRESH +
    String.raw`root.setAttribute('data-state', 'ready');
var at = -1, buttons = {};
function partOf(key) { return data.parts.filter(function (part) { return part.id === key; })[0]; }
function above(part) {
  var list = [];
  for (var up = part.parent && partOf(part.parent); up; up = up.parent && partOf(up.parent)) list.unshift(up);
  return list;
}
root.appendChild(el('h1', { class: 'cio-title' }, data.title));
root.appendChild(el('p', { class: 'cio-hint' }, L.hint));
var layout = el('div', { class: 'cio-parts-layout' });
var tree = el('div', { class: 'cio-tree' });
tree.appendChild(el('p', { class: 'cio-whole' }, data.whole));
function branch(parent) {
  var children = data.parts.filter(function (part) { return (part.parent || null) === parent; });
  if (!children.length) return null;
  var list = el('ul', { class: 'cio-branch' });
  children.forEach(function (part) {
    var item = el('li', {});
    var button = el('button', { type: 'button', class: 'cio-part', 'data-part': part.id, 'aria-current': 'false' }, part.name);
    button.addEventListener('click', function () { go(data.parts.indexOf(part), 'button[data-part="' + part.id + '"]'); });
    buttons[part.id] = button;
    item.appendChild(button);
    var nested = branch(part.id);
    if (nested) item.appendChild(nested);
    list.appendChild(item);
  });
  return list;
}
tree.appendChild(branch(null));
layout.appendChild(tree);
var card = el('div', { class: 'cio-part-card cio-card', 'data-detail': '', 'aria-live': 'polite' });
var body = el('div', {});
card.appendChild(body);
var nav = el('div', { class: 'cio-nav' });
function action(name, text, alt) {
  var button = el('button', { type: 'button', class: alt ? 'cio-btn cio-btn-alt' : 'cio-btn', 'data-action': name }, text);
  nav.appendChild(button);
  return button;
}
var prev = action('prev', L.previous, true), next = action('next', L.next, false), again = action('restart', L.restart, false);
var lastIndex = data.parts.length - 1;
function back() { go(at - 1, at - 1 === 0 ? '[data-action="next"]' : '[data-action="prev"]'); }
function forward() { go(at + 1, at + 1 === lastIndex ? '[data-action="restart"]' : '[data-action="next"]'); }
prev.addEventListener('click', back);
next.addEventListener('click', forward);
again.addEventListener('click', function () { go(0, '[data-action="next"]'); });
card.appendChild(nav);
layout.appendChild(card);
root.appendChild(layout);
var wide = window.matchMedia('(min-width: 768px)');
function place() {
  var button = buttons[data.parts[at].id];
  if (wide.matches) layout.appendChild(card);
  else button.parentNode.insertBefore(card, button.nextSibling);
}
function go(index, focus) {
  if (index < 0 || index > lastIndex) return;
  var changed = at >= 0 && index !== at;
  at = index;
  var part = data.parts[at], path = above(part);
  root.setAttribute('data-at', String(at));
  data.parts.forEach(function (other) {
    buttons[other.id].setAttribute('aria-current', String(other === part));
    if (path.indexOf(other) >= 0) buttons[other.id].setAttribute('data-path', 'true');
    else buttons[other.id].removeAttribute('data-path');
  });
  clear(body);
  card.setAttribute('data-shows', part.id);
  body.appendChild(el('p', { class: 'cio-counter', 'data-counter': '' }, fill(L.step, { n: at + 1, total: data.parts.length })));
  body.appendChild(el('h3', { class: 'cio-part-name' }, part.name));
  body.appendChild(el('p', { class: 'cio-path' }, [data.whole].concat(path.map(function (up) { return up.name; })).join(' \u203a ')));
  if (part.role) body.appendChild(el('p', { class: 'cio-role' }, part.role));
  var children = data.parts.filter(function (other) { return other.parent === part.id; });
  if (children.length) {
    body.appendChild(el('p', { class: 'cio-label' }, L.contains));
    chips(body, children.map(function (child) { return child.name; }));
  }
  prev.hidden = at === 0;
  next.hidden = at === lastIndex;
  again.hidden = at !== lastIndex;
  place();
  if (changed) fresh(card);
  var target = focus && root.querySelector(focus);
  if (target) target.focus();
}
root.addEventListener('keydown', function (event) {
  var forwardKey = data.dir === 'rtl' ? 'ArrowLeft' : 'ArrowRight';
  var backKey = data.dir === 'rtl' ? 'ArrowRight' : 'ArrowLeft';
  if (event.key === forwardKey) forward();
  if (event.key === backKey) back();
});
go(0);
if (wide.addEventListener) wide.addEventListener('change', place);
`
} as const;
