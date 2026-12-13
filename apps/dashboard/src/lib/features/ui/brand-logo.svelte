<script lang="ts">
  import { cn } from '@cio/ui/tools';

  const DEFAULT_LOGO_URL = '/logo-192.png';

  interface Props {
    src?: string | null;
    alt: string;
    class?: string;
  }

  let { src, alt, class: className }: Props = $props();

  let failedSrc = $state('');
  const logoSrc = $derived(src && src !== failedSrc ? src : DEFAULT_LOGO_URL);

  function handleError() {
    if (logoSrc === DEFAULT_LOGO_URL) return;

    failedSrc = logoSrc;
  }
</script>

<img
  src={logoSrc}
  {alt}
  class={cn('aspect-square size-8 shrink-0 rounded-full object-cover', className)}
  onerror={handleError}
/>
