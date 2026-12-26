interface Point {
  x: number;
  y: number;
}

interface Pose extends Point {
  scale: number;
  rotate: number;
}

interface BlockPose extends Pose {
  opacity: number;
}

interface TeamMember {
  photo: number;
  width: number;
  left: number;
  top: number;
  hat?: boolean;
}

interface Person extends TeamMember {
  element: HTMLElement;
  offsetY: number;
  speed: number;
  isOut: boolean;
}

interface Scrap extends Point {
  speedX: number;
  speedY: number;
  angle: number;
  turn: number;
  flip: number;
  flipSpeed: number;
  shape: [number, number][];
  color: string;
}

/** Back row first. Positions are in the 1440 by 900 stage the scene is drawn in. */
export const CHRISTMAS_TEAM: TeamMember[] = [
  { photo: 7, width: 312, left: 468, top: 304 },
  { photo: 6, width: 312, left: 660, top: 322 },
  { photo: 8, width: 312, left: 876, top: 306 },
  { photo: 1, width: 375, left: 92, top: 572 },
  { photo: 5, width: 375, left: 1000, top: 610 },
  { photo: 4, width: 345, left: 800, top: 590 },
  { photo: 2, width: 330, left: 368, top: 590, hat: true },
  { photo: 3, width: 395, left: 528, top: 562 }
];

const STAGE_WIDTH = 1440;
const STAGE_HEIGHT = 900;
const NAV_HEIGHT = 64;
const BACK_ROW_COUNT = 3;
const HIDDEN_OFFSET = 520;

const PAPER = { left: -420, top: -420, width: 2280, height: 1430 };
const PAPER_DENSITY = 1.1;
const PAPER_COLOR = '#0542cc';
const PAPER_PRINT_COLOR = '#2f66e8';
const SCRAP_COLORS = ['#ffd35c', '#e2182f', '#1f9a5a', '#7da2ff'];
const MAX_SCRAPS = 420;
const HEADLINE_FONT = "500 78px 'Geist'";

const DASHBOARD_WIDTH = 1180;
const DASHBOARD_HEIGHT = 760;
const DASHBOARD_START: Pose = { x: 720, y: 632, scale: 0.685, rotate: 2 };
const DASHBOARD_FINAL: Pose = { x: 720, y: 486, scale: 0.88, rotate: 0 };
const FLOATING_BLOCKS: Pose[] = [
  { x: 150, y: 330, scale: 0.84, rotate: -13 },
  { x: 1180, y: 330, scale: 0.84, rotate: 9 },
  { x: 84, y: 560, scale: 0.8, rotate: 8 },
  { x: 1352, y: 640, scale: 0.8, rotate: -8 },
  { x: 330, y: 318, scale: 0.72, rotate: 6 },
  { x: 1290, y: 480, scale: 0.4, rotate: 12 },
  { x: 1010, y: 332, scale: 0.36, rotate: -7 }
];

const INTRO_SECONDS = 3;
const INTRO_TEAR_STEPS = 96;
const SPLIT_PROGRESS = 0.09;
const PHOTO_WAIT_LIMIT_MS = 2500;

const LOGO_PATH =
  'M20.06 6.49a6.09 6.09 0 1 0 12.18 0a6.09 6.09 0 1 0-12.18 0M32.3 14.98v8.83H18.93V20.6c0-3.08 2.47-5.62 5.62-5.62zM16.72.4v23.41H11.7c-3.2 0-6.15-1.34-8.29-3.41C1.27 18.26 0 15.32 0 12.1 0 5.62 5.22.4 11.7.4z';
const TREE_PATH = 'M12 0l13 20h-7l11 18H-5L6 20H-1z';

