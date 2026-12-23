(function () {
  const LOGO =
    '<circle cx="26.15" cy="6.49" r="6.09"/><path d="M32.3 14.98v8.83H18.93V20.6c0-3.08 2.47-5.62 5.62-5.62zM16.72.4v23.41H11.7c-3.2 0-6.15-1.34-8.29-3.41C1.27 18.26 0 15.32 0 12.1 0 5.62 5.22.4 11.7.4z"/>';
  const LEDE =
    'ClassroomIO is a customer education platform that helps companies create, manage and deliver the courses that teach customers how to use their product.';
  const CTAS =
    '<div class="ctas-x"><a class="xb" href="https://cal.com/classroomio/demo">Book a demo</a><a class="xb solid" href="https://classroomio.com/signup">Start for free</a></div>';

  const clamp = (value, low = 0, high = 1) => Math.min(high, Math.max(low, value));
  const lerp = (from, to, amount) => from + (to - from) * amount;
  const smooth = (value) => value * value * (3 - 2 * value);
  const span = (value, from, to) => smooth(clamp((value - from) / (to - from)));
  const rand = (low, high) => low + (high - low) * Math.random();
  const pick = (list) => list[Math.floor(Math.random() * list.length)];
  const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  document.body.insertAdjacentHTML(
    'afterbegin',
    `<div class="bar"><span>Christmas hero prototype</span><button type="button" id="replay">Replay</button></div>
    <section class="track"><div class="stick">
      <div class="xn"><span class="mark"><svg viewBox="0 0 33 24" width="30" height="22"><g fill="currentColor">${LOGO}</g></svg>ClassroomIO</span><span class="lnk">Product</span><span class="lnk">Pricing</span><span class="lnk">About</span><span class="lnk">Solutions</span><span class="lnk">Resources</span><span class="gap"></span><a class="xb plain" href="https://classroomio.com/login">Log in</a><a class="xb solid" href="https://classroomio.com/signup">Start for free</a></div>
      <div class="world"></div></div></section>
    <div class="after">The rest of the homepage carries on from here.</div>`
  );

  const track = document.querySelector('.track');
  const stick = document.querySelector('.stick');
  const world = document.querySelector('.world');
  const state = {
    progress: 0,
    scale: 1,
    time: 0,
    intro: reduceMotion ? 1 : 0,
    mouse: { x: -999, y: -999, vx: 0, vy: 0 }
  };

  const fit = () => {
    state.scale = Math.min(stick.clientWidth / 1440, stick.clientHeight / 900);
    world.style.transform = `scale(${state.scale})`;
  };
  fit();
  window.addEventListener('resize', fit);

  const toWorld = (event) => {
    const bounds = world.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / state.scale, y: (event.clientY - bounds.top) / state.scale };
  };
  window.addEventListener('pointermove', (event) => {
    const point = toWorld(event);
    state.mouse.vx = point.x - state.mouse.x;
    state.mouse.vy = point.y - state.mouse.y;
    state.mouse.x = point.x;
    state.mouse.y = point.y;
  });

  const add = (html, css = '', parent = world) => {
    const node = document.createElement('div');
    node.className = 'abs';
    node.style.cssText = css;
    node.innerHTML = html;
    parent.append(node);
    return node;
  };

  /** Creates a 2D canvas whose drawing space matches world pixels, offset by its left/top. */
  const canvas = (zIndex, left, top, width, height, density = 1.25, parent = world) => {
    const node = document.createElement('canvas');
    node.width = width * density;
    node.height = height * density;
    node.style.cssText = `left:${left}px;top:${top}px;width:${width}px;height:${height}px;z-index:${zIndex};pointer-events:none`;
    if (parent) parent.append(node);
    const context = node.getContext('2d');
    context.scale(density, density);
    context.translate(-left, -top);
    return context;
  };

  const hatFor = (id) =>
    `<svg viewBox="0 0 685 670" style="position:absolute;left:0;top:0;width:100%;height:100%;overflow:visible"><defs><linearGradient id="hat${id}" x1="0" x2="1" y2=".5"><stop offset="0" stop-color="#8d0b1f"/><stop offset=".45" stop-color="#e0263f"/><stop offset="1" stop-color="#8d0b1f"/></linearGradient><filter id="fur${id}"><feTurbulence baseFrequency=".09" numOctaves="2"/><feDisplacementMap in="SourceGraphic" scale="13"/></filter></defs><path d="M232 72C236 -40 300 -112 372 -100C446 -88 486 -20 500 52L474 60C452 14 430 -8 408 -14C420 10 424 40 424 72Z" fill="url(#hat${id})"/><path d="M408 -14C390 -30 366 -36 346 -30M300 40C300 0 312 -36 334 -58" stroke="#6d0716" stroke-width="5" fill="none" opacity=".5" stroke-linecap="round"/><g filter="url(#fur${id})"><rect x="212" y="44" width="236" height="56" rx="28" fill="#f4f1ee"/><circle cx="488" cy="74" r="31" fill="#fff"/></g></svg>`;
  let manCount = 0;
  const man = (index, width, filter = 'none') =>
    `<div class="man" style="width:${width}px;filter:${filter}"><img src="team/cut-${index}.webp" alt="">${index === 2 ? hatFor(++manCount) : ''}</div>`;

  /**
   * Mounts the real dashboard twice: a shell with empty slots, and a layer holding the seven
   * live blocks. `place` moves the shell and flies each block between a free pose and its slot.
   */
  const createDashboard = (shellZ, flyZ) => {
    const shell = add(window.DASHBOARD_HTML, `z-index:${shellZ}`);
    const fly = add(window.DASHBOARD_HTML, `z-index:${flyZ}`);
    shell.className = 'dash shell';
    fly.className = 'dash fly';
    const blocks = [...fly.querySelectorAll('.kpi, .chart')].map((node) => ({ node, x: 0, y: 0 }));
    const measure = () => {
      const held = fly.style.transform;
      fly.style.transform = 'none';
      const base = fly.getBoundingClientRect();
      const ratio = base.width / 1180;
      blocks.forEach((block) => {
        const previous = block.node.style.transform;
        block.node.style.transform = 'none';
        const bounds = block.node.getBoundingClientRect();
        block.x = (bounds.left + bounds.width / 2 - base.left) / ratio;
        block.y = (bounds.top + bounds.height / 2 - base.top) / ratio;
        block.width = bounds.width / ratio;
        block.height = bounds.height / ratio;
        block.node.style.transform = previous;
      });
      fly.style.transform = held;
    };
    const place = ({ x, y, s, r = 0, o = 1 }, poseOf, landOf) => {
      const matrix = new DOMMatrix().translate(x, y).rotate(r).scale(s).translate(-590, -380);
      const inverse = matrix.inverse();
      shell.style.transform = matrix.toString();
      shell.style.opacity = o;
      fly.style.transform = matrix.toString();
      blocks.forEach((block, index) => {
        const land = landOf(index);
        if (land >= 1) {
          block.node.style.transform = 'none';
          block.node.style.opacity = 1;
          block.node.style.setProperty('--lift', 0);
          return;
        }
        const pose = poseOf(index, block);
        const slot = matrix.transformPoint(new DOMPoint(block.x, block.y));
        const arc = Math.sin(land * Math.PI) * -46;
        const perspective = new DOMMatrix();
        perspective.m34 = -1 / 900;
        const target = new DOMMatrix()
          .translate(lerp(pose.x, slot.x, land), lerp(pose.y, slot.y, land) + arc)
          .multiply(perspective)
          .rotate(0, lerp(pose.ry || 0, 0, land), lerp(pose.r || 0, r, land))
          .scale(lerp(pose.s, s, land));
        block.node.style.transformOrigin = '0 0';
        const offsetX = block.x - block.width / 2;
        const offsetY = block.y - block.height / 2;
        block.node.style.transform = new DOMMatrix()
          .translate(-offsetX, -offsetY)
          .multiply(inverse)
          .multiply(target)
          .translate(-block.width / 2, -block.height / 2)
          .toString();
        block.node.style.opacity = lerp(pose.o === undefined ? 1 : pose.o, 1, land);
        block.node.style.setProperty('--lift', 0.32 * (1 - land));
      });
    };
    measure();
    document.fonts.ready.then(measure);
    window.addEventListener('load', measure);
    return { place };
  };

  const FINAL = { x: 720, y: 486, s: 0.88, r: 0, o: 1 };
  const between = (from, to, amount) => ({
    x: lerp(from.x, to.x, amount),
    y: lerp(from.y, to.y, amount),
    s: lerp(from.s, to.s, amount),
    r: lerp(from.r || 0, to.r || 0, amount),
    o: lerp(from.o === undefined ? 1 : from.o, to.o === undefined ? 1 : to.o, amount)
  });

  let introLength = 2.6;
  const run = (update, options = {}) => {
    introLength = options.intro || introLength;
    let last = performance.now();
    let introStart = null;
    const readProgress = () => clamp(-track.getBoundingClientRect().top / (track.offsetHeight - window.innerHeight));
    state.progress = readProgress();
    document.getElementById('replay').addEventListener('click', () => {
      window.scrollTo(0, 0);
      state.progress = 0;
      introStart = null;
      state.intro = 0;
      if (options.replay) options.replay();
    });
    const frame = (now) => {
      const delta = Math.min(0.04, (now - last) / 1000);
      last = now;
      state.time += delta;
      if (introStart === null) introStart = now;
      state.intro = reduceMotion ? 1 : clamp((now - introStart) / 1000 / introLength);
      state.progress = lerp(state.progress, readProgress(), 1 - Math.exp(-delta * 11));
      if (Math.abs(state.progress - readProgress()) < 0.0004) state.progress = readProgress();
      update(delta, state);
      world.classList.add('ready');
      state.mouse.vx *= 0.8;
      state.mouse.vy *= 0.8;
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  };

  window.Xmas = {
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
  };
})();
