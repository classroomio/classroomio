<script lang="ts">
  import '$lib/features/alternatives/alternatives.css';
  import { onMount } from 'svelte';
  import { CtaButton } from '$lib/components/ui';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import StoryCarousel from '$lib/components/homepage/story-carousel.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import {
    CARDS,
    CHECKED,
    COMPETITORS,
    SHARED,
    PRICING_URLS,
    getRelatedSlugs
  } from '$lib/features/alternatives/content';
  import { heroStage } from '$lib/features/alternatives/visuals/hero-stage';
  import { icon, markWord } from '$lib/features/alternatives/visuals/ui';
  import type { CompetitorSlug } from '$lib/features/alternatives/types';
  import FaqSection from '$lib/components/homepage/faq-section.svelte';

  let { data } = $props();

  const page = $derived(data.page);
  const competitor = $derived(data.competitor);
  const slug = $derived(data.slug as CompetitorSlug);
  const relatedSlugs = $derived(getRelatedSlugs(slug));
  const priceCard = $derived(CARDS[slug]);
  const pricingUrl = $derived(PRICING_URLS[slug]);
  const checked = CHECKED;

  const CAPTION = 'Illustrative mockup with sample data. Not a product screenshot.';

  const MOVE_ICONS = [
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M9 7V3m6 4V3M7 11h10v3a5 5 0 0 1-10 0v-3zM12 19v2"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M5 5h14a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1h-8l-4 3v-3H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1z"/></svg>',
    '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v11M7 10l5 5 5-5M5 20h14"/></svg>'
  ];

  function jsonLdScript(value: unknown): string {
    return `<script type="application/ld+json">${JSON.stringify(value)}<` + `/script>`;
  }

  const jsonLd = $derived({
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    mainEntity: SHARED.faq.map(([question, answer]) => ({
      '@type': 'Question',
      name: question,
      acceptedAnswer: { '@type': 'Answer', text: answer }
    }))
  });

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/stories.js', '/home/flow.js']));
</script>

<svelte:head>
  {@html jsonLdScript(jsonLd)}
</svelte:head>

<PrototypeHead title={page.seo.title} description={page.seo.meta} stylesheets={['/home/kit.css']} />

