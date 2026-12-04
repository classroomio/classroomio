<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import { Button } from '@cio/ui/base/button';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';

  const HERO_IMAGES = [
    {
      src: 'https://images.unsplash.com/photo-1758685848208-e108b6af94cc?auto=format&fit=crop&w=1400&q=75',
      alt: 'A woman working on a laptop in front of a chalkboard'
    },
    {
      src: 'https://images.unsplash.com/photo-1758691737124-05c5bffe46f0?auto=format&fit=crop&w=1400&q=75',
      alt: 'A team working around a laptop in an office'
    },
    {
      src: 'https://images.unsplash.com/photo-1603201667141-5a2d4c673378?auto=format&fit=crop&w=1400&q=75',
      alt: 'People sitting in front of laptop computers'
    },
    {
      src: 'https://images.unsplash.com/photo-1603195827187-459ab02554a0?auto=format&fit=crop&w=1400&q=75',
      alt: 'Three people working on a laptop in an office'
    },
    {
      src: 'https://images.unsplash.com/photo-1521737852567-6949f3f9f2b5?auto=format&fit=crop&w=1400&q=75',
      alt: 'A team in a meeting room'
    },
    {
      src: 'https://images.unsplash.com/photo-1551434678-e076c223a692?auto=format&fit=crop&w=1400&q=75',
      alt: 'A developer at his desk'
    }
  ];

  onMount(() => loadPrototypeScripts(['/home/branded-academies.js', '/home/stories.js', '/home/flow.js']));
</script>

<PrototypeHead
  title="ClassroomIO Branded Academies"
  description="Give your learners an academy with your logo, colours, web address and sign-in. Learners only ever see your brand."
  stylesheets={['/home/branded-academies.css']}
/>

<svg width="0" height="0" style="position:absolute" aria-hidden="true">
  <symbol id="m-nw" viewBox="0 0 24 24"
    ><path d="M12 1.5l2.7 7.8L22.5 12l-7.8 2.7L12 22.5l-2.7-7.8L1.5 12l7.8-2.7z" /></symbol
  >
  <symbol id="m-fl" viewBox="0 0 24 24"><path d="M3 4h18v4H3zM3 10h12v4H3zM3 16h7v4H3z" /></symbol>
  <symbol id="m-pk" viewBox="0 0 24 24"><path d="M1.5 20L9 6.5l4.2 7.3 2.6-4.3L22.5 20z" /></symbol>
  <symbol id="m-bl" viewBox="0 0 24 24"
    ><circle cx="12" cy="6.6" r="5" /><circle cx="12" cy="17.4" r="5" /><circle cx="6.6" cy="12" r="5" /><circle
      cx="17.4"
      cy="12"
      r="5"
    /></symbol
  >
  <symbol id="m-ko" viewBox="0 0 24 24"><path d="M9 2h6v7h7v6h-7v7H9v-7H2V9h7z" /></symbol>
  <symbol id="m-lu" viewBox="0 0 24 24"><path d="M12 2a10 10 0 1 0 0 20zM12 5.5a6.5 6.5 0 0 1 0 13z" /></symbol>
</svg>

