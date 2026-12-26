<script lang="ts">
  import { onMount } from 'svelte';
  import type { TKbSiteSilkPreset } from '@cio/utils/validation/kb';
  import { getKbSilkShaderColors } from '../../utils/kb-site-silk-presets';
  import {
    createKbHeroDots,
    createKbHeroSilk,
    type KbHeroRenderer,
    type KbSiteAnimatedHero
  } from '../../utils/kb-site-hero-canvas';

  type Props = {
    hero: KbSiteAnimatedHero;
    silkPreset: TKbSiteSilkPreset;
    accentKey: string;
  };

  let { hero, silkPreset, accentKey }: Props = $props();

  let canvas = $state<HTMLCanvasElement | null>(null);
  let probe = $state<HTMLSpanElement | null>(null);
  let accent = $state<[number, number, number] | null>(null);
  let darkKey = $state('');
  let auroraPaused = $state(false);

  onMount(() => {
    const root = document.documentElement;
    const observer = new MutationObserver(() => (darkKey = root.className));
    observer.observe(root, { attributes: true, attributeFilter: ['class'] });
    darkKey = root.className;

    return () => observer.disconnect();
  });

  $effect(() => {
    void accentKey;
    void darkKey;
    if (!probe) return;

    accent = readKbHeroAccent(probe);
  });

  $effect(() => {
    if (hero === 'aurora' || !canvas || !accent) return;

    const renderer: KbHeroRenderer | null =
      hero === 'dots'
        ? createKbHeroDots(canvas, accent)
        : createKbHeroSilk(canvas, getKbSilkShaderColors(silkPreset, accent));
    if (!renderer) return;

    return runKbHeroLoop(canvas, renderer);
  });

  function readKbHeroAccent(element: HTMLElement): [number, number, number] | null {
    const color = getComputedStyle(element).color;
    const context = Object.assign(document.createElement('canvas'), { width: 1, height: 1 }).getContext('2d', {
      willReadFrequently: true
    });
    if (!context) return null;

    context.fillStyle = color;
    context.fillRect(0, 0, 1, 1);
    const [red, green, blue] = context.getImageData(0, 0, 1, 1).data;

    return [red, green, blue];
  }

  function runKbHeroLoop(element: HTMLCanvasElement, renderer: KbHeroRenderer) {
    const motionQuery = matchMedia('(prefers-reduced-motion: reduce)');
    let frame = 0;
    let visible = false;

    const loop = (time: number) => {
      renderer.draw(time / 1000);
      if (visible && !motionQuery.matches) frame = requestAnimationFrame(loop);
    };
    const restart = () => {
      cancelAnimationFrame(frame);
      if (visible) frame = requestAnimationFrame(loop);
    };
    const watcher = new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      restart();
    });
    watcher.observe(element);
    motionQuery.addEventListener('change', restart);
    renderer.draw(0);

    return () => {
      visible = false;
      cancelAnimationFrame(frame);
      watcher.disconnect();
      motionQuery.removeEventListener('change', restart);
      renderer.destroy();
    };
  }

  function pauseWhenHidden(element: HTMLElement) {
    const watcher = new IntersectionObserver(([entry]) => (auroraPaused = !entry.isIntersecting));
    watcher.observe(element);

    return {
      destroy: () => watcher.disconnect()
    };
  }
</script>

<span bind:this={probe} class="hidden text-[var(--landing-accent)]" aria-hidden="true"></span>

{#if hero === 'aurora'}
  <div
    use:pauseWhenHidden
    class="kb-aurora pointer-events-none absolute inset-0 -z-10 overflow-hidden"
    class:kb-aurora-paused={auroraPaused}
    aria-hidden="true"
  >
    <i></i><i></i><i></i>
  </div>
{:else}
  {#key `${hero}:${silkPreset}:${accent?.join(',')}`}
    <canvas bind:this={canvas} class="pointer-events-none absolute inset-0 -z-10 block size-full" aria-hidden="true"
    ></canvas>
  {/key}
{/if}

<style>
  .kb-aurora {
    background: color-mix(in oklab, var(--landing-accent) 9%, var(--landing-card));
    background: color-mix(
      in oklab,
      oklch(from var(--landing-accent) clamp(max(0.6, calc(0.74 - c)), l, 0.78) c h) 14%,
      var(--landing-card)
    );
    mask-image: linear-gradient(#000 60%, transparent);
  }

  .kb-aurora i {
    position: absolute;
    border-radius: 50%;
    filter: blur(80px);
    will-change: transform;
  }

  .kb-aurora i:nth-child(1) {
    width: 58%;
    height: 95%;
    left: -10%;
    top: -35%;
    background: color-mix(in oklab, var(--landing-accent) 45%, var(--landing-card));
    background: color-mix(
      in oklab,
      oklch(from var(--landing-accent) clamp(max(0.6, calc(0.74 - c)), l, 0.78) c h) 80%,
      var(--landing-card)
    );
  }

  .kb-aurora i:nth-child(2) {
    width: 50%;
    height: 90%;
    right: -8%;
    top: -25%;
    background: color-mix(in oklab, var(--landing-accent) 35%, var(--landing-card));
    background: color-mix(
      in oklab,
      oklch(from var(--landing-accent) clamp(max(0.72, calc(0.84 - c)), calc(l + 0.1), 0.86) c calc(h + 18)) 65%,
      var(--landing-card)
    );
  }

  .kb-aurora i:nth-child(3) {
    width: 55%;
    height: 80%;
    left: 25%;
    top: 45%;
    background: color-mix(in oklab, var(--landing-accent) 30%, var(--landing-card));
    background: color-mix(
      in oklab,
      oklch(from var(--landing-accent) clamp(max(0.64, calc(0.78 - c)), l, 0.82) calc(c * 0.85) calc(h - 18)) 60%,
      var(--landing-card)
    );
  }

  .kb-aurora.kb-aurora-paused i:nth-child(n) {
    animation-play-state: paused;
  }

  :global(.dark) .kb-aurora i {
    opacity: 0.5;
  }

  @keyframes kb-drift-a {
    to {
      transform: translate(38%, 30%) scale(1.2);
    }
  }

  @keyframes kb-drift-b {
    to {
      transform: translate(-42%, 25%) scale(0.9);
    }
  }

  @keyframes kb-drift-c {
    from {
      transform: translate(-25%, 0) scale(0.9);
    }
    to {
      transform: translate(30%, -35%) scale(1.25);
    }
  }

  @media (prefers-reduced-motion: no-preference) {
    .kb-aurora i:nth-child(1) {
      animation: kb-drift-a 16s ease-in-out infinite alternate;
    }

    .kb-aurora i:nth-child(2) {
      animation: kb-drift-b 20s ease-in-out infinite alternate;
    }

    .kb-aurora i:nth-child(3) {
      animation: kb-drift-c 18s ease-in-out infinite alternate;
    }
  }
</style>
