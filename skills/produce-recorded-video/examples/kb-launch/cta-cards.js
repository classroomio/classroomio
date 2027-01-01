/* Help-centre theme cards along the bottom of the frame during the CTA. Three motion options, chosen by window.CTA_MOTION. */

const CTA_CARDS = { in: 87.6, go: 88.26, url: 88.48, get: 90.39, cheers: 92.12, out: 93.117 };
const CTA_CARD_COUNT = 10;

function ctaCard(parent, index, w) {
  const src = `img/cards/card-${index}.jpg`;
  preload(src);
  const card = el('div', 'abs', parent);
  const imageHeight = Math.round((w * 380) / 720);
  css(card, { width: w + 'px', borderRadius: '10px', overflow: 'hidden', background: '#FFFFFF', boxShadow: '0 24px 60px rgba(0,0,0,0.45), 0 0 0 1px rgba(255,255,255,0.35)', backfaceVisibility: 'hidden' });
  const bar = el('div', '', card);
  css(bar, { height: '18px', display: 'flex', alignItems: 'center', gap: '5px', padding: '0 9px', background: '#F4F4F5' });
  ['#FF5F57', '#FEBC2E', '#28C840'].forEach((color) => {
    const dot = el('div', '', bar);
    css(dot, { width: '6px', height: '6px', borderRadius: '50%', background: color });
  });
  const shot = el('div', '', card);
  css(shot, { height: imageHeight + 'px', backgroundImage: `url(${src})`, backgroundSize: 'cover', backgroundPosition: 'top center' });

  return card;
}

scene({
  id: 'A10-cta-cards',
  in: CTA_CARDS.in,
  out: CTA_CARDS.out,
  build(root) {
    const motion = window.CTA_MOTION || 1;
    const view = el('div', 'abs', root);
    css(view, { inset: 0, perspective: '1600px', perspectiveOrigin: '50% 60%' });
    const rig = el('div', 'abs', view);
    css(rig, { inset: 0 });
    const width = motion === 1 ? 300 : motion === 2 ? 250 : 640;
    const count = motion === 1 ? CTA_CARD_COUNT * 2 : CTA_CARD_COUNT;
    const cards = Array.from({ length: count }, (_, index) => ctaCard(rig, index % CTA_CARD_COUNT, width));

    return { motion, view, rig, cards, width };
  },
  update({ T, s }) {
    if (s.motion === 1) updateConveyor(s, T);
    else if (s.motion === 2) updateFan(s, T);
    else updateCarousel(s, T);
  }
});

/* 1. Conveyor: two loops of all ten cards slide in from the right and keep travelling left on a tilted belt. */
function updateConveyor(s, T) {
  const gap = 28;
  const pitch = s.width + gap;
  const loop = pitch * CTA_CARD_COUNT;
  const enter = ep(T, CTA_CARDS.in, CTA_CARDS.go + 0.4, ease.outCubic);
  const travel = (T - CTA_CARDS.in) * 170 + 1100 * (1 - enter);
  s.rig.style.transform = 'rotateX(16deg)';
  s.rig.style.transformOrigin = '50% 100%';
  s.cards.forEach((card, index) => {
    const raw = index * pitch - travel + 260;
    const x = ((raw % (loop * 2)) + loop * 2) % (loop * 2) - pitch;
    const pulse = T >= CTA_CARDS.get ? kick(T, CTA_CARDS.get + Math.max(0, x) / 3000, 6) : 0;
    css(card, { left: x + 'px', top: 868 - 24 * pulse + 'px', opacity: String(clamp(enter * 2)) });
  });
}

/* 2. Fan: the cards are dealt up from below, centre first, into an arc; a light wave lifts them one by one on "get started". */
function updateFan(s, T) {
  s.cards.forEach((card, index) => {
    const offset = index - (CTA_CARD_COUNT - 1) / 2;
    const order = Math.abs(offset);
    const deal = spring(T, CTA_CARDS.go + order * 0.12, 1.7, 6);
    const x = W / 2 + offset * 178 - s.width / 2;
    const y = 905 - offset * offset * 7;
    const wave = T >= CTA_CARDS.get ? kick(T, CTA_CARDS.get + index * 0.07, 5) : 0;
    const bob = Math.sin(T * 1.8 + index * 0.7) * 4;
    css(card, { left: x + 'px', top: y + lerp(320, 0, deal) - 40 * wave + bob + 'px', zIndex: String(20 - Math.round(order * 2)), opacity: String(clamp(deal * 3)), transform: `rotate(${-offset * 3.5 * deal}deg) scale(${1 + 0.08 * wave})`, boxShadow: `0 24px 60px rgba(0,0,0,0.45), 0 0 ${50 * wave}px rgba(173,195,255,${wave})` });
  });
}

/* 3. Carousel: the cards ride an oval track below the speaker; front cards are large and sharp, back cards small and faded. */
function updateCarousel(s, T) {
  const appear = ep(T, CTA_CARDS.in, CTA_CARDS.go + 0.5, ease.outCubic);
  const boost = 70 * ep(T, CTA_CARDS.get, CTA_CARDS.get + 1.2, ease.outCubic);
  const spin = (T - CTA_CARDS.in) * 22 + boost + lerp(-120, 0, appear);
  s.cards.forEach((card, index) => {
    const angle = (((index * 360) / CTA_CARD_COUNT + spin) * Math.PI) / 180;
    const depth = (Math.cos(angle) + 1) / 2;
    const scale = (0.45 + 0.55 * depth) * lerp(0.6, 1, appear);
    const x = W / 2 + Math.sin(angle) * 800 - s.width / 2;
    const y = 720 - (1 - depth) * 190 + lerp(400, 0, appear);
    css(card, { left: x + 'px', top: y + 'px', zIndex: String(Math.round(depth * 100)), opacity: String(appear * (0.25 + 0.75 * depth)), transform: `perspective(1400px) rotateY(${-Math.sin(angle) * 38}deg) scale(${scale})`, filter: `blur(${(1 - depth) * 2.5}px) brightness(${0.6 + 0.4 * depth})` });
  });
}
