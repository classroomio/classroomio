(function () {
  var meta = window.PROTO || {};
  var STORAGE_KEY = 'checkInProtoHighlight';
  var highlight = localStorage.getItem(STORAGE_KEY) !== 'off';

  function apply() {
    document.documentElement.classList.toggle('proto-highlight', highlight);
  }

  function goTo(file) {
    if (file) location.href = file;
  }

  document.addEventListener(
    'click',
    function (event) {
      if (event.target.closest('.proto-panel')) return;

      var target = event.target.closest('[data-go]');
      if (target) {
        event.preventDefault();
        event.stopPropagation();
        goTo(target.getAttribute('data-go'));
        return;
      }

      var toggle = event.target.closest('[data-proto-pick]');
      if (toggle) {
        var group = toggle.getAttribute('data-proto-pick');
        document.querySelectorAll('[data-proto-pick="' + group + '"]').forEach(function (node) {
          node.classList.toggle('proto-picked', node === toggle);
        });
        var label = toggle.getAttribute('data-proto-label');
        document.querySelectorAll('[data-proto-label-for="' + group + '"]').forEach(function (node) {
          node.textContent = node.getAttribute('data-proto-prefix') + label;
        });
        document.querySelectorAll('[data-proto-enable="' + group + '"]').forEach(function (node) {
          node.removeAttribute('disabled');
          node.classList.remove('proto-disabled');
        });
        event.preventDefault();
        return;
      }

      var anchor = event.target.closest('a[href]');
      if (anchor && anchor.getAttribute('href') !== '#') event.preventDefault();
    },
    true
  );

  document.addEventListener('submit', function (event) {
    event.preventDefault();
  });

  document.addEventListener('keydown', function (event) {
    if (event.target.closest('input, textarea, [contenteditable]')) return;
    if (event.key === 'ArrowRight') goTo(meta.next);
    if (event.key === 'ArrowLeft') goTo(meta.prev);
  });

  function panel() {
    var root = document.createElement('div');
    root.className = 'proto-panel';
    var collapsed = sessionStorage.getItem('checkInProtoCollapsed') === '1';
    root.innerHTML =
      '<div class="proto-head"><span class="proto-step">' +
      (meta.group || '') +
      ' · ' +
      meta.step +
      ' of ' +
      meta.total +
      '</span><button class="proto-collapse" type="button" aria-label="Collapse">' +
      (collapsed ? '+' : '–') +
      '</button></div>' +
      '<div class="proto-body"><div class="proto-title">' +
      (meta.title || '') +
      '</div><p class="proto-note">' +
      (meta.note || '') +
      '</p>' +
      '<div class="proto-actions"><a class="proto-btn" href="index.html">All screens</a>' +
      '<label class="proto-check"><input type="checkbox" ' +
      (highlight ? 'checked' : '') +
      '> Highlight</label>' +
      '<span class="proto-spacer"></span>' +
      (meta.prev ? '<a class="proto-btn" href="' + meta.prev + '">←</a>' : '') +
      (meta.next ? '<a class="proto-btn proto-primary" href="' + meta.next + '">Next →</a>' : '') +
      '</div></div>';
    root.classList.toggle('proto-collapsed', collapsed);
    root.querySelector('input').addEventListener('change', function (event) {
      highlight = event.target.checked;
      localStorage.setItem(STORAGE_KEY, highlight ? 'on' : 'off');
      apply();
    });
    root.querySelector('.proto-collapse').addEventListener('click', function () {
      var next = !root.classList.contains('proto-collapsed');
      root.classList.toggle('proto-collapsed', next);
      sessionStorage.setItem('checkInProtoCollapsed', next ? '1' : '0');
      this.textContent = next ? '+' : '–';
    });
    document.body.appendChild(root);
  }

  function scrollToTarget() {
    if (!meta.scrollTo) return;
    var node = document.querySelector(meta.scrollTo);
    if (!node) return;
    var scroller = node.closest('main') || document.scrollingElement;
    node.scrollIntoView({ block: 'start' });
    if (scroller && scroller.scrollBy) scroller.scrollBy(0, -24);
  }

  function ready() {
    apply();
    if (meta.step) panel();
    scrollToTarget();
  }

  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', ready);
  else ready();
})();
