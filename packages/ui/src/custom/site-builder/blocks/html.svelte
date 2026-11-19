<script lang="ts">
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props }: SiteBlockProps<'html'> = $props();

  const ctx = getSiteRenderContext();

  const src = $derived(ctx.htmlEmbedSrc(id));
</script>

{#if src}
  <iframe
    {src}
    title="Custom HTML"
    sandbox="allow-scripts allow-forms allow-popups"
    loading="lazy"
    referrerpolicy="no-referrer"
    class="ui:block ui:w-full ui:border-0"
    style:height={props.height + 'px'}
  ></iframe>
{:else if ctx.editing}
  <BlockEmpty message={ctx.label('htmlPlaceholder')} />
{/if}
