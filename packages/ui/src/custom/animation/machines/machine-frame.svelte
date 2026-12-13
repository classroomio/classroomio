<script lang="ts">
  import type { Snippet } from 'svelte';
  import { cn } from '../../../tools';

  interface Props {
    viewBox: string;
    label?: string;
    stillAt?: number;
    class?: string;
    children: Snippet;
  }

  let { viewBox, label, stillAt = 6, class: className, children }: Props = $props();

  let svg: SVGSVGElement | undefined = $state();

  $effect(() => {
    if (!svg) return;

    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncPlayback = () => {
      if (!svg) return;

      if (reducedMotion.matches) {
        svg.setCurrentTime(stillAt);
        svg.pauseAnimations();

        return;
      }

      svg.unpauseAnimations();
    };

    syncPlayback();
    reducedMotion.addEventListener('change', syncPlayback);

    return () => reducedMotion.removeEventListener('change', syncPlayback);
  });
</script>

<svg
  bind:this={svg}
  xmlns="http://www.w3.org/2000/svg"
  {viewBox}
  role={label ? 'img' : undefined}
  aria-label={label}
  aria-hidden={label ? undefined : 'true'}
  class={cn('machine ui:pointer-events-none ui:block ui:h-full ui:w-full', className)}
>
  {@render children()}
</svg>
