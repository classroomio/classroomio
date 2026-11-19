<script lang="ts">
  import { cn } from '../../../tools';
  import SiteButton from '../primitives/site-button.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'button-group'> = $props();

  const justify = $derived(
    props.align === 'center' ? 'ui:justify-center' : props.align === 'right' ? 'ui:justify-end' : 'ui:justify-start'
  );
</script>

{#if (props.items ?? []).length > 0}
  <div class={cn('ui:flex ui:flex-wrap ui:items-center ui:gap-3', justify)}>
    {#each props.items as button (button.id)}
      <SiteButton {button} />
    {/each}
  </div>
{/if}
