(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const escapeHtml = (text) =>
    text.replace(/[&<>"]/g, (character) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[character]);

  /**
   * Copies text to the clipboard and adds a class to the element for a short time.
   */
  const copyWithFeedback = (text, element, className) => {
    const done = () => {
      element.classList.add(className);
      setTimeout(() => element.classList.remove(className), 1600);
    };
    if (navigator.clipboard) {
      navigator.clipboard.writeText(text).then(done, done);
      return;
    }

    done();
  };

  const blogGrid = document.querySelector('[data-blog-grid]');
  if (blogGrid) {
    const cards = [...blogGrid.querySelectorAll('.b-card')];
    const chips = [...document.querySelectorAll('[data-blog-chips] button')];
    const search = document.querySelector('[data-blog-search]');
    const empty = document.querySelector('[data-blog-empty]');
    const featured = new Set(cards.filter((card) => card.classList.contains('feat')));
    const more = document.querySelector('[data-blog-more]');
    const pageSize = 9;
    let expanded = false;
    const urlFilter = new URLSearchParams(window.location.search).get('filter');
    let category = urlFilter && chips.some((chip) => chip.dataset.filter === urlFilter) ? urlFilter : 'all';
    if (category !== 'all') {
      chips.forEach((chip) => chip.classList.toggle('on', chip.dataset.filter === category));
    }
    const apply = () => {
      const query = search.value.trim().toLowerCase();
      const browsingAll = category === 'all' && !query;
      let shown = 0;
      const limit = pageSize - (browsingAll ? featured.size : 0);
      cards.forEach((card) => {
        const match =
          (category === 'all' || card.dataset.cat.split(' ').includes(category)) &&
          (!query || card.dataset.q.includes(query)) &&
          !(browsingAll && featured.has(card));
        card.classList.toggle('feat', browsingAll && featured.has(card));
        card.classList.toggle('hide', !match);
        card.classList.toggle('more', match && !expanded && shown >= limit);
        card.classList.remove('pop');
        if (match) {
          card.style.setProperty('--n', String(shown));
          void card.offsetWidth;
          card.classList.add('pop');
          shown += 1;
        }
      });
      empty.hidden = shown > 0;
      if (more) more.hidden = expanded || shown <= limit;
    };
    if (more) {
      more.querySelector('button').addEventListener('click', () => {
        expanded = true;
        apply();
      });
    }
    chips.forEach((chip) =>
      chip.addEventListener('click', () => {
        category = chip.dataset.filter;
        chips.forEach((other) => other.classList.toggle('on', other === chip));
        apply();
      })
    );
    search.addEventListener('input', apply);
    apply();
  }

  const progress = document.querySelector('.a-progress i');
  if (progress) {
    const body = document.querySelector('.a-body');
    const tocLinks = [...document.querySelectorAll('.a-toc a')];
    const headings = tocLinks.map((link) => document.querySelector(link.getAttribute('href'))).filter(Boolean);
    const update = () => {
      const box = body.getBoundingClientRect();
      const total = box.height - window.innerHeight * 0.6;
      const read = Math.min(1, Math.max(0, -box.top / Math.max(1, total)));
      progress.style.setProperty('--p', read.toFixed(3));
      let current = 0;
      headings.forEach((heading, index) => {
        if (heading.getBoundingClientRect().top < 140) current = index;
      });
      tocLinks.forEach((link, index) => link.classList.toggle('on', index === current));
    };
    update();
    window.addEventListener('scroll', update, { passive: true });
  }

  document
    .querySelectorAll('[data-copy-link]')
    .forEach((button) =>
      button.addEventListener('click', () => copyWithFeedback(window.location.href, button, 'done'))
    );

  const changelog = document.querySelector('.cl-feed');
  if (changelog) {
    const releases = [...changelog.querySelectorAll('.cl-rel')];
    const months = [...changelog.querySelectorAll('.cl-month')];
    const keys = [...document.querySelectorAll('.cl-key')];
    const legend = document.querySelector('.cl-legend');
    const search = document.querySelector('[data-cl-search]');
    const empty = document.querySelector('[data-cl-empty]');
    const active = new Set();
    const apply = () => {
      const query = search ? search.value.trim().toLowerCase() : '';
      let shown = 0;
      releases.forEach((release) => {
        const kinds = release.dataset.kinds.split(' ');
        const kindMatch = !active.size || kinds.some((kind) => active.has(kind));
        const textMatch = !query || release.dataset.q.includes(query);
        const visible = kindMatch && textMatch;
        release.classList.toggle('hide', !visible);
        release
          .querySelectorAll('.cl-items li')
          .forEach((item) => item.classList.toggle('dim', active.size > 0 && !active.has(item.dataset.k)));
        if (visible) shown += 1;
      });
      months.forEach((month) => month.classList.toggle('hide', !month.querySelector('.cl-rel:not(.hide)')));
      legend.classList.toggle('filtering', active.size > 0);
      empty.hidden = shown > 0;
    };
    keys.forEach((key) =>
      key.addEventListener('click', () => {
        const kind = key.dataset.kind;
        if (active.has(kind)) active.delete(kind);
        else active.add(kind);
        key.setAttribute('aria-pressed', String(active.has(kind)));
        apply();
      })
    );
    if (search) search.addEventListener('input', apply);

    const spyLinks = [...document.querySelectorAll('[data-spy]')];
    const spy = () => {
      let current = spyLinks[0] && spyLinks[0].dataset.spy;
      months.forEach((month) => {
        if (!month.classList.contains('hide') && month.getBoundingClientRect().top < 160) current = month.id;
      });
      spyLinks.forEach((link) => link.classList.toggle('on', link.dataset.spy === current));
    };
    spy();
    window.addEventListener('scroll', spy, { passive: true });

    document.querySelectorAll('[data-copy-anchor]').forEach((link) =>
      link.addEventListener('click', (event) => {
        event.preventDefault();
        const url = `${window.location.origin}${window.location.pathname}${link.getAttribute('href')}`;
        history.replaceState(null, '', link.getAttribute('href'));
        copyWithFeedback(url, link, 'copied');
      })
    );
  }

  const zoomLayer = document.querySelector('[data-zoom-layer]');
  if (zoomLayer) {
    const zoomImage = zoomLayer.querySelector('img');
    const closeZoom = () => (zoomLayer.hidden = true);
    document.querySelectorAll('[data-zoom]').forEach((figure) =>
      figure.addEventListener('click', () => {
        const image = figure.querySelector('img');
        zoomImage.src = image.src;
        zoomImage.alt = image.alt;
        zoomLayer.hidden = false;
      })
    );
    zoomLayer.addEventListener('click', closeZoom);
    document.addEventListener('keydown', (event) => {
      if (event.key === 'Escape') closeZoom();
    });
  }

  const helpBox = document.querySelector('[data-help-search]');
  if (helpBox && window.HELP_INDEX) {
    const input = helpBox.querySelector('[data-help-input]');
    const results = helpBox.querySelector('[data-help-results]');
    let selected = 0;
    let matches = [];
    const highlight = (title, words) => {
      let safe = escapeHtml(title);
      words.forEach((word) => {
        if (word.length < 2) return;

        safe = safe.replace(new RegExp(`(${word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')})`, 'ig'), '<mark>$1</mark>');
      });
      return safe;
    };
    const render = () => {
      const query = input.value.trim().toLowerCase();
      if (!query) {
        results.hidden = true;
        return;
      }

      const words = query.split(/\s+/);
      matches = window.HELP_INDEX.map((item) => {
        const haystack = `${item.t} ${item.c}`.toLowerCase();
        const score = words.reduce(
          (total, word) => total + (haystack.includes(word) ? (item.t.toLowerCase().includes(word) ? 2 : 1) : -10),
          0
        );
        return { item, score };
      })
        .filter((entry) => entry.score > 0)
        .sort((first, second) => second.score - first.score)
        .slice(0, 8)
        .map((entry) => entry.item);
      selected = 0;
      results.innerHTML = matches.length
        ? matches
            .map(
              (item, index) =>
                `<a href="${item.u}" class="${index === 0 ? 'on' : ''}" role="option"><span>${highlight(item.t, words)}</span><small>${escapeHtml(item.c)}</small></a>`
            )
            .join('')
        : `<p>No guides match “${escapeHtml(input.value.trim())}”. Try a single word, like “domain”.</p>`;
      results.hidden = false;
    };
    const move = (step) => {
      const links = [...results.querySelectorAll('a')];
      if (!links.length) return;

      selected = (selected + step + links.length) % links.length;
      links.forEach((link, index) => link.classList.toggle('on', index === selected));
      links[selected].scrollIntoView({ block: 'nearest' });
    };
    input.addEventListener('input', render);
    input.addEventListener('focus', render);
    input.addEventListener('keydown', (event) => {
      if (event.key === 'ArrowDown') {
        event.preventDefault();
        move(1);
      }
      if (event.key === 'ArrowUp') {
        event.preventDefault();
        move(-1);
      }
      if (event.key === 'Enter') {
        const link = results.querySelectorAll('a')[selected];
        if (link) window.location.href = link.href;
      }
      if (event.key === 'Escape') results.hidden = true;
    });
    document.addEventListener('click', (event) => {
      if (!helpBox.contains(event.target)) results.hidden = true;
    });
    document.addEventListener('keydown', (event) => {
      if (
        event.key === '/' &&
        document.activeElement !== input &&
        !['INPUT', 'TEXTAREA'].includes(document.activeElement.tagName)
      ) {
        event.preventDefault();
        input.focus();
      }
    });
    document.querySelectorAll('[data-fill]').forEach((chip) =>
      chip.addEventListener('click', () => {
        input.value = chip.dataset.fill;
        input.focus();
        render();
      })
    );
    const fromUrl = new URLSearchParams(window.location.search).get('q');
    if (fromUrl) {
      input.value = fromUrl;
      setTimeout(() => {
        input.focus();
        render();
      }, 400);
    }
  }

  document.querySelectorAll('[data-expand]').forEach((button) =>
    button.addEventListener('click', () => {
      const card = button.closest('.h-card');
      const open = card.classList.toggle('open');
      button.setAttribute('aria-expanded', String(open));
    })
  );

  const roadmapTabs = [...document.querySelectorAll('.rm-tabs button')];
  roadmapTabs.forEach((tab) =>
    tab.addEventListener('click', () => {
      roadmapTabs.forEach((other) => other.classList.toggle('on', other === tab));
      document
        .querySelectorAll('.rm-col')
        .forEach((column) => column.classList.toggle('on', column.dataset.col === tab.dataset.col));
    })
  );

  const notFound = document.querySelector('[data-nf]');
  if (notFound) {
    const ring = notFound.querySelector('.nf-ring');
    const percent = notFound.querySelector('[data-nf-pct]');
    const quiz = notFound.querySelector('[data-nf-quiz]');
    const result = notFound.querySelector('[data-nf-result]');
    const options = [...quiz.querySelectorAll('button')];
    let current = 0;
    let target = 0;
    const setPercent = (value) => {
      target = Math.max(0, Math.min(100, value));
    };
    const tick = () => {
      current += (target - current) * 0.12;
      ring.style.setProperty('--pct', (current / 100).toFixed(3));
      percent.textContent = `${Math.round(current)}%`;
      requestAnimationFrame(tick);
    };
    requestAnimationFrame(tick);

    notFound.addEventListener('pointermove', (event) => {
      const box = notFound.getBoundingClientRect();
      const x = (event.clientX - box.left) / box.width - 0.5;
      const y = (event.clientY - box.top) / box.height - 0.5;
      if (!reduceMotion) {
        notFound.style.setProperty('--mx', x.toFixed(3));
        notFound.style.setProperty('--my', y.toFixed(3));
      }
      if (!quiz.classList.contains('done')) setPercent(Math.round((1 - Math.min(1, Math.hypot(x, y) * 2)) * 40));
    });
    notFound.addEventListener('pointerleave', () => {
      notFound.style.setProperty('--mx', '0');
      notFound.style.setProperty('--my', '0');
      if (!quiz.classList.contains('done')) setPercent(0);
    });

    const burst = (originX, originY) => {
      if (reduceMotion) return;

      const colours = ['#0542cc', '#16a34a', '#f59e0b', '#ea6a2a', '#7c3aed'];
      for (let index = 0; index < 26; index += 1) {
        const piece = document.createElement('i');
        const angle = (Math.PI * 2 * index) / 26;
        const distance = 70 + Math.random() * 90;
        piece.className = 'nf-burst';
        piece.style.left = `${originX}px`;
        piece.style.top = `${originY}px`;
        piece.style.background = colours[index % colours.length];
        piece.style.setProperty('--tx', `${Math.cos(angle) * distance}px`);
        piece.style.setProperty('--ty', `${Math.sin(angle) * distance}px`);
        piece.style.setProperty('--r', `${Math.random() * 360}deg`);
        document.body.append(piece);
        setTimeout(() => piece.remove(), 1000);
      }
    };
    const choose = (button) => {
      if (quiz.classList.contains('done')) return;

      quiz.classList.add('done');
      button.classList.add('picked');
      setPercent(100);
      const box = ring.getBoundingClientRect();
      burst(box.left + box.width / 2, box.top + box.height / 2);
      result.textContent = `Good answer. Score 1/1. Taking you to ${button.querySelector('span').textContent.toLowerCase()}…`;
      setTimeout(() => (window.location.href = button.dataset.go), 1400);
    };
    options.forEach((button) => button.addEventListener('click', () => choose(button)));
    ring.addEventListener('click', () => setPercent(target >= 100 ? 0 : target + 25));
    document.addEventListener('keydown', (event) => {
      if (document.activeElement && document.activeElement.tagName === 'INPUT') return;

      const match = options.find((button) => button.dataset.key === event.key.toUpperCase());
      if (match) choose(match);
    });
  }
})();

(() => {
  document.querySelectorAll('[data-newsletter]').forEach((form) => {
    const input = form.querySelector('input');
    const note = (form.closest('.nlb') || form).querySelector('[data-nl-note]');
    form.addEventListener('submit', (event) => {
      event.preventDefault();
      if (!input.checkValidity() || !input.value.trim()) {
        form.classList.add('bad');
        form.closest('.nlb') && form.closest('.nlb').classList.add('bad');
        note.textContent = 'Enter a valid email address.';
        return;
      }

      form.classList.remove('bad');
      form.classList.add('done');
      if (form.closest('.nlb')) {
        form.closest('.nlb').classList.remove('bad');
        form.closest('.nlb').classList.add('done');
      }
      note.textContent = 'You’re subscribed. Thanks for signing up.';
    });
    input.addEventListener('input', () => {
      form.classList.remove('bad');
      if (form.closest('.nlb')) form.closest('.nlb').classList.remove('bad');
    });
  });
})();
