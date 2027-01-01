/* Version A, moments 5-10. */

const A_FEATURES = [
  { text: '🔒 Required reading', x: 120, y: 360 },
  { text: '📝 Notes', x: 190, y: 480 },
  { text: '✨ AI search', x: 90, y: 600 },
  { text: '🌐 Public help center', x: 1300, y: 360 },
  { text: '👥 Private spaces', x: 1380, y: 480 },
  { text: '🔌 API + MCP', x: 1440, y: 600 },
  { text: '📚 Page to course', x: 1340, y: 720 }
];
const A_MANY = { in: 38.3, so: 38.47, can: 39.15, together: 40.39, out: 40.85 };

scene({
  id: 'A5-so-many-things',
  in: A_MANY.in,
  out: A_MANY.out + 0.15,
  build(root) {
    const behind = fkBehind(root);
    const guides = fkGuides(behind, [70 + 100 * 0.95]);
    const headline = fkWords(behind, 'So much you can do together', { size: 100, top: 70 });
    const pills = A_FEATURES.map((feature) => {
      const pill = fkPill(root, feature.text, { size: 28 });
      css(pill, { left: feature.x + 'px', top: feature.y + 'px' });

      return pill;
    });

    return { behind, guides, headline, pills };
  },
  prepare(T) {
    return fkPrepareMatte(T);
  },
  update({ T, s }) {
    fkUpdateBehind(s.behind, T);
    fkUpdateGuides(s.guides, T, A_MANY.so - 0.1, A_MANY.out - 0.15);
    fkUpdateWords(s.headline, T, A_MANY.so, A_MANY.out - 0.15);
    s.pills.forEach((pill, index) => {
      const at = A_MANY.can + index * 0.12;
      const pop = spring(T, at, 2, 6);
      const leave = ep(T, A_MANY.out - 0.2, A_MANY.out, ease.inCubic);
      pill.style.opacity = String(clamp(pop * 3) * (1 - leave));
      pill.style.transform = `scale(${lerp(0.5, 1, pop)}) translateY(${Math.sin(T * 1.6 + index) * 5 - 20 * leave}px)`;
    });
  }
});

const A_LINK = { in: 41.0, connecting: 43.03, article: 43.7, lesson: 44.46, explain: 45.53, video: 46.68, deeper: 48.42, link: 51.19, required: 53.22, out: 54.25 };

