/* Version A: graphics held at the speaker's hands and placed in the sky behind him. */

/* ===================== A1. Title: the wave writes the lower third, the name rises behind him ===================== */

const A_TITLE = { wave: 0.22, lowerIn: 0.6, lowerOut: 3.35, kicker: 2.99, launch: 3.66, base: 4.54, out: 5.15 };

scene({
  id: 'A1-title',
  in: 0.12,
  out: A_TITLE.out,
  build(root) {
    const behind = fkBehind(root);
    const guides = fkGuides(behind, [150 + 230 * 0.86]);
    const title = fkWords(behind, 'Knowledge Base', { size: 230, top: 150 });
    const svg = svgLayer(root, 'a1glow');
    const hand = fkHand(0.4, 'L', { x: 660, y: 390 });
    const trail = makeTrail(svg, `M ${hand.x} ${hand.y} C ${hand.x - 200} ${hand.y + 80}, 200 ${600}, 20 ${678}`, '#FFE7B8', 'a1glow', 4);
    const sparks = fkSparks(root, 11, 22);

    const lower = fkLowerThird(root);

    return { behind, guides, title, trail, sparks, hand, lower };
  },
  prepare(T) {
    return fkPrepareMatte(T);
  },
  update({ T, s }) {
    fkUpdateBehind(s.behind, T);
    updateTrail(s.trail, T, A_TITLE.wave, 0.5, { tail: 320, wireOpacity: 0, linger: 0.25 });
    fkUpdateSparks(s.sparks, T, A_TITLE.wave, s.hand.x, s.hand.y);

    fkUpdateLowerThird(s.lower, T, A_TITLE.lowerIn, A_TITLE.lowerOut);
    fkUpdateGuides(s.guides, T, A_TITLE.launch - 0.1, A_TITLE.out - 0.2);
    fkUpdateWords(s.title, T, A_TITLE.launch, A_TITLE.out - 0.2);
  }
});

/* ===================== A2. Docs in one hand, the academy in the other; bringing the hands together fuses them into ClassroomIO ===================== */

const A_DOCS = { bring: 6.59, everything: 7.74, know: 8.4, company: 9.16, academy: 9.97, trainings: 11.12, into: 12.05, cut: 12.95, out: 15.1 };
const FK_COVERS = ['img/covers/1441974231531-c6227db76b6e.jpg', 'img/covers/1501785888041-af3ef285b470.jpg', 'img/covers/1506905925346-21bda4d32df4.jpg', 'img/covers/1507525428034-b723cf961d3e.jpg'];
const A_DOC_ARTICLES = [
  { title: 'Company handbook', excerpt: 'How we work, who to ask and where things live.', emoji: '📘', cover: FK_COVERS[0], minutes: 6 },
  { title: 'Refund policy', excerpt: 'When customers can get a refund and how to issue one.', emoji: '💳', cover: FK_COVERS[1], minutes: 3 },
  { title: 'Onboarding guide', excerpt: 'Your first week, step by step.', emoji: '🚀', cover: FK_COVERS[2], minutes: 4 }
];

