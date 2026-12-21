<script lang="ts">
  import { onMount } from 'svelte';
  import { cubicOut } from 'svelte/easing';
  import { getCompany, TRAINER_PHOTO } from './onboarding-companies';

  type Mode = 'busy' | 'clear';

  interface Orb {
    id: string;
    companyId: string;
    x: number;
    y: number;
    size: number;
    label: string;
    detail: string;
  }

  const ALTERNATE_MS = 6000;
  const POP_INTERVAL_MS = 260;

  const EMOJI: Record<Mode, string> = {
    busy: '😩',
    clear: '😄'
  };

  const QUOTES: Record<Mode, string> = {
    busy: 'Every new customer waits for a call with me. I’m booked until Friday.',
    clear: 'New customers learn from the course on day one. No call needed.'
  };

  const BUSY_ORBS: Orb[] = [
    {
      id: 'b1',
      companyId: 'kestrel',
      x: 8,
      y: 14,
      size: 78,
      label: 'Kestrel · 9:00',
      detail: 'Onboarding call · 9:00–10:30'
    },
    {
      id: 'b2',
      companyId: 'halden',
      x: 58,
      y: 11,
      size: 70,
      label: 'Halden · 10:30',
      detail: 'Onboarding call · 10:30–12:00'
    },
    {
      id: 'b3',
      companyId: 'orbit',
      x: 88,
      y: 12,
      size: 84,
      label: 'Orbit · 12:00',
      detail: 'Onboarding call · 12:00–13:30'
    },
    {
      id: 'b4',
      companyId: 'mavu',
      x: 5,
      y: 62,
      size: 66,
      label: 'Mavu · 13:30',
      detail: 'Onboarding call · 13:30–15:00'
    },
    {
      id: 'b5',
      companyId: 'tidewell',
      x: 52,
      y: 70,
      size: 74,
      label: 'Tidewell · 15:00',
      detail: 'Onboarding call · 15:00–16:30'
    },
    {
      id: 'b6',
      companyId: 'corvane',
      x: 91,
      y: 52,
      size: 70,
      label: 'Corvane · 16:30',
      detail: 'Onboarding call · 16:30–18:00'
    },
    {
      id: 'b7',
      companyId: 'lumio',
      x: 36,
      y: 97,
      size: 60,
      label: 'Lumio · Tomorrow',
      detail: 'Onboarding call · tomorrow, 9:00'
    },
    {
      id: 'b8',
      companyId: 'fernbrook',
      x: 42,
      y: 2,
      size: 58,
      label: 'Fernbrook · Tomorrow',
      detail: 'Onboarding call · tomorrow, 11:00'
    },
    {
      id: 'b9',
      companyId: 'brightline',
      x: 92,
      y: 84,
      size: 64,
      label: 'Brightline · Fri',
      detail: 'Onboarding call · Friday, 9:00'
    }
  ];

  const CLEAR_ORBS: Orb[] = [
    {
      id: 'c1',
      companyId: 'kestrel',
      x: 10,
      y: 16,
      size: 96,
      label: 'Kestrel Freight · 8 invited',
      detail: '8 people invited automatically'
    },
    {
      id: 'c2',
      companyId: 'halden',
      x: 50,
      y: 12,
      size: 84,
      label: 'Halden Clinics · 5 certified',
      detail: '5 of 5 certified'
    },
    {
      id: 'c3',
      companyId: 'orbit',
      x: 8,
      y: 70,
      size: 90,
      label: 'Orbit Payroll · 14 invited',
      detail: '14 people invited automatically'
    },
    {
      id: 'c4',
      companyId: 'tidewell',
      x: 90,
      y: 30,
      size: 88,
      label: 'Tidewell · 20 invited',
      detail: '20 people invited automatically'
    }
  ];

  let mode = $state<Mode>('busy');
  let hasChosen = $state(false);
  let shownCount = $state(0);
  let prefersReducedMotion = $state(false);

  const orbs = $derived(mode === 'busy' ? BUSY_ORBS : CLEAR_ORBS);
  const visibleOrbs = $derived(orbs.slice(0, shownCount));

  let popTimer: number | undefined;

  function popInOrbs(total: number) {
    window.clearInterval(popTimer);
    if (prefersReducedMotion) {
      shownCount = total;
      return;
    }

    shownCount = 0;
    popTimer = window.setInterval(() => {
      shownCount += 1;
      if (shownCount >= total) window.clearInterval(popTimer);
    }, POP_INTERVAL_MS);
  }

  function setMode(nextMode: Mode) {
    mode = nextMode;
    popInOrbs(nextMode === 'busy' ? BUSY_ORBS.length : CLEAR_ORBS.length);
  }

  function choose(nextMode: Mode) {
    hasChosen = true;
    if (nextMode !== mode) setMode(nextMode);
  }

  /**
   * Bursts an orb outward as it leaves, like a bubble popping.
   */
  function burst(_node: Element, { delay = 0 }: { delay?: number }) {
    return {
      delay: prefersReducedMotion ? 0 : delay,
      duration: prefersReducedMotion ? 0 : 320,
      easing: cubicOut,
      css: (progress: number) => `opacity: ${progress}; scale: ${1.5 - progress * 0.5};`
    };
  }

  onMount(() => {
    prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) {
      shownCount = BUSY_ORBS.length;
      return;
    }

    popInOrbs(BUSY_ORBS.length);
    const alternateTimer = window.setInterval(() => {
      if (hasChosen) return;

      setMode(mode === 'busy' ? 'clear' : 'busy');
    }, ALTERNATE_MS);

    return () => {
      window.clearInterval(alternateTimer);
      window.clearInterval(popTimer);
    };
  });