const clamp = (value: number, min = 0, max = 1) => Math.min(max, Math.max(min, value));
const lerp = (from: number, to: number, amount: number) => from + (to - from) * amount;
const smooth = (value: number) => value * value * (3 - 2 * value);
const span = (value: number, from: number, to: number) => smooth(clamp((value - from) / (to - from)));
const random = (min: number, max: number) => min + (max - min) * Math.random();
const pick = <Item>(items: Item[]) => items[Math.floor(Math.random() * items.length)];

function mixPose(from: Pose, to: Pose, amount: number): Pose {
  return {
    x: lerp(from.x, to.x, amount),
    y: lerp(from.y, to.y, amount),
    scale: lerp(from.scale, to.scale, amount),
    rotate: lerp(from.rotate, to.rotate, amount)
  };
}

/** Sizes the canvas to the paper and returns a context that draws in stage coordinates. */
function createPaperContext(canvas: HTMLCanvasElement, density: number): CanvasRenderingContext2D {
  canvas.width = PAPER.width * density;
  canvas.height = PAPER.height * density;
  canvas.style.left = `${PAPER.left}px`;
  canvas.style.top = `${PAPER.top}px`;
  canvas.style.width = `${PAPER.width}px`;
  canvas.style.height = `${PAPER.height}px`;

  const context = canvas.getContext('2d')!;
  context.scale(density, density);
  context.translate(-PAPER.left, -PAPER.top);

  return context;
}

/** Splits the headline at the space nearest its middle. */
function splitHeadline(headline: string): string[] {
  const text = headline.replace(/\s+/g, ' ').trim();
  const middle = text.length / 2;
  const spaces = [...text.matchAll(/ /g)].map((match) => match.index);
  if (spaces.length === 0) return [text];

  const breakAt = spaces.reduce((best, index) => (Math.abs(index - middle) < Math.abs(best - middle) ? index : best));

  return [text.slice(0, breakAt), text.slice(breakAt + 1)];
}

function drawPaperPrint(context: CanvasRenderingContext2D) {
  const logo = new Path2D(LOGO_PATH);
  const tree = new Path2D(TREE_PATH);

  context.save();
  context.translate(STAGE_WIDTH / 2, STAGE_HEIGHT / 2);
  context.rotate(-0.24);
  context.fillStyle = PAPER_PRINT_COLOR;
  context.strokeStyle = PAPER_PRINT_COLOR;
  context.lineWidth = 3;
  context.lineCap = 'round';

  for (let x = -1350; x < 1350; x += 150) {
    for (let y = -1300; y < 910; y += 130) {
      context.save();
      context.translate(x + 14, y + 14);
      context.scale(1.35, 1.35);
      context.fill(logo);
      context.restore();

      context.save();
      context.translate(x + 100, y + 66);
      context.fill(tree);
      context.restore();

      context.beginPath();
      context.arc(x + 36, y + 94, 9, 0, Math.PI * 2);
      context.fill();

      context.beginPath();
      for (let arm = 0; arm < 3; arm++) {
        const angle = (arm * Math.PI) / 3 + Math.PI / 2;
        const armX = Math.cos(angle) * 13;
        const armY = Math.sin(angle) * 13;
        context.moveTo(x + 112 - armX, y + 28 - armY);
        context.lineTo(x + 112 + armX, y + 28 + armY);
      }
      context.stroke();
    }
  }
  context.restore();
}

function drawPaperFolds(context: CanvasRenderingContext2D) {
  const folds = context.createLinearGradient(PAPER.left, 0, PAPER.left + PAPER.width, 300);
  folds.addColorStop(0, 'rgba(255, 255, 255, 0.12)');
  folds.addColorStop(0.3, 'rgba(0, 0, 0, 0.15)');
  folds.addColorStop(0.34, 'rgba(255, 255, 255, 0.14)');
  folds.addColorStop(0.62, 'rgba(0, 0, 0, 0.02)');
  folds.addColorStop(0.66, 'rgba(0, 0, 0, 0.2)');
  folds.addColorStop(1, 'rgba(255, 255, 255, 0.05)');
  context.fillStyle = folds;
  context.fillRect(PAPER.left, PAPER.top, PAPER.width, PAPER.height);
}

