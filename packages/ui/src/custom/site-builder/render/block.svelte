<script lang="ts">
  import type { Component as SvelteComponent } from 'svelte';
  import type { TSiteBlock } from '@cio/utils/validation/site';
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import { SITE_BLOCK_COMPONENTS } from '../registry';
  import { revealOnScroll } from './animate';
  import NodeFrame from './node-frame.svelte';
  import { backgroundClasses, hiddenClasses, paddingClasses, widthClasses } from './section-style';

  let { block }: { block: TSiteBlock } = $props();

  const ctx = getSiteRenderContext();

  const entry = $derived(SITE_BLOCK_COMPONENTS[block.type]);
  const Component = $derived(
    entry?.component as unknown as SvelteComponent<{ id: string; props: unknown; variant?: string }> | undefined
  );
  const style = $derived(block.style);
  const needsWrapper = $derived(Boolean(block.anchor || block.hidden || style));
  const wrapperClass = $derived(
    cn(
      hiddenClasses(block.hidden),
      style?.background ? backgroundClasses(style.background) : '',
      style?.paddingY ? paddingClasses(style.paddingY) : '',
      style?.width ? widthClasses(style.width) : ''
    )
  );
</script>

{#snippet content()}
  {#if Component}
    <Component id={block.id} props={block.props} variant={block.variant} />
  {/if}
{/snippet}

<NodeFrame id={block.id} kind="block" type={block.type}>
  {#if needsWrapper}
    <div id={block.anchor} class={wrapperClass} use:revealOnScroll={ctx.editing ? undefined : style?.animation}>
      {@render content()}
    </div>
  {:else}
    {@render content()}
  {/if}
</NodeFrame>
