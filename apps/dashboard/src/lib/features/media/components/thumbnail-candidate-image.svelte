<script lang="ts">
  import { ImageRetry } from '@cio/ui/hooks/image-retry.svelte';
  import { Skeleton } from '@cio/ui/base/skeleton';

  interface Props {
    src: string;
    alt: string;
  }

  let { src, alt }: Props = $props();

  let loadedSrc = $state('');

  const retry = new ImageRetry(() => src);
  const isLoading = $derived(loadedSrc !== src && !retry.exhausted);

  function handleLoad() {
    loadedSrc = src;
    retry.handleLoad();
  }
</script>

{#key retry.reloadKey}
  <img
    {src}
    {alt}
    class={`h-full w-full object-cover ${isLoading || retry.exhausted ? 'opacity-0' : ''}`}
    onload={handleLoad}
    onerror={retry.handleError}
  />
{/key}
{#if isLoading}
  <Skeleton class="absolute inset-0 h-full w-full" />
{/if}
