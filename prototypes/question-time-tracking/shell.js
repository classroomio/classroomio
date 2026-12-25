(function () {
  var I = function (d) {
    return '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor">' + d + '</svg>';
  };
  var nav = [
    [
      '',
      I(
        '<rect x="3" y="3" width="7" height="7" rx="1"/><rect x="14" y="3" width="7" height="7" rx="1"/><rect x="3" y="14" width="7" height="7" rx="1"/><rect x="14" y="14" width="7" height="7" rx="1"/>'
      ) + 'Dashboard',
      '#'
    ],
    [
      '',
      I(
        '<line x1="18" y1="20" x2="18" y2="10"/><line x1="12" y1="20" x2="12" y2="4"/><line x1="6" y1="20" x2="6" y2="14"/>'
      ) + 'Analytics',
      'analytics-hardest.html'
    ],
    [
      'Content',
      I(
        '<path d="M4 19.5A2.5 2.5 0 0 1 6.5 17H20"/><path d="M6.5 2H20v20H6.5A2.5 2.5 0 0 1 4 19.5v-15A2.5 2.5 0 0 1 6.5 2z"/>'
      ) + 'Courses',
      'exercise-summary.html'
    ],
    [
      'People',
      I('<path d="M17 21v-2a4 4 0 0 0-4-4H5a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>') + 'Audience',
      '#'
    ]
  ];
  var page = document.body.dataset.nav || '';
  var html = '<div class="brand"><div class="brand-mark">A</div><div class="brand-name">Acme Academy</div></div>';
  nav.forEach(function (n) {
    if (n[0]) html += '<div class="nav-label">' + n[0] + '</div>';
    html += '<a class="nav-item' + (n[2] === page ? ' active' : '') + '" href="' + n[2] + '">' + n[1] + '</a>';
  });
  html +=
    '<div class="sidebar-foot"><div class="avatar">JD</div><div class="who"><div class="nm">Jordan Diallo</div><div class="rl">Admin</div></div></div>';
  var side = document.getElementById('side');
  if (side) side.innerHTML = html;
  var theme = document.getElementById('theme');
  if (theme)
    theme.onclick = function () {
      localStorage.cioTheme = document.documentElement.classList.toggle('dark') ? 'dark' : 'light';
    };
})();
