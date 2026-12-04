(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

  const nav = document.getElementById('nav');
  const updateNav = () => nav?.classList.toggle('scrolled', window.scrollY > 8);
  window.addEventListener('scroll', updateNav, { passive: true });
  updateNav();

  const dropdowns = [...document.querySelectorAll('.dd')];
  const closeDropdowns = (except) => {
    dropdowns.forEach((dropdown) => {
      if (dropdown === except) return;

      dropdown.querySelector('.dd-btn').setAttribute('aria-expanded', 'false');
      dropdown.querySelector('.dd-menu').hidden = true;
    });
  };
  dropdowns.forEach((dropdown) => {
    const button = dropdown.querySelector('.dd-btn');
    const menu = dropdown.querySelector('.dd-menu');
    button.addEventListener('click', (event) => {
      event.stopPropagation();
      const willOpen = menu.hidden;
      closeDropdowns(dropdown);
      menu.hidden = !willOpen;
      button.setAttribute('aria-expanded', String(willOpen));
    });
  });
  document.addEventListener('click', (event) => {
    if (!event.target.closest('.dd')) closeDropdowns();
  });
  document.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') closeDropdowns();
  });

  const onEnter = new Map();
  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add('in');
        revealObserver.unobserve(entry.target);
        const callback = onEnter.get(entry.target);
        if (callback) callback();
      });
    },
    { threshold: 0.18, rootMargin: '0px 0px -40px 0px' }
  );
  document.querySelectorAll('[data-rv]').forEach((element) => revealObserver.observe(element));

  const brands = [
    {
      name: 'Northwind',
      word: 'Northwind',
      tag: 'There’s learning. And there’s learning inside your product.',
      use: 'Customer education',
      domain: 'learn.northwind.io',
      mark: 'm-nw',
      palette: { deep: '#0c4f47', soft: '#d9f3ec', acc: '#18c9ac', rib: '#9ff0dd' },
      card: { kick: 'Course', title: 'Get more out of Northwind', meta: '8 lessons · 40 min', button: 'Continue' },
      text: 'A software company teaching customers how to use its product. The academy sits on Northwind’s own web address, in its logo and colours, and customers sign in straight from the Northwind app without a second password.',
      chips: ['Your own web address', 'Sign in from your app', 'Brand colours']
    },
    {
      name: 'Fieldline',
      word: 'Fieldline',
      tag: 'There’s safety training. And there’s training your crews finish.',
      use: 'Safety training',
      domain: 'academy.fieldline.co',
      mark: 'm-fl',
      palette: { deep: '#5a1f04', soft: '#f6e2d3', acc: '#ff6a1a', rib: '#ffc49f' },
      card: { kick: 'Certificate', title: 'Forklift basics', meta: 'Passed · 96%', button: 'Download' },
      text: 'A manufacturer training crews on site safety. Every worker who passes gets a certificate with Fieldline’s logo and colours on it, ready to show a site inspector.',
      chips: ['Branded certificates', 'Your logo', 'Pass marks']
    },
    {
      name: 'Peakline',
      word: 'Peakline',
      tag: 'There’s certifying. And there’s certifying under your name.',
      use: 'Partner certification',
      domain: 'partners.peakline.com',
      mark: 'm-pk',
      palette: { deep: '#0f3d24', soft: '#dcefe1', acc: '#1fb85a', rib: '#a6ecc0' },
      card: {
        kick: 'Partner programme',
        title: 'Certified partner 2026',
        meta: '3 of 3 courses done',
        button: 'View badge'
      },
      text: 'A company certifying the resellers who sell its product. Partners see Peakline’s brand from the first invite email to the final certificate, and never see ours.',
      chips: ['Branded emails', 'Certificates', 'Your own web address']
    },
    {
      name: 'Kora Health',
      word: 'Kora',
      tag: 'There’s onboarding. And there’s onboarding that welcomes.',
      use: 'Staff onboarding',
      domain: 'learn.korahealth.org',
      mark: 'm-ko',
      palette: { deep: '#0542cc', soft: '#eaf0fd', acc: '#5b8af5', rib: '#c3d4ff' },
      card: {
        kick: 'Sign in',
        title: 'Welcome to Kora Learning',
        meta: 'Use your Kora work account',
        button: 'Continue'
      },
      text: 'A clinic onboarding new nurses. Staff sign in with their Kora work account and land on a welcome banner, in the language Kora chose for them.',
      chips: ['Work account sign-in', 'Welcome banner', 'Learner language']
    },
    {
      name: 'Lumen Studio',
      word: 'Lumen',
      tag: 'There’s a cohort. And there’s a community around it.',
      use: 'Cohort programmes',
      domain: 'learn.lumen.studio',
      mark: 'm-lu',
      palette: { deep: '#3d2c00', soft: '#f6ecc8', acc: '#e0a800', rib: '#ffe07a' },
      card: { kick: 'Cohort', title: 'Cohort 4 starts Thursday', meta: 'Live · Thu 6pm', button: 'Join' },
      text: 'A design studio running live cohorts. Lumen switched on the community tab so learners can share work, and hid the tabs this group doesn’t need.',
      chips: ['Community', 'Show or hide tabs', 'Live lessons']
    }
  ];

  const hero = document.getElementById('hero');
  const heroStage = document.getElementById('stage');
  const caption = document.getElementById('ba-cap');
  const badge = hero.querySelector('.ba-badge');
  const badgeUse = badge.querySelector('use');
  const picksRow = document.getElementById('st-picks-row');
  const posterCards = [...heroStage.querySelectorAll('.tc')];
  const markUses = [...heroStage.querySelectorAll('.t-mark')];
  const posterParts = {
    use: [document.getElementById('t-use'), document.getElementById('t-use2')],
    domain: [document.getElementById('t-dom'), document.getElementById('t-dom2')],
    tag: [document.getElementById('t-tag'), document.getElementById('t-tag2')]
  };
  const captionParts = {
    count: document.getElementById('cap-count'),
    use: document.getElementById('cap-use'),
    name: document.getElementById('cap-name'),
    domain: document.getElementById('cap-domain'),
    text: document.getElementById('cap-text'),
    chips: document.getElementById('cap-chips')
  };
  const autoplayDelay = 5200;

  const pickButtons = brands.map((brand, index) => {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'st-pick';
    button.setAttribute('aria-label', `Show ${brand.name}`);
    button.innerHTML = `<svg aria-hidden="true"><use href="#${brand.mark}"/></svg><svg class="ring" viewBox="0 0 48 48" aria-hidden="true"><circle cx="24" cy="24" r="22" pathLength="1"/></svg>`;
    button.addEventListener('click', () => {
      heroStage.classList.add('manual');
      showBrand(index);
      scheduleNext(autoplayDelay * 2);
    });
    picksRow.append(button);

    return button;
  });

  function restartClass(element, className) {
    element.classList.remove(className);
    void element.offsetWidth;
    element.classList.add(className);
  }

  function renderCaption(brand, index) {
    captionParts.count.textContent = `${String(index + 1).padStart(2, '0')} / ${String(brands.length).padStart(2, '0')}`;
    captionParts.use.textContent = brand.use;
    captionParts.name.textContent = brand.name;
    captionParts.domain.textContent = brand.domain;
    captionParts.text.textContent = brand.text;
    captionParts.chips.innerHTML = '';
    brand.chips.forEach((label) => {
      const chip = document.createElement('li');
      chip.textContent = label;
      captionParts.chips.append(chip);
    });
    caption.classList.remove('swap');
  }

  function renderPosters(brand) {
    posterParts.use.forEach((element) => (element.textContent = brand.use));
    posterParts.domain.forEach((element) => (element.textContent = brand.domain));
    posterParts.tag.forEach((element) => (element.textContent = brand.tag));
    markUses.forEach((use) => use.setAttribute('href', `#${brand.mark}`));
    heroStage.classList.remove('swap');
  }

  const waveColors = { from: '#5b8af5', to: '#eaf0fd' };
  let activeIndex = -1;
  function showBrand(index) {
    if (index === activeIndex) return;

    const firstRender = activeIndex === -1;
    activeIndex = index;
    const brand = brands[index];
    pickButtons.forEach((button, buttonIndex) => {
      const isActive = buttonIndex === index;
      button.classList.toggle('on', isActive);
      button.setAttribute('aria-pressed', String(isActive));
    });
    pickButtons[index].style.setProperty('--dur', `${autoplayDelay}ms`);
    restartClass(pickButtons[index], 'on');

    if (firstRender) {
      badgeUse.setAttribute('href', `#${brand.mark}`);
      renderPosters(brand);
      renderCaption(brand, index);
      return;
    }

    restartClass(badge, 'spin');
    setTimeout(() => badgeUse.setAttribute('href', `#${brand.mark}`), 300);
    heroStage.classList.add('swap');
    caption.classList.add('swap');
    setTimeout(() => renderPosters(brand), 300);
    setTimeout(() => renderCaption(brand, index), 260);
  }

  let autoplayTimer = null;
  let stageHovered = false;
  let heroVisible = true;
  function scheduleNext(delay = autoplayDelay) {
    clearTimeout(autoplayTimer);
    if (reduceMotion) return;

    autoplayTimer = setTimeout(() => {
      if (heroStage.classList.contains('manual') && stageHovered) {
        scheduleNext(1200);
        return;
      }
      if (stageHovered || !heroVisible) {
        scheduleNext(1200);
        return;
      }

      heroStage.classList.remove('manual');
      showBrand((activeIndex + 1) % brands.length);
      scheduleNext();
    }, delay);
  }

  function step(direction) {
    heroStage.classList.add('manual');
    showBrand((activeIndex + direction + brands.length) % brands.length);
    scheduleNext(autoplayDelay * 2);
  }

  document.getElementById('reel-next').addEventListener('click', () => step(1));
  document.getElementById('reel-prev').addEventListener('click', () => step(-1));
  heroStage.addEventListener('pointerenter', () => {
    stageHovered = true;
    heroStage.classList.add('paused');
  });
  heroStage.addEventListener('pointerleave', () => {
    stageHovered = false;
    heroStage.classList.remove('paused');
  });

  const wave = document.getElementById('wave');
  const waveContext = wave.getContext('2d');
  const wavePointer = { x: 0.5, y: 0.5, active: 0 };
  let waveWidth = 0;
  let waveHeight = 0;
  function sizeWave() {
    const ratio = Math.min(window.devicePixelRatio || 1, 2);
    waveWidth = wave.clientWidth;
    waveHeight = wave.clientHeight;
    wave.width = Math.max(1, Math.round(waveWidth * ratio));
    wave.height = Math.max(1, Math.round(waveHeight * ratio));
    waveContext.setTransform(ratio, 0, 0, ratio, 0, 0);
  }
  function mixHex(from, to, amount) {
    const parse = (hex) => [1, 3, 5].map((offset) => parseInt(hex.slice(offset, offset + 2), 16));
    const [r1, g1, b1] = parse(from);
    const [r2, g2, b2] = parse(to);

    return `rgb(${Math.round(r1 + (r2 - r1) * amount)},${Math.round(g1 + (g2 - g1) * amount)},${Math.round(b1 + (b2 - b1) * amount)})`;
  }
  function drawWave(time) {
    if (waveWidth <= 0 || waveHeight <= 0) return;

    waveContext.clearRect(0, 0, waveWidth, waveHeight);
    const rows = 18;
    const columns = 15;
    const seconds = time / 1000;
    for (let row = 0; row < rows; row++) {
      const depth = row / (rows - 1);
      const rowY = waveHeight * (0.04 + depth * depth * 0.98);
      const size = 2.2 + depth * 8.5;
      const spacing = waveWidth / columns;
      const color = mixHex(waveColors.from, waveColors.to, Math.min(1, depth * 1.1));
      waveContext.fillStyle = color;
      for (let column = -1; column <= columns; column++) {
        const baseX = column * spacing + (row % 2 ? spacing / 2 : 0);
        const dx = baseX / waveWidth - wavePointer.x;
        const dy = rowY / waveHeight - wavePointer.y;
        const pull = Math.exp(-(dx * dx + dy * dy) * 14) * 18 * wavePointer.active;
        const swell = Math.sin(baseX * 0.018 + seconds * 1.4 + row * 0.55) * (3 + depth * 7);
        const x = baseX;
        const y = rowY + swell - pull;
        const grow = 1 + (pull / 18) * 0.9;
        waveContext.beginPath();
        waveContext.moveTo(x - size * grow * 0.5, y);
        waveContext.lineTo(x + size * grow * 0.5, y);
        waveContext.lineTo(x, y + size * grow * 0.85);
        waveContext.closePath();
        waveContext.fill();
      }
    }
  }
  function waveFrame(time) {
    if (heroVisible) drawWave(time);
    if (!reduceMotion) requestAnimationFrame(waveFrame);
  }
  wave.addEventListener('pointermove', (event) => {
    const box = wave.getBoundingClientRect();
    if (!box.width || !box.height) return;

    wavePointer.x = (event.clientX - box.left) / box.width;
    wavePointer.y = (event.clientY - box.top) / box.height;
    wavePointer.active = 1;
  });
  wave.addEventListener('pointerleave', () => {
    wavePointer.active = 0;
  });
  new ResizeObserver(() => {
    sizeWave();
    drawWave(performance.now());
  }).observe(wave);

  new IntersectionObserver((entries) => {
    heroVisible = entries[0].isIntersecting;
  }).observe(heroStage);

  showBrand(0);
  sizeWave();
  requestAnimationFrame(waveFrame);
  requestAnimationFrame(() => hero.classList.add('in'));
  scheduleNext(autoplayDelay + 1800);
})();

