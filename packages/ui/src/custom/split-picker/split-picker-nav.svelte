<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../tools';

  interface Props {
    label: string;
    children: Snippet;
    class?: string;
  }

  let { label, children, class: className = '' }: Props = $props();
</script>

<nav
  class={cn(
    'ui:flex ui:max-h-72 ui:min-h-0 ui:flex-col ui:gap-0.5 ui:overflow-auto ui:md:max-h-none ui:md:flex-1',
    className
  )}
  aria-label={label}
>
  {@render children()}
</nav>