scene({
  id: 'A6-link-article',
  in: A_LINK.in,
  out: A_LINK.out,
  build(root) {
    const holder = el('div', 'abs', root);
    css(holder, { left: '1250px', top: '170px' });
    const lesson = fkLessonCard(holder, { w: 560, cover: FK_COVERS[3] });
    const articleHolder = el('div', 'abs', root);
    const article = fkArticleCard(articleHolder, { title: 'Refund policy', excerpt: 'When customers can get a refund and how to issue one.', emoji: '💳', cover: FK_COVERS[1], minutes: 3, w: 500 });
    const chain = fkPill(root, `${fkIcon('chevron', 22, '#fff', 2.6)} Linked`, { size: 22 });
    const sparks = fkSparks(root, 91, 26);
    const stampSparks = fkSparks(root, 92, 26);

    return { holder, lesson, articleHolder, article, chain, sparks, stampSparks };
  },
  update({ T, s }) {
    const enter = spring(T, A_LINK.in + 0.1, 1.4, 6);
    const leave = ep(T, A_LINK.out - 0.25, A_LINK.out, ease.inCubic);
    s.holder.style.opacity = String(clamp(enter * 3) * (1 - leave));
    s.holder.style.transform = `perspective(1600px) translateX(${lerp(260, 0, enter)}px) rotateY(${lerp(-30, -10, enter)}deg)`;
    s.lesson.play.style.transform = `scale(${1 + 0.18 * kick(T, A_LINK.video, 4)})`;
    s.lesson.bar.style.width = 100 * ep(T, A_LINK.explain, A_LINK.explain + 3.5) * 0.6 + '%';

    const slot = s.lesson.slot.getBoundingClientRect();
    const dock = ep(T, A_LINK.lesson - 0.2, A_LINK.lesson + 0.35, ease.inOutCubic);
    const fly = spring(T, A_LINK.connecting, 1.5, 6);
    const startX = 160;
    const startY = 380;
    const targetScale = slot.width / 500;
    const x = lerp(startX, slot.left, dock);
    const y = lerp(startY, slot.top, dock);
    s.articleHolder.style.left = x + 'px';
    s.articleHolder.style.top = y + 'px';
    s.articleHolder.style.transformOrigin = 'top left';
    s.articleHolder.style.transform = `scale(${lerp(1, targetScale, dock) * lerp(0.6, 1, fly)}) rotate(${lerp(-6, 0, dock)}deg)`;
    s.articleHolder.style.opacity = String(clamp(fly * 3) * (1 - leave));
    s.article.card.style.boxShadow = `0 30px 70px rgba(0,0,0,0.45), 0 0 ${60 * kick(T, A_LINK.deeper, 3)}px rgba(${FK.blueRgb},${kick(T, A_LINK.deeper, 3)})`;
    s.lesson.slot.style.opacity = String(1 - dock);
    fkUpdateSparks(s.sparks, T, A_LINK.lesson + 0.15, slot.left + slot.width / 2, slot.top + slot.height / 2);

    const chainIn = spring(T, A_LINK.link, 2, 6);
    s.chain.style.left = slot.left + slot.width - 90 + 'px';
    s.chain.style.top = slot.top - 30 + 'px';
    s.chain.style.opacity = String(clamp(chainIn * 3) * (1 - leave));
    s.chain.style.transform = `scale(${lerp(0.4, 1, chainIn)})`;

    const required = T >= A_LINK.required;
    s.article.requiredBadge.style.display = required ? 'inline-flex' : 'none';
    s.article.requiredBadge.style.transform = `scale(${1 + 0.6 * (required ? kick(T, A_LINK.required, 6) : 0)})`;
    s.article.card.style.borderColor = required ? '#F87171' : '#E4E4E7';
    fkUpdateSparks(s.stampSparks, T, A_LINK.required, slot.left + 60, slot.top + slot.height * 0.6);
  }
});

const A_READ = { in: 54.5, dont: 54.89, leave: 56.08, read: 59.52, directly: 59.67, complete: 61.5, it: 62.34, next: 63.48, out: 64.0 };

