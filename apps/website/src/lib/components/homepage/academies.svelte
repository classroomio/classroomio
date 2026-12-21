<script lang="ts">
  import { onMount } from 'svelte';
  import { flip } from 'svelte/animate';
  import { fade, scale } from 'svelte/transition';
  import Lock from '@lucide/svelte/icons/lock';
  import { academies, getCourse, themeStyle } from './academies-data';

  const DWELL_MS = 5200;
  const TYPE_MS = 38;

  let activeIndex = $state(1);
  let progress = $state(0);
  let typedDomain = $state(academies[1].domain);
  let isHovered = $state(false);
  let hasFocus = $state(false);
  let prefersReducedMotion = $state(false);

  const isPaused = $derived(isHovered || hasFocus);
  const motionScale = $derived(prefersReducedMotion ? 0 : 1);
  const active = $derived(academies[activeIndex]);
  const courses = $derived(active.courseIds.map(getCourse));

  let typingTimer: number | undefined;

  function typeDomain(domain: string) {
    window.clearInterval(typingTimer);
    if (prefersReducedMotion) {
      typedDomain = domain;
      return;
    }

    let length = 0;
    typedDomain = '';
    typingTimer = window.setInterval(() => {
      length += 1;
      typedDomain = domain.slice(0, length);
      if (length >= domain.length) window.clearInterval(typingTimer);
    }, TYPE_MS);
  }

  function selectAcademy(index: number) {
    if (index === activeIndex) return;

    activeIndex = index;
    progress = 0;
    typeDomain(academies[index].domain);
  }

  onMount(() => {
    prefersReducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (prefersReducedMotion) return;

    let frame = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const elapsed = now - last;
      last = now;
      if (!isPaused) {
        progress = Math.min(1, progress + elapsed / DWELL_MS);
        if (progress >= 1) selectAcademy((activeIndex + 1) % academies.length);
      }
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);

    return () => {
      cancelAnimationFrame(frame);
      window.clearInterval(typingTimer);
    };
  });
</script>

