<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../tools';

  interface Props {
    active?: boolean;
    label: string;
    count?: number;
    icon?: Snippet;
    onclick?: () => void;
  }

  let { active = false, label, count, icon, onclick }: Props = $props();
</script>

<button
  type="button"
  class={cn(
    'ui:flex ui:w-full ui:cursor-pointer ui:items-center ui:gap-2.5 ui:rounded-md ui:px-2 ui:py-1.5 ui:text-left ui:text-sm',
    active ? 'ui:bg-secondary ui:text-secondary-foreground' : 'ui:text-foreground ui:hover:bg-muted/60'
  )}
  aria-pressed={active}
  {onclick}
>
  {@render icon?.()}
  <span class="ui:min-w-0 ui:flex-1 ui:truncate ui:leading-tight">{label}</span>
  {#if count !== undefined}
    <span class="ui:text-muted-foreground ui:text-xs ui:tabular-nums">{count}</span>
  {/if}
</button>
