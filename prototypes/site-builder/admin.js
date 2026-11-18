/* admin.js — shared shell + helpers for the Site area screens (org sidebar, header, sub-navigation, toast, dialog, menu). */
(function () {
  const IC = window.IC;
  const esc = (s) =>
    String(s == null ? '' : s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
    );
  const NOW = new Date('2026-11-15T10:30:00');
  const UI = (window.UI = { IC, esc, NOW });

  try {
    if (
      localStorage.cioTheme === 'dark' ||
      (!localStorage.cioTheme && matchMedia('(prefers-color-scheme: dark)').matches)
    )
      document.documentElement.classList.add('dark');
  } catch (e) {}

  UI.rel = (iso) => {
    const d = new Date(iso);
    const mins = Math.round((NOW - d) / 60000);
    if (mins < 1) return 'just now';
    if (mins < 60) return mins + ' min ago';
    const hrs = Math.round(mins / 60);
    if (hrs < 24) return hrs + ' hr ago';
    const days = Math.round(hrs / 24);
    if (days < 8) return days === 1 ? 'yesterday' : days + ' days ago';
    return d.toLocaleDateString('en-GB', {
      day: 'numeric',
      month: 'short',
      year: d.getFullYear() === NOW.getFullYear() ? undefined : 'numeric'
    });
  };
  UI.date = (iso, long) =>
    new Date(iso).toLocaleDateString(
      'en-GB',
      long
        ? { weekday: 'short', day: 'numeric', month: 'long', year: 'numeric' }
        : { day: 'numeric', month: 'short', year: 'numeric' }
    );
  UI.time = (iso) => new Date(iso).toLocaleTimeString('en-GB', { hour: '2-digit', minute: '2-digit' });
  UI.initials = (name) =>
    name
      .split(/[\s.]+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((s) => s[0])
      .join('')
      .toUpperCase();
  UI.avatar = (name) => '<span class="av" title="' + esc(name) + '">' + esc(UI.initials(name)) + '</span>';
  UI.statusPill = (s) =>
    '<span class="pill-s ' +
    s +
    '">' +
    ({
      published: 'Published',
      changed: 'Changed',
      draft: 'Draft',
      scheduled: 'Scheduled',
      new: 'New',
      replied: 'Replied',
      archived: 'Archived'
    }[s] || s) +
    '</span>';
  UI.$ = (sel, root) => (root || document).querySelector(sel);
  UI.$$ = (sel, root) => Array.from((root || document).querySelectorAll(sel));

  const NAV = [
    ['Dashboard', 'home'],
    ['Courses', 'book'],
    ['Programs', 'cap'],
    ['Community', 'message'],
    ['Audience', 'users'],
    ['Media', 'image'],
    ['Site', 'globe', 'pages.html'],
    ['Settings', 'settings']
  ];
  const SUB = [
    ['pages', 'Pages', 'files', 'pages.html'],
    ['templates', 'Templates', 'template', 'templates.html'],
    ['posts', 'Posts', 'newspaper', 'posts.html'],
    ['forms', 'Forms', 'inbox', 'forms.html'],
    ['history', 'History', 'history', 'history.html']
  ];

  function mount() {
    const body = document.body;
    const side = UI.$('[data-sidebar]');
    if (side)
      side.outerHTML =
        '<aside class="sidebar"><div class="brand"><div class="brand-mark">U</div><div class="brand-name">Uptrail</div></div>' +
        NAV.map(
          (n) =>
            '<a class="nav-item ' +
            (n[0] === 'Site' ? 'active' : '') +
            '" href="' +
            (n[2] || '#') +
            '">' +
            IC(n[1]) +
            n[0] +
            '</a>'
        ).join('') +
        '<div class="sidebar-foot"><div class="avatar">RB</div><div class="who"><div class="nm">Rotimi B.</div><div class="rl">Admin</div></div></div></aside>';

    const head = UI.$('[data-header]');
    if (head) {
      const crumbs = head.dataset.header.split('/').map((c) => c.trim());
      const trail = crumbs
        .map((c, i) =>
          i === crumbs.length - 1
            ? '<span class="here">' + esc(c) + '</span>'
            : '<a href="' + (i === 0 ? 'pages.html' : '#') + '">' + esc(c) + '</a>'
        )
        .join('<span class="sep">/</span>');
      head.outerHTML =
        '<header class="app-header"><button class="btn btn-ghost btn-sm" aria-label="Toggle sidebar" style="padding:0 6px">' +
        IC('sidebar') +
        '</button><span class="vsep"></span><nav class="crumbs"><a href="#" class="org-crumb"><span class="brand-mark" style="width:18px;height:18px;font-size:10px;border-radius:5px">U</span>Uptrail</a><span class="sep">/</span>' +
        trail +
        '</nav><span class="grow"></span><a class="btn btn-outline btn-sm" href="public-home.html" target="_blank">' +
        IC('external') +
        'View site</a><div class="hsearch">' +
        IC('search') +
        '<span>Search</span><span class="kbd">⌘</span><span class="kbd">K</span></div><button class="icon-btn" data-theme-toggle aria-label="Toggle theme">' +
        IC(document.documentElement.classList.contains('dark') ? 'moon' : 'sun') +
        '</button></header>';
    }

    const sub = UI.$('[data-subnav]');
    if (sub)
      sub.outerHTML =
        '<nav class="subnav" aria-label="Site sections">' +
        SUB.map(
          (s) =>
            '<a class="' +
            (s[0] === sub.dataset.subnav ? 'on' : '') +
            '" href="' +
            s[3] +
            '">' +
            IC(s[2]) +
            s[1] +
            '</a>'
        ).join('') +
        '<span class="grow"></span><a class="btn btn-primary btn-sm" href="editor.html">' +
        IC('pen') +
        'Open builder</a></nav>';
  }

  UI.portal = () =>
    UI.$('#ui-portal') || body().appendChild(Object.assign(document.createElement('div'), { id: 'ui-portal' }));
  const body = () => document.body;

  let toastTimer;
  UI.toast = (msg, o) => {
    o = o || {};
    UI.$$('.toast').forEach((t) => t.remove());
    const t = document.createElement('div');
    t.className = 'toast';
    t.setAttribute('role', 'status');
    t.innerHTML =
      '<span>' +
      (o.icon === false ? '' : IC('check-circle') + ' ') +
      msg +
      '</span>' +
      (o.action ? '<a href="' + (o.action.href || '#') + '" data-toast-act>' + o.action.label + '</a>' : '');
    UI.portal().appendChild(t);
    if (o.action && o.action.fn)
      UI.$('[data-toast-act]', t).addEventListener('click', (e) => {
        e.preventDefault();
        o.action.fn();
        t.remove();
      });
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => t.remove(), o.timeout || 3400);
  };

  UI.closeDialog = () => {
    const d = UI.$('#dlg');
    if (d) d.remove();
  };
  UI.dialog = (o) => {
    UI.closeDialog();
    const sc = document.createElement('div');
    sc.className = 'scrim';
    sc.id = 'dlg';
    sc.innerHTML =
      '<div class="dialog" role="dialog" aria-modal="true" aria-label="' +
      esc(o.title) +
      '" style="max-width:' +
      (o.width || 520) +
      'px;position:relative"><div class="dialog-head"><div class="dialog-title">' +
      o.title +
      '</div>' +
      (o.desc ? '<div class="dialog-desc">' + o.desc + '</div>' : '') +
      '</div><div class="dialog-body">' +
      (o.body || '') +
      '</div><div class="dialog-foot">' +
      (o.foot || '') +
      '</div></div>';
    sc.addEventListener('mousedown', (e) => {
      if (e.target === sc) UI.closeDialog();
    });
    UI.portal().appendChild(sc);
    window.hydrateIcons(sc);
    if (o.onMount) o.onMount(sc);
    const first = UI.$('input:not([type=checkbox]):not([type=radio]), textarea, select', sc);
    if (first && !o.noFocus) first.focus();
    return sc;
  };
  UI.confirm = (o) =>
    UI.dialog({
      title: o.title,
      desc: o.desc,
      body: o.body || '',
      width: o.width || 440,
      foot:
        '<button class="btn btn-outline btn-sm" data-close>Cancel</button><button class="btn ' +
        (o.danger ? 'btn-destructive' : 'btn-primary') +
        ' btn-sm" data-ok>' +
        o.ok +
        '</button>',
      onMount: (d) => {
        UI.$('[data-close]', d).onclick = UI.closeDialog;
        UI.$('[data-ok]', d).onclick = () => {
          UI.closeDialog();
          o.onOk && o.onOk(d);
        };
      }
    });

  UI.menu = (anchor, html, o) => {
    UI.closeMenus();
    o = o || {};
    const m = document.createElement('div');
    m.className = 'menu pop-menu';
    m.style.position = 'fixed';
    m.style.minWidth = (o.width || 200) + 'px';
    m.innerHTML = html;
    UI.portal().appendChild(m);
    window.hydrateIcons(m);
    const r = anchor.getBoundingClientRect();
    const w = m.offsetWidth;
    m.style.top = Math.min(r.bottom + 4, innerHeight - m.offsetHeight - 8) + 'px';
    m.style.left = Math.max(8, Math.min(innerWidth - w - 8, o.align === 'left' ? r.left : r.right - w)) + 'px';
    m.style.zIndex = 300;
    m.addEventListener('click', (e) => {
      if (e.target.closest('.menu-item')) setTimeout(UI.closeMenus, 0);
    });
    return m;
  };
  UI.closeMenus = () => UI.$$('.pop-menu').forEach((m) => m.remove());
  document.addEventListener('mousedown', (e) => {
    if (!e.target.closest('.pop-menu')) UI.closeMenus();
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape') {
      if (UI.$('.pop-menu')) UI.closeMenus();
      else UI.closeDialog();
    }
  });

  UI.stateBar = (states, initial, onChange) => {
    const bar = document.createElement('div');
    bar.className = 'state-bar';
    bar.innerHTML =
      '<span class="lbl">Prototype states</span>' +
      states.map((s) => '<button data-state="' + s[0] + '">' + s[1] + '</button>').join('');
    document.body.appendChild(bar);
    const show = (s) => {
      UI.$$('button', bar).forEach((b) => b.classList.toggle('on', b.dataset.state === s));
      onChange(s);
    };
    bar.addEventListener('click', (e) => {
      const b = e.target.closest('button');
      if (b) show(b.dataset.state);
    });
    show(new URLSearchParams(location.search).get('state') || initial);
    return show;
  };

  document.addEventListener('click', (e) => {
    const t = e.target.closest('[data-theme-toggle]');
    if (!t) return;
    const dark = document.documentElement.classList.toggle('dark');
    try {
      localStorage.cioTheme = dark ? 'dark' : 'light';
    } catch (err) {}
    t.innerHTML = IC(dark ? 'moon' : 'sun');
  });

  UI.toCsv = (rows) =>
    rows.map((r) => r.map((c) => '"' + String(c == null ? '' : c).replace(/"/g, '""') + '"').join(',')).join('\n');
  UI.download = (name, text) => {
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([text], { type: 'text/csv' }));
    a.download = name;
    a.click();
  };

  UI.miniThumb = (themeId, title) => {
    const t = Blocks.TEMPLATES[themeId];
    const css = Blocks.themeCss({ template: themeId, overrides: {} });
    return (
      '<div class="mini" style="' +
      css +
      '"><div class="m-bar"><i></i><b></b><b></b><b></b></div><div class="m-h">' +
      (title || 'Build skills<br><em>that matter</em>') +
      '</div><div class="m-p"></div><div class="m-p"></div><div class="m-row"><span class="m-btn"></span><span class="m-btn o"></span></div><div class="m-cards"><i></i><i></i><i></i></div></div>'
    );
  };

  document.addEventListener('DOMContentLoaded', () => {
    mount();
    window.hydrateIcons(document);
    UI.$$('[data-theme-toggle]').forEach(
      (b) => (b.innerHTML = IC(document.documentElement.classList.contains('dark') ? 'moon' : 'sun'))
    );
    document.dispatchEvent(new Event('ui-ready'));
  });
})();