scene({
  id: 'A2-docs-academy',
  in: 6.45,
  out: A_DOCS.out,
  build(root) {
    const front = el('div', 'abs', root);
    css(front, { inset: 0 });
    const docGroup = el('div', 'abs', front);
    const docLight = el('div', 'abs', docGroup);
    css(docLight, { left: '-260px', top: '-300px', width: '520px', height: '360px', background: 'radial-gradient(closest-side, rgba(255,230,190,0.6), rgba(255,230,190,0))', mixBlendMode: 'screen' });
    const pages = A_DOC_ARTICLES.map((article) => {
      const holder = el('div', 'abs', docGroup);
      const { card } = fkArticleCard(holder, { ...article, w: 330 });
      css(card, { left: '-165px', top: '-290px' });

      return holder;
    });
    const docLabel = el('div', 'abs cine', docGroup, 'DOCS');
    css(docLabel, { left: '-165px', width: '330px', top: '-335px', textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '20px', letterSpacing: '0.4em', textShadow: '0 2px 14px rgba(0,0,0,0.7)' });

    const courseGroup = el('div', 'abs', front);
    const courseLight = el('div', 'abs', courseGroup);
    css(courseLight, { left: '-280px', top: '-320px', width: '560px', height: '380px', background: `radial-gradient(closest-side, rgba(${FK.blueRgb},0.55), rgba(${FK.blueRgb},0))`, mixBlendMode: 'screen' });
    const course = fkAcademyCourseCard(courseGroup, { title: 'Customer success academy', description: 'Everything a new support hire needs in week one.', lessons: 12, exercises: 4, progress: 0, w: 320 });
    css(course.card, { left: '-160px', top: '-410px' });
    const courseLabel = el('div', 'abs cine', courseGroup, 'ACADEMY');
    css(courseLabel, { left: '-160px', width: '320px', top: '-455px', textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '20px', letterSpacing: '0.4em', textShadow: '0 2px 14px rgba(0,0,0,0.7)' });

    const sparksRight = fkSparks(front, 21, 22);
    const sparksLeft = fkSparks(front, 22, 22);

    const pair = fkPair(12.3, { left: { x: 900, y: 720 }, right: { x: 1060, y: 700 } });
    const meet = { x: (pair.left.x + pair.right.x) / 2, y: Math.min(pair.left.y, pair.right.y) - 40 };
    const flash = el('div', 'abs', front);
    css(flash, { left: meet.x - 500 + 'px', top: meet.y - 500 + 'px', width: '1000px', height: '1000px', background: 'radial-gradient(closest-side, rgba(255,255,255,0.95), rgba(200,215,255,0.5) 35%, rgba(200,215,255,0))', mixBlendMode: 'screen' });
    const ring = el('div', 'abs', front);
    css(ring, { left: meet.x - 200 + 'px', top: meet.y - 200 + 'px', width: '400px', height: '400px', borderRadius: '50%', border: '6px solid rgba(190,210,255,0.9)', boxShadow: '0 0 40px rgba(173,195,255,0.9), inset 0 0 40px rgba(173,195,255,0.7)' });
    const sparksMerge = fkSparks(front, 23, 46);
    const sites = ['silk-light', 'aurora-light', 'dots-light', 'image-light'].map((theme) => fkBrowser(front, { src: `img/themes/${theme}.png`, w: 360, url: 'help.acme.com' }));
    const siteLabel = el('div', 'abs', front, 'Your help center');
    css(siteLabel, { fontFamily: 'var(--mono)', fontSize: '20px', letterSpacing: '0.4em', color: '#FFFFFF', textShadow: '0 2px 14px rgba(0,0,0,0.7)', whiteSpace: 'nowrap', textTransform: 'uppercase' });

    return { docGroup, pages, docLight, courseGroup, course, sparksRight, sparksLeft, sparksMerge, meet, flash, ring, sites, siteLabel };
  },
  update({ T, s }) {
    const right = fkHand(T, 'R', { x: 1250, y: 620 });
    const left = fkHand(T, 'L', { x: 380, y: 740 });
    const fuse = ep(T, A_DOCS.into, A_DOCS.into + 0.3, ease.inCubic);
    const merged = A_DOCS.into + 0.3;
    const gone = prog(T, merged - 0.06, merged + 0.02);

    const docArrive = spring(T, A_DOCS.bring, 1.5, 6);
    const docX = lerp(right.x, s.meet.x, fuse);
    const docY = lerp(right.y - 40, s.meet.y + 150, fuse);
    s.docGroup.style.transform = `translate(${docX}px, ${docY}px) scale(${lerp(0.15, 1, docArrive) * (1 - 0.85 * fuse)}) rotate(${lerp(-12, 0, docArrive) - 25 * fuse}deg)`;
    s.docGroup.style.opacity = String(clamp(docArrive * 3) * (1 - gone));
    const fanTimes = [A_DOCS.bring, A_DOCS.know, A_DOCS.company];
    s.pages.forEach((page, index) => {
      const open = spring(T, fanTimes[index], 1.8, 6) * (1 - fuse);
      const spread = index - 1;
      page.style.opacity = String(index === 0 ? 1 : clamp(spring(T, fanTimes[index], 1.8, 6) * 3));
      page.style.transform = `translate(${spread * 70 * open}px, ${Math.abs(spread) * 18 * open - 10 * index}px) rotate(${spread * 9 * open}deg)`;
    });
    s.docLight.style.opacity = String(0.6 + 0.4 * kick(T, A_DOCS.everything, 4));
    fkUpdateSparks(s.sparksRight, T, A_DOCS.bring, right.x, right.y - 60);

    const courseArrive = spring(T, A_DOCS.academy, 1.5, 6);
    const courseX = lerp(left.x + 40, s.meet.x, fuse);
    const courseY = lerp(left.y - 40, s.meet.y + 150, fuse);
    s.courseGroup.style.transform = `translate(${courseX}px, ${courseY}px) scale(${lerp(0.15, 1, courseArrive) * (1 - 0.85 * fuse)}) rotate(${lerp(12, 0, courseArrive) + 25 * fuse}deg)`;
    s.courseGroup.style.opacity = String(clamp(courseArrive * 3) * (1 - gone));
    s.course.fill.style.width = 100 * ep(T, A_DOCS.trainings, A_DOCS.trainings + 0.7, ease.outCubic) * 0.35 + '%';
    s.course.button.style.boxShadow = `0 0 0 ${3 * kick(T, A_DOCS.trainings, 5)}px rgba(${FK.blueRgb},0.5)`;
    fkUpdateSparks(s.sparksLeft, T, A_DOCS.academy, left.x + 40, left.y - 60);

    const hit = T >= merged ? kick(T, merged, 6) : 0;
    s.flash.style.opacity = String(hit);
    const ringGrow = prog(T, merged, merged + 0.5);
    s.ring.style.opacity = String(T >= merged ? 1 - ringGrow : 0);
    s.ring.style.transform = `scale(${lerp(0.1, 2.6, ease.outCubic(ringGrow))})`;
    fkUpdateSparks(s.sparksMerge, T, merged, s.meet.x, s.meet.y);

    const exit = ep(T, A_DOCS.out - 0.2, A_DOCS.out, ease.inCubic);
    const spots = [{ x: -600, y: 255, r: -9 }, { x: -200, y: 215, r: -3 }, { x: 200, y: 215, r: 3 }, { x: 600, y: 255, r: 9 }];
    const fanX = clamp(s.meet.x, 800, W - 800);
    s.sites.forEach((site, index) => {
      const rise = spring(T, merged + [0.08, 0, 0, 0.08][index], 1.4, 9);
      const spot = spots[index];
      const x = lerp(s.meet.x, fanX + spot.x, rise) - 180;
      const y = lerp(s.meet.y - 60, spot.y, rise) - 160;
      css(site, { left: x + 'px', top: y + 'px', zIndex: index === 1 || index === 2 ? '3' : '2', opacity: String(clamp(rise * 4) * (1 - exit)), transform: `perspective(1400px) rotateY(${-spot.r * 2}deg) rotate(${spot.r * rise}deg) scale(${lerp(0.2, 1, rise) * (1 + 0.1 * exit)})`, filter: `blur(${10 * exit}px)` });
    });
    const labelIn = ep(T, merged + 0.25, merged + 0.5);
    css(s.siteLabel, { left: s.meet.x - s.siteLabel.offsetWidth / 2 + 'px', top: '420px', opacity: '0' });
  }
});