</script>

<section class="rails sp block" aria-label="Customer onboarding, with and without a course">
  <div class="sp-head">
    <span class="tag-sm">Customer onboarding</span>
    <h2 class="h2 big">
      Customers shouldn’t wait for a call <span class="tone">to learn your product.</span>
    </h2>
  </div>

  <div class="sp-wrap">
    <div class="sp-stage">
      <img class="sp-photo" src={TRAINER_PHOTO} alt="" />

      <div class="sp-orbs" aria-hidden="true">
        {#each visibleOrbs as orb, index (orb.id)}
          {@const company = getCompany(orb.companyId)}
          <div
            class="sp-orb"
            class:done={mode === 'clear'}
            style="left: {orb.x}%; top: {orb.y}%; --size: {orb.size}px; --company: {company.color}; --bob: {2.6 +
              (index % 3) * 0.5}s"
            out:burst={{ delay: index * 70 }}
          >
            <span class="sp-orb-face"><img src={company.face} alt="" /></span>
            {#if mode === 'clear'}<i class="sp-tick">✓</i>{/if}
            <span class="sp-orb-label">{orb.label}</span>
            <span class="sp-orb-card" class:flip={orb.x > 60}>
              <b>{company.contact} · {company.name}</b>
              <span>{orb.detail}</span>
            </span>
            {#if mode === 'busy'}<i class="sp-ping"></i>{/if}
          </div>
        {/each}
      </div>

      {#key mode}
        <blockquote class="sp-bubble sp-{mode}" aria-live="polite">
          <span class="sp-emoji" aria-hidden="true">{EMOJI[mode]}</span>
          <p>{QUOTES[mode]}</p>
        </blockquote>
        <span class="sp-trail sp-trail-1 sp-{mode}" aria-hidden="true"></span>
        <span class="sp-trail sp-trail-2 sp-{mode}" aria-hidden="true"></span>
        <span class="sp-trail sp-trail-3 sp-{mode}" aria-hidden="true"></span>
      {/key}

      <span class="sp-count">
        {#if mode === 'busy'}
          <b>{visibleOrbs.length}</b> onboarding calls booked
        {:else}
          <b>0</b> onboarding calls · <b>{visibleOrbs.length}</b> customers onboarded without a call
        {/if}
      </span>
    </div>
    <div class="sp-toggle" role="group" aria-label="How new customers are onboarded">
      <button type="button" class:on={mode === 'busy'} aria-pressed={mode === 'busy'} onclick={() => choose('busy')}
        ><span class="sp-tab-icon" aria-hidden="true">💔</span>Without ClassroomIO</button
      >
      <button type="button" class:on={mode === 'clear'} aria-pressed={mode === 'clear'} onclick={() => choose('clear')}
        ><span class="sp-tab-icon" aria-hidden="true">😍</span>With ClassroomIO
        <span class="sp-note" aria-hidden="true">
          <svg viewBox="0 0 96 56">
            <defs>
              <marker
                id="sp-arrowhead"
                viewBox="0 0 10 10"
                refX="7"
                refY="5"
                markerUnits="userSpaceOnUse"
                markerWidth="12"
                markerHeight="12"
                orient="auto-start-reverse"
              >
                <path d="M1 1 L8 5 L1 9" />
              </marker>
            </defs>
            <path d="M90 10 C 60 2, 22 10, 12 48" marker-end="url(#sp-arrowhead)" />
          </svg>
          <span>Your company</span>
        </span></button
      >
    </div>
  </div>
</section>

<style>
  .sp-head {
    max-width: 860px;
    margin-bottom: 84px;
  }

  .sp-wrap {
    position: relative;
  }

  .sp-note {
    position: absolute;
    bottom: calc(100% + 2px);
    left: calc(50% - 12px);
    display: flex;
    align-items: flex-start;
    gap: 4px;
    pointer-events: none;
    animation: sp-fade 0.6s ease 0.3s backwards;
  }

  .sp-note svg {
    width: 96px;
    height: 56px;
    overflow: visible;
  }

  .sp-note path {
    fill: none;
    stroke: var(--blue);
    stroke-width: 2.5;
    stroke-linecap: round;
    stroke-linejoin: round;
  }

  .sp-note marker path {
    stroke-width: 2;
  }

  .sp-note > span {
    margin-top: -4px;
    font-size: 20px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: var(--blue);
    white-space: nowrap;
    rotate: -4deg;
  }

  @keyframes sp-fade {
    from {
      opacity: 0;
    }
  }

  .sp-stage {
    position: relative;
    height: 720px;
    overflow: hidden;
    border-radius: 20px;
    background: #b5b8c8;
  }

  .sp-photo {
    position: absolute;
    right: 8%;
    bottom: 0;
    z-index: 1;
    height: 96%;
    width: auto;
    max-width: none;
    -webkit-mask-image: linear-gradient(to right, transparent 0%, #000 22%, #000 78%, transparent 100%);
    mask-image: linear-gradient(to right, transparent 0%, #000 22%, #000 78%, transparent 100%);
  }

  .sp-orbs {
    position: absolute;
    inset: 70px 24px 70px;
    z-index: 2;
  }

  .sp-orb {
    position: absolute;
    display: grid;
    justify-items: center;
    gap: 6px;
    transform: translate(-50%, -50%);
    animation:
      sp-orb-in 0.5s cubic-bezier(0.34, 1.56, 0.64, 1) backwards,
      sp-bob var(--bob) ease-in-out 0.5s infinite alternate;
  }

  .sp-orb-face {
    display: block;
    width: var(--size);
    height: var(--size);
    overflow: hidden;
    border: 4px solid #fff;
    border-radius: 50%;
    background: var(--company);
    box-shadow: 0 18px 30px -14px rgba(14, 15, 19, 0.55);
  }

  .sp-orb-face img {
    width: 100%;
    height: 100%;
    object-fit: cover;
  }

  .sp-orb.done .sp-orb-face {
    border-color: var(--blue);
  }

  .sp-tick {
    position: absolute;
    top: 0;
    right: calc(50% - var(--size) / 2 - 4px);
    display: grid;
    place-items: center;
    width: 26px;
    height: 26px;
    border: 3px solid #fff;
    border-radius: 50%;
    background: var(--blue);
    font-size: 12px;
    font-style: normal;
    font-weight: 700;
    color: #fff;
  }

  .sp-orb-label {
    padding: 3px 10px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.92);
    font-size: 12.5px;
    font-weight: 600;
    white-space: nowrap;
  }

  .sp-orb.done .sp-orb-label {
    color: var(--blue);
  }

  .sp-ping {
    position: absolute;
    top: 2px;
    right: calc(50% - var(--size) / 2 + 2px);
    width: 16px;
    height: 16px;
    border: 3px solid #fff;
    border-radius: 50%;
    background: #e5484d;
  }

  .sp-toggle {
    position: absolute;
    top: 24px;
    left: 24px;
    z-index: 7;
    display: flex;
    gap: 4px;
    padding: 4px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.6);
    backdrop-filter: blur(10px);
  }

  .sp-toggle button {
    position: relative;
    padding: 9px 16px;
    border-radius: 999px;
    font-size: 14px;
    color: var(--ink);
    transition: background 0.2s;
  }

  .sp-tab-icon {
    margin-right: 7px;
    font-size: 15px;
    line-height: 1;
  }

  .sp-toggle button.on {
    background: var(--ink);
    color: #fff;
  }

  .sp-bubble {
    position: absolute;
    top: 50%;
    left: 31%;
    z-index: 3;
    display: flex;
    flex-direction: column;
    align-items: center;
    justify-content: center;
    width: 330px;
    height: 330px;
    margin: 0;
    padding: 46px;
    border-radius: 50%;
    background: radial-gradient(circle at 30% 25%, #2a2c33 0%, #0e0f13 70%);
    box-shadow:
      0 0 0 10px rgba(14, 15, 19, 0.08),
      0 40px 70px -30px rgba(14, 15, 19, 0.55);
    color: #fff;
    transition: scale 0.8s cubic-bezier(0.22, 1, 0.36, 1);
    text-align: center;
    transform: translate(-50%, -50%);
    animation: sp-bubble-in 0.6s cubic-bezier(0.34, 1.56, 0.64, 1) backwards;
  }

  .sp-bubble:hover {
    scale: 1.05;
  }

  .sp-bubble.sp-clear {
    background: radial-gradient(circle at 30% 25%, #2f6bf0 0%, #0542cc 70%);
    box-shadow:
      0 0 0 10px rgba(5, 66, 204, 0.14),
      0 40px 70px -30px rgba(5, 66, 204, 0.6);
  }

  .sp-trail.sp-clear {
    background: #0542cc;
  }

  .sp-orbs {
    pointer-events: none;
  }

  .sp-orbs:hover {
    z-index: 5;
  }

  .sp-orb {
    pointer-events: auto;
    cursor: default;
    transition:
      scale 0.6s cubic-bezier(0.22, 1, 0.36, 1),
      opacity 0.5s ease;
  }

  .sp-orbs:hover .sp-orb {
    animation-play-state: paused;
  }

  .sp-orbs:hover .sp-orb:not(:hover) {
    opacity: 0.4;
  }

  .sp-orb:hover {
    z-index: 2;
    scale: 1.15;
  }

  .sp-orb-card {
    position: absolute;
    top: calc(var(--size) / 2);
    left: calc(50% + var(--size) / 2 + 14px);
    display: grid;
    gap: 2px;
    min-width: 210px;
    padding: 10px 14px;
    border-radius: 12px;
    background: #fff;
    box-shadow: 0 20px 40px -20px rgba(14, 15, 19, 0.5);
    font-size: 13px;
    white-space: nowrap;
    opacity: 0;
    pointer-events: none;
    transform: translate(-12px, -50%);
    transition:
      opacity 0.45s ease 0.05s,
      transform 0.55s cubic-bezier(0.22, 1, 0.36, 1) 0.05s;
  }

  .sp-orb-card.flip {
    right: calc(50% + var(--size) / 2 + 14px);
    left: auto;
    transform: translate(12px, -50%);
  }

  .sp-orb:hover .sp-orb-card {
    opacity: 1;
    transform: translate(0, -50%);
  }

  .sp-orb-card b {
    font-weight: 600;
  }

  .sp-orb-card span {
    color: var(--muted);
  }

  .sp-orb.done .sp-orb-card span {
    color: var(--blue);
  }

  .sp-emoji {
    display: block;
    margin-bottom: 10px;
    font-size: 56px;
    line-height: 1;
    animation: sp-emoji-in 0.7s cubic-bezier(0.22, 1, 0.36, 1) 0.2s backwards;
  }

  @keyframes sp-emoji-in {
    from {
      opacity: 0;
      scale: 0.4;
      rotate: -12deg;
    }
  }

  .sp-bubble p {
    margin: 0;
    font-size: 27px;
    font-weight: 600;
    line-height: 1.12;
    letter-spacing: -0.025em;
  }

  .sp-trail {
    position: absolute;
    z-index: 3;
    border-radius: 50%;
    background: #0e0f13;
    box-shadow: 0 10px 20px -10px rgba(14, 15, 19, 0.4);
    animation: sp-bubble-in 0.45s cubic-bezier(0.34, 1.56, 0.64, 1) both;
  }

  .sp-trail-1 {
    top: 40%;
    left: calc(31% + 182px);
    width: 38px;
    height: 38px;
    animation-delay: 0.12s;
  }

  .sp-trail-2 {
    top: 35%;
    left: calc(31% + 230px);
    width: 24px;
    height: 24px;
    animation-delay: 0.2s;
  }

  .sp-trail-3 {
    top: 31.5%;
    left: calc(31% + 264px);
    width: 14px;
    height: 14px;
    animation-delay: 0.28s;
  }

  .sp-count {
    position: absolute;
    bottom: 24px;
    left: 24px;
    z-index: 4;
    padding: 10px 16px;
    border-radius: 999px;
    background: rgba(255, 255, 255, 0.9);
    backdrop-filter: blur(10px);
    font-size: 14px;
  }

  .sp-count b {
    font-weight: 600;
    font-variant-numeric: tabular-nums;
  }

  @keyframes sp-orb-in {
    from {
      opacity: 0;
      scale: 0.2;
    }
  }

  @keyframes sp-bob {
    to {
      translate: 0 -10px;
    }
  }

  @keyframes sp-bubble-in {
    from {
      opacity: 0;
      scale: 0.5;
    }
  }

  @media (max-width: 860px) {
    .sp-head {
      margin-bottom: 64px;
    }

    .sp-note svg {
      width: 70px;
      height: 42px;
    }

    .sp-note {
      right: calc(50% - 9px);
      left: auto;
      flex-direction: row-reverse;
    }

    .sp-note svg {
      scale: -1 1;
    }

    .sp-note > span {
      font-size: 15px;
    }

    .sp-stage {
      height: 760px;
    }

    .sp-photo {
      right: 50%;
      height: 62%;
      transform: translateX(50%);
    }

    .sp-bubble {
      top: 230px;
      left: 50%;
      width: 240px;
      height: 240px;
      padding: 30px;
    }

    .sp-bubble p {
      font-size: 20px;
    }

    .sp-trail {
      display: none;
    }

    .sp-orbs {
      inset: auto 16px 78px;
      display: flex;
      flex-wrap: wrap;
      justify-content: center;
      gap: 8px;
    }

    .sp-orb {
      position: static;
      transform: none;
    }

    .sp-orb-face {
      width: 46px;
      height: 46px;
      border-width: 3px;
    }

    .sp-orb-label,
    .sp-orb-card {
      display: none;
    }

    .sp-ping {
      top: -2px;
      right: -2px;
      width: 13px;
      height: 13px;
    }

    .sp-tick {
      top: -4px;
      right: -6px;
      width: 20px;
      height: 20px;
      font-size: 10px;
    }

    .sp-emoji {
      font-size: 40px;
    }

    .sp-count {
      right: 16px;
      bottom: 16px;
      left: 16px;
      border-radius: 14px;
      text-align: center;
    }

    .sp-toggle {
      top: 16px;
      left: 16px;
    }

    .sp-toggle button {
      padding: 8px 10px;
      font-size: 12.5px;
      white-space: nowrap;
    }

    .sp-tab-icon {
      margin-right: 5px;
      font-size: 13px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .sp-orb,
    .sp-bubble,
    .sp-trail,
    .sp-emoji,
    .sp-note {
      animation: none;
    }
  }
</style>
