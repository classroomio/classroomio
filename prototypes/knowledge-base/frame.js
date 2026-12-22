/* Dashboard frame: icon rail and app header, as in the shipped org shell. */

const RAIL_ITEMS = [
  ['home', 'Home'],
  ['grid', 'Dashboard'],
  ['chart', 'Stats'],
  'gap',
  ['course', 'Courses'],
  ['kb', 'Knowledge', true],
  ['cohorts', 'Cohorts'],
  ['paperclip', 'Media'],
  ['tag', 'Tags'],
  'gap',
  ['widgets', 'Widgets'],
  ['landing', 'Landing page'],
  'gap',
  ['users', 'Audience'],
  ['community', 'Community'],
  ['bot', 'AI agents']
];

const LOGO =
  '<svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true"><path d="M11 3a9 9 0 1 0 0 18v-6a3 3 0 1 1 0-6z" fill="var(--primary)"/><rect x="14" y="3" width="7" height="7" rx="3.5" fill="var(--primary)"/><rect x="14" y="14" width="7" height="7" rx="2" fill="var(--primary)"/></svg>';

function renderRail() {
  const items = RAIL_ITEMS.map((item) => {
    if (item === 'gap') return '<span class="rail-gap"></span>';

    const [name, label, active] = item;
    const href = active ? '#/pages' : '#';
    const onclick = active ? '' : `onclick="toast('${label} — the rest of the dashboard');return false"`;
    return `<a href="${href}" class="${active ? 'active' : ''}" data-tip="${label}" ${onclick}>${icon(name, 17)}</a>`;
  }).join('');
  $('#rail').innerHTML =
    `<span class="rail-logo">${LOGO}</span>${items}<span class="rail-foot"><span class="me">AO</span></span>`;
}

/** Renders the app header. `crumbs` is [{ label, href? }]; the last one is the current page. */
function renderAppHeader(crumbs) {
  const trail = crumbs
    .map((crumb, index) => {
      const isLast = index === crumbs.length - 1;
      if (isLast) return `<span class="here" id="crumb-here">${escapeHtml(crumb.label)}</span>`;

      return `<a href="${crumb.href}">${escapeHtml(crumb.label)}</a>`;
    })
    .join(icon('chevronRight', 14));

  const circumference = 2 * Math.PI * 14;
  $('#app-head').innerHTML = `
    <button class="icon-btn" data-tip="Toggle sidebar">${icon('sidebar')}</button>
    <span class="vsep"></span>
    <button class="org-chip"><span class="initials">H</span>Halden${icon('chevronDown', 14)}</button>
    <span class="head-crumbs">${icon('chevronRight', 14)}${trail}</span>
    <span class="spacer"></span>
    <span class="ring" data-tip="Setup 83% done"><svg width="34" height="34" viewBox="0 0 34 34"><circle cx="17" cy="17" r="14" fill="none" stroke="var(--border)" stroke-width="3"/><circle cx="17" cy="17" r="14" fill="none" stroke="var(--success)" stroke-width="3" stroke-dasharray="${circumference}" stroke-dashoffset="${circumference * 0.17}" stroke-linecap="round"/></svg>83%</span>
    <a class="head-btn" href="public.html" target="_blank">Your Academy${icon('external', 15)}</a>
    <button class="head-search" id="head-search">${icon('search', 15)}<span>Search</span><kbd>⌘</kbd><kbd>K</kbd></button>
    <button class="head-bell" data-tip="Notifications">${icon('bell', 16)}</button>`;
  $('#head-search').addEventListener('click', () => openPalette());
}

function setHeaderHere(label) {
  const here = $('#crumb-here');
  if (here) here.textContent = label;
}