/* ===================== A3. Not replacing Notion or Confluence: full frame, then their tiles in the sky ===================== */

const A_KEEP = { in: 14.5, not: 14.95, replace: 15.1, notion: 14.62, confluence: 15.24, cut: 16.45, skyIn: 16.6, useConfluence: 18.06, useNotion: 19.4, kb: 21.12, out: 23.05 };

scene({
  id: 'A3-not-replacing-footage',
  in: A_KEEP.in,
  out: A_KEEP.cut + 0.3,
  build(root) {
    const behind = fkBehind(root);
    const guides = fkGuides(behind, [70 + 120 * 0.95]);
    const headline = fkWords(behind, 'Not here to replace', { size: 120, top: 70 });
    const strike = el('div', 'abs', behind);
    css(strike, { height: '8px', borderRadius: '4px', background: '#FF4D42', boxShadow: '0 0 18px rgba(255,77,66,0.7)', transformOrigin: 'left center' });
    const tiles = [fkLogo('notion', 120, '#111111'), fkLogo('confluence', 120, '#1868DB')].map((logo, index) => {
      const tile = el('div', 'abs', root);
      css(tile, { left: (index === 0 ? 300 : 1450) + 'px', top: '420px', width: '190px', height: '190px', borderRadius: '40px', background: '#FFFFFF', boxShadow: '0 30px 70px rgba(6,10,28,0.35)', display: 'flex', alignItems: 'center', justifyContent: 'center' });
      el('div', '', tile, logo);
      const label = el('div', 'abs', tile, index === 0 ? 'Notion' : 'Confluence');
      css(label, { left: '-40px', right: '-40px', top: '212px', textAlign: 'center', color: '#FFFFFF', fontSize: '34px', fontWeight: 500, letterSpacing: '-0.03em', textShadow: '0 2px 18px rgba(0,0,0,0.45)' });

      return tile;
    });

    return { behind, guides, headline, strike, tiles };
  },
  prepare(T) {
    return fkPrepareMatte(T);
  },
  update({ T, s }) {
    fkUpdateBehind(s.behind, T);
    const out = A_KEEP.cut - 0.15;
    fkUpdateGuides(s.guides, T, A_KEEP.not - 0.15, out);
    fkUpdateWords(s.headline, T, A_KEEP.not - 0.1, out);
    const last = s.headline.words[3].getBoundingClientRect();
    const strikeGrow = ep(T, A_KEEP.replace + 0.3, A_KEEP.replace + 0.55, ease.outExpo);
    css(s.strike, { left: last.left - 6 + 'px', width: last.width - 10 + 'px', top: last.top + last.height * 0.52 + 'px', transform: `scaleX(${strikeGrow})`, opacity: String((strikeGrow > 0 ? 1 : 0) * (1 - prog(T, out, out + 0.13))) });
    [A_KEEP.notion, A_KEEP.confluence].forEach((at, index) => {
      const pop = spring(T, at - 0.08, 1.8, 6);
      const leave = ep(T, out, out + 0.2);
      s.tiles[index].style.opacity = String(clamp(pop * 2) * (1 - leave));
      s.tiles[index].style.transform = `scale(${pop * (1 - 0.3 * leave)}) rotate(${(1 - pop) * (index === 0 ? -14 : 14) + (index === 0 ? -2 : 2)}deg) translateY(${Math.sin(T * 1.5 + index) * 6}px)`;
    });
  }
});

