/* Footage kit: helpers for graphics that live on the speaker's own footage.
 * Load after lib/engine.js and lib/cinema.js (motion-graphics runtime), plus img/hands.js and img/logos.js.
 * Hands: window.HANDS from scripts/hands.py. Mattes: mattes/css/f_00000.png from scripts/mattes-css.py.
 */

const FK = { blue: '#2F5BE0', blueRgb: '47,91,224', amber: '#F5A524', amberRgb: '245,165,36', green: '#22C55E', paper: '#FBFAF6' };

function fkHandWindow(T, side, radius) {
  const frames = window.HANDS || [];
  const center = Math.round(T * 30);
  let sumX = 0;
  let sumY = 0;
  let count = 0;
  for (let i = center - radius; i <= center + radius; i += 1) {
    const hands = frames[i] || [];
    for (const hand of hands) {
      const onSide = side === 'L' ? hand[0] < 0.5 : hand[0] >= 0.5;
      if (!onSide) continue;
      sumX += hand[0];
      sumY += hand[1];
      count += 1;
    }
  }
  if (!count) return null;

  return { x: (sumX / count) * W, y: (sumY / count) * H };
}

/** Smoothed hand centre in canvas pixels; widens the search window when tracking drops out. */
function fkHand(T, side, fallback = null) {
  for (const radius of [4, 10, 20, 40]) {
    const point = fkHandWindow(T, side, radius);
    if (point) return point;
  }

  return fallback;
}

/** Both hands at once, ordered left to right, for frames where the two hands share a side. */
function fkPair(T, fallback) {
  const frames = window.HANDS || [];
  const center = Math.round(T * 30);
  const left = { x: 0, y: 0 };
  const right = { x: 0, y: 0 };
  let count = 0;
  for (let i = center - 5; i <= center + 5; i += 1) {
    const hands = frames[i] || [];
    if (hands.length !== 2) continue;
    const [first, second] = hands[0][0] < hands[1][0] ? hands : [hands[1], hands[0]];
    left.x += first[0];
    left.y += first[1];
    right.x += second[0];
    right.y += second[1];
    count += 1;
  }
  if (!count) return fallback;

  return { left: { x: (left.x / count) * W, y: (left.y / count) * H }, right: { x: (right.x / count) * W, y: (right.y / count) * H } };
}

function fkMattePath(T) {
  return `mattes/css/f_${String(Math.round(T * FPS)).padStart(5, '0')}.png`;
}

const FK_MATTES = new Map();

/** Loads the person matte for T so a behind layer can use it as a mask in the same frame. */
function fkPrepareMatte(T) {
  const src = fkMattePath(T);
  if (!FK_MATTES.has(src)) {
    const image = new Image();
    image.src = src;
    FK_MATTES.set(src, image.decode().catch(() => {}));
    if (FK_MATTES.size > 40) FK_MATTES.delete(FK_MATTES.keys().next().value);
  }

  return FK_MATTES.get(src);
}

/** A full-frame layer whose content is cut out where the speaker is. */
function fkBehind(parent) {
  const layer = el('div', 'abs', parent);
  css(layer, { inset: 0, maskSize: '100% 100%', webkitMaskSize: '100% 100%', maskRepeat: 'no-repeat' });

  return layer;
}

function fkUpdateBehind(layer, T) {
  const url = `url(${fkMattePath(T)})`;
  layer.style.maskImage = url;
  layer.style.webkitMaskImage = url;
}

function fkPhoto(parent, src, { brightness = 0.32, blur = 4, saturate = 0.8, position = 'center' } = {}) {
  preload(src);
  const photo = el('div', 'abs', parent);
  css(photo, { inset: '-4%', backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: position, filter: `brightness(${brightness}) blur(${blur}px) saturate(${saturate})` });

  return photo;
}

function fkGlassTile(parent, size, inner, { tone = 'rgba(20,24,36,0.96)' } = {}) {
  const tile = el('div', 'abs', parent);
  css(tile, { width: size + 'px', height: size + 'px', borderRadius: size * 0.22 + 'px', background: `linear-gradient(160deg, rgba(255,255,255,0.16), rgba(255,255,255,0.02)), ${tone}`, boxShadow: '0 30px 70px rgba(0,0,0,0.55), inset 0 1px 0 rgba(255,255,255,0.35), 0 0 0 1px rgba(255,255,255,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' });
  el('div', '', tile, inner);

  return tile;
}