<div class="alternative-page pt-18">
  <div class="hero-wrap">
    <section class="hero" aria-labelledby="hero-title">
      <div class="hero-grid">
        <div class="hero-copy">
          <span class="eyebrow">Exploring alternatives to {competitor.name}</span>
          <h1 id="hero-title">{@html markWord(page.headline, page.mark)}</h1>
          <p class="lead">{page.sub}</p>
          <div class="hero-cta">
            <CtaButton
              href={page.cta.primary[1]}
              variant="primary"
              size="lg"
              arrow
              class="h-[52px] rounded-[10px] px-6 font-bold !text-white hover:!text-white"
            >
              {page.cta.primary[0]}
            </CtaButton>
            <CtaButton
              href={page.cta.secondary[1]}
              variant="secondary"
              size="lg"
              class="h-[52px] rounded-[10px] border-[var(--sand-deep)] bg-transparent px-6 text-base hover:bg-[var(--sand)] hover:brightness-100"
            >
              {page.cta.secondary[0]}
            </CtaButton>
          </div>
          <ul class="chips">
            {#each page.chips as chip}
              <li>{@html icon('check')}{chip}</li>
            {/each}
          </ul>
        </div>
        <div class="hero-viz">
          {@html heroStage(page.hero)}
          <p class="cap">{CAPTION}</p>
        </div>
      </div>
    </section>
  </div>
</div>

<main id="top" class="kit">
  <CompaniesStrip />

  <section class="pcap" id="pick" aria-labelledby="pick-title">
    <div class="pcap-head" data-rv>
      <h2 class="h2" id="pick-title">Which one <span class="tone">should you pick?</span></h2>
      <p class="sub">{page.pick.lead}</p>
    </div>
    <div class="pcap-grid alt-two">
      <article class="pcap-card" data-rv>
        <h3>{page.pick.them.title}</h3>
        <ul class="alt-check">
          {#each page.pick.them.points as point}
            <li>{point}</li>
          {/each}
        </ul>
      </article>
      <article class="pcap-card" data-rv>
        <h3>{page.pick.us.title}</h3>
        <ul class="alt-check">
          {#each page.pick.us.points as point}
            <li>{point}</li>
          {/each}
        </ul>
      </article>
    </div>
  </section>

  <section class="pcap alt-roomy" id="why" aria-labelledby="why-title">
    <div class="pcap-head" data-rv>
      <h2 class="h2" id="why-title">Why teams move <span class="tone">to ClassroomIO</span></h2>
      <p class="sub">{SHARED.move.sub}</p>
    </div>
    <div class="pcap-grid">
      {#each SHARED.move.items as [title, text], index}
        <article class="pcap-card" data-rv style="--d:{index}">
          <i class="pcap-ic">{@html MOVE_ICONS[index]}</i>
          <h3>{title}</h3>
          <p>{text}</p>
        </article>
      {/each}
    </div>
  </section>

  <section class="fc-sec" id="classroomio" aria-label="The short version">
    <article class="fc" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img
          class="fc-bg"
          src="https://images.unsplash.com/photo-1758873269013-d914addd5d3b?auto=format&fit=crop&w=1600&q=72"
          alt="A man presenting ideas on a whiteboard to colleagues"
        />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Course outline</b><span>Draft</span></div>
          <div class="g-list" data-tick>
            <div class="g-li done"><i class="tick"></i><span>Welcome</span><em class="blue">Lesson</em></div>
            <div class="g-li"><i class="tick"></i><span>Set up your account</span><em class="blue">Lesson</em></div>
            <div class="g-li"><i class="tick"></i><span>Check your knowledge</span><em class="blue">Quiz</em></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill">{page.intro?.eyebrow ?? SHARED.intro.eyebrow ?? 'Customer education, made simple'}</span>
        <h3 class="fc-h">{page.intro?.title ?? SHARED.intro.title}</h3>
        <ol class="alt-steps">
          {#each page.intro?.steps ?? SHARED.intro.steps as [title, text], index}
            <li>
              <span>0{index + 1}</span>
              <div><b>{title}</b>{text}</div>
            </li>
          {/each}
        </ol>
      </div>
    </article>
  </section>

  <section class="kg-sec" id="features" aria-labelledby="feat-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">{SHARED.features.eyebrow ?? 'Built for adoption'}</span>
        <h2 class="h2" id="feat-title">
          {@html SHARED.features.title.replace(/Part (.+)$/, 'Part <span class="tone">$1</span>')}
        </h2>
      </div>
      <p>{SHARED.features.lead}</p>
    </div>
    <div class="kg">
      <article class="kg-card alt-wide" data-rv style="--rv:0">
        <div class="kg-ill" aria-hidden="true">
          <div class="il-cohort">
            <div class="row" style="--i:0">
              <img src="/home/images/av-a.jpg" alt="" /><span>Amara · Getting started</span><i
                class="bar"
                style="--w:92"
              ></i>
            </div>
            <div class="row" style="--i:1">
              <img src="/home/images/av-b.jpg" alt="" /><span>Ngozi · Admin basics</span><i class="bar" style="--w:54"
              ></i>
            </div>
            <div class="row" style="--i:2">
              <img src="/home/images/av-c.jpg" alt="" /><span>Daniel · Live session</span><i class="bar" style="--w:100"
              ></i>
            </div>
            <div class="row" style="--i:3">
              <img src="/home/images/av-d.jpg" alt="" /><span>Chioma · Reporting 101</span><i class="bar" style="--w:28"
              ></i>
            </div>
          </div>
        </div>
        <div class="kg-txt">
          <h3>Learning paths, cohorts and live sessions</h3>
          <p>
            Guide customers through courses in a set order, run them together as a cohort, and add live sessions where a
            conversation helps.
          </p>
        </div>
      </article>
      <article class="kg-card" data-rv style="--rv:1">
        <div class="kg-ill" aria-hidden="true">
          <div class="il-prompt">
            <p data-type="Create a 5-lesson course for new admins from our setup guide."></p>
            <div><span>AI assistant ⌄</span><b>▸ Generate</b></div>
          </div>
        </div>
        <div class="kg-txt">
          <h3>Let AI draft your courses for you</h3>
          <p>
            Turn a simple idea into structured course outlines and lesson drafts with AI. Spend less time creating from
            scratch and more time refining content that helps your customers learn.
          </p>
        </div>
      </article>
      <article class="kg-card" data-rv style="--rv:2">
        <div class="kg-ill" aria-hidden="true">
          <div class="il-pricing">
            <div class="pp-stack">
              <div class="pp on">
                <b>$39</b><small>a month · 200 learners</small>
                <ul>
                  <li>Custom branding and certificates</li>
                  <li>2 admin seats</li>
                  <li>Unlimited courses</li>
                </ul>
              </div>
              <div class="pp">
                <b>$99</b><small>a month · 1,000 learners</small>
                <ul>
                  <li>Your own domain with SSL</li>
                  <li>REST API, webhooks and Zapier</li>
                  <li>Verifiable certificates</li>
                </ul>
              </div>
              <div class="pp">
                <b>$299</b><small>a month · 5,000 learners</small>
                <ul>
                  <li>15 admin seats</li>
                  <li>Sandbox environment</li>
                  <li>Native CRM integration</li>
                </ul>
              </div>
              <div class="pp">
                <b>Custom</b><small>Above 5,000 learners</small>
                <ul>
                  <li>SSO (OIDC) and SCIM</li>
                  <li>Audit logs and an SLA</li>
                  <li>Annual contract</li>
                </ul>
              </div>
            </div>
            <div class="il-chips" data-cycle="1700">
              <span class="on">Starter</span><span>Growth</span><span>Scale</span><span>Enterprise</span>
            </div>
          </div>
        </div>
        <div class="kg-txt">
          <h3>Four plans, priced by learners</h3>
          <p>
            Starter is $39 a month for 200 monthly active learners. Growth adds your own domain and the API. Scale and
            Enterprise are for larger programmes.
          </p>
        </div>
      </article>
      <article class="kg-card" data-rv style="--rv:3">
        <div class="kg-ill il-rings" aria-hidden="true">
          <div class="il-cert">
            <small>Certificate</small><b>Northwind Expert</b>
            <p>Awarded to Ngozi Eze</p>
            <i></i>
          </div>
        </div>
        <div class="kg-txt">
          <h3>Certificates for customers who finish</h3>
          <p>Design one certificate and issue it when a learner completes a course.</p>
        </div>
      </article>
      <article class="kg-card" data-rv style="--rv:4">
        <div class="kg-ill" aria-hidden="true">
          <div class="il-apps">
            <span class="il-app"
              ><img src="/home/images/tools/zapier.svg" alt="" /><span class="il-app brand"
                ><img src="/home/images/logo.svg" alt="" /></span
              ></span
            >
          </div>
        </div>
        <div class="kg-txt">
          <h3>Learner data in your own tools</h3>
          <p>
            Webhooks, Zapier and the public API send learner events to your systems, so your team can use them where it
            already works.
          </p>
        </div>
      </article>
    </div>
  </section>

  <section class="fc-sec" id="product" aria-label={page.showcase.eyebrow}>
    <article class="fc fc-rev" data-rv>
      <div class="fc-media" style="--op:50% 40%">
        <img
          class="fc-bg"
          src="https://images.unsplash.com/photo-1603195827187-459ab02554a0?auto=format&fit=crop&w=1600&q=72"
          alt="Three people working on a laptop in an office"
        />
        <div class="g g-bot g-solid">
          <div class="g-head"><b>Getting started</b><span>Completion by lesson</span></div>
          <div class="g-list" data-tick>
            <div class="g-li done"><i class="tick"></i><span>Lesson 1</span><em class="blue">96%</em></div>
            <div class="g-li"><i class="tick"></i><span>Lesson 2</span><em class="blue">81%</em></div>
            <div class="g-li"><i class="tick"></i><span>Lesson 3</span><em class="blue">54%</em></div>
            <div class="g-li"><i class="tick"></i><span>Lesson 4</span><em class="blue">38%</em></div>
          </div>
        </div>
      </div>
      <div class="fc-body">
        <span class="fc-pill green">{page.showcase.eyebrow}</span>
        <h3 class="fc-h">{page.showcase.title}</h3>
        <p class="fc-p">{page.showcase.text}</p>
        <div class="fc-feat">
          <ul>
            {#each page.showcase.points as point}
              <li>{point}</li>
            {/each}
          </ul>
        </div>
      </div>
    </article>
  </section>

  <section class="pcap" id="price" aria-labelledby="price-title">
    <div class="pcap-head" data-rv>
      <span class="k-eyebrow">{SHARED.plans.eyebrow}</span>
      <h2 class="h2" id="price-title">
        {@html SHARED.plans.title.replace(/,\s*(.+)$/, ', <span class="tone">$1</span>')}
      </h2>
      <p class="sub">{SHARED.plans.lead}</p>
    </div>
    <div class="pcap-grid alt-two">
      <article class="pcap-card alt-price us" data-rv>
        <h3>{SHARED.plans.us.name}</h3>
        <p class="alt-amt">{SHARED.plans.us.price} <small>{SHARED.plans.us.unit}</small></p>
        <p>{SHARED.plans.us.text}</p>
        <p class="alt-foot">{SHARED.plans.us.foot} <a href={SHARED.plans.us.link[1]}>{SHARED.plans.us.link[0]}</a></p>
      </article>
      <article class="pcap-card alt-price" data-rv style="--d:1">
        <h3>{competitor.name}</h3>
        <p class="alt-amt">
          {priceCard.price}
          {#if priceCard.unit}<small>{priceCard.unit}</small>{/if}
        </p>
        <p>{priceCard.text}</p>
        <p class="alt-foot">
          From <a href={pricingUrl} target="_blank" rel="noopener">{competitor.name}'s pricing page</a>, checked {priceCard.checked ??
            checked}.
        </p>
      </article>
    </div>
  </section>

  <FaqSection />

  <section class="pcap" id="related" aria-labelledby="read-title">
    <div class="pcap-head" data-rv>
      <h2 class="h2" id="read-title">More on {competitor.name} and <span class="tone">the alternatives</span></h2>
      <p class="sub">Comparing more than one platform? See how ClassroomIO stacks up against these.</p>
    </div>
    <div class="pcap-grid">
      {#each relatedSlugs as otherSlug}
        {@const other = COMPETITORS[otherSlug]}
        <a class="pcap-card" href="/alternatives/{otherSlug}" data-rv>
          <span class="k-eyebrow">Alternatives</span>
          <h3>{other.name} alternative</h3>
          <p>{other.blurb}</p>
        </a>
      {/each}
    </div>
  </section>

  <StoryCarousel toneWord="ClassroomIO." />

  <CtaSection />
</main>
