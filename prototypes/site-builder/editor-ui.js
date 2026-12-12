/*
 * editor-ui.js — builder shell: top bar, left rail + panels (Add, Layers, Pages, Theme, Navigation, Assets) and the
 * right inspector (Content / Style / Advanced, page settings, chrome settings). Canvas + drag lives in editor-canvas.js.
 */
(function () {
  const { S, $, $$ } = ED;
  const R = Blocks.REGISTRY,
    esc = Blocks.esc,
    IC = window.IC;
  const isCT = ED.mode === 'course-template';
  const L = SITE_UTILS.L;
  const BPK = { desktop: 'd', tablet: 't', mobile: 'm' };
  const STATUS = {
    published: ['badge-success-soft', 'Published'],
    changed: ['badge-warning-soft', 'Changed'],
    draft: ['badge-muted', 'Draft']
  };

  /* ================================================================ shell */
  ED.buildShell = function () {
    document.body.classList.add('ed-page');
    document.body.innerHTML =
      '<div class="ed" id="ed"><header class="ed-top" id="top"></header><div class="ed-main"><nav class="ed-rail" id="rail" aria-label="Builder tools"></nav><aside class="ed-panel" id="panel" aria-label="Builder panel"></aside><main class="ed-stage" id="stage"><div id="banner"></div><div class="ed-scroll" id="scroll"><div class="ed-wrap" id="wrap"><div class="ed-fscale" id="fscale"><div id="frame"></div></div><div class="ed-ov" id="ov"></div></div></div><div class="ed-status" id="status"></div></main><aside class="ed-insp" id="insp" aria-label="Inspector"></aside></div><div id="portal"></div></div><div class="state-bar" id="states"></div>';
  };

  /* ================================================================ top bar */
  ED.renderTop = function () {
    const pg = ED.page();
    const issues = Blocks.checks(SITE);
    const errs = issues.filter((i) => i.sev === 'error').length;
    ED.issues = issues;
    const dev = Object.keys(ED.devices)
      .map(
        (k) =>
          '<button class="' +
          (S.device === k ? 'on' : '') +
          '" data-act="device" data-d="' +
          k +
          '" aria-label="' +
          ED.devices[k].label +
          ' (' +
          ED.devices[k].hint +
          'px)" title="' +
          ED.devices[k].label +
          ' · ' +
          ED.devices[k].hint +
          'px">' +
          IC(ED.devices[k].icon) +
          '</button>'
      )
      .join('');
    const z = ED.zoomValue();
    const left = isCT
      ? '<a class="ib" href="pages.html" aria-label="Back to Pages">' +
        IC('arrow-left') +
        '</a><span class="ed-logo">' +
        IC('layers') +
        '</span><div class="ed-site"><b>Course page template</b><span>/course/[slug] · system page</span></div><span class="sep"></span><button class="btn btn-outline btn-sm" data-act="course-menu">' +
        IC('book') +
        '<span>Previewing: ' +
        esc((SITE.data.courses.find((c) => c.slug === S.previewCourse) || {}).title) +
        '</span>' +
        IC('chevron-down') +
        '</button>'
      : '<a class="ib" href="pages.html" aria-label="Back to Pages" title="Back to Pages">' +
        IC('arrow-left') +
        '</a><span class="ed-logo">' +
        esc(SITE.header.logo.mark) +
        '</span><div class="ed-site"><b>' +
        esc(SITE.name) +
        '</b><span>Site Builder</span></div><span class="sep"></span><button class="btn btn-outline btn-sm" id="pg-btn" data-act="page-menu" aria-haspopup="menu">' +
        IC('file') +
        '<span>' +
        esc(pg.title) +
        '</span>' +
        (pg.status === 'changed' ? '<i class="dot warn"></i>' : pg.status === 'draft' ? '<i class="dot"></i>' : '') +
        IC('chevron-down') +
        '</button>';
    const statusTxt =
      S.save === 'saving'
        ? '<i class="spin"></i>Saving…'
        : S.save === 'offline'
          ? '<i class="dot warn"></i>Offline · saved locally'
          : S.save === 'published'
            ? IC('check-circle') + 'Published · just now'
            : IC('check') + 'Saved · draft';
    $('#top').innerHTML =
      '<div class="ed-top-l">' +
      left +
      '</div>' +
      '<div class="ed-top-c"><div class="seg-toggle" role="group" aria-label="Device">' +
      dev +
      '</div><div class="zoom" role="group" aria-label="Zoom"><button class="ib" data-act="zoom-out" aria-label="Zoom out">' +
      IC('minus') +
      '</button><button class="zoom-v" data-act="zoom-menu" aria-label="Zoom level">' +
      (S.zoom === 'fit' ? 'Fit · ' : '') +
      Math.round(z * 100) +
      '%</button><button class="ib" data-act="zoom-in" aria-label="Zoom in">' +
      IC('plus') +
      '</button></div></div>' +
      '<div class="ed-top-r"><button class="ib" data-act="undo" aria-label="Undo (⌘Z)" title="Undo (⌘Z)" ' +
      (ED.canUndo() ? '' : 'disabled') +
      '>' +
      IC('undo') +
      '</button><button class="ib" data-act="redo" aria-label="Redo (⇧⌘Z)" title="Redo (⇧⌘Z)" ' +
      (ED.canRedo() ? '' : 'disabled') +
      '>' +
      IC('redo') +
      '</button><span class="sep"></span>' +
      '<button class="btn btn-ghost btn-sm checks ' +
      (errs ? 'err' : issues.length ? 'warn' : 'ok') +
      '" data-act="checks" aria-haspopup="dialog">' +
      IC(issues.length ? 'alert' : 'shield') +
      'Checks' +
      (issues.length ? '<span class="cnt">' + issues.length + '</span>' : '') +
      '</button>' +
      '<button class="btn btn-outline btn-sm" data-act="preview">' +
      IC('eye') +
      'Preview</button><span class="save-st" id="save-st">' +
      statusTxt +
      '</span>' +
      '<button class="ib" data-act="theme-toggle" aria-label="Toggle light or dark editor chrome" title="Editor light / dark">' +
      IC(document.documentElement.classList.contains('dark') ? 'sun' : 'moon') +
      '</button>' +
      '<button class="btn btn-primary btn-sm" data-act="publish">' +
      IC('rocket') +
      'Publish</button></div>';
    hydrateIcons($('#top'));
  };
  ED.renderSaveStatus = function () {
    const st = $('#save-st');
    if (!st) return;
    st.innerHTML =
      S.save === 'saving'
        ? '<i class="spin"></i>Saving…'
        : S.save === 'offline'
          ? '<i class="dot warn"></i>Offline · saved locally'
          : S.save === 'published'
            ? IC('check-circle') + 'Published · just now'
            : IC('check') + 'Saved · draft';
    const pgBtn = $('#pg-btn');
    if (pgBtn) pgBtn.querySelector('span').textContent = ED.page().title;
    const u = $('[data-act="undo"]'),
      r = $('[data-act="redo"]');
    if (u) u.disabled = !ED.canUndo();
    if (r) r.disabled = !ED.canRedo();
  };
  ED.zoomValue = function () {
    if (S.zoom !== 'fit') return S.zoom;
    const sc = $('#scroll');
    const avail = (sc ? sc.clientWidth : 800) - 56;
    return Math.min(1, Math.max(0.3, avail / ED.devices[S.device].w));
  };

  /* ================================================================ rail */
  const TABS = [
    ['add', 'plus', 'Add'],
    ['layers', 'layers', 'Layers'],
    ['pages', 'files', 'Pages'],
    ['theme', 'palette', 'Theme'],
    ['nav', 'navigation', 'Navigation'],
    ['assets', 'image', 'Assets']
  ];
  ED.renderRail = function () {
    const tabs = isCT ? TABS.filter((t) => ['add', 'layers', 'theme', 'assets'].includes(t[0])) : TABS;
    $('#rail').innerHTML =
      tabs
        .map(
          (t) =>
            '<button class="rail-b ' +
            (S.tab === t[0] && S.panelOpen ? 'on' : '') +
            '" data-act="tab" data-tab="' +
            t[0] +
            '" aria-label="' +
            t[2] +
            '" aria-pressed="' +
            (S.tab === t[0] && S.panelOpen) +
            '">' +
            IC(t[1]) +
            '<span>' +
            t[2] +
            '</span></button>'
        )
        .join('') +
      '<div class="rail-sp"></div><button class="rail-b" data-act="shortcuts" aria-label="Keyboard shortcuts">' +
      IC('help') +
      '<span>Help</span></button>';
    hydrateIcons($('#rail'));
    $('#ed').classList.toggle('no-panel', !S.panelOpen);
  };

  /* ================================================================ library definitions */
  function libItems() {
    const items = [];
    Object.values(R).forEach((def) => {
      if (!def.category) return;
      if (def.category === 'Course template' && !isCT) return;
      if (def.type === 'columns')
        [2, 3, 4].forEach((n) =>
          items.push({
            cat: def.category,
            label: 'Columns ' + n,
            icon: n === 2 ? 'columns' : n === 3 ? 'columns3' : 'columns4',
            type: 'columns',
            preset: { cols: n }
          })
        );
      else if (def.type === 'hero')
        [
          ['split', 'Hero · Split', 'layers'],
          ['centered', 'Hero · Centered', 'align-center'],
          ['full', 'Hero · Full-bleed', 'image']
        ].forEach((v) =>
          items.push({ cat: def.category, label: v[1], icon: v[2], type: 'hero', preset: { variant: v[0] } })
        );
      else items.push({ cat: def.category, label: def.label, icon: def.icon, type: def.type });
    });
    return items;
  }
  ED.libItems = libItems;
  ED.makeFromLib = function (it) {
    const node = Blocks.create(it.type);
    if (it.preset) {
      Object.assign(node.props, it.preset);
      if (it.type === 'columns')
        node.children = Array.from({ length: it.preset.cols }, () => ({
          id: SITE_UTILS.uid(),
          type: 'column',
          props: {},
          children: []
        }));
      if (it.type === 'hero' && it.preset.variant === 'full') node.props.image = SITE.assets[9].url;
    }
    return node;
  };

  /* ================================================================ panels */
  function panelHead(title, extra) {
    return (
      '<div class="p-head"><h2>' +
      title +
      '</h2>' +
      (extra || '') +
      '<button class="ib" data-act="collapse" aria-label="Collapse panel">' +
      IC('chevron-left') +
      '</button></div>'
    );
  }

  function panelAdd() {
    const q = S.search.toLowerCase();
    const cats = ['Layout', 'Basic', 'Marketing', 'Academy data'];
    if (isCT) cats.unshift('Course template');
    const all = libItems();
    let body = '';
    if (S.libTab === 'blocks') {
      body =
        cats
          .map((c) => {
            const its = all.filter(
              (i) => i.cat === c && (!q || i.label.toLowerCase().indexOf(q) >= 0 || c.toLowerCase().indexOf(q) >= 0)
            );
            if (!its.length) return '';
            const collapsed = S.collapsed['cat:' + c] && !q;
            return (
              '<div class="lib-cat"><button class="lib-cat-h" data-act="cat" data-cat="' +
              c +
              '" aria-expanded="' +
              !collapsed +
              '">' +
              IC(collapsed ? 'chevron-right' : 'chevron-down') +
              c +
              '<em>' +
              its.length +
              '</em></button>' +
              (collapsed
                ? ''
                : '<div class="lib-grid">' +
                  its
                    .map(
                      (it) =>
                        '<button class="tile" data-lib="' +
                        all.indexOf(it) +
                        '" title="Drag onto the page, or click to add below the selection">' +
                        IC(it.icon) +
                        '<span>' +
                        esc(it.label) +
                        '</span></button>'
                    )
                    .join('') +
                  '</div>') +
              '</div>'
            );
          })
          .join('') || '<div class="empty-s">' + IC('search') + 'No blocks match “' + esc(S.search) + '”</div>';
    } else if (S.libTab === 'sections') {
      const its = SITE.sectionTemplates.filter((t) => !q || t.name.toLowerCase().indexOf(q) >= 0);
      body =
        '<div class="p-note">Prebuilt full sections. Content stays yours; styling follows your theme.</div>' +
        its
          .map(
            (t) =>
              '<button class="tpl-card" data-tpl="' +
              t.id +
              '"><span class="tpl-ic">' +
              IC(t.icon === 'layout' ? 'layers' : t.icon) +
              '</span><span class="tpl-t"><b>' +
              esc(t.name) +
              '</b><em>' +
              esc(t.desc) +
              '</em></span>' +
              IC('grip') +
              '</button>'
          )
          .join('');
    } else {
      const its = SITE.savedSections.filter((t) => !q || t.name.toLowerCase().indexOf(q) >= 0);
      body =
        '<div class="p-note">Sections you saved from a page. Reuse them anywhere.</div>' +
        (its.length
          ? its
              .map(
                (t) =>
                  '<button class="tpl-card" data-saved="' +
                  t.id +
                  '"><span class="tpl-ic">' +
                  IC('bookmark') +
                  '</span><span class="tpl-t"><b>' +
                  esc(t.name) +
                  '</b><em>Saved by ' +
                  esc(t.by) +
                  ' · used ' +
                  t.uses +
                  '×</em></span>' +
                  IC('grip') +
                  '</button>'
              )
              .join('')
          : '<div class="empty-s">' +
            IC('bookmark-plus') +
            'Nothing saved yet. Select a section and choose “Save as section”.</div>');
    }
    return (
      panelHead('Add') +
      '<div class="p-search"><span>' +
      IC('search') +
      '</span><input id="lib-q" type="search" placeholder="Search blocks…  ( / )" value="' +
      esc(S.search) +
      '" aria-label="Search blocks"></div><div class="p-tabs" role="tablist">' +
      [
        ['blocks', 'Blocks'],
        ['sections', 'Templates'],
        ['saved', 'Saved']
      ]
        .map(
          (t) =>
            '<button role="tab" class="' +
            (S.libTab === t[0] ? 'on' : '') +
            '" data-act="libtab" data-t="' +
            t[0] +
            '">' +
            t[1] +
            (t[0] === 'saved' ? '<em>' + SITE.savedSections.length + '</em>' : '') +
            '</button>'
        )
        .join('') +
      '</div><div class="p-body">' +
      body +
      '</div>'
    );
  }

  function layerRows(list, depth, out) {
    list.forEach((n) => {
      const hasKids = n.children && n.children.length;
      const isCont = R[n.type] && R[n.type].level === 'container';
      const collapsed = S.collapsed['l:' + n.id];
      out.push(
        '<div class="layer-row ' +
          (S.sel === n.id ? 'sel ' : '') +
          (n.hidden ? 'is-hidden ' : '') +
          '" data-nid="' +
          n.id +
          '" data-depth="' +
          depth +
          '" style="padding-left:' +
          (8 + depth * 14) +
          'px"><button class="caret ' +
          (hasKids ? '' : 'nokid') +
          '" data-act="lcollapse" data-nid="' +
          n.id +
          '" aria-label="Toggle children">' +
          (hasKids ? IC(collapsed ? 'chevron-right' : 'chevron-down') : '') +
          '</button><span class="l-ic">' +
          IC(ED.iconOf(n)) +
          '</span><span class="l-name">' +
          esc(ED.labelOf(n)) +
          (ED.hintOf(n) ? '<em>' + esc(ED.hintOf(n)) + '</em>' : '') +
          '</span><span class="l-acts"><button data-act="lock" data-nid="' +
          n.id +
          '" class="' +
          (n.locked ? 'on' : '') +
          '" aria-label="' +
          (n.locked ? 'Unlock' : 'Lock') +
          ' layer">' +
          IC(n.locked ? 'lock' : 'unlock') +
          '</button><button data-act="vis" data-nid="' +
          n.id +
          '" class="' +
          (n.hidden ? 'on' : '') +
          '" aria-label="' +
          (n.hidden ? 'Show' : 'Hide') +
          ' layer">' +
          IC(n.hidden ? 'eye-off' : 'eye') +
          '</button></span></div>'
      );
      if (hasKids && !collapsed) layerRows(n.children, depth + 1, out);
    });
    return out;
  }
  function panelLayers() {
    const pg = ED.page();
    const chrome =
      '<div class="layer-row chrome ' +
      (S.sel === 'chrome:announcement' ? 'sel' : '') +
      '" data-chrome="announcement"><span class="caret nokid"></span><span class="l-ic">' +
      IC('megaphone') +
      '</span><span class="l-name">Announcement bar<em>Site-wide</em></span></div><div class="layer-row chrome ' +
      (S.sel === 'chrome:header' ? 'sel' : '') +
      '" data-chrome="header"><span class="caret nokid"></span><span class="l-ic">' +
      IC('navigation') +
      '</span><span class="l-name">Header<em>Site-wide · sticky</em></span></div>';
    const foot =
      '<div class="layer-row chrome ' +
      (S.sel === 'chrome:footer' ? 'sel' : '') +
      '" data-chrome="footer"><span class="caret nokid"></span><span class="l-ic">' +
      IC('sidebar') +
      '</span><span class="l-name">Footer<em>Site-wide</em></span></div>';
    return (
      panelHead('Layers', '<button class="btn btn-ghost btn-sm" data-act="collapse-all">Collapse all</button>') +
      '<div class="p-sub">' +
      IC(isCT ? 'lock' : 'file') +
      '<b>' +
      esc(pg.title) +
      '</b><span>' +
      pg.sections.length +
      ' sections</span></div><div class="p-body layers" id="layers">' +
      chrome +
      (pg.sections.length
        ? layerRows(pg.sections, 0, []).join('')
        : '<div class="empty-s">' + IC('layers') + 'This page is empty. Add a section.</div>') +
      foot +
      '<div class="layer-ind" id="layer-ind" hidden></div></div><div class="p-foot">Drag rows to reorder or nest. Eye hides a layer from the published page; lock prevents edits.</div>'
    );
  }

  function panelPages() {
    const rows = SITE.pages
      .map((p) => {
        const st = STATUS[p.status];
        return (
          '<button class="page-row ' +
          (p.id === S.page ? 'on' : '') +
          '" data-act="goto-page" data-id="' +
          p.id +
          '">' +
          IC(p.slug === '/' ? 'home' : 'file') +
          '<span class="pr-t"><b>' +
          esc(p.title) +
          '</b><em>' +
          esc(p.slug) +
          '</em></span><span class="badge ' +
          st[0] +
          '">' +
          st[1] +
          '</span><span class="ib sm" data-act="page-settings" data-id="' +
          p.id +
          '" role="button" tabindex="0" aria-label="Page settings for ' +
          esc(p.title) +
          '">' +
          IC('settings') +
          '</span></button>'
        );
      })
      .join('');
    const sys = SITE.systemPages
      .map(
        (p) =>
          '<a class="page-row sys" href="' +
          (p.id === 'course-template' ? 'course-page-template.html' : 'pages.html') +
          '">' +
          IC('lock') +
          '<span class="pr-t"><b>' +
          esc(p.title) +
          '</b><em>' +
          esc(p.path) +
          '</em></span><span class="badge badge-outline">System</span></a>'
      )
      .join('');
    return (
      panelHead(
        'Pages',
        '<button class="btn btn-outline btn-sm" data-act="add-page-menu">' + IC('plus') + 'Add page</button>'
      ) +
      '<div class="p-body">' +
      rows +
      '<div class="p-label">System pages</div>' +
      sys +
      '</div><div class="p-foot"><a href="pages.html">Manage pages, redirects and system routes ' +
      IC('arrow-right') +
      '</a></div>'
    );
  }

  const THEME_GROUPS = [
    [
      'Colors',
      [
        ['primary', 'Primary / accent'],
        ['background', 'Page background'],
        ['surface', 'Surface (cards)'],
        ['text', 'Text'],
        ['muted', 'Muted text'],
        ['border', 'Border']
      ].map((c) => ({ key: c[0], label: c[1], type: 'color' }))
    ],
    [
      'Typography',
      [
        { key: 'headingFont', label: 'Heading font', type: 'select', options: Blocks.FONT_LIST.map((f) => [f, f]) },
        { key: 'bodyFont', label: 'Body font', type: 'select', options: Blocks.FONT_LIST.map((f) => [f, f]) },
        { key: 'monoFont', label: 'Mono / eyebrow font', type: 'select', options: Blocks.FONT_LIST.map((f) => [f, f]) }
      ]
    ],
    [
      'Shape & buttons',
      [
        { key: 'radius', label: 'Corner radius (cards)', type: 'range', min: 0, max: 32, step: 1 },
        {
          key: 'buttonShape',
          label: 'Button shape',
          type: 'seg',
          options: [
            ['square', 'Square'],
            ['rounded', 'Rounded'],
            ['pill', 'Pill']
          ]
        },
        {
          key: 'buttonStyle',
          label: 'Button style',
          type: 'seg',
          options: [
            ['solid', 'Solid'],
            ['outline', 'Outline']
          ]
        },
        {
          key: 'buttonColor',
          label: 'Primary button colour',
          type: 'seg',
          options: [
            ['accent', 'Accent'],
            ['ink', 'Ink']
          ]
        }
      ]
    ],
    [
      'Spacing',
      [
        {
          key: 'density',
          label: 'Section spacing',
          type: 'seg',
          options: [
            ['compact', 'Compact'],
            ['comfortable', 'Comfortable'],
            ['spacious', 'Spacious']
          ]
        }
      ]
    ]
  ];
  function thumb(t) {
    return (
      '<div class="tpl-thumb" style="' +
      Blocks.themeCss({ template: t.id, overrides: {} }) +
      '"><div class="tt-bar"><i></i><b></b><b></b><b></b></div><div class="tt-h">Build skills<br><em>that matter</em></div><div class="tt-row"><span class="tt-btn"></span><span class="tt-btn o"></span></div><div class="tt-cards"><i></i><i></i><i></i></div></div>'
    );
  }
  function panelTheme() {
    const th = SITE.theme;
    const tok = Blocks.tokens(th);
    const custom = Object.keys(th.overrides || {}).length;
    const tpls = Object.values(Blocks.TEMPLATES)
      .map(
        (t) =>
          '<button class="tpl ' +
          (th.template === t.id ? 'on' : '') +
          '" data-act="template" data-id="' +
          t.id +
          '" aria-pressed="' +
          (th.template === t.id) +
          '">' +
          thumb(t) +
          '<span class="tpl-n"><b>' +
          esc(t.name) +
          '</b>' +
          (th.template === t.id ? IC('check-circle') : '') +
          '</span></button>'
      )
      .join('');
    ED.fields.reset('panel');
    const groups = THEME_GROUPS.map(
      (g) => '<div class="grp"><div class="grp-h">' + g[0] + '</div>' + ED.fields.html(g[1], tok, 'panel') + '</div>'
    ).join('');
    return (
      panelHead('Theme') +
      '<div class="p-body"><div class="p-note">Pick a template, then adjust tokens. Every block reads these variables, so content never changes when the look does.</div><div class="tpl-grid">' +
      tpls +
      '</div><div class="grp-top"><b>Global style</b>' +
      (custom
        ? '<button class="btn btn-ghost btn-sm" data-act="theme-reset">Reset to template</button><span class="badge badge-primary-soft">' +
          custom +
          ' overrides</span>'
        : '<span class="badge badge-muted">Template defaults</span>') +
      '</div>' +
      groups +
      '</div>'
    );
  }

  const NAV_ANN = [
    { key: 'announcement.enabled', label: 'Show announcement bar', type: 'toggle' },
    { key: 'announcement.badge', label: 'Badge', type: 'text' },
    { key: 'announcement.text', label: 'Message', type: 'text' },
    { key: 'announcement.linkLabel', label: 'Link label', type: 'text' },
    { key: 'announcement.link', label: 'Link', type: 'link' },
    {
      key: 'announcement.tone',
      label: 'Tone',
      type: 'seg',
      options: [
        ['dark', 'Dark'],
        ['accent', 'Accent'],
        ['light', 'Light']
      ]
    }
  ];
  const LINK_ITEM = {
    noun: 'link',
    label: (i) => i.label,
    fields: [
      { key: 'label', label: 'Label', type: 'text' },
      { key: 'desc', label: 'Description', type: 'text' },
      { key: 'link', label: 'Link', type: 'link' }
    ],
    blank: () => ({ id: SITE_UTILS.uid(), label: 'New link', desc: '', link: L.page('home') })
  };
  const MENU = {
    key: 'items',
    label: 'Menu items',
    type: 'repeater',
    item: {
      noun: 'menu item',
      label: (i) => i.label + (i.type === 'link' ? '' : ' · ' + (i.type === 'mega' ? 'mega-menu' : 'dropdown')),
      blank: () => ({ id: SITE_UTILS.uid(), label: 'New item', type: 'link', link: L.page('home') }),
      fields: [
        { key: 'label', label: 'Label', type: 'text' },
        {
          key: 'type',
          label: 'Type',
          type: 'seg',
          options: [
            ['link', 'Link'],
            ['dropdown', 'Dropdown'],
            ['mega', 'Mega-menu']
          ]
        },
        { key: 'link', label: 'Link', type: 'link', show: (i) => i.type === 'link' },
        {
          key: 'children',
          label: 'Dropdown links',
          type: 'repeater',
          show: (i) => i.type === 'dropdown',
          item: LINK_ITEM
        },
        {
          key: 'groups',
          label: 'Mega-menu columns',
          type: 'repeater',
          show: (i) => i.type === 'mega',
          item: {
            noun: 'column',
            label: (g) => g.title,
            blank: () => ({
              id: SITE_UTILS.uid(),
              title: 'New column',
              link: L.page('home'),
              items: [],
              more: { label: 'View all', link: L.page('home') }
            }),
            fields: [
              { key: 'title', label: 'Column title', type: 'text' },
              { key: 'items', label: 'Links', type: 'repeater', item: LINK_ITEM },
              { key: 'more.label', label: '“View all” label', type: 'text' },
              { key: 'more.link', label: '“View all” link', type: 'link' }
            ]
          }
        },
        { key: 'promo.title', label: 'Promo title', type: 'text', show: (i) => i.type === 'mega' },
        { key: 'promo.text', label: 'Promo text', type: 'textarea', show: (i) => i.type === 'mega' },
        { key: 'promo.button', label: 'Promo button', type: 'text', show: (i) => i.type === 'mega' }
      ]
    }
  };
  const NAV_HEADER = [
    { key: 'sticky', label: 'Sticky header', type: 'toggle' },
    { key: 'logo.text', label: 'Logo text', type: 'text' },
    { key: 'logo.mark', label: 'Logo mark (1–2 letters)', type: 'text' },
    { key: 'secondary.label', label: 'Secondary link label', type: 'text' },
    { key: 'secondary.link', label: 'Secondary link', type: 'link' },
    { key: 'cta.label', label: 'CTA button label', type: 'text' },
    { key: 'cta.link', label: 'CTA button link', type: 'link' },
    {
      key: 'cta.variant',
      label: 'CTA style',
      type: 'seg',
      options: [
        ['dark', 'Dark'],
        ['accent', 'Accent'],
        ['secondary', 'Outline']
      ]
    }
  ];
  const FOOTER = [
    { key: 'about', label: 'About text', type: 'textarea' },
    {
      key: 'columns',
      label: 'Link columns',
      type: 'repeater',
      item: {
        noun: 'column',
        label: (c) => c.title,
        blank: () => ({ id: SITE_UTILS.uid(), title: 'New column', links: [] }),
        fields: [
          { key: 'title', label: 'Title', type: 'text' },
          {
            key: 'links',
            label: 'Links',
            type: 'repeater',
            item: {
              noun: 'link',
              label: (l) => l.label,
              blank: () => ({ label: 'New link', link: L.page('home') }),
              fields: [
                { key: 'label', label: 'Label', type: 'text' },
                { key: 'link', label: 'Link', type: 'link' }
              ]
            }
          }
        ]
      }
    },
    {
      key: 'socials',
      label: 'Social links',
      type: 'repeater',
      item: {
        noun: 'social',
        label: (s) => s.icon,
        blank: () => ({ icon: 'linkedin', url: 'https://' }),
        fields: [
          {
            key: 'icon',
            label: 'Network',
            type: 'select',
            options: [
              ['linkedin', 'LinkedIn'],
              ['instagram', 'Instagram'],
              ['youtube', 'YouTube'],
              ['discord', 'Discord']
            ]
          },
          { key: 'url', label: 'URL', type: 'text' }
        ]
      }
    },
    { key: 'copyright', label: 'Copyright', type: 'text' },
    {
      key: 'bottom',
      label: 'Bottom links',
      type: 'repeater',
      item: {
        noun: 'link',
        label: (l) => l.label,
        blank: () => ({ label: 'New link', link: L.page('home') }),
        fields: [
          { key: 'label', label: 'Label', type: 'text' },
          { key: 'link', label: 'Link', type: 'link' }
        ]
      }
    },
    { key: 'cookie.enabled', label: 'Cookie consent banner', type: 'toggle' },
    { key: 'cookie.title', label: 'Cookie title', type: 'text', show: (o) => o.footer.cookie.enabled },
    { key: 'floating.whatsapp', label: 'Floating WhatsApp button', type: 'toggle' },
    { key: 'floating.chat', label: 'Floating chat button', type: 'toggle' }
  ];
  ED.NAV = { header: NAV_HEADER, ann: NAV_ANN, menu: MENU, footer: FOOTER };

  const pref = (arr, p) => arr.map((f) => Object.assign({}, f, { key: p + '.' + f.key }));
  function panelNav() {
    ED.fields.reset('panel');
    const sec = (id, title, icon, html) =>
      '<div class="acc ' +
      (S.collapsed['n:' + id] ? '' : 'open') +
      '"><button class="acc-h" data-act="acc" data-id="n:' +
      id +
      '">' +
      IC(icon) +
      '<b>' +
      title +
      '</b>' +
      IC('chevron-down') +
      '</button>' +
      (S.collapsed['n:' + id] ? '' : '<div class="acc-b">' + html + '</div>') +
      '</div>';
    return (
      panelHead('Navigation') +
      '<div class="p-body">' +
      sec('ann', 'Announcement bar', 'megaphone', ED.fields.html(pref(NAV_ANN, 'header'), SITE, 'panel')) +
      sec('hdr', 'Header', 'navigation', ED.fields.html(pref(NAV_HEADER, 'header'), SITE, 'panel')) +
      sec('menu', 'Menu items', 'menu', ED.fields.html(pref([MENU], 'header'), SITE, 'panel')) +
      sec('ftr', 'Footer', 'sidebar', ED.fields.html(pref(FOOTER, 'footer'), SITE, 'panel')) +
      '</div>'
    );
  }

  function panelAssets() {
    const q = (S.assetQ || '').toLowerCase();
    const list = SITE.assets.filter((a) => !q || a.name.toLowerCase().indexOf(q) >= 0);
    const sel = SITE.assets.find((a) => a.id === S.assetSel);
    const used = (url) => {
      let n = 0;
      SITE.pages.forEach((p) => {
        if (JSON.stringify(p.sections).indexOf(url) >= 0) n++;
      });
      return n;
    };
    return (
      panelHead(
        'Assets',
        '<button class="btn btn-outline btn-sm" data-act="upload">' + IC('upload') + 'Upload</button>'
      ) +
      '<div class="p-search"><span>' +
      IC('search') +
      '</span><input id="asset-q" type="search" placeholder="Search media…" value="' +
      esc(S.assetQ || '') +
      '" aria-label="Search media"></div><div class="p-body"><div class="asset-grid sm">' +
      list
        .map(
          (a) =>
            '<button class="asset ' +
            (a.id === S.assetSel ? 'on' : '') +
            '" data-act="asset" data-id="' +
            a.id +
            '"><span style="background-image:url(' +
            esc(a.url) +
            ')"></span><em>' +
            esc(a.name) +
            '</em>' +
            (!a.alt ? '<i class="noalt" title="Missing alt text">' + IC('alert') + '</i>' : '') +
            '</button>'
        )
        .join('') +
      '</div></div>' +
      (sel
        ? '<div class="asset-d"><div class="ad-t"><b>' +
          esc(sel.name) +
          '</b><span>' +
          sel.w +
          '×' +
          sel.h +
          ' · ' +
          sel.size +
          ' · used on ' +
          used(sel.url) +
          ' page' +
          (used(sel.url) === 1 ? '' : 's') +
          '</span></div><label class="f-label"><span>Alt text</span></label><input class="input" id="asset-alt" value="' +
          esc(sel.alt) +
          '" placeholder="Describe this image">' +
          '<div class="f-row2"><button class="btn btn-primary btn-sm" data-act="asset-use">Use in selection</button><button class="btn btn-ghost btn-sm" data-act="asset-copy">' +
          IC('copy') +
          'Copy URL</button></div></div>'
        : '<div class="p-foot">Select an image to edit alt text or use it in the selected block.</div>')
    );
  }

  ED.renderPanel = function () {
    const el = $('#panel');
    if (!S.panelOpen) {
      el.innerHTML = '';
      return;
    }
    const scroll = $('.p-body', el) ? $('.p-body', el).scrollTop : 0;
    const fn = {
      add: panelAdd,
      layers: panelLayers,
      pages: panelPages,
      theme: panelTheme,
      nav: panelNav,
      assets: panelAssets
    }[S.tab];
    el.innerHTML = fn();
    hydrateIcons(el);
    if ($('.p-body', el)) $('.p-body', el).scrollTop = scroll;
    ED.fields.bind(el, 'panel', {
      obj: () => (S.tab === 'theme' ? ED.themeScratch() : S.tab === 'nav' ? SITE : {}),
      change: ED.onPanelChange,
      structural: ED.renderPanel
    });
  };
  ED.themeScratch = () => Blocks.tokens(SITE.theme);

  /* ================================================================ inspector */
  function crumbs(node) {
    const f = ED.find(node.id);
    const parts = f.ancestors.concat(node);
    return parts
      .map(
        (n, i) => '<button class="crumb" data-act="select" data-nid="' + n.id + '">' + esc(ED.labelOf(n)) + '</button>'
      )
      .join('<span class="crumb-sep">/</span>');
  }
  function effPad(def, node, key, bpk) {
    const dens = { compact: [56, 40, 32], comfortable: [88, 64, 48], spacious: [128, 96, 72] }[
      Blocks.tokens(SITE.theme).density
    ] || [88, 64, 48];
    const idx = { d: 0, t: 1, m: 2 }[bpk];
    const ds = (def.styleDefaults || {})[key] || {};
    const own = node.style[key] || {};
    return own[bpk] != null
      ? own[bpk]
      : own.d != null && bpk !== 'd'
        ? own[bpk === 'm' && own.t != null ? 't' : 'd']
        : ds[bpk] != null
          ? ds[bpk]
          : ds.d != null
            ? ds.d
            : dens[idx];
  }
  function styleFields(node, isRoot) {
    const def = R[node.type];
    const k = BPK[S.device];
    const f = [];
    if (isRoot) {
      f.push({
        key: 'bg',
        label: 'Background',
        type: 'seg',
        options: [
          ['none', 'None'],
          ['surface', 'Surface'],
          ['alt', 'Alt'],
          ['accent', 'Accent'],
          ['dark', 'Dark'],
          ['image', 'Image']
        ]
      });
      if (node.style.bg === 'image') f.push({ key: 'bgImage', label: 'Background image', type: 'image' });
      f.push({
        key: 'width',
        label: 'Content width',
        type: 'seg',
        options: [
          ['narrow', 'Narrow'],
          ['contained', 'Contained'],
          ['wide', 'Wide'],
          ['full', 'Full']
        ]
      });
      f.push({
        key: 'divider',
        label: 'Divider line',
        type: 'seg',
        options: [
          ['none', 'None'],
          ['top', 'Top'],
          ['bottom', 'Bottom']
        ]
      });
    }
    f.push({
      key: 'padT.' + k,
      label: 'Padding top · ' + ED.devices[S.device].label,
      type: 'range',
      min: 0,
      max: 240,
      step: 4
    });
    f.push({
      key: 'padB.' + k,
      label: 'Padding bottom · ' + ED.devices[S.device].label,
      type: 'range',
      min: 0,
      max: 240,
      step: 4
    });
    f.push({
      key: 'align',
      label: 'Alignment',
      type: 'seg',
      options: [
        ['', 'Inherit'],
        ['left', 'Left'],
        ['center', 'Center'],
        ['right', 'Right']
      ]
    });
    if (def.responsiveCols)
      f.push({
        key: 'cols.' + k,
        label: 'Columns · ' + ED.devices[S.device].label,
        type: 'seg',
        options: [
          [1, '1'],
          [2, '2'],
          [3, '3'],
          [4, '4']
        ]
      });
    f.push({
      key: 'anim',
      label: 'Animation on scroll',
      type: 'seg',
      options: [
        ['none', 'None'],
        ['fade', 'Fade up'],
        ['slide', 'Slide in']
      ]
    });
    return f;
  }
  function materializeStyle(node, isRoot) {
    const def = R[node.type];
    const dflt = JSON.parse(JSON.stringify(def.styleDefaults || {}));
    const s = Object.assign(
      { bg: 'none', width: 'contained', anim: 'none', divider: 'none', align: '' },
      dflt,
      node.style || {}
    );
    ['padT', 'padB'].forEach((key) => {
      s[key] = Object.assign({}, dflt[key] || {}, s[key] || {});
      BPK &&
        ['d', 't', 'm'].forEach((b) => {
          if (s[key][b] == null) s[key][b] = effPad(def, { style: s }, key, b);
        });
    });
    s.cols = Object.assign({}, def.responsiveCols || {}, s.cols || {});
    node.style = s;
  }

  function inspContent(node) {
    const def = R[node.type];
    if (node.type === 'column')
      return (
        '<div class="note-box">' +
        IC('info') +
        '<span>A column holds blocks. Drag blocks into it, or select the parent <b>Columns</b> block to change the count, ratio and gap.</span></div>'
      );
    ED.fields.reset('insp');
    const fields = def.fields.filter((f) => !f.show || f.show(node.props));
    if (!fields.length)
      return '<div class="note-box">' + IC('info') + '<span>No content settings — use the Style tab.</span></div>';
    return ED.fields.html(fields, node.props, 'insp');
  }
  function inspStyle(node) {
    const f = ED.find(node.id);
    const isRoot = !f.parent;
    materializeStyle(node, isRoot);
    ED.fields.reset('insp');
    const bpSw =
      '<div class="bp"><div class="seg-toggle" role="group" aria-label="Applies to breakpoint">' +
      Object.keys(ED.devices)
        .map(
          (k) =>
            '<button class="' +
            (S.device === k ? 'on' : '') +
            '" data-act="device" data-d="' +
            k +
            '" aria-label="' +
            ED.devices[k].label +
            '">' +
            IC(ED.devices[k].icon) +
            '</button>'
        )
        .join('') +
      '</div><span>Applies to <b>' +
      ED.devices[S.device].label +
      '</b>' +
      (S.device === 'desktop' ? ' and up' : ' and below') +
      '</span></div>';
    return (
      bpSw +
      ED.fields.html(styleFields(node, isRoot), node.style, 'insp') +
      '<div class="hint pad-t">Spacing and column values cascade down: set Desktop once, then override Tablet or Mobile only where the layout needs it.</div>'
    );
  }
  function inspAdvanced(node) {
    node.adv = node.adv || {};
    ED.fields.reset('insp');
    const f = [
      {
        key: 'anchor',
        label: 'Anchor ID',
        type: 'text',
        hint: 'Link to this section with #' + (node.adv.anchor || 'anchor') + '.'
      },
      { key: 'hideD', label: 'Hide on Desktop', type: 'toggle' },
      { key: 'hideT', label: 'Hide on Tablet', type: 'toggle' },
      { key: 'hideM', label: 'Hide on Mobile', type: 'toggle' },
      {
        key: 'cls',
        label: 'Custom CSS class',
        type: 'text',
        hint: 'Added to the wrapper. Style it in Site settings → Custom CSS.'
      },
      {
        key: 'testid',
        label: 'data-testid',
        type: 'text',
        hint: 'For end-to-end tests, e.g. hero-cta. Not rendered in the editor.'
      }
    ];
    return (
      ED.fields.html(f, node.adv, 'insp') +
      '<div class="f"><div class="f-label"><span>Block ID</span></div><input class="input mono" readonly value="' +
      node.id +
      '"></div><div class="insp-actions"><button class="btn btn-outline btn-sm" data-act="lock-sel">' +
      IC(node.locked ? 'unlock' : 'lock') +
      (node.locked ? 'Unlock' : 'Lock') +
      '</button><button class="btn btn-outline btn-sm" data-act="save-section">' +
      IC('bookmark-plus') +
      'Save as section</button><button class="btn btn-outline btn-sm destructive" data-act="delete-sel">' +
      IC('trash') +
      'Delete</button></div>'
    );
  }
  function pageSettings(pg) {
    ED.fields.reset('insp');
    const st = STATUS[pg.status] || STATUS.draft;
    const t = pg.seo.title || pg.title;
    const f1 = [
      { key: 'title', label: 'Page title', type: 'text' },
      { key: 'slug', label: 'URL path', type: 'text', hint: SITE.domain + (pg.slug === '/' ? '' : pg.slug) },
      { key: 'nav', label: 'Show in navigation', type: 'toggle' }
    ];
    const f2 = [
      { key: 'seo.title', label: 'SEO title', type: 'text' },
      { key: 'seo.description', label: 'SEO description', type: 'textarea' },
      { key: 'seo.og', label: 'Social share image (OG)', type: 'image' },
      { key: 'seo.noindex', label: 'Hide from search engines (noindex)', type: 'toggle' }
    ];
    const dl = (pg.seo.description || '').length,
      tl = (pg.seo.title || '').length;
    return (
      '<div class="insp-h"><span class="insp-ic">' +
      IC('file') +
      '</span><div class="insp-t"><b>Page settings</b><span>Nothing selected — click a block to edit it</span></div><span class="badge ' +
      st[0] +
      '">' +
      st[1] +
      '</span></div><div class="insp-body">' +
      ED.fields.html(f1, pg, 'insp') +
      '<div class="grp"><div class="grp-h">Search & sharing</div><div class="serp"><span class="serp-u">' +
      esc(SITE.domain + (pg.slug === '/' ? '' : pg.slug)) +
      '</span><b>' +
      esc(t) +
      '</b><p>' +
      (pg.seo.description
        ? esc(pg.seo.description)
        : '<i>No description — search engines will guess one from the page.</i>') +
      '</p></div>' +
      ED.fields.html(f2, pg, 'insp') +
      '<div class="count-row"><span class="' +
      (tl > 60 ? 'bad' : '') +
      '">Title ' +
      tl +
      '/60</span><span class="' +
      (dl === 0 ? 'bad' : dl > 160 ? 'bad' : '') +
      '">Description ' +
      dl +
      '/160' +
      (dl === 0 ? ' · empty' : '') +
      '</span></div></div>' +
      (isCT
        ? ''
        : '<div class="insp-actions"><button class="btn btn-outline btn-sm" data-act="dup-page">' +
          IC('copy') +
          'Duplicate page</button><button class="btn btn-outline btn-sm destructive" data-act="del-page">' +
          IC('trash') +
          'Delete</button></div>') +
      '</div>'
    );
  }
  function chromeInsp(kind) {
    const nm = { header: 'Header', announcement: 'Announcement bar', footer: 'Footer' }[kind];
    return (
      '<div class="insp-h"><span class="insp-ic">' +
      IC(kind === 'footer' ? 'sidebar' : kind === 'header' ? 'navigation' : 'megaphone') +
      '</span><div class="insp-t"><b>' +
      nm +
      '</b><span>Site-wide · appears on every page</span></div></div><div class="insp-body"><div class="note-box">' +
      IC('info') +
      '<span>The ' +
      nm.toLowerCase() +
      ' is shared by all pages. Edit its content, menu and links in the Navigation panel.</span></div><button class="btn btn-primary btn-sm" data-act="open-nav" data-kind="' +
      kind +
      '">' +
      IC('navigation') +
      'Open Navigation</button></div>'
    );
  }

  ED.renderInspector = function () {
    const el = $('#insp');
    const scroll = $('.insp-body', el) ? $('.insp-body', el).scrollTop : 0;
    if (S.preview) {
      el.innerHTML = '';
      return;
    }
    let html;
    if (S.sel && S.sel.indexOf('chrome:') === 0) html = chromeInsp(S.sel.slice(7));
    else if (S.sel && ED.find(S.sel)) {
      const f = ED.find(S.sel),
        node = f.node,
        def = R[node.type];
      const body =
        S.itab === 'style' ? inspStyle(node) : S.itab === 'advanced' ? inspAdvanced(node) : inspContent(node);
      html =
        '<div class="insp-h"><span class="insp-ic">' +
        IC(def.icon) +
        '</span><div class="insp-t"><b>' +
        esc(ED.labelOf(node)) +
        '</b><span>' +
        (node.locked ? 'Locked · ' : '') +
        esc(def.category || 'Layout') +
        (def.level === 'container' || def.level === 'section' ? '' : '') +
        '</span></div><button class="ib" data-act="select-parent" aria-label="Select parent (Esc)" title="Select parent (Esc)">' +
        IC('arrow-up') +
        '</button></div><div class="crumbs">' +
        crumbs(node) +
        '</div><div class="insp-tabs" role="tablist">' +
        [
          ['content', 'Content'],
          ['style', 'Style'],
          ['advanced', 'Advanced']
        ]
          .map(
            (t) =>
              '<button role="tab" class="' +
              (S.itab === t[0] ? 'on' : '') +
              '" data-act="itab" data-t="' +
              t[0] +
              '">' +
              t[1] +
              '</button>'
          )
          .join('') +
        '</div><div class="insp-body">' +
        body +
        '</div>';
    } else html = pageSettings(ED.page());
    el.innerHTML = html;
    hydrateIcons(el);
    const body = $('.insp-body', el);
    if (body) body.scrollTop = scroll;
    ED.fields.bind(el, 'insp', {
      obj: () =>
        !S.sel
          ? ED.page()
          : S.sel.indexOf('chrome:') === 0
            ? {}
            : S.itab === 'style'
              ? ED.find(S.sel).node.style
              : S.itab === 'advanced'
                ? ED.find(S.sel).node.adv
                : ED.find(S.sel).node.props,
      change: ED.onInspChange,
      structural: ED.renderInspector
    });
  };
})();
