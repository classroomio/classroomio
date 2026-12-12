<script lang="ts">
  import EmbedFrame from '../../org-landing-page/embed-frame.svelte';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import type { SiteBlockProps } from '../types';

  let { props }: SiteBlockProps<'embed'> = $props();

  const ctx = getSiteRenderContext();
</script>

{#if props.code?.trim()}
  <div class="ui:flex ui:w-full ui:justify-center" style:min-height={props.height + 'px'}>
    <EmbedFrame code={props.code} />
  </div>
{:else if ctx.editing}
  <BlockEmpty message={ctx.label('embedPlaceholder')} />
{/if}
