(function () {
  const {
    clamp,
    lerp,
    smooth,
    span,
    rand,
    pick,
    stick,
    add,
    canvas,
    man,
    createDashboard,
    toWorld,
    between,
    run,
    FINAL,
    LEDE,
    CTAS
  } = window.Xmas;
  const style = document.createElement('style');
  style.textContent = `
    body { --scene: #b3122a; --scene-bg: radial-gradient(60vw 60vh at 50% 60%, #ffd98a, #e2182f 62%, #8d0b1f); --btn: #e2182f; --btn-text: #fff; }
    .stick { cursor: crosshair; touch-action: pan-y; }
    .tag { left: 300px; top: 786px; z-index: 60; display: flex; gap: 22px; align-items: center; background: #fff; color: #0e0f13; border-radius: 14px; padding: 18px 22px 18px 50px; box-shadow: 0 16px 34px #0007; }
    .tag::before { content: ''; position: absolute; left: 18px; top: 50%; margin-top: -8px; width: 16px; height: 16px; border-radius: 50%; background: #0542cc; box-shadow: inset 0 2px 3px #0008; }`;
  document.head.append(style);

  const LEFT = -420;
  const TOP = -420;
  const WIDTH = 2280;
  const HEIGHT = 1430;
  const DENSITY = 1.1;

  add('<h1 class="vh">Help customers get more value from your product.</h1>');
  const dashboard = createDashboard(10, 50);
  const BACK_ROW = 3;
  const team = [
    [7, 312, 468, 304],
    [6, 312, 660, 322],
    [8, 312, 876, 306],
    [1, 375, 92, 572],
    [5, 375, 1000, 610],
    [4, 345, 800, 590],
    [2, 330, 368, 590],
    [3, 395, 528, 562]
  ].map(([index, width, left, top]) => {
    const node = add(
      man(index, width, 'drop-shadow(0 14px 14px #0007)'),
      `left:${left}px;top:${top}px;z-index:20;transform-origin:50% 100%`
    );
    return { node, left, top, width, y: 520, speed: 0 };
  });
  const back = canvas(30, LEFT, TOP, WIDTH, HEIGHT, DENSITY);
  back.canvas.style.filter = 'drop-shadow(0 7px 9px rgb(0 0 0 / .5))';
  const front = canvas(31, LEFT, TOP, WIDTH, HEIGHT, DENSITY);
  const halves = [canvas(32, LEFT, TOP, WIDTH, HEIGHT, DENSITY), canvas(32, LEFT, TOP, WIDTH, HEIGHT, DENSITY)];
  halves.forEach((half) => {
    half.canvas.style.display = 'none';
    half.canvas.style.filter = 'drop-shadow(0 10px 18px rgb(0 0 0 / .5))';
  });
  const scrapsLayer = canvas(55, LEFT, TOP, WIDTH, HEIGHT, 1);
  const tag = add(`<p style="margin:0;font-size:14.5px;line-height:1.45;width:390px">${LEDE}</p>${CTAS}`);
  tag.classList.add('tag');

  const drawPaper = () => {
    [back, front].forEach((layer) => {
      layer.globalCompositeOperation = 'source-over';
      layer.clearRect(LEFT, TOP, WIDTH, HEIGHT);
    });
    back.fillStyle = '#fdfdfd';
    back.fillRect(LEFT, TOP, WIDTH, HEIGHT);
    front.fillStyle = '#0542cc';
    front.fillRect(LEFT, TOP, WIDTH, HEIGHT);
    front.save();
    front.translate(720, 450);
    front.rotate(-0.24);
    front.fillStyle = front.strokeStyle = '#2f66e8';
    front.lineWidth = 3;
    front.lineCap = 'round';
    const mark = new Path2D(
      'M20.06 6.49a6.09 6.09 0 1 0 12.18 0a6.09 6.09 0 1 0-12.18 0M32.3 14.98v8.83H18.93V20.6c0-3.08 2.47-5.62 5.62-5.62zM16.72.4v23.41H11.7c-3.2 0-6.15-1.34-8.29-3.41C1.27 18.26 0 15.32 0 12.1 0 5.62 5.22.4 11.7.4z'
    );
    const tree = new Path2D('M12 0l13 20h-7l11 18H-5L6 20H-1z');
    for (let x = -1350; x < 1350; x += 150) {
      for (let y = -1300; y < 910; y += 130) {
        front.save();
        front.translate(x + 14, y + 14);
        front.scale(1.35, 1.35);
        front.fill(mark);
        front.restore();
        front.save();
        front.translate(x + 100, y + 66);
        front.fill(tree);
        front.restore();
        front.beginPath();
        front.arc(x + 36, y + 94, 9, 0, 7);
        front.fill();
        front.beginPath();
        for (let arm = 0; arm < 3; arm++) {
          const angle = (arm * Math.PI) / 3 + Math.PI / 2;
          front.moveTo(x + 112 - Math.cos(angle) * 13, y + 28 - Math.sin(angle) * 13);
          front.lineTo(x + 112 + Math.cos(angle) * 13, y + 28 + Math.sin(angle) * 13);
        }
        front.stroke();
      }
    }
    front.restore();
    const folds = front.createLinearGradient(LEFT, 0, LEFT + WIDTH, 300);
    [
      [0, 'rgba(255,255,255,.12)'],
      [0.3, 'rgba(0,0,0,.15)'],
      [0.34, 'rgba(255,255,255,.14)'],
      [0.62, 'rgba(0,0,0,.02)'],
      [0.66, 'rgba(0,0,0,.2)'],
      [1, 'rgba(255,255,255,.05)']
    ].forEach(([stop, color]) => folds.addColorStop(stop, color));
    front.fillStyle = folds;
    front.fillRect(LEFT, TOP, WIDTH, HEIGHT);
    front.font = '500 78px Geist';
    front.textAlign = 'center';
    if ('letterSpacing' in front) front.letterSpacing = '-3.5px';
    [
      ['#04309a', 3],
      ['#ffffff', 0]
    ].forEach(([color, shift]) => {
      front.fillStyle = color;
      front.fillText('Help customers get more', 720, 166 + shift);
      front.fillText('value from your product.', 720, 239 + shift);
    });
    [back, front].forEach((layer) => (layer.globalCompositeOperation = 'destination-out'));
  };

  const scraps = [];
  const throwScraps = (x, y, amount, power = 1) => {
    for (let index = 0; index < amount; index++) {
      const size = rand(8, 26);
      scraps.push({
        x,
        y,
        vx: rand(-420, 420) * power,
        vy: rand(-720, -120) * power,
        angle: rand(0, 6),
        turn: rand(-9, 9),
        flip: rand(0, 6),
        flipSpeed: rand(4, 13),
        shape: Array.from({ length: 5 }, (_, corner) => [
          Math.cos(corner * 1.257) * size * rand(0.5, 1),
          Math.sin(corner * 1.257) * size * rand(0.4, 0.9)
        ]),
        color: Math.random() < 0.62 ? '#0542cc' : pick(['#ffd35c', '#e2182f', '#1f9a5a', '#7da2ff'])
      });
    }
    if (scraps.length > 420) scraps.splice(0, scraps.length - 420);
  };

  const tearAt = (x, y, radius) => {
    const points = Array.from({ length: 34 }, (_, index) => {
      const angle = (index / 34) * 6.283;
      const reach = radius * rand(0.86, 1.08);
      return [Math.cos(angle), Math.sin(angle), reach, reach + rand(5, 19)];
    });
    [
      [back, 2],
      [front, 3]
    ].forEach(([layer, key]) => {
      layer.beginPath();
      points.forEach((point) => layer.lineTo(x + point[0] * point[key], y + point[1] * point[key]));
      layer.fill();
    });
  };

  let previous = null;
  const tearLine = (from, to, radius) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (radius * 0.45)));
    for (let step = 1; step <= steps; step++)
      tearAt(lerp(from.x, to.x, step / steps), lerp(from.y, to.y, step / steps), radius);
  };
  let split = false;
  stick.addEventListener('pointerdown', (event) => {
    if (event.target.closest('a,button') || split) return;
    previous = toWorld(event);
    tearAt(previous.x, previous.y, 40);
    throwScraps(previous.x, previous.y, 5, 0.6);
  });
  window.addEventListener('pointermove', (event) => {
    if (!previous || split) return;
    const point = toWorld(event);
    if (Math.hypot(point.x - previous.x, point.y - previous.y) < 7) return;
    tearLine(previous, point, rand(34, 50));
    throwScraps(point.x, point.y, 2, 0.6);
    previous = point;
  });
  window.addEventListener('pointerup', () => (previous = null));
  team.forEach((person) => {
    person.jump = () => {
      person.speed = -820;
      throwScraps(person.left + person.width / 2, person.top + 40, 16, 0.8);
    };
  });
  stick.addEventListener('click', (event) => {
    if (split) return;
    const point = toWorld(event);
    const hit = team.findLast(
      (person) =>
        point.x > person.left + 60 && point.x < person.left + person.width - 60 && point.y > person.top && point.y < 790
    );
    if (hit) hit.jump();
  });

  let autoStep = 0;
  const AUTO_STEPS = 96;
  const autoPoint = (step) => {
    const t = step / AUTO_STEPS;
    const angle = t * 6.283 * 4.02 + Math.PI;
    const reach = 1 - 0.27 * Math.floor(t * 4.02);
    const curve = (value) => Math.sign(value) * Math.abs(value) ** 0.72;
    return { x: 720 + curve(Math.cos(angle)) * 520 * reach, y: 606 + curve(Math.sin(angle)) * 190 * reach };
  };

  const setSplit = (next) => {
    if (split === next) return;
    split = next;
    back.canvas.style.display = front.canvas.style.display = next ? 'none' : 'block';
    halves.forEach((half, side) => {
      half.canvas.style.display = next ? 'block' : 'none';
      if (!next) return;
      half.save();
      half.setTransform(DENSITY, 0, 0, DENSITY, 0, 0);
      half.clearRect(0, 0, WIDTH, HEIGHT);
      half.restore();
      half.save();
      half.beginPath();
      half.moveTo(side ? LEFT + WIDTH : LEFT, TOP);
      halves.seam.forEach(([x, y]) => half.lineTo(x, y));
      half.lineTo(side ? LEFT + WIDTH : LEFT, TOP + HEIGHT);
      half.clip();
      [back, front].forEach((layer) => half.drawImage(layer.canvas, LEFT, TOP, WIDTH, HEIGHT));
      half.restore();
    });
    if (next) for (let y = 60; y < 420; y += 60) throwScraps(720, y, 11);
  };
  halves.seam = Array.from({ length: 90 }, (_, index) => [
    720 + Math.sin(index * 0.3) * 34 + rand(-9, 9),
    TOP + (index / 89) * HEIGHT
  ]);

  const reset = () => {
    setSplit(false);
    autoStep = 0;
    drawPaper();
    team.forEach((person) => {
      person.y = 520;
      person.speed = 0;
      person.out = false;
    });
  };
  const START = { x: 720, y: 632, s: 0.685, r: 2, o: 1 };
  const FLOAT = [
    [150, 330, 0.84, -13],
    [1180, 330, 0.84, 9],
    [84, 560, 0.8, 8],
    [1352, 640, 0.8, -8],
    [330, 318, 0.72, 6],
    [1290, 480, 0.4, 12],
    [1010, 332, 0.36, -7]
  ];

  const start = () => {
    reset();
    run(
      (delta, { progress, intro, time }) => {
        const wanted = Math.floor(clamp((intro - 0.12) / 0.55) * AUTO_STEPS);
        while (autoStep < wanted && !split) {
          const from = autoPoint(autoStep);
          autoStep++;
          const to = autoPoint(autoStep);
          tearLine(from, to, 74);
          throwScraps(to.x, to.y, 2);
        }
        team.forEach((person, index) => {
          if (intro > 0.42 + ((index + team.length - BACK_ROW) % team.length) * 0.05 && !person.out) {
            person.out = true;
            person.speed = -300;
          }
          const goal = person.out ? 0 : 520;
          person.speed += (goal - person.y) * 130 * delta;
          person.speed *= Math.exp(-delta * 9);
          person.y += person.speed * delta;
          const leave = span(progress, 0.36 + index * 0.012, 0.58 + index * 0.012) * 640;
          const { node } = person;
          node.style.transform = `translateY(${person.y + leave + Math.sin(time * 2 + index * 1.3) * 5}px) rotate(${Math.sin(time * 1.5 + index * 2) * 1.6}deg)`;
        });

        setSplit(progress > 0.09);
        const rip = clamp((progress - 0.09) / 0.36);
        halves.forEach((half, side) => {
          const direction = side ? 1 : -1;
          half.canvas.style.transformOrigin = side ? '80% 100%' : '20% 100%';
          half.canvas.style.transform = `translate(${direction * rip * rip * 1500}px,${rip * rip * 260}px) rotate(${direction * smooth(rip) * 34}deg)`;
          half.canvas.style.visibility = rip >= 1 ? 'hidden' : 'visible';
        });
        const drop = span(progress, 0.06, 0.24);
        tag.style.transform = `translateY(${(1 - smooth(clamp(intro * 3 - 1.9))) * 200 + drop * 260}px) rotate(${-1.2 + drop * 16}deg)`;
        tag.style.pointerEvents = drop > 0.3 ? 'none' : 'auto';

        dashboard.place(
          between(START, FINAL, span(progress, 0.26, 0.64)),
          (index) => {
            const [x, y, s, r] = FLOAT[index];
            const burst = smooth(clamp(intro * 2.4 - 1 - index * 0.07));
            return {
              x: lerp(720, x, burst),
              y: lerp(640, y, burst) - Math.sin(burst * Math.PI) * 170 + Math.sin(time * 1.6 + index * 1.9) * 9,
              s: s * lerp(0.2, 1, burst),
              r: r + (1 - burst) * 220 + Math.sin(time + index) * 3,
              o: clamp(burst * 5)
            };
          },
          (index) => span(progress, 0.3 + index * 0.045, 0.6 + index * 0.045)
        );

        scrapsLayer.clearRect(LEFT, TOP, WIDTH, HEIGHT);
        for (let index = scraps.length - 1; index >= 0; index--) {
          const scrap = scraps[index];
          scrap.vy += 900 * delta;
          scrap.vx *= Math.exp(-delta * 0.9);
          scrap.vy = Math.min(scrap.vy, 330);
          scrap.x += scrap.vx * delta + Math.sin(scrap.flip) * 1.2;
          scrap.y += scrap.vy * delta;
          scrap.angle += scrap.turn * delta;
          scrap.flip += scrap.flipSpeed * delta;
          if (scrap.y > 1020) {
            scraps.splice(index, 1);
            continue;
          }
          scrapsLayer.save();
          scrapsLayer.translate(scrap.x, scrap.y);
          scrapsLayer.rotate(scrap.angle);
          scrapsLayer.scale(1, Math.cos(scrap.flip));
          scrapsLayer.fillStyle = Math.cos(scrap.flip) > 0 ? scrap.color : '#f4f6fc';
          scrapsLayer.beginPath();
          scrap.shape.forEach(([x, y]) => scrapsLayer.lineTo(x, y));
          scrapsLayer.fill();
          scrapsLayer.restore();
        }
      },
      { intro: 3, replay: reset }
    );
  };

  document.fonts.load('500 78px Geist', 'Help').then(start, start);
})();