scene({
  id: 'A3-not-replacing-sky',
  in: A_KEEP.skyIn,
  out: A_KEEP.out,
  build(root) {
    const behind = fkBehind(root);
    const svg = svgLayer(behind, 'a3glow');
    const confluence = fkGlassTile(behind, 170, fkLogo('confluence', 90, '#4C9AFF'), { tone: 'rgba(14,26,54,0.96)' });
    const notion = fkGlassTile(behind, 170, fkLogo('notion', 90, '#FFFFFF'), { tone: 'rgba(24,24,28,0.96)' });
    const cio = fkGlassTile(behind, 170, fkCioSvg(70, '#FFFFFF'), { tone: 'linear-gradient(135deg, #2F5BE0, #0233BD)' });
    css(confluence, { left: '300px', top: '120px' });
    css(notion, { left: '1460px', top: '120px' });
    css(cio, { left: W / 2 - 85 + 'px', top: '40px' });
    const captions = [
      { node: confluence, text: 'ALREADY IN USE', x: 300 },
      { node: notion, text: 'ALREADY IN USE', x: 1460 },
      { node: cio, text: 'KNOWLEDGE BASE', x: W / 2 - 85 }
    ].map(({ text, x }) => {
      const label = el('div', 'abs cine', behind, text);
      css(label, { left: x - 40 + 'px', width: '250px', top: x === W / 2 - 85 ? '228px' : '308px', textAlign: 'center', fontFamily: 'var(--mono)', fontSize: '17px', letterSpacing: '0.3em', textShadow: '0 2px 14px rgba(0,0,0,0.7)' });

      return label;
    });
    const linkLeft = makeTrail(svg, `M ${W / 2 - 90} 125 C 760 120, 620 205, 475 205`, '#BFD4FF', 'a3glow', 3);
    const linkRight = makeTrail(svg, `M ${W / 2 + 90} 125 C 1160 120, 1300 205, 1455 205`, '#BFD4FF', 'a3glow', 3);
    const halos = [confluence, notion, cio].map((tile) => {
      const halo = el('div', 'abs', behind);
      const left = parseFloat(tile.style.left);
      const top = parseFloat(tile.style.top);
      css(halo, { left: left - 150 + 'px', top: top - 150 + 'px', width: '470px', height: '470px', background: 'radial-gradient(closest-side, rgba(200,220,255,0.5), rgba(0,0,0,0))', mixBlendMode: 'screen' });
      behind.insertBefore(halo, behind.firstChild);

      return halo;
    });

    return { behind, confluence, notion, cio, captions, linkLeft, linkRight, halos };
  },
  prepare(T) {
    return fkPrepareMatte(T);
  },
  update({ T, s }) {
    fkUpdateBehind(s.behind, T);
    const exit = ep(T, A_KEEP.out - 0.3, A_KEEP.out, ease.inCubic);
    const entries = [
      [s.confluence, A_KEEP.useConfluence, s.captions[0], s.halos[0], -1],
      [s.notion, A_KEEP.useNotion, s.captions[1], s.halos[1], 1],
      [s.cio, A_KEEP.kb, s.captions[2], s.halos[2], 0]
    ];
    entries.forEach(([tile, at, caption, halo, side], index) => {
      const arrive = spring(T, at - 0.15, 1.5, 6);
      const bob = Math.sin(T * 1.4 + index * 1.7) * 6;
      tile.style.opacity = String(clamp(arrive * 3) * (1 - exit));
      tile.style.transform = `perspective(1200px) translateY(${lerp(140, 0, arrive) + bob}px) rotateY(${side * -14}deg) scale(${lerp(0.6, 1, arrive)})`;
      caption.style.opacity = String(ep(T, at + 0.1, at + 0.4) * (1 - exit));
      halo.style.opacity = String(ep(T, at, at + 0.3) * (0.55 + 0.45 * kick(T, at, 3.5)) * (1 - exit));
    });
    updateTrail(s.linkLeft, T, A_KEEP.kb + 0.35, 0.55, { tail: 200, wireOpacity: 0.55 * (1 - exit), linger: 0.2 });
    updateTrail(s.linkRight, T, A_KEEP.kb + 0.35, 0.55, { tail: 200, wireOpacity: 0.55 * (1 - exit), linger: 0.2 });
  }
});

