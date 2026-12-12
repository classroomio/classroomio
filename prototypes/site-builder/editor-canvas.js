/*
 * editor-canvas.js — canvas rendering, selection/hover overlay, inline editing, drag & drop (library, canvas, layers),
 * keyboard shortcuts, publish / checks / conflict states and the central click dispatcher.
 */
(function () {
  const { S, $, $$ } = ED;
  const R = Blocks.REGISTRY,
    esc = Blocks.esc,
    IC = window.IC;
  const isCT = ED.mode === 'course-template';
  const frame = () => $('#frame'),
    wrap = () => $('#wrap'),
    scroller = () => $('#scroll'),
    ovEl = () => $('#ov');
  let drag = null,
    raf = 0,
    backupSections = null;
  ED.justDragged = false;

  /* ================================================================ canvas */
  function emptyPageHTML() {
    return (
      '<div class="sb-empty big" data-drop-root="1"><div class="empty-in">' +
      IC('layers') +
      '<b>This page is empty</b><span>Drag a block from the Add panel, or start from a ready-made section.</span><div class="empty-btns">' +
      SITE.sectionTemplates
        .slice(0, 3)
        .map((t) => '<button data-act="empty-add" data-tpl="' + t.id + '">' + IC('plus') + esc(t.name) + '</button>')
        .join('') +
      '</div></div></div>'
    );
  }
  ED.renderCanvas = function () {
    if (S.preview) return;
    const pg = ED.page();
    frame().innerHTML = Blocks.renderSite(pg, ED.ctx());
    if (!pg.sections.length) $('.sb-main', frame()).innerHTML = emptyPageHTML();
    hydrateIcons(frame());
    ED.layout();
  };
  let canvasQueued = false;
  ED.refreshCanvas = function () {
    if (canvasQueued) return;
    canvasQueued = true;
    requestAnimationFrame(() => {
      canvasQueued = false;
      if (!S.editing) ED.renderCanvas();
    });
  };
  ED.layout = function () {
    const z = ED.zoomValue(),
      w = ED.devices[S.device].w,
      fs = $('#fscale');
    fs.style.width = w + 'px';
    fs.style.transform = 'scale(' + z + ')';
    wrap().style.width = Math.round(w * z) + 'px';
    wrap().style.height = Math.round(fs.offsetHeight * z) + 'px';
    wrap().classList.toggle('is-device', S.device !== 'desktop');
    ED.drawOverlay();
    const zv = $('.zoom-v');
    if (zv) zv.textContent = (S.zoom === 'fit' ? 'Fit · ' : '') + Math.round(z * 100) + '%';
  };
  ED.applyTheme = function () {
    const s = $('.sb-site', frame());
    if (s) s.setAttribute('style', Blocks.themeCss(SITE.theme));
  };

  /* ================================================================ overlay */
  const elFor = (id) =>
    !id
      ? null
      : id.indexOf('chrome:') === 0
        ? $('[data-chrome="' + id.slice(7) + '"]', frame())
        : $('[data-nid="' + id + '"]', frame());
  const rel = (el) => {
    const r = el.getBoundingClientRect(),
      w = wrap().getBoundingClientRect();
    return { x: r.left - w.left, y: r.top - w.top, w: r.width, h: r.height };
  };
  const nameFor = (id) =>
    id.indexOf('chrome:') === 0
      ? { header: 'Header', footer: 'Footer', announcement: 'Announcement bar' }[id.slice(7)]
      : ED.find(id)
        ? ED.labelOf(ED.find(id).node)
        : '';
  const iconFor = (id) =>
    id.indexOf('chrome:') === 0
      ? { header: 'navigation', footer: 'sidebar', announcement: 'megaphone' }[id.slice(7)]
      : ED.find(id)
        ? ED.iconOf(ED.find(id).node)
        : 'square';

  ED.drawOverlay = function () {
    const o = ovEl();
    if (!o) return;
    if (S.preview) {
      o.innerHTML = '';
      return;
    }
    let h = '';
    const ww = wrap().offsetWidth;
    if (S.hover && S.hover !== S.sel && !drag) {
      const el = elFor(S.hover);
      if (el) {
        const r = rel(el);
        h +=
          '<div class="ov-box hover" style="left:' +
          r.x +
          'px;top:' +
          r.y +
          'px;width:' +
          r.w +
          'px;height:' +
          r.h +
          'px"></div><div class="ov-cap hover" style="left:' +
          r.x +
          'px;top:' +
          (r.y < 22 ? r.y : r.y - 21) +
          'px">' +
          IC(iconFor(S.hover)) +
          esc(nameFor(S.hover)) +
          '</div>';
      }
    }
    const selEl = elFor(S.sel);
    if (selEl && !S.editing) {
      const r = rel(selEl),
        info = S.sel.indexOf('chrome:') === 0 ? null : ED.find(S.sel);
      const locked = info && info.node.locked;
      const capTop = r.y < 24 ? r.y : r.y - 24;
      h +=
        '<div class="ov-box sel" style="left:' +
        r.x +
        'px;top:' +
        r.y +
        'px;width:' +
        r.w +
        'px;height:' +
        r.h +
        'px"></div><div class="ov-cap" style="left:' +
        r.x +
        'px;top:' +
        capTop +
        'px">' +
        IC(iconFor(S.sel)) +
        esc(nameFor(S.sel)) +
        (locked ? IC('lock') : '') +
        '</div>';
      if (info && !drag) {
        const n = info.node,
          isCol = n.type === 'column';
        const key = ED.currentDeviceKey();
        const hid = n.adv && n.adv[key];
        const btn = (act, icon, label, on, dis) =>
          '<button class="tb-b ' +
          (on ? 'on' : '') +
          '" data-act="' +
          act +
          '" aria-label="' +
          label +
          '" title="' +
          label +
          '"' +
          (dis ? ' disabled' : '') +
          '>' +
          IC(icon) +
          '</button>';
        const tbHtml =
          (isCol
            ? ''
            : '<button class="tb-b grip" data-act="tb-grip" aria-label="Drag to move" title="Drag to move">' +
              IC('grip') +
              '</button>') +
          btn('tb-up', 'arrow-up', 'Move up (⌥↑)', 0, isCol || locked) +
          btn('tb-down', 'arrow-down', 'Move down (⌥↓)', 0, isCol || locked) +
          btn('tb-parent', 'expand', 'Select parent (Esc)') +
          '<span class="tb-sep"></span>' +
          (isCol
            ? ''
            : btn('tb-dup', 'copy', 'Duplicate (⌘D)', 0, locked) +
              btn('tb-hide', 'eye-off', 'Hide on ' + ED.devices[S.device].label, hid) +
              btn('tb-save', 'bookmark-plus', 'Save as section') +
              btn('tb-lock', locked ? 'lock' : 'unlock', locked ? 'Unlock' : 'Lock') +
              btn('tb-del', 'trash', 'Delete (⌫)', 0, locked));
        const tw = isCol ? 70 : 316;
        const tx = Math.max(r.x + 6, Math.min(r.x + r.w - tw, ww - tw - 6));
        const ty = r.y < 44 ? r.y + 8 : r.y - 38;
        h += '<div class="ov-tb" style="left:' + Math.max(0, tx) + 'px;top:' + ty + 'px">' + tbHtml + '</div>';
        if ((n.type === 'section' || n.type === 'column') && n.children && n.children.length)
          h +=
            '<button class="ov-plus" data-act="plus-in" data-nid="' +
            n.id +
            '" aria-label="Add block inside ' +
            esc(ED.labelOf(n)) +
            '" style="left:' +
            (r.x + r.w / 2 - 14) +
            'px;top:' +
            (r.y + r.h - 14) +
            'px">' +
            IC('plus') +
            '</button>';
      }
    }
    if (!drag && !S.editing && ED.page().sections.length) {
      const roots = ED.page()
        .sections.map((n) => $('[data-nid="' + n.id + '"]', frame()))
        .filter(Boolean);
      const ys = roots.map((el) => rel(el).y);
      const last = roots.length ? rel(roots[roots.length - 1]) : null;
      if (last) ys.push(last.y + last.h);
      ys.forEach((y, i) => {
        h +=
          '<div class="ov-add" data-act="add-at" data-index="' +
          i +
          '" style="top:' +
          (y - 11) +
          'px"><span></span><button aria-label="Insert section ' +
          (i === 0 ? 'at the top' : 'here') +
          '">' +
          IC('plus') +
          '</button><span></span></div>';
      });
    }
    if (drag && drag.started && drag.target) {
      const t = drag.target;
      if (t.line)
        h +=
          '<div class="ov-line" style="left:' +
          t.line.x +
          'px;top:' +
          (t.line.y - 2) +
          'px;width:' +
          t.line.w +
          'px"><i></i><i></i></div>';
      if (t.zoneRect)
        h +=
          '<div class="ov-zone" style="left:' +
          t.zoneRect.x +
          'px;top:' +
          t.zoneRect.y +
          'px;width:' +
          t.zoneRect.w +
          'px;height:' +
          t.zoneRect.h +
          'px"></div>';
    }
    o.innerHTML = h;
  };

  /* ================================================================ selection */
  ED.select = function (id, o) {
    o = o || {};
    S.sel = id;
    S.hover = null;
    if (id && !o.keepTab && S.itab === 'advanced' && o.resetTab) S.itab = 'content';
    ED.renderInspector();
    if (S.tab === 'layers') ED.renderPanel();
    ED.drawOverlay();
    ED.renderStatus();
    if (o.scroll) ED.scrollTo(id);
  };
  ED.scrollTo = function (id) {
    const el = elFor(id);
    if (!el) return;
    const r = el.getBoundingClientRect(),
      sr = scroller().getBoundingClientRect();
    if (r.top < sr.top + 60 || r.bottom > sr.bottom - 40)
      scroller().scrollTo({ top: scroller().scrollTop + r.top - sr.top - 90, behavior: 'smooth' });
  };
  ED.renderStatus = function () {
    const st = $('#status');
    if (!st) return;
    const pg = ED.page();
    let parts = '<button data-act="select-none">' + esc(pg.title) + '</button>';
    if (S.sel && S.sel.indexOf('chrome:') === 0) parts += '<span>›</span><b>' + nameFor(S.sel) + '</b>';
    else if (S.sel && ED.find(S.sel)) {
      const f = ED.find(S.sel);
      f.ancestors.concat(f.node).forEach((n) => {
        parts += '<span>›</span><button data-act="select" data-nid="' + n.id + '">' + esc(ED.labelOf(n)) + '</button>';
      });
    }
    st.innerHTML =
      '<div class="st-l">' +
      parts +
      '</div><div class="st-r"><span>' +
      (SITE.header.sticky ? 'Sticky header on' : 'Header scrolls') +
      '</span><span class="sepd"></span><button data-act="shortcuts">' +
      IC('help') +
      'Shortcuts</button></div>';
  };

  /* ================================================================ inline editing */
  function startEdit(el) {
    const nidEl = el.closest('[data-nid]');
    if (!nidEl) return;
    const f = ED.find(nidEl.dataset.nid);
    if (!f) return;
    if (f.node.locked) {
      ED.toast('This block is locked — unlock it to edit');
      return;
    }
    if (S.sel !== f.node.id) ED.select(f.node.id);
    const path = el.dataset.edit,
      plain = !!el.dataset.plain;
    el.contentEditable = 'true';
    el.spellcheck = false;
    S.editing = { el: el, node: f.node, path: path, plain: plain };
    ED.drawOverlay();
    el.focus();
    const sel = getSelection(),
      rng = document.createRange();
    rng.selectNodeContents(el);
    rng.collapse(false);
    sel.removeAllRanges();
    sel.addRange(rng);
    const onInput = () => {
      Blocks.set(f.node.props, path, plain ? el.textContent : el.innerHTML);
      ED.commit('Edit text', 'txt:' + f.node.id + path);
      ED.renderInspector();
      ED.renderTop();
    };
    const onKey = (e) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        el.blur();
      }
      if (e.key === 'Enter' && (plain || path !== 'html') && !e.shiftKey) {
        e.preventDefault();
        el.blur();
      }
      e.stopPropagation();
    };
    const onBlur = () => {
      el.removeEventListener('input', onInput);
      el.removeEventListener('keydown', onKey);
      el.contentEditable = 'false';
      let v = plain ? el.textContent : el.innerHTML.replace(/<br>$/, '');
      Blocks.set(f.node.props, path, v);
      S.editing = null;
      ED.commit('Edit text', 'txt:' + f.node.id + path);
      ED.renderCanvas();
      ED.renderInspector();
      ED.renderTop();
      if (S.tab === 'layers') ED.renderPanel();
    };
    el.addEventListener('input', onInput);
    el.addEventListener('keydown', onKey);
    el.addEventListener('blur', onBlur, { once: true });
  }

  /* ================================================================ canvas events */
  ED.wireCanvas = function () {
    const w = wrap();
    w.addEventListener('pointermove', (e) => {
      if (drag || S.editing) return;
      if (e.target.closest('.ov-tb,.ov-add,.ov-plus')) return;
      const t = e.target.closest('[data-nid],[data-chrome]');
      const id = t ? t.dataset.nid || 'chrome:' + t.dataset.chrome : null;
      if (id !== S.hover) {
        S.hover = id;
        ED.drawOverlay();
      }
    });
    w.addEventListener('pointerleave', () => {
      if (S.hover) {
        S.hover = null;
        ED.drawOverlay();
      }
    });
    w.addEventListener('click', (e) => {
      if (ED.justDragged || S.preview) return;
      if (S.editing && S.editing.el.contains(e.target)) return;
      if (e.target.closest('.ov-tb,.ov-add,.ov-plus')) return;
      if (e.target.closest('a,button,form,select,input,textarea,iframe')) e.preventDefault();
      const empty = e.target.closest('[data-act="empty-add"]');
      if (empty) {
        ED.addTemplate(empty.dataset.tpl, 0);
        return;
      }
      const t = e.target.closest('[data-nid],[data-chrome]');
      if (!t) {
        ED.select(null);
        return;
      }
      ED.select(t.dataset.nid || 'chrome:' + t.dataset.chrome);
      if (t.dataset.chrome) {
        S.tab = 'nav';
        S.panelOpen = true;
        ED.renderRail();
        ED.renderPanel();
      }
    });
    w.addEventListener('dblclick', (e) => {
      if (S.preview) return;
      const el = e.target.closest('[data-edit]');
      if (el && !el.isContentEditable) {
        e.preventDefault();
        startEdit(el);
      }
    });
    w.addEventListener('pointerdown', (e) => {
      const g = e.target.closest('[data-act="tb-grip"]');
      if (g && S.sel) {
        e.preventDefault();
        startDrag(
          { kind: 'move', nid: S.sel, label: nameFor(S.sel), icon: iconFor(S.sel), type: ED.find(S.sel).node.type },
          e
        );
      }
    });
    new ResizeObserver(() => {
      ED.layout();
    }).observe($('#fscale'));
    new ResizeObserver(() => {
      if (S.zoom === 'fit') {
        ED.renderTop();
        ED.layout();
      }
    }).observe(scroller());
    scroller().addEventListener(
      'scroll',
      () => {
        if (drag) return;
      },
      { passive: true }
    );
  };

  /* ================================================================ drag & drop */
  const dragType = () => (drag.src.kind === 'move' ? drag.src.type : drag.src.type);
  function startDrag(src, e) {
    if (e.button !== 0) return;
    drag = { src: src, x0: e.clientX, y0: e.clientY, started: false, target: null, x: e.clientX, y: e.clientY };
    addEventListener('pointermove', dragMove);
    addEventListener('pointerup', dragUp);
  }
  function ghost(src) {
    const g = document.createElement('div');
    g.className = 'drag-ghost';
    g.innerHTML = IC(src.icon || 'square') + '<span>' + esc(src.label) + '</span>';
    document.body.appendChild(g);
    return g;
  }
  function dragMove(e) {
    drag.x = e.clientX;
    drag.y = e.clientY;
    if (!drag.started) {
      if (Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 5) return;
      drag.started = true;
      drag.ghost = ghost(drag.src);
      document.body.classList.add('is-dragging');
      S.hover = null;
      if (drag.src.kind === 'move') drag.src.type = drag.src.type || ED.find(drag.src.nid).node.type;
      requestAnimationFrame(autoscroll);
    }
    drag.ghost.style.transform = 'translate(' + (e.clientX + 14) + 'px,' + (e.clientY + 14) + 'px)';
    updateTarget();
  }
  function updateTarget() {
    $$('.sb-empty.is-over').forEach((z) => z.classList.remove('is-over'));
    $$('.layer-row.drop-in').forEach((z) => z.classList.remove('drop-in'));
    const hit = document.elementFromPoint(drag.x, drag.y);
    let t = null;
    if (hit && hit.closest('#layers')) t = layersTarget(hit);
    else if (hit && hit.closest('#scroll')) t = canvasTarget(drag.x, drag.y);
    drag.target = t;
    if (t && t.zone) t.zone.classList.add('is-over');
    if (t && t.row) t.row.classList.add('drop-in');
    ED.drawOverlay();
    const li = $('#layer-ind');
    if (li) {
      if (t && t.lrect) {
        li.hidden = false;
        li.style.top = t.lrect.y + 'px';
        li.style.left = t.lrect.x + 'px';
        li.style.width = t.lrect.w + 'px';
      } else li.hidden = true;
    }
  }
  function autoscroll() {
    if (!drag || !drag.started) return;
    const sc = scroller(),
      r = sc.getBoundingClientRect();
    if (drag.x > r.left && drag.x < r.right) {
      const dy =
        drag.y < r.top + 70 && drag.y > r.top - 20 ? -14 : drag.y > r.bottom - 70 && drag.y < r.bottom + 20 ? 14 : 0;
      if (dy) {
        sc.scrollTop += dy;
        updateTarget();
      }
    }
    requestAnimationFrame(autoscroll);
  }
  function dragUp() {
    removeEventListener('pointermove', dragMove);
    removeEventListener('pointerup', dragUp);
    const d = drag;
    drag = null;
    document.body.classList.remove('is-dragging');
    $$('.sb-empty.is-over,.layer-row.drop-in').forEach((z) => z.classList.remove('is-over', 'drop-in'));
    const li = $('#layer-ind');
    if (li) li.hidden = true;
    if (d.ghost) d.ghost.remove();
    if (!d.started) return;
    ED.justDragged = true;
    setTimeout(() => (ED.justDragged = false), 50);
    if (d.target) applyDrop(d.src, d.target);
    else ED.drawOverlay();
  }
  function cancelDrag() {
    if (!drag) return false;
    removeEventListener('pointermove', dragMove);
    removeEventListener('pointerup', dragUp);
    if (drag.ghost) drag.ghost.remove();
    document.body.classList.remove('is-dragging');
    drag = null;
    $$('.sb-empty.is-over,.layer-row.drop-in').forEach((z) => z.classList.remove('is-over', 'drop-in'));
    ED.drawOverlay();
    return true;
  }
  function canvasTarget(x, y) {
    const type = dragType(),
      dnid = drag.src.kind === 'move' ? drag.src.nid : null;
    const fr = frame();
    const els = document.elementsFromPoint(x, y);
    const hit = els.find((el) => fr.contains(el));
    const pg = ED.page();
    const endTarget = () => {
      const roots = pg.sections.map((n) => $('[data-nid="' + n.id + '"]', fr)).filter(Boolean);
      const l = roots[roots.length - 1];
      if (!l) return { parentId: null, index: 0 };
      const r = rel(l);
      return { parentId: null, index: pg.sections.length, line: { x: r.x, y: r.y + r.h, w: r.w } };
    };
    if (!hit) return endTarget();
    const rootEmpty = hit.closest('[data-drop-root]');
    if (rootEmpty) return { parentId: null, index: 0, zone: rootEmpty };
    const zone = hit.closest('.sb-empty[data-drop]');
    if (zone) {
      const cid = zone.dataset.drop,
        cn = ED.find(cid);
      if (cn && Blocks.accepts(cn.node.type, type) && cid !== dnid && !(dnid && ED.isDescendant(dnid, cid)))
        return { parentId: cid, index: 0, zone: zone };
    }
    let n = hit.closest('[data-nid]');
    while (n) {
      const nid = n.dataset.nid;
      if (dnid && (nid === dnid || ED.isDescendant(dnid, nid))) {
        n = n.parentElement ? n.parentElement.closest('[data-nid]') : null;
        continue;
      }
      const info = ED.find(nid);
      if (!info) {
        n = n.parentElement.closest('[data-nid]');
        continue;
      }
      const node = info.node;
      if ((node.type === 'section' || node.type === 'column') && Blocks.accepts(node.type, type)) {
        const kids = (node.children || []).filter((c) => c.id !== dnid && !c.hidden);
        if (!kids.length) {
          const z = $('.sb-empty', n);
          return { parentId: nid, index: 0, zone: z || null, zoneRect: z ? null : rel(n) };
        }
        let best = null;
        kids.forEach((k) => {
          const ke = $('[data-nid="' + k.id + '"]', n);
          if (!ke) return;
          const kr = ke.getBoundingClientRect();
          const d = y < kr.top ? kr.top - y : y > kr.bottom ? y - kr.bottom : 0;
          if (!best || d < best.d) best = { d: d, k: k, kr: kr, ke: ke };
        });
        if (best) {
          const after = y > best.kr.top + best.kr.height / 2;
          const r = rel(best.ke);
          return {
            parentId: nid,
            index: node.children.indexOf(best.k) + (after ? 1 : 0),
            line: { x: r.x, y: r.y + (after ? r.h : 0), w: r.w }
          };
        }
      }
      const parentType = info.parent ? info.parent.type : 'root';
      if (Blocks.accepts(parentType, type)) {
        const r0 = n.getBoundingClientRect();
        const after = y > r0.top + r0.height / 2;
        const r = rel(n);
        return {
          parentId: info.parent ? info.parent.id : null,
          index: info.index + (after ? 1 : 0),
          line: { x: r.x, y: r.y + (after ? r.h : 0), w: r.w }
        };
      }
      n = n.parentElement ? n.parentElement.closest('[data-nid]') : null;
    }
    return endTarget();
  }
  function layersTarget(hit) {
    const type = dragType(),
      dnid = drag.src.kind === 'move' ? drag.src.nid : null;
    const lay = $('#layers'),
      lr = lay.getBoundingClientRect();
    const row = hit.closest('.layer-row[data-nid]');
    const lrectAt = (el, after) => {
      const r = el.getBoundingClientRect();
      return {
        x: r.left - lr.left + lay.scrollLeft,
        y: (after ? r.bottom : r.top) - lr.top + lay.scrollTop,
        w: r.width
      };
    };
    if (!row) {
      const rows = $$('.layer-row[data-nid]', lay);
      const l = rows[rows.length - 1];
      return { parentId: null, index: ED.page().sections.length, lrect: l ? lrectAt(l, true) : null };
    }
    const nid = row.dataset.nid;
    if (dnid && (nid === dnid || ED.isDescendant(dnid, nid))) return null;
    const info = ED.find(nid),
      node = info.node,
      r = row.getBoundingClientRect(),
      p = (drag.y - r.top) / r.height;
    const cont = (node.type === 'section' || node.type === 'column') && Blocks.accepts(node.type, type);
    if (cont && p > 0.3 && p < 0.7) return { parentId: nid, index: (node.children || []).length, row: row };
    const after = p >= 0.5;
    const parentType = info.parent ? info.parent.type : 'root';
    if (Blocks.accepts(parentType, type))
      return {
        parentId: info.parent ? info.parent.id : null,
        index: info.index + (after ? 1 : 0),
        lrect: lrectAt(row, after)
      };
    const top = info.ancestors[0];
    if (top) {
      const ti = ED.find(top.id);
      return { parentId: null, index: ti.index + 1, lrect: lrectAt(row, true) };
    }
    return null;
  }
  function applyDrop(src, t) {
    if (src.kind === 'move') {
      const ok = ED.moveNode(src.nid, t.parentId, t.index);
      if (!ok) {
        ED.drawOverlay();
        return;
      }
      ED.commit('Move ' + src.label);
      ED.afterEdit({ select: src.nid });
      return;
    }
    const node = src.make();
    ED.insertNode(node, t.parentId, t.index);
    ED.commit('Add ' + ED.labelOf(node));
    ED.afterEdit({ select: node.id, scroll: true });
  }
  ED.afterEdit = function (o) {
    o = o || {};
    if (o.select !== undefined) S.sel = o.select;
    ED.renderCanvas();
    ED.renderInspector();
    ED.renderTop();
    ED.renderStatus();
    if (S.tab === 'layers') ED.renderPanel();
    if (o.scroll && S.sel) setTimeout(() => ED.scrollTo(S.sel), 30);
  };

  /* panel drag sources */
  ED.wirePanel = function () {
    const p = $('#panel');
    p.addEventListener('pointerdown', (e) => {
      const tile = e.target.closest('[data-lib]'),
        tpl = e.target.closest('[data-tpl]'),
        sv = e.target.closest('[data-saved]'),
        row = e.target.closest('.layer-row[data-nid]');
      if (tile) {
        const it = ED.libItems()[Number(tile.dataset.lib)];
        startDrag({ kind: 'new', type: it.type, label: it.label, icon: it.icon, make: () => ED.makeFromLib(it) }, e);
      } else if (tpl) {
        const t = SITE.sectionTemplates.find((x) => x.id === tpl.dataset.tpl);
        startDrag(
          { kind: 'new', type: t.make().type, label: t.name, icon: 'layers', make: () => Blocks.clone(t.make()) },
          e
        );
      } else if (sv) {
        const t = SITE.savedSections.find((x) => x.id === sv.dataset.saved);
        startDrag(
          { kind: 'new', type: t.node().type, label: t.name, icon: 'bookmark', make: () => Blocks.clone(t.node()) },
          e
        );
      } else if (row && !e.target.closest('button')) {
        const n = ED.find(row.dataset.nid);
        if (n && !n.node.locked && n.node.type !== 'column')
          startDrag(
            { kind: 'move', nid: n.node.id, type: n.node.type, label: ED.labelOf(n.node), icon: ED.iconOf(n.node) },
            e
          );
      }
    });
  };
  ED.addTemplate = function (id, index) {
    const t = SITE.sectionTemplates.find((x) => x.id === id);
    const node = Blocks.clone(t.make());
    ED.insertNode(node, null, index == null ? ED.page().sections.length : index);
    ED.commit('Add ' + t.name);
    ED.afterEdit({ select: node.id, scroll: true });
  };

  /* ================================================================ actions */
  function addFromLib(it) {
    const n = ED.makeFromLib(it);
    const ins = ED.insertAfterSelection(n);
    ED.commit('Add ' + ED.labelOf(n));
    ED.afterEdit({ select: n.id, scroll: true });
  }
  function insertPopover(anchor, parentId, index) {
    const all = ED.libItems().filter(
      (i) => i.cat !== 'Layout' || i.type === 'section' || i.type === 'columns' || i.type === 'spacer'
    );
    const pop = ED.popover(
      anchor,
      '<div class="ins-h"><b>Insert block</b><input id="ins-q" placeholder="Search…" aria-label="Search blocks"></div><div class="ins-grid">' +
        all
          .map(
            (it, i) =>
              '<button class="tile sm" data-i="' +
              i +
              '">' +
              IC(it.icon) +
              '<span>' +
              esc(it.label) +
              '</span></button>'
          )
          .join('') +
        '</div>',
      { width: 360, cls: 'insp-pop' }
    );
    $('#ins-q', pop).focus();
    $('#ins-q', pop).addEventListener('input', (e) => {
      const q = e.target.value.toLowerCase();
      $$('.tile', pop).forEach((t) => (t.style.display = t.textContent.toLowerCase().indexOf(q) >= 0 ? '' : 'none'));
    });
    pop.addEventListener('click', (e) => {
      const t = e.target.closest('.tile');
      if (!t) return;
      const it = all[Number(t.dataset.i)],
        n = ED.makeFromLib(it);
      ED.closePopovers();
      if (parentId && !Blocks.accepts(ED.find(parentId).node.type, n.type)) parentId = null;
      ED.insertNode(n, parentId, parentId == null && index == null ? null : index);
      ED.commit('Add ' + ED.labelOf(n));
      ED.afterEdit({ select: n.id, scroll: true });
    });
  }
  function saveAsSection(nid) {
    const f = ED.find(nid);
    if (!f) return;
    const d = ED.dialog({
      title: 'Save as section',
      desc: 'Reuse this ' + ED.labelOf(f.node).toLowerCase() + ' anywhere from Add → Saved.',
      body:
        '<label class="f-label"><span>Name</span></label><input class="input" id="ss-name" value="' +
        esc(ED.labelOf(f.node)) +
        '">',
      foot: '<button class="btn btn-outline btn-sm" data-close>Cancel</button><button class="btn btn-primary btn-sm" data-ok>Save section</button>'
    });
    $('#ss-name', d).focus();
    $('#ss-name', d).select();
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return ED.closeDialog();
      if (e.target.closest('[data-ok]')) {
        const name = $('#ss-name', d).value.trim() || 'Untitled section';
        const copy = JSON.parse(JSON.stringify(f.node));
        SITE.savedSections.unshift({
          id: 'ss' + Date.now(),
          name: name,
          by: 'You',
          uses: 0,
          node: () => JSON.parse(JSON.stringify(copy))
        });
        ED.closeDialog();
        S.libTab = 'saved';
        S.tab = 'add';
        S.panelOpen = true;
        ED.renderRail();
        ED.renderPanel();
        ED.toast('Saved “' + esc(name) + '” to Add → Saved');
      }
    });
  }
  function deleteSel() {
    if (!S.sel || S.sel.indexOf('chrome:') === 0) return;
    const f = ED.find(S.sel);
    if (!f || f.node.locked) {
      if (f) ED.toast('Unlock this block to delete it');
      return;
    }
    if (f.node.type === 'column') {
      ED.toast('Select the Columns block to delete it');
      return;
    }
    const name = ED.labelOf(f.node);
    ED.removeNode(f.node.id);
    ED.commit('Delete ' + name);
    S.sel = null;
    ED.afterEdit();
    ED.toast('Deleted ' + esc(name), { action: { label: 'Undo', fn: ED.undo } });
  }
  function selectParent() {
    if (!S.sel) return;
    if (S.sel.indexOf('chrome:') === 0) return ED.select(null);
    const f = ED.find(S.sel);
    if (!f) return;
    ED.select(f.parent ? f.parent.id : null, { scroll: true });
  }
  function toggleVis(nid) {
    const f = ED.find(nid);
    f.node.hidden = !f.node.hidden;
    ED.commit((f.node.hidden ? 'Hide ' : 'Show ') + ED.labelOf(f.node));
    ED.afterEdit();
  }
  function toggleLock(nid) {
    const f = ED.find(nid);
    f.node.locked = !f.node.locked;
    ED.commit((f.node.locked ? 'Lock ' : 'Unlock ') + ED.labelOf(f.node));
    ED.afterEdit();
    ED.toast(f.node.locked ? 'Locked — it can’t be edited or moved' : 'Unlocked');
  }
  function resizeColumns(node) {
    const n = node.props.cols;
    while (node.children.length < n)
      node.children.push({ id: SITE_UTILS.uid(), type: 'column', props: {}, children: [] });
    while (node.children.length > n) {
      const x = node.children.pop();
      node.children[node.children.length - 1].children.push.apply(
        node.children[node.children.length - 1].children,
        x.children
      );
    }
  }

  ED.onInspChange = function (path, val, meta) {
    meta = meta || {};
    const node = S.sel && S.sel.indexOf('chrome:') !== 0 && ED.find(S.sel) ? ED.find(S.sel).node : null;
    if (node && node.type === 'columns' && path === 'cols' && S.itab === 'content') resizeColumns(node);
    if (!node && path === 'slug' && val && val[0] !== '/') ED.page().slug = '/' + val;
    ED.commit('Edit ' + (node ? ED.labelOf(node) : 'page'), 'insp:' + (S.sel || 'page') + path);
    ED.refreshCanvas();
    ED.renderTop();
    if (meta.structural) ED.renderInspector();
    if (S.tab === 'layers') ED.renderPanel();
    if (!node && S.tab === 'pages') ED.renderPanel();
  };
  ED.onPanelChange = function (path, val, meta) {
    meta = meta || {};
    if (S.tab === 'theme') {
      SITE.theme.overrides[path] = val;
      ED.applyTheme();
      ED.commit('Change theme', 'theme:' + path);
      const g = $('.grp-top', $('#panel'));
      if (g && !g.dataset.ov) {
        ED.renderPanel();
      }
      ED.layout();
      return;
    }
    if (S.tab === 'nav') {
      ED.commit('Edit navigation', 'nav:' + path);
      ED.refreshCanvas();
      if (meta.structural) ED.renderPanel();
    }
  };

  function gotoPage(id) {
    S.page = id;
    S.sel = null;
    S.hover = null;
    ED.refreshAll();
    scroller().scrollTop = 0;
  }
  ED.gotoPage = gotoPage;
  ED.refreshAll = function () {
    ED.renderTop();
    ED.renderRail();
    ED.renderPanel();
    ED.renderCanvas();
    ED.renderInspector();
    ED.renderStatus();
    ED.renderBanner();
  };

  /* ---------- checks / publish ---------- */
  function checksHTML() {
    const iss = Blocks.checks(SITE);
    if (!iss.length)
      return (
        '<div class="chk-empty">' +
        IC('check-circle') +
        '<b>All checks passed</b><span>No broken links, missing alt text or empty SEO fields.</span></div>'
      );
    const groups = {};
    iss.forEach((i, idx) => {
      (groups[i.pageTitle] = groups[i.pageTitle] || []).push(Object.assign({ idx: idx }, i));
    });
    ED.issues = iss;
    return (
      '<div class="chk-h"><b>Before you publish</b><span>' +
      plural(iss.filter((i) => i.sev === 'error').length, 'error') +
      ' · ' +
      plural(iss.filter((i) => i.sev === 'warn').length, 'warning') +
      '</span></div>' +
      Object.keys(groups)
        .map(
          (g) =>
            '<div class="chk-g"><div class="chk-gt">' +
            esc(g) +
            '</div>' +
            groups[g]
              .map(
                (i) =>
                  '<div class="chk-row ' +
                  i.sev +
                  '">' +
                  IC(i.sev === 'error' ? 'alert' : 'info') +
                  '<span>' +
                  esc(i.text) +
                  '</span><button class="btn btn-outline btn-sm" data-act="goto-issue" data-i="' +
                  i.idx +
                  '">Fix</button></div>'
              )
              .join('') +
            '</div>'
        )
        .join('')
    );
  }
  function gotoIssue(i) {
    const it = ED.issues[i];
    ED.closePopovers();
    ED.closeDialog();
    if (it.chrome) {
      S.tab = 'nav';
      S.panelOpen = true;
      ED.select('chrome:' + it.chrome);
      ED.renderRail();
      ED.renderPanel();
      return;
    }
    if (it.page !== S.page && !isCT) gotoPage(it.page);
    if (it.nid) {
      S.itab = 'content';
      ED.select(it.nid, { scroll: true });
    } else {
      ED.select(null);
      S.tab = 'pages';
      ED.renderRail();
      ED.renderPanel();
    }
  }
  function publishDialog() {
    const changed = SITE.pages.filter((p) => p.status !== 'published');
    const iss = Blocks.checks(SITE),
      errs = iss.filter((i) => i.sev === 'error').length;
    const d = ED.dialog({
      title: 'Publish site',
      desc:
        'Publishing updates <b>' +
        SITE.domain +
        '</b> for every visitor. You can restore any earlier version from History.',
      width: 560,
      body:
        '<div class="pub-list">' +
        (changed.length
          ? changed
              .map(
                (p) =>
                  '<label class="chg"><input type="checkbox" checked data-pg="' +
                  p.id +
                  '"><div class="body"><div class="frow"><b>' +
                  esc(p.title) +
                  '</b><span class="badge ' +
                  (STATUS_B[p.status] || 'badge-muted') +
                  '">' +
                  (p.status === 'changed' ? 'Changed' : 'New draft') +
                  '</span></div><div class="where">' +
                  esc(p.slug) +
                  ' · edited by ' +
                  esc(p.updatedBy) +
                  '</div></div></label>'
              )
              .join('')
          : '<div class="muted pad">Nothing has changed since the last publish.</div>') +
        '</div>' +
        '<div class="pub-chk ' +
        (errs ? 'err' : iss.length ? 'warn' : 'ok') +
        '">' +
        IC(iss.length ? 'alert' : 'check-circle') +
        '<span>' +
        (iss.length
          ? '<b>' +
            iss.length +
            ' issue' +
            (iss.length > 1 ? 's' : '') +
            '</b> found' +
            (errs ? ' — ' + errs + ' broken link' + (errs > 1 ? 's' : '') : '')
          : '<b>All checks passed</b>') +
        '</span>' +
        (iss.length ? '<button class="btn btn-outline btn-sm" data-act="checks-from-pub">Review</button>' : '') +
        '</div>' +
        '<label class="f-label"><span>What changed? <em class="muted">(optional, shown in History)</em></span></label><input class="input" id="pub-note" placeholder="e.g. New hero copy and employer band">' +
        '<label class="chk pub-opt"><input type="checkbox" checked> Notify subscribers of new guides</label>',
      foot:
        '<button class="btn btn-outline btn-sm" data-close>Cancel</button><button class="btn btn-primary btn-sm" data-ok ' +
        (changed.length ? '' : 'disabled') +
        '>' +
        IC('rocket') +
        (errs ? 'Publish anyway' : 'Publish site') +
        '</button>'
    });
    d.addEventListener('click', (e) => {
      if (e.target.closest('[data-close]')) return ED.closeDialog();
      if (e.target.closest('[data-act="checks-from-pub"]')) {
        ED.closeDialog();
        openChecks();
        return;
      }
      if (e.target.closest('[data-ok]')) {
        const ids = $$('[data-pg]:checked', d).map((c) => c.dataset.pg);
        const note = $('#pub-note', d).value.trim();
        ids.forEach((id) => {
          const p = SITE.pages.find((x) => x.id === id);
          p.status = 'published';
          p.updatedAt = '2026-11-15T12:30';
          p.updatedBy = 'Rotimi B.';
        });
        SITE.versions.unshift({
          id: 'v15',
          kind: 'published',
          at: '2026-11-15T12:30',
          by: 'Rotimi B.',
          note: note || 'Published ' + ids.length + ' page' + (ids.length > 1 ? 's' : ''),
          pages: ids,
          current: true
        });
        SITE.versions.forEach((v, i) => {
          if (i) v.current = false;
        });
        S.save = 'published';
        ED.closeDialog();
        ED.refreshAll();
        ED.toast(
          IC('check-circle') +
            '<b>Site published</b> · ' +
            ids.length +
            ' page' +
            (ids.length > 1 ? 's' : '') +
            ' live on ' +
            SITE.domain,
          { action: { label: 'View live ↗', href: 'public-home.html' }, timeout: 6000 }
        );
      }
    });
  }
  const STATUS_B = { changed: 'badge-warning-soft', draft: 'badge-muted' };
  function openChecks() {
    const a = $('[data-act="checks"]');
    ED.popover(a, '<div class="checks-pop">' + checksHTML() + '</div>', { width: 420, align: 'right' });
  }

  /* ---------- banner / states ---------- */
  ED.renderBanner = function () {
    const b = $('#banner');
    b.innerHTML = S.conflict
      ? '<div class="ed-banner">' +
        IC('alert') +
        '<span><b>Ada E. edited this page 2 min ago.</b> Reload to pick up her changes before you publish — your unsaved edits in this tab are kept as a draft.</span><button class="btn btn-outline btn-sm" data-act="review-conflict">Review changes</button><button class="btn btn-primary btn-sm" data-act="reload-conflict">Reload page</button><button class="ib" data-act="dismiss-conflict" aria-label="Dismiss">' +
        IC('x') +
        '</button></div>'
      : '';
  };
  ED.renderStates = function () {
    const b = (k, l) =>
      '<button data-act="state" data-s="' + k + '" class="' + (S.stateOn === k ? 'on' : '') + '">' + l + '</button>';
    $('#states').innerHTML =
      '<span class="lbl">Prototype states</span>' +
      b('conflict', 'Conflict banner') +
      b('checks', 'Checks popover') +
      b('offline', 'Offline') +
      b('empty', 'Empty page') +
      '<a href="index.html">Index</a>';
  };

  /* ---------- preview ---------- */
  function togglePreview(on) {
    S.preview = on;
    $('#ed').classList.toggle('is-preview', on);
    if (on) {
      try {
        localStorage.sbDoc = JSON.stringify({
          pages: SITE.pages,
          header: SITE.header,
          footer: SITE.footer,
          theme: SITE.theme
        });
      } catch (e) {}
      const w = ED.devices[S.device].w,
        z = ED.zoomValue();
      frame().innerHTML =
        '<iframe class="pv-frame" title="Preview" src="public-home.html?embed=1&live=1&page=' +
        (isCT ? '&course=' + S.previewCourse : S.page) +
        '" style="width:' +
        w +
        'px;height:' +
        Math.round(($('#scroll').clientHeight - 40) / z) +
        'px"></iframe>';
      wrap().style.height = Math.round($('#scroll').clientHeight - 40) + 'px';
      ovEl().innerHTML = '';
      $('#banner').innerHTML =
        '<div class="ed-banner prev">' +
        IC('eye') +
        '<span><b>Preview</b> · links, menus, FAQ and forms work as they will for visitors.</span><button class="btn btn-primary btn-sm" data-act="preview">Exit preview</button></div>';
      ED.layout();
    } else {
      ED.renderBanner();
      ED.renderCanvas();
    }
    ED.renderTop();
  }

  /* ---------- menus ---------- */
  function pageMenu(anchor) {
    const pop = ED.popover(
      anchor,
      '<div class="menu-label">Pages</div>' +
        SITE.pages
          .slice(0, 7)
          .map(
            (p) =>
              '<button class="menu-item" data-go="' +
              p.id +
              '">' +
              IC(p.slug === '/' ? 'home' : 'file') +
              '<span>' +
              esc(p.title) +
              '</span><span class="badge ' +
              { published: 'badge-success-soft', changed: 'badge-warning-soft', draft: 'badge-muted' }[p.status] +
              '" style="margin-left:auto">' +
              { published: 'Published', changed: 'Changed', draft: 'Draft' }[p.status] +
              '</span></button>'
          )
          .join('') +
        '<div class="menu-sep"></div><a class="menu-item" href="pages.html">' +
        IC('files') +
        'All pages & redirects…</a><button class="menu-item" data-newpage>' +
        IC('plus') +
        'New page</button>',
      { width: 280 }
    );
    pop.addEventListener('click', (e) => {
      const g = e.target.closest('[data-go]');
      if (g) {
        ED.closePopovers();
        gotoPage(g.dataset.go);
      }
      if (e.target.closest('[data-newpage]')) {
        ED.closePopovers();
        addPageMenu(anchor);
      }
    });
  }
  function createPage(kind) {
    const id = 'page' + Date.now();
    const sections = [];
    const mk = (t, o) => {
      const n = Blocks.create(t);
      Object.assign(n.props, o || {});
      return n;
    };
    if (kind !== 'blank')
      sections.push(
        mk('hero', {
          variant: 'centered',
          eyebrow: 'New page',
          title: 'A clear headline<br><em>for this page</em>',
          image: '',
          stat: null,
          featured: { show: false }
        })
      );
    if (kind === 'landing') sections.push(mk('features'), mk('cta'));
    if (kind === 'programme') sections.push(mk('stats'), mk('coursegrid'), mk('faq'), mk('cta'));
    if (kind === 'blog') sections.push(mk('postsgrid', { limit: 6 }));
    const pg = {
      id: id,
      title: 'Untitled page',
      slug: '/untitled-page',
      status: 'draft',
      nav: false,
      updatedAt: '2026-11-15T12:30',
      updatedBy: 'Rotimi B.',
      seo: { title: '', description: '', og: '', noindex: false },
      sections: sections
    };
    SITE.pages.push(pg);
    ED.commit('Add page');
    gotoPage(id);
    ED.toast('Created “Untitled page” — set its title and URL in the inspector');
  }
  function addPageMenu(anchor) {
    const pop = ED.popover(
      anchor,
      '<div class="menu-label">Start from…</div>' +
        [
          ['blank', 'Blank page', 'file'],
          ['landing', 'Landing page', 'rocket'],
          ['programme', 'Programme page', 'cap'],
          ['blog', 'Blog index', 'newspaper']
        ]
          .map((o) => '<button class="menu-item" data-k="' + o[0] + '">' + IC(o[2]) + o[1] + '</button>')
          .join(''),
      { width: 230 }
    );
    pop.addEventListener('click', (e) => {
      const b = e.target.closest('[data-k]');
      if (b) {
        ED.closePopovers();
        createPage(b.dataset.k);
      }
    });
  }

  const ZOOMS = [0.25, 0.33, 0.5, 0.67, 0.75, 0.9, 1, 1.25, 1.5];
  function stepZoom(dir) {
    const z = ED.zoomValue();
    let n =
      dir > 0
        ? ZOOMS.find((v) => v > z + 0.005)
        : ZOOMS.slice()
            .reverse()
            .find((v) => v < z - 0.005);
    if (n) {
      S.zoom = n;
      ED.renderTop();
      ED.layout();
    }
  }

  const plural = (n, word) => n + ' ' + word + (n === 1 ? '' : 's');
  const ACT = {
    device: (b) => {
      S.device = b.dataset.d;
      ED.renderTop();
      ED.renderCanvas();
      if (S.sel && S.itab === 'style') ED.renderInspector();
    },
    'zoom-in': () => stepZoom(1),
    'zoom-out': () => stepZoom(-1),
    'zoom-menu': (b) => {
      const pop = ED.popover(
        b,
        '<button class="menu-item" data-z="fit">Fit to width</button>' +
          [0.5, 0.75, 1, 1.25]
            .map((z) => '<button class="menu-item" data-z="' + z + '">' + z * 100 + '%</button>')
            .join(''),
        { width: 170 }
      );
      pop.addEventListener('click', (e) => {
        const z = e.target.closest('[data-z]');
        if (z) {
          S.zoom = z.dataset.z === 'fit' ? 'fit' : Number(z.dataset.z);
          ED.closePopovers();
          ED.renderTop();
          ED.layout();
        }
      });
    },
    undo: () => ED.undo(),
    redo: () => ED.redo(),
    checks: (b) => openChecks(),
    preview: () => togglePreview(!S.preview),
    'theme-toggle': () => {
      const d = document.documentElement.classList.toggle('dark');
      try {
        localStorage.cioTheme = d ? 'dark' : 'light';
      } catch (e) {}
      ED.renderTop();
    },
    publish: () => publishDialog(),
    'page-menu': (b) => pageMenu(b),
    'course-menu': (b) => {
      const pop = ED.popover(
        b,
        '<div class="menu-label">Preview this template with…</div>' +
          SITE.data.courses
            .filter((c) => c.status === 'published' && SITE.data.courseDetails[c.slug])
            .map(
              (c) =>
                '<button class="menu-item" data-c="' +
                c.slug +
                '">' +
                IC('book') +
                '<span>' +
                esc(c.title) +
                '</span></button>'
            )
            .join(''),
        { width: 320 }
      );
      pop.addEventListener('click', (e) => {
        const c = e.target.closest('[data-c]');
        if (c) {
          S.previewCourse = c.dataset.c;
          ED.closePopovers();
          ED.renderTop();
          ED.renderCanvas();
        }
      });
    },
    tab: (b) => {
      const t = b.dataset.tab;
      if (S.tab === t && S.panelOpen) S.panelOpen = false;
      else {
        S.tab = t;
        S.panelOpen = true;
      }
      ED.renderRail();
      ED.renderPanel();
      ED.layout();
    },
    collapse: () => {
      S.panelOpen = false;
      ED.renderRail();
      ED.renderPanel();
      ED.layout();
    },
    shortcuts: () =>
      ED.dialog({
        title: 'Keyboard shortcuts',
        width: 460,
        body:
          '<div class="kbd-list">' +
          [
            ['⌘ Z / ⇧⌘ Z', 'Undo / redo'],
            ['⌘ D', 'Duplicate selection'],
            ['Delete / ⌫', 'Delete selection'],
            ['↑ ↓', 'Select previous / next sibling'],
            ['←  →', 'Select parent / first child'],
            ['⌥ ↑ ↓', 'Move block up / down'],
            ['Esc', 'Select parent, then deselect'],
            ['Double-click text', 'Edit inline'],
            ['/', 'Search blocks'],
            ['⌘ S', 'Save draft now']
          ]
            .map((k) => '<div><kbd>' + k[0] + '</kbd><span>' + k[1] + '</span></div>')
            .join('') +
          '</div>',
        foot: '<button class="btn btn-primary btn-sm" data-close>Done</button>'
      }).addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) ED.closeDialog();
      }),
    cat: (b) => {
      S.collapsed['cat:' + b.dataset.cat] = !S.collapsed['cat:' + b.dataset.cat];
      ED.renderPanel();
    },
    libtab: (b) => {
      S.libTab = b.dataset.t;
      ED.renderPanel();
    },
    lcollapse: (b) => {
      S.collapsed['l:' + b.dataset.nid] = !S.collapsed['l:' + b.dataset.nid];
      ED.renderPanel();
    },
    'collapse-all': () => {
      ED.flat().forEach((x) => {
        if (x.node.children && x.node.children.length) S.collapsed['l:' + x.node.id] = true;
      });
      ED.renderPanel();
    },
    vis: (b) => toggleVis(b.dataset.nid),
    lock: (b) => toggleLock(b.dataset.nid),
    select: (b) => ED.select(b.dataset.nid, { scroll: true }),
    'select-none': () => ED.select(null),
    'select-parent': () => selectParent(),
    itab: (b) => {
      S.itab = b.dataset.t;
      ED.renderInspector();
    },
    'goto-page': (b) => gotoPage(b.dataset.id),
    'page-settings': (b) => {
      gotoPage(b.dataset.id);
    },
    'add-page-menu': (b) => addPageMenu(b),
    template: (b) => {
      const id = b.dataset.id;
      if (SITE.theme.template === 'custom') ED.customOverrides = SITE.theme.overrides;
      SITE.theme.template = id;
      SITE.theme.overrides = id === 'custom' ? ED.customOverrides || {} : {};
      ED.commit('Switch template', 'tpl');
      ED.renderPanel();
      ED.renderCanvas();
      ED.toast('Switched to <b>' + Blocks.TEMPLATES[id].name + '</b> — your content is unchanged');
    },
    'theme-reset': () => {
      SITE.theme.overrides = {};
      ED.commit('Reset theme');
      ED.renderPanel();
      ED.renderCanvas();
    },
    acc: (b) => {
      S.collapsed[b.dataset.id] = !S.collapsed[b.dataset.id];
      ED.renderPanel();
    },
    upload: () => {
      const a = SITE.assets[(Math.random() * 11) | 0];
      SITE.assets.unshift({
        id: 'u' + Date.now(),
        name: 'upload-' + (SITE.assets.length + 1) + '.jpg',
        url: a.url,
        w: 1600,
        h: 1000,
        size: '230 KB',
        alt: ''
      });
      S.assetSel = SITE.assets[0].id;
      ED.renderPanel();
      ED.toast('Uploaded upload-' + SITE.assets.length + '.jpg — add alt text');
    },
    asset: (b) => {
      S.assetSel = b.dataset.id;
      ED.renderPanel();
    },
    'asset-use': () => {
      const a = SITE.assets.find((x) => x.id === S.assetSel);
      const f = S.sel && S.sel.indexOf('chrome:') !== 0 && ED.find(S.sel);
      if (!f) return ED.toast('Select a block with an image first');
      const def = R[f.node.type];
      const key = def.fields.find((x) => x.type === 'image');
      if (!key) return ED.toast('The selected block has no image field');
      Blocks.set(f.node.props, key.key, a.url);
      if (f.node.props.imageAlt === '' && a.alt) f.node.props.imageAlt = a.alt;
      if (f.node.type === 'image' && !f.node.props.alt) f.node.props.alt = a.alt;
      ED.commit('Set image');
      ED.afterEdit();
    },
    'asset-copy': () => ED.toast('Copied image URL'),
    'open-nav': () => {
      S.tab = 'nav';
      S.panelOpen = true;
      ED.renderRail();
      ED.renderPanel();
      ED.layout();
    },
    'lock-sel': () => toggleLock(S.sel),
    'save-section': () => saveAsSection(S.sel),
    'delete-sel': () => deleteSel(),
    'dup-page': () => {
      const p = ED.page(),
        c = JSON.parse(JSON.stringify(p));
      c.id = 'page' + Date.now();
      c.title = p.title + ' copy';
      c.slug = p.slug + '-copy';
      c.status = 'draft';
      c.sections = c.sections.map(Blocks.clone);
      SITE.pages.push(c);
      ED.commit('Duplicate page');
      gotoPage(c.id);
      ED.toast('Duplicated as draft');
    },
    'del-page': () => {
      const p = ED.page();
      if (SITE.pages.length < 2) return;
      const d = ED.dialog({
        title: 'Delete “' + esc(p.title) + '”?',
        desc: 'The page is removed from your site. Links that point to it will show up in Checks.',
        body: '',
        foot: '<button class="btn btn-outline btn-sm" data-close>Cancel</button><button class="btn btn-destructive btn-sm" data-ok>Delete page</button>'
      });
      d.addEventListener('click', (e) => {
        if (e.target.closest('[data-close]')) ED.closeDialog();
        if (e.target.closest('[data-ok]')) {
          SITE.pages.splice(SITE.pages.indexOf(p), 1);
          ED.commit('Delete page');
          ED.closeDialog();
          gotoPage(SITE.pages[0].id);
        }
      });
    },
    'tb-up': () => {
      if (ED.moveSibling(S.sel, -1)) {
        ED.commit('Move up');
        ED.afterEdit({ scroll: true });
      }
    },
    'tb-down': () => {
      if (ED.moveSibling(S.sel, 1)) {
        ED.commit('Move down');
        ED.afterEdit({ scroll: true });
      }
    },
    'tb-parent': () => selectParent(),
    'tb-dup': () => {
      const c = ED.duplicate(S.sel);
      if (c) {
        ED.commit('Duplicate');
        ED.afterEdit({ select: c.id, scroll: true });
      }
    },
    'tb-hide': () => {
      const f = ED.find(S.sel),
        k = ED.currentDeviceKey();
      f.node.adv = f.node.adv || {};
      f.node.adv[k] = !f.node.adv[k];
      ED.commit('Toggle visibility');
      ED.afterEdit();
      ED.toast(
        f.node.adv[k]
          ? 'Hidden on ' + ED.devices[S.device].label + ' — shown dimmed in the editor'
          : 'Visible on ' + ED.devices[S.device].label
      );
    },
    'tb-save': () => saveAsSection(S.sel),
    'tb-lock': () => toggleLock(S.sel),
    'tb-del': () => deleteSel(),
    'plus-in': (b) => insertPopover(b, b.dataset.nid, ED.find(b.dataset.nid).node.children.length),
    'add-at': (b) => insertPopover(b.querySelector('button'), null, Number(b.dataset.index)),
    'empty-add': (b) => ED.addTemplate(b.dataset.tpl, 0),
    'goto-issue': (b) => gotoIssue(Number(b.dataset.i)),
    'reload-conflict': () => {
      S.conflict = false;
      ED.renderBanner();
      ED.toast('Reloaded — Ada’s changes to the hero are now in your draft');
    },
    'review-conflict': () => ED.toast('Ada changed: Hero headline, 1 button label'),
    'dismiss-conflict': () => {
      S.conflict = false;
      ED.renderBanner();
    },
    state: (b) => {
      const s = b.dataset.s;
      if (s === 'conflict') {
        S.conflict = !S.conflict;
        ED.renderBanner();
      }
      if (s === 'checks') openChecks();
      if (s === 'offline') {
        S.save = S.save === 'offline' ? 'saved' : 'offline';
        ED.renderSaveStatus();
      }
      if (s === 'empty') {
        if (backupSections) {
          ED.page().sections = backupSections;
          backupSections = null;
          S.stateOn = null;
        } else {
          backupSections = ED.page().sections;
          ED.page().sections = [];
          S.stateOn = 'empty';
        }
        S.sel = null;
        ED.afterEdit();
      }
      ED.renderStates();
    }
  };
  ED.ACT = ACT;

  /* ================================================================ global events */
  ED.wireGlobal = function () {
    document.addEventListener('click', (e) => {
      if (ED.justDragged) return;
      if (e.target.closest('.pop') && !e.target.closest('[data-act]')) return;
      const b = e.target.closest('[data-act]');
      if (b && ACT[b.dataset.act] && !b.closest('#insp .rep, #panel .f')) {
        e.preventDefault();
        ACT[b.dataset.act](b);
        return;
      }
      const tile = e.target.closest('[data-lib]');
      if (tile) {
        addFromLib(ED.libItems()[Number(tile.dataset.lib)]);
        return;
      }
      const tpl = e.target.closest('[data-tpl]');
      if (tpl && !tpl.dataset.act) {
        const t = SITE.sectionTemplates.find((x) => x.id === tpl.dataset.tpl);
        const n = Blocks.clone(t.make());
        ED.insertAfterSelection(n);
        ED.commit('Add ' + t.name);
        ED.afterEdit({ select: n.id, scroll: true });
        return;
      }
      const sv = e.target.closest('[data-saved]');
      if (sv) {
        const t = SITE.savedSections.find((x) => x.id === sv.dataset.saved);
        const n = Blocks.clone(t.node());
        t.uses++;
        ED.insertAfterSelection(n);
        ED.commit('Add ' + t.name);
        ED.afterEdit({ select: n.id, scroll: true });
        return;
      }
      const row = e.target.closest('.layer-row');
      if (row && !e.target.closest('button')) {
        if (row.dataset.chrome) {
          ED.select('chrome:' + row.dataset.chrome, { scroll: true });
          return;
        }
        ED.select(row.dataset.nid, { scroll: true });
      }
    });
    document.addEventListener('input', (e) => {
      if (e.target.id === 'lib-q') {
        S.search = e.target.value;
        const pos = e.target.selectionStart;
        ED.renderPanel();
        const i = $('#lib-q');
        i.focus();
        i.setSelectionRange(pos, pos);
      }
      if (e.target.id === 'asset-q') {
        S.assetQ = e.target.value;
        const pos = e.target.selectionStart;
        ED.renderPanel();
        const i = $('#asset-q');
        i.focus();
        i.setSelectionRange(pos, pos);
      }
      if (e.target.id === 'asset-alt') {
        const a = SITE.assets.find((x) => x.id === S.assetSel);
        a.alt = e.target.value;
      }
    });
    document.addEventListener('keydown', onKey);
  };
  const typing = () => {
    const a = document.activeElement;
    return a && (/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName) || a.isContentEditable);
  };
  function onKey(e) {
    const mod = e.metaKey || e.ctrlKey;
    if (e.key === 'Escape') {
      if ($('#dlg')) return ED.closeDialog();
      if ($('.pop')) return ED.closePopovers();
      if (cancelDrag()) return;
      if (S.preview) return togglePreview(false);
      if (typing()) {
        document.activeElement.blur();
        return;
      }
      if (S.sel) selectParent();
      return;
    }
    if (mod && !typing() && e.key.toLowerCase() === 'z') {
      e.preventDefault();
      e.shiftKey ? ED.redo() : ED.undo();
      return;
    }
    if (mod && !typing() && e.key.toLowerCase() === 'y') {
      e.preventDefault();
      ED.redo();
      return;
    }
    if (mod && e.key.toLowerCase() === 's') {
      e.preventDefault();
      ED.toast('Draft saved');
      return;
    }
    if (typing() || S.editing || S.preview || $('#dlg')) return;
    if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault();
      if (S.sel && S.sel.indexOf('chrome:') !== 0) ACT['tb-dup']();
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      deleteSel();
      return;
    }
    if (e.key === '/') {
      e.preventDefault();
      S.tab = 'add';
      S.libTab = 'blocks';
      S.panelOpen = true;
      ED.renderRail();
      ED.renderPanel();
      const i = $('#lib-q');
      if (i) i.focus();
      return;
    }
    if (!S.sel || S.sel.indexOf('chrome:') === 0) return;
    const f = ED.find(S.sel);
    if (!f) return;
    if (e.altKey && (e.key === 'ArrowUp' || e.key === 'ArrowDown')) {
      e.preventDefault();
      ACT[e.key === 'ArrowUp' ? 'tb-up' : 'tb-down']();
      return;
    }
    if (e.key === 'ArrowUp' || e.key === 'ArrowDown') {
      e.preventDefault();
      const j = f.index + (e.key === 'ArrowUp' ? -1 : 1);
      if (f.list[j]) ED.select(f.list[j].id, { scroll: true });
      return;
    }
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      selectParent();
      return;
    }
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      if (f.node.children && f.node.children[0]) ED.select(f.node.children[0].id, { scroll: true });
    }
  }

  /* ================================================================ init */
  ED.on('restore', () => {
    ED.refreshAll();
  });
  ED.on('save', () => {
    ED.renderSaveStatus();
  });
  ED.on('history', () => {
    ED.renderSaveStatus();
  });
  ED.init = function () {
    try {
      if (localStorage.cioTheme === 'dark') document.documentElement.classList.add('dark');
    } catch (e) {}
    ED.buildShell();
    const q = new URLSearchParams(location.search);
    if (q.get('device') && ED.devices[q.get('device')]) S.device = q.get('device');
    if (q.get('tab')) S.tab = q.get('tab');
    if (q.get('page') && !isCT) S.page = q.get('page');
    if (q.get('theme') && Blocks.TEMPLATES[q.get('theme')]) {
      SITE.theme = { template: q.get('theme'), overrides: {} };
    }
    if (q.get('zoom')) S.zoom = q.get('zoom') === 'fit' ? 'fit' : Number(q.get('zoom'));
    if (q.get('panel') === '0') S.panelOpen = false;
    if (isCT) {
      S.tab = 'add';
    }
    ED.initHistory();
    ED.refreshAll();
    ED.renderStates();
    ED.wireCanvas();
    ED.wirePanel();
    ED.wireGlobal();
    addEventListener('resize', () => {
      ED.renderTop();
      ED.layout();
    });
    if (q.get('state') === 'conflict') {
      S.conflict = true;
      ED.renderBanner();
    }
    if (q.get('sel')) {
      const t = q.get('sel');
      const hit = ED.flat().find((x) => x.node.type === t);
      if (hit) ED.select(hit.node.id, { scroll: false });
    }
    if (q.get('state') === 'checks') setTimeout(openChecks, 200);
    if (q.get('state') === 'publish') setTimeout(publishDialog, 200);
    if (q.get('state') === 'empty') ACT.state({ dataset: { s: 'empty' } });
    ED.renderTop();
    setTimeout(() => ED.layout(), 120);
  };
})();
