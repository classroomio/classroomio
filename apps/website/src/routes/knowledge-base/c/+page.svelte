<script lang="ts">
  import { onMount } from 'svelte';
  import Check from '@lucide/svelte/icons/check';
  import X from '@lucide/svelte/icons/x';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import { KB_COMING_SOON, KB_DIFFERENTIATORS, KB_SIGNUP_URL } from '$lib/features/knowledge-base/content';
  import KbComparisonTable from '$lib/features/knowledge-base/components/kb-comparison-table.svelte';
  import KbDriftEstimate from '$lib/features/knowledge-base/components/kb-drift-estimate.svelte';
  import KbDriftMock from '$lib/features/knowledge-base/components/kb-drift-mock.svelte';
  import KbGaps from '$lib/features/knowledge-base/components/kb-gaps.svelte';
  import KbFaq from '$lib/features/knowledge-base/components/kb-faq.svelte';
  import KbUseCases from '$lib/features/knowledge-base/components/kb-use-cases.svelte';

  const scorecard = [
    { label: 'Branded, searchable help center', typical: true, us: true },
    { label: 'Courses, quizzes and certificates', typical: false, us: true },
    { label: 'Lessons flagged when a doc changes', typical: false, us: true },
    { label: 'Help article to course in one click', typical: false, us: true },
    { label: 'Support inbox and live chat', typical: true, us: false }
  ];

  const replaces = [
    { before: 'A wiki for internal SOPs', after: 'A team-only space' },
    { before: 'A help-center tool for customers', after: 'A public space, published as your help center' },
    {
      before: 'Copies of docs pasted into lessons',
      after: 'Lessons that cite the page and get flagged when it changes'
    },
    { before: 'A separate PDF handbook for learners', after: 'A members-only space for signed-in learners' }
  ];

  const fit = [
    'You run customer, partner or employee training and also need a help center or handbook.',
    'Your docs change often and your courses teach the same material.',
    'You want internal, learner-only and public pages under one set of permissions.',
    'You want AI agents to work with docs and lessons through an API or MCP.'
  ];

  const notFit = [
    'You need a support inbox, ticketing or live chat in the same tool.',
    'You need a chatbot widget embedded on other websites.',
    'Your help center must live on its own separate domain today.'
  ];

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kit kb kb-compare">
  <section class="kb-hero-c" aria-labelledby="kb-title">
    <div class="kb-hero-c-copy">
      <span class="k-pill kb-pill"><i>Compare</i>Knowledge Base</span>
      <h1 class="kb-h1 kb-h1-left" id="kb-title">
        A help center that <span class="tone">also trains your customers.</span>
      </h1>
      <p class="kb-lead">
        A typical knowledge base answers one question at a time. ClassroomIO keeps your docs and your courses in one
        place, flags lessons when a doc changes, and turns readers into enrolled learners.
      </p>
      <div class="kb-ctas">
        <a class="btn btn-blue btn-lg" href={KB_SIGNUP_URL}>Start for free</a>
        <a class="btn btn-line btn-lg" href="#compare">See the full comparison</a>
      </div>
    </div>
    <div class="kb-score" aria-label="Scorecard: typical help-center tool compared with ClassroomIO">
      <div class="kb-score-h"><span></span><b>Typical</b><b class="us">ClassroomIO</b></div>
      {#each scorecard as row}
        <div class="kb-score-r">
          <span>{row.label}</span>
          <i class:yes={row.typical} aria-label={row.typical ? 'Yes' : 'No'}>
            {#if row.typical}<Check size={14} strokeWidth={2.6} />{:else}<X size={14} strokeWidth={2.4} />{/if}
          </i>
          <i class="us" class:yes={row.us} aria-label={row.us ? 'Yes' : 'No'}>
            {#if row.us}<Check size={14} strokeWidth={2.6} />{:else}<X size={14} strokeWidth={2.4} />{/if}
          </i>
        </div>
      {/each}
      <small>We are not a help desk. That row is on purpose.</small>
    </div>
  </section>

  <CompaniesStrip />

  <section class="kb-sec" id="compare" aria-labelledby="kb-compare-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">The full comparison</span>
        <h2 class="h2" id="kb-compare-title">ClassroomIO compared with a typical help-center tool.</h2>
      </div>
      <p>
        Rows marked No are real gaps. "Some tools" means a feature that some help-center products offer and others do
        not.
      </p>
    </div>
    <div data-rv><KbComparisonTable /></div>
  </section>

  <section class="kb-sec" id="estimate" aria-labelledby="kb-est-title">
    <div class="kb-est-grid">
      <div data-rv>
        <span class="k-eyebrow">The hidden cost of drift</span>
        <h2 class="h2" id="kb-est-title">How long does it take to find the lessons a doc change broke?</h2>
        <p class="sub">
          When docs and courses live apart, someone has to remember which lessons teach the page that changed. Move the
          sliders to estimate that time for your team.
        </p>
        <div class="kb-est-mock"><KbDriftMock /></div>
      </div>
      <div data-rv style="--rv:1"><KbDriftEstimate /></div>
    </div>
    <p class="kb-est-link" data-rv>
      Want the support-ticket side too? Try the <a href="/customer-academy-roi-calculator"
        >customer academy ROI calculator</a
      >.
    </p>
  </section>

  <section class="kb-sec" aria-labelledby="kb-replace-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">One tool instead of several</span>
        <h2 class="h2" id="kb-replace-title">What it replaces, and what it becomes.</h2>
      </div>
      <p>Each audience gets its own space in one knowledge base, with one set of permissions.</p>
    </div>
    <div class="kb-replace">
      {#each replaces as row, index}
        <div class="kb-replace-r" data-rv style="--rv:{index}">
          <s>{row.before}</s>
          <span class="kb-replace-arrow" aria-hidden="true"></span>
          <b>{row.after}</b>
        </div>
      {/each}
    </div>
  </section>

  <section class="kb-sec" aria-labelledby="kb-all-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">What you get</span>
        <h2 class="h2" id="kb-all-title">Every capability, in plain words.</h2>
      </div>
      <p>All of these are built today. Two more are being designed now and are marked as coming soon.</p>
    </div>
    <div class="kb-checks">
      {#each KB_DIFFERENTIATORS as item, index}
        <div class="kb-check" data-rv style="--rv:{index % 3}">
          <span class="kb-check-ic"><Check size={14} strokeWidth={2.6} /></span>
          <b>{item.title}</b>
          <p>{item.description}</p>
        </div>
      {/each}
    </div>
    <div class="kb-checks kb-checks-soon">
      {#each KB_COMING_SOON as item}
        <div class="kb-check soon" data-rv>
          <span class="kb-check-ic">Soon</span>
          <b>{item.title}</b>
          <p>{item.description}</p>
        </div>
      {/each}
    </div>
  </section>

  <section class="kb-sec" id="use-cases" aria-labelledby="kb-uses-title">
    <div class="k-head" data-rv>
      <div>
        <span class="k-eyebrow">Use cases</span>
        <h2 class="h2" id="kb-uses-title">Where teams use it.</h2>
      </div>
      <p>Teams that run education and also need a help center or handbook.</p>
    </div>
    <KbUseCases />
  </section>

  <section class="kb-sec" aria-labelledby="kb-fit-title">
    <div class="kb-center" data-rv>
      <span class="k-eyebrow">Is it a fit?</span>
      <h2 class="h2" id="kb-fit-title">Who should use it, and who should not.</h2>
    </div>
    <div class="kb-fit">
      <div class="kb-fit-col" data-rv>
        <b>A good fit if</b>
        <ul>
          {#each fit as line}<li><Check size={14} strokeWidth={2.6} />{line}</li>{/each}
        </ul>
      </div>
      <div class="kb-fit-col no" data-rv style="--rv:1">
        <b>Not the right tool if</b>
        <ul>
          {#each notFit as line}<li><X size={14} strokeWidth={2.4} />{line}</li>{/each}
        </ul>
      </div>
    </div>
    <div class="kb-gaps-wrap"><KbGaps /></div>
  </section>

  <KbFaq />

  <CtaSection
    label="Compare it with your own docs"
    sub="Start free, or book a demo and we will map your current help center and courses into one knowledge base."
  >
    {#snippet title()}Compare it<br /> with your<br /> <span class="tone">own docs.</span>{/snippet}
  </CtaSection>
</main>