scene({
  id: 'A7-read-in-lesson',
  in: A_READ.in,
  out: A_READ.out,
  build(root) {
    const holder = el('div', 'abs', root);
    css(holder, { left: '1260px', top: '170px' });
    const lesson = fkLessonCard(holder, { w: 560, cover: FK_COVERS[3] });
    const tab = fkPill(root, '↗ Open in a new tab', { tone: 'light', size: 26 });
    css(tab, { left: '200px', top: '380px' });
    const strike = el('div', 'abs', tab);
    css(strike, { left: '16px', right: '16px', top: '50%', height: '5px', borderRadius: '3px', background: '#EF4444', transformOrigin: 'left center' });
    lesson.card.style.position = 'relative';
    const panel = el('div', 'abs', lesson.card);
    css(panel, { right: '0', top: '0', width: '330px', height: '100%', background: '#FFFFFF', boxShadow: '-20px 0 50px rgba(0,0,0,0.18)', borderRadius: '0 14px 14px 0', padding: '20px', boxSizing: 'border-box', fontFamily: 'var(--sans)', color: '#09090B', overflow: 'hidden' });
    panel.innerHTML = `<div style="display:flex;align-items:center;gap:8px;font-size:14px;color:#71717A">💳 <span>Knowledge Base</span><span style="margin-left:auto;display:inline-flex;align-items:center;gap:4px;height:22px;padding:0 8px;border-radius:5px;background:#FEF2F2;color:#DC2626;font-weight:600;font-size:13px">${fkIcon('flag', 12, '#DC2626', 2.4)} Required</span></div>
      <div style="font-size:26px;font-weight:700;letter-spacing:-0.03em;margin:12px 0 14px">Refund policy</div>`;
    fkLines(panel, [96, 88, 92, 70, 94, 84, 60, 90, 76], 'rgba(9,9,11,0.09)', 9, 12);
    const progressTrack = el('div', 'abs', panel);
    css(progressTrack, { left: '20px', right: '20px', bottom: '22px', height: '8px', borderRadius: '4px', background: '#F4F4F5', overflow: 'hidden' });
    const progress = el('div', '', progressTrack);
    css(progress, { height: '100%', width: '0%', background: '#2F5BE0', borderRadius: '4px' });
    const readBadge = el('div', 'abs', panel, `${fkIcon('verified', 16, '#15803D', 2.6)} Read`);
    css(readBadge, { right: '20px', bottom: '40px', display: 'flex', alignItems: 'center', gap: '6px', padding: '4px 10px', borderRadius: '6px', background: '#F0FDF4', color: '#15803D', fontSize: '16px', fontWeight: 600 });
    const ripple = el('div', 'abs', root);
    css(ripple, { width: '40px', height: '40px', borderRadius: '50%', border: '4px solid rgba(47,91,224,0.8)' });

    return { holder, lesson, tab, strike, panel, progress, readBadge, ripple };
  },
  update({ T, s }) {
    const enter = spring(T, A_READ.in + 0.05, 1.4, 6);
    const leave = ep(T, A_READ.out - 0.2, A_READ.out, ease.inCubic);
    s.holder.style.opacity = String(clamp(enter * 3) * (1 - leave));
    s.holder.style.transform = `perspective(1600px) translateX(${lerp(260, 0, enter)}px) rotateY(${lerp(-30, -10, enter)}deg)`;
    s.lesson.slot.textContent = '';
    s.lesson.slot.style.border = 'none';
    s.lesson.slot.style.background = '#FEF2F2';
    s.lesson.slot.innerHTML = `<div style="display:flex;align-items:center;gap:10px;font-size:${16 * s.lesson.k}px;color:#DC2626;font-weight:600">${fkIcon('flag', 16, '#DC2626', 2.4)} Required reading · Refund policy</div>`;

    const tabIn = spring(T, A_READ.dont, 2, 6);
    const tabOut = ep(T, A_READ.leave + 0.6, A_READ.leave + 0.9, ease.inCubic);
    s.tab.style.opacity = String(clamp(tabIn * 3) * (1 - tabOut));
    s.tab.style.transform = `scale(${lerp(0.5, 1, tabIn) * (1 - 0.3 * tabOut)}) rotate(${-4 + 10 * tabOut}deg)`;
    s.strike.style.transform = `scaleX(${ep(T, A_READ.leave, A_READ.leave + 0.25, ease.outExpo)})`;

    const slide = ep(T, A_READ.read - 0.1, A_READ.read + 0.4, ease.outCubic);
    s.panel.style.transform = `translateX(${(1 - slide) * 360}px)`;
    s.panel.style.opacity = String(slide > 0 ? 1 : 0);
    s.progress.style.width = 100 * ep(T, A_READ.directly + 0.2, A_READ.it, ease.inOutCubic) + '%';
    const readIn = spring(T, A_READ.it, 2, 6);
    s.readBadge.style.opacity = String(clamp(readIn * 3));
    s.readBadge.style.transform = `scale(${lerp(0.4, 1, readIn)})`;

    const unlocked = T >= A_READ.next - 0.1;
    s.lesson.next.style.background = unlocked ? '#0233BD' : '#F4F4F5';
    s.lesson.next.style.color = unlocked ? '#FFFFFF' : '#A1A1AA';
    s.lesson.nextLock.style.display = unlocked ? 'none' : 'inline';
    s.lesson.next.style.transform = `scale(${1 + 0.12 * (unlocked ? kick(T, A_READ.next - 0.1, 6) : 0)})`;
    const nextBox = s.lesson.next.getBoundingClientRect();
    const rippleGrow = prog(T, A_READ.next, A_READ.next + 0.45);
    css(s.ripple, { left: nextBox.left + nextBox.width / 2 - 20 + 'px', top: nextBox.top + nextBox.height / 2 - 20 + 'px', opacity: String(T >= A_READ.next ? 1 - rippleGrow : 0), transform: `scale(${1 + 5 * ease.outCubic(rippleGrow)})` });
  }
});