function drawHeadline(context: CanvasRenderingContext2D, lines: string[]) {
  context.font = HEADLINE_FONT;
  context.textAlign = 'center';
  if ('letterSpacing' in context) context.letterSpacing = '-3.5px';

  const layers = [
    { color: '#04309a', shift: 3 },
    { color: '#ffffff', shift: 0 }
  ];
  layers.forEach(({ color, shift }) => {
    context.fillStyle = color;
    lines.forEach((line, index) => context.fillText(line, STAGE_WIDTH / 2, 166 + index * 73 + shift));
  });
}

/** Fills a mount with a copy of the page's dashboard, without its ids or the standard hero's animation state. */
function mountDashboardCopy(source: Element, mount: HTMLElement) {
  const copy = source.cloneNode(true) as HTMLElement;
  copy.querySelectorAll('[id]').forEach((element) => element.removeAttribute('id'));
  copy.querySelectorAll('.kpi, .chart').forEach((element) => element.removeAttribute('style'));
  copy.querySelectorAll<HTMLElement>('[data-count]').forEach((element) => {
    element.textContent = `${element.dataset.count}${element.dataset.suffix ?? ''}`;
  });
  mount.replaceChildren(copy);
}

/**
 * Shows the dashboard as a shell with empty slots plus a layer holding its seven live blocks.
 * `place` moves the shell and flies each block between a free pose and its slot.
 */
function createDashboard(source: Element, shell: HTMLElement, fly: HTMLElement) {
  mountDashboardCopy(source, shell);
  mountDashboardCopy(source, fly);

  const blocks = [...fly.querySelectorAll<HTMLElement>('.kpi, .chart')].map((element) => ({
    element,
    x: 0,
    y: 0,
    width: 0,
    height: 0
  }));

  const measure = () => {
    const flyTransform = fly.style.transform;
    fly.style.transform = 'none';
    const base = fly.getBoundingClientRect();
    const ratio = base.width / DASHBOARD_WIDTH;

    blocks.forEach((block) => {
      const blockTransform = block.element.style.transform;
      block.element.style.transform = 'none';
      const bounds = block.element.getBoundingClientRect();
      block.x = (bounds.left + bounds.width / 2 - base.left) / ratio;
      block.y = (bounds.top + bounds.height / 2 - base.top) / ratio;
      block.width = bounds.width / ratio;
      block.height = bounds.height / ratio;
      block.element.style.transform = blockTransform;
    });
    fly.style.transform = flyTransform;
  };

  const place = (pose: Pose, poseOf: (index: number) => BlockPose, landOf: (index: number) => number) => {
    const matrix = new DOMMatrix()
      .translate(pose.x, pose.y)
      .rotate(pose.rotate)
      .scale(pose.scale)
      .translate(-DASHBOARD_WIDTH / 2, -DASHBOARD_HEIGHT / 2);
    const inverse = matrix.inverse();
    shell.style.transform = matrix.toString();
    fly.style.transform = matrix.toString();

    blocks.forEach((block, index) => {
      const { element } = block;
      const land = landOf(index);
      if (land >= 1) {
        element.style.transform = 'none';
        element.style.opacity = '1';
        element.style.setProperty('--lift', '0');
        return;
      }

      const free = poseOf(index);
      const slot = matrix.transformPoint(new DOMPoint(block.x, block.y));
      const arc = Math.sin(land * Math.PI) * -46;
      const target = new DOMMatrix()
        .translate(lerp(free.x, slot.x, land), lerp(free.y, slot.y, land) + arc)
        .rotate(lerp(free.rotate, pose.rotate, land))
        .scale(lerp(free.scale, pose.scale, land));

      element.style.transform = new DOMMatrix()
        .translate(block.width / 2 - block.x, block.height / 2 - block.y)
        .multiply(inverse)
        .multiply(target)
        .translate(-block.width / 2, -block.height / 2)
        .toString();
      element.style.opacity = String(lerp(free.opacity, 1, land));
      element.style.setProperty('--lift', String(0.32 * (1 - land)));
    });
  };

  return { measure, place };
}

