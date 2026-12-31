<script lang="ts">
  import Check from '@lucide/svelte/icons/check';
  import Lock from '@lucide/svelte/icons/lock';
  import { loopWhileVisible } from '../in-view';

  let { shown }: { shown: boolean } = $props();

  const PHASES = ['idle', 'reading', 'done'] as const;

  let phase = $state<(typeof PHASES)[number]>('idle');
  let progress = $state(0);
  let ticks = 0;

  function tick() {
    ticks += 1;
    if (phase === 'idle' && ticks >= 2) {
      phase = 'reading';
      progress = 0;
      ticks = 0;
      return;
    }

    if (phase === 'reading') {
      progress = Math.min(100, progress + 25);
      if (progress === 100) {
        phase = 'done';
        ticks = 0;
      }
      return;
    }

    if (phase === 'done' && ticks >= 4) {
      phase = 'idle';
      ticks = 0;
    }
  }

  function settle() {
    phase = 'done';
    progress = 100;
  }

  function openReader() {
    phase = 'reading';
    progress = 0;
    ticks = 0;
  }
</script>

<div class="kbr" class:shown use:loopWhileVisible={{ tick, settle, everyMs: 700 }}>
  <div class="kbr-lesson">
    <span class="kbr-top">Customer success academy <em>Lesson 3 of 12</em></span>
    <div class="kbr-video"><i></i></div>
    <b class="kbr-title">Handling refunds</b>

    <span class="kbr-label">Go deeper <em>1 required</em></span>
    <div class="kbr-item">
      <span aria-hidden="true">💳</span>
      <p><b>Refund policy</b><small>3 min read · Verified</small></p>
      {#if phase === 'done'}
        <em class="kbr-read"><Check size={12} />Read</em>
      {:else}
        <button type="button" class="kbr-open" onclick={openReader}>Read</button>
      {/if}
    </div>
    <div class="kbr-item">
      <span aria-hidden="true">🧭</span>
      <p><b>Escalation SOP</b><small>2 min read</small></p>
      <em class="kbr-opt">Optional</em>
    </div>

    <div class="kbr-gate" class:open={phase === 'done'}>
      {#if phase === 'done'}
        <span class="kbr-complete"><Check size={14} />Complete lesson</span>
      {:else}
        <span class="kbr-locked"><Lock size={13} />Read Refund policy to complete this lesson</span>
      {/if}
    </div>
  </div>

  <div class="kbr-sheet" class:open={phase === 'reading'} aria-hidden={phase !== 'reading'}>
    <span class="kbr-sheet-k">Required for this lesson</span>
    <b>Refund policy</b>
    <span class="kbr-sheet-why">Why read this: the lesson assumes you know the 30-day rule.</span>
    <span class="kbr-bar w90"></span>
    <span class="kbr-bar w80"></span>
    <span class="kbr-bar w70"></span>
    <span class="kbr-bar w90"></span>
    <span class="kbr-bar w60"></span>
    <div class="kbr-progress">
      <span>{progress}% · reach the end to count as read</span>
      <div><i style="transform:scaleX({progress / 100})"></i></div>
    </div>
  </div>
</div>

<style>
  .kbr {
    position: relative;
    width: 100%;
    max-width: 420px;
    opacity: 0;
    transform: translateY(24px);
    transition:
      opacity 0.9s var(--ease) 0.3s,
      transform 0.9s var(--ease) 0.3s;
  }

  .shown.kbr {
    opacity: 1;
    transform: none;
  }

  .kbr-lesson {
    padding: 14px;
    border: 1px solid rgba(255, 255, 255, 0.6);
    border-radius: 18px;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 30px 60px -30px rgba(5, 10, 40, 0.55);
    font-size: 12.5px;
  }

  .kbr-top {
    display: flex;
    justify-content: space-between;
    color: var(--muted);
    font-size: 11px;
  }

  .kbr-top em {
    font-style: normal;
  }

  .kbr-video {
    position: relative;
    height: 130px;
    margin: 10px 0 12px;
    border-radius: 12px;
    background: url('/home/images/team-trio.jpg') center 35% / cover;
  }

  .kbr-video i {
    position: absolute;
    left: 50%;
    top: 50%;
    width: 38px;
    height: 38px;
    border-radius: 50%;
    background: #fff;
    transform: translate(-50%, -50%);
  }

  .kbr-video i::after {
    content: '';
    position: absolute;
    left: 15px;
    top: 12px;
    border-left: 11px solid var(--blue);
    border-top: 7px solid transparent;
    border-bottom: 7px solid transparent;
  }

  .kbr-title {
    display: block;
    font-size: 17px;
  }

  .kbr-label {
    display: flex;
    align-items: center;
    gap: 8px;
    margin: 14px 0 8px;
    color: var(--muted);
    font-size: 11px;
    font-weight: 500;
    letter-spacing: 0.04em;
    text-transform: uppercase;
  }

  .kbr-label em {
    padding: 1px 7px;
    border-radius: 99px;
    background: #fdecea;
    color: #c2362b;
    font-style: normal;
    letter-spacing: 0;
    text-transform: none;
  }

  .kbr-item {
    display: flex;
    align-items: center;
    gap: 10px;
    margin-top: 6px;
    padding: 9px 10px;
    border: 1px solid var(--line);
    border-radius: 12px;
    background: #fff;
  }

  .kbr-item > span {
    font-size: 18px;
  }

  .kbr-item p {
    display: flex;
    flex: 1;
    flex-direction: column;
    margin: 0;
  }

  .kbr-item small {
    color: var(--muted);
    font-size: 11px;
  }

  .kbr-open {
    height: 26px;
    padding: 0 12px;
    border: 0;
    border-radius: 7px;
    background: var(--blue);
    color: #fff;
    font: inherit;
    font-size: 11.5px;
    font-weight: 500;
    cursor: pointer;
  }

  .kbr-read {
    display: inline-flex;
    align-items: center;
    gap: 4px;
    padding: 3px 8px;
    border-radius: 99px;
    background: #e3f6ec;
    color: #0f7a4f;
    font-style: normal;
    font-size: 11px;
    font-weight: 500;
    animation: kbr-pop 0.5s var(--spring, ease-out);
  }

  .kbr-opt {
    color: var(--muted);
    font-style: normal;
    font-size: 11px;
  }

  .kbr-gate {
    display: flex;
    justify-content: center;
    margin-top: 12px;
    padding: 10px;
    border-radius: 10px;
    background: var(--panel);
    color: var(--muted);
    font-size: 12px;
    transition: background 0.4s;
  }

  .kbr-gate.open {
    background: var(--blue);
    color: #fff;
  }

  .kbr-locked,
  .kbr-complete {
    display: inline-flex;
    align-items: center;
    gap: 6px;
  }

  .kbr-complete {
    font-weight: 500;
    animation: kbr-pop 0.5s ease-out;
  }

  @keyframes kbr-pop {
    from {
      transform: scale(0.85);
      opacity: 0;
    }
  }

  .kbr-sheet {
    position: absolute;
    top: 18px;
    right: -40px;
    bottom: 18px;
    width: 78%;
    display: flex;
    flex-direction: column;
    gap: 8px;
    padding: 18px;
    border-radius: 16px;
    background: #fff;
    box-shadow: 0 40px 80px -30px rgba(5, 10, 40, 0.6);
    font-size: 12.5px;
    opacity: 0;
    transform: translateX(30px);
    pointer-events: none;
    transition:
      opacity 0.5s var(--ease),
      transform 0.5s var(--ease);
  }

  .kbr-sheet.open {
    opacity: 1;
    transform: none;
  }

  .kbr-sheet-k {
    color: #c2362b;
    font-size: 11px;
    font-weight: 500;
  }

  .kbr-sheet b {
    font-size: 18px;
  }

  .kbr-sheet-why {
    padding: 8px 10px;
    border-radius: 8px;
    background: var(--blue-t);
    color: var(--blue);
  }

  .kbr-bar {
    display: block;
    height: 7px;
    border-radius: 99px;
    background: #eeeeec;
  }

  .kbr-bar.w90 {
    width: 90%;
  }

  .kbr-bar.w80 {
    width: 80%;
  }

  .kbr-bar.w70 {
    width: 70%;
  }

  .kbr-bar.w60 {
    width: 60%;
  }

  .kbr-progress {
    margin-top: auto;
    color: var(--muted);
    font-size: 11px;
  }

  .kbr-progress div {
    height: 5px;
    margin-top: 6px;
    overflow: hidden;
    border-radius: 99px;
    background: #eeeeec;
  }

  .kbr-progress i {
    display: block;
    height: 100%;
    background: var(--blue);
    transform-origin: left;
    transition: transform 0.6s var(--ease);
  }

  @media (max-width: 640px) {
    .kbr-sheet {
      right: -8px;
      width: 86%;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbr,
    .kbr * {
      animation: none !important;
      transition: none !important;
    }
  }
</style>
