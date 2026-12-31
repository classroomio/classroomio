<script lang="ts">
  import Flag from '@lucide/svelte/icons/flag';
  import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
  import { loopWhileVisible } from '../in-view';

  let { shown }: { shown: boolean } = $props();

  let step = $state(0);
  const STEP_COUNT = 5;

  function settle() {
    step = 3;
  }

  function advance() {
    step = (step + 1) % STEP_COUNT;
  }

  let edited = $derived(step >= 1);
  let flying = $derived(step === 2);
  let flagged = $derived(step >= 3);
</script>

<div class="kbd" class:shown use:loopWhileVisible={{ tick: advance, settle, everyMs: 1500 }}>
  <div class="kbd-card kbd-page">
    <span class="kbd-k">Knowledge Base · Help center</span>
    <b>Refund policy</b>
    <p>
      Self-paced courses can be refunded within
      <span class="kbd-swap" class:edited>
        <s>14 days</s><ins>30 days</ins>
      </span>
      of purchase.
    </p>
    <span class="kbd-bar w90"></span>
    <span class="kbd-bar w70"></span>
    <span class="kbd-who"><img src="/home/images/av-b.jpg" alt="" />Maya edited this page</span>
  </div>

  <span class="kbd-fly" class:flying aria-hidden="true"><Flag size={13} /></span>

  <div class="kbd-card kbd-lesson" class:flagged>
    <span class="kbd-k">Course · Lesson 3</span>
    <b>Handling refunds</b>
    <div class="kbd-notice">
      <TriangleAlert size={13} />
      <span><b>"Refund policy" changed</b> after this lesson was written from it (1 block changed).</span>
    </div>
    <span class="kbd-actions"><i>Open page</i><i>Mark reviewed</i></span>
  </div>

  <span class="kbd-queue" class:flagged>Needs review <em>{flagged ? 1 : 0}</em></span>
</div>

<style>
  .kbd {
    position: relative;
    display: grid;
    grid-template-columns: 1fr 1fr;
    align-items: center;
    gap: 70px;
    width: 100%;
    max-width: 620px;
  }

  .kbd-card {
    display: flex;
    flex-direction: column;
    gap: 7px;
    padding: 16px;
    border: 1px solid rgba(255, 255, 255, 0.6);
    border-radius: 16px;
    background: rgba(255, 255, 255, 0.95);
    backdrop-filter: blur(14px);
    -webkit-backdrop-filter: blur(14px);
    box-shadow: 0 30px 60px -30px rgba(5, 10, 40, 0.55);
    font-size: 12.5px;
    opacity: 0;
    transform: translateY(24px);
    transition:
      opacity 0.8s var(--ease) 0.3s,
      transform 0.8s var(--ease) 0.3s,
      box-shadow 0.4s;
  }

  .kbd-lesson {
    transition-delay: 0.45s;
  }

  .shown .kbd-card {
    opacity: 1;
    transform: none;
  }

  .kbd-k {
    color: var(--muted);
    font-size: 11px;
  }

  .kbd-card b {
    font-size: 15px;
  }

  .kbd-card p {
    margin: 0;
    color: #3b3d44;
  }

  .kbd-swap {
    position: relative;
    display: inline-grid;
  }

  .kbd-swap s,
  .kbd-swap ins {
    grid-area: 1 / 1;
    padding: 0 3px;
    border-radius: 3px;
    text-decoration: none;
    transition:
      opacity 0.4s,
      transform 0.4s var(--ease);
  }

  .kbd-swap s {
    background: transparent;
  }

  .kbd-swap ins {
    background: #fff3c4;
    opacity: 0;
    transform: translateY(6px);
  }

  .kbd-swap.edited s {
    opacity: 0;
    transform: translateY(-6px);
  }

  .kbd-swap.edited ins {
    opacity: 1;
    transform: none;
  }

  .kbd-bar {
    display: block;
    height: 7px;
    border-radius: 99px;
    background: #eeeeec;
  }

  .kbd-bar.w90 {
    width: 90%;
  }

  .kbd-bar.w70 {
    width: 70%;
  }

  .kbd-who {
    display: flex;
    align-items: center;
    gap: 6px;
    margin-top: 4px;
    color: var(--muted);
    font-size: 11px;
  }

  .kbd-who img {
    width: 16px;
    height: 16px;
    border-radius: 50%;
    object-fit: cover;
  }

  .kbd-fly {
    position: absolute;
    left: calc(50% - 16px);
    top: 50%;
    display: grid;
    place-items: center;
    width: 32px;
    height: 32px;
    border-radius: 50%;
    background: #f0b429;
    color: #fff;
    opacity: 0;
    transform: translate(-60px, 0) scale(0.6);
    pointer-events: none;
  }

  .kbd-fly.flying {
    animation: kbd-fly 1.4s var(--ease) forwards;
  }

  @keyframes kbd-fly {
    0% {
      opacity: 0;
      transform: translate(-70px, 10px) scale(0.6);
    }
    20% {
      opacity: 1;
    }
    60% {
      opacity: 1;
      transform: translate(10px, -40px) scale(1);
    }
    100% {
      opacity: 0;
      transform: translate(70px, -10px) scale(0.6);
    }
  }

  .kbd-notice {
    display: flex;
    gap: 8px;
    max-height: 0;
    overflow: hidden;
    padding: 0 10px;
    border-radius: 10px;
    background: #fff8e1;
    color: #4a3a12;
    font-size: 11.5px;
    opacity: 0;
    transition:
      max-height 0.6s var(--ease),
      padding 0.6s var(--ease),
      opacity 0.4s;
  }

  .kbd-notice :global(svg) {
    flex: none;
    margin-top: 2px;
    color: #b7791f;
  }

  .kbd-notice b {
    font-size: inherit;
  }

  .flagged .kbd-notice {
    max-height: 120px;
    padding: 10px;
    opacity: 1;
  }

  .kbd-lesson.flagged {
    box-shadow:
      0 0 0 3px rgba(240, 180, 41, 0.6),
      0 30px 60px -30px rgba(5, 10, 40, 0.55);
  }

  .kbd-actions {
    display: flex;
    gap: 6px;
  }

  .kbd-actions i {
    padding: 4px 9px;
    border: 1px solid var(--line-2);
    border-radius: 7px;
    background: #fff;
    font-style: normal;
    font-size: 11px;
  }

  .kbd-queue {
    position: absolute;
    right: 0;
    bottom: -56px;
    display: inline-flex;
    align-items: center;
    gap: 8px;
    padding: 7px 12px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.92);
    font-size: 12.5px;
    font-weight: 500;
  }

  .kbd-queue em {
    min-width: 20px;
    padding: 0 6px;
    border-radius: 99px;
    background: var(--panel);
    font-style: normal;
    text-align: center;
    transition: background 0.3s;
  }

  .kbd-queue.flagged em {
    background: #fff3c4;
    color: #8a5a00;
  }

  @media (max-width: 640px) {
    .kbd {
      grid-template-columns: 1fr;
      gap: 28px;
    }

    .kbd-fly {
      display: none;
    }

    .kbd-queue {
      bottom: -48px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbd *,
    .kbd-card {
      animation: none !important;
      transition: none !important;
    }
  }
</style>