<section class="rails rs block" aria-label="An academy for each audience, each on its own domain">
  <div class="rs-head">
    <span class="tag-sm">Multiple academies · Enterprise</span>
    <h2 class="h2 big">Your courses. <span class="tone">An academy for every audience.</span></h2>
  </div>

  <div
    class="rs-stage"
    role="presentation"
    onmouseenter={() => (isHovered = true)}
    onmouseleave={() => (isHovered = false)}
    onfocusin={() => (hasFocus = true)}
    onfocusout={() => (hasFocus = false)}
  >
    <div class="rs-domains" role="group" aria-label="Academies">
      {#each academies as academy, index (academy.id)}
        <button
          type="button"
          class="rs-domain"
          class:on={index === activeIndex}
          aria-pressed={index === activeIndex}
          onclick={() => selectAcademy(index)}
          style="--dot: {academy.theme.accent}"
        >
          <span class="rs-domain-top">
            <span class="rs-dot"></span>
            <b>{academy.kind}</b>
          </span>
          <span class="rs-domain-audience">{academy.domain}</span>
          <span class="rs-progress"
            ><span style="transform: scaleX({index === activeIndex ? (prefersReducedMotion ? 1 : progress) : 0})"
            ></span></span
          >
        </button>
      {/each}
    </div>

    <div class="rs-browser">
      <div class="rs-chrome">
        <span class="rs-lights"><i></i><i></i><i></i></span>
        <span class="rs-address">
          <Lock size={12} aria-hidden="true" />
          <span>https://</span><b>{typedDomain}</b><i class="rs-caret"></i>
        </span>
      </div>

      <div class="rs-site" style={themeStyle(active.theme)}>
        <nav class="rs-nav">
          <span class="rs-brand"><span class="rs-logo">{active.initials}</span>{active.name}</span>
          <span class="rs-links">
            {#each active.nav as link (link)}<span>{link}</span>{/each}
          </span>
          <span class="rs-me"><img src={active.faces[0]} alt="" /></span>
        </nav>

        <div class="rs-hero">
          {#key active.id}
            <div class="rs-hero-copy" in:fade={{ duration: 450 * motionScale }}>
              <span class="rs-eyebrow">{active.learners.toLocaleString('en-US')} learners</span>
              <h3>{active.headline}</h3>
              <div class="rs-hero-actions">
                <span class="rs-button">{active.cta}</span>
                <span class="rs-faces">
                  {#each active.faces as face (face)}<img src={face} alt="" />{/each}
                </span>
              </div>
            </div>
            <img class="rs-photo" src={active.photo} alt="" in:fade={{ duration: 450 * motionScale }} />
          {/key}
        </div>

        <div class="rs-row-head">
          <b>Courses</b>
          <span>{courses.length} courses</span>
        </div>
        <div class="rs-courses">
          {#each courses as course (course.id)}
            <article
              class="rs-course"
              animate:flip={{ duration: 550 * motionScale }}
              in:scale={{ duration: 380 * motionScale, start: 0.92, delay: 120 * motionScale }}
              out:fade={{ duration: 160 * motionScale }}
            >
              <img src={course.image} alt="" />
              <div>
                <b>{course.title}</b>
                <span>{course.lessons} lessons</span>
              </div>
            </article>
          {/each}
        </div>
      </div>
    </div>
  </div>
</section>

<style>
  .rs-head {
    max-width: 860px;
    margin-bottom: 48px;
  }

  .rs-domains {
    display: grid;
    grid-template-columns: repeat(3, minmax(0, 1fr));
    gap: 10px;
    margin-bottom: 14px;
  }

  .rs-domain {
    position: relative;
    display: grid;
    gap: 4px;
    padding: 16px 18px 18px;
    border: 1px solid var(--line);
    border-radius: var(--radius);
    background: #fff;
    text-align: left;
    overflow: hidden;
    transition:
      border-color 0.3s,
      box-shadow 0.3s;
  }

  .rs-domain.on {
    border-color: var(--ink);
    box-shadow: 0 10px 30px -18px rgba(14, 15, 19, 0.4);
  }

  .rs-domain-top {
    display: flex;
    align-items: center;
    gap: 10px;
    font-size: 16px;
  }

  .rs-domain-top b {
    font-weight: 500;
  }

  .rs-dot {
    width: 10px;
    height: 10px;
    border-radius: 50%;
    background: var(--dot);
    box-shadow: 0 0 0 3px color-mix(in srgb, var(--dot) 20%, transparent);
  }

  .rs-domain-audience {
    padding-left: 20px;
    font-size: 13.5px;
    color: var(--muted);
  }

  .rs-progress {
    position: absolute;
    right: 0;
    bottom: 0;
    left: 0;
    height: 3px;
    background: var(--line);
  }

  .rs-progress span {
    display: block;
    height: 100%;
    background: var(--ink);
    transform-origin: left;
  }

  .rs-browser {
    border: 1px solid var(--line-2);
    border-radius: 14px;
    overflow: hidden;
    background: #fff;
    box-shadow:
      0 40px 80px -40px rgba(14, 15, 19, 0.35),
      0 2px 6px rgba(14, 15, 19, 0.05);
  }

  .rs-chrome {
    display: flex;
    align-items: center;
    gap: 18px;
    padding: 12px 16px;
    border-bottom: 1px solid var(--line);
    background: var(--soft);
  }

  .rs-lights {
    display: flex;
    gap: 7px;
  }

  .rs-lights i {
    width: 11px;
    height: 11px;
    border-radius: 50%;
    background: #e2e2e5;
  }

  .rs-address {
    display: inline-flex;
    align-items: center;
    gap: 6px;
    flex: 1;
    max-width: 520px;
    margin: 0 auto;
    padding: 7px 14px;
    border-radius: 999px;
    background: #fff;
    border: 1px solid var(--line);
    font-size: 14px;
  }

  .rs-address :global(svg) {
    width: 12px;
    height: 12px;
    fill: none;
    stroke: var(--muted);
    stroke-width: 1.2;
  }

  .rs-address span {
    color: var(--muted);
  }

  .rs-address b {
    font-weight: 500;
  }

  .rs-caret {
    width: 1.5px;
    height: 16px;
    background: var(--ink);
    animation: rs-blink 1s steps(1) infinite;
  }

  .rs-site {
    padding: 22px 30px 30px;
    background: var(--ac-bg);
    color: var(--ac-text);
    transition:
      background-color 0.7s var(--ease),
      color 0.7s var(--ease);
  }

  .rs-nav {
    display: flex;
    align-items: center;
    gap: 28px;
    padding-bottom: 22px;
    border-bottom: 1px solid var(--ac-line);
    transition: border-color 0.7s var(--ease);
  }

  .rs-brand {
    display: inline-flex;
    align-items: center;
    gap: 10px;
    font-family: var(--ac-heading);
    font-size: 16px;
    font-weight: 600;
  }

  .rs-logo {
    display: grid;
    place-items: center;
    width: 30px;
    height: 30px;
    border-radius: var(--ac-radius);
    background: var(--ac-accent);
    font-size: 11px;
    color: var(--ac-on-accent);
    transition:
      background-color 0.7s var(--ease),
      border-radius 0.7s var(--ease);
  }

  .rs-links {
    display: flex;
    gap: 22px;
    font-size: 14px;
    color: var(--ac-muted);
  }

  .rs-me {
    margin-left: auto;
  }

  .rs-me img {
    width: 32px;
    height: 32px;
    border-radius: 50%;
    object-fit: cover;
  }

  .rs-hero {
    display: grid;
    grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
    gap: 40px;
    align-items: center;
    min-height: 260px;
    padding: 30px 0;
  }

  .rs-hero-copy,
  .rs-photo {
    grid-row: 1;
  }

  .rs-eyebrow {
    font-size: 13px;
    letter-spacing: 0.06em;
    text-transform: uppercase;
    color: var(--ac-muted);
  }

  .rs-hero h3 {
    margin: 12px 0 24px;
    font-family: var(--ac-heading);
    font-size: clamp(30px, 3.6vw, 50px);
    font-weight: 500;
    line-height: 1.04;
    letter-spacing: -0.035em;
  }

  .rs-hero-actions {
    display: flex;
    align-items: center;
    gap: 18px;
  }

  .rs-button {
    padding: 12px 20px;
    border-radius: var(--ac-button-radius);
    background: var(--ac-accent);
    font-size: 14.5px;
    font-weight: 500;
    color: var(--ac-on-accent);
  }

  .rs-faces {
    display: flex;
  }

  .rs-faces img {
    width: 30px;
    height: 30px;
    margin-left: -8px;
    border: 2px solid var(--ac-bg);
    border-radius: 50%;
    object-fit: cover;
  }

  .rs-faces img:first-child {
    margin-left: 0;
  }

  .rs-photo {
    grid-column: 2;
    width: 100%;
    height: 250px;
    border-radius: var(--ac-radius);
    object-fit: cover;
  }

  .rs-row-head {
    display: flex;
    align-items: baseline;
    gap: 12px;
    margin-bottom: 12px;
    font-family: var(--ac-heading);
  }

  .rs-row-head b {
    font-size: 17px;
    font-weight: 600;
  }

  .rs-row-head span {
    font-family: inherit;
    font-size: 13px;
    color: var(--ac-muted);
  }

  .rs-courses {
    display: grid;
    grid-template-columns: repeat(4, minmax(0, 1fr));
    gap: 12px;
    min-height: 176px;
  }

  .rs-course {
    position: relative;
    display: grid;
    align-content: start;
    gap: 10px;
    padding: 8px 8px 14px;
    border-radius: var(--ac-radius);
    background: var(--ac-surface);
    transition:
      background-color 0.7s var(--ease),
      border-radius 0.7s var(--ease);
  }

  .rs-course img {
    width: 100%;
    height: 96px;
    border-radius: calc(var(--ac-radius) * 0.7);
    object-fit: cover;
  }

  .rs-course div {
    display: grid;
    gap: 3px;
    padding: 0 6px;
  }

  .rs-course b {
    font-family: var(--ac-heading);
    font-size: 14px;
    font-weight: 600;
    line-height: 1.25;
  }

  .rs-course span {
    font-size: 12.5px;
    color: var(--ac-muted);
  }

  @keyframes rs-blink {
    50% {
      opacity: 0;
    }
  }

  @media (max-width: 960px) {
    .rs-hero {
      grid-template-columns: 1fr;
    }

    .rs-photo {
      grid-row: 2;
      grid-column: 1;
      height: 180px;
    }

    .rs-courses {
      grid-template-columns: repeat(2, minmax(0, 1fr));
    }
  }

  @media (max-width: 640px) {
    .rs-domains {
      grid-template-columns: 1fr;
    }

    .rs-site {
      padding: 16px 16px 20px;
    }

    .rs-links,
    .rs-lights {
      display: none;
    }

    .rs-course img {
      height: 72px;
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .rs-caret {
      animation: none;
    }

    .rs-site,
    .rs-logo,
    .rs-course {
      transition: none;
    }
  }
</style>