/** Falling pieces of torn paper. */
function createScraps(context: CanvasRenderingContext2D) {
  const scraps: Scrap[] = [];

  const throwFrom = (x: number, y: number, amount: number, power = 1) => {
    for (let index = 0; index < amount; index++) {
      const size = random(8, 26);
      const shape = Array.from({ length: 5 }, (_, corner): [number, number] => [
        Math.cos(corner * 1.257) * size * random(0.5, 1),
        Math.sin(corner * 1.257) * size * random(0.4, 0.9)
      ]);
      const color = Math.random() < 0.62 ? PAPER_COLOR : pick(SCRAP_COLORS);
      scraps.push({
        x,
        y,
        speedX: random(-420, 420) * power,
        speedY: random(-720, -120) * power,
        angle: random(0, 6),
        turn: random(-9, 9),
        flip: random(0, 6),
        flipSpeed: random(4, 13),
        shape,
        color
      });
    }
    if (scraps.length > MAX_SCRAPS) scraps.splice(0, scraps.length - MAX_SCRAPS);
  };

  const draw = (delta: number) => {
    context.clearRect(PAPER.left, PAPER.top, PAPER.width, PAPER.height);

    for (let index = scraps.length - 1; index >= 0; index--) {
      const scrap = scraps[index];
      scrap.speedX *= Math.exp(-delta * 0.9);
      scrap.speedY = Math.min(scrap.speedY + 900 * delta, 330);
      scrap.x += scrap.speedX * delta + Math.sin(scrap.flip) * 1.2;
      scrap.y += scrap.speedY * delta;
      scrap.angle += scrap.turn * delta;
      scrap.flip += scrap.flipSpeed * delta;
      if (scrap.y > PAPER.top + PAPER.height) {
        scraps.splice(index, 1);
        continue;
      }

      const facing = Math.cos(scrap.flip);
      context.save();
      context.translate(scrap.x, scrap.y);
      context.rotate(scrap.angle);
      context.scale(1, facing);
      context.fillStyle = facing > 0 ? scrap.color : '#f4f6fc';
      context.beginPath();
      scrap.shape.forEach(([x, y]) => context.lineTo(x, y));
      context.fill();
      context.restore();
    }
  };

  return { throwFrom, draw };
}