const A_DRIFT = { in: 64.3, article: 64.6, linked: 65.13, changes: 66.84, updated: 69.23, flag: 70.19, course: 71.39, update: 72.98, never: 75.9, out: 77.25 };

scene({
  id: 'A8-drift',
  in: A_DRIFT.in,
  out: A_DRIFT.out,
  build(root) {
    const articleHolder = el('div', 'abs', root);
    css(articleHolder, { left: '90px', top: '150px' });
    const article = fkSyncPage(articleHolder, { brand: 'cio', title: 'Refund policy', x: 0, y: 0, rowsText: ['Refunds within 14 days', 'Contact: billing team'] });
    const courseHolder = el('div', 'abs', root);
    css(courseHolder, { left: '1360px', top: '130px' });
    const course = fkAcademyCourseCard(courseHolder, { title: 'Customer success academy', description: 'Everything a new support hire needs in week one.', lessons: 12, exercises: 4, progress: 40, w: 420 });
    const rowsHolder = el('div', '', course.card);
    css(rowsHolder, { padding: '0 18px 18px', display: 'flex', flexDirection: 'column', gap: '8px', fontFamily: 'var(--sans)' });
    const rows = ['Welcome', 'Handling refunds', 'Escalations'].map((name, index) => {
      const row = el('div', '', rowsHolder);
      css(row, { display: 'flex', alignItems: 'center', gap: '10px', padding: '10px 12px', borderRadius: '8px', background: '#FAFAFA', border: '1px solid #F4F4F5', fontSize: '18px', color: '#18181B' });
      el('span', '', row, `L${index + 1}`).style.cssText = 'font-family:var(--mono);font-size:13px;color:#A1A1AA';
      el('span', '', row, name);
      const badge = el('span', '', row, 'Updated after lesson');
      css(badge, { marginLeft: 'auto', fontSize: '13px', padding: '3px 8px', borderRadius: '5px', border: '1px solid #FDE68A', background: '#FFFBEB', color: '#92400E', opacity: 0 });

      return { row, badge };
    });
    const svg = svgLayer(root, 'a8glow');
    const pulse = makeTrail(svg, 'M 560 260 C 900 140, 1100 160, 1370 330', '#FFD48A', 'a8glow', 5);
    const flag = el('div', 'abs', root, `<svg width="54" height="54" viewBox="0 0 24 24" fill="#F59E0B" stroke="#B45309" stroke-width="1.4" stroke-linejoin="round">${FK_ICON.flag}</svg>`);
    const flagSparks = fkSparks(root, 101, 24);
    const check = fkPill(root, `${fkIcon('verified', 30, '#22C55E', 2.6)} Never out of date`, { size: 30 });
    const checkSparks = fkSparks(root, 102, 28);

    return { articleHolder, article, courseHolder, course, rows, pulse, flag, flagSparks, check, checkSparks };
  },
  update({ T, s }) {
    const leave = ep(T, A_DRIFT.out - 0.25, A_DRIFT.out, ease.inCubic);
    const articleIn = spring(T, A_DRIFT.article - 0.1, 1.4, 6);
    const courseIn = spring(T, A_DRIFT.linked - 0.1, 1.4, 6);
    s.articleHolder.style.opacity = String(clamp(articleIn * 3) * (1 - leave));
    s.articleHolder.style.transform = `perspective(1500px) translateX(${lerp(-220, 0, articleIn)}px) rotateY(${lerp(35, 14, articleIn)}deg)`;
    s.courseHolder.style.opacity = String(clamp(courseIn * 3) * (1 - leave));
    s.courseHolder.style.transform = `perspective(1500px) translateX(${lerp(220, 0, courseIn)}px) rotateY(${lerp(-35, -14, courseIn)}deg)`;
    s.article.rows[0].value.textContent = T < A_DRIFT.changes + 0.2 ? 'Refunds within 14 days' : 'Refunds within ' + scramble('30', T, A_DRIFT.changes + 0.2, 0.25, 7) + ' days';
    const lit = ep(T, A_DRIFT.changes, A_DRIFT.changes + 0.15) * (1 - ep(T, A_DRIFT.changes + 2.2, A_DRIFT.changes + 2.8));
    s.article.rows[0].row.style.background = `rgba(245,165,36,${0.3 * lit})`;
    s.article.rows[0].row.style.boxShadow = `inset 3px 0 0 rgba(245,165,36,${lit})`;
    updateTrail(s.pulse, T, A_DRIFT.updated - 0.2, 0.6, { tail: 260, wireOpacity: 0, linger: 0.2 });

    const hand = fkHand(70.3, 'L', { x: 560, y: 520 });
    const flagPop = spring(T, A_DRIFT.flag - 0.05, 1.8, 6);
    const flagTravel = ep(T, A_DRIFT.flag + 0.7, A_DRIFT.flag + 1.2, ease.inOutCubic);
    const rowBox = s.rows[1].badge.getBoundingClientRect();
    const flagX = lerp(hand.x - 27, rowBox.left + rowBox.width / 2 - 27, flagTravel);
    const flagY = lerp(hand.y - 150, rowBox.top - 20, flagTravel);
    css(s.flag, { left: flagX + 'px', top: flagY + 'px', opacity: String(clamp(flagPop * 3) * (1 - ep(T, A_DRIFT.flag + 1.1, A_DRIFT.flag + 1.25))), transform: `scale(${lerp(0.3, 1, flagPop) * (1 - 0.5 * flagTravel)}) rotate(${Math.sin(T * 12) * 6 * (1 - flagTravel)}deg)`, filter: 'drop-shadow(0 0 18px rgba(245,158,11,0.8))' });
    fkUpdateSparks(s.flagSparks, T, A_DRIFT.flag, hand.x, hand.y - 120);
    const badgeOn = T >= A_DRIFT.flag + 1.15;
    s.rows[1].badge.style.opacity = String(badgeOn ? 1 : 0);
    s.rows[1].row.style.boxShadow = badgeOn ? `0 0 0 ${2 + 3 * kick(T, A_DRIFT.flag + 1.15, 4)}px rgba(245,158,11,0.6)` : 'none';

    const hand2 = fkHand(74.7, 'L', { x: 600, y: 520 });
    const checkIn = spring(T, 74.55, 1.6, 6);
    s.check.style.left = hand2.x - s.check.offsetWidth / 2 + 'px';
    s.check.style.top = hand2.y - 190 + 'px';
    s.check.style.opacity = String(clamp(checkIn * 3) * (1 - leave));
    s.check.style.transform = `translateY(${lerp(80, 0, checkIn)}px) scale(${lerp(0.3, 1, checkIn)})`;
    fkUpdateSparks(s.checkSparks, T, 74.55, hand2.x, hand2.y - 140);
  }
});

