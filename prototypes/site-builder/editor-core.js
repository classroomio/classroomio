/*
 * editor-core.js — state, document operations, undo/redo history, popovers/dialogs/toasts.
 * The builder edits the SITE document in place; every mutation ends in ED.commit() which snapshots for undo.
 */
(function () {
  const R = Blocks.REGISTRY;
  const S = {
    page: 'home',
    device: 'desktop',
    zoom: 'fit',
    tab: 'add',
    panelOpen: true,
    sel: null,
    hover: null,
    itab: 'content',
    preview: false,
    search: '',
    libTab: 'blocks',
    save: 'saved',
    conflict: false,
    assetSel: null,
    collapsed: {},
    previewCourse: 'business-analysis-bootcamp',
    published: false
  };
  const ED = (window.ED = { S, mode: window.EDITOR_MODE || 'site', handlers: {} });
  const $ = (sel, root) => (root || document).querySelector(sel);
  const $$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));
  ED.$ = $;
  ED.$$ = $$;
  ED.devices = {
    desktop: { w: 1440, label: 'Desktop', icon: 'monitor', hint: '1440' },
    tablet: { w: 834, label: 'Tablet', icon: 'tablet', hint: '834' },
    mobile: { w: 390, label: 'Mobile', icon: 'phone', hint: '390' }
  };
  ED.on = (n, f) => (ED.handlers[n] = ED.handlers[n] || []).push(f);
  ED.emit = (n, a) => (ED.handlers[n] || []).forEach((f) => f(a));
  const strip = (h) =>
    String(h || '')
      .replace(/<br\s*\/?>/gi, ' ')
      .replace(/<[^>]+>/g, '')
      .replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ')
      .trim();
  ED.strip = strip;

  /* ---------------- document access ---------------- */
  ED.page = () =>
    ED.mode === 'course-template' ? SITE.courseTemplate : SITE.pages.find((p) => p.id === S.page) || SITE.pages[0];
  ED.ctx = (extra) =>
    Object.assign(
      {
        editor: true,
        mode: 'editor',
        overlays: false,
        course: SITE.data.courses.find((c) => c.slug === S.previewCourse)
      },
      extra || {}
    );
  ED.find = function (nid) {
    let out = null;
    (function walk(list, parent, anc) {
      list.forEach((n, i) => {
        if (out) return;
        if (n.id === nid) {
          out = { node: n, parent: parent, list: list, index: i, ancestors: anc };
          return;
        }
        if (n.children) walk(n.children, n, anc.concat(n));
      });
    })(ED.page().sections, null, []);
    return out;
  };
  ED.isDescendant = (ancestorId, nid) => {
    const f = ED.find(nid);
    return !!f && f.ancestors.some((a) => a.id === ancestorId);
  };
  ED.nameOf = function (node) {
    const def = R[node.type];
    const p = node.props || {};
    if (node.type === 'section') return p.name || 'Section';
    if (node.type === 'column') return 'Column';
    const label = def ? def.label : node.type;
    const t = strip(p.title || p.text || p.q || '');
    return { name: label, hint: t.length > 34 ? t.slice(0, 34) + '…' : t, full: label };
  };
  ED.labelOf = (node) => {
    const n = ED.nameOf(node);
    return typeof n === 'string' ? n : n.name;
  };
  ED.hintOf = (node) => {
    const n = ED.nameOf(node);
    return typeof n === 'string' ? '' : n.hint;
  };
  ED.iconOf = (node) => (R[node.type] ? R[node.type].icon : 'square');
  ED.flat = function () {
    const out = [];
    Blocks.walk(ED.page().sections, (n, parent) => out.push({ node: n, parent: parent }));
    return out;
  };

  /* ---------------- history ---------------- */
  const KEYS = ['pages', 'courseTemplate', 'header', 'footer', 'theme'];
  const snap = () => JSON.stringify(KEYS.reduce((o, k) => ((o[k] = SITE[k]), o), {}));
  const hist = [{ s: null, label: 'Open', t: 0 }];
  let idx = 0;
  ED.initHistory = () => {
    hist[0].s = snap();
  };
  ED.canUndo = () => idx > 0;
  ED.canRedo = () => idx < hist.length - 1;
  ED.commit = function (label, key) {
    const s = snap();
    if (s === hist[idx].s) return;
    const now = Date.now();
    if (key && hist[idx].key === key && now - hist[idx].t < 1500) hist[idx] = { s: s, key: key, t: now, label: label };
    else {
      hist.splice(idx + 1);
      hist.push({ s: s, key: key, t: now, label: label });
      idx++;
      if (hist.length > 80) {
        hist.shift();
        idx--;
      }
    }
    ED.markDirty();
    ED.emit('history');
  };
  function restore(i) {
    const o = JSON.parse(hist[i].s);
    KEYS.forEach((k) => (SITE[k] = o[k]));
    if (S.sel && S.sel.indexOf('chrome:') !== 0 && !ED.find(S.sel)) S.sel = null;
    if (ED.mode !== 'course-template' && !SITE.pages.find((p) => p.id === S.page)) S.page = SITE.pages[0].id;
    ED.markDirty();
    ED.emit('restore');
  }
  ED.undo = () => {
    if (!ED.canUndo()) return;
    const l = hist[idx].label;
    idx--;
    restore(idx);
    ED.toast('Undid: ' + l);
  };
  ED.redo = () => {
    if (!ED.canRedo()) return;
    idx++;
    restore(idx);
    ED.toast('Redid: ' + hist[idx].label);
  };

  let saveTimer;
  ED.markDirty = function () {
    S.save = 'saving';
    const pg = ED.page();
    if (pg.status === 'published') pg.status = 'changed';
    ED.emit('save');
    clearTimeout(saveTimer);
    saveTimer = setTimeout(() => {
      if (S.save === 'saving') {
        S.save = 'saved';
        ED.emit('save');
      }
    }, 700);
  };

  /* ---------------- tree operations ---------------- */
  const level = (type) => R[type].level;
  function wrap(node, parentId) {
    if (parentId == null && level(node.type) === 'content') {
      const sec = Blocks.create('section');
      sec.props.name = R[node.type].label + ' section';
      sec.children = [node];
      return sec;
    }
    return node;
  }
  ED.listFor = (parentId) => (parentId == null ? ED.page().sections : ED.find(parentId).node.children);
  ED.insertNode = function (node, parentId, index) {
    node = wrap(node, parentId);
    const list = ED.listFor(parentId);
    list.splice(index == null ? list.length : index, 0, node);
    return node;
  };
  ED.removeNode = function (nid) {
    const f = ED.find(nid);
    if (!f) return null;
    f.list.splice(f.index, 1);
    return f.node;
  };
  ED.moveNode = function (nid, parentId, index) {
    const f = ED.find(nid);
    if (!f || f.node.locked) return false;
    if (parentId === nid || (parentId && ED.isDescendant(nid, parentId))) return false;
    const sameList = ED.listFor(parentId) === f.list;
    f.list.splice(f.index, 1);
    if (sameList && f.index < index) index--;
    ED.insertNode(f.node, parentId, index);
    return true;
  };
  ED.duplicate = function (nid) {
    const f = ED.find(nid);
    if (!f) return null;
    const c = Blocks.clone(f.node);
    c.locked = false;
    f.list.splice(f.index + 1, 0, c);
    return c;
  };
  ED.moveSibling = function (nid, dir) {
    const f = ED.find(nid);
    if (!f || f.node.locked) return false;
    const j = f.index + dir;
    if (j < 0 || j >= f.list.length) return false;
    f.list.splice(f.index, 1);
    f.list.splice(j, 0, f.node);
    return true;
  };
  ED.insertAfterSelection = function (node) {
    const sel = S.sel && S.sel.indexOf('chrome:') !== 0 ? ED.find(S.sel) : null;
    if (!sel) return ED.insertNode(node, null, null);
    let ref = sel;
    if (sel.node.type === 'column') ref = ED.find(sel.parent.id);
    const parentType = ref.parent ? ref.parent.type : 'root';
    if (Blocks.accepts(parentType, node.type))
      return ED.insertNode(node, ref.parent ? ref.parent.id : null, ref.index + 1);
    const top = ref.ancestors[0] || ref.node;
    const topInfo = ED.find(top.id);
    return ED.insertNode(node, null, topInfo.index + 1);
  };
  ED.currentDeviceKey = () => ({ desktop: 'hideD', tablet: 'hideT', mobile: 'hideM' })[S.device];

  /* ---------------- popovers, dialogs, toasts ---------------- */
  let portal;
  ED.portal = () => portal || (portal = document.getElementById('portal'));
  ED.closePopovers = function () {
    $$('.pop', ED.portal()).forEach((p) => p.remove());
    document.removeEventListener('pointerdown', outside, true);
  };
  function outside(e) {
    if (!e.target.closest('.pop') && !(window.__popAnchor && window.__popAnchor.contains(e.target))) ED.closePopovers();
  }
  ED.popover = function (anchor, html, o) {
    o = o || {};
    ED.closePopovers();
    const el = document.createElement('div');
    el.className = 'menu pop ' + (o.cls || '');
    el.innerHTML = html;
    if (o.width) el.style.width = o.width + 'px';
    ED.portal().appendChild(el);
    const r = anchor.getBoundingClientRect();
    const w = el.offsetWidth,
      h = el.offsetHeight;
    let left = o.align === 'right' ? r.right - w : r.left;
    left = Math.max(8, Math.min(left, innerWidth - w - 8));
    let top = o.above ? r.top - h - 6 : r.bottom + 6;
    if (top + h > innerHeight - 8) top = Math.max(8, innerHeight - h - 8);
    el.style.left = left + 'px';
    el.style.top = top + 'px';
    el.style.position = 'fixed';
    window.__popAnchor = anchor;
    setTimeout(() => document.addEventListener('pointerdown', outside, true), 0);
    hydrateIcons(el);
    if (o.onMount) o.onMount(el);
    return el;
  };
  ED.dialog = function (o) {
    ED.closeDialog();
    const sc = document.createElement('div');
    sc.className = 'scrim';
    sc.id = 'dlg';
    sc.innerHTML =
      '<div class="dialog" role="dialog" aria-modal="true" aria-label="' +
      Blocks.esc(o.title) +
      '" style="max-width:' +
      (o.width || 520) +
      'px"><div class="dialog-head"><div class="dialog-title">' +
      o.title +
      '</div>' +
      (o.desc ? '<div class="dialog-desc">' + o.desc + '</div>' : '') +
      '</div><div class="dialog-body">' +
      (o.body || '') +
      '</div>' +
      (o.foot ? '<div class="dialog-foot">' + o.foot + '</div>' : '') +
      '</div>';
    sc.addEventListener('mousedown', (e) => {
      if (e.target === sc) ED.closeDialog();
    });
    ED.portal().appendChild(sc);
    hydrateIcons(sc);
    if (o.onMount) o.onMount(sc);
    return sc;
  };
  ED.closeDialog = () => {
    const d = $('#dlg');
    if (d) d.remove();
  };
  let toastTimer;
  ED.toast = function (msg, o) {
    o = o || {};
    $$('.toast').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.innerHTML =
      '<span>' +
      msg +
      '</span>' +
      (o.action ? '<a href="' + (o.action.href || '#') + '" data-toast-act>' + o.action.label + '</a>' : '');
    ED.portal().appendChild(t);
    if (o.action && o.action.fn)
      $('[data-toast-act]', t).addEventListener('click', (e) => {
        e.preventDefault();
        o.action.fn();
        t.remove();
      });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), o.timeout || 3200);
  };

  /* pointer-driven sortable for simple lists (repeaters, layers use their own) */
  ED.sortable = function (listEl, itemSel, handleSel, onReorder) {
    listEl.addEventListener('pointerdown', (e) => {
      const handle = e.target.closest(handleSel);
      if (!handle) return;
      const item = handle.closest(itemSel);
      if (!item) return;
      e.preventDefault();
      const items = $$(itemSel, listEl).filter((i) => i.parentElement === listEl);
      const from = items.indexOf(item);
      item.classList.add('is-dragging');
      let to = from;
      const move = (ev) => {
        const rects = items.map((i) => i.getBoundingClientRect());
        to = rects.findIndex((r) => ev.clientY < r.top + r.height / 2);
        if (to < 0) to = items.length - 1;
        items.forEach((i, k) => {
          i.classList.toggle('drop-before', k === to && to < from);
          i.classList.toggle('drop-after', k === to && to > from);
        });
      };
      const up = () => {
        removeEventListener('pointermove', move);
        removeEventListener('pointerup', up);
        item.classList.remove('is-dragging');
        items.forEach((i) => i.classList.remove('drop-before', 'drop-after'));
        if (to !== from) onReorder(from, to);
      };
      addEventListener('pointermove', move);
      addEventListener('pointerup', up);
    });
  };
})();
