<script lang="ts">
  import Search from '@lucide/svelte/icons/search';
  import Sparkles from '@lucide/svelte/icons/sparkles';
  import { loopWhileVisible } from '../in-view';

  let { shown }: { shown: boolean } = $props();

  const BRANDS = [
    { name: 'Northwind', color: '#0542cc', initial: 'N' },
    { name: 'Fernbrook', color: '#0f8a5f', initial: 'F' },
    { name: 'Halden', color: '#e0561b', initial: 'H' },
    { name: 'Lumio', color: '#7c3aed', initial: 'L' }
  ];

  const QUESTION = 'How do I get a refund?';
  const ANSWER_WORDS =
    'Ask within 30 days of buying a course, if you have completed less than 30% of it. Open Account, then Purchases, and choose Request refund.'.split(
      ' '
    );

  let brandIndex = $state(0);
  let typed = $state(0);
  let words = $state(0);
  let holdTicks = 0;
  let brand = $derived(BRANDS[brandIndex]);

  function pickBrand(index: number) {
    brandIndex = index;
  }

  function settle() {
    typed = QUESTION.length;
    words = ANSWER_WORDS.length;
  }

  function tick() {
    if (typed < QUESTION.length) {
      typed = Math.min(QUESTION.length, typed + 2);
      return;
    }

    if (words < ANSWER_WORDS.length) {
      words = Math.min(ANSWER_WORDS.length, words + 2);
      return;
    }

    holdTicks += 1;
    if (holdTicks < 30) return;

    holdTicks = 0;
    typed = 0;
    words = 0;
    brandIndex = (brandIndex + 1) % BRANDS.length;
  }
</script>