const A_PRICE = { in: 77.5, academy: 78.22, kb: 79.43, together: 81.85, one: 82.03, fkName: 82.7, free: 84.28, every: 84.65, out: 87.25 };

scene({
  id: 'A9-pricing',
  in: A_PRICE.in,
  out: A_PRICE.out,
  build(root) {
    const makeTag = (label) => {
      const tag = el('div', 'abs', root);
      css(tag, { padding: '16px 24px', borderRadius: '14px', background: '#FFFFFF', color: '#09090B', fontFamily: 'var(--sans)', boxShadow: '0 30px 60px rgba(0,0,0,0.4)', whiteSpace: 'nowrap', transformOrigin: 'top center' });
      tag.innerHTML = `<div style="font-family:var(--mono);font-size:13px;letter-spacing:.2em;color:#71717A">SUBSCRIPTION</div><div style="font-size:30px;font-weight:700;letter-spacing:-0.03em;margin-top:4px">${label}</div>`;
      const string = el('div', 'abs', tag);
      css(string, { left: '50%', top: '-90px', width: '2px', height: '90px', background: 'rgba(255,255,255,0.85)' });

      return tag;
    };
    const academyTag = makeTag('Academy');
    const fkTag = makeTag('Knowledge base');
    const receipt = fkReceipt(root, { title: 'ClassroomIO', rows: [{ label: '🎓 Academy', value: 'Included' }, { label: '📘 Knowledge Base', value: 'Included' }], w: 440 });
    const free = el('div', 'abs', root, 'Free for every paying customer');
    css(free, { fontFamily: 'var(--sans)', fontSize: '22px', fontWeight: 600, color: '#15803D', background: '#F0FDF4', padding: '8px 14px', borderRadius: '8px', whiteSpace: 'nowrap' });
    const flash = el('div', 'abs', root);
    css(flash, { width: '900px', height: '900px', borderRadius: '50%', background: 'radial-gradient(closest-side, rgba(255,255,255,0.9), rgba(200,215,255,0.4) 40%, rgba(200,215,255,0))', mixBlendMode: 'screen' });
    const sparks = fkSparks(root, 111, 36);
    const freeSparks = fkSparks(root, 112, 30);

    return { academyTag, fkTag, receipt, free, flash, sparks, freeSparks };
  },
  update({ T, s }) {
    const leave = ep(T, A_PRICE.out - 0.25, A_PRICE.out, ease.inCubic);
    const pair = fkPair(80.0, { left: { x: 520, y: 790 }, right: { x: 1420, y: 760 } });
    const right = fkHand(T, 'R', pair.right);
    const left = fkHand(T, 'L', pair.left);
    const meetPair = fkPair(82.0, { left: { x: 840, y: 680 }, right: { x: 1170, y: 660 } });
    const meet = { x: (meetPair.left.x + meetPair.right.x) / 2, y: Math.min(meetPair.left.y, meetPair.right.y) };
    const fuse = ep(T, A_PRICE.together - 0.1, A_PRICE.one + 0.15, ease.inCubic);
    const hang = (tag, hand, at, phase) => {
      const drop = spring(T, at, 1.4, 4);
      const x = lerp(hand.x, meet.x, fuse) - tag.offsetWidth / 2;
      const y = lerp(hand.y - 300, 60, fuse);
      css(tag, { left: x + 'px', top: y + lerp(-60, 0, drop) + 'px', opacity: String(clamp(drop * 3) * (1 - prog(T, A_PRICE.one + 0.1, A_PRICE.one + 0.2))), transform: `rotate(${Math.sin(T * 2.4 + phase) * 5 * (1 - fuse) + (1 - drop) * 20}deg) scale(${1 - 0.4 * fuse})` });
    };
    hang(s.academyTag, right, A_PRICE.academy, 0);
    hang(s.fkTag, left, A_PRICE.kb, 1.7);

    const merged = A_PRICE.one + 0.15;
    const hit = T >= merged ? kick(T, merged, 6) : 0;
    css(s.flash, { left: meet.x - 450 + 'px', top: '-300px', opacity: String(hit) });
    fkUpdateSparks(s.sparks, T, merged, meet.x, 130);
    const rise = spring(T, merged, 1.5, 6);
    css(s.receipt.card, { left: meet.x - 220 + 'px', top: '24px', opacity: String(clamp(rise * 3) * (1 - leave)), transform: `scale(${lerp(0.3, 1, rise)})` });
    const freeOn = T >= A_PRICE.free;
    const fkValue = s.receipt.lines[1].value;
    fkValue.textContent = freeOn ? 'Free' : 'Included';
    fkValue.style.color = freeOn ? '#15803D' : '#3F3F46';
    fkValue.style.fontSize = freeOn ? '26px' : '20px';
    fkValue.style.transform = `scale(${1 + 0.4 * (freeOn ? kick(T, A_PRICE.free, 5) : 0)})`;
    const box = s.receipt.card.getBoundingClientRect();
    fkUpdateSparks(s.freeSparks, T, A_PRICE.free, box.right - 60, box.bottom - 40);
    const freeIn = spring(T, A_PRICE.every - 0.1, 1.8, 6);
    css(s.free, { left: meet.x + 240 + 'px', top: '170px', opacity: String(clamp(freeIn * 3) * (1 - leave)), transform: `translateY(${lerp(20, 0, freeIn)}px)` });
  }
});

