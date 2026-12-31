<script lang="ts">
  import type { Snippet } from 'svelte';
  import { inView } from '../in-view';

  let {
    tag,
    sub,
    points = [],
    photo,
    photoPosition = '50% 50%',
    reverse = false,
    title,
    children
  }: {
    tag: string;
    sub: string;
    points?: string[];
    photo: string;
    photoPosition?: string;
    reverse?: boolean;
    title: Snippet;
    children: Snippet<[boolean]>;
  } = $props();

  let shown = $state(false);
</script>

<section class="rails kbm block" class:reverse class:shown use:inView={() => (shown = true)}>
  <div class="kbm-copy">
    <span class="tag-sm">{tag}</span>
    <h2 class="h2 kbm-title">{@render title()}</h2>
    <p class="kbm-sub">{sub}</p>
    {#if points.length}
      <ul class="kbm-points">
        {#each points as point, index}
          <li style="--i:{index}">{point}</li>
        {/each}
      </ul>
    {/if}
  </div>
  <div class="kbm-media">
    <img class="kbm-photo" src={photo} alt="" loading="lazy" decoding="async" style="object-position:{photoPosition}" />
    <div class="kbm-shade"></div>
    <div class="kbm-stage">{@render children(shown)}</div>
  </div>
</section>

<style>
  .kbm {
    display: grid;
    grid-template-columns: minmax(0, 0.8fr) minmax(0, 1.2fr);
    align-items: center;
    gap: 56px;
  }

  .kbm.reverse {
    grid-template-columns: minmax(0, 1.2fr) minmax(0, 0.8fr);
  }

  .kbm.reverse .kbm-copy {
    order: 2;
  }

  .kbm-copy {
    opacity: 0;
    transform: translateY(24px);
    transition:
      opacity 0.9s var(--ease),
      transform 0.9s var(--ease);
  }

  .shown .kbm-copy {
    opacity: 1;
    transform: none;
  }

  .kbm-title {
    margin: 20px 0 0;
    font-size: clamp(32px, 3.8vw, 50px);
  }

  .kbm-sub {
    max-width: 40ch;
    margin: 18px 0 0;
    color: var(--muted);
    font-size: 17px;
  }

  .kbm-points {
    display: flex;
    flex-wrap: wrap;
    gap: 8px;
    margin: 26px 0 0;
    padding: 0;
    list-style: none;
  }

  .kbm-points li {
    padding: 7px 12px;
    border: 1px solid var(--line-2);
    border-radius: 99px;
    background: #fff;
    font-size: 13.5px;
    opacity: 0;
    transform: translateY(8px);
    transition:
      opacity 0.6s var(--ease),
      transform 0.6s var(--ease);
    transition-delay: calc(0.35s + var(--i) * 0.08s);
  }

  .shown .kbm-points li {
    opacity: 1;
    transform: none;
  }

  .kbm-media {
    position: relative;
    min-height: 520px;
    overflow: hidden;
    border-radius: 24px;
    isolation: isolate;
    clip-path: inset(6% 4% 6% 4% round 24px);
    transition: clip-path 1.2s var(--ease);
  }

  .shown .kbm-media {
    clip-path: inset(0 round 24px);
  }

  .kbm-photo {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    object-fit: cover;
    z-index: -2;
    transform: scale(1.12);
    transition: transform 1.8s var(--ease);
  }

  .shown .kbm-photo {
    transform: scale(1.02);
  }

  .kbm-shade {
    position: absolute;
    inset: 0;
    z-index: -1;
    background:
      radial-gradient(120% 90% at 50% 50%, rgba(8, 14, 40, 0.15), rgba(8, 14, 40, 0.55)),
      linear-gradient(0deg, rgba(8, 14, 40, 0.25), rgba(8, 14, 40, 0));
    backdrop-filter: blur(2px);
  }

  .kbm-stage {
    position: absolute;
    inset: 0;
    display: flex;
    align-items: center;
    justify-content: center;
    padding: 32px;
  }

  @media (max-width: 960px) {
    .kbm,
    .kbm.reverse {
      grid-template-columns: 1fr;
      gap: 36px;
    }

    .kbm.reverse .kbm-copy {
      order: 0;
    }
  }

  @media (max-width: 640px) {
    .kbm {
      padding: 72px 16px;
    }

    .kbm-media {
      min-height: 440px;
      border-radius: 18px;
    }

    .kbm-stage {
      padding: 16px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbm *,
    .kbm *::before,
    .kbm *::after {
      transition: none !important;
    }

    .kbm-media {
      clip-path: none;
    }
  }
</style>