(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.querySelectorAll('.fc-media').forEach((media) => {
    media.addEventListener('pointermove', (event) => {
      const box = media.getBoundingClientRect();
      media.style.setProperty('--px', ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
      media.style.setProperty('--py', ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
    });
    media.addEventListener('pointerleave', () => {
      media.style.setProperty('--px', '0');
      media.style.setProperty('--py', '0');
    });
  });

  const brandMedia = document.getElementById('fc-brand');
  if (brandMedia) {
    const swatches = [...brandMedia.querySelectorAll('.fc-sw button')];
    const hexLabel = document.getElementById('fc-hex');
    let swatchIndex = 0;
    let swatchTimer = null;
    const pickSwatch = (index) => {
      swatchIndex = (index + swatches.length) % swatches.length;
      swatches.forEach((swatch, swatchPosition) => swatch.classList.toggle('on', swatchPosition === swatchIndex));
      const colour = swatches[swatchIndex].dataset.c;
      brandMedia.style.setProperty('--acc', colour);
      hexLabel.textContent = colour.toUpperCase();
    };
    const startCycle = () => {
      clearInterval(swatchTimer);
      if (reduceMotion) return;

      swatchTimer = setInterval(() => pickSwatch(swatchIndex + 1), 2600);
    };
    swatches.forEach((swatch, index) =>
      swatch.addEventListener('click', () => {
        pickSwatch(index);
        clearInterval(swatchTimer);
      })
    );
    new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) startCycle();
        else clearInterval(swatchTimer);
      },
      { threshold: 0.3 }
    ).observe(brandMedia);
  }

  const feed = document.getElementById('gc-feed');
  if (feed) {
    const card = feed.closest('.fc-media');
    const items = [...feed.querySelectorAll('.gc-n')];
    const slots = items.length;
    let positions = items.map((_, itemIndex) => (itemIndex + 3) % slots);
    let tickTimer = null;
    let hovering = false;
    let visible = false;

    const paint = () => items.forEach((item, itemIndex) => (item.dataset.p = String(positions[itemIndex])));
    const advance = (steps) => {
      positions = positions.map((position) => (position + steps) % slots);
      paint();
    };
    const schedule = () => {
      clearInterval(tickTimer);
      if (reduceMotion || hovering || !visible) return;

      tickTimer = setInterval(() => advance(1), 2600);
    };

    paint();
    items.forEach((item, itemIndex) =>
      item.addEventListener('click', () => {
        const steps = (3 - positions[itemIndex] + slots) % slots;
        if (steps) advance(steps);
        schedule();
      })
    );
    card.addEventListener('pointerenter', () => {
      hovering = true;
      schedule();
    });
    card.addEventListener('pointerleave', () => {
      hovering = false;
      schedule();
    });
    new IntersectionObserver(
      ([entry]) => {
        visible = entry.isIntersecting;
        schedule();
      },
      { threshold: 0.3 }
    ).observe(card);
  }
})();

(() => {
  const track = document.querySelector('.marq-track');
  if (!track || track.children.length > 1) return;
  const copy = track.firstElementChild.cloneNode(true);
  copy.setAttribute('aria-hidden', 'true');
  track.appendChild(copy);
})();
