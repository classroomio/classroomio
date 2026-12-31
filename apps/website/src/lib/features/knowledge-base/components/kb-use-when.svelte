<script lang="ts">
  import { KB_USE_WHEN } from '../content';
  import { inView } from '../in-view';

  let activeIndex = $state(0);
  let shown = $state(false);
</script>

<section class="rails kbw block" class:shown aria-labelledby="kbw-title" use:inView={() => (shown = true)}>
  <div class="kbw-head">
    <span class="tag-sm">When to use it</span>
    <h2 class="h2 big" id="kbw-title">Made for teams that <span class="tone">document and teach.</span></h2>
  </div>

  <div class="kbw-cols">
    {#each KB_USE_WHEN as item, index (item.title)}
      <button
        type="button"
        class="kbw-col"
        class:on={index === activeIndex}
        style="--i:{index}"
        aria-expanded={index === activeIndex}
        onclick={() => (activeIndex = index)}
        onmouseenter={() => (activeIndex = index)}
        onfocus={() => (activeIndex = index)}
      >
        <img class="kbw-photo" src={item.photo} alt="" loading="lazy" decoding="async" />
        <span class="kbw-num">0{index + 1}</span>
        <span class="kbw-vert">{item.title}</span>
        <span class="kbw-open">
          <span class="kbw-name">{item.title}</span>
          <span class="kbw-pitch">{item.pitch}</span>
          <span class="kbw-tags">
            {#each item.tags as tag}<span>{tag}</span>{/each}
          </span>
        </span>
      </button>
    {/each}
  </div>
</section>

<style>
  .kbw-head {
    margin-bottom: 48px;
  }

  .kbw-head .h2 {
    margin: 20px 0 0;
    max-width: 18ch;
  }

  .kbw-cols {
    display: flex;
    gap: 10px;
    height: 460px;
  }

  .kbw-col {
    position: relative;
    flex: 1 1 0;
    min-width: 0;
    overflow: hidden;
    padding: 0;
    border: 0;
    border-radius: 18px;
    background: var(--dark);
    color: #fff;
    font: inherit;
    text-align: left;
    cursor: pointer;
    isolation: isolate;
    opacity: 0;
    transform: translateY(30px);
    transition:
      flex-grow 0.7s var(--ease),
      opacity 0.8s var(--ease),
      transform 0.8s var(--ease);
    transition-delay: 0s, calc(var(--i) * 0.08s), calc(var(--i) * 0.08s);
  }

  .shown .kbw-col {
    opacity: 1;
    transform: none;
  }

  .kbw-col.on {
    flex-grow: 4;
  }

  .kbw-photo {
    position: absolute;
    inset: 0;
    width: 100%;
    height: 100%;
    max-width: none;
    object-fit: cover;
    z-index: -2;
    filter: saturate(0.6) brightness(0.6);
    transform: scale(1.08);
    transition:
      filter 0.7s var(--ease),
      transform 1.2s var(--ease);
  }

  .kbw-col.on .kbw-photo {
    filter: none;
    transform: scale(1);
  }

  .kbw-col::after {
    content: '';
    position: absolute;
    inset: 0;
    z-index: -1;
    background: linear-gradient(0deg, rgba(5, 15, 60, 0.85), rgba(5, 15, 60, 0.1) 65%);
  }

  .kbw-num {
    position: absolute;
    top: 20px;
    left: 20px;
    font:
      500 13px/1 'Geist Mono',
      monospace;
    opacity: 0.85;
  }

  .kbw-vert {
    position: absolute;
    left: 20px;
    bottom: 22px;
    width: 380px;
    font-size: 17px;
    font-weight: 500;
    transform: rotate(-90deg) translateY(100%);
    transform-origin: 0 100%;
    white-space: nowrap;
    transition: opacity 0.3s;
  }

  .kbw-col.on .kbw-vert {
    opacity: 0;
  }

  .kbw-open {
    position: absolute;
    left: 28px;
    right: 28px;
    bottom: 28px;
    display: flex;
    flex-direction: column;
    gap: 12px;
    max-width: 460px;
    opacity: 0;
    transform: translateY(16px);
    transition:
      opacity 0.4s,
      transform 0.6s var(--ease);
  }

  .kbw-col.on .kbw-open {
    opacity: 1;
    transform: none;
    transition-delay: 0.25s;
  }

  .kbw-name {
    font-size: clamp(24px, 2.4vw, 32px);
    font-weight: 500;
    line-height: 1.1;
    letter-spacing: -0.03em;
  }

  .kbw-pitch {
    color: rgba(255, 255, 255, 0.85);
    font-size: 15.5px;
  }

  .kbw-tags {
    display: flex;
    flex-wrap: wrap;
    gap: 6px;
  }

  .kbw-tags span {
    padding: 5px 10px;
    border-radius: 99px;
    background: rgba(255, 255, 255, 0.16);
    font-size: 12.5px;
    backdrop-filter: blur(6px);
  }

  @media (max-width: 860px) {
    .kbw-cols {
      flex-direction: column;
      height: auto;
    }

    .kbw-col {
      flex: none;
      height: 84px;
      transition-property: height, opacity, transform;
    }

    .kbw-col.on {
      height: 340px;
    }

    .kbw-vert {
      left: 64px;
      right: 20px;
      bottom: auto;
      top: 50%;
      width: auto;
      font-size: 15px;
      line-height: 1.25;
      white-space: normal;
      transform: translateY(-50%);
    }

    .kbw-num {
      top: 50%;
      transform: translateY(-50%);
    }

    .kbw-col.on .kbw-num {
      top: 20px;
      transform: none;
    }
  }

  @media (max-width: 640px) {
    .kbw {
      padding: 72px 16px;
    }

    .kbw-open {
      left: 20px;
      right: 20px;
      bottom: 20px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .kbw-col,
    .kbw-col * {
      transition: none !important;
    }

    .kbw-col {
      opacity: 1;
      transform: none;
    }
  }
</style>
