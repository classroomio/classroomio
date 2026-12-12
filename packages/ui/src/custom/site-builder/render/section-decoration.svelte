<script lang="ts">
  import type { TSiteSectionStyle } from '@cio/utils/validation/site';

  let { decoration }: { decoration: NonNullable<TSiteSectionStyle['decoration']> } = $props();

  const accent = 'var(--landing-accent)';
  const line = 'color-mix(in oklab, var(--landing-fg) 9%, transparent)';
  const fadeFromTop = 'radial-gradient(ellipse 75% 65% at 50% 0%, black 30%, transparent 75%)';

  const glowStyle = `background: radial-gradient(60% 55% at 50% 0%, color-mix(in oklab, ${accent} 38%, transparent), transparent 72%);`;
  const gridStyle = [
    `background-image: linear-gradient(to right, ${line} 1px, transparent 1px), linear-gradient(to bottom, ${line} 1px, transparent 1px);`,
    'background-size: 56px 56px;',
    `mask-image: ${fadeFromTop}; -webkit-mask-image: ${fadeFromTop};`
  ].join(' ');
  const dotsStyle = [
    `background-image: radial-gradient(color-mix(in oklab, var(--landing-fg) 18%, transparent) 1px, transparent 1.5px);`,
    'background-size: 22px 22px;',
    `mask-image: ${fadeFromTop}; -webkit-mask-image: ${fadeFromTop};`
  ].join(' ');
  const blob = (position: string, color: string, size: string) =>
    `position: absolute; ${position} width: ${size}; height: ${size}; border-radius: 9999px; background: ${color}; filter: blur(90px); opacity: 0.55;`;
</script>

<div class="ui:pointer-events-none ui:absolute ui:inset-0 ui:overflow-hidden" aria-hidden="true">
  {#if decoration === 'glow'}
    <div class="ui:absolute ui:inset-0" style={glowStyle}></div>
  {:else if decoration === 'grid'}
    <div class="ui:absolute ui:inset-0" style={gridStyle}></div>
  {:else if decoration === 'dots'}
    <div class="ui:absolute ui:inset-0" style={dotsStyle}></div>
  {:else if decoration === 'aurora'}
    <div style={blob('top: -18%; left: 8%;', accent, '42%')}></div>
    <div style={blob('top: -10%; right: 6%;', `color-mix(in oklab, ${accent} 55%, #f472b6)`, '36%')}></div>
    <div style={blob('top: 22%; left: 34%;', `color-mix(in oklab, ${accent} 45%, #22d3ee)`, '30%')}></div>
  {/if}
</div>
