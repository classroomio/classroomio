<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import LockIcon from '@lucide/svelte/icons/lock';
  import PaletteIcon from '@lucide/svelte/icons/palette';
  import { t } from '$lib/utils/functions/translations';
  import { Badge } from '@cio/ui/base/badge';

  interface Props {
    name: string;
    themeStyle: string;
    selected: boolean;
    locked: boolean;
    isCustom?: boolean;
    onselect: () => void;
  }

  let { name, themeStyle, selected, locked, isCustom = false, onselect }: Props = $props();
</script>

<button
  type="button"
  aria-pressed={selected}
  onclick={onselect}
  class={[
    'flex min-w-0 flex-col gap-1.5 rounded-lg border p-1.5 text-left transition',
    selected ? 'ui:border-primary ui:ring-primary/30 ring-2' : 'ui:border-border ui:hover:border-input'
  ]}
>
  <div
    class="relative flex aspect-[4/3] flex-col gap-1.5 overflow-hidden rounded-md border p-2"
    style="{themeStyle}; background: var(--landing-bg); border-color: var(--landing-border);"
    aria-hidden="true"
  >
    <div class="flex items-center gap-1">
      <span class="size-1.5 rounded-full" style="background: var(--landing-accent);"></span>
      <span class="h-1 w-4 rounded-full" style="background: var(--landing-fg-muted); opacity: 0.5;"></span>
      <span class="h-1 w-4 rounded-full" style="background: var(--landing-fg-muted); opacity: 0.5;"></span>
    </div>
    <div class="flex flex-col gap-1 pt-1">
      <span class="h-1.5 w-4/5 rounded-full" style="background: var(--landing-fg);"></span>
      <span class="h-1.5 w-3/5 rounded-full" style="background: var(--landing-fg);"></span>
    </div>
    <div class="flex gap-1">
      <span
        class="h-2.5 w-7"
        style="background: var(--landing-button-primary-bg); border-radius: min(var(--landing-radius-pill), 6px);"
      ></span>
      <span
        class="h-2.5 w-5 border"
        style="border-color: var(--landing-border); border-radius: min(var(--landing-radius-pill), 6px);"
      ></span>
    </div>
    <div class="mt-auto grid grid-cols-3 gap-1">
      {#each [0, 1, 2] as index (index)}
        <span
          class="h-4 border"
          style="background: var(--landing-card); border-color: var(--landing-border); border-radius: min(var(--landing-radius-card), 5px);"
        ></span>
      {/each}
    </div>

    {#if isCustom}
      <span
        class="ui:bg-background/80 ui:text-foreground absolute top-1 right-1 flex size-5 items-center justify-center rounded-full"
      >
        <PaletteIcon size={12} />
      </span>
    {/if}
  </div>

  <span class="flex min-w-0 items-center justify-between gap-1 px-0.5">
    <span class="truncate text-xs font-medium">{name}</span>

    {#if locked}
      <Badge variant="secondary" class="shrink-0">
        <LockIcon />
        {$t('site.theme.pro_badge')}
      </Badge>
    {:else if selected}
      <CheckIcon size={14} class="ui:text-primary shrink-0" />
    {/if}
  </span>
</button>
