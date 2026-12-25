/* Team app: sidebar, all pages, page editor, sources, site settings, ⌘K. */

const state = {
  openTree: new Set(['space:help', 'outages', 'space:ops', 'safety']),
  details: false,
  listTab: 'all',
  blocks: {},
  dismissed: new Set(),
  sources: structuredClone(SOURCES),
  sourceDraft: null,
  site: {
    domain: 'help.halden.com',
    askAi: true,
    courses: true,
    updated: true,
    vis: Object.fromEntries(SPACES.map((space) => [space.id, space.visibility]))
  },
  siteDraft: null,
  slash: null
};

const spaceById = (id) => SPACES.find((space) => space.id === id);
const pageById = (id) => PAGES.find((page) => page.id === id);
const childPages = (spaceId, parentId) => PAGES.filter((page) => page.space === spaceId && page.parent === parentId);
const sourceName = (kind) => PROVIDERS.find((provider) => provider.id === kind)?.name || kind;
const glyph = (kind) => PROVIDERS.find((provider) => provider.id === kind)?.glyph || '•';

function ancestors(page) {
  const chain = [];
  let current = page.parent ? pageById(page.parent) : null;
  while (current) {
    chain.unshift(current);
    current = current.parent ? pageById(current.parent) : null;
  }

  return chain;
}

/** Plain-language reason a page needs attention, or null. */
function reviewReason(page) {
  if (page.source?.changed && page.usedIn?.length && !state.dismissed.has(page.id)) {
    return `Changed in ${sourceName(page.source.kind)} · used in ${page.usedIn.length} lesson${page.usedIn.length > 1 ? 's' : ''}`;
  }

  if (page.verify.state === 'expired') return `Verification expired ${page.verify.label}`;

  return null;
}

function blocksFor(page) {
  if (!state.blocks[page.id]) state.blocks[page.id] = structuredClone(BLOCKS[page.id] || defaultBlocks(page));
  return state.blocks[page.id];
}

/* ------------------------------------------------------------------ sidebar */

function renderSidebar() {
  const route = parseRoute();
  const reviewCount = PAGES.filter(reviewReason).length;
  const nav = (href, ic, label, active, extra = '') =>
    `<a class="nav-item ${active ? 'active' : ''}" href="${href}">${icon(ic)}<span>${label}</span>${extra}</a>`;

  $('#side').innerHTML = `
    <div class="side-title"><span>Knowledge</span><button class="icon-btn" id="new-page-btn" data-tip="New page  C">${icon('compose')}</button></div>
    <div class="side-scroll">
      <button class="nav-item" id="search-btn">${icon('search')}<span>Search or ask</span><kbd>/</kbd></button>
      ${nav('#/pages', 'pages', 'All pages', route.view === 'pages' && state.listTab !== 'review')}
      ${nav('#/pages/review', 'review', 'Needs review', route.view === 'pages' && state.listTab === 'review', reviewCount ? `<span class="count">${reviewCount}</span>` : '')}
      ${nav('#/sources', 'sources', 'Sources', route.view === 'sources' || route.view === 'source')}
      ${nav('#/site', 'globe', 'Help site', route.view === 'site')}
      <div class="side-label">Spaces<button class="icon-btn sm" data-tip="New space">${icon('plus', 14)}</button></div>
      <div id="tree">${SPACES.map((space) => spaceTreeHtml(space, route)).join('')}</div>
    </div>`;

  $('#search-btn').addEventListener('click', () => openPalette());
  $('#new-page-btn').addEventListener('click', () => createPage(route.page ? pageById(route.page).space : 'eng'));
  $('#tree').addEventListener('click', onTreeClick);
}

function spaceTreeHtml(space, route) {
  const key = `space:${space.id}`;
  const open = state.openTree.has(key);
  const children = open
    ? childPages(space.id, null)
        .map((page) => pageTreeHtml(page, 1, route))
        .join('')
    : '';
  return `
    <div class="tree-row ${open ? 'open' : ''}" data-toggle="${key}" style="padding-left:4px">
      <span class="twisty">${icon('chevronRight', 12)}</span>${icon(space.icon, 15)}<span class="label">${space.name}</span>
      ${space.source ? `<span class="src-glyph" title="Synced from ${sourceName(space.source)}">${glyph(space.source)}</span>` : ''}
      <span class="row-actions"><button class="icon-btn sm" data-space-menu="${space.id}" data-tip="Space options">${icon('more', 14)}</button><button class="icon-btn sm" data-new-in="${space.id}" data-tip="New page">${icon('plus', 14)}</button></span>
    </div>${children}`;
}

function pageTreeHtml(page, depth, route) {
  const kids = childPages(page.space, page.id);
  const open = state.openTree.has(page.id);
  const active = route.page === page.id;
  const nested = open ? kids.map((child) => pageTreeHtml(child, depth + 1, route)).join('') : '';
  return `
    <div class="tree-row ${open ? 'open' : ''} ${active ? 'active' : ''}" data-page="${page.id}" style="padding-left:${4 + depth * 14}px">
      <span class="twisty ${kids.length ? '' : 'leaf'}" data-toggle="${page.id}">${icon('chevronRight', 12)}</span>${icon('page', 15)}<span class="label">${escapeHtml(page.title || 'Untitled')}</span>
      <span class="row-actions"><button class="icon-btn sm" data-new-under="${page.id}" data-tip="Add a page inside">${icon('plus', 14)}</button></span>
    </div>${nested}`;
}

function onTreeClick(event) {
  const newIn = event.target.closest('[data-new-in]');
  if (newIn) return createPage(newIn.dataset.newIn);

  const newUnder = event.target.closest('[data-new-under]');
  if (newUnder) {
    const parent = pageById(newUnder.dataset.newUnder);
    state.openTree.add(parent.id);
    return createPage(parent.space, parent.id);
  }

  const spaceMenu = event.target.closest('[data-space-menu]');
  if (spaceMenu) return openSpaceMenu(spaceMenu, spaceById(spaceMenu.dataset.spaceMenu));

  const toggle = event.target.closest('[data-toggle]');
  const row = event.target.closest('.tree-row');
  if (toggle && (toggle.classList.contains('twisty') || !row.dataset.page)) {
    const key = toggle.dataset.toggle;
    state.openTree.has(key) ? state.openTree.delete(key) : state.openTree.add(key);
    return renderSidebar();
  }

  if (row?.dataset.page) location.hash = `#/page/${row.dataset.page}`;
}

function openSpaceMenu(anchor, space) {
  const vis = VISIBILITY[state.site.vis[space.id]].label;
  openPop(
    anchor,
    `<button class="item" data-act="new">${icon('compose')}New page</button>
     <button class="item" data-act="vis">${icon('globe')}Who can read<span class="hint">${vis}</span></button>
     ${space.source ? `<button class="item" data-act="sync">${icon('sources')}Sync settings<span class="hint">${sourceName(space.source)}</span></button>` : ''}
     <hr /><button class="item" data-act="rename">${icon('pencil')}Rename</button>`,
    {
      onPick: (act) => {
        if (act === 'new') createPage(space.id);
        if (act === 'vis') location.hash = '#/site';
        if (act === 'sync') location.hash = `#/sources/${space.source}`;
        if (act === 'rename') toast('Rename inline, like a page title');
      }
    }
  );
}

function createPage(spaceId, parentId = null) {
  const id = `new-${Date.now()}`;
  PAGES.push({
    id,
    space: spaceId,
    parent: parentId,
    title: '',
    owner: ME,
    updatedBy: ME,
    updated: 'just now',
    status: 'draft',
    verify: { state: 'none' },
    isNew: true
  });
  state.blocks[id] = [newBlock('p')];
  state.openTree.add(`space:${spaceId}`);
  location.hash = `#/page/${id}`;
}

/* ------------------------------------------------------------------ routing */

