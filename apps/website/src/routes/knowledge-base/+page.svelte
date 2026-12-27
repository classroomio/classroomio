<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import { KB_DEMO_URL, KB_SIGNUP_URL, getDifferentiator } from '$lib/features/knowledge-base/content';
  import KbDemo from '$lib/features/knowledge-base/components/kb-demo.svelte';
  import KbAudienceMock from '$lib/features/knowledge-base/components/kb-audience-mock.svelte';
  import KbHelpCenterMock from '$lib/features/knowledge-base/components/kb-help-center-mock.svelte';
  import KbLearnCardMock from '$lib/features/knowledge-base/components/kb-learn-card-mock.svelte';
  import KbTrustMock from '$lib/features/knowledge-base/components/kb-trust-mock.svelte';
  import KbSourcesMock from '$lib/features/knowledge-base/components/kb-sources-mock.svelte';
  import KbAgentMock from '$lib/features/knowledge-base/components/kb-agent-mock.svelte';
  import KbDriftMock from '$lib/features/knowledge-base/components/kb-drift-mock.svelte';
  import KbLessonMock from '$lib/features/knowledge-base/components/kb-lesson-mock.svelte';
  import KbNotesMock from '$lib/features/knowledge-base/components/kb-notes-mock.svelte';
  import KbComparisonTable from '$lib/features/knowledge-base/components/kb-comparison-table.svelte';
  import KbUseCases from '$lib/features/knowledge-base/components/kb-use-cases.svelte';
  import KbFaq from '$lib/features/knowledge-base/components/kb-faq.svelte';

  const gridCards = [
    { item: getDifferentiator('audiences'), mock: KbAudienceMock },
    { item: getDifferentiator('ask'), mock: KbHelpCenterMock },
    { item: getDifferentiator('funnel'), mock: KbLearnCardMock },
    { item: getDifferentiator('trust'), mock: KbTrustMock },
    { item: getDifferentiator('sources'), mock: KbSourcesMock },
    { item: getDifferentiator('agents'), mock: KbAgentMock }
  ];

  const featureRows = [
    {
      item: getDifferentiator('drift'),
      pill: 'Drift alerts',
      mock: KbDriftMock,
      features: ['Changed blocks highlighted', 'Needs review queue', 'Works with synced pages']
    },
    {
      item: getDifferentiator('convert'),
      pill: 'Docs to training',
      mock: KbLessonMock,
      features: ['Create a lesson from a page', 'Lesson cites its page', 'Split a page into a course']
    },
    {
      item: getDifferentiator('notes'),
      pill: 'For learners',
      mock: KbNotesMock,
      features: ['Private "My notes"', 'Linked to the lesson', 'Rich text']
    }
  ];

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kit kb">
  <section class="kb-hero-a" aria-labelledby="kb-title">
    <div class="kb-hero-a-copy">
      <span class="k-pill kb-pill"><i>New</i>Knowledge Base</span>
      <h1 class="kb-h1" id="kb-title">Your docs and your courses, <span class="tone">in one place.</span></h1>
      <p class="kb-lead">
        Not another help desk. Write your docs, run your help center and teach from the same pages, so what people read
        and what they learn never drift apart.
      </p>
      <div class="kb-ctas">
        <a class="btn btn-blue btn-lg" href={KB_SIGNUP_URL}>Start for free</a>
        <a class="btn btn-line btn-lg" href={KB_DEMO_URL}>Book a demo</a>
      </div>
    </div>
    <KbDemo />
  </section>

  <CompaniesStrip />

  <section class="kg-sec" id="features" aria-labelledby="kb-grid-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">Not the typical knowledge base</span>
        <h2 class="h2" id="kb-grid-title">Everything a help center does, connected to your academy.</h2>
      </div>
      <p>
        Internal docs, learner handbooks and your public help center live in one tree, beside the courses they feed.
      </p>
    </div>
    <div class="kg">
      {#each gridCards as card, index}
        {@const Mock = card.mock}
        <article class="kg-card" data-rv style="--rv:{index % 3}">
          <div class="kg-ill kb-ill"><Mock /></div>
          <div class="kg-txt">
            <h3>{card.item.title}</h3>
            <p>{card.item.description}</p>
          </div>
        </article>
      {/each}
    </div>
  </section>

  <section class="fc-sec" id="connected" aria-label="Docs and courses, connected">
    {#each featureRows as row, index}
      {@const Mock = row.mock}
      <article class="fc" class:fc-rev={index % 2 === 1} data-rv>
        <div class="fc-media kb-media">
          <div class="kb-media-in"><Mock /></div>
        </div>
        <div class="fc-body">
          <span class="fc-pill" class:violet={index === 1} class:green={index === 2}>{row.pill}</span>
          <h3 class="fc-h">{row.item.title}</h3>
          <p class="fc-p">{row.item.description}</p>
          <div class="fc-feat">
            <span class="fc-feat-l">Features:</span>
            <ul>
              {#each row.features as feature}<li>{feature}</li>{/each}
            </ul>
          </div>
        </div>
      </article>
    {/each}
  </section>

  <section class="kb-sec" id="compare" aria-labelledby="kb-compare-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">Compared honestly</span>
        <h2 class="h2" id="kb-compare-title">How it compares with a typical help-center tool.</h2>
      </div>
      <p>We do not run your support inbox. We connect your docs to the training built on them.</p>
    </div>
    <div data-rv><KbComparisonTable /></div>
  </section>

  <section class="kb-sec" id="use-cases" aria-labelledby="kb-uses-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">Who it is for</span>
        <h2 class="h2" id="kb-uses-title">For teams that teach and document.</h2>
      </div>
      <p>
        If you run customer, partner or employee education and also need a help center or handbook, this is for you.
      </p>
    </div>
    <KbUseCases />
  </section>

  <KbFaq lead="What teams ask before moving their docs next to their courses." />

  <CtaSection
    label="Put your docs and your courses in one place"
    sub="Start free, or book a demo and we will walk through your docs and courses with you."
  >
    {#snippet title()}Put your docs<br /> and your courses<br /> <span class="tone">in one place.</span>{/snippet}
  </CtaSection>
</main>
