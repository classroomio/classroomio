<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import type { PageData } from './$types';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import { INDUSTRY_CARDS } from '$lib/data/industries';

  let { data }: { data: PageData } = $props();

  const industry = $derived(data.industry);

  let heroIn = $state(false);
  let imageLoaded = $state(false);

  onMount(() => {
    const unloads = loadPrototypeScripts(['/home/kit.js', '/home/industry.js', '/home/stories.js', '/home/flow.js']);

    // More fun: delay hero reveal until image is ready and give a bouncy entrance
    const showHero = () => {
      requestAnimationFrame(() => {
        setTimeout(() => (heroIn = true), 120);
      });
    };

    // If image already cached, show immediately; otherwise wait for load
    const img = document.querySelector('.ih-bg') as HTMLImageElement | null;
    if (img?.complete) {
      imageLoaded = true;
      showHero();
    } else {
      // Fallback show after 900ms even if image slow
      setTimeout(showHero, 900);
    }

    return unloads;
  });

  function handleImageLoad() {
    imageLoaded = true;
    if (!heroIn) {
      requestAnimationFrame(() => setTimeout(() => (heroIn = true), 80));
    }
  }
</script>

<PrototypeHead
  title={`ClassroomIO for ${industry.title}`}
  description={industry.meta}
  stylesheets={['/home/industry.css', '/home/kit.css']}
/>

