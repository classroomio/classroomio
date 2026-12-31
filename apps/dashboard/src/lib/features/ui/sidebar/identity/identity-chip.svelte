<script lang="ts">
  import type { Snippet } from 'svelte';

  interface Props {
    x: number;
    y: number;
    rotate?: number;
    delay?: number;
    children: Snippet;
  }

  let { x, y, rotate = 0, delay = 0, children }: Props = $props();
</script>

<span
  class="identity-particle ui:bg-background ui:border-border ui:text-foreground flex h-[22px] w-max items-center gap-[3px] rounded-[7px] border px-1.5 text-[11px] font-semibold whitespace-nowrap shadow-[0_3px_8px_-2px_rgba(0,0,0,0.18)]"
  style:--tx={`${x}px`}
  style:--ty={`${y}px`}
  style:--rotate={`${rotate}deg`}
  style:--delay={`${delay}s`}
>
  {@render children()}
</span>