/** Wrapping paper that can be torn anywhere, then ripped in two along a seam. */
function createPaper(
  world: HTMLElement,
  headline: string[],
  throwScraps: (x: number, y: number, amount: number) => void
) {
  const back = createPaperContext(world.querySelector<HTMLCanvasElement>('.xm-back')!, PAPER_DENSITY);
  const front = createPaperContext(world.querySelector<HTMLCanvasElement>('.xm-front')!, PAPER_DENSITY);
  const halves = [...world.querySelectorAll<HTMLCanvasElement>('.xm-half')].map((canvas) =>
    createPaperContext(canvas, PAPER_DENSITY)
  );
  const seam = Array.from({ length: 90 }, (_, index): [number, number] => [
    STAGE_WIDTH / 2 + Math.sin(index * 0.3) * 34 + random(-9, 9),
    PAPER.top + (index / 89) * PAPER.height
  ]);
  let isSplit = false;

  back.fillStyle = '#fdfdfd';
  back.fillRect(PAPER.left, PAPER.top, PAPER.width, PAPER.height);
  front.fillStyle = PAPER_COLOR;
  front.fillRect(PAPER.left, PAPER.top, PAPER.width, PAPER.height);
  drawPaperPrint(front);
  drawPaperFolds(front);
  drawHeadline(front, headline);
  back.globalCompositeOperation = 'destination-out';
  front.globalCompositeOperation = 'destination-out';

  const tearAt = (x: number, y: number, radius: number) => {
    const edge = Array.from({ length: 34 }, (_, index) => {
      const angle = (index / 34) * Math.PI * 2;
      const inner = radius * random(0.86, 1.08);
      return { cos: Math.cos(angle), sin: Math.sin(angle), inner, outer: inner + random(5, 19) };
    });

    back.beginPath();
    edge.forEach(({ cos, sin, inner }) => back.lineTo(x + cos * inner, y + sin * inner));
    back.fill();
    front.beginPath();
    edge.forEach(({ cos, sin, outer }) => front.lineTo(x + cos * outer, y + sin * outer));
    front.fill();
  };

  const tearLine = (from: Point, to: Point, radius: number) => {
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / (radius * 0.45)));
    for (let step = 1; step <= steps; step++) {
      tearAt(lerp(from.x, to.x, step / steps), lerp(from.y, to.y, step / steps), radius);
    }
  };

  const drawHalves = () => {
    halves.forEach((half, side) => {
      const outerEdge = side ? PAPER.left + PAPER.width : PAPER.left;
      half.clearRect(PAPER.left, PAPER.top, PAPER.width, PAPER.height);
      half.save();
      half.beginPath();
      half.moveTo(outerEdge, PAPER.top);
      seam.forEach(([x, y]) => half.lineTo(x, y));
      half.lineTo(outerEdge, PAPER.top + PAPER.height);
      half.clip();
      half.drawImage(back.canvas, PAPER.left, PAPER.top, PAPER.width, PAPER.height);
      half.drawImage(front.canvas, PAPER.left, PAPER.top, PAPER.width, PAPER.height);
      half.restore();
    });
  };

  const setSplit = (split: boolean) => {
    if (isSplit === split) return;

    isSplit = split;
    world.classList.toggle('xm-split', split);
    if (!split) return;

    drawHalves();
    for (let y = 60; y < 420; y += 60) throwScraps(STAGE_WIDTH / 2, y, 11);
  };

  const pullApart = (amount: number) => {
    halves.forEach(({ canvas }, side) => {
      const direction = side ? 1 : -1;
      canvas.style.transform = `translate(${direction * amount * amount * 1500}px, ${amount * amount * 260}px) rotate(${direction * smooth(amount) * 34}deg)`;
      canvas.style.visibility = amount >= 1 ? 'hidden' : 'visible';
    });
  };

  return { tearAt, tearLine, setSplit, pullApart, isSplit: () => isSplit };
}

/** The spiral the intro tears open, from the outside in. */
function introTearPoint(step: number): Point {
  const amount = step / INTRO_TEAR_STEPS;
  const turns = amount * 4.02;
  const angle = turns * Math.PI * 2 + Math.PI;
  const reach = 1 - 0.27 * Math.floor(turns);
  const squareOff = (value: number) => Math.sign(value) * Math.abs(value) ** 0.72;

  return { x: 720 + squareOff(Math.cos(angle)) * 520 * reach, y: 606 + squareOff(Math.sin(angle)) * 190 * reach };
}

async function waitForPhotos(world: HTMLElement) {
  const decodes = [...world.querySelectorAll('img')].map((image) => image.decode().catch(() => undefined));
  const waitLimit = new Promise<void>((resolve) => setTimeout(resolve, PHOTO_WAIT_LIMIT_MS));
  await Promise.race([Promise.all(decodes), waitLimit]);
}

