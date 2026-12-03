/* Helpers for the light editorial look. Copy into a project's scenes/ folder and load before the cue files; see references/light-shorts.md. */
const INK = '#17140F';
const INK_SOFT = '#6B6152';
const BRAND = '#0233BD';
const BRAND_BRIGHT = '#2F5BE0';
const GOOD = '#12A150';
const HAIRLINE = '#E4DFD3';
const SHADOW_CARD = '0 1px 2px rgba(23,20,15,0.06), 0 28px 56px -16px rgba(23,20,15,0.22)';

function kickerLabel(parent, text, styles = {}) {
  const node = el('div', 'abs', parent, text);
  css(node, { fontFamily: 'var(--mono)', fontSize: '24px', letterSpacing: '0.3em', textTransform: 'uppercase', color: INK_SOFT, ...styles });

  return node;
}

function whiteCard(parent, styles = {}) {
  const node = el('div', 'abs', parent);
  css(node, { background: '#FFFFFF', border: `1px solid ${HAIRLINE}`, borderRadius: '28px', boxShadow: SHADOW_CARD, color: INK, ...styles });

  return node;
}

function headline(parent, top, size = 104) {
  const node = el('div', 'abs', parent);
  css(node, { left: 0, right: 0, top: top + 'px', textAlign: 'center', fontSize: size + 'px', fontWeight: 800, letterSpacing: '-0.05em', lineHeight: '1.04', color: INK });

  return node;
}

function accentWord(parent, size, color = BRAND) {
  const node = el('span', 'serif-i', parent);
  css(node, { fontSize: size + 'px', color, fontWeight: 400, letterSpacing: '0' });

  return node;
}

function initialsDot(parent, text, hue, size) {
  const dot = el('div', 'abs', parent, text);
  css(dot, { width: size + 'px', height: size + 'px', borderRadius: '50%', background: `hsl(${hue} 50% 42%)`, color: '#fff', fontWeight: 700, fontSize: size * 0.4 + 'px', display: 'flex', alignItems: 'center', justifyContent: 'center', left: 0, top: 0 });

  return dot;
}

function faceDot(parent, file, size) {
  preload('img/faces/' + file + '.png');
  const dot = el('div', 'abs', parent);
  css(dot, { width: size + 'px', height: size + 'px', borderRadius: '50%', backgroundImage: `url(img/faces/${file}.png)`, backgroundSize: 'cover', backgroundPosition: 'center', left: 0, top: 0, boxShadow: '0 0 0 2px #fff, 0 4px 12px rgba(23,20,15,0.2)' });

  return dot;
}

const LEARNERS = [
  { name: 'Emily Carter', face: 'elena' },
  { name: 'Jake Morrison', face: 'best' },
  { name: 'Olivia Bennett', face: 'faith' },
  { name: 'Ryan Foster', face: 'richard' },
  { name: 'Megan Sullivan', face: 'winner' }
];
