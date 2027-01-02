<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../tools';

  interface Props {
    sidebar: Snippet;
    children: Snippet;
    class?: string;
  }

  let { sidebar, children, class: className = '' }: Props = $props();
</script>

<div
  class={cn(
    'ui:flex ui:h-full ui:min-h-[360px] ui:w-full ui:min-w-0 ui:flex-col ui:overflow-hidden ui:rounded-xl ui:border ui:border-dashed ui:bg-background ui:md:flex-row',
    className
  )}
>
  <div
    class="ui:flex ui:min-h-0 ui:w-full ui:shrink-0 ui:flex-col ui:gap-2 ui:border-b ui:border-border ui:p-3 ui:md:w-56 ui:md:border-r ui:md:border-b-0"
  >
    {@render sidebar()}
  </div>

  <div class="ui:flex ui:min-h-0 ui:min-w-0 ui:flex-1 ui:flex-col">
    {@render children()}
  </div>
</div>
