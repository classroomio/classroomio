<script lang="ts">
  import { loopWhileVisible } from '../in-view';

  let { shown }: { shown: boolean } = $props();

  const STEPS = [
    { notion: 'Contact: billing team', classroomio: 'Contact: help desk', changed: 'notion' },
    { notion: 'Contact: billing team', classroomio: 'Contact: billing team', changed: 'classroomio' },
    { notion: 'Contact: help desk', classroomio: 'Contact: billing team', changed: 'notion' },
    { notion: 'Contact: help desk', classroomio: 'Contact: help desk', changed: 'classroomio' }
  ] as const;

  let step = $state(0);
  let current = $derived(STEPS[step]);

  function settle() {
    step = 1;
  }

  function advance() {
    step = (step + 1) % STEPS.length;
  }
</script>

<div class="kbs" class:shown use:loopWhileVisible={{ tick: advance, settle, everyMs: 1900 }}>
  <div class="kbs-card" class:hot={current.changed === 'notion'}>
    <span class="kbs-src"><img src="/home/images/tools/notion.svg" alt="" />Notion</span>
    <b>Refund policy</b>
    <span class="kbs-line">Refunds within 30 days</span>
    {#key current.notion}<span class="kbs-line kbs-edit">{current.notion}</span>{/key}
    <span class="kbs-bar"></span>
  </div>

  <div class="kbs-wire" aria-hidden="true">
    <svg viewBox="0 0 120 40" preserveAspectRatio="none">
      <path d="M2 30 C40 2 80 2 118 30" />
    </svg>
    <i class="kbs-pulse"></i>
    <span class="kbs-label">Syncs one way</span>
  </div>

  <div class="kbs-card" class:hot={current.changed === 'classroomio'}>
    <span class="kbs-src"><img src="/home/images/logo.svg" alt="" />ClassroomIO · Knowledge Base</span>
    <b>Refund policy</b>
    <span class="kbs-line">Refunds within 30 days</span>
    {#key current.classroomio}<span class="kbs-line kbs-edit">{current.classroomio}</span>{/key}
    <span class="kbs-readonly">Read-only<span class="kbs-open">Edit in Notion ↗</span></span>
  </div>

  <span class="kbs-chip"><img src="/home/images/tools/confluence.svg" alt="" />Confluence works the same way</span>
</div>

<style>
  .kbs {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 110px 1fr;
    align-items: center;
    width: 100%;
    max-width: 640px;
  }

  .kbs-card {
    display: flex;
    flex-direction: column;
    gap: 6px;
    padding: 14px;
    border: 1px solid rgba(255, 255, 255, 0.6);
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.94);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 30px 60px -30px rgba(5, 10, 40, 0.55);
    font-size: 12.5px;
    opacity: 0;
    transform: translateY(20px) rotate(-2deg);
    transition:
      opacity 0.8s var(--ease) 0.3s,
      transform 0.8s var(--ease) 0.3s,
      box-shadow 0.4s;
  }

  .kbs-card:last-of-type {
    transform: translateY(20px) rotate(2deg);
    transition-delay: 0.45s;
  }

  .shown .kbs-card {
    opacity: 1;
    transform: none;
  }

  .kbs-card.hot {
    box-shadow:
      0 0 0 3px rgba(143, 176, 255, 0.7),
      0 30px 60px -30px rgba(5, 10, 40, 0.55);
  }

  .kbs-src {
    display: flex;
    align-items: center;
    gap: 6px;
    color: var(--muted);
    font-size: 11px;
  }

  .kbs-src img {
    width: 16px;
    height: 16px;
    object-fit: contain;
  }

  .kbs-card b {
    font-size: 16px;
  }

  .kbs-line {
    color: #3b3d44;
  }

  .kbs-edit {
    padding: 3px 6px;
    margin: 0 -6px;
    border-radius: 6px;
    animation: kbs-edit 1.6s var(--ease);
  }

  .hot .kbs-edit {
    background: #fff3c4;
  }

  @keyframes kbs-edit {
    from {
      clip-path: inset(0 100% 0 0);
    }
    to {
      clip-path: inset(0 0 0 0);
    }
  }

  .kbs-bar {
    height: 7px;
    width: 70%;
    border-radius: 99px;
    background: #eeeeec;
  }

  .kbs-wire {
    position: relative;
    height: 60px;
  }

  .kbs-wire svg {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 40px;
    overflow: visible;
  }

  .kbs-wire path {
    fill: none;
    stroke: rgba(255, 255, 255, 0.8);
    stroke-width: 2;
    stroke-dasharray: 4 5;
    vector-effect: non-scaling-stroke;
  }

  .kbs-pulse {
    position: absolute;
    top: 6px;
    width: 12px;
    height: 12px;
    border-radius: 50%;
    background: #fff;
    box-shadow: 0 0 0 6px rgba(143, 176, 255, 0.45);
    offset-path: path('M2 24 C40 -4 80 -4 118 24');
    animation: kbs-pulse 1.9s var(--ease) infinite;
  }

  @keyframes kbs-pulse {
    from {
      offset-distance: 0%;
    }
    to {
      offset-distance: 100%;
    }
  }

  .kbs-readonly {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 8px;
    margin-top: 2px;
    color: var(--muted);
    font-size: 11px;
  }

  .kbs-open {
    padding: 3px 8px;
    border: 1px solid #e4e4e1;
    border-radius: 6px;
    color: #1d1e22;
    font-weight: 500;
  }

  .kbs-label {
    position: absolute;
    left: 50%;
    bottom: -14px;
    padding: 4px 10px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.18);
    color: #fff;
    font-size: 11.5px;
    font-weight: 500;
    white-space: nowrap;
    transform: translateX(-50%);
    backdrop-filter: blur(6px);
  }

  .kbs-chip {
    position: absolute;
    left: 50%;
    bottom: -76px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 8px 14px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.92);
    font-size: 12.5px;
    font-weight: 500;
    white-space: nowrap;
    transform: translateX(-50%);
  }

  .kbs-chip img {
    width: 16px;
    height: 16px;
  }

  @media (max-width: 640px) {
    .kbs {
      grid-template-columns: 1fr;
      gap: 0;
    }

    .kbs-wire {
      height: 70px;
    }

    .kbs-wire svg,
    .kbs-pulse {
      display: none;
    }

    .kbs-wire::before {
      content: '';
      position: absolute;
      left: 50%;
      top: 8px;
      bottom: 8px;
      border-left: 2px dashed rgba(255, 255, 255, 0.8);
    }

    .kbs-label {
      top: 50%;
      bottom: auto;
      transform: translate(-50%, -50%);
      background: rgba(14, 15, 19, 0.5);
    }

    .kbs-chip {
      bottom: -56px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbs-pulse,
    .kbs-edit {
      animation: none;
    }
  }
</style>
