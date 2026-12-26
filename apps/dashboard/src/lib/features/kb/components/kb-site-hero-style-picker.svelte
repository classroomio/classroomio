<script lang="ts">
  import { KB_SITE_HERO_STYLES, type TKbSiteHeroStyle, type TKbSiteSilkPreset } from '@cio/utils/validation/kb';
  import { t } from '$lib/utils/functions/translations';
  import { kbPageCoverUrl } from '../utils/kb-page-covers';
  import { getKbSilkSwatch } from '../utils/kb-site-silk-presets';

  type Props = {
    value: TKbSiteHeroStyle;
    silkPreset: TKbSiteSilkPreset;
    themeStyle: string;
    imageId: string;
    onChange: (hero: TKbSiteHeroStyle) => void;
  };

  let { value, silkPreset, themeStyle, imageId, onChange }: Props = $props();

  const AURORA_TONE = 'oklch(from var(--landing-accent) clamp(max(0.6, calc(0.74 - c)), l, 0.78) c h)';
  const TILE_BACKGROUNDS: Record<Exclude<TKbSiteHeroStyle, 'silk'>, string> = {
    aurora: `radial-gradient(45% 70% at 15% 10%, color-mix(in oklab, ${AURORA_TONE} 80%, var(--landing-card)), transparent 70%), radial-gradient(45% 70% at 90% 15%, color-mix(in oklab, oklch(from var(--landing-accent) clamp(max(0.72, calc(0.84 - c)), calc(l + 0.1), 0.86) c calc(h + 18)) 65%, var(--landing-card)), transparent 70%), radial-gradient(50% 60% at 55% 95%, color-mix(in oklab, oklch(from var(--landing-accent) clamp(max(0.64, calc(0.78 - c)), l, 0.82) calc(c * 0.85) calc(h - 18)) 60%, var(--landing-card)), transparent 70%), color-mix(in oklab, ${AURORA_TONE} 14%, var(--landing-card))`,
    dots: 'radial-gradient(circle, color-mix(in oklab, var(--landing-accent) 55%, transparent) 1px, transparent 1.4px) 0 0 / 7px 7px, linear-gradient(color-mix(in oklab, var(--landing-accent) 7%, var(--landing-card)), var(--landing-card))',
    image: 'var(--landing-card-soft)'
  };
</script>

<div class="grid grid-cols-2 gap-2">
  {#each KB_SITE_HERO_STYLES as hero (hero)}
    {@const selected = value === hero}
    {@const onDark = hero === 'silk' || hero === 'image'}
    {@const background = hero === 'silk' ? getKbSilkSwatch(silkPreset) : TILE_BACKGROUNDS[hero]}
    <button
      type="button"
      aria-pressed={selected}
      class="ui:border-border ui:hover:bg-muted flex flex-col gap-1.5 rounded-md border p-1.5 text-left text-sm"
      class:ui:border-primary={selected}
      class:ui:ring-1={selected}
      class:ui:ring-primary={selected}
      onclick={() => onChange(hero)}
    >
      <span
        class="relative flex h-14 flex-col items-center justify-center gap-1 overflow-hidden rounded border border-black/5"
        style="{themeStyle}; background: {background}"
        aria-hidden="true"
      >
        {#if hero === 'image'}
          <img src={kbPageCoverUrl(imageId, 320)} alt="" class="absolute inset-0 size-full object-cover" />
          <span class="absolute inset-0 bg-black/40"></span>
        {/if}
        <span class="relative h-1.5 w-10 rounded-full {onDark ? 'bg-white' : 'bg-[var(--landing-fg)]'}"></span>
        <span class="relative h-2.5 w-16 rounded-full bg-[var(--landing-card)] ring-1 ring-black/5"></span>
      </span>
      <span class="truncate px-1 pb-0.5">{$t(`kb.appearance.home.hero_${hero}`)}</span>
    </button>
  {/each}
</div>