/** Runs the Christmas scene inside the homepage hero. Returns a function that stops it. */
export function startChristmasHero(world: HTMLElement): () => void {
  const root = document.documentElement;
  const stick = world.closest<HTMLElement>('.hs-stick')!;
  const hero = world.closest<HTMLElement>('.hs')!;
  const lead = hero.querySelector<HTMLElement>('.hs-lead')!;
  const headline = splitHeadline(hero.querySelector('h1')!.textContent ?? '');
  const listeners = new AbortController();
  const { signal } = listeners;
  let stageScale = 1;
  let isVisible = true;
  let frameId = 0;
  let visibilityObserver: IntersectionObserver | undefined;

  const fit = () => {
    stageScale = Math.min(stick.clientWidth / STAGE_WIDTH, stick.clientHeight / STAGE_HEIGHT);
    world.style.transform = `scale(${stageScale})`;
  };

  const toStage = (event: MouseEvent): Point => {
    const bounds = world.getBoundingClientRect();
    return { x: (event.clientX - bounds.left) / stageScale, y: (event.clientY - bounds.top) / stageScale };
  };

  const readProgress = () => {
    const bounds = hero.getBoundingClientRect();
    return clamp(-bounds.top / (bounds.height - window.innerHeight));
  };

  const start = () => {
    const scrapsCanvas = world.querySelector<HTMLCanvasElement>('.xm-scraps')!;
    const scraps = createScraps(createPaperContext(scrapsCanvas, 1));
    const paper = createPaper(world, headline, scraps.throwFrom);
    const dashboard = createDashboard(
      hero.querySelector('.db-scale .db')!,
      world.querySelector<HTMLElement>('.xm-shell')!,
      world.querySelector<HTMLElement>('.xm-fly')!
    );
    dashboard.measure();

    const team = [...world.querySelectorAll<HTMLElement>('.xm-person')].map(
      (element, index): Person => ({
        ...CHRISTMAS_TEAM[index],
        element,
        offsetY: HIDDEN_OFFSET,
        speed: 0,
        isOut: false
      })
    );

    let dragFrom: Point | null = null;
    let tearStep = 0;
    let introSeconds = 0;
    let time = 0;
    let progress = readProgress();
    let lastFrameAt = performance.now();

    stick.addEventListener(
      'pointerdown',
      (event) => {
        if ((event.target as Element).closest('.hs-lead') || paper.isSplit()) return;

        dragFrom = toStage(event);
        paper.tearAt(dragFrom.x, dragFrom.y, 40);
        scraps.throwFrom(dragFrom.x, dragFrom.y, 5, 0.6);
      },
      { signal }
    );
    window.addEventListener(
      'pointermove',
      (event) => {
        if (!dragFrom || paper.isSplit()) return;

        const point = toStage(event);
        if (Math.hypot(point.x - dragFrom.x, point.y - dragFrom.y) < 7) return;

        paper.tearLine(dragFrom, point, random(34, 50));
        scraps.throwFrom(point.x, point.y, 2, 0.6);
        dragFrom = point;
      },
      { signal }
    );
    const endDrag = () => (dragFrom = null);
    window.addEventListener('pointerup', endDrag, { signal });
    window.addEventListener('pointercancel', endDrag, { signal });
    stick.addEventListener(
      'click',
      (event) => {
        if ((event.target as Element).closest('.hs-lead') || paper.isSplit()) return;

        const point = toStage(event);
        const person = team.findLast(
          ({ left, top, width }) => point.x > left + 60 && point.x < left + width - 60 && point.y > top
        );
        if (!person) return;

        person.speed = -820;
        scraps.throwFrom(person.left + person.width / 2, person.top + 40, 16, 0.8);
      },
      { signal }
    );

    const moveTeam = (delta: number, intro: number) => {
      team.forEach((person, index) => {
        const entryOrder = (index + team.length - BACK_ROW_COUNT) % team.length;
        if (intro > 0.42 + entryOrder * 0.05 && !person.isOut) {
          person.isOut = true;
          person.speed = -300;
        }

        const target = person.isOut ? 0 : HIDDEN_OFFSET;
        person.speed = (person.speed + (target - person.offsetY) * 130 * delta) * Math.exp(-delta * 9);
        person.offsetY += person.speed * delta;

        const leave = span(progress, 0.36 + index * 0.012, 0.58 + index * 0.012) * 640;
        const bob = Math.sin(time * 2 + index * 1.3) * 5;
        const sway = Math.sin(time * 1.5 + index * 2) * 1.6;
        person.element.style.transform = `translateY(${person.offsetY + leave + bob}px) rotate(${sway}deg)`;
      });
    };

    const moveDashboard = (intro: number) => {
      const pose = mixPose(DASHBOARD_START, DASHBOARD_FINAL, span(progress, 0.26, 0.64));
      const floatingPose = (index: number): BlockPose => {
        const block = FLOATING_BLOCKS[index];
        const burst = smooth(clamp(intro * 2.4 - 1 - index * 0.07));
        const bob = Math.sin(time * 1.6 + index * 1.9) * 9;

        return {
          x: lerp(720, block.x, burst),
          y: lerp(640, block.y, burst) - Math.sin(burst * Math.PI) * 170 + bob,
          scale: block.scale * lerp(0.2, 1, burst),
          rotate: block.rotate + (1 - burst) * 220 + Math.sin(time + index) * 3,
          opacity: clamp(burst * 5)
        };
      };
      dashboard.place(pose, floatingPose, (index) => span(progress, 0.3 + index * 0.045, 0.6 + index * 0.045));
    };

    const moveLead = () => {
      const drop = span(progress, 0.06, 0.24);
      lead.style.transform = `translate(-50%, ${drop * 260}px) rotate(${-1.2 + drop * 16}deg)`;
      lead.style.visibility = drop >= 1 ? 'hidden' : 'visible';
    };

    const frame = (now: number) => {
      const elapsed = (now - lastFrameAt) / 1000;
      const delta = Math.min(0.04, elapsed);
      lastFrameAt = now;
      time += delta;
      introSeconds += Math.min(0.25, elapsed);
      const intro = clamp(introSeconds / INTRO_SECONDS);
      progress = lerp(progress, readProgress(), 1 - Math.exp(-delta * 11));

      const wantedStep = Math.floor(clamp((intro - 0.12) / 0.55) * INTRO_TEAR_STEPS);
      while (tearStep < wantedStep) {
        const from = introTearPoint(tearStep);
        tearStep++;
        const to = introTearPoint(tearStep);
        paper.tearLine(from, to, 74);
        if (!paper.isSplit()) scraps.throwFrom(to.x, to.y, 2);
      }

      moveTeam(delta, intro);
      paper.setSplit(progress > SPLIT_PROGRESS);
      paper.pullApart(clamp((progress - SPLIT_PROGRESS) / 0.36));
      moveLead();
      moveDashboard(intro);
      scraps.draw(delta);
      root.classList.add('xmas-ready');
      frameId = isVisible ? requestAnimationFrame(frame) : 0;
    };

    visibilityObserver = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
        root.classList.toggle('xmas-past', !isVisible);
        if (!isVisible || frameId) return;

        lastFrameAt = performance.now();
        frameId = requestAnimationFrame(frame);
      },
      { rootMargin: `-${NAV_HEIGHT}px 0px 0px 0px` }
    );
    visibilityObserver.observe(hero);
    window.addEventListener('resize', dashboard.measure, { signal });
    frameId = requestAnimationFrame(frame);
  };

  fit();
  window.addEventListener('resize', fit, { signal });

  Promise.all([document.fonts.load(HEADLINE_FONT).catch(() => undefined), waitForPhotos(world)]).then(() => {
    if (!signal.aborted) start();
  });

  return () => {
    listeners.abort();
    visibilityObserver?.disconnect();
    cancelAnimationFrame(frameId);
    root.classList.remove('xmas-ready', 'xmas-past');
    lead.removeAttribute('style');
  };
}
