/*
 * blocks.js — the single renderer + block registry every Site Builder screen uses.
 *
 *   Blocks.REGISTRY[type] = { type, label, icon, category, level, defaults, fields, render(props, ctx, node) }
 *
 *   - fields    : schema the inspector Content tab is generated from (no per-block inspector code)
 *   - render    : returns an HTML string that only reads --landing-* CSS variables, so switching the theme
 *                 template restyles every block without touching content
 *   - level     : 'section'  → lives at page root only (hero, CTA band…)
 *                 'content'  → lives inside sections/columns (heading, image…)
 *                 'both'     → either (academy grids, forms…); at root it gets a section wrapper
 *                 'container'→ holds children (section, columns, column)
 *
 * ctx = { editor:boolean, mode:'editor'|'public', device, course }
 */
(function () {
  const { uid, L } = window.SITE_UTILS;
  const IC = window.IC;
  const esc = (s) =>
    String(s == null ? '' : s).replace(
      /[&<>"]/g,
      (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]
    );
  const get = (obj, path) => path.split('.').reduce((o, k) => (o == null ? o : o[k]), obj);
  const set = (obj, path, val) => {
    const keys = path.split('.');
    const last = keys.pop();
    const target = keys.reduce((o, k) => o[k], obj);
    target[last] = val;
  };
  const ed = (ctx, path, plain) => (ctx.editor ? ' data-edit="' + path + '"' + (plain ? ' data-plain="1"' : '') : '');
  const pageById = (id) => SITE.pages.find((p) => p.id === id);

  /* ================================================================ themes */
  const BASE = {
    primary: '#1d4ed8',
    accentFg: '#ffffff',
    background: '#f8faff',
    surface: '#ffffff',
    altBg: '#f1f5fd',
    text: '#0f172a',
    muted: '#64748b',
    border: '#d9e0ee',
    dark: '#0b1220',
    headingFont: 'Space Grotesk',
    bodyFont: 'Inter',
    monoFont: 'JetBrains Mono',
    radius: 0,
    buttonShape: 'square',
    buttonStyle: 'solid',
    buttonColor: 'accent',
    density: 'comfortable',
    headingWeight: 500,
    headingTracking: '-0.03em',
    headingCase: 'none',
    eyebrowCase: 'uppercase',
    eyebrowTracking: '0.14em',
    bullet: '#ea580c',
    emStyle: 'normal',
    cardShadow: 'none',
    glow: 'none'
  };
  const TEMPLATES = {
    custom: { id: 'custom', name: 'Uptrail (custom)', blurb: 'Your saved token set', tokens: BASE },
    quartz: {
      id: 'quartz',
      name: 'Quartz',
      blurb: 'Hairline-ruled, near-monochrome',
      tokens: Object.assign({}, BASE, {
        primary: '#111114',
        background: '#f3f3f4',
        surface: '#ffffff',
        altBg: '#ffffff',
        text: '#111114',
        muted: '#6e6e77',
        border: '#e3e3e6',
        dark: '#111114',
        headingFont: 'Geist',
        bodyFont: 'Geist',
        monoFont: 'Geist',
        headingWeight: 600,
        headingTracking: '-0.032em',
        eyebrowTracking: '0.09em',
        buttonColor: 'ink',
        bullet: '#111114'
      })
    },
    editorial: {
      id: 'editorial',
      name: 'Editorial',
      blurb: 'Serif headlines, warm paper',
      tokens: Object.assign({}, BASE, {
        primary: '#c25237',
        background: '#f4f3ed',
        surface: '#fafaf5',
        altBg: '#ebeae3',
        text: '#1a1a1a',
        muted: '#76746c',
        border: '#d9d8d0',
        dark: '#1a1a1a',
        headingFont: 'Fraunces',
        bodyFont: 'Inter',
        monoFont: 'Fraunces',
        headingWeight: 500,
        headingTracking: '-0.025em',
        eyebrowTracking: '0.16em',
        buttonColor: 'ink',
        emStyle: 'italic',
        bullet: '#c25237'
      })
    },
    terminal: {
      id: 'terminal',
      name: 'Terminal',
      blurb: 'Dark, mono, glow accents',
      tokens: Object.assign({}, BASE, {
        primary: '#7aa2ff',
        accentFg: '#06070a',
        background: '#06070a',
        surface: '#0f1218',
        altBg: '#0c0e13',
        text: '#e9eaed',
        muted: '#9da1ab',
        border: '#1c1f28',
        dark: '#12151c',
        headingFont: 'Geist',
        bodyFont: 'Geist',
        monoFont: 'JetBrains Mono',
        headingWeight: 600,
        headingTracking: '-0.02em',
        radius: 14,
        buttonColor: 'ink',
        buttonShape: 'rounded',
        bullet: '#7aa2ff',
        glow: '0 0 14px color-mix(in oklab, #7aa2ff, transparent 55%)'
      })
    },
    bold: {
      id: 'bold',
      name: 'Bold',
      blurb: 'Heavy type, big radii',
      tokens: Object.assign({}, BASE, {
        primary: '#3730d9',
        background: '#ffffff',
        surface: '#ffffff',
        altBg: '#f5f5f7',
        text: '#16161d',
        muted: '#6b6b78',
        border: '#e6e6ec',
        dark: '#16161d',
        headingFont: 'Geist',
        bodyFont: 'Geist',
        monoFont: 'Geist',
        headingWeight: 900,
        headingTracking: '-0.02em',
        radius: 24,
        buttonShape: 'pill',
        eyebrowTracking: '0.06em',
        bullet: '#3730d9',
        cardShadow: '0 8px 24px -16px rgb(22 22 29 / 0.35)'
      })
    },
    minimal: {
      id: 'minimal',
      name: 'Minimal',
      blurb: 'Today’s default theme',
      tokens: Object.assign({}, BASE, {
        primary: '#3b3fd8',
        background: '#ffffff',
        surface: '#ffffff',
        altBg: '#f7f7f8',
        text: '#1d1d1d',
        muted: '#737373',
        border: '#e5e5e5',
        dark: '#1d1d1d',
        headingFont: 'Geist',
        bodyFont: 'Geist',
        monoFont: 'Geist',
        headingWeight: 600,
        headingTracking: '-0.03em',
        eyebrowCase: 'none',
        eyebrowTracking: '0.04em',
        radius: 0,
        buttonShape: 'rounded',
        bullet: '#3b3fd8'
      })
    },
    classic: {
      id: 'classic',
      name: 'Classic',
      blurb: 'Familiar, friendly, rounded',
      tokens: Object.assign({}, BASE, {
        primary: '#2563eb',
        background: '#ffffff',
        surface: '#ffffff',
        altBg: '#f3f6fb',
        text: '#1e293b',
        muted: '#64748b',
        border: '#e2e8f0',
        dark: '#1e293b',
        headingFont: 'Inter',
        bodyFont: 'Inter',
        monoFont: 'Inter',
        headingWeight: 700,
        headingTracking: '-0.02em',
        eyebrowCase: 'none',
        eyebrowTracking: '0.02em',
        radius: 12,
        buttonShape: 'rounded',
        bullet: '#2563eb',
        cardShadow: '0 1px 3px rgb(15 23 42 / 0.08)'
      })
    },
    corporate: {
      id: 'corporate',
      name: 'Corporate',
      blurb: 'Navy, structured, trustworthy',
      tokens: Object.assign({}, BASE, {
        primary: '#0f3d7a',
        background: '#f6f8fb',
        surface: '#ffffff',
        altBg: '#eaeff6',
        text: '#10213a',
        muted: '#566277',
        border: '#d3dbe8',
        dark: '#0b2447',
        headingFont: 'DM Sans',
        bodyFont: 'DM Sans',
        monoFont: 'DM Sans',
        headingWeight: 700,
        headingTracking: '-0.015em',
        eyebrowCase: 'uppercase',
        eyebrowTracking: '0.1em',
        radius: 4,
        buttonShape: 'square',
        bullet: '#0f3d7a'
      })
    },
    saas: {
      id: 'saas',
      name: 'SaaS',
      blurb: 'Soft gradients, product-led',
      tokens: Object.assign({}, BASE, {
        primary: '#6d5df6',
        background: '#fbfaff',
        surface: '#ffffff',
        altBg: '#f1efff',
        text: '#17143a',
        muted: '#6a6892',
        border: '#e3e0fa',
        dark: '#17143a',
        headingFont: 'Manrope',
        bodyFont: 'Inter',
        monoFont: 'JetBrains Mono',
        headingWeight: 800,
        headingTracking: '-0.03em',
        eyebrowCase: 'none',
        eyebrowTracking: '0.04em',
        radius: 16,
        buttonShape: 'pill',
        bullet: '#6d5df6',
        cardShadow: '0 12px 30px -18px rgb(109 93 246 / 0.45)'
      })
    },
    studio: {
      id: 'studio',
      name: 'Studio',
      blurb: 'Warm neutrals, creative',
      tokens: Object.assign({}, BASE, {
        primary: '#d9480f',
        background: '#faf7f2',
        surface: '#ffffff',
        altBg: '#f1ebe0',
        text: '#26211c',
        muted: '#7d7468',
        border: '#e6dfd2',
        dark: '#26211c',
        headingFont: 'DM Sans',
        bodyFont: 'DM Sans',
        monoFont: 'DM Sans',
        headingWeight: 700,
        headingTracking: '-0.035em',
        eyebrowCase: 'none',
        eyebrowTracking: '0.03em',
        radius: 10,
        buttonShape: 'pill',
        buttonColor: 'ink',
        bullet: '#d9480f'
      })
    },
    tech: {
      id: 'tech',
      name: 'Tech',
      blurb: 'Dark slate, cyan, code-friendly',
      tokens: Object.assign({}, BASE, {
        primary: '#22d3ee',
        accentFg: '#04181c',
        background: '#0b1118',
        surface: '#111a24',
        altBg: '#0e151d',
        text: '#e6edf3',
        muted: '#8b98a7',
        border: '#1f2b38',
        dark: '#111a24',
        headingFont: 'Space Grotesk',
        bodyFont: 'Inter',
        monoFont: 'JetBrains Mono',
        headingWeight: 600,
        headingTracking: '-0.02em',
        radius: 8,
        buttonShape: 'rounded',
        buttonColor: 'ink',
        bullet: '#22d3ee',
        glow: '0 0 12px color-mix(in oklab, #22d3ee, transparent 60%)'
      })
    },
    vibrant: {
      id: 'vibrant',
      name: 'Vibrant',
      blurb: 'Saturated colour, playful',
      tokens: Object.assign({}, BASE, {
        primary: '#e11d74',
        background: '#fff8fb',
        surface: '#ffffff',
        altBg: '#ffeaf3',
        text: '#2a0f1f',
        muted: '#8a5a72',
        border: '#f6d3e3',
        dark: '#2a0f1f',
        headingFont: 'Manrope',
        bodyFont: 'Manrope',
        monoFont: 'Manrope',
        headingWeight: 800,
        headingTracking: '-0.03em',
        eyebrowCase: 'none',
        eyebrowTracking: '0.04em',
        radius: 20,
        buttonShape: 'pill',
        bullet: '#e11d74',
        cardShadow: '0 10px 28px -18px rgb(225 29 116 / 0.5)'
      })
    }
  };
  const FONT_LIST = ['Space Grotesk', 'Inter', 'Geist', 'Fraunces', 'JetBrains Mono', 'DM Sans', 'Manrope'];

  function tokens(theme) {
    theme = theme || SITE.theme;
    return Object.assign({}, (TEMPLATES[theme.template] || TEMPLATES.custom).tokens, theme.overrides || {});
  }
  function themeVars(theme) {
    const t = tokens(theme);
    const mix = (a, b, pct) => 'color-mix(in oklab, ' + a + ' ' + pct + '%, ' + b + ')';
    const btnR = { square: '2px', rounded: '8px', pill: '999px' }[t.buttonShape] || '2px';
    const solid = t.buttonStyle !== 'outline';
    const btnBg = t.buttonColor === 'ink' ? t.text : t.primary;
    const btnFg = t.buttonColor === 'ink' ? t.background : t.accentFg;
    const pad = { compact: [56, 40, 32], comfortable: [88, 64, 48], spacious: [128, 96, 72] }[t.density] || [
      88, 64, 48
    ];
    const q = (f) => "'" + f + "', ui-sans-serif, system-ui, sans-serif";
    return {
      '--landing-bg': t.background,
      '--landing-bg-section': t.altBg,
      '--landing-card': t.surface,
      '--landing-card-soft': mix(t.altBg, t.surface, 60),
      '--landing-fg': t.text,
      '--landing-fg-muted': t.muted,
      '--landing-fg-faint': mix(t.muted, t.background, 70),
      '--landing-border': t.border,
      '--landing-border-soft': mix(t.border, t.background, 60),
      '--landing-accent': t.primary,
      '--landing-accent-fg': t.accentFg,
      '--landing-dark': t.dark,
      '--landing-dark-fg': '#ffffff',
      '--landing-button-primary-bg': solid ? btnBg : 'transparent',
      '--landing-button-primary-fg': solid ? btnFg : btnBg,
      '--landing-button-primary-border': solid ? 'transparent' : btnBg,
      '--landing-button-primary-bg-hover': solid ? mix(btnBg, '#000', 86) : mix(btnBg, 'transparent', 10),
      '--landing-button-secondary-bg': 'transparent',
      '--landing-button-secondary-fg': t.text,
      '--landing-button-secondary-border': mix(t.text, 'transparent', 28),
      '--landing-button-secondary-bg-hover': mix(t.text, 'transparent', 6),
      '--landing-button-tertiary-fg': t.primary,
      '--landing-heading-weight': t.headingWeight,
      '--landing-heading-tracking': t.headingTracking,
      '--landing-heading-case': t.headingCase,
      '--landing-eyebrow-tracking': t.eyebrowTracking,
      '--landing-eyebrow-case': t.eyebrowCase,
      '--landing-radius-card': t.radius + 'px',
      '--landing-radius-button': btnR,
      '--landing-radius-pill': '9999px',
      '--landing-shadow-card': t.cardShadow,
      '--landing-glow': t.glow,
      '--landing-divider': '1px solid ' + t.border,
      '--landing-mono-family': q(t.monoFont),
      '--site-font-heading': q(t.headingFont),
      '--site-font-body': q(t.bodyFont),
      '--site-bullet': t.bullet,
      '--site-em-style': t.emStyle,
      '--sec-pad-d': pad[0] + 'px',
      '--sec-pad-t': pad[1] + 'px',
      '--sec-pad-m': pad[2] + 'px'
    };
  }
  const themeCss = (theme) =>
    Object.entries(themeVars(theme))
      .map(([k, v]) => k + ':' + v)
      .join(';');

  /* ================================================================ links */
  function href(link, ctx) {
    if (!link) return '#';
    const mode = (ctx && ctx.mode) || 'public';
    if (mode === 'editor') return link.k === 'anchor' ? '#' + link.v : '#';
    if (link.k === 'url') return link.v || '#';
    if (link.k === 'mail') return 'mailto:' + link.v;
    if (link.k === 'tel') return 'tel:' + link.v;
    if (link.k === 'anchor') return '#' + link.v;
    if (link.k === 'page') return 'public-home.html?page=' + link.v;
    if (link.k === 'course') return 'public-home.html?course=' + link.v;
    if (link.k === 'post') return 'public-home.html?page=blog';
    return '#';
  }
  function linkLabel(link) {
    if (!link) return 'No link';
    if (link.k === 'page') {
      const p = pageById(link.v);
      return p ? p.title : 'Missing page';
    }
    if (link.k === 'course') {
      const c = SITE.data.courses.find((x) => x.slug === link.v);
      return c ? c.title : 'Missing course';
    }
    if (link.k === 'post') {
      const p = SITE.data.posts.find((x) => x.slug === link.v);
      return p ? p.title : 'Missing post';
    }
    return link.v || 'Empty link';
  }
  function linkStatus(link) {
    if (!link) return 'ok';
    if (link.k === 'page') {
      const p = pageById(link.v);
      if (!p) return 'broken';
      return p.status === 'draft' ? 'draft' : 'ok';
    }
    if (link.k === 'course')
      return SITE.data.courses.find((x) => x.slug === link.v && x.status === 'published') ? 'ok' : 'broken';
    if (link.k === 'post')
      return SITE.data.posts.find((x) => x.slug === link.v && x.status === 'published') ? 'ok' : 'broken';
    if (link.k === 'url' && !link.v) return 'broken';
    return 'ok';
  }
  const A = (link, ctx) => ' href="' + esc(href(link, ctx)) + '"';

  /* ================================================================ small render helpers */
  const eyebrow = (ctx, text, key, cls) =>
    text || ctx.editor
      ? '<div class="sb-eyebrow ' +
        (cls || '') +
        '"><span class="sb-bullet"></span><span' +
        ed(ctx, key, true) +
        '>' +
        esc(text) +
        '</span></div>'
      : '';
  const button = (ctx, b, path) =>
    '<a class="sb-btn sb-btn-' +
    esc(b.variant || 'primary') +
    '"' +
    A(b.link, ctx) +
    '><span' +
    ed(ctx, path + '.label', true) +
    '>' +
    esc(b.label) +
    '</span>' +
    (b.icon ? IC(b.icon) : '') +
    '</a>';
  const buttons = (ctx, items, path, align) =>
    items && items.length
      ? '<div class="sb-btns' +
        (align ? ' al-' + align : '') +
        '">' +
        items.map((b, i) => button(ctx, b, path + '.' + i)).join('') +
        '</div>'
      : '';
  const photo = (src, alt, cls) =>
    '<div class="sb-photo ' +
    (cls || '') +
    '"' +
    (src ? ' style="background-image:url(' + esc(src) + ')"' : '') +
    ' role="img" aria-label="' +
    esc(alt || '') +
    '"></div>';
  const pixels = (cols, rows, seed, cls) => {
    let s = seed || 7,
      out = '';
    for (let i = 0; i < cols * rows; i++) {
      s = (s * 9301 + 49297) % 233280;
      const r = s / 233280;
      const x = i % cols,
        y = Math.floor(i / cols);
      const fade = (x / cols) * 0.6 + (1 - y / rows) * 0.4;
      const o = r < 0.34 ? 0 : Math.round((0.12 + r * 0.7 * (0.5 + fade * 0.5)) * 100) / 100;
      out += '<i style="opacity:' + o + '"></i>';
    }
    return '<div class="sb-pixels ' + (cls || '') + '" style="--pc:' + cols + '" aria-hidden="true">' + out + '</div>';
  };
  const stars = (n) =>
    '<span class="sb-stars" aria-label="' + n + ' out of 5">' + IC('star') + ' ' + n.toFixed(1) + '</span>';
  const emptyZone = (ctx, node, label) =>
    ctx.editor
      ? '<div class="sb-empty" data-drop="' +
        node.id +
        '"><span>' +
        IC('plus') +
        (label || 'Drop blocks here') +
        '</span></div>'
      : '';

  /* data-source resolution (what the academy blocks bind to) */
  function pick(list, p, extra) {
    let out = list.slice();
    if (extra && extra.filter) out = out.filter(extra.filter);
    if (p.source === 'featured') out = out.filter((x) => x.featured);
    else if (p.source === 'tag' && p.tag)
      out = out.filter((x) => x.tag === p.tag || (x.tags || []).includes(p.tag) || x.category === p.tag);
    else if (p.source === 'picked') out = (p.ids || []).map((id) => list.find((x) => x.id === id)).filter(Boolean);
    if (p.sort === 'newest') out = out.slice().reverse();
    if (p.sort === 'rating') out.sort((a, b) => (b.rating || 0) - (a.rating || 0));
    if (p.sort === 'title') out.sort((a, b) => a.title.localeCompare(b.title));
    return out.slice(0, p.limit || 6);
  }
  const courseList = (p) => pick(SITE.data.courses, p, { filter: (c) => c.status === 'published' });
  const postList = (p) => pick(SITE.data.posts, p, { filter: (x) => x.status === 'published' });

  function courseCard(ctx, c, p, layout) {
    const s = p.show || {};
    const url = ctx.mode === 'editor' ? '#' : 'public-home.html?course=' + c.slug;
    return (
      '<a class="sb-card sb-course' +
      (layout === 'list' ? ' sb-course-row' : '') +
      '" href="' +
      url +
      '">' +
      (s.image !== false ? '<div class="sb-course-img">' + photo(c.image, c.title) + '</div>' : '') +
      '<div class="sb-course-body">' +
      '<div class="sb-course-meta">' +
      (s.category ? '<span class="sb-mono sb-accent">' + esc(c.category) + '</span>' : '<span></span>') +
      (s.duration ? '<span class="sb-meta">' + IC('clock') + esc(c.duration) + '</span>' : '') +
      '</div>' +
      '<h3 class="sb-course-title">' +
      esc(c.title) +
      '</h3>' +
      (s.description ? '<p class="sb-muted sb-course-desc">' + esc(c.desc) + '</p>' : '') +
      (s.skills && c.skills
        ? '<div class="sb-chips">' +
          c.skills.map((k) => '<span class="sb-chip">' + esc(k) + '</span>').join('') +
          '</div>'
        : '') +
      '<div class="sb-course-foot">' +
      (s.level || s.price || s.rating
        ? '<span class="sb-course-level">' +
          [s.level ? esc(c.level) : '', s.price ? '<b>' + esc(c.price) + '</b>' : '', s.rating ? stars(c.rating) : '']
            .filter(Boolean)
            .join(' · ') +
          '</span>'
        : '<span></span>') +
      '<span class="sb-link">' +
      esc(p.cta || 'Explore') +
      IC('arrow-up-right') +
      '</span></div>' +
      '</div></a>'
    );
  }

  /* ================================================================ BLOCK DEFINITIONS */
  const R = {};
  const reg = (def) => {
    R[def.type] = def;
    return def;
  };
  const bid = () => uid();
  const BTN_ITEM = {
    label: (b) => b.label || 'Button',
    fields: [
      { key: 'label', label: 'Label', type: 'text' },
      { key: 'link', label: 'Link', type: 'link' },
      {
        key: 'variant',
        label: 'Style',
        type: 'select',
        options: [
          ['primary', 'Primary'],
          ['accent', 'Accent'],
          ['secondary', 'Outline'],
          ['dark', 'Dark'],
          ['link', 'Text link'],
          ['light', 'Light (on dark)'],
          ['ghost-light', 'Ghost (on dark)']
        ]
      },
      {
        key: 'icon',
        label: 'Icon',
        type: 'select',
        options: [
          ['', 'None'],
          ['arrow-right', 'Arrow →'],
          ['arrow-up-right', 'Arrow ↗'],
          ['play', 'Play'],
          ['download', 'Download']
        ]
      }
    ],
    blank: () => ({ id: bid(), label: 'New button', link: L.page('home'), variant: 'secondary', icon: '' })
  };
  const BTN_FIELD = { key: 'buttons', label: 'Buttons', type: 'repeater', item: BTN_ITEM };
  const SHOW = (list) => ({ key: 'show', type: 'show', list });
  const alignSeg = {
    key: 'align',
    label: 'Alignment',
    type: 'seg',
    options: [
      ['left', 'Left'],
      ['center', 'Center'],
      ['right', 'Right']
    ]
  };

  /* ---------- layout ---------- */
  reg({
    type: 'section',
    label: 'Section',
    icon: 'square',
    category: 'Layout',
    level: 'container',
    defaults: { name: 'New section' },
    fields: [{ key: 'name', label: 'Section name', type: 'text', hint: 'Shown in Layers and the selection label.' }],
    render: (p, ctx, node) => '<div class="sb-stack">' + children(node, ctx, 1) + '</div>'
  });
  reg({
    type: 'column',
    label: 'Column',
    icon: 'square',
    category: null,
    level: 'container',
    defaults: {},
    fields: [],
    render: (p, ctx, node) => '<div class="sb-stack">' + children(node, ctx, 2) + '</div>'
  });
  reg({
    type: 'columns',
    label: 'Columns',
    icon: 'columns',
    category: 'Layout',
    level: 'content',
    defaults: { cols: 2, ratio: '1-1', gap: 32, valign: 'start' },
    fields: [
      {
        key: 'cols',
        label: 'Columns',
        type: 'seg',
        options: [
          [2, '2'],
          [3, '3'],
          [4, '4']
        ],
        onChange: 'resizeColumns'
      },
      {
        key: 'ratio',
        label: 'Ratio',
        type: 'select',
        options: [
          ['1-1', 'Equal'],
          ['2-1', '2 : 1'],
          ['1-2', '1 : 2'],
          ['3-1', '3 : 1']
        ]
      },
      { key: 'gap', label: 'Gap (px)', type: 'range', min: 0, max: 96, step: 4 },
      {
        key: 'valign',
        label: 'Vertical align',
        type: 'seg',
        options: [
          ['start', 'Top'],
          ['center', 'Middle'],
          ['end', 'Bottom']
        ]
      }
    ],
    render: (p, ctx, node) => {
      const n = (node.children || []).length || p.cols;
      const tpl =
        p.ratio === '1-1' || n > 2
          ? 'repeat(' + n + ',minmax(0,1fr))'
          : {
              '2-1': 'minmax(0,2fr) minmax(0,1fr)',
              '1-2': 'minmax(0,1fr) minmax(0,2fr)',
              '3-1': 'minmax(0,3fr) minmax(0,1fr)'
            }[p.ratio];
      return (
        '<div class="sb-cols c' +
        n +
        '" style="--tpl:' +
        tpl +
        ';gap:' +
        p.gap +
        'px;align-items:' +
        p.valign +
        '">' +
        children(node, ctx, 1) +
        '</div>'
      );
    }
  });
  reg({
    type: 'spacer',
    label: 'Spacer',
    icon: 'spacer',
    category: 'Layout',
    level: 'content',
    defaults: { size: 32 },
    fields: [{ key: 'size', label: 'Height (px)', type: 'range', min: 8, max: 160, step: 4 }],
    render: (p, ctx) =>
      '<div class="sb-spacer" style="height:' +
      p.size +
      'px" aria-hidden="true">' +
      (ctx.editor ? '<span>' + p.size + 'px</span>' : '') +
      '</div>'
  });
  reg({
    type: 'divider',
    label: 'Divider',
    icon: 'divider',
    category: 'Layout',
    level: 'content',
    defaults: { variant: 'line' },
    fields: [
      {
        key: 'variant',
        label: 'Style',
        type: 'seg',
        options: [
          ['line', 'Line'],
          ['dots', 'Dots']
        ]
      }
    ],
    render: (p) => '<hr class="sb-hr sb-hr-' + p.variant + '">'
  });

  /* ---------- basic ---------- */
  reg({
    type: 'heading',
    label: 'Heading',
    icon: 'heading',
    category: 'Basic',
    level: 'content',
    defaults: {
      eyebrow: 'Eyebrow',
      title: 'A clear, confident headline',
      subtitle: 'Supporting line that explains what the section is about.',
      align: 'left',
      size: 'lg',
      level: 2
    },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      {
        key: 'title',
        label: 'Heading',
        type: 'html',
        hint: 'Use <em> for the accent colour and <br> for a line break.'
      },
      { key: 'subtitle', label: 'Subtitle', type: 'textarea' },
      {
        key: 'level',
        label: 'HTML tag',
        type: 'select',
        options: [
          [1, 'H1 (page title)'],
          [2, 'H2'],
          [3, 'H3']
        ]
      },
      {
        key: 'size',
        label: 'Size',
        type: 'seg',
        options: [
          ['md', 'M'],
          ['lg', 'L'],
          ['xl', 'XL'],
          ['2xl', '2XL']
        ]
      },
      alignSeg
    ],
    render: (p, ctx) =>
      '<div class="sb-heading al-' +
      p.align +
      '">' +
      eyebrow(ctx, p.eyebrow, 'eyebrow') +
      '<h' +
      p.level +
      ' class="sb-h sb-h-' +
      p.size +
      '"' +
      ed(ctx, 'title') +
      '>' +
      p.title +
      '</h' +
      p.level +
      '>' +
      (p.subtitle ? '<p class="sb-sub"' + ed(ctx, 'subtitle', true) + '>' + esc(p.subtitle) + '</p>' : '') +
      '</div>'
  });
  reg({
    type: 'richtext',
    label: 'Rich text',
    icon: 'type',
    category: 'Basic',
    level: 'content',
    defaults: { html: '<p>Write something worth reading. Select text to format it.</p>', align: 'left' },
    fields: [{ key: 'html', label: 'Text', type: 'richtext' }, alignSeg],
    render: (p, ctx) => '<div class="sb-rich al-' + p.align + '"' + ed(ctx, 'html') + '>' + p.html + '</div>'
  });
  reg({
    type: 'buttons',
    label: 'Button group',
    icon: 'pointer',
    category: 'Basic',
    level: 'content',
    defaults: {
      items: [{ id: bid(), label: 'Get started', link: L.page('programmes'), variant: 'accent', icon: 'arrow-right' }],
      align: 'left'
    },
    fields: [{ key: 'items', label: 'Buttons', type: 'repeater', item: BTN_ITEM }, alignSeg],
    render: (p, ctx) => buttons(ctx, p.items, 'items', p.align)
  });
  reg({
    type: 'image',
    label: 'Image',
    icon: 'image',
    category: 'Basic',
    level: 'content',
    defaults: { src: '', alt: '', ratio: '16/9', caption: '', link: null },
    fields: [
      { key: 'src', label: 'Image', type: 'image' },
      { key: 'alt', label: 'Alt text', type: 'text', hint: 'Describe the image for screen readers and SEO.' },
      {
        key: 'ratio',
        label: 'Aspect ratio',
        type: 'select',
        options: [
          ['16/9', '16 : 9'],
          ['4/3', '4 : 3'],
          ['1/1', 'Square'],
          ['3/2', '3 : 2'],
          ['auto', 'Original']
        ]
      },
      { key: 'caption', label: 'Caption', type: 'text' },
      { key: 'link', label: 'Link', type: 'link', optional: true }
    ],
    render: (p, ctx) =>
      '<figure class="sb-fig">' +
      (p.src
        ? '<div class="sb-photo" style="background-image:url(' +
          esc(p.src) +
          ');aspect-ratio:' +
          p.ratio +
          '" role="img" aria-label="' +
          esc(p.alt) +
          '"></div>'
        : '<div class="sb-photo sb-photo-empty" style="aspect-ratio:' +
          p.ratio +
          '">' +
          IC('image') +
          '<span>Choose an image</span></div>') +
      (p.caption
        ? '<figcaption class="sb-muted"' + ed(ctx, 'caption', true) + '>' + esc(p.caption) + '</figcaption>'
        : '') +
      '</figure>'
  });
  reg({
    type: 'video',
    label: 'Video',
    icon: 'video',
    category: 'Basic',
    level: 'content',
    defaults: {
      url: 'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
      poster: SITE.assets[9].url,
      ratio: '16/9',
      caption: 'Watch how a live session works'
    },
    fields: [
      { key: 'url', label: 'Video URL', type: 'text', hint: 'YouTube, Vimeo or a hosted file.' },
      { key: 'poster', label: 'Poster image', type: 'image' },
      {
        key: 'ratio',
        label: 'Aspect ratio',
        type: 'select',
        options: [
          ['16/9', '16 : 9'],
          ['4/3', '4 : 3']
        ]
      },
      { key: 'caption', label: 'Caption', type: 'text' }
    ],
    render: (p, ctx) =>
      '<figure class="sb-fig"><div class="sb-photo sb-video" style="aspect-ratio:' +
      p.ratio +
      ';' +
      (p.poster ? 'background-image:url(' + esc(p.poster) + ')' : '') +
      '"><button class="sb-play" aria-label="Play video">' +
      IC('play') +
      '</button></div>' +
      (p.caption
        ? '<figcaption class="sb-muted"' + ed(ctx, 'caption', true) + '>' + esc(p.caption) + '</figcaption>'
        : '') +
      '</figure>'
  });
  const ICON_OPTS = [
    'check',
    'users',
    'book',
    'file',
    'message',
    'rocket',
    'clock',
    'pound',
    'target',
    'award',
    'briefcase',
    'mail',
    'call',
    'whatsapp',
    'pin',
    'video',
    'shield',
    'star',
    'zap',
    'globe',
    'handshake',
    'bar-chart',
    'sparkles'
  ].map((i) => [i, i]);
  const ICON_ITEM = {
    label: (i) => i.title || 'Item',
    fields: [
      { key: 'icon', label: 'Icon', type: 'select', options: ICON_OPTS },
      { key: 'title', label: 'Title', type: 'text' },
      { key: 'text', label: 'Text', type: 'textarea' }
    ],
    blank: () => ({ id: bid(), icon: 'check', title: 'New item', text: 'Describe this in one sentence.' })
  };
  reg({
    type: 'iconlist',
    label: 'Icon list',
    icon: 'list-check',
    category: 'Basic',
    level: 'content',
    defaults: {
      variant: 'plain',
      columns: 1,
      pixels: false,
      items: [
        { id: bid(), icon: 'check', title: 'First benefit', text: 'Describe the benefit in one sentence.' },
        { id: bid(), icon: 'check', title: 'Second benefit', text: 'Describe the benefit in one sentence.' }
      ]
    },
    fields: [
      {
        key: 'variant',
        label: 'Style',
        type: 'select',
        options: [
          ['plain', 'Icon + text'],
          ['cards', 'Cards'],
          ['checks', 'Checklist']
        ]
      },
      {
        key: 'columns',
        label: 'Columns',
        type: 'seg',
        options: [
          [1, '1'],
          [2, '2'],
          [3, '3']
        ]
      },
      { key: 'pixels', label: 'Pixel-grid art', type: 'toggle', show: (p) => p.variant === 'cards' },
      { key: 'items', label: 'Items', type: 'repeater', item: ICON_ITEM }
    ],
    render: (p, ctx) =>
      '<div class="sb-iconlist v-' +
      p.variant +
      '" style="--ic:' +
      p.columns +
      '">' +
      p.items
        .map(
          (it, i) =>
            '<div class="sb-il-item"><span class="sb-il-ic">' +
            IC(it.icon) +
            '</span><div><h4 class="sb-h4"' +
            ed(ctx, 'items.' + i + '.title', true) +
            '>' +
            esc(it.title) +
            '</h4><p class="sb-muted"' +
            ed(ctx, 'items.' + i + '.text', true) +
            '>' +
            esc(it.text) +
            '</p></div></div>'
        )
        .join('') +
      '</div>' +
      (p.pixels ? pixels(16, 4, 11, 'sb-pixels-strip') : '')
  });

  /* ---------- marketing ---------- */
  reg({
    type: 'hero',
    label: 'Hero',
    icon: 'layers',
    category: 'Marketing',
    level: 'section',
    styleDefaults: { padT: { d: 0 }, padB: { d: 0 }, width: 'full' },
    defaults: {
      variant: 'split',
      eyebrow: 'Live, mentor-led programmes',
      title: 'Learn skills that<br><em>get you hired</em>',
      text: 'Part-time programmes taught live by working professionals.',
      image: SITE.assets[0].url,
      imageAlt: 'Smiling learner',
      stat: { value: '1,500+', label: 'learners upskilled and career-ready' },
      buttons: [
        { id: bid(), label: 'View programmes', link: L.page('programmes'), variant: 'accent', icon: 'arrow-right' },
        { id: bid(), label: 'Book a consultation', link: L.page('consultation'), variant: 'secondary', icon: '' }
      ],
      featured: { show: false, label: 'Featured article', title: '', link: L.page('blog') }
    },
    fields: [
      {
        key: 'variant',
        label: 'Layout',
        type: 'seg',
        options: [
          ['split', 'Split'],
          ['centered', 'Centered'],
          ['full', 'Full-bleed']
        ]
      },
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      {
        key: 'title',
        label: 'Headline',
        type: 'html',
        hint: 'Use <em> for the accent colour and <br> for a line break.'
      },
      { key: 'text', label: 'Supporting text', type: 'textarea' },
      { key: 'image', label: 'Image', type: 'image' },
      { key: 'imageAlt', label: 'Image alt text', type: 'text' },
      { key: 'stat.value', label: 'Stat value', type: 'text', show: (p) => p.variant !== 'full' },
      { key: 'stat.label', label: 'Stat label', type: 'text', show: (p) => p.variant !== 'full' },
      BTN_FIELD,
      { key: 'featured.show', label: 'Featured article card', type: 'toggle', show: (p) => p.variant === 'split' },
      {
        key: 'featured.label',
        label: 'Card label',
        type: 'text',
        show: (p) => p.variant === 'split' && p.featured && p.featured.show
      },
      {
        key: 'featured.title',
        label: 'Card title',
        type: 'text',
        show: (p) => p.variant === 'split' && p.featured && p.featured.show
      },
      {
        key: 'featured.link',
        label: 'Card link',
        type: 'link',
        show: (p) => p.variant === 'split' && p.featured && p.featured.show
      }
    ],
    render: (p, ctx) => {
      const stat =
        p.stat && p.stat.value
          ? '<div class="sb-stat-inline"><b' +
            ed(ctx, 'stat.value', true) +
            '>' +
            esc(p.stat.value) +
            '</b><span' +
            ed(ctx, 'stat.label', true) +
            '>' +
            esc(p.stat.label) +
            '</span></div>'
          : '';
      const h1 = '<h1 class="sb-h sb-h-hero"' + ed(ctx, 'title') + '>' + p.title + '</h1>';
      if (p.variant === 'centered')
        return (
          '<div class="sb-hero sb-hero-centered"><div class="sb-hero-grid"></div>' +
          eyebrow(ctx, p.eyebrow, 'eyebrow', 'center') +
          h1 +
          '<p class="sb-lead"' +
          ed(ctx, 'text', true) +
          '>' +
          esc(p.text) +
          '</p>' +
          buttons(ctx, p.buttons, 'buttons', 'center') +
          (stat ? '<div class="sb-hero-stat-c">' + stat + '</div>' : '') +
          '</div>'
        );
      if (p.variant === 'full')
        return (
          '<div class="sb-hero sb-hero-full" style="' +
          (p.image
            ? 'background-image:linear-gradient(90deg,rgb(8 12 24 / .86),rgb(8 12 24 / .35)),url(' + esc(p.image) + ')'
            : '') +
          '"><div class="sb-hero-full-in">' +
          eyebrow(ctx, p.eyebrow, 'eyebrow') +
          h1 +
          '<p class="sb-lead"' +
          ed(ctx, 'text', true) +
          '>' +
          esc(p.text) +
          '</p>' +
          buttons(ctx, p.buttons, 'buttons') +
          '</div></div>'
        );
      const f = p.featured || {};
      return (
        '<div class="sb-hero sb-hero-split"><div class="sb-hero-main"><div class="sb-hero-bg">' +
        (p.image
          ? '<div class="sb-photo" style="background-image:url(' +
            esc(p.image) +
            ')" role="img" aria-label="' +
            esc(p.imageAlt) +
            '"></div>'
          : '') +
        '</div><div class="sb-hero-copy">' +
        eyebrow(ctx, p.eyebrow, 'eyebrow') +
        h1 +
        stat +
        '</div></div>' +
        '<aside class="sb-hero-side"><div><p class="sb-lead"' +
        ed(ctx, 'text', true) +
        '>' +
        esc(p.text) +
        '</p>' +
        buttons(ctx, p.buttons, 'buttons') +
        '</div>' +
        (f.show
          ? '<a class="sb-featured"' +
            A(f.link, ctx) +
            '><span class="sb-mono sb-muted">' +
            esc(f.label) +
            '</span><span class="sb-featured-t"' +
            ed(ctx, 'featured.title', true) +
            '>' +
            esc(f.title) +
            '</span>' +
            IC('arrow-right') +
            '</a>'
          : '') +
        '</aside></div>'
      );
    }
  });
  reg({
    type: 'announcement',
    label: 'Announcement bar',
    icon: 'megaphone',
    category: 'Marketing',
    level: 'section',
    styleDefaults: { padT: { d: 0 }, padB: { d: 0 }, width: 'full' },
    defaults: {
      badge: 'New',
      text: 'Applications for the January cohort are open',
      linkLabel: 'Apply now',
      link: L.page('programmes'),
      tone: 'dark'
    },
    fields: [
      { key: 'badge', label: 'Badge', type: 'text' },
      { key: 'text', label: 'Message', type: 'text' },
      { key: 'linkLabel', label: 'Link label', type: 'text' },
      { key: 'link', label: 'Link', type: 'link' },
      {
        key: 'tone',
        label: 'Tone',
        type: 'seg',
        options: [
          ['dark', 'Dark'],
          ['accent', 'Accent'],
          ['light', 'Light']
        ]
      }
    ],
    render: (p, ctx) => announce(p, ctx)
  });
  const BRAND = {
    Visa: 'font-style:italic;font-weight:800;color:#1a1f71;letter-spacing:-.02em;font-size:26px',
    'Tesco Bank': 'font-weight:700;color:#00539f;letter-spacing:.04em;font-size:18px',
    Siemens: 'font-weight:600;color:#009999;letter-spacing:.14em;font-size:17px',
    ASDA: 'font-weight:900;color:#78be20;font-size:24px;letter-spacing:-.01em',
    Amazon: 'font-weight:700;color:#232f3e;font-size:23px;letter-spacing:-.03em',
    HSBC: 'font-weight:700;color:#db0011;letter-spacing:.08em;font-size:19px',
    Accenture: 'font-weight:700;color:#a100ff;font-size:20px;letter-spacing:-.02em',
    Barclays: 'font-weight:700;color:#00aeef;font-size:20px;letter-spacing:-.01em',
    IBM: 'font-weight:900;color:#1f70c1;letter-spacing:.18em;font-size:22px',
    Santander: 'font-weight:700;color:#ec0000;font-size:19px',
    Google: 'font-weight:600;color:#4285f4;font-size:23px;letter-spacing:-.02em',
    'Paddy Power': 'font-weight:800;color:#00a651;font-size:18px'
  };
  reg({
    type: 'logos',
    label: 'Logo strip',
    icon: 'building',
    category: 'Marketing',
    level: 'section',
    styleDefaults: { padT: { d: 28 }, padB: { d: 28 } },
    defaults: {
      title: 'Our alumni now work at',
      items: ['Visa', 'Siemens', 'ASDA', 'Amazon', 'HSBC', 'Barclays'],
      marquee: true,
      speed: 'normal',
      grayscale: true
    },
    fields: [
      { key: 'title', label: 'Label', type: 'text' },
      { key: 'items', label: 'Logos', type: 'chips', hint: 'In production each chip is an uploaded SVG/PNG.' },
      { key: 'marquee', label: 'Scrolling marquee', type: 'toggle' },
      {
        key: 'speed',
        label: 'Speed',
        type: 'seg',
        options: [
          ['slow', 'Slow'],
          ['normal', 'Normal'],
          ['fast', 'Fast']
        ],
        show: (p) => p.marquee
      },
      { key: 'grayscale', label: 'Mute logo colours', type: 'toggle' }
    ],
    render: (p, ctx) => {
      const mk = (it) =>
        '<span class="sb-logo" style="' + (BRAND[it] || 'font-weight:700;font-size:20px') + '">' + esc(it) + '</span>';
      const row = p.items.map(mk).join('');
      return (
        '<div class="sb-logos' +
        (p.grayscale ? ' is-gray' : '') +
        '"><div class="sb-mono sb-logos-t"><span class="sb-bullet"></span><span' +
        ed(ctx, 'title', true) +
        '>' +
        esc(p.title) +
        '</span></div>' +
        (p.marquee
          ? '<div class="sb-marquee sp-' + p.speed + '"><div class="sb-marquee-track">' + row + row + '</div></div>'
          : '<div class="sb-logos-row">' + row + '</div>') +
        '</div>'
      );
    }
  });
  reg({
    type: 'stats',
    label: 'Stats',
    icon: 'bar-chart',
    category: 'Marketing',
    level: 'both',
    defaults: {
      layout: 'row',
      items: [
        { id: bid(), value: '1,500+', label: 'learners trained' },
        { id: bid(), value: '92%', label: 'hired within 6 months' },
        { id: bid(), value: '4.8', label: 'average rating' }
      ]
    },
    fields: [
      {
        key: 'layout',
        label: 'Layout',
        type: 'seg',
        options: [
          ['row', 'Row'],
          ['cards', 'Cards']
        ]
      },
      {
        key: 'items',
        label: 'Stats',
        type: 'repeater',
        item: {
          label: (i) => i.value + ' ' + i.label,
          fields: [
            { key: 'value', label: 'Value', type: 'text' },
            { key: 'label', label: 'Label', type: 'text' }
          ],
          blank: () => ({ id: bid(), value: '100%', label: 'new stat' })
        }
      }
    ],
    render: (p, ctx) =>
      '<div class="sb-stats l-' +
      p.layout +
      '" style="--sn:' +
      p.items.length +
      '">' +
      p.items
        .map(
          (it, i) =>
            '<div class="sb-stat"><b class="sb-stat-v"' +
            ed(ctx, 'items.' + i + '.value', true) +
            '>' +
            esc(it.value) +
            '</b><span class="sb-muted"' +
            ed(ctx, 'items.' + i + '.label', true) +
            '>' +
            esc(it.label) +
            '</span></div>'
        )
        .join('') +
      '</div>'
  });
  reg({
    type: 'features',
    label: 'Feature grid',
    icon: 'grid',
    category: 'Marketing',
    level: 'both',
    defaults: {
      eyebrow: '',
      title: '',
      subtitle: '',
      variant: 'cards',
      columns: 3,
      items: [
        { id: bid(), icon: 'rocket', title: 'Fast to launch', text: 'Go from idea to a live cohort in days.' },
        { id: bid(), icon: 'users', title: 'Built for cohorts', text: 'Live sessions, community and mentors.' },
        { id: bid(), icon: 'award', title: 'Verifiable outcomes', text: 'Certificates learners can share.' }
      ]
    },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { key: 'title', label: 'Heading', type: 'html' },
      { key: 'subtitle', label: 'Subtitle', type: 'textarea' },
      {
        key: 'variant',
        label: 'Style',
        type: 'select',
        options: [
          ['cards', 'Cards'],
          ['numbered', 'Numbered'],
          ['plain', 'Plain']
        ]
      },
      {
        key: 'columns',
        label: 'Columns',
        type: 'seg',
        options: [
          [2, '2'],
          [3, '3'],
          [4, '4']
        ]
      },
      { key: 'items', label: 'Features', type: 'repeater', item: ICON_ITEM }
    ],
    render: (p, ctx) =>
      (((p.title || p.eyebrow) && p.variant !== 'cards') || (p.title && p.variant === 'cards')
        ? '<div class="sb-heading al-left sb-mb">' +
          eyebrow(ctx, p.eyebrow, 'eyebrow') +
          (p.title ? '<h2 class="sb-h sb-h-lg"' + ed(ctx, 'title') + '>' + p.title + '</h2>' : '') +
          (p.subtitle ? '<p class="sb-sub"' + ed(ctx, 'subtitle', true) + '>' + esc(p.subtitle) + '</p>' : '') +
          '</div>'
        : '') +
      '<div class="sb-features v-' +
      p.variant +
      '" style="--fc:' +
      p.columns +
      '">' +
      p.items
        .map(
          (it, i) =>
            '<div class="sb-feature">' +
            (p.variant === 'numbered'
              ? '<span class="sb-mono sb-accent">' + String(i + 1).padStart(2, '0') + '</span>'
              : '<span class="sb-il-ic">' + IC(it.icon) + '</span>') +
            '<h3 class="sb-h3"' +
            ed(ctx, 'items.' + i + '.title', true) +
            '>' +
            esc(it.title) +
            '</h3><p class="sb-muted"' +
            ed(ctx, 'items.' + i + '.text', true) +
            '>' +
            esc(it.text) +
            '</p></div>'
        )
        .join('') +
      '</div>'
  });
  const wall = (ctx, r, i, p) =>
    '<article class="sb-card sb-li"><header><span class="sb-avatar" style="background-image:url(' +
    esc(r.avatar) +
    ')"></span><div><b>' +
    esc(r.name) +
    '</b><small>' +
    esc(r.role) +
    '</small><small>' +
    esc(r.age) +
    ' · Edited</small></div><span class="sb-li-brand"><em>Linked</em><i>in</i></span></header><p>' +
    esc(r.text) +
    ' <span class="sb-muted">…more</span></p><div class="sb-li-doc"><div class="sb-li-docbar">' +
    esc(r.doc) +
    '</div><div class="sb-cert"><div class="sb-cert-side"><b>Up</b>trail</div><div class="sb-cert-main"><strong>CERTIFICATE</strong><strong>OF EXCELLENCE</strong><small>THIS IS TO CERTIFY THAT</small><i>' +
    esc(r.name.toUpperCase()) +
    '</i><span></span><span></span></div></div></div><footer><span>' +
    IC('heart') +
    r.likes +
    '</span><span>' +
    r.comments +
    ' comments</span></footer><div class="sb-li-actions"><span>Like</span><span>Comment</span><span>Share</span></div></article>';
  reg({
    type: 'testimonials',
    label: 'Testimonials',
    icon: 'quote',
    category: 'Marketing',
    level: 'both',
    defaults: {
      variant: 'quotes',
      source: 'manual',
      limit: 3,
      items: [
        {
          id: bid(),
          name: 'Chloe Barnes',
          role: 'Junior Data Analyst, Northgate',
          text: 'The live clinics were the difference. I had two offers within a month of finishing.',
          avatar: SITE.data.reviews[5].avatar
        },
        {
          id: bid(),
          name: 'Femi Adeyemi',
          role: 'Business Analyst, Siemens',
          text: 'My mentor reviewed my CV three times. The capstone became my interview story.',
          avatar: SITE.data.reviews[1].avatar
        },
        {
          id: bid(),
          name: 'Marta Kowalczyk',
          role: 'Marketing Executive, ASDA',
          text: 'Practical, honest and well paced for someone working full time.',
          avatar: SITE.data.reviews[4].avatar
        }
      ]
    },
    fields: [
      {
        key: 'variant',
        label: 'Style',
        type: 'select',
        options: [
          ['quotes', 'Quote cards'],
          ['linkedin', 'Social post wall'],
          ['single', 'Single large quote']
        ]
      },
      {
        key: 'source',
        label: 'Source',
        type: 'seg',
        options: [
          ['reviews', 'Platform reviews'],
          ['manual', 'Manual']
        ]
      },
      { key: 'limit', label: 'Max items', type: 'range', min: 1, max: 9, step: 1, show: (p) => p.source === 'reviews' },
      {
        key: 'items',
        label: 'Testimonials',
        type: 'repeater',
        show: (p) => p.source === 'manual',
        item: {
          label: (i) => i.name,
          fields: [
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'role', label: 'Role', type: 'text' },
            { key: 'text', label: 'Quote', type: 'textarea' },
            { key: 'avatar', label: 'Photo', type: 'image' }
          ],
          blank: () => ({
            id: bid(),
            name: 'Learner name',
            role: 'Role, Company',
            text: 'What changed for them.',
            avatar: ''
          })
        }
      }
    ],
    render: (p, ctx) => {
      const list = p.source === 'reviews' ? SITE.data.reviews.slice(0, p.limit) : p.items;
      if (p.variant === 'linkedin')
        return '<div class="sb-grid sb-grid-3 sb-wall">' + list.map((r, i) => wall(ctx, r, i, p)).join('') + '</div>';
      if (p.variant === 'single') {
        const r = list[0];
        return (
          '<figure class="sb-quote-single"><blockquote' +
          ed(ctx, 'items.0.text', true) +
          '>“' +
          esc(r.text) +
          '”</blockquote><figcaption><span class="sb-avatar" style="background-image:url(' +
          esc(r.avatar) +
          ')"></span><b>' +
          esc(r.name) +
          '</b><span class="sb-muted">' +
          esc(r.role) +
          '</span></figcaption></figure>'
        );
      }
      return (
        '<div class="sb-grid sb-grid-3">' +
        list
          .map(
            (r, i) =>
              '<figure class="sb-card sb-quote"><div class="sb-quote-ic">' +
              IC('quote') +
              '</div><blockquote' +
              (p.source === 'manual' ? ed(ctx, 'items.' + i + '.text', true) : '') +
              '>' +
              esc(r.text) +
              '</blockquote><figcaption><span class="sb-avatar" style="background-image:url(' +
              esc(r.avatar) +
              ')"></span><div><b>' +
              esc(r.name) +
              '</b><small class="sb-muted">' +
              esc(r.role) +
              '</small></div></figcaption></figure>'
          )
          .join('') +
        '</div>'
      );
    }
  });
  reg({
    type: 'faq',
    label: 'FAQ accordion',
    icon: 'help',
    category: 'Marketing',
    level: 'both',
    defaults: {
      eyebrow: 'FAQs',
      title: 'Frequently asked questions',
      subtitle: '',
      layout: 'stack',
      allowMultiple: false,
      items: [
        {
          id: bid(),
          q: 'Who is this for?',
          a: 'Graduates, career switchers and anyone who wants a structured route into the field.'
        },
        { id: bid(), q: 'How long does it take?', a: 'Most learners spend 8 to 10 hours a week for 12 weeks.' }
      ]
    },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { key: 'title', label: 'Heading', type: 'html' },
      { key: 'subtitle', label: 'Subtitle', type: 'textarea' },
      {
        key: 'layout',
        label: 'Layout',
        type: 'seg',
        options: [
          ['stack', 'Stacked'],
          ['split', 'Split']
        ]
      },
      { key: 'allowMultiple', label: 'Allow several open at once', type: 'toggle' },
      {
        key: 'items',
        label: 'Questions',
        type: 'repeater',
        item: {
          label: (i) => i.q,
          fields: [
            { key: 'q', label: 'Question', type: 'text' },
            { key: 'a', label: 'Answer', type: 'textarea' }
          ],
          blank: () => ({ id: bid(), q: 'New question?', a: 'Answer in a sentence or two.' })
        }
      }
    ],
    render: (p, ctx) => {
      const head =
        '<div class="sb-heading al-left">' +
        eyebrow(ctx, p.eyebrow, 'eyebrow') +
        '<h2 class="sb-h sb-h-lg"' +
        ed(ctx, 'title') +
        '>' +
        p.title +
        '</h2>' +
        (p.subtitle ? '<p class="sb-sub"' + ed(ctx, 'subtitle', true) + '>' + esc(p.subtitle) + '</p>' : '') +
        '</div>';
      const list =
        '<div class="sb-faq" data-multi="' +
        (p.allowMultiple ? 1 : 0) +
        '">' +
        p.items
          .map(
            (it, i) =>
              '<div class="sb-faq-item' +
              (ctx.editor || i === 0 ? ' open' : '') +
              '"><button class="sb-faq-q" aria-expanded="' +
              (ctx.editor || i === 0) +
              '"><span' +
              ed(ctx, 'items.' + i + '.q', true) +
              '>' +
              esc(it.q) +
              '</span>' +
              IC('plus') +
              '</button><div class="sb-faq-a"><p class="sb-muted"' +
              ed(ctx, 'items.' + i + '.a', true) +
              '>' +
              esc(it.a) +
              '</p></div></div>'
          )
          .join('') +
        '</div>';
      return p.layout === 'split'
        ? '<div class="sb-split">' + head + list + '</div>'
        : head + '<div class="sb-mt">' + list + '</div>';
    }
  });
  reg({
    type: 'cta',
    label: 'CTA band',
    icon: 'rocket',
    category: 'Marketing',
    level: 'section',
    styleDefaults: { bg: 'accent' },
    defaults: {
      title: 'Start your journey today.',
      text: 'Book a free consultation or apply to the next cohort.',
      buttons: [{ id: bid(), label: 'View programmes', link: L.page('programmes'), variant: 'light', icon: '' }],
      pixels: false,
      align: 'center',
      tone: 'accent'
    },
    fields: [
      { key: 'title', label: 'Headline', type: 'html' },
      { key: 'text', label: 'Text', type: 'textarea' },
      BTN_FIELD,
      alignSeg,
      { key: 'pixels', label: 'Pixel-grid art', type: 'toggle' }
    ],
    render: (p, ctx) =>
      '<div class="sb-cta al-' +
      p.align +
      '">' +
      (p.pixels ? pixels(34, 9, 5, 'sb-pixels-bg') : '') +
      '<h2 class="sb-h sb-h-xl"' +
      ed(ctx, 'title') +
      '>' +
      p.title +
      '</h2><p class="sb-lead"' +
      ed(ctx, 'text', true) +
      '>' +
      esc(p.text) +
      '</p>' +
      buttons(ctx, p.buttons, 'buttons', p.align) +
      '</div>'
  });
  reg({
    type: 'pricing',
    label: 'Pricing table',
    icon: 'dollar',
    category: 'Marketing',
    level: 'both',
    defaults: {
      eyebrow: 'Pricing',
      title: 'Simple, honest pricing',
      subtitle: '',
      plans: [
        {
          id: bid(),
          name: 'Starter',
          price: '£49',
          period: 'per month',
          highlight: false,
          features: ['One course', 'Community access'],
          cta: 'Choose Starter'
        },
        {
          id: bid(),
          name: 'Pro',
          price: '£99',
          period: 'per month',
          highlight: true,
          features: ['Unlimited courses', 'Live sessions', 'Certificates'],
          cta: 'Choose Pro'
        }
      ]
    },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { key: 'title', label: 'Heading', type: 'html' },
      { key: 'subtitle', label: 'Subtitle', type: 'textarea' },
      {
        key: 'plans',
        label: 'Plans',
        type: 'repeater',
        item: {
          label: (i) => i.name + ' · ' + i.price,
          fields: [
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'price', label: 'Price', type: 'text' },
            { key: 'period', label: 'Period', type: 'text' },
            { key: 'highlight', label: 'Highlight', type: 'toggle' },
            { key: 'features', label: 'Features', type: 'chips' },
            { key: 'cta', label: 'Button', type: 'text' }
          ],
          blank: () => ({
            id: bid(),
            name: 'New plan',
            price: '£0',
            period: 'per month',
            highlight: false,
            features: ['Feature one'],
            cta: 'Choose plan'
          })
        }
      }
    ],
    render: (p, ctx) =>
      '<div class="sb-heading al-left sb-mb">' +
      eyebrow(ctx, p.eyebrow, 'eyebrow') +
      '<h2 class="sb-h sb-h-lg"' +
      ed(ctx, 'title') +
      '>' +
      p.title +
      '</h2>' +
      (p.subtitle ? '<p class="sb-sub"' + ed(ctx, 'subtitle', true) + '>' + esc(p.subtitle) + '</p>' : '') +
      '</div><div class="sb-grid sb-grid-3 sb-pricing" style="--gc:' +
      p.plans.length +
      '">' +
      p.plans
        .map(
          (pl, i) =>
            '<div class="sb-card sb-plan' +
            (pl.highlight ? ' is-hl' : '') +
            '"><span class="sb-mono sb-accent">' +
            esc(pl.name) +
            (pl.highlight ? ' · Most popular' : '') +
            '</span><div class="sb-price"><b>' +
            esc(pl.price) +
            '</b><span class="sb-muted">' +
            esc(pl.period) +
            '</span></div><ul>' +
            pl.features.map((f) => '<li>' + IC('check') + esc(f) + '</li>').join('') +
            '</ul><a class="sb-btn sb-btn-' +
            (pl.highlight ? 'accent' : 'secondary') +
            '" href="#">' +
            esc(pl.cta) +
            '</a></div>'
        )
        .join('') +
      '</div>'
  });
  const personCard = (ctx, x, i, base) =>
    '<div class="sb-card sb-person"><div class="sb-person-img">' +
    photo(x.avatar, x.name) +
    '</div><div class="sb-person-b"><h3 class="sb-h3"' +
    (base ? ed(ctx, base + '.' + i + '.name', true) : '') +
    '>' +
    esc(x.name) +
    '</h3><span class="sb-mono sb-accent">' +
    esc(x.role) +
    (x.company ? ' · ' + esc(x.company) : '') +
    '</span><p class="sb-muted">' +
    esc(x.bio) +
    '</p></div></div>';
  reg({
    type: 'team',
    label: 'Team / mentors',
    icon: 'users',
    category: 'Marketing',
    level: 'both',
    defaults: {
      eyebrow: 'Team',
      title: 'Meet the people behind it',
      items: [
        {
          id: bid(),
          name: 'Priya Nair',
          role: 'Lead mentor',
          avatar: SITE.data.instructors[0].avatar,
          bio: 'Nine years in analytics.'
        },
        {
          id: bid(),
          name: 'Daniel Whitfield',
          role: 'Programme director',
          avatar: SITE.data.instructors[1].avatar,
          bio: 'Runs every cohort.'
        },
        {
          id: bid(),
          name: 'Amara Okafor',
          role: 'Head of careers',
          avatar: SITE.data.instructors[2].avatar,
          bio: 'Hiring partner lead.'
        }
      ]
    },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { key: 'title', label: 'Heading', type: 'html' },
      {
        key: 'items',
        label: 'People',
        type: 'repeater',
        item: {
          label: (i) => i.name,
          fields: [
            { key: 'name', label: 'Name', type: 'text' },
            { key: 'role', label: 'Role', type: 'text' },
            { key: 'avatar', label: 'Photo', type: 'image' },
            { key: 'bio', label: 'Bio', type: 'textarea' }
          ],
          blank: () => ({ id: bid(), name: 'New person', role: 'Role', avatar: '', bio: 'One-line bio.' })
        }
      }
    ],
    render: (p, ctx) =>
      '<div class="sb-heading al-left sb-mb">' +
      eyebrow(ctx, p.eyebrow, 'eyebrow') +
      '<h2 class="sb-h sb-h-lg"' +
      ed(ctx, 'title') +
      '>' +
      p.title +
      '</h2></div><div class="sb-grid sb-grid-3">' +
      p.items.map((x, i) => personCard(ctx, x, i, 'items')).join('') +
      '</div>'
  });
  reg({
    type: 'form',
    label: 'Form (lead capture)',
    icon: 'clipboard',
    category: 'Marketing',
    level: 'both',
    styleDefaults: { width: 'narrow' },
    defaults: {
      title: 'Get in touch',
      text: 'Leave your details and we will reply within a working day.',
      fields: [
        { id: bid(), type: 'text', label: 'Full name', required: true },
        { id: bid(), type: 'email', label: 'Email', required: true },
        { id: bid(), type: 'textarea', label: 'Message', required: false }
      ],
      submit: 'Send',
      success: 'Thanks! We will be in touch shortly.',
      notify: 'hello@uptrail.co.uk'
    },
    fields: [
      { key: 'title', label: 'Heading', type: 'text' },
      { key: 'text', label: 'Text', type: 'textarea' },
      {
        key: 'fields',
        label: 'Fields',
        type: 'repeater',
        item: {
          label: (i) => i.label + (i.required ? ' *' : ''),
          fields: [
            { key: 'label', label: 'Label', type: 'text' },
            {
              key: 'type',
              label: 'Type',
              type: 'select',
              options: [
                ['text', 'Short text'],
                ['email', 'Email'],
                ['tel', 'Phone'],
                ['textarea', 'Long text'],
                ['select', 'Dropdown']
              ]
            },
            { key: 'required', label: 'Required', type: 'toggle' },
            { key: 'options', label: 'Options (comma separated)', type: 'text', show: (i) => i.type === 'select' }
          ],
          blank: () => ({ id: bid(), type: 'text', label: 'New field', required: false })
        }
      },
      { key: 'submit', label: 'Button label', type: 'text' },
      { key: 'success', label: 'Success message', type: 'textarea' },
      { key: 'notify', label: 'Notify email', type: 'text', hint: 'Submissions also land in Site → Forms.' }
    ],
    render: (p, ctx) =>
      '<form class="sb-form' +
      (p.bare ? ' is-bare' : '') +
      '" data-success="' +
      esc(p.success) +
      '" onsubmit="return false">' +
      (p.title ? '<h3 class="sb-h sb-h-md"' + ed(ctx, 'title', true) + '>' + esc(p.title) + '</h3>' : '') +
      (p.text ? '<p class="sb-muted"' + ed(ctx, 'text', true) + '>' + esc(p.text) + '</p>' : '') +
      '<div class="sb-form-fields">' +
      p.fields
        .map(
          (f) =>
            '<label class="sb-field"><span>' +
            esc(f.label) +
            (f.required ? ' <i>*</i>' : '') +
            '</span>' +
            (f.type === 'textarea'
              ? '<textarea rows="3"></textarea>'
              : f.type === 'select'
                ? '<select>' +
                  (f.options || '')
                    .split(',')
                    .map((o) => '<option>' + esc(o.trim()) + '</option>')
                    .join('') +
                  '</select>'
                : '<input type="' + f.type + '"' + (f.required ? ' required' : '') + '>') +
            '</label>'
        )
        .join('') +
      '</div><button class="sb-btn sb-btn-accent" type="submit">' +
      esc(p.submit) +
      '</button><p class="sb-form-ok" hidden>' +
      IC('check-circle') +
      esc(p.success) +
      '</p></form>'
  });
  reg({
    type: 'embed',
    label: 'Embed / HTML',
    icon: 'code',
    category: 'Marketing',
    level: 'both',
    defaults: {
      html: '<div style="font:600 15px Inter,sans-serif;padding:28px;text-align:center;background:#f1f5fd;border:1px dashed #94a3b8;color:#0f172a">Calendly booking widget would load here</div>',
      height: 140
    },
    fields: [
      {
        key: 'html',
        label: 'HTML / embed code',
        type: 'code',
        hint: 'Runs in a sandboxed iframe (no access to the page or session).'
      },
      { key: 'height', label: 'Height (px)', type: 'number' }
    ],
    render: (p) =>
      '<iframe class="sb-embed" sandbox="allow-scripts" title="Embedded content" style="height:' +
      p.height +
      'px" srcdoc="' +
      esc(p.html) +
      '"></iframe>'
  });

  /* ---------- academy data ---------- */
  const SHOW_COURSE = [
    ['image', 'Image'],
    ['category', 'Category'],
    ['duration', 'Duration'],
    ['description', 'Description'],
    ['skills', 'Skill chips'],
    ['level', 'Level'],
    ['price', 'Price'],
    ['rating', 'Rating']
  ];
  const SHOW_POST = [
    ['cover', 'Cover'],
    ['excerpt', 'Excerpt'],
    ['readTime', 'Read time'],
    ['author', 'Author'],
    ['date', 'Date']
  ];
  reg({
    type: 'coursegrid',
    label: 'Course grid',
    icon: 'grid',
    category: 'Academy data',
    level: 'both',
    defaults: {
      source: 'all',
      tag: '',
      ids: [],
      sort: 'featured',
      limit: 6,
      layout: 'grid',
      cta: 'Explore',
      show: {
        image: true,
        category: true,
        duration: true,
        description: true,
        skills: false,
        level: true,
        price: false,
        rating: false
      }
    },
    responsiveCols: { d: 3, t: 2, m: 1 },
    fields: [
      { key: 'source', type: 'datasource', kind: 'courses' },
      {
        key: 'layout',
        label: 'Layout',
        type: 'seg',
        options: [
          ['grid', 'Grid'],
          ['list', 'List']
        ]
      },
      { key: 'cta', label: 'Card link text', type: 'text' },
      SHOW(SHOW_COURSE)
    ],
    render: (p, ctx, node) => {
      const l = courseList(p);
      return l.length
        ? '<div class="sb-grid sb-cgrid' +
            (p.layout === 'list' ? ' is-list' : '') +
            '">' +
            l.map((c) => courseCard(ctx, c, p, p.layout)).join('') +
            '</div>'
        : '<div class="sb-nodata">' + IC('book') + 'No published courses match this source.</div>';
    }
  });
  reg({
    type: 'coursecarousel',
    label: 'Course carousel',
    icon: 'arrow-right',
    category: 'Academy data',
    level: 'both',
    defaults: {
      source: 'featured',
      tag: '',
      ids: [],
      sort: 'featured',
      limit: 5,
      cta: 'Explore',
      show: {
        image: true,
        category: true,
        duration: true,
        description: false,
        skills: false,
        level: true,
        price: true,
        rating: true
      }
    },
    fields: [
      { key: 'source', type: 'datasource', kind: 'courses' },
      { key: 'cta', label: 'Card link text', type: 'text' },
      SHOW(SHOW_COURSE)
    ],
    render: (p, ctx) =>
      '<div class="sb-carousel"><div class="sb-carousel-ctl"><button aria-label="Previous">' +
      IC('chevron-left') +
      '</button><button aria-label="Next">' +
      IC('chevron-right') +
      '</button></div><div class="sb-carousel-track">' +
      courseList(Object.assign({}, p, { limit: p.limit }))
        .map((c) => courseCard(ctx, c, p))
        .join('') +
      '</div></div>'
  });
  reg({
    type: 'featuredcourse',
    label: 'Featured course',
    icon: 'star',
    category: 'Academy data',
    level: 'both',
    defaults: { course: 'c2', label: 'Featured programme' },
    fields: [
      { key: 'course', label: 'Course', type: 'select', options: () => SITE.data.courses.map((c) => [c.id, c.title]) },
      { key: 'label', label: 'Label', type: 'text' }
    ],
    render: (p, ctx) => {
      const c = SITE.data.courses.find((x) => x.id === p.course) || SITE.data.courses[0];
      return (
        '<div class="sb-card sb-featuredcourse"><div class="sb-fc-img">' +
        photo(c.image, c.title) +
        '</div><div class="sb-fc-body"><span class="sb-mono sb-accent"' +
        ed(ctx, 'label', true) +
        '>' +
        esc(p.label) +
        '</span><h3 class="sb-h sb-h-md">' +
        esc(c.title) +
        '</h3><p class="sb-muted">' +
        esc(c.desc) +
        '</p><div class="sb-chips">' +
        c.skills
          .slice(0, 4)
          .map((k) => '<span class="sb-chip">' + esc(k) + '</span>')
          .join('') +
        '</div><div class="sb-fc-foot"><span class="sb-meta">' +
        IC('clock') +
        esc(c.duration) +
        '</span>' +
        stars(c.rating) +
        '<a class="sb-btn sb-btn-accent" href="#">View programme' +
        IC('arrow-right') +
        '</a></div></div></div>'
      );
    }
  });
  reg({
    type: 'paths',
    label: 'Learning paths',
    icon: 'route',
    category: 'Academy data',
    level: 'both',
    defaults: { eyebrow: 'Learning paths', title: 'Follow a guided route', limit: 3 },
    responsiveCols: { d: 3, t: 2, m: 1 },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { key: 'title', label: 'Heading', type: 'html' },
      { key: 'limit', label: 'Paths to show', type: 'range', min: 1, max: 3, step: 1 }
    ],
    render: (p, ctx) =>
      '<div class="sb-heading al-left sb-mb">' +
      eyebrow(ctx, p.eyebrow, 'eyebrow') +
      '<h2 class="sb-h sb-h-lg"' +
      ed(ctx, 'title') +
      '>' +
      p.title +
      '</h2></div><div class="sb-grid">' +
      SITE.data.paths
        .slice(0, p.limit)
        .map(
          (x) =>
            '<div class="sb-card sb-path"><span class="sb-il-ic">' +
            IC('route') +
            '</span><h3 class="sb-h3">' +
            esc(x.title) +
            '</h3><p class="sb-muted">' +
            esc(x.desc) +
            '</p><div class="sb-path-steps">' +
            Array.from({ length: x.courses }, (_, i) => '<i></i>').join('<b></b>') +
            '</div><div class="sb-course-foot"><span class="sb-meta">' +
            x.courses +
            ' courses · ' +
            esc(x.duration) +
            '</span><span class="sb-link">View path' +
            IC('arrow-up-right') +
            '</span></div></div>'
        )
        .join('') +
      '</div>'
  });
  reg({
    type: 'categories',
    label: 'Course categories',
    icon: 'tag',
    category: 'Academy data',
    level: 'both',
    defaults: { source: 'tags', layout: 'pills', showCounts: true },
    fields: [
      {
        key: 'layout',
        label: 'Layout',
        type: 'seg',
        options: [
          ['pills', 'Pills'],
          ['cards', 'Cards']
        ]
      },
      { key: 'showCounts', label: 'Show course counts', type: 'toggle' },
      { key: 'hint', type: 'note', text: 'Categories are your course tags. Manage them in Courses → Tags.' }
    ],
    render: (p) =>
      '<div class="sb-cats v-' +
      p.layout +
      '"><span class="sb-cat is-on">All</span>' +
      SITE.data.categories
        .map(
          (c) =>
            '<span class="sb-cat">' +
            (p.layout === 'cards' ? IC(c.icon) : '') +
            esc(c.name) +
            (p.showCounts ? '<em>' + c.count + '</em>' : '') +
            '</span>'
        )
        .join('') +
      '</div>'
  });
  reg({
    type: 'postsgrid',
    label: 'Blog posts',
    icon: 'newspaper',
    category: 'Academy data',
    level: 'both',
    defaults: {
      source: 'latest',
      tag: '',
      ids: [],
      sort: 'newest',
      limit: 3,
      layout: 'cards',
      show: { cover: true, excerpt: true, readTime: true, author: false, date: false }
    },
    responsiveCols: { d: 3, t: 2, m: 1 },
    fields: [
      { key: 'source', type: 'datasource', kind: 'posts' },
      {
        key: 'layout',
        label: 'Layout',
        type: 'seg',
        options: [
          ['cards', 'Cards'],
          ['joined', 'Joined'],
          ['list', 'List']
        ]
      },
      SHOW(SHOW_POST)
    ],
    render: (p, ctx) => {
      const q = Object.assign({}, p, { sort: p.source === 'latest' ? 'none' : p.sort });
      const l = postList(q);
      const s = p.show || {};
      return (
        '<div class="sb-grid sb-posts v-' +
        p.layout +
        '">' +
        l
          .map(
            (x) =>
              '<a class="sb-card sb-post" href="' +
              (ctx.mode === 'editor' ? '#' : 'public-home.html?page=blog') +
              '">' +
              (s.cover !== false ? '<div class="sb-post-img">' + photo(x.cover, x.title) + '</div>' : '') +
              '<div class="sb-post-b"><h3 class="sb-h3">' +
              esc(x.title) +
              '</h3>' +
              (s.excerpt ? '<p class="sb-muted">' + esc(x.excerpt) + '</p>' : '') +
              '<div class="sb-post-meta sb-meta">' +
              [
                s.readTime ? x.readTime + ' min read' : '',
                s.author ? esc(x.author) : '',
                s.date
                  ? new Date(x.date).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })
                  : ''
              ]
                .filter(Boolean)
                .join(' · ') +
              '</div></div></a>'
          )
          .join('') +
        '</div>'
      );
    }
  });
  reg({
    type: 'reviews',
    label: 'Course reviews',
    icon: 'star',
    category: 'Academy data',
    level: 'both',
    defaults: { course: 'all', limit: 3, layout: 'cards', title: 'What learners say' },
    fields: [
      { key: 'title', label: 'Heading', type: 'text' },
      {
        key: 'course',
        label: 'Course',
        type: 'select',
        options: () =>
          [
            ['all', 'All courses'],
            ['bound', 'Current course (template)']
          ].concat(SITE.data.courses.map((c) => [c.id, c.title]))
      },
      { key: 'limit', label: 'Reviews to show', type: 'range', min: 1, max: 6, step: 1 }
    ],
    render: (p, ctx) => {
      const l = SITE.data.reviews
        .filter((r) => p.course === 'all' || p.course === 'bound' || r.course === p.course)
        .slice(0, p.limit);
      return (
        '<div class="sb-reviews-head"><h3 class="sb-h sb-h-md"' +
        ed(ctx, 'title', true) +
        '>' +
        esc(p.title) +
        '</h3><span class="sb-rating-big">' +
        stars(4.9) +
        '<span class="sb-muted">538 reviews</span></span></div><div class="sb-grid sb-grid-3">' +
        l
          .map(
            (r) =>
              '<figure class="sb-card sb-quote"><div class="sb-stars-row">' +
              IC('star') +
              IC('star') +
              IC('star') +
              IC('star') +
              IC('star') +
              '</div><blockquote>' +
              esc(r.text) +
              '</blockquote><figcaption><span class="sb-avatar" style="background-image:url(' +
              esc(r.avatar) +
              ')"></span><div><b>' +
              esc(r.name) +
              '</b><small class="sb-muted">' +
              esc(r.role) +
              '</small></div></figcaption></figure>'
          )
          .join('') +
        '</div>'
      );
    }
  });
  reg({
    type: 'instructors',
    label: 'Instructor cards',
    icon: 'users',
    category: 'Academy data',
    level: 'both',
    defaults: {
      source: 'all',
      ids: [],
      limit: 3,
      layout: 'cards',
      title: 'Learn from working professionals',
      eyebrow: 'Mentors'
    },
    fields: [
      { key: 'eyebrow', label: 'Eyebrow', type: 'text' },
      { key: 'title', label: 'Heading', type: 'html' },
      { key: 'limit', label: 'Instructors to show', type: 'range', min: 1, max: 4, step: 1 },
      { key: 'hint', type: 'note', text: 'Pulled from Instructors in your academy. Edit bios there.' }
    ],
    render: (p, ctx) =>
      '<div class="sb-heading al-left sb-mb">' +
      eyebrow(ctx, p.eyebrow, 'eyebrow') +
      '<h2 class="sb-h sb-h-lg"' +
      ed(ctx, 'title') +
      '>' +
      p.title +
      '</h2></div><div class="sb-grid sb-grid-3">' +
      SITE.data.instructors
        .slice(0, p.limit)
        .map((x, i) => personCard(ctx, x, i))
        .join('') +
      '</div>'
  });
  reg({
    type: 'livestats',
    label: 'Live stats',
    icon: 'activity',
    category: 'Academy data',
    level: 'both',
    defaults: { layout: 'row', metrics: ['learners', 'courses', 'certificates', 'rating'] },
    fields: [
      {
        key: 'layout',
        label: 'Layout',
        type: 'seg',
        options: [
          ['row', 'Row'],
          ['cards', 'Cards']
        ]
      },
      {
        key: 'metrics',
        label: 'Metrics',
        type: 'multi',
        options: [
          ['learners', 'Active learners'],
          ['courses', 'Published courses'],
          ['certificates', 'Certificates issued'],
          ['rating', 'Average rating']
        ]
      },
      { key: 'hint', type: 'note', text: 'Numbers update from your academy automatically.' }
    ],
    render: (p) => {
      const V = {
        learners: ['3,812', 'active learners'],
        courses: [String(SITE.data.courses.filter((c) => c.status === 'published').length), 'published courses'],
        certificates: ['1,204', 'certificates issued'],
        rating: ['4.8', 'average course rating']
      };
      return (
        '<div class="sb-stats l-' +
        p.layout +
        '" style="--sn:' +
        p.metrics.length +
        '">' +
        p.metrics
          .map(
            (m) =>
              '<div class="sb-stat"><b class="sb-stat-v">' +
              V[m][0] +
              '</b><span class="sb-muted">' +
              V[m][1] +
              '</span></div>'
          )
          .join('') +
        '</div>'
      );
    }
  });

  /* ---------- course page template (bound) ---------- */
  const boundCourse = (ctx) => {
    const c = (ctx && ctx.course) || SITE.data.courses[1];
    return { c, d: SITE.data.courseDetails[c.slug] || SITE.data.courseDetails['business-analysis-bootcamp'] };
  };
  reg({
    type: 'course-header',
    label: 'Course header',
    icon: 'cap',
    category: 'Course template',
    level: 'section',
    defaults: {
      bind: {
        title: 'course.title',
        description: 'course.description',
        image: 'course.image',
        price: 'course.price',
        cta: 'Apply for the next cohort'
      },
      showBreadcrumb: true,
      showFacts: true
    },
    fields: [
      { key: 'bind.title', label: 'Title', type: 'bind' },
      { key: 'bind.description', label: 'Description', type: 'bind' },
      { key: 'bind.image', label: 'Cover image', type: 'bind' },
      { key: 'bind.price', label: 'Price', type: 'bind' },
      { key: 'bind.cta', label: 'Button label', type: 'text' },
      { key: 'showBreadcrumb', label: 'Breadcrumb', type: 'toggle' },
      { key: 'showFacts', label: 'Fact chips (duration, level, rating)', type: 'toggle' }
    ],
    render: (p, ctx) => {
      const { c, d } = boundCourse(ctx);
      return (
        '<div class="sb-ch">' +
        (p.showBreadcrumb ? '<div class="sb-crumbs sb-mono">Home / Bootcamps / ' + esc(c.title) + '</div>' : '') +
        '<div class="sb-ch-grid"><div><span class="sb-bound" data-bind="course.category">' +
        eyebrow(ctx, c.category + ' · ' + c.tag, 'x', '') +
        '</span><h1 class="sb-h sb-h-2xl sb-bound" data-bind="' +
        esc(p.bind.title) +
        '">' +
        esc(c.title) +
        '</h1><p class="sb-lead sb-bound" data-bind="' +
        esc(p.bind.description) +
        '">' +
        esc(d.fullDescription) +
        '</p>' +
        (p.showFacts
          ? '<div class="sb-facts"><span>' +
            IC('clock') +
            esc(c.duration) +
            '</span><span>' +
            IC('user') +
            esc(c.level) +
            '</span><span>' +
            IC('calendar') +
            esc(d.nextCohort) +
            '</span>' +
            stars(c.rating) +
            '</div>'
          : '') +
        '<div class="sb-btns"><a class="sb-btn sb-btn-accent" href="#">' +
        esc(p.bind.cta) +
        IC('arrow-right') +
        '</a><a class="sb-btn sb-btn-secondary" href="#">Download syllabus</a></div></div><div class="sb-ch-img sb-bound" data-bind="' +
        esc(p.bind.image) +
        '">' +
        photo(c.image, c.title) +
        '</div></div></div>'
      );
    }
  });
  reg({
    type: 'course-curriculum',
    label: 'Curriculum',
    icon: 'list',
    category: 'Course template',
    level: 'content',
    defaults: { bind: { modules: 'course.curriculum' }, expandFirst: true },
    fields: [
      { key: 'bind.modules', label: 'Modules', type: 'bind' },
      { key: 'expandFirst', label: 'Expand first module', type: 'toggle' }
    ],
    render: (p, ctx) => {
      const { d } = boundCourse(ctx);
      return (
        '<div class="sb-faq sb-curr sb-bound" data-bind="' +
        esc(p.bind.modules) +
        '" data-multi="1">' +
        d.curriculum
          .map(
            (m, i) =>
              '<div class="sb-faq-item' +
              (i === 0 && p.expandFirst ? ' open' : '') +
              '"><button class="sb-faq-q"><span><b>' +
              esc(m.title) +
              '</b><small class="sb-muted">' +
              esc(m.weeks) +
              ' · ' +
              m.lessons.length +
              ' lessons</small></span>' +
              IC('plus') +
              '</button><div class="sb-faq-a"><ul class="sb-lessons">' +
              m.lessons.map((l) => '<li>' + IC('play') + esc(l) + '</li>').join('') +
              '</ul></div></div>'
          )
          .join('') +
        '</div>'
      );
    }
  });
  reg({
    type: 'course-pricing',
    label: 'Pricing & enrol',
    icon: 'dollar',
    category: 'Course template',
    level: 'content',
    defaults: {
      bind: { price: 'course.price', cohort: 'course.nextCohort' },
      cta: 'Apply for the next cohort',
      showGuarantee: true
    },
    fields: [
      { key: 'bind.price', label: 'Price', type: 'bind' },
      { key: 'bind.cohort', label: 'Next cohort', type: 'bind' },
      { key: 'cta', label: 'Button label', type: 'text' },
      { key: 'showGuarantee', label: 'Show guarantee line', type: 'toggle' }
    ],
    render: (p, ctx) => {
      const { c, d } = boundCourse(ctx);
      return (
        '<div class="sb-card sb-buy"><span class="sb-mono sb-accent sb-bound" data-bind="' +
        esc(p.bind.cohort) +
        '">' +
        esc(d.nextCohort) +
        '</span><div class="sb-price"><b class="sb-bound" data-bind="' +
        esc(p.bind.price) +
        '">' +
        esc(c.price) +
        '</b><span class="sb-muted">or 3 × ' +
        esc(
          c.price.replace(/[\d,]+/, (m) => Math.round(parseInt(m.replace(',', ''), 10) / 3).toLocaleString('en-GB'))
        ) +
        '</span></div><p class="sb-muted"><b>' +
        d.seats +
        ' seats left</b> in this cohort.</p><a class="sb-btn sb-btn-accent sb-btn-block" href="#"' +
        ed(ctx, 'cta', true) +
        '>' +
        esc(p.cta) +
        '</a>' +
        (p.showGuarantee ? '<p class="sb-meta sb-mt">' + IC('shield') + 'Full refund in the first 14 days</p>' : '') +
        '</div>'
      );
    }
  });
  reg({
    type: 'course-instructor',
    label: 'Course instructor',
    icon: 'user',
    category: 'Course template',
    level: 'content',
    defaults: { bind: { instructor: 'course.instructor' } },
    fields: [{ key: 'bind.instructor', label: 'Instructor', type: 'bind' }],
    render: (p, ctx) => {
      const { d } = boundCourse(ctx);
      const i = SITE.data.instructors.find((x) => x.id === d.instructor) || SITE.data.instructors[0];
      return (
        '<div class="sb-card sb-person is-row sb-bound" data-bind="' +
        esc(p.bind.instructor) +
        '"><div class="sb-person-img">' +
        photo(i.avatar, i.name) +
        '</div><div class="sb-person-b"><span class="sb-mono sb-muted">Your mentor</span><h3 class="sb-h3">' +
        esc(i.name) +
        '</h3><span class="sb-mono sb-accent">' +
        esc(i.role) +
        ' · ' +
        esc(i.company) +
        '</span><p class="sb-muted">' +
        esc(i.bio) +
        '</p></div></div>'
      );
    }
  });

  /* ================================================================ chrome */
  function announce(p, ctx) {
    return (
      '<div class="sb-ann tone-' +
      (p.tone || 'dark') +
      '"><span class="sb-ann-badge"' +
      ed(ctx, 'badge', true) +
      '>' +
      esc(p.badge) +
      '</span><span class="sb-ann-text"' +
      ed(ctx, 'text', true) +
      '>' +
      esc(p.text) +
      '</span><a class="sb-ann-link"' +
      A(p.link, ctx) +
      '>' +
      esc(p.linkLabel) +
      IC('arrow-right') +
      '</a></div>'
    );
  }
  function renderHeader(ctx) {
    const h = SITE.header;
    const dd = (it) =>
      it.type === 'mega'
        ? '<div class="sb-nav-item has-menu"><button class="sb-nav-btn" aria-expanded="false" aria-haspopup="true">' +
          esc(it.label) +
          IC('chevron-down') +
          '</button><div class="sb-mega" role="menu"><div class="sb-mega-cols">' +
          it.groups
            .map(
              (g) =>
                '<div class="sb-mega-col"><a class="sb-mega-h"' +
                A(g.link, ctx) +
                '>' +
                esc(g.title) +
                '</a>' +
                g.items
                  .map(
                    (i) =>
                      '<a class="sb-mega-link"' +
                      A(i.link, ctx) +
                      '><b>' +
                      esc(i.label) +
                      '</b><span>' +
                      esc(i.desc) +
                      '</span></a>'
                  )
                  .join('') +
                '<a class="sb-mega-more"' +
                A(g.more.link, ctx) +
                '>' +
                esc(g.more.label) +
                IC('arrow-right') +
                '</a></div>'
            )
            .join('') +
          '</div><div class="sb-mega-promo"><b>' +
          esc(it.promo.title) +
          '</b><p>' +
          esc(it.promo.text) +
          '</p><a class="sb-btn sb-btn-dark"' +
          A(it.promo.link, ctx) +
          '>' +
          esc(it.promo.button) +
          '</a></div></div></div>'
        : it.type === 'dropdown'
          ? '<div class="sb-nav-item has-menu"><button class="sb-nav-btn" aria-expanded="false" aria-haspopup="true">' +
            esc(it.label) +
            IC('chevron-down') +
            '</button><div class="sb-drop" role="menu">' +
            it.children
              .map(
                (c) =>
                  '<a class="sb-mega-link"' +
                  A(c.link, ctx) +
                  '><b>' +
                  esc(c.label) +
                  '</b><span>' +
                  esc(c.desc) +
                  '</span></a>'
              )
              .join('') +
            '</div></div>'
          : '<a class="sb-nav-item sb-nav-a"' + A(it.link, ctx) + '>' + esc(it.label) + '</a>';
    const logo =
      '<a class="sb-logo-lockup"' +
      A(L.page('home'), ctx) +
      '><span class="sb-logo-mark">' +
      esc(h.logo.mark) +
      '</span><span class="sb-logo-text">' +
      esc(h.logo.text) +
      '</span></a>';
    return (
      (h.announcement.enabled
        ? '<div class="sb-chrome-ann" data-chrome="announcement">' +
          announce(h.announcement, { editor: false, mode: ctx.mode }) +
          '</div>'
        : '') +
      '<header class="sb-header' +
      (h.sticky ? ' is-sticky' : '') +
      '" data-chrome="header"><div class="sb-header-in">' +
      logo +
      '<nav class="sb-nav" aria-label="Main">' +
      h.items.map(dd).join('') +
      '</nav><div class="sb-header-right"><a class="sb-nav-a sb-contact"' +
      A(h.secondary.link, ctx) +
      '>' +
      esc(h.secondary.label) +
      '</a><a class="sb-btn sb-btn-' +
      h.cta.variant +
      ' sb-header-cta"' +
      A(h.cta.link, ctx) +
      '>' +
      esc(h.cta.label) +
      '</a><button class="sb-burger" aria-label="Open menu">' +
      IC('menu') +
      '</button></div></div>' +
      '<div class="sb-mobile-menu" hidden>' +
      h.items
        .map(
          (it) =>
            '<div class="sb-mm-item"><a' +
            A(it.link || L.page('programmes'), ctx) +
            '>' +
            esc(it.label) +
            '</a>' +
            (it.type !== 'link'
              ? '<div class="sb-mm-sub">' +
                (it.type === 'mega' ? it.groups.flatMap((g) => g.items) : it.children)
                  .map((c) => '<a' + A(c.link, ctx) + '>' + esc(c.label) + '</a>')
                  .join('') +
                '</div>'
              : '') +
            '</div>'
        )
        .join('') +
      '<a class="sb-btn sb-btn-' +
      h.cta.variant +
      ' sb-btn-block"' +
      A(h.cta.link, ctx) +
      '>' +
      esc(h.cta.label) +
      '</a></div></header>'
    );
  }
  function renderFooter(ctx) {
    const f = SITE.footer,
      h = SITE.header;
    return (
      '<footer class="sb-footer" data-chrome="footer"><div class="sb-footer-in"><div class="sb-footer-top"><div class="sb-footer-brand"><a class="sb-logo-lockup"' +
      A(L.page('home'), ctx) +
      '><span class="sb-logo-mark">' +
      esc(h.logo.mark) +
      '</span><span class="sb-logo-text">' +
      esc(h.logo.text) +
      '</span></a><p>' +
      esc(f.about) +
      '</p><div class="sb-socials">' +
      f.socials
        .map((s) => '<a href="' + esc(s.url) + '" aria-label="' + esc(s.icon) + '">' + IC(s.icon) + '</a>')
        .join('') +
      '</div></div>' +
      f.columns
        .map(
          (c) =>
            '<div class="sb-footer-col"><h4 class="sb-mono">' +
            esc(c.title) +
            '</h4>' +
            c.links.map((l) => '<a' + A(l.link, ctx) + '>' + esc(l.label) + '</a>').join('') +
            '</div>'
        )
        .join('') +
      '</div><div class="sb-footer-bottom"><span>' +
      esc(f.copyright) +
      '</span><div>' +
      f.bottom.map((l) => '<a' + A(l.link, ctx) + '>' + esc(l.label) + '</a>').join('') +
      '</div></div></div></footer>'
    );
  }
  function renderOverlays(ctx) {
    const f = SITE.footer;
    return (
      (f.floating.chat || f.floating.whatsapp
        ? '<div class="sb-float">' +
          (f.floating.chat
            ? '<a class="sb-float-chat" href="#" aria-label="' +
              esc(f.floating.chatLabel) +
              '">' +
              IC('message') +
              '<span>' +
              esc(f.floating.chatLabel) +
              '</span></a>'
            : '') +
          (f.floating.whatsapp
            ? '<a class="sb-float-wa" href="#" aria-label="WhatsApp">' + IC('whatsapp') + '</a>'
            : '') +
          '</div>'
        : '') +
      (f.cookie.enabled
        ? '<div class="sb-cookie" role="dialog" aria-label="Cookie consent"><b>' +
          esc(f.cookie.title) +
          '</b><p>' +
          esc(f.cookie.text) +
          '</p><div class="sb-cookie-btns"><button class="sb-btn sb-btn-secondary" data-cookie="custom">Customise</button><button class="sb-btn sb-btn-secondary" data-cookie="reject">Reject All</button><button class="sb-btn sb-btn-dark" data-cookie="accept">Accept All</button></div></div>'
        : '')
    );
  }

  /* ================================================================ tree rendering */
  function children(node, ctx, depth) {
    const list = node.children || [];
    if (!list.length)
      return emptyZone(ctx, node, node.type === 'column' ? 'Drop blocks here' : 'Empty section — drop a block');
    return list.map((c) => renderNode(c, ctx, depth)).join('');
  }
  const px = (v) => (v == null ? null : v + 'px');
  function wrapperVars(node, def) {
    const s = Object.assign({}, def.styleDefaults || {}, node.style || {});
    const v = [];
    ['padT:--pt', 'padB:--pb'].forEach((spec) => {
      const [k, name] = spec.split(':');
      const val = s[k];
      if (!val) return;
      if (val.d != null) v.push(name + '-d:' + val.d + 'px');
      if (val.t != null) v.push(name + '-t:' + val.t + 'px');
      if (val.m != null) v.push(name + '-m:' + val.m + 'px');
    });
    const cols = Object.assign({}, def.responsiveCols || {}, s.cols || {});
    if (cols.d) v.push('--cols-d:' + cols.d);
    if (cols.t) v.push('--cols-t:' + cols.t);
    if (cols.m) v.push('--cols-m:' + cols.m);
    return { s, css: v.join(';') };
  }
  function renderNode(node, ctx, depth) {
    const def = R[node.type];
    if (!def) return '';
    const adv = node.adv || {};
    if (node.hidden)
      return ctx.editor && depth === 0
        ? '<div class="sb-hidden-bar" data-nid="' +
            node.id +
            '" data-type="' +
            node.type +
            '" data-hidden="1">' +
            IC('eye-off') +
            'Hidden · ' +
            esc(node.props.name || def.label) +
            '</div>'
        : '';
    const { s, css } = wrapperVars(node, def);
    const hide = (adv.hideD ? ' hide-d' : '') + (adv.hideT ? ' hide-t' : '') + (adv.hideM ? ' hide-m' : '');
    const anim = s.anim && s.anim !== 'none' ? ' sb-anim sb-anim-' + s.anim : '';
    const common =
      ' data-nid="' +
      node.id +
      '" data-type="' +
      node.type +
      '"' +
      (node.locked ? ' data-locked="1"' : '') +
      (adv.anchor ? ' id="' + esc(adv.anchor) + '"' : '') +
      (adv.testid ? ' data-testid="' + esc(adv.testid) + '"' : '');
    const inner = def.render(node.props, ctx, node);
    if (depth === 0) {
      const bg = s.bg || 'none';
      const bgStyle =
        bg === 'image' && s.bgImage
          ? 'background-image:linear-gradient(rgb(8 12 24 / .55),rgb(8 12 24 / .55)),url(' + esc(s.bgImage) + ');'
          : '';
      return (
        '<section class="sb-sec bg-' +
        bg +
        ' w-' +
        (s.width || 'contained') +
        (s.divider === 'top' ? ' div-top' : '') +
        (s.divider === 'bottom' ? ' div-bottom' : '') +
        (adv.cls ? ' ' + esc(adv.cls) : '') +
        hide +
        anim +
        '"' +
        common +
        ' style="' +
        bgStyle +
        (s.align ? 'text-align:' + s.align + ';' : '') +
        css +
        '"><div class="sb-in">' +
        inner +
        '</div></section>'
      );
    }
    return (
      '<div class="sb-blk' +
      (adv.cls ? ' ' + esc(adv.cls) : '') +
      hide +
      anim +
      '"' +
      common +
      ' style="' +
      (s.align ? 'text-align:' + s.align + ';' : '') +
      (s.padT && s.padT.d != null ? 'padding-top:' + s.padT.d + 'px;' : '') +
      (s.padB && s.padB.d != null ? 'padding-bottom:' + s.padB.d + 'px;' : '') +
      css +
      '">' +
      inner +
      '</div>'
    );
  }
  const renderPage = (page, ctx) => page.sections.map((n) => renderNode(n, ctx, 0)).join('');
  function renderSite(page, ctx) {
    return (
      '<div class="sb-site' +
      (ctx.editor ? ' sb-ed' : '') +
      '" style="' +
      themeCss(SITE.theme) +
      '">' +
      renderHeader(ctx) +
      '<main class="sb-main">' +
      renderPage(page, ctx) +
      '</main>' +
      renderFooter(ctx) +
      (ctx.overlays === false ? '' : renderOverlays(ctx)) +
      '</div>'
    );
  }

  /* ================================================================ model helpers */
  function create(type, overrides) {
    const def = R[type];
    const node = { id: uid(), type: type, props: JSON.parse(JSON.stringify(def.defaults || {})) };
    reid(node.props);
    if (def.level === 'container') {
      if (type === 'section') node.children = [];
      if (type === 'columns')
        node.children = Array.from({ length: node.props.cols }, () => ({
          id: uid(),
          type: 'column',
          props: {},
          children: []
        }));
    }
    return Object.assign(node, overrides || {});
  }
  function reid(o) {
    if (Array.isArray(o)) o.forEach(reid);
    else if (o && typeof o === 'object') {
      if ('id' in o && typeof o.id === 'string' && o.id[0] === 'n') o.id = uid();
      Object.values(o).forEach(reid);
    }
  }
  function clone(node) {
    const c = JSON.parse(JSON.stringify(node));
    (function walk(n) {
      n.id = uid();
      reid(n.props);
      (n.children || []).forEach(walk);
    })(c);
    return c;
  }
  function accepts(parentType, childType) {
    const lv = R[childType] && R[childType].level;
    if (parentType === 'root') return true;
    if (parentType === 'section' || parentType === 'column') return lv !== 'section' && childType !== 'column';
    if (parentType === 'columns') return childType === 'column';
    return false;
  }
  function walk(nodes, fn, parent) {
    (nodes || []).forEach((n) => {
      fn(n, parent);
      walk(n.children, fn, n);
    });
  }

  function checks(site) {
    const out = [];
    const check = (page, node, label, link, path) => {
      const st = linkStatus(link);
      if (st === 'broken')
        out.push({
          kind: 'broken-link',
          sev: 'error',
          page: page.id,
          pageTitle: page.title,
          nid: node && node.id,
          text:
            '“' +
            label +
            '” links to a missing ' +
            (link.k === 'url' ? 'URL' : link.k) +
            (link.v ? ' (' + link.v + ')' : '')
        });
      if (st === 'draft')
        out.push({
          kind: 'draft-link',
          sev: 'warn',
          page: page.id,
          pageTitle: page.title,
          nid: node && node.id,
          text: '“' + label + '” links to an unpublished page'
        });
    };
    site.pages.forEach((page) => {
      walk(page.sections, (n) => {
        const p = n.props || {};
        (p.buttons || p.items || []).forEach((b) => {
          if (b && b.link && b.label) check(page, n, b.label, b.link);
        });
        if (n.type === 'hero' && p.image && !p.imageAlt)
          out.push({
            kind: 'alt',
            sev: 'warn',
            page: page.id,
            pageTitle: page.title,
            nid: n.id,
            text: 'Hero image is missing alt text'
          });
        if (n.type === 'image' && p.src && !p.alt)
          out.push({
            kind: 'alt',
            sev: 'warn',
            page: page.id,
            pageTitle: page.title,
            nid: n.id,
            text: 'Image is missing alt text'
          });
      });
      if (!page.seo.description)
        out.push({ kind: 'seo', sev: 'warn', page: page.id, pageTitle: page.title, text: 'SEO description is empty' });
    });
    site.footer.bottom.forEach((l) => {
      const st = linkStatus(l.link);
      if (st === 'draft')
        out.push({
          kind: 'draft-link',
          sev: 'warn',
          page: 'footer',
          pageTitle: 'Footer',
          chrome: 'footer',
          text: '“' + l.label + '” links to an unpublished page'
        });
    });
    return out;
  }

  window.Blocks = {
    REGISTRY: R,
    TEMPLATES,
    FONT_LIST,
    CATEGORIES: ['Layout', 'Basic', 'Marketing', 'Academy data'],
    tokens,
    themeVars,
    themeCss,
    href,
    linkLabel,
    linkStatus,
    create,
    clone,
    accepts,
    walk,
    checks,
    renderNode,
    renderPage,
    renderSite,
    renderHeader,
    renderFooter,
    renderOverlays,
    get,
    set,
    esc,
    pixels,
    SHOW_COURSE,
    SHOW_POST,
    pageById
  };
})();
