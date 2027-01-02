<script lang="ts">
  import FileText from '@lucide/svelte/icons/file-text';
  import Search from '@lucide/svelte/icons/search';
  import { loopWhileVisible } from '../in-view';

  let { shown }: { shown: boolean } = $props();

  const BRANDS = [
    { name: 'Northwind', color: '#0542cc', initial: 'N' },
    { name: 'Fernbrook', color: '#0f8a5f', initial: 'F' },
    { name: 'Halden', color: '#e0561b', initial: 'H' },
    { name: 'Lumio', color: '#7c3aed', initial: 'L' }
  ];

  const QUERY = 'refund';
  const RESULTS = [
    {
      title: 'Refund policy',
      topic: 'Billing and refunds',
      before: 'Self-paced courses can be ',
      match: 'refunded',
      after: ' within 30 days.'
    },
    {
      title: 'Request a refund',
      topic: 'Billing and refunds',
      before: 'Open Purchases and choose Request ',
      match: 'refund',
      after: '.'
    },
    {
      title: 'Cancel a subscription',
      topic: 'Account',
      before: 'Cancelling stops renewal. No ',
      match: 'refund',
      after: ' for the current month.'
    }
  ];

  let brandIndex = $state(0);
  let typed = $state(0);
  let shownResults = $state(0);
  let holdTicks = 0;
  let brand = $derived(BRANDS[brandIndex]);

  function pickBrand(index: number) {
    brandIndex = index;
  }

  function settle() {
    typed = QUERY.length;
    shownResults = RESULTS.length;
  }

  function tick() {
    if (typed < QUERY.length) {
      typed += 1;
      return;
    }

    holdTicks += 1;
    if (shownResults < RESULTS.length) {
      if (holdTicks % 4 === 0) shownResults += 1;
      return;
    }

    if (holdTicks < 40) return;

    holdTicks = 0;
    typed = 0;
    shownResults = 0;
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
        <span>{QUERY.slice(0, typed)}<i class="kbhc-caret"></i></span>
      </div>
      <div class="kbhc-results" class:on={shownResults > 0}>
        {#each RESULTS as result, index (result.title)}
          <div class="kbhc-hit" class:on={index < shownResults}>
            <FileText size={13} />
            <p>
              <b>{result.title}<small>{result.topic}</small></b>
              <span>{result.before}<mark>{result.match}</mark>{result.after}</span>
            </p>
          </div>
        {/each}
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

  .kbhc-results {
    position: absolute;
    left: 50%;
    top: 112px;
    width: min(380px, calc(100% - 36px));
    padding: 6px;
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

  .kbhc-results.on {
    opacity: 1;
    transform: translate(-50%, 0);
  }

  .kbhc-hit {
    display: flex;
    align-items: flex-start;
    gap: 8px;
    padding: 7px 8px;
    border-radius: 8px;
    color: var(--muted);
    opacity: 0;
    transform: translateY(4px);
    transition:
      opacity 0.3s,
      transform 0.3s var(--ease);
  }

  .kbhc-hit.on {
    opacity: 1;
    transform: none;
  }

  .kbhc-hit:first-child {
    background: color-mix(in srgb, var(--brand) 7%, white);
  }

  .kbhc-hit :global(svg) {
    flex: none;
    margin-top: 2px;
    color: var(--brand);
  }

  .kbhc-hit p {
    display: flex;
    flex-direction: column;
    gap: 2px;
    min-width: 0;
    margin: 0;
  }

  .kbhc-hit b {
    display: flex;
    align-items: baseline;
    gap: 6px;
    color: var(--ink);
    font-weight: 600;
  }

  .kbhc-hit small {
    color: var(--muted);
    font-size: 10.5px;
    font-weight: 400;
  }

  .kbhc-hit span {
    overflow: hidden;
    font-size: 11.5px;
    white-space: nowrap;
    text-overflow: ellipsis;
  }

  .kbhc-hit mark {
    padding: 0 1px;
    border-radius: 3px;
    background: color-mix(in srgb, var(--brand) 18%, white);
    color: var(--ink);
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
