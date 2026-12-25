/* Public help site: what a visitor or a signed-in member reads. */

const site = { viewer: 'visitor' };

const readableSpaces = () =>
  SPACES.filter(
    (space) => space.visibility === 'public' || (site.viewer === 'member' && space.visibility === 'members')
  );
const publicPages = () =>
  PAGES.filter((page) => page.status === 'published' && readableSpaces().some((space) => space.id === page.space));
const findPage = (id) => publicPages().find((page) => page.id === id);
const spaceOf = (page) => SPACES.find((space) => space.id === page.space);

function renderProtoSlot() {
  $('.pb-slot').innerHTML =
    `<span class="pb-group"><span class="pb-label">Viewing as</span><button data-viewer="visitor" class="${site.viewer === 'visitor' ? 'on' : ''}">Visitor</button><button data-viewer="member" class="${site.viewer === 'member' ? 'on' : ''}">Signed-in member</button></span>`;
  $$('[data-viewer]').forEach((button) =>
    button.addEventListener('click', () => {
      site.viewer = button.dataset.viewer;
      renderProtoSlot();
      renderSite();
    })
  );
}

function renderSite() {
  const id = location.hash.replace(/^#\/?/, '');
  const page = findPage(id);
  $('#site-head').innerHTML = `
    <a class="brand" href="#"><span class="ws-mark">H</span>Halden <span class="muted">Help</span></a>
    <button class="search-trigger" id="search">${icon('search', 15)}<span>Search or ask a question</span><kbd>⌘K</kbd></button>
    <span class="spacer"></span>
    ${site.viewer === 'member' ? '<span class="avatar" title="Signed in">JD</span>' : '<button class="btn ghost">Sign in</button>'}`;
  $('#search').addEventListener('click', () => openSiteSearch());

  if (!page) return renderHome();

  const blocks = BLOCKS[page.id] || defaultBlocks(page);
  const headings = blocks.filter((block) => block.t === 'h2');
  const trail = [];
  let parent = page.parent ? PAGES.find((item) => item.id === page.parent) : null;
  while (parent) {
    trail.unshift(parent);
    parent = parent.parent ? PAGES.find((item) => item.id === parent.parent) : null;
  }
  const course = page.usedIn?.[0] ? COURSES[page.usedIn[0].course] : null;
  const verified =
    page.verify.state === 'ok' ? ` · ${icon('verified', 14)} Verified by ${PEOPLE[page.owner].name}` : '';

  $('#site').innerHTML = `
    <nav class="site-nav">${navHtml(page.id)}</nav>
    <main class="site-main"><article class="doc">
      <div class="site-crumbs">${[spaceOf(page).name, ...trail.map((item) => item.title)].map(escapeHtml).join(' <span class="faint">/</span> ')}</div>
      <h1 class="doc-title">${escapeHtml(page.title)}</h1>
      <div class="site-meta">Updated ${page.updated}${verified}</div>
      <div class="blocks">${blocks.map((block) => `<div class="blk ${block.t}">${blockInner(block, false)}</div>`).join('')}</div>
      ${course ? `<div class="learn-card"><span class="file-ic">${icon('book', 18)}</span><div><b>Learn this in a course</b><small>${course.title} · ${course.lessons} lessons</small></div><button class="btn secondary">Start course</button></div>` : ''}
      <div class="helpful">Did this answer your question?<button class="btn outline sm" data-helpful>Yes</button><button class="btn outline sm" data-helpful>No</button></div>
    </article></main>
    <aside class="toc">${headings.length ? `<h5>On this page</h5>${headings.map((block) => `<a href="#${page.id}" data-anchor="${slugify(block.text)}">${escapeHtml(block.text)}</a>`).join('')}` : ''}</aside>`;

  wireSite();
  $$('[data-anchor]').forEach((link) =>
    link.addEventListener('click', (event) => {
      event.preventDefault();
      document.getElementById(link.dataset.anchor)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    })
  );
  $$('[data-helpful]').forEach((button) =>
    button.addEventListener('click', () => toast('Thanks. Your answer goes to the page owner.'))
  );
  window.scrollTo(0, 0);
}

function navHtml(activeId) {
  const tree = (space, parentId, depth) =>
    publicPages()
      .filter((page) => page.space === space.id && page.parent === parentId)
      .map(
        (page) =>
          `<a class="tree-row ${page.id === activeId ? 'active' : ''}" href="#${page.id}" style="padding-left:${6 + depth * 14}px"><span class="label">${escapeHtml(page.title)}</span></a>${tree(space, page.id, depth + 1)}`
      )
      .join('');
  const sections = readableSpaces()
    .map((space) => `<div class="side-label">${space.name}</div>${tree(space, null, 0)}`)
    .join('');
  const locked =
    site.viewer === 'visitor'
      ? `<div class="lock-note">${icon('lock', 14)}<span>Sign in to see pages for Halden field staff.</span></div>`
      : '';
  return sections + locked;
}

function renderHome() {
  const groups = readableSpaces()
    .map((space) => {
      const tops = publicPages().filter((page) => page.space === space.id && page.parent === null);
      const links = tops.flatMap((top) => [top, ...publicPages().filter((page) => page.parent === top.id)]).slice(0, 6);
      return `<div><h3>${icon(space.icon, 15)}${space.name}</h3>${links.map((page) => `<a href="#${page.id}">${escapeHtml(page.title)}</a>`).join('')}</div>`;
    })
    .join('');

  $('#site').innerHTML = `<div style="grid-column:1/-1"><div class="home">
      <h1>How can we help?</h1>
      <p class="lede">Search Halden's help pages, or ask a question in your own words.</p>
      <button class="search-trigger" id="home-search">${icon('search', 16)}<span>Why is my power out?</span><kbd>⌘K</kbd></button>
      <div class="home-grid">${groups}</div>
    </div></div>`;
  $('#home-search').addEventListener('click', () => openSiteSearch());
  wireSite();
}

function wireSite() {
  $$('.pg-link').forEach((link) => link.addEventListener('click', () => (location.hash = link.dataset.page)));
}

const SITE_ANSWERS = [
  {
    match: /outage|power|fuse|electric/,
    pages: ['report-outage', 'during-outage'],
    text: 'First check your fuse box and ask a neighbour whether their power is off too [1]. If it is more than your home, sign in and choose <b>Report an outage</b>. We text you when a crew is on the way [1]. Most outages are fixed within 4 hours; storms can take longer [2].'
  },
  {
    match: /bill|pay|charge/,
    pages: ['understand-bill'],
    text: 'Your bill shows a standing charge per day plus what you used, read from your smart meter [1].'
  },
  {
    match: /meter|reading/,
    pages: ['read-meter'],
    text: 'Your smart meter sends readings to us automatically. To read it yourself, press the blue button until you see the number marked kWh [1].'
  },
  {
    match: /lock|tag|isolat/,
    pages: ['lockout-tagout'],
    members: true,
    text: 'Isolate every energy source and apply your own lock and tag to each point. Release stored energy and wait 5 minutes before testing for zero energy [1].'
  }
];

function openSiteSearch() {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  const pal = document.createElement('div');
  pal.className = 'palette';
  pal.innerHTML = `<div class="p-input">${icon('search', 18)}<input placeholder="Search or ask a question…" /></div><div class="p-body"></div><div class="p-foot"><span><kbd>↵</kbd>Open</span><span><kbd>esc</kbd>Close</span><span style="margin-left:auto">Answers come only from these help pages</span></div>`;
  document.body.append(scrim, pal);
  const input = $('input', pal);
  const body = $('.p-body', pal);
  const close = () => {
    scrim.remove();
    pal.remove();
    document.removeEventListener('keydown', onKey, true);
  };
  const go = (id) => {
    close();
    location.hash = id;
  };

  const draw = () => {
    const q = input.value.trim().toLowerCase();
    const pages = (
      q
        ? publicPages().filter((page) => page.title.toLowerCase().includes(q))
        : publicPages().filter((page) => page.parent)
    ).slice(0, 6);
    const ask = q
      ? `<button class="item sel" data-ask>${icon('sparkles')}<span>Ask: <b>${escapeHtml(input.value.trim())}</b></span></button>`
      : '';
    body.innerHTML = `${ask}${pages.length ? `<div class="sec">${q ? 'Pages' : 'Popular'}</div>` : ''}${pages.map((page, index) => `<button class="item ${!q && index === 0 ? 'sel' : ''}" data-go="${page.id}">${icon('page')}<span>${escapeHtml(page.title)}</span><span class="where">${spaceOf(page).name}</span></button>`).join('')}`;
    $('[data-ask]', body)?.addEventListener('click', () => answer(input.value.trim()));
    $$('[data-go]', body).forEach((item) => item.addEventListener('click', () => go(item.dataset.go)));
  };

  const answer = (question) => {
    body.innerHTML = `<div class="answer"><div class="q">${icon('sparkles', 14)}${escapeHtml(question)}</div><div class="thinking"><i></i><i></i><i></i></div></div>`;
    setTimeout(() => {
      const found = SITE_ANSWERS.find(
        (item) => item.match.test(question.toLowerCase()) && (!item.members || site.viewer === 'member')
      );
      if (!found) {
        body.innerHTML = `<div class="answer"><div class="q">${icon('sparkles', 14)}${escapeHtml(question)}</div><p>I couldn't find this in Halden's help pages. You can <a class="pg-link">contact support</a> and a person will reply.</p></div>`;
        return;
      }
      const text = found.text.replace(
        /\[(\d)\]/g,
        (_, n) => `<span class="cite" data-go="${found.pages[n - 1]}">${n}</span>`
      );
      body.innerHTML = `<div class="answer"><div class="q">${icon('sparkles', 14)}${escapeHtml(question)}</div><p>${text}</p></div><div class="sec">Sources</div>${found.pages.map((id, index) => `<button class="item" data-go="${id}"><span class="cite">${index + 1}</span>${escapeHtml(PAGES.find((page) => page.id === id).title)}</button>`).join('')}`;
      $$('[data-go]', body).forEach((item) => item.addEventListener('click', () => go(item.dataset.go)));
    }, 800);
  };

  const onKey = (event) => {
    if (event.key === 'Escape') {
      event.preventDefault();
      close();
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      const selected = $('.item.sel', body);
      if (selected?.dataset.go) go(selected.dataset.go);
      else if (input.value.trim()) answer(input.value.trim());
    }
  };

  scrim.addEventListener('click', close);
  document.addEventListener('keydown', onKey, true);
  input.addEventListener('input', draw);
  draw();
  input.focus();
}

document.addEventListener('keydown', (event) => {
  if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k' && !$('.palette')) {
    event.preventDefault();
    openSiteSearch();
  }
});

window.addEventListener('hashchange', renderSite);
initProtoBar('public');
renderProtoSlot();
renderSite();
