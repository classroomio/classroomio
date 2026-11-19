<script lang="ts">
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';

  const ctx = getSiteRenderContext();
</script>

{#if ctx.editing}
  <BlockEmpty message={ctx.label('courseTemplatePlaceholder')} />
{/if}
