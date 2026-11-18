/*
 * site-runtime.js — the tiny behaviour layer of a published site (no framework):
 * mega-menu / dropdowns, mobile hamburger, FAQ + curriculum accordions, form success state,
 * cookie banner, carousel arrows, scroll animations. Used by public-home.html and the editor's Preview mode.
 */
(function () {
  function init(root) {
    root = root || document;
    var closeMenus = function () {
      root.querySelectorAll('.has-menu.open').forEach(function (m) {
        m.classList.remove('open');
        m.querySelector('.sb-nav-btn').setAttribute('aria-expanded', 'false');
      });
    };
    root.querySelectorAll('.has-menu').forEach(function (menu) {
      var btn = menu.querySelector('.sb-nav-btn'),
        timer;
      var open = function () {
        clearTimeout(timer);
        closeMenus();
        menu.classList.add('open');
        btn.setAttribute('aria-expanded', 'true');
      };
      btn.addEventListener('click', function (e) {
        e.stopPropagation();
        if (matchMedia('(hover:hover)').matches) return open();
        menu.classList.contains('open') ? closeMenus() : open();
      });
      menu.addEventListener('mouseenter', function () {
        if (matchMedia('(hover:hover)').matches) open();
      });
      menu.addEventListener('mouseleave', function () {
        timer = setTimeout(closeMenus, 180);
      });
    });
    document.addEventListener('click', function (e) {
      if (!e.target.closest('.has-menu')) closeMenus();
    });
    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') closeMenus();
    });

    root.querySelectorAll('.sb-burger').forEach(function (b) {
      b.addEventListener('click', function () {
        var menu = b.closest('.sb-header').querySelector('.sb-mobile-menu');
        menu.hidden = !menu.hidden;
        b.innerHTML = IC(menu.hidden ? 'menu' : 'x');
        b.setAttribute('aria-label', menu.hidden ? 'Open menu' : 'Close menu');
      });
    });

    root.querySelectorAll('.sb-faq').forEach(function (faq) {
      faq.addEventListener('click', function (e) {
        var q = e.target.closest('.sb-faq-q');
        if (!q) return;
        var item = q.parentElement,
          willOpen = !item.classList.contains('open');
        if (faq.dataset.multi !== '1')
          faq.querySelectorAll('.sb-faq-item.open').forEach(function (i) {
            i.classList.remove('open');
            i.querySelector('.sb-faq-q').setAttribute('aria-expanded', 'false');
          });
        item.classList.toggle('open', willOpen);
        q.setAttribute('aria-expanded', String(willOpen));
      });
    });

    root.querySelectorAll('.sb-form').forEach(function (f) {
      f.addEventListener('submit', function (e) {
        e.preventDefault();
        f.querySelector('.sb-form-ok').hidden = false;
        f.querySelector('.sb-form-fields').style.display = 'none';
        f.querySelector('button[type=submit]').style.display = 'none';
      });
    });

    root.querySelectorAll('.sb-cookie [data-cookie]').forEach(function (b) {
      b.addEventListener('click', function () {
        b.closest('.sb-cookie').remove();
      });
    });

    root.querySelectorAll('.sb-carousel').forEach(function (c) {
      var track = c.querySelector('.sb-carousel-track');
      c.querySelectorAll('.sb-carousel-ctl button').forEach(function (b, i) {
        b.addEventListener('click', function () {
          track.scrollBy({ left: (i ? 1 : -1) * 360, behavior: 'smooth' });
        });
      });
    });

    var anim = root.querySelectorAll('.sb-anim');
    if (anim.length && 'IntersectionObserver' in window) {
      var io = new IntersectionObserver(
        function (es) {
          es.forEach(function (en) {
            if (en.isIntersecting) {
              en.target.classList.add('in');
              io.unobserve(en.target);
            }
          });
        },
        { threshold: 0.12 }
      );
      anim.forEach(function (a) {
        io.observe(a);
      });
    } else
      anim.forEach(function (a) {
        a.classList.add('in');
      });
  }
  window.SiteRuntime = { init: init };
})();
