<script lang="ts">
  import { KB_SITE_SILK_PRESETS, type TKbSiteSilkPreset } from '@cio/utils/validation/kb';
  import { t } from '$lib/utils/functions/translations';
  import { getKbSilkSwatch } from '../utils/kb-site-silk-presets';

  type Props = {
    value: TKbSiteSilkPreset;
    themeStyle: string;
    onChange: (preset: TKbSiteSilkPreset) => void;
  };

  let { value, themeStyle, onChange }: Props = $props();
</script>

<div class="grid grid-cols-3 gap-2">
  {#each KB_SITE_SILK_PRESETS as preset (preset)}
    {@const selected = value === preset}
    <button
      type="button"
      aria-pressed={selected}
      class="ui:border-border ui:hover:bg-muted flex flex-col gap-1.5 rounded-md border p-1.5 text-left text-sm"
      class:ui:border-primary={selected}
      class:ui:ring-1={selected}
      class:ui:ring-primary={selected}
      onclick={() => onChange(preset)}
    >
      <span
        class="h-9 rounded border border-black/5"
        style="{themeStyle}; background: {getKbSilkSwatch(preset)}"
        aria-hidden="true"
      ></span>
      <span class="truncate px-1 pb-0.5 text-xs">{$t(`kb.appearance.home.silk_${preset}`)}</span>
    </button>
  {/each}
</div>
