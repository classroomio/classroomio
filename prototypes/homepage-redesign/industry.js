(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('[data-numbered]').forEach((list) => {
    const rows = [...list.querySelectorAll('.in-row')];
    const media = list.closest('.in-grid').querySelector('.in-media');
    const images = media ? [...media.querySelectorAll('img')] : [];
    const showImage = (index) =>
      images.forEach((image) => image.classList.toggle('on', Number(image.dataset.i) === index));
    const openRow = (index) => {
      rows.forEach((row, rowIndex) => {
        const open = rowIndex === index;
        row.classList.toggle('open', open);
        row.querySelector('.in-head').setAttribute('aria-expanded', String(open));
      });
      showImage(index);
    };
    rows.forEach((row, index) => {
      row.querySelector('.in-head').addEventListener('click', () => openRow(index));
      row.addEventListener('pointerenter', () => showImage(index));
    });
    list.addEventListener('pointerleave', () => {
      const openIndex = rows.findIndex((row) => row.classList.contains('open'));
      showImage(Math.max(0, openIndex));
    });
  });

  document.querySelectorAll('.ia-statement').forEach((statement) => {
    const words = statement.textContent.trim().split(/\s+/);
    statement.innerHTML = words.map((word) => `<span class="w">${word}</span>`).join(' ');
    const spans = [...statement.querySelectorAll('.w')];
    if (reduceMotion) {
      spans.forEach((span) => span.classList.add('on'));
      return;
    }

    const paint = () => {
      const box = statement.getBoundingClientRect();
      const start = window.innerHeight * 0.85;
      const end = window.innerHeight * 0.35;
      const progress = Math.min(1, Math.max(0, (start - box.top) / (start - end + box.height * 0.5)));
      const lit = Math.round(progress * spans.length);
      spans.forEach((span, index) => span.classList.toggle('on', index < lit));
    };
    paint();
    window.addEventListener('scroll', paint, { passive: true });
    window.addEventListener('resize', paint);
  });

  const heroImage = document.querySelector('.ih-bg');
  if (heroImage && !reduceMotion) {
    const shift = () => {
      const offset = Math.min(window.scrollY, 500) * 0.12;
      heroImage.style.setProperty('--py', `${offset.toFixed(1)}px`);
    };
    shift();
    window.addEventListener('scroll', shift, { passive: true });
  }
})();
