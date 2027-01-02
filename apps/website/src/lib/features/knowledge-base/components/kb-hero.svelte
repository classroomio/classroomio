<script lang="ts">
  import { onMount } from 'svelte';
  import BadgeCheck from '@lucide/svelte/icons/badge-check';
  import BookOpen from '@lucide/svelte/icons/book-open';
  import Flag from '@lucide/svelte/icons/flag';
  import Globe from '@lucide/svelte/icons/globe';
  import RefreshCw from '@lucide/svelte/icons/refresh-cw';
  import Search from '@lucide/svelte/icons/search';
  import { KB_DEMO_URL, KB_SIGNUP_URL } from '../content';

  let stage: HTMLDivElement;
  let ready = $state(false);

  function handlePointerMove(event: PointerEvent) {
    const bounds = stage.getBoundingClientRect();
    const offsetX = (event.clientX - bounds.left) / bounds.width - 0.5;
    const offsetY = (event.clientY - bounds.top) / bounds.height - 0.5;
    stage.style.setProperty('--mx', offsetX.toFixed(3));
    stage.style.setProperty('--my', offsetY.toFixed(3));
  }

  function handlePointerLeave() {
    stage.style.setProperty('--mx', '0');
    stage.style.setProperty('--my', '0');
  }

  onMount(() => {
    requestAnimationFrame(() => (ready = true));
  });
</script>

<section class="kbh" class:ready aria-labelledby="kbh-title">
  <div class="kbh-copy">
    <span class="tag-sm kbh-tag"><i>New</i>Knowledge Base</span>
    <h1 class="kbh-title" id="kbh-title">
      <span class="kbh-line"><span>Your docs and your academy,</span></span>
      <span class="kbh-line tone"><span>in one place.</span></span>
    </h1>
    <p class="kbh-sub">
      Keep what your company knows next to the courses that teach it. When a doc changes, your training knows.
    </p>
    <div class="kbh-ctas">
      <a class="btn btn-blue btn-lg" href={KB_SIGNUP_URL}>Start for free</a>
      <a class="btn btn-line btn-lg" href={KB_DEMO_URL}>Book a demo</a>
    </div>
  </div>

  <div
    class="kbh-stage"
    bind:this={stage}
    onpointermove={handlePointerMove}
    onpointerleave={handlePointerLeave}
    role="img"
    aria-label="A Knowledge Base page synced from Notion, cited as required reading in a lesson, found with search on the help center, and flagging a lesson when it changes"
  >
    <img class="kbh-photo" src="/home/images/team-office-laptop.jpg" alt="" fetchpriority="high" />
    <div class="kbh-shade"></div>

    <div class="kbh-card kbh-page" style="--d:0;--depth:0.6">
      <div class="kbh-page-cover"></div>
      <span class="kbh-page-emoji" aria-hidden="true">💳</span>
      <b class="kbh-page-title">Refund policy</b>
      <span class="kbh-page-meta">
        <span><img src="/home/images/av-b.jpg" alt="" />Maya Chen</span>
        <span class="ok"><BadgeCheck size={12} />Verified</span>
        <span><Globe size={12} />On help site</span>
        <span><BookOpen size={12} />Used in 3 lessons</span>
      </span>
      <span class="kbh-page-h">When you can get a refund</span>
      <span class="kbh-page-p">Self-paced courses can be refunded within <mark>30 days</mark> of purchase.</span>
      <span class="kbh-bar w90"></span>
      <span class="kbh-bar w70"></span>
    </div>

    <div class="kbh-card kbh-sync" style="--d:1;--depth:1.3">
      <img src="/home/images/tools/notion.svg" alt="" />
      <p><b>Synced from Notion</b><small>Product docs · just now</small></p>
      <RefreshCw size={14} class="kbh-spin" />
    </div>

    <div class="kbh-card kbh-lesson" style="--d:2;--depth:1">
      <span class="kbh-lesson-top">Customer success academy <em>Lesson 3 of 12</em></span>
      <div class="kbh-lesson-video"><i></i></div>
      <b>Handling refunds</b>
      <span class="kbh-deeper-l">Go deeper</span>
      <div class="kbh-deeper">
        <span class="kbh-deeper-ic" aria-hidden="true">💳</span>
        <p><b>Refund policy</b><small>3 min read · Verified</small></p>
        <em>Required</em>
      </div>
      <div class="kbh-read"><i></i></div>
    </div>

    <div class="kbh-card kbh-find" style="--d:3;--depth:1.5">
      <span class="kbh-find-q"><Search size={12} />refund</span>
      <p><b>Refund policy</b>Self-paced courses can be <mark>refunded</mark> within 30 days of purchase.</p>
      <span class="kbh-find-src">💳 Billing and refunds · Help center</span>
    </div>

    <div class="kbh-card kbh-flag" style="--d:4;--depth:1.8">
      <Flag size={13} />
      <span><b>1 lesson to review</b> · Refund policy changed</span>
    </div>
  </div>