<main id="top" class="ba">
  <section class="ba-hero" id="hero" aria-labelledby="ba-title">
    <div class="ba-panel">
      <div class="ba-top">
        <h1 class="ba-title" id="ba-title">
          <span class="ln"><span>An academy that looks like you,</span></span>
          <span class="ln"
            ><span class="tone">not like us.</span><span class="ba-badge" aria-hidden="true" hidden
              ><svg viewBox="0 0 24 24"><use href="#m-nw" /></svg></span
            ></span
          >
        </h1>
        <div class="ba-side">
          <p>
            Every ClassroomIO academy wears your brand: your logo, colours, web address and sign-in. Learners only ever
            see your name.
          </p>
          <span class="ba-tag">Free to start</span>
          <div class="ba-ctas">
            <Button href="https://classroomio.com/signup" variant="default" size="lg" style="color: white;"
              >Start for free</Button
            >
            <Button href="#customise" variant="outline" size="lg"
              >See how it works <span aria-hidden="true">↓</span></Button
            >
          </div>
          <p class="ba-note">Your own domain and branding come with the paid plans.</p>
        </div>
      </div>

      <div class="ba-stage" id="stage">
        <div class="ba-image-strip" aria-label="Teams using ClassroomIO">
          <div class="ba-image-track">
            {#each [...HERO_IMAGES, ...HERO_IMAGES] as image, index}
              <figure class="ba-image-card" aria-hidden={index >= HERO_IMAGES.length}>
                <img src={image.src} alt={image.alt} loading={index < 3 ? 'eager' : 'lazy'} draggable="false" />
              </figure>
            {/each}
          </div>
        </div>

        <div class="ba-legacy" hidden aria-hidden="true">
          <span id="t-use"></span><span id="t-dom"></span><span id="t-tag"></span>
          <span id="t-use2"></span><span id="t-dom2"></span><span id="t-tag2"></span>
          <svg><use class="t-mark" href="#m-nw" /></svg>
          <canvas id="wave"></canvas>
        </div>

        <div class="st-picks" id="st-picks" hidden role="group" aria-label="Try another brand">
          <span class="st-picks-k">Try a brand</span>
          <div class="st-picks-row" id="st-picks-row"></div>
        </div>
      </div>

      <CompaniesStrip />
    </div>

    <div class="ba-cap" id="ba-cap">
      <div class="ba-cap-l">
        <span class="ba-count" id="cap-count">01 / 05</span>
        <span class="ba-use" id="cap-use">Customer education</span>
      </div>
      <div class="ba-cap-m" aria-live="polite">
        <p class="ba-cap-h"><b id="cap-name">Northwind</b> <span id="cap-domain">learn.northwind.io</span></p>
        <p class="ba-cap-t" id="cap-text"></p>
        <ul class="ba-chips" id="cap-chips"></ul>
      </div>
      <div class="ba-cap-r">
        <button class="ba-arrow" type="button" id="reel-prev" aria-label="Previous academy"
          ><svg viewBox="0 0 24 24"><path d="M15 5l-7 7 7 7" /></svg></button
        >
        <button class="ba-arrow" type="button" id="reel-next" aria-label="Next academy"
          ><svg viewBox="0 0 24 24"><path d="M9 5l7 7-7 7" /></svg></button
        >
      </div>
    </div>
  </section>

  <section class="fc-sec" id="customise" aria-label="Branded academies">
    <article class="fc" data-rv>
      <div class="fc-media" id="fc-brand" style="--acc:#0542cc">
        <img
          class="fc-bg"
          src="/home/images/team-focus-smile.jpg"
          alt="A ClassroomIO team member smiling at his laptop"
        />
        <div class="fc-g fc-acad">
          <span class="fc-mark"><svg viewBox="0 0 24 24" aria-hidden="true"><use href="#m-nw" /></svg></span>
          <p>
            <b>Northwind Academy</b><span
              ><svg viewBox="0 0 12 12" aria-hidden="true"
                ><rect x="2.5" y="5.5" width="7" height="5" rx="1.2" /><path d="M4 5.5V4a2 2 0 0 1 4 0v1.5" /></svg
              >learn.northwind.io</span
            >
          </p>
          <i class="fc-live">Live</i>
        </div>
        <div class="fc-g fc-pick">
          <span class="fc-pick-l">Brand colour</span>
          <div class="fc-sw" id="fc-sw">
            <button type="button" class="on" data-c="#0542cc" style="--c:#0542cc" aria-label="Blue"></button>
            <button type="button" data-c="#0f8a5f" style="--c:#0f8a5f" aria-label="Green"></button>
            <button type="button" data-c="#e0561b" style="--c:#e0561b" aria-label="Orange"></button>
            <button type="button" data-c="#7c3aed" style="--c:#7c3aed" aria-label="Violet"></button>
          </div>
          <code id="fc-hex">#0542CC</code>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill fc-pill-blue">Make it yours</span>
        <h3 class="fc-h">Your logo, your colours, your web address.</h3>
        <p class="fc-p">
          Upload your logo, pick your colours and connect your own domain. Learners land in an academy that looks like
          you.
        </p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Logo and colours</li>
            <li>Custom domain</li>
            <li>English and Français</li>
            <li>Sign in from your app</li>
          </ul>
        </div>
      </div>
    </article>

    <article class="fc fc-rev" id="create" data-rv>
      <div class="fc-media" id="fc-feed-card">
        <img class="fc-bg" src="/home/images/team-group.jpg" alt="The ClassroomIO team standing together outside" />
        <div class="gc-feed" id="gc-feed" aria-hidden="true">
          <div class="gc-n">
            <img src="/home/images/av-a.jpg" alt="" />
            <p><b>Amara enrolled in Onboarding 101</b><span>On learn.northwind.io</span></p>
            <em>now</em>
          </div>
          <div class="gc-n">
            <img src="/home/images/av-b.jpg" alt="" />
            <p><b>Ngozi completed Product basics</b><span>Certificate sent</span></p>
            <em>2m</em>
          </div>
          <div class="gc-n">
            <img src="/home/images/av-c.jpg" alt="" />
            <p><b>Daniel joined your academy</b><span>Signed in with your branding</span></p>
            <em>5m</em>
          </div>
          <div class="gc-n">
            <img src="/home/images/av-d.jpg" alt="" />
            <p><b>Chioma finished a quiz</b><span>Score 92%</span></p>
            <em>8m</em>
          </div>
          <div class="gc-n">
            <img src="/home/images/av-e.jpg" alt="" />
            <p><b>Tunde started Getting started</b><span>Self-paced course</span></p>
            <em>11m</em>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill fc-pill-green">Launch it</span>
        <h3 class="fc-h">A learning experience that feels like yours.</h3>
        <p class="fc-p">Every detail reflects your brand, giving learners a familiar and consistent experience.</p>
        <div class="fc-feat">
          <span class="fc-feat-l">Features:</span>
          <ul>
            <li>Your web address</li>
            <li>Your sign-in</li>
            <li>Brand colours</li>
            <li>Free to start</li>
          </ul>
        </div>
        <a class="fc-btn" href="https://classroomio.com/signup"
          ><span>Start for free</span><svg viewBox="0 0 24 24" aria-hidden="true"
            ><path d="M5 12h14M13 6l6 6-6 6" /></svg
          ></a
        >
      </div>
    </article>
  </section>

  <!-- CUSTOMER STORIES -->
  <StoryCarousel toneWord="ClassroomIO." />

  <!-- CLOSING · content flows into ClassroomIO -->
  <CtaSection />
</main>