const A_CTA = { in: 87.4, go: 88.26, url: 88.48, urlEnd: 89.94, get: 90.39, cheers: 92.12, out: 93.117 };
const A_CTA_URL = 'classroomio.com/knowledge';

scene({
  id: 'A10-cta',
  in: A_CTA.in,
  out: A_CTA.out,
  build(root) {
    const address = fkAddressBar(root, 860);
    css(address.bar, { left: W / 2 - 430 + 'px', top: '40px' });
    const button = fkPill(root, 'Get started →', { tone: 'dark', size: 34 });
    css(button, { background: 'linear-gradient(135deg, #2F5BE0, #0233BD)', boxShadow: `0 0 50px rgba(${FK.blueRgb},0.6), 0 20px 50px rgba(0,0,0,0.35)` });
    const wave = el('div', 'abs', root);
    css(wave, { width: '120px', height: '120px', borderRadius: '50%', border: '5px solid rgba(190,210,255,0.9)', boxShadow: '0 0 30px rgba(173,195,255,0.8)' });
    const cursor = el('div', 'abs', root, '<svg width="40" height="40" viewBox="0 0 24 24"><path d="M5 3l14 8-6 1.5L10 19z" fill="#fff" stroke="#09090B" stroke-width="1.4" stroke-linejoin="round"/></svg>');
    const ripple = el('div', 'abs', root);
    css(ripple, { width: '60px', height: '60px', borderRadius: '50%', border: '5px solid rgba(255,255,255,0.9)' });
    const sparks = fkSparks(root, 121, 30);

    return { address, button, wave, cursor, ripple, sparks };
  },
  update({ T, s }) {
    const barIn = spring(T, A_CTA.go - 0.1, 1.6, 6);
    s.address.bar.style.opacity = String(clamp(barIn * 3));
    s.address.bar.style.transform = `translateY(${lerp(-40, 0, barIn)}px) scale(${1 + 0.04 * (T >= A_CTA.get ? kick(T, A_CTA.get, 5) : 0)})`;
    s.address.text.textContent = typed(A_CTA_URL, T, A_CTA.url, A_CTA_URL.length / (A_CTA.urlEnd - A_CTA.url));
    s.address.caret.style.opacity = String(caretOn(T) || (T > A_CTA.url && T < A_CTA.urlEnd) ? 1 : 0);
    const box = s.address.bar.getBoundingClientRect();
    const waveGrow = prog(T, A_CTA.get, A_CTA.get + 0.6);
    css(s.wave, { left: box.left + box.width / 2 - 60 + 'px', top: box.top + box.height / 2 - 60 + 'px', opacity: String(T >= A_CTA.get ? 1 - waveGrow : 0), transform: `scaleX(${1 + 10 * ease.outCubic(waveGrow)}) scaleY(${1 + 2 * ease.outCubic(waveGrow)})` });

    const buttonIn = spring(T, A_CTA.get + 0.15, 2, 6);
    css(s.button, { left: W / 2 + 470 + 'px', top: '52px', opacity: String(clamp(buttonIn * 3)), transform: `scale(${lerp(0.5, 1, buttonIn) * (1 - 0.06 * (T >= A_CTA.get + 1.0 ? kick(T, A_CTA.get + 1.0, 8) : 0))})` });
    const buttonBox = s.button.getBoundingClientRect();
    const move = ep(T, A_CTA.get + 0.4, A_CTA.get + 0.95, ease.inOutCubic);
    css(s.cursor, { left: lerp(1500, buttonBox.left + buttonBox.width * 0.7, move) + 'px', top: lerp(520, buttonBox.top + buttonBox.height * 0.55, move) + 'px', opacity: String(ep(T, A_CTA.get + 0.35, A_CTA.get + 0.5) * (1 - ep(T, A_CTA.get + 1.4, A_CTA.get + 1.6))) });
    const rippleGrow = prog(T, A_CTA.get + 1.0, A_CTA.get + 1.5);
    css(s.ripple, { left: buttonBox.left + buttonBox.width * 0.7 - 30 + 'px', top: buttonBox.top + buttonBox.height * 0.55 - 30 + 'px', opacity: String(T >= A_CTA.get + 1.0 ? 1 - rippleGrow : 0), transform: `scale(${1 + 4 * ease.outCubic(rippleGrow)})` });
    const hand = fkHand(92.4, 'L', { x: 770, y: 460 });
    fkUpdateSparks(s.sparks, T, A_CTA.cheers + 0.05, hand.x, hand.y - 30);
  }
});