</section>

<style>
  .kbh {
    padding: 72px 24px 0;
    text-align: center;
  }

  .kbh-copy {
    display: flex;
    flex-direction: column;
    align-items: center;
    max-width: 980px;
    margin: 0 auto;
  }

  .kbh-tag {
    margin-bottom: 26px;
    opacity: 0;
    transform: translateY(10px);
    transition:
      opacity 0.8s var(--ease),
      transform 0.8s var(--ease);
  }

  .kbh-title {
    margin: 0;
    font-weight: 500;
    font-size: clamp(42px, 6.8vw, 88px);
    line-height: 1.02;
    letter-spacing: -0.045em;
  }

  .kbh-line {
    display: block;
    overflow: hidden;
    padding-bottom: 0.06em;
  }

  .kbh-line > span {
    display: inline-block;
    transform: translateY(105%);
    transition: transform 1.1s var(--ease);
  }

  .kbh-line.tone > span {
    transition-delay: 0.12s;
  }

  .kbh-sub {
    max-width: 52ch;
    margin: 22px 0 0;
    color: var(--muted);
    font-size: 18px;
    opacity: 0;
    transform: translateY(12px);
    transition:
      opacity 0.9s var(--ease) 0.3s,
      transform 0.9s var(--ease) 0.3s;
  }

  .kbh-ctas {
    display: flex;
    flex-wrap: wrap;
    justify-content: center;
    gap: 10px;
    margin-top: 30px;
    opacity: 0;
    transform: translateY(12px);
    transition:
      opacity 0.9s var(--ease) 0.42s,
      transform 0.9s var(--ease) 0.42s;
  }

  .ready .kbh-tag,
  .ready .kbh-sub,
  .ready .kbh-ctas {
    opacity: 1;
    transform: none;
  }

  .ready .kbh-line > span {
    transform: none;
  }

  .kbh-stage {
    --mx: 0;
    --my: 0;
    position: relative;
    max-width: 1180px;
    height: 620px;
    margin: 56px auto 0;
    overflow: hidden;
    border-radius: 28px;
    isolation: isolate;
    clip-path: inset(8% 6% 0 6% round 28px);
    transition: clip-path 1.3s var(--ease) 0.35s;
    text-align: left;
  }

  .ready .kbh-stage {
    clip-path: inset(0 0 0 0 round 28px);
  }

  .kbh-photo {
    position: absolute;
    inset: -4%;
    width: 108%;
    height: 108%;
    max-width: none;
    object-fit: cover;
    object-position: 30% 40%;
    z-index: -2;
    transform: translate3d(calc(var(--mx) * -14px), calc(var(--my) * -10px), 0) scale(1.08);
    transition: transform 0.8s var(--ease);
  }

  .ready .kbh-photo {
    transform: translate3d(calc(var(--mx) * -14px), calc(var(--my) * -10px), 0) scale(1.02);
    transition: transform 1.8s var(--ease);
  }

  .kbh-shade {
    position: absolute;
    inset: 0;
    z-index: -1;
    background:
      linear-gradient(90deg, rgba(8, 14, 40, 0) 30%, rgba(8, 14, 40, 0.45) 100%),
      linear-gradient(0deg, rgba(8, 14, 40, 0.35), rgba(8, 14, 40, 0) 45%);
  }

  .kbh-card {
    position: absolute;
    border: 1px solid rgba(255, 255, 255, 0.6);
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.92);
    backdrop-filter: blur(14px) saturate(1.4);
    -webkit-backdrop-filter: blur(14px) saturate(1.4);
    box-shadow: 0 30px 60px -30px rgba(5, 10, 40, 0.55);
    color: var(--ink);
    font-size: 12.5px;
    opacity: 0;
    translate: calc(var(--mx) * var(--depth) * 26px) calc(var(--my) * var(--depth) * 20px + 34px);
    scale: 0.94;
    filter: blur(6px);
    transition:
      opacity 0.9s var(--ease),
      translate 0.9s var(--ease),
      scale 0.9s var(--ease),
      filter 0.9s var(--ease);
    transition-delay: calc(0.7s + var(--d) * 0.14s);
  }

  .ready .kbh-card {
    opacity: 1;
    translate: calc(var(--mx) * var(--depth) * 26px) calc(var(--my) * var(--depth) * 20px);
    scale: 1;
    filter: none;
  }

  .kbh-stage:hover .kbh-card {
    transition-delay: 0s;
    transition-duration: 0.6s;
  }

  .kbh-card {
    animation: kbh-float 7s ease-in-out infinite;
    animation-delay: calc(var(--d) * -1.4s);
  }

  @keyframes kbh-float {
    0%,
    100% {
      transform: translateY(0);
    }
    50% {
      transform: translateY(-6px);
    }
  }

  .kbh-page {
    left: 47%;
    top: 64px;
    width: 360px;
    padding: 0 22px 22px;
    overflow: hidden;
  }

  .kbh-page-cover {
    height: 70px;
    margin: 0 -22px;
    background: url('/home/images/team-laptops.jpg') center 40% / cover;
  }

  .kbh-page-emoji {
    display: block;
    margin-top: -18px;
    font-size: 30px;
    line-height: 1;
  }

  .kbh-page-title {
    display: block;
    margin-top: 8px;
    font-size: 22px;
    letter-spacing: -0.02em;
  }

  .kbh-page-meta {
    display: flex;
    flex-wrap: wrap;
    gap: 4px 10px;
    margin-top: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .kbh-page-meta span {
    display: inline-flex;
    align-items: center;
    gap: 4px;
  }

  .kbh-page-meta img {
    width: 15px;
    height: 15px;
    border-radius: 50%;
    object-fit: cover;
  }

  .kbh-page-meta .ok {
    color: #0f7a4f;
  }

  .kbh-page-h {
    display: block;
    margin: 16px 0 4px;
    font-weight: 600;
    font-size: 14px;
  }

  .kbh-page-p {
    display: block;
    color: #3b3d44;
  }

  .kbh-page-p mark {
    padding: 0 3px;
    border-radius: 3px;
    background: #fff3c4;
    color: inherit;
    animation: kbh-mark 4.8s ease-in-out infinite;
  }

  @keyframes kbh-mark {
    0%,
    55% {
      background: transparent;
    }
    65%,
    100% {
      background: #fff3c4;
    }
  }

  .kbh-bar {
    display: block;
    height: 7px;
    margin-top: 9px;
    border-radius: 99px;
    background: #eeeeec;
  }

  .kbh-bar.w90 {
    width: 90%;
  }

  .kbh-bar.w70 {
    width: 70%;
  }

  .kbh-sync {
    left: 37%;
    top: 34px;
    display: flex;
    align-items: center;
    gap: 10px;
    padding: 10px 14px;
  }

  .kbh-sync img {
    width: 24px;
    height: 24px;
  }

  .kbh-sync p {
    display: flex;
    flex-direction: column;
    margin: 0;
  }

  .kbh-sync small {
    color: var(--muted);
    font-size: 11px;
  }

  .kbh-sync :global(.kbh-spin) {
    color: var(--blue);
    animation: kbh-spin 2.6s linear infinite;
  }

  @keyframes kbh-spin {
    to {
      transform: rotate(360deg);
    }
  }

  .kbh-lesson {
    right: 40px;
    top: 150px;
    width: 270px;
    padding: 12px;
  }

  .kbh-lesson-top {
    display: flex;
    justify-content: space-between;
    color: var(--muted);
    font-size: 10.5px;
  }

  .kbh-lesson-top em {
    font-style: normal;
  }

  .kbh-lesson-video {
    position: relative;
    height: 96px;
    margin: 8px 0 10px;
    border-radius: 10px;
    background: url('/home/images/team-trio.jpg') center / cover;
  }

  .kbh-lesson-video i {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #fff;
    transform: translate(-50%, -50%);
  }

  .kbh-lesson-video i::after {
    content: '';
    position: absolute;
    left: 13px;
    top: 10px;
    border-left: 9px solid var(--blue);
    border-top: 6px solid transparent;
    border-bottom: 6px solid transparent;
  }

  .kbh-lesson > b {
    display: block;
    font-size: 15px;
  }

  .kbh-deeper-l {
    display: block;
    margin: 10px 0 6px;
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .kbh-deeper {
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 8px;
    border: 1px solid var(--line);
    border-radius: 10px;
    background: #fff;
  }

  .kbh-deeper-ic {
    font-size: 18px;
  }

  .kbh-deeper p {
    display: flex;
    flex: 1;
    flex-direction: column;
    margin: 0;
  }

  .kbh-deeper small {
    color: var(--muted);
    font-size: 10.5px;
  }

  .kbh-deeper em {
    padding: 2px 7px;
    border-radius: 99px;
    background: #fdecea;
    color: #c2362b;
    font-style: normal;
    font-size: 10.5px;
    font-weight: 500;
  }

  .kbh-read {
    height: 4px;
    margin-top: 10px;
    overflow: hidden;
    border-radius: 99px;
    background: #eeeeec;
  }

  .kbh-read i {
    display: block;
    width: 100%;
    height: 100%;
    background: var(--blue);
    transform-origin: left;
    animation: kbh-read 4.8s var(--ease) infinite;
  }

  @keyframes kbh-read {
    0% {
      transform: scaleX(0.08);
    }
    70%,
    100% {
      transform: scaleX(1);
    }
  }

  .kbh-find {
    left: 6%;
    bottom: 64px;
    width: 300px;
    padding: 12px 14px;
  }

  .kbh-find-q {
    display: flex;
    align-items: center;
    gap: 6px;
    padding-bottom: 8px;
    border-bottom: 1px solid var(--line);
    color: var(--muted);
    font-size: 11.5px;
  }

  .kbh-find p {
    margin: 8px 0;
  }

  .kbh-find p b {
    display: block;
    margin-bottom: 2px;
  }

  .kbh-find mark {
    padding: 0 1px;
    border-radius: 3px;
    background: var(--blue-t);
    color: var(--blue);
  }

  .kbh-find-src {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 7px;
    background: var(--blue-t);
    color: var(--blue);
    font-weight: 500;
  }

  .kbh-flag {
    left: 50%;
    bottom: 40px;
    display: flex;
    align-items: center;
    gap: 8px;
    padding: 10px 14px;
    border-color: #f3d98b;
    background: rgba(255, 248, 225, 0.95);
    color: #4a3a12;
  }

  .kbh-flag :global(svg) {
    color: #b7791f;
  }

  @media (max-width: 960px) {
    .kbh-stage {
      height: 560px;
    }

    .kbh-page {
      left: auto;
      right: 24px;
      top: 80px;
      width: 320px;
    }

    .kbh-sync {
      left: 24px;
    }

    .kbh-lesson {
      display: none;
    }

    .kbh-find {
      left: 24px;
    }

    .kbh-flag {
      left: auto;
      right: 24px;
      bottom: 24px;
    }
  }

  @media (max-width: 640px) {
    .kbh {
      padding: 40px 16px 0;
    }

    .kbh-sub {
      font-size: 16.5px;
    }

    .kbh-ctas .btn {
      flex: 1 1 auto;
    }

    .kbh-stage {
      height: 520px;
      margin-top: 36px;
      border-radius: 20px;
    }

    .kbh-page {
      left: 16px;
      right: 16px;
      top: 76px;
      width: auto;
    }

    .kbh-sync {
      left: 16px;
      top: 16px;
    }

    .kbh-find {
      left: 16px;
      right: 16px;
      bottom: 70px;
      width: auto;
    }

    .kbh-flag {
      left: 16px;
      right: auto;
      bottom: 16px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbh *,
    .kbh *::before,
    .kbh *::after {
      animation: none !important;
      transition: none !important;
    }

    .kbh-stage {
      clip-path: none;
    }
  }
</style>
