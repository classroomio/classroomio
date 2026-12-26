(function () {
  const esc = (value) =>
    String(value).replace(/[&<>"]/g, (char) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[char]);

  const PLAY = '<svg viewBox="0 0 24 24" fill="currentColor" stroke="none"><path d="M8 5v14l11-7z"/></svg>';
  const ARROW_L = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m15 18-6-6 6-6"/></svg>';
  const ARROW_R = '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="m9 18 6-6-6-6"/></svg>';

  const formatDate = (iso) =>
    new Date(iso + 'T00:00:00').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

  const tagNames = (video) => video.tags.map((id) => (window.VR.tag(id) || { name: id }).name);

  function thumb(video, extraClass) {
    const letterbox = video.aspect === '9:16';
    if (letterbox) {
      return `<div class="vr-thumb vr-letter ${extraClass || ''}"><i class="vr-pane" style="background:${video.grad}"></i><span class="vr-play">${PLAY}</span><span class="vr-dur">${video.dur}</span></div>`;
    }
    return `<div class="vr-thumb ${extraClass || ''}" style="background:${video.grad}"><span class="vr-play">${PLAY}</span><span class="vr-dur">${video.dur}</span></div>`;
  }

  function card(video) {
    const meta = [tagNames(video)[0], formatDate(video.date)].filter(Boolean).join(' · ');
    return `<a class="vr-card" href="public-video-watch.html">${thumb(video)}<div class="vr-body"><h3>${esc(video.title)}</h3><p class="vr-meta">${esc(meta)}</p></div></a>`;
  }

  function short(video) {
    return `<a class="vr-short" href="public-video-watch.html"><div class="vr-sthumb" style="background:${video.grad}"><span class="vr-play">${PLAY}</span><span class="vr-dur">${video.dur}</span><h3>${esc(video.title)}</h3></div></a>`;
  }

  function listItem(video) {
    const chips = tagNames(video)
      .map((name) => `<span class="vr-tag">${esc(name)}</span>`)
      .join('');
    return `<a class="vr-item" href="public-video-watch.html">${thumb(video)}<div class="vr-body"><h3>${esc(video.title)}</h3><p class="vr-desc">${esc(video.desc)}</p><div class="vr-tags">${chips}</div><p class="vr-meta">${formatDate(video.date)}</p></div></a>`;
  }

  function stage(video) {
    const chips = tagNames(video)
      .map((name) => `<span class="vr-tag vr-tag-on">${esc(name)}</span>`)
      .join('');
    const pane = video.aspect === '9:16' ? `<i class="vr-pane" style="background:${video.grad}"></i>` : '';
    const surface = video.aspect === '9:16' ? 'background: oklch(0.22 0 0)' : `background:${video.grad}`;
    return `<a class="vr-stage ${video.aspect === '9:16' ? 'vr-letter' : ''}" href="public-video-watch.html" style="${surface}">${pane}<span class="vr-bigplay">${PLAY}</span><span class="vr-dur">${video.dur}</span><div class="vr-cap"><div class="vr-tags">${chips}</div><h3>${esc(video.title)}</h3><p>${esc(video.desc)}</p></div></a>`;
  }

  function strip(video, index, active) {
    return `<button class="vr-chip ${active ? 'on' : ''}" data-i="${index}" type="button">${thumb(video)}<span class="vr-chip-t">${esc(video.title)}</span></button>`;
  }

  function sideItem(video) {
    return `<a class="vr-side" href="public-video-watch.html">${thumb(video)}<div class="vr-body"><h3>${esc(video.title)}</h3><p class="vr-meta">${formatDate(video.date)}</p></div></a>`;
  }

  function body(layout, items, rowId) {
    if (layout === 'carousel') {
      return `<div class="vr-track vr-carousel" data-track>${items.map(card).join('')}</div>`;
    }
    if (layout === 'shorts') {
      return `<div class="vr-track vr-shorts" data-track>${items.map(short).join('')}</div>`;
    }
    if (layout === 'grid') {
      return `<div class="vr-grid">${items.map(card).join('')}</div>`;
    }
    if (layout === 'list') {
      return `<div class="vr-list">${items.map(listItem).join('')}</div>`;
    }
    if (layout === 'spotlight') {
      const [first, ...rest] = items;
      return `<div class="vr-spot">${stage(first)}<div class="vr-spot-side">${rest.slice(0, 3).map(sideItem).join('')}</div></div>`;
    }
    const strips = items.map((video, index) => strip(video, index, index === 0)).join('');
    return `<div class="vr-wide" data-wide="${rowId}">${stage(items[0])}<div class="vr-strip">${strips}</div></div>`;
  }

  function rowHtml(row, vids, options) {
    const items = window.VR.resolve(row, vids);
    if (items.length === 0) {
      if (options && options.showEmpty) {
        return `<section class="vr-row" data-row="${row.id}"><div class="vr-head"><div><h2>${esc(row.title)}</h2></div></div><div class="vr-empty">No videos yet. This row is hidden on your live site until it has at least one.</div></section>`;
      }
      return '';
    }
    const scrolls = row.layout === 'carousel' || row.layout === 'shorts';
    const controls = scrolls
      ? `<div class="vr-ctrl"><button type="button" data-dir="-1" aria-label="Previous">${ARROW_L}</button><button type="button" data-dir="1" aria-label="Next">${ARROW_R}</button></div>`
      : '';
    const seeAll = row.seeAll
      ? `<a class="vr-all" href="public-videos-index.html">See all<svg viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M5 12h14M12 5l7 7-7 7"/></svg></a>`
      : '';
    const desc = row.desc ? `<p class="vr-sub">${esc(row.desc)}</p>` : '';
    return `<section class="vr-row" data-row="${row.id}"><div class="vr-head"><div><h2>${esc(row.title)}</h2>${desc}</div><div class="vr-right">${seeAll}${controls}</div></div>${body(row.layout, items, row.id)}</section>`;
  }

  function renderRows(rows, vids, options) {
    return rows.map((row) => rowHtml(row, vids, options)).join('');
  }

  function bind(root, getState) {
    root.addEventListener('click', (event) => {
      const arrow = event.target.closest('[data-dir]');
      if (arrow) {
        const track = arrow.closest('.vr-row').querySelector('[data-track]');
        track.scrollBy({ left: Number(arrow.dataset.dir) * track.clientWidth * 0.8, behavior: 'smooth' });
        return;
      }
      const chip = event.target.closest('.vr-chip');
      if (chip) {
        const wide = chip.closest('[data-wide]');
        const { rows, vids } = getState();
        const row = rows.find((item) => item.id === wide.dataset.wide);
        const items = window.VR.resolve(row, vids);
        const next = items[Number(chip.dataset.i)];
        wide.querySelector('.vr-stage').outerHTML = stage(next);
        wide.querySelectorAll('.vr-chip').forEach((node) => node.classList.toggle('on', node === chip));
      }
    });
  }

  window.VRRender = { renderRows, bind, esc, PLAY };
})();