function parseRoute() {
  const parts = location.hash.replace(/^#\/?/, '').split('/');
  if (parts[0] === 'page' && pageById(parts[1])) return { view: 'page', page: parts[1] };
  if (parts[0] === 'sources' && parts[1]) return { view: 'source', source: parts[1] };
  if (parts[0] === 'sources') return { view: 'sources' };
  if (parts[0] === 'site') return { view: 'site' };
  if (parts[0] === 'pages') return { view: 'pages', tab: parts[1] || 'all' };

  return { view: 'page', page: 'report-outage' };
}

function render() {
  closePop();
  closeSlash();
  const route = parseRoute();
  if (route.view === 'pages') state.listTab = route.tab;
  if (route.view === 'page') revealInTree(pageById(route.page));
  renderSidebar();
  renderAppHeader(headerCrumbs(route));
  $('.save-bar')?.remove();
  if (route.view === 'pages') renderList();
  if (route.view === 'page') renderPage(pageById(route.page));
  if (route.view === 'sources') renderSources();
  if (route.view === 'source') renderSource(state.sources.find((source) => source.id === route.source));
  if (route.view === 'site') renderSite();
}

function headerCrumbs(route) {
  const root = { label: 'Knowledge', href: '#/pages' };
  if (route.view === 'page') {
    const page = pageById(route.page);
    return [root, { label: spaceById(page.space).name, href: '#/pages' }, { label: page.title || 'Untitled' }];
  }
  if (route.view === 'sources') return [root, { label: 'Sources' }];
  if (route.view === 'source')
    return [root, { label: 'Sources', href: '#/sources' }, { label: sourceName(route.source) }];
  if (route.view === 'site') return [root, { label: 'Help site' }];

  return [{ label: 'Knowledge' }];
}

function revealInTree(page) {
  state.openTree.add(`space:${page.space}`);
  ancestors(page).forEach((item) => state.openTree.add(item.id));
}

/* ------------------------------------------------------------------ all pages */

function renderList() {
  const tab = state.listTab;
  const filters = { all: () => true, review: reviewReason, drafts: (page) => page.status === 'draft' };
  const pages = PAGES.filter(filters[tab] || filters.all);
  const count = (key) => PAGES.filter(filters[key]).length;

  const groups = SPACES.map((space) => {
    const rows = pages.filter((page) => page.space === space.id);
    if (!rows.length) return '';

    return `<div class="group-head">${icon(space.icon, 15)}${space.name}<span class="n">${rows.length}</span><span class="vis">${VISIBILITY[state.site.vis[space.id]].label}</span></div>${rows.map(listRowHtml).join('')}`;
  }).join('');

  const emptyCopy = {
    review: [
      'Nothing needs review',
      'Pages show up here when their verification expires, or when a synced page changes and lessons were written from it.'
    ],
    drafts: ['No drafts', 'New pages start as drafts. Only your team can see them until you publish.']
  };
  const empty = emptyCopy[tab] || ['No pages yet', 'Create a page or add a source.'];

  $('#main').innerHTML = `
    <div class="list-head">
      <div class="tabs">
        <a class="tab ${tab === 'all' ? 'on' : ''}" href="#/pages">All pages</a>
        <a class="tab ${tab === 'review' ? 'on' : ''}" href="#/pages/review">Needs review<span class="n">${count('review')}</span></a>
        <a class="tab ${tab === 'drafts' ? 'on' : ''}" href="#/pages/drafts">Drafts<span class="n">${count('drafts')}</span></a>
      </div>
      <span class="spacer" style="flex:1"></span>
      <button class="icon-btn" data-tip="Filter">${icon('filter')}</button>
      <button class="btn primary" id="list-new">${icon('plus', 14)}New page</button>
    </div>
    <div class="scroll">${groups || `<div class="empty">${icon('check', 20)}<h3>${empty[0]}</h3><p>${empty[1]}</p></div>`}</div>`;

  $('#list-new').addEventListener('click', () => createPage('eng'));
  $$('.row[data-page]').forEach((row) =>
    row.addEventListener('click', () => (location.hash = `#/page/${row.dataset.page}`))
  );
}

function listRowHtml(page) {
  const parent = ancestors(page)
    .map((item) => item.title)
    .join(' / ');
  const reason = reviewReason(page);
  const right =
    state.listTab === 'review'
      ? `<span class="why"><span class="status-text warn">${reason}</span></span>`
      : `<span class="right">
          ${page.status === 'draft' ? '<span class="status-text draft">Draft</span>' : ''}
          ${page.source ? `<span class="src-glyph" title="Synced from ${sourceName(page.source.kind)}">${glyph(page.source.kind)}</span>` : ''}
          <span class="avatar" title="${PEOPLE[page.owner].name}">${PEOPLE[page.owner].initials}</span>
          <span class="time">${page.updated}</span>
        </span>`;
  return `<div class="row" data-page="${page.id}">${icon('page', 15)}<span class="title">${escapeHtml(page.title || 'Untitled')}</span>${parent ? `<span class="parent">${escapeHtml(parent)}</span>` : ''}${right}</div>`;
}

/* ------------------------------------------------------------------ page editor */

function renderPage(page) {
  const locked = Boolean(page.source);
  const readable = state.site.vis[page.space] !== 'team';

  let primary = '';
  if (page.status === 'draft') primary = `<button class="btn primary" id="publish-btn">Publish</button>`;
  else if (locked)
    primary = `<button class="btn secondary" id="open-src">${icon('external', 14)}Edit in ${sourceName(page.source.kind)}</button>`;

  $('#main').innerHTML = `
    <div class="page-actions">
      <span class="meta">${page.isNew ? 'Draft · only your team can see it' : `Edited ${page.updated} by ${PEOPLE[page.updatedBy].name.split(' ')[0]}`}</span>
      <button class="icon-btn" id="copy-link" data-tip="Copy link">${icon('link')}</button>
      <button class="icon-btn ${state.details ? 'on' : ''}" id="details-btn" data-tip="Details  ]">${icon('panelRight')}</button>
      <button class="icon-btn" id="page-more" data-tip="More">${icon('more')}</button>
      ${primary}
    </div>
    <div class="content">
      <div class="scroll" id="doc-scroll">
        <article class="doc ${locked ? 'locked' : ''}">
          <h1 class="doc-title" ${locked ? '' : 'contenteditable="true"'} id="doc-title">${escapeHtml(page.title)}</h1>
          <div class="props">${propsHtml(page, readable)}</div>
          ${noticeHtml(page)}
          <div class="blocks" id="blocks"></div>
        </article>
      </div>
      ${locked ? '' : addRowHtml()}
      ${state.details ? `<aside class="details">${detailsHtml(page)}</aside>` : ''}
    </div>`;

  renderBlocks(page);
  wirePage(page);
  if (page.isNew && !page.title) $('#doc-title').focus();
}

function propsHtml(page, readable) {
  const owner = PEOPLE[page.owner];
  const parts = [
    `<button class="prop" id="owner-prop"><span class="avatar">${owner.initials}</span>${owner.name}</button>`
  ];

  if (page.verify.state === 'ok')
    parts.push(
      `<button class="prop" id="verify-prop">${icon('verified', 14)}Verified until ${page.verify.label.replace('until ', '')}</button>`
    );
  if (page.verify.state === 'expired')
    parts.push(
      `<button class="prop warn" id="verify-prop">${icon('verified', 14)}Verification expired ${page.verify.label}</button>`
    );
  if (page.verify.state === 'none')
    parts.push(`<button class="prop" id="verify-prop">${icon('verified', 14)}Verify</button>`);

  if (page.status === 'draft') parts.push(`<span class="prop"><span class="status-text draft">Draft</span></span>`);
  else if (readable)
    parts.push(
      `<span class="prop">${icon(state.site.vis[page.space] === 'public' ? 'globe' : 'users', 14)}${state.site.vis[page.space] === 'public' ? 'On help site' : 'Members can read'}</span>`
    );

  if (page.source)
    parts.push(
      `<button class="prop" id="source-prop"><span class="src-glyph">${glyph(page.source.kind)}</span>Synced from ${sourceName(page.source.kind)}</button>`
    );
  if (page.usedIn?.length)
    parts.push(
      `<button class="prop" id="used-prop">${icon('book', 14)}Used in ${page.usedIn.length} lesson${page.usedIn.length > 1 ? 's' : ''}</button>`
    );

  return parts.join('');
}

function noticeHtml(page) {
  if (!page.source?.changed || !page.usedIn?.length || state.dismissed.has(page.id)) return '';

  const course = COURSES[page.usedIn[0].course].title;
  return `<div class="notice">${icon('alert', 16)}<div class="body"><b>${page.source.changed}.</b> ${page.usedIn.length} lessons in ${course} were written from the earlier version. The change is highlighted below.
    <div class="acts"><button class="btn secondary sm" id="review-lessons">Review lessons</button><button class="btn ghost sm" id="dismiss-notice">Lessons are still right</button></div></div></div>`;
}

function detailsHtml(page) {
  const space = spaceById(page.space);
  const backlinks = PAGES.filter((other) =>
    (BLOCKS[other.id] || []).some((block) => (block.html || '').includes(`data-page="${page.id}"`))
  );
  const used = page.usedIn || [];
  return `
    <div class="d-sec"><h4>Page</h4>
      <div class="d-row"><span class="k">Space</span><span class="v">${icon(space.icon, 14)}${space.name}</span></div>
      <div class="d-row"><span class="k">Who can read</span><span class="v">${VISIBILITY[state.site.vis[page.space]].label}<span class="faint">· from space</span></span></div>
      <div class="d-row"><span class="k">Owner</span><span class="v"><span class="avatar">${PEOPLE[page.owner].initials}</span>${PEOPLE[page.owner].name}</span></div>
      <div class="d-row"><span class="k">Updated</span><span class="v">${page.updated}</span></div>
    </div>
    ${
      page.source
        ? `<div class="d-sec"><h4>Source</h4>
      <div class="d-row"><span class="k">${sourceName(page.source.kind)}</span><span class="v muted">${page.source.path}</span></div>
      <div class="d-row"><span class="k">Last synced</span><span class="v">14 minutes ago</span></div>
      <a class="d-link" href="#/sources/${page.source.kind}">${icon('sources', 14)}Sync settings</a></div>`
        : ''
    }
    <div class="d-sec"><h4>Used in lessons</h4>
      ${used.map((use) => `<a class="d-link" href="#" onclick="toast('Opens the lesson editor');return false">${icon('book', 14)}<span>${use.lesson}<small>${COURSES[use.course].title}</small></span></a>`).join('') || '<p class="muted" style="margin:0 0 6px">No lessons cite this page yet.</p>'}
      <button class="btn ghost sm" style="margin:4px -8px 0" id="make-lesson">${icon('plus', 13)}Create a lesson from this page</button>
    </div>
    <div class="d-sec"><h4>Linked from</h4>
      ${backlinks.map((other) => `<a class="d-link" href="#/page/${other.id}">${icon('page', 14)}${other.title}</a>`).join('') || '<p class="muted" style="margin:0">No other pages link here.</p>'}
    </div>
    <div class="d-sec"><h4>Activity</h4>
      <div class="d-row muted">${PEOPLE[page.updatedBy].name} edited · ${page.updated}</div>
      ${page.verify.state === 'ok' ? `<div class="d-row muted">${PEOPLE[page.owner].name} verified · 3w ago</div>` : ''}
      <div class="d-row muted">${PEOPLE[page.owner].name} created · 4mo ago</div>
      <a class="d-link" href="#" onclick="toast('Version history, as on lessons');return false">${icon('history', 14)}View history</a>
    </div>`;
}

function wirePage(page) {
  const locked = Boolean(page.source);
  $('#copy-link').addEventListener('click', () => toast('Link copied'));
  $('#details-btn').addEventListener('click', toggleDetails);
  $('#page-more').addEventListener('click', (event) => openPageMenu(event.currentTarget, page));
  $('#publish-btn')?.addEventListener('click', () => {
    page.status = 'published';
    page.isNew = false;
    const where = state.site.vis[page.space];
    toast(
      where === 'public'
        ? 'Published to your help site'
        : where === 'members'
          ? 'Published. Members can read it.'
          : 'Published to your team'
    );
    render();
  });
  $('#open-src')?.addEventListener('click', () => toast(`Opens this page in ${sourceName(page.source.kind)}`));
  $('#used-prop')?.addEventListener('click', () => !state.details && toggleDetails());
  $('#source-prop')?.addEventListener('click', () => (location.hash = `#/sources/${page.source.kind}`));
  $('#owner-prop').addEventListener('click', (event) =>
    openPop(
      event.currentTarget,
      `<div class="sec">Owner</div>${Object.entries(PEOPLE)
        .map(
          ([key, person]) =>
            `<button class="item" data-act="${key}"><span class="avatar">${person.initials}</span>${person.name}${key === page.owner ? `<span class="hint">${icon('check', 14)}</span>` : ''}</button>`
        )
        .join('')}<div class="note">The owner is asked to re-verify when verification expires.</div>`,
      {
        onPick: (key) => {
          page.owner = key;
          render();
        }
      }
    )
  );
  $('#verify-prop').addEventListener('click', (event) => openVerifyMenu(event.currentTarget, page));
  $('#review-lessons')?.addEventListener('click', () =>
    toast('Opens Field Safety 101 with both lessons marked for review')
  );
  $('#dismiss-notice')?.addEventListener('click', () => {
    state.dismissed.add(page.id);
    toast('Marked as still right. The course owner was told.');
    render();
  });
  $('#make-lesson')?.addEventListener('click', () => toast('Drafts a lesson in a course you pick, citing this page'));

  const title = $('#doc-title');
  title.addEventListener('input', () => {
    page.title = title.textContent;
    const row = $(`.tree-row[data-page="${page.id}"] .label`);
    if (row) row.textContent = page.title || 'Untitled';
    setHeaderHere(page.title || 'Untitled');
  });
  title.addEventListener('keydown', (event) => {
    if (event.key !== 'Enter') return;

    event.preventDefault();
    focusBlock(0);
  });

  $$('[data-add]').forEach((button) => button.addEventListener('click', () => appendBlock(page, button.dataset.add)));
  $('[data-ask-ai]')?.addEventListener('click', () =>
    toast('Ask AI drafts blocks from your sources, as in the lesson editor')
  );

  if (locked) {
    $('#blocks').addEventListener('mousedown', () => lockedNudge(page));
    title.addEventListener('mousedown', () => lockedNudge(page));
  }
}

const ADD_ROW_TYPES = [
  ['p', 'note', 'Note'],
  ['video', 'video', 'Video'],
  ['slides', 'slides', 'Slides'],
  ['document', 'document', 'Document'],
  ['image', 'image', 'Image']
];

function addRowHtml() {
  const buttons = ADD_ROW_TYPES.map(
    ([type, ic, label]) => `<button data-add="${type}">${icon(ic, 15)}${label}</button>`
  ).join('');
  return `<div class="add-row-dock"><div class="add-row"><button class="ai" data-ask-ai>${icon('sparkles', 15)}Ask AI <kbd>⌘</kbd><kbd>I</kbd></button><span class="sep"></span>${buttons}</div></div>`;
}

function appendBlock(page, type) {
  const blocks = blocksFor(page);
  blocks.push(newBlock(type));
  renderBlocks(page);
  const last = $(`.blk[data-i="${blocks.length - 1}"]`);
  last.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (type === 'p') focusBlock(blocks.length - 1);
}

let nudged = 0;
function lockedNudge(page) {
  if (Date.now() - nudged < 5000) return;

  nudged = Date.now();
  toast(`This page syncs from ${sourceName(page.source.kind)}. Edit it there, or detach it to edit here.`, {
    label: 'Detach',
    run: () => detachPage(page)
  });
}

function detachPage(page) {
  const name = sourceName(page.source.kind);
  delete page.source;
  toast(`Detached. Changes in ${name} no longer reach this page.`);
  render();
}

function openPageMenu(anchor, page) {
  openPop(
    anchor,
    `<button class="item" data-act="move">${icon('arrowRight')}Move to…</button>
     <button class="item" data-act="dup">${icon('copy')}Duplicate</button>
     <button class="item" data-act="md">${icon('code')}Copy as Markdown</button>
     <button class="item" data-act="lesson">${icon('book')}Create a lesson from this page</button>
     <button class="item" data-act="history">${icon('history')}View history</button>
     ${page.source ? `<hr /><button class="item" data-act="detach">${icon('unlink')}Detach from ${sourceName(page.source.kind)}</button>` : ''}
     ${page.status === 'published' && !page.source ? `<button class="item" data-act="unpublish">${icon('lock')}Move back to draft</button>` : ''}
     <hr /><button class="item danger" data-act="delete">${icon('trash')}Delete</button>`,
    {
      align: 'right',
      onPick: (act) => {
        if (act === 'detach') return detachPage(page);
        if (act === 'unpublish') {
          page.status = 'draft';
          return render();
        }
        const messages = {
          move: 'Pick a space or parent page',
          dup: 'Duplicated',
          md: 'Copied as Markdown',
          lesson: 'Drafts a lesson citing this page',
          history: 'Version history, as on lessons',
          delete: 'Moved to trash for 30 days'
        };
        toast(messages[act]);
      }
    }
  );
}

function openVerifyMenu(anchor, page) {
  openPop(
    anchor,
    `<div class="sec">Verify this page for</div>
     <button class="item" data-act="30">30 days</button>
     <button class="item" data-act="90">90 days</button>
     <button class="item" data-act="180">6 months</button>
     ${page.verify.state !== 'none' ? `<hr /><button class="item" data-act="remove">Remove verification</button>` : ''}
     <div class="note">Verified tells readers this page is current. When it expires, the page goes to Needs review and ${PEOPLE[page.owner].name.split(' ')[0]} is asked to check it.</div>`,
    {
      onPick: (act) => {
        const labels = { 30: '20 Dec', 90: '18 Feb', 180: '19 May' };
        page.verify = act === 'remove' ? { state: 'none' } : { state: 'ok', label: `until ${labels[act]}` };
        render();
      }
    }
  );
}

function toggleDetails() {
  state.details = !state.details;
  render();
}

/* ------------------------------------------------------------------ blocks */

function renderBlocks(page) {
  const blocks = blocksFor(page);
  const editable = !page.source;
  const gutter = editable
    ? `<div class="blk-gutter" contenteditable="false"><button class="add" data-tip="Add below">${icon('plus', 15)}</button><button class="handle" data-tip="Drag to move\nClick for options">${icon('grip', 15)}</button></div>`
    : '';
  const host = $('#blocks');
  host.innerHTML = blocks
    .map(
      (block, index) => `<div class="blk ${block.t}" data-i="${index}">${gutter}${blockInner(block, editable)}</div>`
    )
    .join('');
  if (editable) wireBlocks(page, host);
  $$('.pg-link', host).forEach((link) =>
    link.addEventListener('click', () => (location.hash = `#/page/${link.dataset.page}`))
  );
}

function blockIndex(el) {
  return Number(el.closest('.blk').dataset.i);
}

function wireBlocks(page, host) {
  const blocks = blocksFor(page);

  host.oninput = (event) => {
    const ce = event.target.closest('.ce');
    if (!ce) return;

    const index = blockIndex(ce);
    const block = blocks[index];
    syncBlock(block, ce.closest('.blk'));
    page.updated = 'just now';
    if (block.t === 'p') handleTextShortcuts(page, index, ce);
  };

  host.onkeydown = (event) => onBlockKeydown(event, page);

  host.onclick = (event) => {
    const add = event.target.closest('.add');
    if (add) return addBelow(page, blockIndex(add));

    const handle = event.target.closest('.handle');
    if (handle) return openBlockMenu(handle, page, blockIndex(handle));

    const box = event.target.closest('.box');
    if (box) {
      const item = blocks[blockIndex(box)].items[Number(box.closest('.todo-item').dataset.ti)];
      item.done = !item.done;
      return renderBlocks(page);
    }

    if (event.target.closest('[data-fill]')) fillMedia(page, blockIndex(event.target));
  };

  wireDrag(page, host);
}

function syncBlock(block, blkEl) {
  if (['p', 'callout', 'quote'].includes(block.t)) block.html = $('.ce', blkEl).innerHTML;
  if (['h2', 'h3', 'code'].includes(block.t)) block.text = $('.ce', blkEl).innerText;
  if (['ul', 'ol'].includes(block.t)) block.items = $$('li', blkEl).map((li) => li.innerHTML);
  if (block.t === 'todo')
    block.items = $$('.todo-item', blkEl).map((row, index) => ({
      text: $('.t', row).innerHTML,
      done: block.items[index]?.done || false
    }));
}

const SHORTCUTS = [
  ['### ', 'h3'],
  ['## ', 'h2'],
  ['# ', 'h2'],
  ['- ', 'ul'],
  ['* ', 'ul'],
  ['1. ', 'ol'],
  ['[] ', 'todo'],
  ['> ', 'quote'],
  ['``` ', 'code'],
  ['---', 'divider']
];

function handleTextShortcuts(page, index, ce) {
  const text = ce.textContent;
  if (text.startsWith('/')) return openSlash(page, index, ce, text.slice(1));

  closeSlash();
  const match = SHORTCUTS.find(([prefix]) => text === prefix || text.replace(/ /g, ' ') === prefix);
  if (!match) return;

  replaceBlock(page, index, newBlock(match[1]));
}

function replaceBlock(page, index, block) {
  const blocks = blocksFor(page);
  blocks[index] = block;
  if (block.t === 'divider' && !blocks[index + 1]) blocks.push(newBlock('p'));
  renderBlocks(page);
  focusBlock(block.t === 'divider' ? index + 1 : index);
}

function insertBlock(page, index, block) {
  blocksFor(page).splice(index, 0, block);
  renderBlocks(page);
  focusBlock(index);
}

function addBelow(page, index) {
  insertBlock(page, index + 1, newBlock('p'));
  const ce = $(`.blk[data-i="${index + 1}"] .ce`);
  openSlash(page, index + 1, ce, '');
}

function focusBlock(index, atStart = false) {
  const blk = $(`.blk[data-i="${index}"]`);
  if (!blk) return;

  const targets = $$('.ce', blk);
  const ce = atStart ? targets[0] : targets[targets.length - 1];
  if (!ce) return;

  ce.focus();
  const range = document.createRange();
  const node = ce.tagName === 'UL' || ce.tagName === 'OL' ? ce.lastElementChild || ce : ce;
  range.selectNodeContents(node);
  range.collapse(atStart);
  const selection = window.getSelection();
  selection.removeAllRanges();
  selection.addRange(range);
}

function caretAtEnd(el) {
  const selection = window.getSelection();
  if (!selection.rangeCount) return false;

  const range = selection.getRangeAt(0).cloneRange();
  range.selectNodeContents(el);
  range.setStart(selection.getRangeAt(0).endContainer, selection.getRangeAt(0).endOffset);
  return range.toString().length === 0;
}

function onBlockKeydown(event, page) {
  if (state.slash && ['ArrowDown', 'ArrowUp', 'Enter', 'Escape'].includes(event.key)) return slashKey(event);

  const ce = event.target.closest('.ce');
  if (!ce) return;

  const index = blockIndex(ce);
  const blocks = blocksFor(page);
  const block = blocks[index];

  if (event.key === 'Enter' && !event.shiftKey) {
    if (block.t === 'code') return;

    if (['ul', 'ol'].includes(block.t)) {
      const items = $$('li', ce);
      const last = items[items.length - 1];
      if (
        last &&
        !last.textContent.trim() &&
        window.getSelection().anchorNode &&
        last.contains(window.getSelection().anchorNode)
      ) {
        event.preventDefault();
        last.remove();
        syncBlock(block, ce.closest('.blk'));
        insertBlock(page, index + 1, newBlock('p'));
      }
      return;
    }

    if (block.t === 'todo') {
      event.preventDefault();
      const row = ce.closest('.todo-item');
      const itemIndex = Number(row.dataset.ti);
      if (!ce.textContent.trim()) {
        block.items.splice(itemIndex, 1);
        if (!block.items.length) blocks.splice(index, 1, newBlock('p'));
        else blocks.splice(index + 1, 0, newBlock('p'));
        renderBlocks(page);
        return focusBlock(block.items.length ? index + 1 : index);
      }
      block.items.splice(itemIndex + 1, 0, { text: '', done: false });
      renderBlocks(page);
      const next = $$(`.blk[data-i="${index}"] .t`)[itemIndex + 1];
      return next?.focus();
    }

    event.preventDefault();
    insertBlock(page, index + 1, newBlock('p'));
    return;
  }

  if (event.key === 'Backspace' && !ce.textContent && ['p', 'h2', 'h3', 'quote', 'callout'].includes(block.t)) {
    event.preventDefault();
    if (block.t !== 'p') return replaceBlock(page, index, newBlock('p'));
    if (blocks.length === 1) return;

    blocks.splice(index, 1);
    renderBlocks(page);
    focusBlock(Math.max(0, index - 1));
  }
}

/* slash menu */

function openSlash(page, index, ce, query) {
  const q = query.toLowerCase().trim();
  const items = SLASH_ITEMS.filter(
    (item) =>
      !q ||
      `${item.label} ${item.keys}`
        .toLowerCase()
        .split(/\s+/)
        .some((word) => word.startsWith(q))
  );
  const pageMatches =
    q.length > 1
      ? PAGES.filter((other) => other.title.toLowerCase().includes(q) && other.id !== page.id).slice(0, 4)
      : [];
  const options = [
    ...items.map((item) => ({ kind: 'block', ...item })),
    ...pageMatches.map((other) => ({
      kind: 'link',
      sec: 'Link to page',
      label: other.title,
      ic: 'page',
      page: other.id
    }))
  ];

  if (!options.length) return closeSlash();

  let html = '';
  let lastSec = '';
  options.forEach((option, optionIndex) => {
    if (option.sec !== lastSec) {
      html += `<div class="sec">${option.sec}</div>`;
      lastSec = option.sec;
    }
    html += `<button class="item ${optionIndex === 0 ? 'sel' : ''}" data-act="${optionIndex}"><span class="tile">${icon(option.ic, 16)}</span><span>${escapeHtml(option.label)}${option.sub ? `<span class="sub">${option.sub}</span>` : ''}</span>${option.hint ? `<span class="hint mono">${option.hint}</span>` : ''}</button>`;
  });

  const keep = state.slash && state.slash.index === index ? state.slash : null;
  const rect = ce.getBoundingClientRect();
  const el = openPop({ left: rect.left, right: rect.right, top: rect.top, bottom: rect.bottom }, html, {
    className: 'slash',
    onPick: (act) => pickSlash(Number(act)),
    onClose: () => {
      state.slash = null;
    }
  });
  if (keep) el.style.animation = 'none';
  state.slash = { page, index, options, sel: 0, el };
}

function closeSlash() {
  if (state.slash) closePop();
  state.slash = null;
}

function slashKey(event) {
  event.preventDefault();
  const slash = state.slash;
  if (event.key === 'Escape') return closeSlash();
  if (event.key === 'Enter') return pickSlash(slash.sel);

  slash.sel = (slash.sel + (event.key === 'ArrowDown' ? 1 : -1) + slash.options.length) % slash.options.length;
  $$('.item', slash.el).forEach((item, itemIndex) => item.classList.toggle('sel', itemIndex === slash.sel));
  $('.item.sel', slash.el).scrollIntoView({ block: 'nearest' });
}

function pickSlash(optionIndex) {
  const { page, index, options } = state.slash;
  const option = options[optionIndex];
  closeSlash();
  if (option.kind === 'link') {
    const target = pageById(option.page);
    return replaceBlock(page, index, {
      t: 'p',
      html: `<a class="pg-link" data-page="${target.id}" contenteditable="false">${escapeHtml(target.title)}</a>&nbsp;`
    });
  }

  const block = newBlock(option.t);
  replaceBlock(page, index, block);
  if (block.empty || block.t === 'course') {
    blocksFor(page).splice(index + 1, 0, newBlock('p'));
    renderBlocks(page);
  }
}

function fillMedia(page, index) {
  const samples = {
    video: { t: 'video', title: 'New video', duration: '0:48' },
    slides: { t: 'slides', title: 'Untitled deck', count: 6 },
    document: { t: 'document', name: 'Uploaded-file.pdf', meta: 'PDF · 2 pages' },
    image: { t: 'image', caption: 'Add a caption' }
  };
  const blocks = blocksFor(page);
  blocks[index] = samples[blocks[index].t];
  renderBlocks(page);
}

/* block menu + drag */

function openBlockMenu(anchor, page, index) {
  const blocks = blocksFor(page);
  const block = blocks[index];
  const textual = ['p', 'h2', 'h3', 'quote', 'callout'].includes(block.t);
  anchor.closest('.blk').classList.add('menu-open');
  openPop(
    anchor,
    `${
      textual
        ? `<div class="sec">Turn into</div>${['p', 'h2', 'h3', 'quote', 'callout']
            .map((type) => {
              const item = SLASH_ITEMS.find((s) => s.t === type);
              return `<button class="item" data-act="turn:${type}">${icon(item.ic)}${item.label}${type === block.t ? `<span class="hint">${icon('check', 14)}</span>` : ''}</button>`;
            })
            .join('')}<hr />`
        : ''
    }
     <button class="item" data-act="dup">${icon('copy')}Duplicate</button>
     <button class="item" data-act="link">${icon('link')}Copy link to block</button>
     <hr /><button class="item danger" data-act="del">${icon('trash')}Delete<span class="hint">Del</span></button>`,
    {
      onClose: () => anchor.closest('.blk')?.classList.remove('menu-open'),
      onPick: (act) => {
        if (act.startsWith('turn:')) {
          const type = act.slice(5);
          const text = block.html ?? escapeHtml(block.text || '');
          const next = newBlock(type);
          if ('html' in next) next.html = text;
          else next.text = text.replace(/<[^>]+>/g, '');
          return replaceBlock(page, index, next);
        }
        if (act === 'dup') {
          blocks.splice(index + 1, 0, structuredClone(block));
          return renderBlocks(page);
        }
        if (act === 'link') return toast('Link to block copied');
        blocks.splice(index, 1);
        if (!blocks.length) blocks.push(newBlock('p'));
        renderBlocks(page);
      }
    }
  );
}

function wireDrag(page, host) {
  let from = null;
  host.addEventListener('mousedown', (event) => {
    const handle = event.target.closest('.handle');
    if (handle) handle.closest('.blk').draggable = true;
  });
  host.addEventListener('dragstart', (event) => {
    const blk = event.target.closest('.blk');
    from = Number(blk.dataset.i);
    blk.classList.add('dragging');
    event.dataTransfer.effectAllowed = 'move';
  });
  host.addEventListener('dragover', (event) => {
    const blk = event.target.closest('.blk');
    if (from === null || !blk) return;

    event.preventDefault();
    $$('.drop-before, .drop-after', host).forEach((el) => el.classList.remove('drop-before', 'drop-after'));
    const rect = blk.getBoundingClientRect();
    blk.classList.add(event.clientY < rect.top + rect.height / 2 ? 'drop-before' : 'drop-after');
  });
  host.addEventListener('drop', (event) => {
    event.preventDefault();
    const target = $('.drop-before, .drop-after', host);
    if (from === null || !target) return;

    const blocks = blocksFor(page);
    let to = Number(target.dataset.i) + (target.classList.contains('drop-after') ? 1 : 0);
    const [moved] = blocks.splice(from, 1);
    if (to > from) to -= 1;
    blocks.splice(to, 0, moved);
    from = null;
    renderBlocks(page);
  });
  host.addEventListener('dragend', () => {
    from = null;
    $$('.blk', host).forEach((el) => {
      el.draggable = false;
      el.classList.remove('dragging', 'drop-before', 'drop-after');
    });
  });
}

/* ------------------------------------------------------------------ sources */

function sourceStatus(source) {
  if (source.status === 'importing')
    return `<span class="muted">Importing ${source.done} of ${source.pages}</span><span class="progress"><i style="width:${(source.done / source.pages) * 100}%"></i></span>`;
  if (source.status === 'syncing') return '<span class="muted">Checking for changes…</span>';

  return `<span class="muted">Synced ${source.lastSync}</span>`;
}

function renderSources() {
  const rows = state.sources
    .map((source) => {
      const into = [
        ...new Set(source.spaces.filter((item) => item.sync).map((item) => spaceById(item.into)?.name || item.name))
      ].join(', ');
      return `<div class="s-row clickable" data-src="${source.id}"><span class="src-tile">${source.glyph}</span><div class="grow"><b>${source.name}</b><small>${source.account} · ${source.pages} pages into ${into}</small></div>${sourceStatus(source)}${icon('chevronRight', 14, 'faint')}</div>`;
    })
    .join('');

  $('#main').innerHTML = `
    <div class="page-actions"><button class="btn primary" id="add-source">${icon('plus', 14)}Add source</button></div>
    <div class="scroll"><div class="settings">
      <h1>Sources</h1>
      <p class="lede">Bring in pages from the tools your team already writes in. Synced pages stay read-only here, so each page has one place where it is edited.</p>
      <div class="s-card">${rows}</div>
    </div></div>`;

  $('#add-source').addEventListener('click', openAddSource);
  $$('[data-src]').forEach((row) =>
    row.addEventListener('click', () => (location.hash = `#/sources/${row.dataset.src}`))
  );
}

function renderSource(source) {
  if (!source) return renderSources();

  if (!state.sourceDraft || state.sourceDraft.id !== source.id) state.sourceDraft = structuredClone(source);
  const draft = state.sourceDraft;
  const scheduleCopy = { hourly: 'every hour', daily: 'every day', manual: 'only when you sync' };
  const spaceOptions = (selected) =>
    SPACES.map(
      (space) => `<option value="${space.id}" ${space.id === selected ? 'selected' : ''}>${space.name}</option>`
    ).join('') + `<option value="__new" ${selected ? '' : 'selected'}>New space</option>`;

  $('#main').innerHTML = `
    <div class="page-actions">
      <button class="icon-btn" id="src-more" data-tip="More">${icon('more')}</button>
      <button class="btn primary" id="sync-now" ${source.status !== 'synced' ? 'disabled' : ''}>${icon('refresh', 14)}Sync now</button>
    </div>
    <div class="scroll"><div class="settings">
      <div style="display:flex;align-items:center;gap:12px;margin-bottom:4px"><span class="src-tile" style="width:36px;height:36px">${source.glyph}</span><div><h1 style="margin:0;font-size:22px;font-weight:600">${source.name}</h1><span class="muted">${source.account}</span></div></div>
      <p class="lede" style="margin-top:12px">${source.status === 'synced' ? `Synced ${source.lastSync}. Checks for changes ${scheduleCopy[source.schedule]}.` : sourceStatus(source).replace(/<[^>]+>/g, ' ')}</p>

      <section class="s-sec"><h2>What syncs</h2><p>Each ${source.name} space lands in a knowledge space. Readers see it according to that space's settings.</p>
        <div class="s-card">${draft.spaces
          .map(
            (item, index) =>
              `<div class="s-row"><button class="cbox ${item.sync ? 'on' : ''}" data-sp="${index}">${item.sync ? icon('check', 11) : ''}</button><div class="grow"><b>${item.name}</b><small>${item.pages} pages</small></div>${item.sync ? `<span class="muted">into</span><select class="select" data-into="${index}">${spaceOptions(item.into)}</select>` : '<span class="muted">Not synced</span>'}</div>`
          )
          .join('')}</div>
      </section>

      <section class="s-sec"><h2>How changes flow</h2><p>${source.name} is the source of truth. To change a synced page here, detach it; it then stops syncing.</p>
        <div class="s-card">
          <div class="s-row"><div class="grow"><b>Check for changes</b></div><select class="select" id="schedule"><option value="hourly" ${draft.schedule === 'hourly' ? 'selected' : ''}>Every hour</option><option value="daily" ${draft.schedule === 'daily' ? 'selected' : ''}>Every day</option><option value="manual" ${draft.schedule === 'manual' ? 'selected' : ''}>Only when I sync</option></select></div>
          <div class="s-row"><div class="grow"><b>Flag lessons when their page changes</b><small>Lessons written from a changed page go to review, and the course owner is told.</small></div><button class="switch on" data-static></button></div>
          <div class="s-row"><div class="grow"><b>Skip restricted pages</b><small>Pages restricted in ${source.name} are not imported.</small></div><button class="switch ${draft.restrictions ? 'on' : ''}" id="restrict"></button></div>
        </div>
      </section>

      <section class="s-sec"><h2>Activity</h2>
        <div class="s-card" id="log">${source.activity
          .map(
            (entry, index) =>
              `<div class="log-row ${index === 0 && entry.items.length ? 'open' : ''}" data-log="${index}"><span class="when">${entry.when}</span><span>${entry.summary}</span>${entry.items.length ? `<span class="twisty">${icon('chevronRight', 12)}</span>` : ''}</div>${entry.items.length ? `<ul class="log-detail" ${index === 0 ? '' : 'hidden'}>${entry.items.map((item) => `<li>${item}</li>`).join('')}</ul>` : ''}`
          )
          .join('')}</div>
      </section>
    </div></div>`;

  const markDirty = () => renderSourceSaveBar(source);
  $$('[data-sp]').forEach((box) =>
    box.addEventListener('click', () => {
      const item = draft.spaces[Number(box.dataset.sp)];
      item.sync = !item.sync;
      if (item.sync && !item.into) item.into = null;
      renderSource(source);
      markDirty();
    })
  );
  $$('[data-into]').forEach((select) =>
    select.addEventListener('change', () => {
      draft.spaces[Number(select.dataset.into)].into = select.value === '__new' ? null : select.value;
      markDirty();
    })
  );
  $('#schedule').addEventListener('change', (event) => {
    draft.schedule = event.target.value;
    markDirty();
  });
  $('#restrict').addEventListener('click', (event) => {
    draft.restrictions = !draft.restrictions;
    event.currentTarget.classList.toggle('on', draft.restrictions);
    markDirty();
  });
  $$('[data-log]').forEach((row) =>
    row.addEventListener('click', () => {
      const detail = row.nextElementSibling;
      if (!detail?.classList.contains('log-detail')) return;

      detail.hidden = !detail.hidden;
      row.classList.toggle('open', !detail.hidden);
    })
  );
  $('#sync-now').addEventListener('click', () => {
    source.status = 'syncing';
    renderSource(source);
    setTimeout(() => {
      source.status = 'synced';
      source.lastSync = 'just now';
      source.activity.unshift({ when: 'Just now', summary: 'No changes', items: [] });
      state.sourceDraft = null;
      if (parseRoute().source === source.id) renderSource(source);
      toast(`${source.name} is up to date`);
    }, 1400);
  });
  $('#src-more').addEventListener('click', (event) =>
    openPop(
      event.currentTarget,
      `<button class="item" data-act="account">${icon('external')}Open ${source.name}</button><hr /><button class="item danger" data-act="disconnect">${icon('unlink')}Disconnect</button><div class="note">Disconnecting keeps the pages and detaches them, so you can edit them here.</div>`,
      {
        align: 'right',
        onPick: (act) =>
          toast(
            act === 'disconnect'
              ? `${source.name} disconnected. ${source.pages} pages kept and detached.`
              : `Opens ${source.account}`
          )
      }
    )
  );
}

function renderSourceSaveBar(source) {
  const changed = JSON.stringify(state.sourceDraft) !== JSON.stringify(source);
  renderSaveBar(
    changed,
    () => {
      Object.assign(source, structuredClone(state.sourceDraft));
      toast('Sync settings saved');
    },
    () => {
      state.sourceDraft = null;
      renderSource(source);
    }
  );
}

function renderSaveBar(show, onSave, onDiscard) {
  $('.save-bar')?.remove();
  if (!show) return;

  const bar = document.createElement('div');
  bar.className = 'save-bar';
  bar.innerHTML = `<span>Unsaved changes</span><button class="btn secondary" data-discard>Discard</button><button class="btn primary" data-save>Save changes</button>`;
  document.body.appendChild(bar);
  bar.querySelector('[data-save]').addEventListener('click', () => {
    bar.remove();
    onSave();
  });
  bar.querySelector('[data-discard]').addEventListener('click', () => {
    bar.remove();
    onDiscard();
  });
}

/* add source dialog */

function openAddSource() {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const dialog = document.createElement('div');
  dialog.className = 'dialog';
  document.body.append(scrim, dialog);
  const close = () => {
    scrim.remove();
    dialog.remove();
  };
  scrim.addEventListener('click', close);

  const stepProviders = () => {
    dialog.innerHTML = `
      <header><h3>Add a source</h3><p>Pick where your team writes today. You choose what to import next.</p></header>
      <div class="d-body"><div class="provider-grid">${PROVIDERS.map((provider) => `<button class="provider" data-p="${provider.id}"><span class="tile">${provider.glyph}</span><span>${provider.name}<small>${provider.hint}</small></span></button>`).join('')}</div></div>
      <footer><button class="btn outline sm" data-close>Cancel</button></footer>`;
    dialog.querySelector('[data-close]').addEventListener('click', close);
    $$('[data-p]', dialog).forEach((button) =>
      button.addEventListener('click', () =>
        stepConnecting(PROVIDERS.find((provider) => provider.id === button.dataset.p))
      )
    );
  };

  const stepConnecting = (provider) => {
    dialog.innerHTML = `<header><h3>Connecting to ${provider.name}…</h3><p>Approve access in the window that opened.</p></header><div class="d-body"><div class="thinking"><i></i><i></i><i></i></div></div><footer></footer>`;
    setTimeout(() => stepPick(provider), 900);
  };

  const stepPick = (provider) => {
    const folders = structuredClone(DRIVE_FOLDERS).map((folder, index) => ({ ...folder, on: index < 2 }));
    const draw = () => {
      const total = folders.filter((folder) => folder.on).reduce((sum, folder) => sum + folder.pages, 0);
      dialog.innerHTML = `
        <header><h3>Choose what to import from ${provider.name}</h3><p>You can change this later in the source's settings.</p></header>
        <div class="d-body">
          ${folders.map((folder, index) => `<div class="check-row" data-f="${index}"><span class="cbox ${folder.on ? 'on' : ''}">${folder.on ? icon('check', 11) : ''}</span>${folder.name}<span class="n">${folder.pages} pages</span></div>`).join('')}
          <div class="field"><label>Import into</label><select class="select" id="into"><option value="new">New space: ${provider.name}</option>${SPACES.map((space) => `<option value="${space.id}">${space.name}</option>`).join('')}</select></div>
        </div>
        <footer><button class="btn outline sm" data-close>Cancel</button><button class="btn primary sm" data-go ${total ? '' : 'disabled'}>Import ${total} pages</button></footer>`;
      dialog.querySelector('[data-close]').addEventListener('click', close);
      $$('[data-f]', dialog).forEach((row) =>
        row.addEventListener('click', () => {
          folders[Number(row.dataset.f)].on = !folders[Number(row.dataset.f)].on;
          draw();
        })
      );
      dialog.querySelector('[data-go]').addEventListener('click', () => {
        const into = $('#into', dialog).value;
        close();
        startImport(
          provider,
          folders.filter((folder) => folder.on),
          total,
          into
        );
      });
    };
    draw();
  };

  stepProviders();
}

function startImport(provider, folders, total, into) {
  let spaceId = into;
  if (into === 'new') {
    spaceId = provider.id;
    SPACES.push({ id: spaceId, name: provider.name, icon: 'document', visibility: 'team', source: provider.id });
    state.site.vis[spaceId] = 'team';
  }

  const source = {
    id: provider.id,
    name: provider.name,
    glyph: provider.glyph,
    account: 'halden.com',
    status: 'importing',
    done: 0,
    pages: total,
    lastSync: '',
    schedule: 'daily',
    restrictions: true,
    spaces: folders.map((folder) => ({
      key: folder.key,
      name: folder.name,
      pages: folder.pages,
      sync: true,
      into: spaceId
    })),
    activity: []
  };
  state.sources.push(source);
  location.hash = '#/sources';
  render();

  const timer = setInterval(() => {
    source.done = Math.min(total, source.done + Math.ceil(total / 8));
    if (source.done >= total) {
      clearInterval(timer);
      source.status = 'synced';
      source.lastSync = 'just now';
      source.activity.unshift({
        when: 'Just now',
        summary: `${total} pages imported`,
        items: folders.map((folder) => `${folder.name} — ${folder.pages} pages`)
      });
      folders.forEach((folder) =>
        PAGES.push({
          id: `${provider.id}-${folder.key}`,
          space: spaceId,
          parent: null,
          title: folder.name,
          owner: ME,
          updatedBy: ME,
          updated: 'just now',
          status: 'published',
          verify: { state: 'none' },
          source: { kind: provider.id, path: folder.name }
        })
      );
      state.openTree.add(`space:${spaceId}`);
      toast(`${total} pages imported from ${provider.name}`);
    }
    const route = parseRoute();
    if (route.view === 'sources') renderSources();
    renderSidebar();
  }, 650);
}

/* ------------------------------------------------------------------ site */

function renderSite() {
  if (!state.siteDraft) state.siteDraft = structuredClone(state.site);
  const draft = state.siteDraft;
  const pageCount = (spaceId) => PAGES.filter((page) => page.space === spaceId).length;
  const toggle = (key, title, hint) =>
    `<div class="s-row"><div class="grow"><b>${title}</b><small>${hint}</small></div><button class="switch ${draft[key] ? 'on' : ''}" data-flag="${key}"></button></div>`;

  $('#main').innerHTML = `
    <div class="page-actions"><a class="btn secondary" href="public.html" target="_blank">${icon('external', 14)}View site</a></div>
    <div class="scroll"><div class="settings">
      <h1>Help site</h1>
      <p class="lede">Publish spaces as a site your customers and learners can search and read. Nothing is public until you choose it here.</p>

      <section class="s-sec"><h2>Address</h2>
        <div class="s-card">
          <div class="s-row"><div class="grow"><div class="addr"><span>https://</span><input id="domain" value="${escapeHtml(draft.domain)}" /></div></div><span class="muted">${icon('check', 14)} Connected</span></div>
          <div class="s-row"><div class="grow"><small>Also available at halden.classroomio.com/help</small></div></div>
        </div>
      </section>

      <section class="s-sec"><h2>Who can read each space</h2><p>Members are people with an account in your academy. Drafts are never shown.</p>
        <div class="s-card">${SPACES.map(
          (space) =>
            `<div class="s-row">${icon(space.icon)}<div class="grow"><b>${space.name}</b><small>${pageCount(space.id)} pages${space.source ? ` · synced from ${sourceName(space.source)}` : ''}</small></div><select class="select" data-vis="${space.id}">${Object.entries(
              VISIBILITY
            )
              .map(
                ([key, value]) =>
                  `<option value="${key}" ${draft.vis[space.id] === key ? 'selected' : ''}>${value.label}</option>`
              )
              .join('')}</select></div>`
        ).join('')}</div>
      </section>

      <section class="s-sec"><h2>On the site</h2>
        <div class="s-card">
          ${toggle('askAi', 'Ask AI', 'Readers can ask a question. Answers use only pages that reader can see, and link to each one.')}
          ${toggle('courses', 'Related courses', 'When a lesson cites a page, the page links to that course.')}
          ${toggle('updated', 'Show when a page was last updated', 'Verified pages also show who verified them.')}
        </div>
      </section>

      <section class="s-sec"><h2>Appearance</h2>
        <div class="s-card"><div class="s-row"><div class="grow"><b>Uses your academy theme</b><small>Logo, colours and fonts come from your landing page.</small></div><button class="btn ghost sm" onclick="toast('Opens Landing page settings')">Edit theme</button></div></div>
      </section>
    </div></div>`;

  const dirty = () =>
    renderSaveBar(
      JSON.stringify(draft) !== JSON.stringify(state.site),
      () => {
        state.site = structuredClone(draft);
        toast('Help site updated');
        renderSidebar();
      },
      () => {
        state.siteDraft = null;
        renderSite();
      }
    );
  $('#domain').addEventListener('input', (event) => {
    draft.domain = event.target.value;
    dirty();
  });
  $$('[data-vis]').forEach((select) =>
    select.addEventListener('change', () => {
      draft.vis[select.dataset.vis] = select.value;
      dirty();
    })
  );
  $$('[data-flag]').forEach((button) =>
    button.addEventListener('click', () => {
      draft[button.dataset.flag] = !draft[button.dataset.flag];
      button.classList.toggle('on', draft[button.dataset.flag]);
      dirty();
    })
  );
}

/* ------------------------------------------------------------------ ⌘K palette */

const ANSWERS = [
  {
    match: /outage|power|fuse/,
    pages: ['report-outage', 'during-outage'],
    text: 'Check your fuse box and ask a neighbour first [1]. If it is more than your home, report it from your account under <b>Report an outage</b>; you get a text when a crew is on the way [1]. Most outages are fixed within 4 hours, longer during storms [2].'
  },
  {
    match: /lock|tag|loto|isolat/,
    pages: ['lockout-tagout', 'ppe'],
    text: 'Shut the equipment down, isolate every energy source, and apply your own lock and tag to each isolation point [1]. Release stored energy and <b>wait 5 minutes</b> before testing for zero energy [1]. Only the person who applied a lock can remove it [1]. Wear the PPE listed for the voltage class [2].'
  },
  {
    match: /expens|claim|receipt|meal/,
    pages: ['expenses'],
    text: 'Claim within 30 days through the finance portal, with a receipt for anything over £25 [1]. Meals are covered up to £35 a day when you work away overnight [1]. <span class="muted">This page’s verification expired 3 weeks ago, so check with Ellena if it matters.</span>'
  },
  {
    match: /page|on.?call|incident|alert/,
    pages: ['on-call', 'runbooks'],
    text: 'Acknowledge within 5 minutes, post what you know in #incidents, then open the runbook linked from the alert [1]. If you are unsure whether it is an incident, treat it as one [1].'
  }
];

function openPalette(initial = '') {
  closePop();
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const pal = document.createElement('div');
  pal.className = 'palette';
  pal.innerHTML = `<div class="p-input">${icon('search', 18)}<input placeholder="Search pages, run a command, or ask a question…" value="${escapeHtml(initial)}" /></div><div class="p-body"></div>
    <div class="p-foot"><span><kbd>↑</kbd><kbd>↓</kbd>Move</span><span><kbd>↵</kbd>Open</span><span><kbd>esc</kbd>Close</span><span style="margin-left:auto">Ask anything with a question mark</span></div>`;
  document.body.append(scrim, pal);
  const input = $('input', pal);
  const body = $('.p-body', pal);
  let options = [];
  let sel = 0;

  const close = () => {
    scrim.remove();
    pal.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  scrim.addEventListener('click', close);

  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const isQuestion =
      q.endsWith('?') || q.split(/\s+/).length >= 3 || /^(how|what|when|where|why|who|can|do|does|is)\b/.test(q);
    const pages = (
      q
        ? PAGES.filter(
            (page) => page.title.toLowerCase().includes(q) || spaceById(page.space).name.toLowerCase().includes(q)
          )
        : PAGES.filter((page) => ['report-outage', 'lockout-tagout', 'on-call', 'expenses'].includes(page.id))
    ).slice(0, 6);
    const actions = [
      { label: 'New page', ic: 'compose', hint: 'C', run: () => createPage('eng') },
      { label: 'Add source', ic: 'sources', run: () => ((location.hash = '#/sources'), setTimeout(openAddSource, 50)) },
      { label: 'Needs review', ic: 'review', run: () => (location.hash = '#/pages/review') },
      { label: 'Help site settings', ic: 'globe', run: () => (location.hash = '#/site') },
      { label: 'Switch theme', ic: 'moon', run: toggleTheme }
    ].filter((action) => !q || action.label.toLowerCase().includes(q));

    options = [];
    let html = '';
    if (q && isQuestion) {
      options.push({ keep: true, run: () => showAnswer(input.value.trim()) });
      html += `<button class="item" data-o="0">${icon('sparkles')}<span>Ask: <b>${escapeHtml(input.value.trim())}</b></span><span class="where">Answers from your pages</span></button>`;
    }
    if (pages.length) html += `<div class="sec">${q ? 'Pages' : 'Recent'}</div>`;
    pages.forEach((page) => {
      html += `<button class="item" data-o="${options.length}">${icon('page')}<span>${escapeHtml(page.title)}</span><span class="where">${spaceById(page.space).name}</span></button>`;
      options.push({ run: () => (location.hash = `#/page/${page.id}`) });
    });
    if (actions.length) html += '<div class="sec">Actions</div>';
    actions.forEach((action) => {
      html += `<button class="item" data-o="${options.length}">${icon(action.ic)}<span>${action.label}</span>${action.hint ? `<span class="where"><kbd>${action.hint}</kbd></span>` : ''}</button>`;
      options.push({ run: action.run });
    });
    if (q && !isQuestion) {
      html += `<div class="sec">Ask</div><button class="item" data-o="${options.length}">${icon('sparkles')}<span>Ask about “${escapeHtml(input.value.trim())}”</span></button>`;
      options.push({ keep: true, run: () => showAnswer(input.value.trim()) });
    }
    body.innerHTML = html;
    sel = 0;
    highlight();
  };

  const highlight = () =>
    $$('.item[data-o]', body).forEach((item) => item.classList.toggle('sel', Number(item.dataset.o) === sel));

  const pick = (index) => {
    const option = options[index];
    if (!option) return;

    if (!option.keep) close();
    option.run();
  };

  const showAnswer = (question) => {
    const found = ANSWERS.find((answer) => answer.match.test(question.toLowerCase()));
    body.innerHTML = `<div class="answer"><div class="q">${icon('sparkles', 14)}${escapeHtml(question)}</div><div class="thinking"><i></i><i></i><i></i></div></div>`;
    options = [];
    setTimeout(() => {
      if (!found) {
        const closest = PAGES.slice(0, 3);
        body.innerHTML = `<div class="answer"><div class="q">${icon('sparkles', 14)}${escapeHtml(question)}</div><p>None of your pages answer this. The closest are below. If people keep asking, it might be worth a page.</p></div><div class="sec">Closest pages</div>${closest.map((page, index) => `<button class="item" data-o="${index}">${icon('page')}${page.title}<span class="where">${spaceById(page.space).name}</span></button>`).join('')}`;
        options = closest.map((page) => ({ run: () => (location.hash = `#/page/${page.id}`) }));
      } else {
        const text = found.text.replace(/\[(\d)\]/g, (_, n) => `<span class="cite" data-cite="${n - 1}">${n}</span>`);
        body.innerHTML = `<div class="answer"><div class="q">${icon('sparkles', 14)}${escapeHtml(question)}</div><p>${text}</p></div><div class="sec">Sources</div>${found.pages.map((id, index) => `<button class="item" data-o="${index}"><span class="cite">${index + 1}</span>${pageById(id).title}<span class="where">${spaceById(pageById(id).space).name}</span></button>`).join('')}`;
        options = found.pages.map((id) => ({ run: () => (location.hash = `#/page/${id}`) }));
        $$('[data-cite]', body).forEach((cite) =>
          cite.addEventListener('click', () => pick(Number(cite.dataset.cite)))
        );
      }
      sel = 0;
      highlight();
    }, 750);
  };

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      return close();
    }
    if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
      event.preventDefault();
      sel = (sel + (event.key === 'ArrowDown' ? 1 : -1) + options.length) % Math.max(options.length, 1);
      highlight();
      $('.item.sel', body)?.scrollIntoView({ block: 'nearest' });
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      pick(sel);
    }
  };

  document.addEventListener('keydown', onKey, true);
  input.addEventListener('input', draw);
  body.addEventListener('mousemove', (event) => {
    const item = event.target.closest('.item[data-o]');
    if (!item) return;

    sel = Number(item.dataset.o);
    highlight();
  });
  body.addEventListener('click', (event) => {
    const item = event.target.closest('.item[data-o]');
    if (item) pick(Number(item.dataset.o));
  });
  draw();
  input.focus();
}

/* ------------------------------------------------------------------ global keys + boot */

document.addEventListener('keydown', (event) => {
  const typing = event.target.closest?.('[contenteditable="true"], input, select, textarea');
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
    event.preventDefault();
    if (!$('.palette')) openPalette();
    return;
  }
  if (typing || $('.palette') || $('.dialog')) return;

  if (event.key === '/') {
    event.preventDefault();
    return openPalette();
  }
  if (event.key === ']' && parseRoute().view === 'page') toggleDetails();
  if (event.key.toLowerCase() === 'c' && !event.metaKey && !event.ctrlKey) {
    event.preventDefault();
    const route = parseRoute();
    createPage(route.page ? pageById(route.page).space : 'eng');
  }
  if (event.key === 'Escape') closePop();
});

window.addEventListener('hashchange', render);
initProtoBar('team');
renderRail();
render();
