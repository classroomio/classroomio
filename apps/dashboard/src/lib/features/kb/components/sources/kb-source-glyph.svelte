<script lang="ts">
  import { KB_SOURCE_PROVIDER_GLYPHS } from '../../utils/kb-source-utils';
  import type { KbSourceProvider } from '../../utils/types';

  interface Props {
    provider: KbSourceProvider;
    size?: 'sm' | 'md' | 'lg';
    class?: string;
  }

  let { provider, size = 'md', class: className = '' }: Props = $props();

  const sizeClass = $derived(
    size === 'sm'
      ? 'h-4 w-4 text-[9px] rounded'
      : size === 'lg'
        ? 'h-9 w-9 text-sm rounded-lg'
        : 'h-7 w-7 text-xs rounded-md'
  );
</script>

<span
  class={`ui:bg-background ui:text-foreground inline-flex shrink-0 items-center justify-center border font-semibold ${sizeClass} ${className}`}
  aria-hidden="true"
>
  {KB_SOURCE_PROVIDER_GLYPHS[provider]}
</span>