function fkCioSvg(height, color = '#FFFFFF') {
  return `<svg width="${(height * 916) / 666}" height="${height}" viewBox="55 180 916 666" fill="${color}" style="display:block">${LOGO_PATHS}</svg>`;
}

function fkBrowser(parent, { src, w, url = 'help.yourcompany.com' }) {
  preload(src);
  const frame = el('div', 'abs', parent);
  const imageHeight = Math.round((w * 1100) / 1440);
  css(frame, { width: w + 'px', borderRadius: '14px', overflow: 'hidden', background: '#0D0F16', boxShadow: '0 50px 120px rgba(0,0,0,0.6), 0 0 0 1px rgba(255,255,255,0.14)' });
  const bar = el('div', '', frame);
  css(bar, { height: '34px', display: 'flex', alignItems: 'center', gap: '7px', padding: '0 14px', background: 'linear-gradient(#1C1F2A, #151821)' });
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((color) => {
    const dot = el('div', '', bar);
    css(dot, { width: '11px', height: '11px', borderRadius: '50%', background: color });
  });
  const address = el('div', '', bar, url);
  css(address, { marginLeft: '14px', flex: 1, height: '20px', borderRadius: '6px', background: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.7)', fontFamily: 'var(--mono)', fontSize: '12px', lineHeight: '20px', paddingLeft: '10px' });
  const shot = el('div', '', frame);
  css(shot, { height: imageHeight + 'px', backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'top center' });

  return frame;
}

function fkVeil(parent, color = 'rgba(5,8,16,0.8)') {
  const veil = el('div', 'abs', parent);
  css(veil, { inset: 0, background: color });

  return veil;
}

function fkLogo(name, size, fill) {
  return brandLogo(name, size, fill);
}

function fkLines(parent, widths, color = 'rgba(23,20,15,0.12)', height = 12, gap = 16) {
  const holder = el('div', '', parent);
  css(holder, { display: 'flex', flexDirection: 'column', gap: gap + 'px' });
  widths.forEach((width) => {
    const line = el('div', '', holder);
    css(line, { height: height + 'px', width: width + '%', borderRadius: height / 2 + 'px', background: color });
  });

  return holder;
}

function fkPaperTexture() {
  return 'repeating-linear-gradient(0deg, rgba(120,100,70,0.025) 0 1px, transparent 1px 3px), linear-gradient(175deg, #FFFEFB 0%, #F6F2EA 100%)';
}

function fkDocPage(parent, { brand, title, w = 420, h = 540, kicker }) {
  const page = el('div', 'abs', parent);
  css(page, { width: w + 'px', height: h + 'px', borderRadius: '14px', background: fkPaperTexture(), boxShadow: '0 2px 4px rgba(0,0,0,0.18), 0 40px 80px rgba(0,0,0,0.45)', padding: '34px', boxSizing: 'border-box', color: '#17140F' });
  const head = el('div', '', page);
  css(head, { display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '22px' });
  if (brand === 'cio') el('div', '', head, `<svg width="${30 * 1.375}" height="30" viewBox="55 180 916 666" fill="#0233BD">${LOGO_PATHS}</svg>`);
  else if (brand) el('div', '', head, fkLogo(brand, 30, brand === 'notion' ? '#111' : '#1868DB'));
  const label = el('div', '', head, kicker || (brand === 'notion' ? 'Notion' : brand === 'confluence' ? 'Confluence' : brand === 'cio' ? 'ClassroomIO' : 'Doc'));
  css(label, { fontSize: '20px', fontWeight: 600, color: '#5B5346' });
  const heading = el('div', '', page, title);
  css(heading, { fontSize: '34px', fontWeight: 750, letterSpacing: '-0.035em', marginBottom: '24px' });
  const body = el('div', '', page);
  css(body, { display: 'flex', flexDirection: 'column', gap: '16px' });

  return { page, body, heading };
}

function fkTextLine(parent, html, size = 24) {
  const line = el('div', '', parent, html);
  css(line, { fontSize: size + 'px', lineHeight: 1.3, padding: '4px 10px', margin: '-4px -10px', borderRadius: '8px', color: '#2A251D' });

  return line;
}

function fkBar(parent, width, color = 'rgba(23,20,15,0.12)') {
  const bar = el('div', '', parent);
  css(bar, { height: '12px', width: width + '%', borderRadius: '6px', background: color });

  return bar;
}

function fkCourseCard(parent, { title, lessons, w = 460, dark = false }) {
  const card = el('div', 'abs', parent);
  css(card, { width: w + 'px', borderRadius: '18px', overflow: 'hidden', background: dark ? 'rgba(16,19,30,0.96)' : '#FFFFFF', boxShadow: '0 40px 90px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.08)', color: dark ? '#F2EEE6' : '#17140F' });
  const hero = el('div', '', card);
  css(hero, { height: '120px', background: `linear-gradient(135deg, #0B1640 0%, #0233BD 100%)`, position: 'relative', padding: '22px', boxSizing: 'border-box', display: 'flex', flexDirection: 'column', justifyContent: 'flex-end' });
  el('div', '', hero, 'COURSE').style.cssText = 'font-family:var(--mono);font-size:13px;letter-spacing:.28em;color:rgba(255,255,255,.7)';
  el('div', '', hero, title).style.cssText = 'font-size:28px;font-weight:750;letter-spacing:-.03em;color:#fff;margin-top:6px';
  const list = el('div', '', card);
  css(list, { padding: '16px', display: 'flex', flexDirection: 'column', gap: '10px' });
  const rows = lessons.map((lesson, index) => {
    const row = el('div', '', list);
    css(row, { display: 'flex', alignItems: 'center', gap: '14px', padding: '12px 14px', borderRadius: '12px', background: dark ? 'rgba(255,255,255,0.05)' : '#F6F4EF' });
    const icon = el('div', '', row, '<svg width="12" height="12" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="#fff"/></svg>');
    css(icon, { width: '30px', height: '30px', borderRadius: '50%', background: dark ? '#2F5BE0' : '#17140F', display: 'flex', alignItems: 'center', justifyContent: 'center', flex: 'none' });
    el('div', '', row, String(index + 1).padStart(2, '0')).style.cssText = 'font-family:var(--mono);font-size:14px;opacity:.55;width:24px';
    const name = el('div', '', row, lesson);
    css(name, { fontSize: '21px', fontWeight: 550, letterSpacing: '-0.01em' });

    return row;
  });

  return { card, rows };
}

function fkSparks(parent, seed, count = 26) {
  const random = seeded(seed);
  const sparks = [];
  for (let i = 0; i < count; i += 1) {
    const node = el('div', 'abs', parent);
    const size = 3 + random() * 6;
    css(node, { width: size + 'px', height: size + 'px', borderRadius: '50%', background: '#FFFFFF', boxShadow: `0 0 12px rgba(${FK.blueRgb},0.9), 0 0 24px rgba(255,255,255,0.6)`, opacity: 0 });
    sparks.push({ node, angle: random() * Math.PI * 2, speed: 260 + random() * 520, life: 0.45 + random() * 0.5 });
  }

  return sparks;
}

function fkUpdateSparks(sparks, T, at, x, y) {
  sparks.forEach((spark) => {
    const local = T - at;
    if (local < 0 || local > spark.life) {
      spark.node.style.opacity = 0;
      return;
    }

    const travel = ease.outCubic(local / spark.life) * spark.speed * 0.5;
    css(spark.node, { left: x + Math.cos(spark.angle) * travel + 'px', top: y + Math.sin(spark.angle) * travel + 20 * local * local * 40 + 'px', opacity: String(1 - local / spark.life) });
  });
}

function fkDust(parent, seed, count = 60) {
  const canvas = el('canvas', 'abs', parent);
  canvas.width = W;
  canvas.height = H;
  css(canvas, { left: 0, top: 0, width: W + 'px', height: H + 'px', pointerEvents: 'none' });
  const random = seeded(seed);
  const motes = Array.from({ length: count }, () => ({ dx: random() - 0.5, dy: random(), r: 1 + random() * 2.5, delay: random() * 0.3, drift: 0.6 + random() * 0.8 }));

  return { canvas, motes };
}

function fkUpdateDust(dust, T, at, box) {
  const context = dust.canvas.getContext('2d');
  context.clearRect(0, 0, W, H);
  const local = T - at;
  if (local < 0 || local > 1.6) return;

  context.globalCompositeOperation = 'lighter';
  dust.motes.forEach((mote, index) => {
    const life = clamp((local - mote.delay) / 1.2);
    if (life <= 0 || life >= 1) return;

    const x = box.x + (index / dust.motes.length) * box.w + mote.dx * 160 * life * mote.drift;
    const y = box.y + box.h * mote.dy - 140 * life * mote.drift;
    context.fillStyle = `rgba(255,236,200,${0.9 * (1 - life)})`;
    context.beginPath();
    context.arc(x, y, mote.r, 0, Math.PI * 2);
    context.fill();
  });
}

function fkTitleLine(parent, { lead, accent, size = 120, top, color = '#F2EEE6', accentColor = '#FFE7B8', glowRgb = '255,214,160' }) {
  const line = el('div', 'abs cine', parent);
  css(line, { left: 0, right: 0, top: top + 'px', textAlign: 'center', whiteSpace: 'nowrap' });
  const leadSpan = el('span', '', line);
  css(leadSpan, { fontSize: size + 'px', fontWeight: 800, letterSpacing: '-0.05em', color });
  const leadLetters = letters(leadSpan, lead);
  let accentLetters = [];
  if (accent) {
    const accentSpan = el('span', 'serif-i', line);
    css(accentSpan, { fontSize: size * 1.3 + 'px', color: accentColor, textShadow: glow(glowRgb, 0.55) });
    accentLetters = letters(accentSpan, accent);
  }

  return { line, leadLetters, accentLetters };
}

function fkSyncPage(parent, { brand, title, x, y, rowsText }) {
  const card = el('div', 'abs', parent);
  css(card, { left: x + 'px', top: y + 'px', width: '400px', borderRadius: '16px', overflow: 'hidden', background: fkPaperTexture(), boxShadow: '0 40px 90px rgba(0,0,0,0.5), 0 0 0 1px rgba(255,255,255,0.3)', color: '#17140F' });
  const head = el('div', '', card);
  css(head, { display: 'flex', alignItems: 'center', gap: '10px', padding: '16px 20px', borderBottom: '1px solid rgba(23,20,15,0.08)', fontSize: '17px', fontWeight: 600, color: '#5B5346' });
  if (brand === 'notion') el('div', '', head, fkLogo('notion', 22, '#111'));
  else el('div', '', head, fkCioSvg(20, '#0233BD'));
  el('div', '', head, brand === 'notion' ? 'Notion' : 'ClassroomIO · Knowledge Base');
  const body = el('div', '', card);
  css(body, { padding: '20px 22px 24px' });
  const heading = el('div', '', body, title);
  css(heading, { fontSize: '28px', fontWeight: 750, letterSpacing: '-0.03em', marginBottom: '14px' });
  const rows = rowsText.map((text) => {
    const row = el('div', '', body);
    css(row, { fontSize: '19px', lineHeight: 1.35, padding: '5px 8px', margin: '0 -8px 4px', borderRadius: '8px' });
    const value = el('span', '', row, text);

    return { row, value };
  });
  fkLines(body, [88, 64], 'rgba(23,20,15,0.1)', 9, 10).style.marginTop = '10px';

  return { card, rows };
}

const FK_ICON = {
  book: '<path d="M12 7v14"/><path d="M3 18a1 1 0 0 1-1-1V4a1 1 0 0 1 1-1h5a4 4 0 0 1 4 4 4 4 0 0 1 4-4h5a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1h-6a3 3 0 0 0-3 3 3 3 0 0 0-3-3z"/>',
  clipboard: '<rect width="8" height="4" x="8" y="2" rx="1"/><path d="M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2"/><path d="m9 14 2 2 4-4"/>',
  clock: '<circle cx="12" cy="12" r="10"/><path d="M12 6v6l4 2"/>',
  flag: '<path d="M4 22V4a1 1 0 0 1 .4-.8A6 6 0 0 1 8 2c3 0 5 2 7.333 2q2 0 3.067-.8A1 1 0 0 1 20 4v10a1 1 0 0 1-.4.8A6 6 0 0 1 16 16c-3 0-5-2-8-2a6 6 0 0 0-4 1.528"/>',
  chevron: '<path d="m9 18 6-6-6-6"/>',
  verified: '<path d="M3.85 8.62a4 4 0 0 1 4.78-4.77 4 4 0 0 1 6.74 0 4 4 0 0 1 4.78 4.78 4 4 0 0 1 0 6.74 4 4 0 0 1-4.77 4.78 4 4 0 0 1-6.75 0 4 4 0 0 1-4.78-4.77 4 4 0 0 1 0-6.76Z"/><path d="m9 12 2 2 4-4"/>'
};

function fkIcon(name, size, color = 'currentColor', stroke = 2) {
  return `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${stroke}" stroke-linecap="round" stroke-linejoin="round" style="display:inline-block;vertical-align:middle;flex:none">${FK_ICON[name]}</svg>`;
}

/** The Knowledge Base article card from the lesson reading panel (lesson-kb-page-card.svelte), at video scale. */
function fkArticleCard(parent, { title, excerpt, emoji, cover, minutes = 3, required = false, verified = true, w = 330 }) {
  const k = w / 300;
  preload(cover);
  const card = el('div', 'abs', parent);
  css(card, { width: w + 'px', borderRadius: 10 * k + 'px', overflow: 'hidden', background: '#FFFFFF', border: `${1.5 * k}px solid ${required ? '#FCA5A5' : '#E4E4E7'}`, color: '#09090B', fontFamily: 'var(--sans)', boxShadow: '0 30px 70px rgba(0,0,0,0.45)' });
  const strip = el('div', '', card);
  css(strip, { height: 44 * k + 'px', backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center' });
  const icon = el('div', 'abs', card, emoji);
  css(icon, { left: 12 * k + 'px', top: 26 * k + 'px', width: 30 * k + 'px', height: 30 * k + 'px', borderRadius: 7 * k + 'px', background: '#FFFFFF', border: `${1 * k}px solid #E4E4E7`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 17 * k + 'px' });
  const body = el('div', '', card);
  css(body, { padding: `${20 * k}px ${12 * k}px ${10 * k}px` });
  const heading = el('div', '', body, title);
  css(heading, { fontSize: 13 * k + 'px', fontWeight: 600, lineHeight: 1.35 });
  const text = el('div', '', body, excerpt);
  css(text, { fontSize: 12 * k + 'px', lineHeight: 1.55, color: '#71717A', marginTop: 2 * k + 'px' });
  const meta = el('div', '', body);
  css(meta, { display: 'flex', alignItems: 'center', gap: 8 * k + 'px', marginTop: 8 * k + 'px', fontSize: 11 * k + 'px', color: '#71717A' });
  const requiredBadge = el('span', '', meta, `${fkIcon('flag', 11 * k, '#DC2626', 2.4)}<span>Required</span>`);
  css(requiredBadge, { display: required ? 'inline-flex' : 'none', alignItems: 'center', gap: 4 * k + 'px', height: 18 * k + 'px', padding: `0 ${6 * k}px`, borderRadius: 4 * k + 'px', background: '#FEF2F2', color: '#DC2626', fontWeight: 600 });
  el('span', '', meta, `${fkIcon('clock', 11 * k)} ${minutes} min read`).style.cssText = `display:inline-flex;align-items:center;gap:${4 * k}px`;
  if (verified) el('span', '', meta, `${fkIcon('verified', 11 * k)} Verified`).style.cssText = `display:inline-flex;align-items:center;gap:${4 * k}px`;
  const footer = el('div', '', card);
  css(footer, { display: 'flex', alignItems: 'center', gap: 6 * k + 'px', borderTop: `${1 * k}px solid #E4E4E7`, padding: `${6 * k}px ${12 * k}px`, fontSize: 11 * k + 'px', color: '#71717A' });
  const status = el('span', '', footer, 'Not opened');
  el('span', '', footer, `Read ${fkIcon('chevron', 12 * k, '#0233BD', 2.4)}`).style.cssText = `margin-left:auto;display:inline-flex;align-items:center;gap:${2 * k}px;color:#0233BD;font-weight:500`;

  return { card, requiredBadge, status };
}

/** The academy course card (packages/ui custom/course-card), LMS surface, at video scale. */
function fkAcademyCourseCard(parent, { title, description, lessons, exercises, progress = 0, cover = 'img/covers/1507525428034-b723cf961d3e.jpg', w = 340 }) {
  const k = w / 280;
  preload(cover);
  const card = el('div', 'abs', parent);
  css(card, { width: w + 'px', borderRadius: 4 * k + 'px', overflow: 'hidden', background: '#FFFFFF', border: `${1 * k}px solid #E4E4E7`, color: '#09090B', fontFamily: 'var(--sans)', boxShadow: '0 30px 70px rgba(0,0,0,0.45)' });
  const banner = el('div', '', card);
  css(banner, { height: 150 * k + 'px', backgroundImage: `url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center', position: 'relative' });
  const badge = el('div', 'abs', banner, 'COURSE');
  css(badge, { left: 13 * k + 'px', top: 11 * k + 'px', padding: `${2 * k}px ${8 * k}px`, borderRadius: 4 * k + 'px', background: 'rgba(255,255,255,0.18)', backdropFilter: 'blur(8px)', color: '#FFFFFF', fontSize: 10 * k + 'px', fontWeight: 600, letterSpacing: '0.08em' });
  const body = el('div', '', card);
  css(body, { display: 'flex', flexDirection: 'column', gap: 9 * k + 'px', padding: 16 * k + 'px' });
  el('div', '', body, title).style.cssText = `font-size:${14 * k}px;font-weight:600;letter-spacing:-0.01em`;
  el('div', '', body, description).style.cssText = `font-size:${12 * k}px;line-height:1.4;color:#71717A`;
  const counts = el('div', '', body);
  css(counts, { display: 'flex', gap: 12 * k + 'px', fontSize: 12 * k + 'px', color: '#71717A' });
  const lessonCount = el('span', '', counts, `${fkIcon('book', 14 * k)} ${lessons} lessons`);
  lessonCount.style.cssText = `display:inline-flex;align-items:center;gap:${4 * k}px`;
  el('span', '', counts, `${fkIcon('clipboard', 14 * k)} ${exercises} exercises`).style.cssText = `display:inline-flex;align-items:center;gap:${4 * k}px`;
  const bar = el('div', '', body);
  css(bar, { height: 6 * k + 'px', borderRadius: 3 * k + 'px', background: '#F4F4F5', overflow: 'hidden' });
  const fill = el('div', '', bar);
  css(fill, { height: '100%', width: progress + '%', background: '#0233BD', borderRadius: 3 * k + 'px' });
  const button = el('div', '', body, 'Continue course');
  css(button, { marginTop: 2 * k + 'px', height: 32 * k + 'px', borderRadius: 6 * k + 'px', border: `${1 * k}px solid #E4E4E7`, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 12 * k + 'px', fontWeight: 500 });

  return { card, fill, lessonCount, button };
}

/* The title style from the first test that the owner liked: Geist 500, white, word-by-word mask slide, on a dotted full-width guide. */
const FK_WORD_STAGGER = 4 / 60;
const FK_WORD_DURATION = 9 / 60;

function fkGuides(parent, ys) {
  const shade = el('div', 'abs', parent);
  css(shade, { inset: 0, background: 'linear-gradient(180deg, rgba(6,10,28,0.55) 0%, rgba(6,10,28,0.25) 32%, rgba(6,10,28,0) 52%)' });
  parent.insertBefore(shade, parent.firstChild);
  const holder = el('div', 'abs', parent);
  css(holder, { inset: 0, pointerEvents: 'none' });
  holder.innerHTML = `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0">${ys.map((y) => `<line x1="0" x2="${W}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,0.8)" stroke-width="1.8" stroke-dasharray="2 7" stroke-linecap="round"/>`).join('')}</svg>`;

  return { holder, shade, lines: [...holder.querySelectorAll('line')] };
}

function fkUpdateGuides(guides, T, at, out) {
  const grow = ep(T, at, at + 14 / 60, ease.outCubic);
  guides.lines.forEach((line) => line.setAttribute('x2', String(W * grow)));
  guides.holder.style.opacity = String(1 - prog(T, out, out + 8 / 60));
  guides.shade.style.opacity = String(ep(T, at - 0.1, at + 0.25) * (1 - prog(T, out, out + 0.25)));
}

function fkWords(parent, text, { size, top, left = null, weight = 500, tracking = '-0.055em', align = 'center' }) {
  const row = el('div', 'abs', parent);
  css(row, { top: top + 'px', left: left === null ? '0' : left + 'px', width: left === null ? W + 'px' : 'auto', textAlign: align, whiteSpace: 'nowrap', fontFamily: 'var(--sans)', fontSize: size + 'px', fontWeight: weight, letterSpacing: tracking, lineHeight: 1, color: '#FFFFFF' });
  const words = text.split(' ').map((word, index, all) => {
    const clip = el('span', '', row);
    css(clip, { display: 'inline-block', overflow: 'hidden', verticalAlign: 'top', paddingBottom: '0.14em', marginBottom: '-0.14em' });
    const inner = el('span', '', clip, word + (index < all.length - 1 ? '&nbsp;' : ''));
    inner.style.display = 'inline-block';

    return inner;
  });

  return { row, words };
}

function fkUpdateWords(set, T, at, out = Infinity) {
  const leave = ep(T, out, out + 8 / 60);
  set.words.forEach((word, index) => {
    const start = at + index * FK_WORD_STAGGER;
    const amount = clamp((T - start) / FK_WORD_DURATION);
    word.style.transform = `translateY(${((1 - amount) * 0.9 - leave * 0.9) * 100}%)`;
    word.style.opacity = String(Math.min(amount * 1.4, 1 - leave));
  });
}

function fkPill(parent, html, { tone = 'dark', size = 26 } = {}) {
  const pill = el('div', 'abs', parent, html);
  const dark = tone === 'dark';
  css(pill, { display: 'flex', alignItems: 'center', gap: size * 0.45 + 'px', padding: `${size * 0.5}px ${size * 0.85}px`, borderRadius: '999px', whiteSpace: 'nowrap', fontFamily: 'var(--sans)', fontSize: size + 'px', fontWeight: 600, letterSpacing: '-0.02em', color: dark ? '#FFFFFF' : '#09090B', background: dark ? 'rgba(12,14,22,0.94)' : '#FFFFFF', boxShadow: dark ? '0 0 0 1px rgba(255,255,255,0.16), 0 20px 50px rgba(0,0,0,0.4)' : '0 20px 50px rgba(0,0,0,0.3)' });

  return pill;
}

/** A lesson in the ClassroomIO course player: video, title, linked reading, next-lesson button. */
function fkLessonCard(parent, { w = 520, cover }) {
  const k = w / 520;
  preload(cover);
  const card = el('div', 'abs', parent);
  css(card, { width: w + 'px', borderRadius: 14 * k + 'px', overflow: 'hidden', background: '#FFFFFF', color: '#09090B', fontFamily: 'var(--sans)', boxShadow: '0 40px 90px rgba(0,0,0,0.45), 0 0 0 1px rgba(0,0,0,0.06)' });
  const top = el('div', '', card);
  css(top, { display: 'flex', alignItems: 'center', gap: 10 * k + 'px', padding: `${12 * k}px ${18 * k}px`, borderBottom: '1px solid #E4E4E7', fontSize: 15 * k + 'px', color: '#71717A' });
  top.innerHTML = `${fkCioSvg(16 * k, '#0233BD')}<span>Customer success academy</span><span style="margin-left:auto">Lesson 3 of 12</span>`;
  const video = el('div', '', card);
  css(video, { height: 250 * k + 'px', backgroundImage: `linear-gradient(rgba(0,0,0,0.15), rgba(0,0,0,0.35)), url(${cover})`, backgroundSize: 'cover', backgroundPosition: 'center', position: 'relative' });
  const play = el('div', 'abs', video, '<svg width="30" height="30" viewBox="0 0 24 24"><path d="M8 5l11 7-11 7z" fill="#0233BD"/></svg>');
  css(play, { left: '50%', top: '50%', width: 74 * k + 'px', height: 74 * k + 'px', marginLeft: -37 * k + 'px', marginTop: -37 * k + 'px', borderRadius: '50%', background: '#FFFFFF', display: 'flex', alignItems: 'center', justifyContent: 'center', boxShadow: '0 10px 30px rgba(0,0,0,0.3)' });
  const bar = el('div', 'abs', video);
  css(bar, { left: 0, bottom: 0, height: 5 * k + 'px', width: '0%', background: '#2F5BE0' });
  const body = el('div', '', card);
  css(body, { padding: `${16 * k}px ${18 * k}px ${18 * k}px` });
  el('div', '', body, 'Handling refunds').style.cssText = `font-size:${26 * k}px;font-weight:700;letter-spacing:-0.03em`;
  const slot = el('div', '', body);
  css(slot, { height: 150 * k + 'px', marginTop: 12 * k + 'px', borderRadius: 10 * k + 'px', border: `${1.5 * k}px dashed #D4D4D8`, display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#A1A1AA', fontSize: 15 * k + 'px' });
  slot.textContent = 'Further reading';
  const foot = el('div', '', body);
  css(foot, { display: 'flex', alignItems: 'center', marginTop: 14 * k + 'px' });
  const next = el('div', '', foot);
  css(next, { marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8 * k + 'px', height: 40 * k + 'px', padding: `0 ${16 * k}px`, borderRadius: 8 * k + 'px', fontSize: 16 * k + 'px', fontWeight: 600, background: '#F4F4F5', color: '#A1A1AA' });
  const nextLock = el('span', '', next, '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4"><rect x="4" y="11" width="16" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>');
  el('span', '', next, 'Next lesson');

  return { card, video, play, bar, slot, next, nextLock, k };
}

/** A receipt line card for the pricing moment. */
function fkReceipt(parent, { title, rows, w = 360 }) {
  const card = el('div', 'abs', parent);
  css(card, { width: w + 'px', borderRadius: '16px', background: '#FFFFFF', color: '#09090B', fontFamily: 'var(--sans)', boxShadow: '0 30px 70px rgba(0,0,0,0.45)', padding: '20px 22px', boxSizing: 'border-box' });
  const head = el('div', '', card);
  css(head, { display: 'flex', alignItems: 'center', gap: '10px', fontSize: '15px', color: '#71717A', fontFamily: 'var(--mono)', letterSpacing: '0.12em' });
  head.textContent = 'SUBSCRIPTION';
  el('div', '', card, title).style.cssText = 'font-size:28px;font-weight:700;letter-spacing:-0.03em;margin:6px 0 14px';
  const lines = rows.map((row) => {
    const line = el('div', '', card);
    css(line, { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 0', borderTop: '1px solid #F4F4F5', fontSize: '20px' });
    el('span', '', line, row.label);
    const value = el('span', '', line, row.value);
    css(value, { marginLeft: 'auto', fontWeight: 600, color: '#3F3F46' });

    return { line, value };
  });

  return { card, lines };
}

function fkAddressBar(parent, w = 900) {
  const bar = el('div', 'abs', parent);
  css(bar, { width: w + 'px', height: '92px', borderRadius: '46px', background: 'rgba(255,255,255,0.98)', boxShadow: '0 0 0 1px rgba(255,255,255,0.4), 0 0 60px rgba(173,195,255,0.55), 0 30px 70px rgba(0,0,0,0.35)', display: 'flex', alignItems: 'center', gap: '18px', padding: '0 34px', boxSizing: 'border-box', fontFamily: 'var(--sans)' });
  el('span', '', bar, '<svg width="30" height="30" viewBox="0 0 24 24" fill="none" stroke="#71717A" stroke-width="2.2"><circle cx="11" cy="11" r="7"/><path d="m20 20-3.5-3.5"/></svg>');
  const text = el('span', '', bar);
  css(text, { fontSize: '40px', fontWeight: 500, letterSpacing: '-0.03em', color: '#09090B', whiteSpace: 'nowrap' });
  const caret = el('span', '', bar);
  css(caret, { width: '3px', height: '44px', background: '#0233BD', marginLeft: '-14px' });

  return { bar, text, caret };
}

/* The lower third from the first test: name and role as plain type on a dotted line, no card. */
function fkLowerThird(parent) {
  const holder = el('div', 'abs', parent);
  css(holder, { inset: 0, textShadow: '0 2px 18px rgba(0,0,0,0.35)' });
  holder.innerHTML = `<svg width="${W}" height="${H}" style="position:absolute;left:0;top:0"><line x1="0" x2="0" y1="678" y2="678" stroke="rgba(255,255,255,0.85)" stroke-width="1.8" stroke-dasharray="2 7" stroke-linecap="round"/></svg>`;
  const line = holder.querySelector('line');
  const name = fkWords(holder, 'Rotimi Best', { size: 64, top: 560, left: 110, align: 'left', tracking: '-0.04em' });
  const role = fkWords(holder, 'Founder, ClassroomIO', { size: 24, top: 640, left: 110, align: 'left', tracking: '0.1em' });
  role.row.style.fontFamily = 'var(--mono)';
  role.row.style.color = 'rgba(255,255,255,0.92)';

  return { holder, line, name, role };
}

function fkUpdateLowerThird(lower, T, at, out) {
  lower.line.setAttribute('x2', String(760 * ep(T, at, at + 0.3)));
  lower.holder.style.opacity = String(1 - prog(T, out, out + 0.2));
  fkUpdateWords(lower.name, T, at + 0.08);
  lower.name.words.forEach((word, index) => {
    const start = at + 0.08 + index * 0.1;
    const amount = clamp((T - start) / FK_WORD_DURATION);
    word.style.transform = `translateY(${(1 - amount) * 90}%)`;
    word.style.opacity = String(Math.min(amount * 1.4, 1));
  });
  fkUpdateWords(lower.role, T, at + 0.25);
}