<main id="top" class="kit">
  <section class="ih-wrap" class:in={heroIn} data-hero aria-labelledby="hero-title">
    <div class="ih" class:loaded={imageLoaded}>
      <img
        class="ih-bg"
        src={industry.bg.src.startsWith('http') ? industry.bg.src : `/home/${industry.bg.src}`}
        alt={industry.bg.alt}
        style={industry.bg.objectPosition ? `object-position:${industry.bg.objectPosition}` : undefined}
        onload={handleImageLoad}
        loading="eager"
        decoding="async"
        fetchpriority="high"
      />
      <div class="ih-top">
        <div class="ih-stats k-fade" style="--d:1">
          {#each industry.stats as stat, i}
            <div style="--d:{1 + i * 0.12}"><b>{stat.value}</b><span>{stat.label}</span></div>
          {/each}
        </div>
        <p class="ih-note k-fade" style="--d:2.2">{industry.note}</p>
      </div>
      <div class="ih-bottom">
        <h1
          class="ih-title"
          id="hero-title"
          aria-label={industry.heroLines.join(' ') + ' – ClassroomIO for ' + industry.title}
        >
          {#each industry.heroLines as line, i}
            <span class="ln" style="--i:{i}"><span>{line}</span></span>
          {/each}
        </h1>
        <div class="ih-side k-fade" style="--d:3.2">
          <a class="ih-btn" href="https://cal.com/classroomio/demo"
            >Book a demo <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a
          >
          <p class="ih-rule">
            <svg viewBox="0 0 24 24" aria-hidden="true"
              ><circle cx="12" cy="12" r="9" /><path
                d="M3 12h18M12 3c2.5 2.6 3.8 5.6 3.8 9s-1.3 6.4-3.8 9c-2.5-2.6-3.8-5.6-3.8-9S9.5 5.6 12 3z"
              /></svg
            ><span>{industry.side}</span>
          </p>
        </div>
      </div>
    </div>
  </section>

  <CompaniesStrip />

  <section class="ia" aria-label="About ClassroomIO for {industry.title}">
    <div class="ia-left" data-rv>
      <span class="i-eyebrow">About</span>
      <img
        src={industry.ia.leftImg.src.startsWith('http') ? industry.ia.leftImg.src : `/home/${industry.ia.leftImg.src}`}
        alt={industry.ia.leftImg.alt}
      />
      <p>{industry.ia.leftText}</p>
    </div>
    <div class="ia-mid" data-rv style="--rv:1">
      <p class="ia-statement">{industry.ia.statement}</p>
      <div class="ia-line">
        <i></i><a class="ia-btn" href="https://cal.com/classroomio/demo"
          >Talk to us <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6" /></svg></a
        >
      </div>
    </div>
    <div class="ia-right" data-rv style="--rv:2">
      <span>{industry.ia.rightLabel}</span>
      <img
        src={industry.ia.rightImg.src.startsWith('http')
          ? industry.ia.rightImg.src
          : `/home/${industry.ia.rightImg.src}`}
        alt={industry.ia.rightImg.alt}
      />
    </div>
  </section>

  <section class="in-sec" aria-labelledby="list-title">
    <div class="in-head-row" data-rv>
      <span class="i-eyebrow">How it’s used</span>
      <h2 class="in-h" id="list-title">{@html industry.inHead.replace(' use ', '<br>use ')}</h2>
      <a class="in-arrow" href="https://cal.com/classroomio/demo" aria-label="Book a demo"
        ><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17L17 7M8 7h9v9" /></svg></a
      >
    </div>
    <div class="in-grid">
      <div class="in-media" data-rv aria-hidden="true">
        <img
          class="on"
          src="https://images.unsplash.com/photo-1603201667230-bd139210db18?auto=format&fit=crop&w=900&q=72"
          alt="Four people around a laptop"
          data-i="0"
        /><img
          src="https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=900&q=72"
          alt="A developer at his desk"
          data-i="1"
        /><img
          src="https://images.unsplash.com/photo-1521737852567-6949f3f9f2b5?auto=format&fit=crop&w=900&q=72"
          alt="A team in a meeting room"
          data-i="2"
        /><img
          src="https://images.unsplash.com/photo-1531545514256-b1400bc00f31?auto=format&fit=crop&w=900&q=72"
          alt="Four people watching a laptop screen"
          data-i="3"
        />
      </div>
      <ol class="in-list" data-numbered>
        {#each industry.rows as row, index}
          <li class="in-row" class:open={index === 0} data-i={index}>
            <button type="button" class="in-head" aria-expanded={index === 0}>
              <span class="in-num">0{index + 1}.</span><span class="in-title">{row.title}</span><i
                class="in-plus"
                aria-hidden="true"
              ></i>
            </button>
            <div class="in-body">
              <div class="in-body-in">
                <div class="in-uses">
                  <small>Uses</small>
                  <ul>
                    {#each row.uses as use}<li>{use}</li>{/each}
                  </ul>
                </div>
                <div class="in-text">
                  <p>{row.text}</p>
                  <a class="in-btn" href={row.href || 'https://cal.com/classroomio/demo'}
                    >See how it works <svg viewBox="0 0 24 24" aria-hidden="true"
                      ><path d="M5 12h14M13 6l6 6-6 6" /></svg
                    ></a
                  >
                </div>
              </div>
            </div>
          </li>
        {/each}
      </ol>
    </div>
  </section>

  <section class="ic-sec" aria-labelledby="cards-title">
    <h2 class="ic-h" id="cards-title" data-rv>Built for product teams<span>See what’s included</span></h2>
    <div class="ic-grid">
      {#each INDUSTRY_CARDS as card, index (card.title)}
        {#if card.featured}
          <a class="ic-feature" href={card.href} data-rv>
            <div class="ic-feature-copy">
              <b>{card.title}</b>
              <p>{card.text}</p>
              <span class="ic-btn light">{card.cta}</span>
            </div>
            <div class="ic-feature-img">
              <img src={card.image} alt="" />
            </div>
          </a>
        {:else}
          <a class="ic-card" href={card.href} data-rv style="--rv:{index - 1}">
            <b>{card.title}</b>
            <p>{card.text}</p>
            <span class="ic-btn">{card.cta}</span>
          </a>
        {/if}
      {/each}
    </div>
  </section>

  <StoryCarousel toneWord="ClassroomIO." />

  <CtaSection />
</main>