/* ===================== A4. Notion sync: two pages in the sky joined by a live cable; the badge appears where the hands meet ===================== */

const A_SYNC = { in: 23.2, connect: 23.25, directly: 24.0, change: 25.84, reflect: 27.62, vice: 29.14, direct: 32.83, docs: 35.1, courses: 36.08, never: 36.77, out: 37.95 };

scene({
  id: 'A4-sync',
  in: A_SYNC.in,
  out: A_SYNC.out,
  build(root) {
    const behind = fkBehind(root);
    const notion = fkSyncPage(behind, { brand: 'notion', title: 'Refund policy', x: 90, y: 70, rowsText: ['Refunds within 14 days', 'Contact: billing team'] });
    const kb = fkSyncPage(behind, { brand: 'cio', title: 'Refund policy', x: 1430, y: 70, rowsText: ['Refunds within 14 days', 'Contact: billing team'] });
    const svg = svgLayer(behind, 'a4glow');
    const cablePath = 'M 495 200 C 780 40, 1150 40, 1425 200';
    const cable = document.createElementNS(SVG_NS, 'path');
    cable.setAttribute('d', cablePath);
    cable.setAttribute('fill', 'none');
    cable.setAttribute('stroke', '#9DB8FF');
    cable.setAttribute('stroke-linecap', 'round');
    cable.setAttribute('filter', 'url(#a4glow)');
    svg.append(cable);
    const cableLength = cable.getTotalLength();
    const forward = makeTrail(svg, cablePath, '#FFFFFF', 'a4glow', 5);
    const backward = makeTrail(svg, 'M 1425 200 C 1150 40, 780 40, 495 200', '#FFE7B8', 'a4glow', 5);
    const pill = el('div', 'abs cine', behind, '<span style="display:inline-block;width:10px;height:10px;border-radius:50%;background:#22C55E;box-shadow:0 0 12px #22C55E;margin-right:12px"></span>LIVE SYNC');
    css(pill, { left: W / 2 - 110 + 'px', top: '58px', width: '220px', textAlign: 'center', padding: '12px 0', borderRadius: '999px', background: 'rgba(12,14,22,0.96)', boxShadow: '0 0 0 1px rgba(255,255,255,0.16), 0 20px 40px rgba(0,0,0,0.4)', fontFamily: 'var(--mono)', fontSize: '17px', letterSpacing: '0.3em' });
    const lesson = el('div', 'abs', behind);
    css(lesson, { left: '1480px', top: '420px', width: '300px', padding: '14px 18px', borderRadius: '14px', background: 'rgba(14,16,26,0.96)', boxShadow: '0 0 0 1px rgba(255,255,255,0.14), 0 30px 60px rgba(0,0,0,0.45)', display: 'flex', alignItems: 'center', gap: '14px', color: '#F2EEE6' });
    el('div', '', lesson, '<svg width="14" height="14" viewBox="0 0 24 24"><path d="M7 4l13 8-13 8z" fill="#fff"/></svg>').style.cssText = 'width:34px;height:34px;border-radius:50%;background:#2F5BE0;display:flex;align-items:center;justify-content:center;flex:none';
    el('div', '', lesson, '<div style="font-family:var(--mono);font-size:12px;letter-spacing:.24em;opacity:.6">COURSE · LESSON 2</div><div style="font-size:20px;font-weight:600;margin-top:4px">Handling refunds</div>');

    const front = el('div', 'abs', root);
    css(front, { inset: 0 });
    const badge = el('div', 'abs cine', front);
    css(badge, { display: 'flex', alignItems: 'center', gap: '16px', padding: '18px 30px 18px 20px', borderRadius: '999px', background: 'linear-gradient(160deg, rgba(26,32,30,0.98), rgba(10,14,12,0.98))', boxShadow: '0 0 0 1px rgba(34,197,94,0.5), 0 0 50px rgba(34,197,94,0.45), 0 30px 60px rgba(0,0,0,0.5)', whiteSpace: 'nowrap' });
    el('div', '', badge, '<svg width="22" height="22" viewBox="0 0 24 24"><path d="M5 12.5l4.5 4.5L19 7.5" fill="none" stroke="#fff" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/></svg>').style.cssText = 'width:44px;height:44px;border-radius:50%;background:#22C55E;display:flex;align-items:center;justify-content:center';
    el('div', '', badge, 'Never out of date').style.cssText = 'font-size:32px;font-weight:700;letter-spacing:-0.02em';
    const sparks = fkSparks(front, 41, 30);

    return { behind, notion, kb, cable, cableLength, forward, backward, pill, lesson, badge, sparks };
  },
  prepare(T) {
    return fkPrepareMatte(T);
  },
  update({ T, s }) {
    fkUpdateBehind(s.behind, T);
    const fade = ep(T, A_SYNC.never - 0.4, A_SYNC.never - 0.05, ease.inCubic);
    const notionIn = spring(T, A_SYNC.connect - 0.05, 1.5, 6);
    const fkIn = spring(T, A_SYNC.connect + 0.4, 1.5, 6);
    s.notion.card.style.opacity = String(clamp(notionIn * 3) * (1 - fade));
    s.notion.card.style.transform = `perspective(1400px) rotateY(${lerp(40, 16, notionIn)}deg) translateY(${lerp(120, 0, notionIn) + Math.sin(T * 1.2) * 6}px) scale(${1 + 0.05 * kick(T, A_SYNC.docs, 5)})`;
    s.kb.card.style.opacity = String(clamp(fkIn * 3) * (1 - fade));
    s.kb.card.style.transform = `perspective(1400px) rotateY(${lerp(-40, -16, fkIn)}deg) translateY(${lerp(120, 0, fkIn) + Math.sin(T * 1.2 + 2) * 6}px) scale(${1 + 0.05 * kick(T, A_SYNC.courses, 5)})`;

    const draw = ep(T, A_SYNC.directly, A_SYNC.directly + 0.6, ease.inOutCubic);
    const strong = ep(T, A_SYNC.direct, A_SYNC.direct + 0.4);
    s.cable.setAttribute('stroke-dasharray', `${draw * s.cableLength} ${s.cableLength}`);
    s.cable.setAttribute('stroke-width', String(4 + 4 * strong + 4 * kick(T, A_SYNC.direct, 4)));
    s.cable.style.opacity = String((0.8 + 0.2 * strong) * (1 - fade));
    s.pill.style.opacity = String(ep(T, A_SYNC.direct, A_SYNC.direct + 0.3) * (1 - fade));
    s.pill.style.transform = `scale(${lerp(0.8, 1, ep(T, A_SYNC.direct, A_SYNC.direct + 0.4, ease.outBack))})`;

    const editNotion = A_SYNC.change;
    const arriveKb = A_SYNC.reflect + 0.55;
    const editKb = A_SYNC.vice;
    const arriveNotion = A_SYNC.vice + 0.6;
    s.notion.rows[0].value.textContent = T < editNotion + 0.35 ? 'Refunds within 14 days' : 'Refunds within ' + scramble('30', T, editNotion + 0.35, 0.25, 3) + ' days';
    s.kb.rows[0].value.textContent = T < arriveKb ? 'Refunds within 14 days' : 'Refunds within ' + scramble('30', T, arriveKb, 0.2, 4) + ' days';
    s.kb.rows[1].value.textContent = T < editKb + 0.2 ? 'Contact: billing team' : 'Contact: ' + scramble('support@acme.com', T, editKb + 0.2, 0.3, 5);
    s.notion.rows[1].value.textContent = T < arriveNotion ? 'Contact: billing team' : 'Contact: ' + scramble('support@acme.com', T, arriveNotion, 0.25, 6);
    const highlight = (row, at, rgb) => {
      const lit = ep(T, at, at + 0.15) * (1 - ep(T, at + 1.4, at + 2.0));
      row.style.background = `rgba(${rgb},${0.28 * lit})`;
      row.style.boxShadow = `inset 3px 0 0 rgba(${rgb},${lit})`;
    };
    highlight(s.notion.rows[0].row, editNotion, '245,165,36');
    highlight(s.kb.rows[0].row, arriveKb, '47,91,224');
    highlight(s.kb.rows[1].row, editKb, '245,165,36');
    highlight(s.notion.rows[1].row, arriveNotion, '47,91,224');
    updateTrail(s.forward, T, A_SYNC.reflect - 0.05, 0.6, { tail: 260, wireOpacity: 0, linger: 0.2 });
    updateTrail(s.backward, T, A_SYNC.vice + 0.05, 0.55, { tail: 260, wireOpacity: 0, linger: 0.2 });
    if (fade > 0) {
      s.forward.streak.style.opacity = 0;
      s.backward.streak.style.opacity = 0;
    }

    const lessonIn = spring(T, A_SYNC.courses - 0.05, 1.7, 6);
    s.lesson.style.opacity = String(clamp(lessonIn * 3) * (1 - fade));
    s.lesson.style.transform = `translateY(${lerp(-40, 0, lessonIn)}px) rotate(-2deg)`;

    const pair = fkPair(36.85, { left: { x: 930, y: 700 }, right: { x: 1060, y: 690 } });
    const meet = { x: (pair.left.x + pair.right.x) / 2, y: Math.min(pair.left.y, pair.right.y) };
    const badgeIn = spring(T, A_SYNC.never, 1.6, 6);
    const badgeOut = ep(T, A_SYNC.out - 0.3, A_SYNC.out, ease.inCubic);
    const badgeWidth = s.badge.offsetWidth;
    s.badge.style.left = meet.x - badgeWidth / 2 + 'px';
    s.badge.style.top = meet.y - 40 + 'px';
    s.badge.style.opacity = String(clamp(badgeIn * 3) * (1 - badgeOut));
    s.badge.style.transform = `translateY(${lerp(30, -170, badgeIn)}px) scale(${lerp(0.3, 1, badgeIn)})`;
    s.badge.style.filter = `blur(${6 * badgeOut}px)`;
    fkUpdateSparks(s.sparks, T, A_SYNC.never, meet.x, meet.y - 20);
  }
});