<div class="kbhc" class:shown style="--brand:{brand.color}" use:loopWhileVisible={{ tick, settle, everyMs: 90 }}>
  <div class="kbhc-win">
    <div class="kbhc-top">
      <span class="kbhc-brand"><i>{brand.initial}</i>{brand.name}<small>Help center</small></span>
      <span class="kbhc-login">Log in</span>
    </div>
    <div class="kbhc-hero">
      <b>How can we help?</b>
      <div class="kbhc-search">
        <Search size={14} />
        <span>{QUESTION.slice(0, typed)}<i class="kbhc-caret"></i></span>
      </div>
      <div class="kbhc-answer" class:on={words > 0}>
        <span class="kbhc-q"><Sparkles size={12} />Ask AI</span>
        <p>{ANSWER_WORDS.slice(0, words).join(' ')}</p>
        <span class="kbhc-src" class:on={words === ANSWER_WORDS.length}><sup>1</sup>Refund policy</span>
      </div>
    </div>
    <div class="kbhc-cats">
      <span><em>💳</em>Billing and refunds</span>
      <span><em>🏅</em>Certificates</span>
      <span><em>🚀</em>Getting started</span>
    </div>
  </div>

  <div class="kbhc-swatches" role="group" aria-label="Try a brand colour">
    {#each BRANDS as item, index}
      <button
        type="button"
        class:on={index === brandIndex}
        style="--c:{item.color}"
        aria-label="Use the {item.name} colour"
        onclick={() => pickBrand(index)}
      ></button>
    {/each}
  </div>
</div>

<style>
  .kbhc {
    position: relative;
    width: 100%;
    max-width: 560px;
    opacity: 0;
    transform: translateY(24px);
    transition:
      opacity 0.9s var(--ease) 0.3s,
      transform 0.9s var(--ease) 0.3s;
  }

  .shown.kbhc {
    opacity: 1;
    transform: none;
  }

  .kbhc-win {
    overflow: hidden;
    border-radius: 16px;
    background: #fff;
    box-shadow: 0 40px 80px -30px rgba(5, 10, 40, 0.6);
    font-size: 12.5px;
  }

  .kbhc-top {
    display: flex;
    align-items: center;
    justify-content: space-between;
    height: 46px;
    padding: 0 18px;
    border-bottom: 1px solid var(--line);
  }

  .kbhc-brand {
    display: inline-flex;
    align-items: center;
    gap: 8px;
    font-weight: 600;
  }

  .kbhc-brand i {
    display: grid;
    place-items: center;
    width: 22px;
    height: 22px;
    border-radius: 6px;
    background: var(--brand);
    color: #fff;
    font-style: normal;
    font-size: 11px;
    transition: background 0.5s;
  }

  .kbhc-brand small {
    padding-left: 8px;
    border-left: 1px solid var(--line-2);
    color: var(--muted);
    font-weight: 400;
  }

  .kbhc-login {
    padding: 5px 12px;
    border-radius: 7px;
    background: var(--brand);
    color: #fff;
    transition: background 0.5s;
  }

  .kbhc-hero {
    position: relative;
    padding: 28px 18px 84px;
    background:
      radial-gradient(60% 120% at 15% 0%, color-mix(in srgb, var(--brand) 22%, white) 0%, transparent 65%),
      radial-gradient(50% 120% at 100% 100%, color-mix(in srgb, var(--brand) 12%, white) 0%, transparent 65%), #f8f8fb;
    text-align: center;
    transition: background 0.6s;
  }

  .kbhc-hero > b {
    display: block;
    margin-bottom: 14px;
    font-size: 24px;
    letter-spacing: -0.03em;
  }

  .kbhc-search {
    display: flex;
    align-items: center;
    gap: 8px;
    max-width: 380px;
    height: 38px;
    margin: 0 auto;
    padding: 0 14px;
    border: 2px solid color-mix(in srgb, var(--brand) 35%, white);
    border-radius: 99px;
    background: #fff;
    text-align: left;
  }

  .kbhc-caret {
    display: inline-block;
    width: 1.5px;
    height: 14px;
    margin-left: 1px;
    vertical-align: -2px;
    background: var(--ink);
    animation: kbhc-blink 1s steps(1) infinite;
  }

  @keyframes kbhc-blink {
    50% {
      opacity: 0;
    }
  }

  .kbhc-answer {
    position: absolute;
    left: 50%;
    top: 112px;
    width: min(380px, calc(100% - 36px));
    padding: 12px 14px;
    border: 1px solid var(--line-2);
    border-radius: 12px;
    background: #fff;
    box-shadow: 0 18px 40px -24px rgba(5, 10, 40, 0.35);
    text-align: left;
    opacity: 0;
    transform: translate(-50%, 6px);
    transition:
      opacity 0.3s,
      transform 0.3s var(--ease);
  }

  .kbhc-answer.on {
    opacity: 1;
    transform: translate(-50%, 0);
  }

  .kbhc-q {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    color: var(--brand);
    font-size: 11.5px;
    font-weight: 500;
  }

  .kbhc-answer p {
    min-height: 54px;
    margin: 6px 0 8px;
  }

  .kbhc-src {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    padding: 4px 8px;
    border-radius: 7px;
    background: var(--panel);
    font-size: 11.5px;
    opacity: 0;
    transition: opacity 0.3s;
  }

  .kbhc-src.on {
    opacity: 1;
  }

  .kbhc-src sup {
    display: inline-grid;
    place-items: center;
    min-width: 15px;
    height: 15px;
    border: 1px solid var(--line-2);
    border-radius: 4px;
    background: #fff;
    font-size: 9.5px;
  }

  .kbhc-cats {
    display: grid;
    grid-template-columns: repeat(3, 1fr);
    gap: 10px;
    padding: 64px 18px 18px;
  }

  .kbhc-cats span {
    display: flex;
    flex-direction: column;
    gap: 4px;
    padding: 12px;
    border: 1px solid var(--line);
    border-top: 3px solid var(--brand);
    border-radius: 10px;
    font-weight: 500;
    transition: border-color 0.5s;
  }

  .kbhc-cats em {
    font-style: normal;
    font-size: 18px;
  }

  .kbhc-swatches {
    position: absolute;
    left: 50%;
    bottom: -60px;
    display: flex;
    gap: 8px;
    padding: 8px 10px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.92);
    transform: translateX(-50%);
  }

  .kbhc-swatches button {
    width: 22px;
    height: 22px;
    border: 0;
    border-radius: 50%;
    background: var(--c);
    cursor: pointer;
    transition: transform 0.2s;
  }

  .kbhc-swatches button.on {
    box-shadow:
      0 0 0 2px #fff,
      0 0 0 4px var(--c);
  }

  .kbhc-swatches button:hover {
    transform: scale(1.12);
  }

  @media (max-width: 640px) {
    .kbhc-cats {
      grid-template-columns: 1fr 1fr;
    }

    .kbhc-cats span:nth-child(3) {
      display: none;
    }

    .kbhc-swatches {
      bottom: -52px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbhc,
    .kbhc * {
      animation: none !important;
      transition: none !important;
    }
  }
</style>
