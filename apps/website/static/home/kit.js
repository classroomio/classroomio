(() => {
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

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

  /**
   * Runs `start` while the element is on screen and `stop` when it leaves.
   */
  const whileVisible = (element, start, stop) => {
    new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) start();
        else stop();
      },
      { threshold: 0.25 }
    ).observe(element);
  };

  /**
   * Calls `tick` on an interval only while the element is visible.
   */
  const loopWhileVisible = (element, tick, everyMs) => {
    let timer = null;
    const stop = () => {
      clearInterval(timer);
      timer = null;
    };
    const start = () => {
      if (reduceMotion || timer) return;

      timer = setInterval(tick, everyMs);
    };
    whileVisible(element, start, stop);
    return { start, stop };
  };

  const revealObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        entry.target.classList.add('in');
        revealObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.15, rootMargin: '0px 0px -40px 0px' }
  );
  document.querySelectorAll('[data-rv]').forEach((element) => revealObserver.observe(element));

  const heroes = document.querySelectorAll('[data-hero]');
  setTimeout(() => heroes.forEach((hero) => hero.classList.add('in')), 80);

  const formatNumber = (value, decimals) =>
    value.toLocaleString('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals });

  /**
   * Animates an element's text from 0 to its data-count value.
   */
  const countUp = (element) => {
    const target = parseFloat(element.dataset.count);
    const decimals = (element.dataset.count.split('.')[1] || '').length;
    const prefix = element.dataset.prefix || '';
    const suffix = element.dataset.suffix || '';
    if (reduceMotion) {
      element.textContent = prefix + formatNumber(target, decimals) + suffix;
      return;
    }

    const started = performance.now();
    const duration = 1400;
    const frame = (now) => {
      const progress = Math.min(1, (now - started) / duration);
      const eased = 1 - Math.pow(1 - progress, 3);
      element.textContent = prefix + formatNumber(target * eased, decimals) + suffix;
      if (progress < 1) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };
  const countObserver = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (!entry.isIntersecting) return;

        countUp(entry.target);
        countObserver.unobserve(entry.target);
      });
    },
    { threshold: 0.4 }
  );
  document.querySelectorAll('[data-count]').forEach((element) => countObserver.observe(element));

  document.querySelectorAll('[data-cycle]').forEach((group) => {
    const items = [...group.children].filter((child) => !child.hasAttribute('data-skip'));
    let index = Math.max(
      0,
      items.findIndex((item) => item.classList.contains('on'))
    );
    const paint = () => items.forEach((item, itemIndex) => item.classList.toggle('on', itemIndex === index));
    paint();
    loopWhileVisible(
      group,
      () => {
        index = (index + 1) % items.length;
        paint();
        group.dispatchEvent(new CustomEvent('cycle', { detail: { index, item: items[index] } }));
      },
      Number(group.dataset.cycle) || 1800
    );
  });

  document.querySelectorAll('[data-type]').forEach((element) => {
    const phrases = element.dataset.type.split('|');
    let phraseIndex = 0;
    let charIndex = 0;
    let deleting = false;
    let timer = null;
    const step = () => {
      const phrase = phrases[phraseIndex];
      if (!deleting) {
        charIndex += 1;
        element.textContent = phrase.slice(0, charIndex);
        if (charIndex >= phrase.length) {
          deleting = phrases.length > 1;
          timer = setTimeout(step, 2200);
          return;
        }

        timer = setTimeout(step, 34);
        return;
      }

      charIndex -= 2;
      element.textContent = phrase.slice(0, Math.max(0, charIndex));
      if (charIndex <= 0) {
        deleting = false;
        phraseIndex = (phraseIndex + 1) % phrases.length;
        timer = setTimeout(step, 400);
        return;
      }

      timer = setTimeout(step, 14);
    };
    if (reduceMotion) {
      element.textContent = phrases[0];
      return;
    }

    whileVisible(
      element,
      () => {
        if (!timer) step();
      },
      () => {
        clearTimeout(timer);
        timer = null;
      }
    );
  });

  /**
   * Marks items done one after another, then clears them and starts again.
   */
  const tickSequence = (container, itemSelector, everyMs) => {
    const items = [...container.querySelectorAll(itemSelector)];
    const preset = items.filter((item) => item.classList.contains('done')).length;
    let done = preset;
    loopWhileVisible(
      container,
      () => {
        if (done >= items.length + 1) {
          items.forEach((item, itemIndex) => item.classList.toggle('done', itemIndex < preset));
          done = preset;
          return;
        }

        if (items[done]) items[done].classList.add('done');
        done += 1;
      },
      everyMs
    );
  };
  document.querySelectorAll('.tr-list').forEach((list) => tickSequence(list, '.tr-item', 1300));
  document.querySelectorAll('[data-tick]').forEach((list) => tickSequence(list, '.g-li', 1200));

  document.querySelectorAll('.tr-chat').forEach((chat) => {
    const bubbles = [...chat.children];
    let shown = 0;
    loopWhileVisible(
      chat,
      () => {
        if (shown >= bubbles.length + 2) {
          bubbles.forEach((bubble) => bubble.classList.remove('on'));
          shown = 0;
          return;
        }

        if (bubbles[shown]) bubbles[shown].classList.add('on');
        shown += 1;
      },
      1100
    );
    if (reduceMotion) bubbles.forEach((bubble) => bubble.classList.add('on'));
  });

  document.querySelectorAll('.fc-media, .tr-photo').forEach((media) => {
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

  document.querySelectorAll('[data-mouse]').forEach((stage) => {
    stage.addEventListener('pointermove', (event) => {
      const box = stage.getBoundingClientRect();
      stage.style.setProperty('--mx', ((event.clientX - box.left) / box.width - 0.5).toFixed(3));
      stage.style.setProperty('--my', ((event.clientY - box.top) / box.height - 0.5).toFixed(3));
    });
    stage.addEventListener('pointerleave', () => {
      stage.style.setProperty('--mx', '0');
      stage.style.setProperty('--my', '0');
    });
  });

  document.querySelectorAll('[data-orbit]').forEach((stage) => {
    if (window.matchMedia('(max-width: 860px)').matches) return;
    const svg = stage.querySelector('.orbit-paths');
    const copy = stage.querySelector('.orbit-copy');
    const stack = stage.querySelector('.stack');
    const icons = [...stage.querySelectorAll('.orbit-ic')];
    const ringSpeeds = [1 / 62, -1 / 88];
    const namespace = 'http://www.w3.org/2000/svg';
    let rings = [];
    let center = { x: 0, y: 0 };
    let beamTarget = { x: 0, y: 0 };
    let elapsed = 0;
    let speed = 1;
    let targetSpeed = 1;
    let pointer = { x: 0, y: 0 };
    let pointerEased = { x: 0, y: 0 };
    let heldIcon = null;
    let visible = false;
    let lastTime = 0;
    let beam = null;
    let hotIcon = null;

    const makeEllipse = (className, ring, extra = {}) => {
      const shape = document.createElementNS(namespace, 'ellipse');
      shape.setAttribute('class', className);
      shape.setAttribute('pathLength', '100');
      Object.entries(extra).forEach(([name, value]) => shape.setAttribute(name, value));
      shape.dataset.ring = String(ring);
      return shape;
    };

    const measure = () => {
      const box = stage.getBoundingClientRect();
      const copyBox = copy.getBoundingClientRect();
      center = { x: box.width / 2, y: copyBox.top - box.top + copyBox.height * 0.52 };
      const wide = box.width;
      rings = [
        { rx: Math.min(wide * 0.39, 520), ry: Math.min(copyBox.height * 0.82, 260) },
        { rx: Math.min(wide * 0.47, 660), ry: Math.min(copyBox.height * 1.08, 345) }
      ];
      if (stack) {
        const stackBox = stack.getBoundingClientRect();
        beamTarget = { x: stackBox.left - box.left + stackBox.width / 2, y: stackBox.top - box.top + 22 };
      }
      svg.setAttribute('viewBox', `0 0 ${box.width} ${box.height}`);
      svg.replaceChildren();
      rings.forEach((ring, ringIndex) => {
        const shared = { cx: center.x, cy: center.y, rx: ring.rx, ry: ring.ry };
        svg.append(makeEllipse('ring', ringIndex, shared));
        const arc = makeEllipse(`arc${ringIndex ? ' rev' : ''}`, ringIndex, shared);
        arc.style.setProperty('--sp', `${ringIndex ? 44 : 32}s`);
        svg.append(arc);
      });
      beam = document.createElementNS(namespace, 'path');
      beam.setAttribute('class', 'beam');
      svg.append(beam);
    };

    const place = () => {
      pointerEased.x += (pointer.x - pointerEased.x) * 0.06;
      pointerEased.y += (pointer.y - pointerEased.y) * 0.06;
      const tilt = pointerEased.y * 0.12;
      icons.forEach((icon) => {
        const ringIndex = Number(icon.dataset.ring);
        const ring = rings[ringIndex];
        if (!ring) return;

        const angle = (Number(icon.dataset.phase) + elapsed * ringSpeeds[ringIndex]) * Math.PI * 2;
        const depth = (Math.sin(angle) + 1) / 2;
        const x = center.x + Math.cos(angle) * ring.rx + pointerEased.x * (14 + ringIndex * 10);
        const y = center.y + Math.sin(angle) * ring.ry * (1 + tilt) + pointerEased.y * (10 + ringIndex * 8);
        const scale = 0.74 + depth * 0.34;
        icon.style.transform = `translate3d(${x.toFixed(1)}px, ${y.toFixed(1)}px, 0) scale(${scale.toFixed(3)})`;
        icon.style.opacity = visible ? (0.42 + depth * 0.58).toFixed(2) : '0';
        icon._x = x;
        icon._y = y;
      });
      if (beam && hotIcon && hotIcon._x !== undefined) {
        const midY = (hotIcon._y + beamTarget.y) / 2;
        beam.setAttribute(
          'd',
          `M${hotIcon._x.toFixed(1)} ${hotIcon._y.toFixed(1)} C ${hotIcon._x.toFixed(1)} ${midY.toFixed(1)}, ${beamTarget.x.toFixed(1)} ${midY.toFixed(1)}, ${beamTarget.x.toFixed(1)} ${beamTarget.y.toFixed(1)}`
        );
      }
    };

    const syncHot = () => {
      const front = stack && stack.querySelector('.stack-n[data-s="0"] img');
      const source = front ? front.getAttribute('src') : null;
      const match = icons.find((icon) => icon.querySelector('img').getAttribute('src') === source) || null;
      if (match === hotIcon) return;

      icons.forEach((icon) => icon.classList.toggle('hot', icon === match));
      hotIcon = match;
      if (beam) beam.classList.toggle('on', Boolean(match));
    };

    const frame = (time) => {
      const step = lastTime ? Math.min(0.05, (time - lastTime) / 1000) : 0;
      lastTime = time;
      speed += (targetSpeed - speed) * 0.05;
      if (!reduceMotion) elapsed += step * speed;
      place();
      syncHot();
      if (visible) requestAnimationFrame(frame);
    };

    stage.addEventListener('pointermove', (event) => {
      const box = stage.getBoundingClientRect();
      pointer = { x: (event.clientX - box.left) / box.width - 0.5, y: (event.clientY - box.top) / box.height - 0.5 };
      targetSpeed = heldIcon ? 0 : 0.35;
    });
    stage.addEventListener('pointerleave', () => {
      pointer = { x: 0, y: 0 };
      targetSpeed = 1;
    });
    icons.forEach((icon) => {
      icon.addEventListener('pointerenter', () => {
        heldIcon = icon;
        targetSpeed = 0;
      });
      icon.addEventListener('pointerleave', () => {
        heldIcon = null;
        targetSpeed = 0.35;
      });
      icon.addEventListener('focus', () => (targetSpeed = 0));
      icon.addEventListener('blur', () => (targetSpeed = 1));
    });

    measure();
    window.addEventListener('resize', measure);
    new IntersectionObserver((entries) => {
      const wasVisible = visible;
      visible = entries[0].isIntersecting;
      if (visible && !wasVisible) {
        lastTime = 0;
        measure();
        requestAnimationFrame(frame);
      }
    }).observe(stage);
  });

  document.querySelectorAll('.gc-feed').forEach((feed) => {
    const card = feed.closest('.fc-media') || feed;
    const items = [...feed.querySelectorAll('.gc-n')];
    const slots = Math.max(5, items.length);
    let positions = items.map((_, itemIndex) => (itemIndex + 3) % slots);
    let hovering = false;
    const paint = () => items.forEach((item, itemIndex) => (item.dataset.p = String(positions[itemIndex])));
    const advance = (steps) => {
      positions = positions.map((position) => (position + steps) % slots);
      paint();
    };
    paint();
    items.forEach((item, itemIndex) =>
      item.addEventListener('click', () => {
        const steps = (3 - positions[itemIndex] + slots) % slots;
        if (steps) advance(steps);
      })
    );
    card.addEventListener('pointerenter', () => (hovering = true));
    card.addEventListener('pointerleave', () => (hovering = false));
    loopWhileVisible(
      card,
      () => {
        if (!hovering) advance(1);
      },
      2600
    );
  });

  document.querySelectorAll('.stack').forEach((stack) => {
    const cards = [...stack.querySelectorAll('.stack-n')];
    let order = cards.map((_, cardIndex) => cardIndex);
    const paint = () => cards.forEach((card, cardIndex) => (card.dataset.s = String(order[cardIndex])));
    paint();
    loopWhileVisible(
      stack,
      () => {
        order = order.map((slot) => (slot + cards.length - 1) % cards.length);
        paint();
      },
      2800
    );
  });

  document.querySelectorAll('[data-swatch]').forEach((picker) => {
    const root = picker.closest(picker.dataset.swatch) || picker;
    const buttons = [...picker.querySelectorAll('button')];
    const hexLabel = picker.querySelector('code');
    let index = 0;
    let manual = false;
    const pick = (nextIndex) => {
      index = (nextIndex + buttons.length) % buttons.length;
      buttons.forEach((button, buttonIndex) => button.classList.toggle('on', buttonIndex === index));
      const colour = buttons[index].dataset.c;
      root.style.setProperty('--acc', colour);
      if (hexLabel) hexLabel.textContent = colour.toUpperCase();
    };
    buttons.forEach((button, buttonIndex) =>
      button.addEventListener('click', () => {
        manual = true;
        pick(buttonIndex);
      })
    );
    pick(0);
    loopWhileVisible(
      picker,
      () => {
        if (!manual) pick(index + 1);
      },
      2400
    );
  });

  document.querySelectorAll('[data-remind]').forEach((button) => {
    const label = button.textContent;
    button.addEventListener('click', () => {
      button.textContent = button.dataset.remind;
      button.classList.add('done');
      setTimeout(() => {
        button.textContent = label;
        button.classList.remove('done');
      }, 2600);
    });
  });

  const chart = document.getElementById('chart');
  const chartData = document.getElementById('chart-data');
  if (chart && chartData) {
    const views = JSON.parse(chartData.textContent);
    const chips = [...chart.querySelectorAll('.chart-chips button')];
    const bars = [...chart.querySelectorAll('.chart-bar')];
    const labels = [...chart.querySelectorAll('.chart-x span')];
    const numberEl = chart.querySelector('.chart-num');
    const labelEl = chart.querySelector('.chart-lab');
    const periodEl = chart.querySelector('.chart-period b');
    const tip = chart.querySelector('.chart-tip');
    const tipLabel = tip.querySelector('small');
    const tipValue = tip.querySelector('strong');
    const tipList = tip.querySelector('ul');
    const plot = chart.querySelector('.chart-plot');
    let viewIndex = 0;
    let manual = false;

    const placeTip = (barIndex) => {
      const view = views[viewIndex];
      bars.forEach((bar, index) => bar.classList.toggle('on', index === barIndex));
      const point = view.points[barIndex];
      tipLabel.textContent = `${view.x[barIndex]} · ${view.tipLabel}`;
      tipValue.textContent = point.value;
      tipList.innerHTML = point.rows.map(([value, name]) => `<li><b>${value}</b>${name}</li>`).join('');
      const plotBox = plot.getBoundingClientRect();
      const barBox = bars[barIndex].getBoundingClientRect();
      const left = barBox.left - plotBox.left + barBox.width / 2;
      const maxLeft = plotBox.width - tip.offsetWidth - 8;
      const placed = left > plotBox.width / 2 ? left - tip.offsetWidth - 14 : left + 14;
      tip.style.setProperty('--tx', `${Math.max(8, Math.min(maxLeft, placed))}px`);
    };
    const showView = (index) => {
      viewIndex = index;
      const view = views[index];
      chips.forEach((chip, chipIndex) => chip.classList.toggle('on', chipIndex === index));
      numberEl.textContent = view.total;
      labelEl.textContent = view.label;
      periodEl.textContent = view.period;
      bars.forEach((bar, barIndex) => {
        bar.style.setProperty('--h', view.bars[barIndex]);
        bar.style.setProperty('--g', view.ghost[barIndex]);
      });
      labels.forEach((label, labelIndex) => (label.textContent = view.x[labelIndex]));
      placeTip(view.focus);
    };
    chips.forEach((chip, chipIndex) =>
      chip.addEventListener('click', () => {
        manual = true;
        showView(chipIndex);
      })
    );
    bars.forEach((bar, barIndex) => {
      bar.addEventListener('pointerenter', () => placeTip(barIndex));
      bar.addEventListener('click', () => placeTip(barIndex));
    });
    chart.querySelector('.chart-period').addEventListener('click', () => {
      manual = true;
      showView((viewIndex + 1) % views.length);
    });
    showView(0);
    window.addEventListener('resize', () => placeTip(views[viewIndex].focus));
    loopWhileVisible(
      chart,
      () => {
        if (!manual) showView((viewIndex + 1) % views.length);
      },
      4200
    );
  }

  document.querySelectorAll('.fl-tabs').forEach((tabs) => {
    const preview = tabs.parentElement.querySelector('.fl-prev');
    const buttons = [...tabs.querySelectorAll('button')];
    let index = 0;
    let manual = false;
    const pick = (nextIndex) => {
      index = nextIndex % buttons.length;
      buttons.forEach((button, buttonIndex) => button.classList.toggle('on', buttonIndex === index));
      preview.dataset.l = buttons[index].dataset.l;
    };
    buttons.forEach((button, buttonIndex) =>
      button.addEventListener('click', () => {
        manual = true;
        pick(buttonIndex);
      })
    );
    loopWhileVisible(
      tabs,
      () => {
        if (!manual) pick(index + 1);
      },
      2600
    );
  });

  document.querySelectorAll('.fl-copy').forEach((button) => {
    const label = button.querySelector('span');
    button.addEventListener('click', () => {
      label.textContent = 'Copied';
      button.classList.add('done');
      setTimeout(() => {
        label.textContent = 'Copy embed code';
        button.classList.remove('done');
      }, 2000);
    });
  });

  const track = document.querySelector('.marq-track');
  if (track && track.children.length === 1) {
    const copy = track.firstElementChild.cloneNode(true);
    copy.setAttribute('aria-hidden', 'true');
    track.appendChild(copy);
  }
})();
