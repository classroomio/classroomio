<script lang="ts">
  import { onMount } from 'svelte';

  const IMAGES = '/home/images/knowledge';
  const STEP_MS = 3600;

  const SCREENS = [
    {
      label: 'Knowledge base',
      src: 'kb-editor-policy.webp',
      alt: 'The Refund policy page in the knowledge base editor'
    },
    { label: 'Help center', src: 'kb-help-article.webp', alt: 'The same page, published on the help center' },
    { label: 'Course', src: 'kb-lesson.webp', alt: 'The same page as required reading in a lesson' }
  ];

  const SLOTS = ['is-front', 'is-right', 'is-left'];

  let active = $state(0);

  function slotOf(index: number) {
    return SLOTS[(index - active + SCREENS.length) % SCREENS.length];
  }

  onMount(() => {
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;

    const timer = setInterval(() => (active = (active + 1) % SCREENS.length), STEP_MS);

    return () => clearInterval(timer);
  });
</script>

<div class="kbf">
  <div class="kbf-stage">
    {#each SCREENS as screen, index (screen.src)}
      <figure class="kbf-screen {slotOf(index)}">
        <img
          src="{IMAGES}/{screen.src}"
          alt={screen.alt}
          width="2400"
          height="1500"
          fetchpriority={index === 0 ? 'high' : 'auto'}
        />
      </figure>
    {/each}
  </div>
  <ol class="kbf-labels">
    {#each SCREENS as screen, index (screen.label)}
      <li class:is-active={index === active}>{screen.label}</li>
    {/each}
  </ol>
</div>

<style>
  .kbf {
    width: min(1320px, calc(100% - 48px));
    margin: 0 auto;
  }

  .kbf-stage {
    position: relative;
    aspect-ratio: 1320 / 560;
    perspective: 2200px;
    animation: kbf-rise 1s var(--ease) both;
  }

  .kbf-screen {
    position: absolute;
    left: 20%;
    top: 0;
    width: 60%;
    margin: 0;
    overflow: hidden;
    border-radius: 12px;
    background: #fff;
    box-shadow:
      0 0 0 1px rgb(255 255 255 / 0.16),
      0 60px 120px -40px rgb(2 6 24 / 0.8);
    transition:
      transform 1.4s cubic-bezier(0.65, 0, 0.35, 1),
      filter 1.4s cubic-bezier(0.65, 0, 0.35, 1),
      opacity 1.4s ease,
      z-index 0s linear 0.6s;
  }

  .kbf-screen img {
    display: block;
    width: 100%;
    height: auto;
  }

  .kbf-screen.is-front {
    z-index: 3;
    transform: none;
  }

  .kbf-screen.is-left,
  .kbf-screen.is-right {
    z-index: 1;
    opacity: 0.75;
    filter: blur(1px) brightness(0.85);
  }

  .kbf-screen.is-left {
    transform: translate3d(-58%, 4%, -700px) rotateY(28deg);
  }

  .kbf-screen.is-right {
    transform: translate3d(58%, 4%, -700px) rotateY(-28deg);
  }

  .kbf-labels {
    display: flex;
    justify-content: center;
    gap: 28px;
    margin: 28px 0 0;
    padding: 0;
    list-style: none;
    font:
      500 12px/1 'Geist Mono',
      monospace;
    letter-spacing: 0.08em;
    text-transform: uppercase;
  }

  .kbf-labels li {
    color: rgb(255 255 255 / 0.35);
    transition: color 0.8s ease;
  }

  .kbf-labels li.is-active {
    color: #fff;
  }

  @keyframes kbf-rise {
    from {
      opacity: 0;
      transform: translateY(48px);
    }
    to {
      opacity: 1;
      transform: none;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbf-stage {
      animation: none;
    }
  }

  @media (max-width: 900px) {
    .kbf {
      width: calc(100% - 24px);
    }

    .kbf-stage {
      aspect-ratio: 1440 / 900;
    }

    .kbf-screen {
      left: 0;
      width: 100%;
    }

    .kbf-screen.is-left,
    .kbf-screen.is-right {
      opacity: 0;
    }
  }
</style>
