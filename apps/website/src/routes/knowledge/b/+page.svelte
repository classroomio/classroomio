<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import { KB_COMING_SOON, KB_DEMO_URL, KB_SIGNUP_URL } from '$lib/features/knowledge-base/content';
  import KbAudienceMock from '$lib/features/knowledge-base/components/kb-audience-mock.svelte';
  import KbLessonMock from '$lib/features/knowledge-base/components/kb-lesson-mock.svelte';
  import KbDriftMock from '$lib/features/knowledge-base/components/kb-drift-mock.svelte';
  import KbHelpCenterMock from '$lib/features/knowledge-base/components/kb-help-center-mock.svelte';
  import KbLearnCardMock from '$lib/features/knowledge-base/components/kb-learn-card-mock.svelte';
  import KbNotesMock from '$lib/features/knowledge-base/components/kb-notes-mock.svelte';
  import KbAgentMock from '$lib/features/knowledge-base/components/kb-agent-mock.svelte';
  import KbSourcesMock from '$lib/features/knowledge-base/components/kb-sources-mock.svelte';
  import KbComparisonTable from '$lib/features/knowledge-base/components/kb-comparison-table.svelte';
  import KbGaps from '$lib/features/knowledge-base/components/kb-gaps.svelte';
  import KbUseCases from '$lib/features/knowledge-base/components/kb-use-cases.svelte';
  import KbFaq from '$lib/features/knowledge-base/components/kb-faq.svelte';
  import { KB_COMPARISON } from '$lib/features/knowledge-base/content';

  const tools = [
    {
      name: 'Notion',
      role: 'Internal SOPs',
      updated: 'Updated today',
      icon: '/home/images/tools/notion.svg',
      fresh: true
    },
    { name: 'Help desk', role: 'Help articles', updated: 'Updated last week', icon: null, fresh: true },
    { name: 'LMS', role: 'Courses', updated: 'Recorded in March', icon: null, fresh: false }
  ];

  const chapters = [
    {
      title: 'Put every page in one tree.',
      body: 'Team-only SOPs, a members-only student handbook and your public help center live in one knowledge base, with one set of permissions. Nobody copies a page into a second tool.',
      mock: KbAudienceMock,
      wide: false
    },
    {
      title: 'Teach straight from the page.',
      body: 'Create a lesson from any page and it cites the page it was built on, in the same block editor your team already writes in. A long page can also become the sections and lessons of a new course.',
      mock: KbLessonMock,
      wide: true
    },
    {
      title: 'When a page changes, the lessons speak up.',
      body: 'Edit a cited page, or let Notion or Confluence sync an edit in, and every lesson built on it is flagged. The changed blocks are highlighted and the page lands in Needs review. People still decide what to rewrite.',
      mock: KbDriftMock,
      wide: false
    },
    {
      title: 'Turn readers into learners.',
      body: 'Your help center sits inside your academy, on your brand. Ask AI answers from the pages a reader may see, and an article can offer "Learn this in a course" to the reader who wants more than one answer.',
      mock: KbHelpCenterMock,
      wide: true
    },
    {
      title: 'Let learners write back.',
      body: 'Notes a learner takes beside a lesson are saved as private pages in their own "My notes", linked to that lesson.',
      mock: KbNotesMock,
      wide: false
    },
    {
      title: 'Hand the busywork to your agents.',
      body: 'The public API and MCP server let AI agents search and ask, write pages, cite pages in lessons and create lessons from docs.',
      mock: KbAgentMock,
      wide: false
    }
  ];

  const compareRows = KB_COMPARISON.filter((row) =>
    [
      'Lessons flagged when a source page changes',
      'Turn a page into a lesson or course',
      'Courses, quizzes and certificates',
      'AI answers with sources',
      'Support inbox, ticketing and live chat',
      'Separate custom domain for the help center'
    ].includes(row.capability)
  );

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kit kb kb-story">
  <section class="kb-hero-b" aria-labelledby="kb-title">
    <div class="kb-hero-b-copy">
      <span class="k-eyebrow">ClassroomIO Knowledge Base</span>
      <h1 class="kb-h1 kb-h1-left" id="kb-title">
        Your docs and your academy are <span class="kb-drift-word">drifting apart.</span>
      </h1>
      <p class="kb-lead">
        The help center says 30 days. Lesson 4 still teaches 14. Nobody noticed, because they live in different tools.
        ClassroomIO keeps docs and courses in one place, so when one changes, the other knows.
      </p>
      <div class="kb-ctas">
        <a class="btn btn-blue btn-lg" href={KB_SIGNUP_URL}>Start for free</a>
        <a class="btn btn-line btn-lg" href="#story">Read how it works</a>
      </div>
    </div>
    <div class="kb-split" aria-hidden="true">
      <div class="kb-split-card">
        <span class="kb-split-k">Help center · edited today</span>
        <b>Refunds and cancellations</b>
        <p>Refunds within <mark>30 days</mark> of purchase.</p>
      </div>
      <div class="kb-split-gap"><span>Out of step</span></div>
      <div class="kb-split-card stale">
        <span class="kb-split-k">Course · Lesson 4 · recorded in March</span>
        <b>Refunds, step by step</b>
        <p>Refunds within <mark>14 days</mark> of purchase.</p>
      </div>
    </div>
  </section>

  <section class="kb-sec kb-problem" aria-labelledby="kb-problem-title">
    <div class="kb-center" data-rv>
      <span class="k-eyebrow">The problem</span>
      <h2 class="h2" id="kb-problem-title">Three tools. Three copies of the truth.</h2>
      <p class="sub">
        SOPs in a wiki, answers in a help desk, training in an LMS. Every change has to be made three times, and the
        course is usually the one that gets missed.
      </p>
    </div>
    <div class="kb-tools" data-rv>
      {#each tools as tool}
        <div class="kb-tool" class:stale={!tool.fresh}>
          <span class="kb-tool-ic">
            {#if tool.icon}<img src={tool.icon} alt="" />{:else}{tool.name.slice(0, 1)}{/if}
          </span>
          <b>{tool.name}</b>
          <small>{tool.role}</small>
          <em>{tool.updated}</em>
        </div>
      {/each}
    </div>
  </section>

  <section class="kb-story-sec" id="story" aria-labelledby="kb-story-title">
    <div class="kb-center" data-rv>
      <span class="k-eyebrow">What changes with ClassroomIO</span>
      <h2 class="h2" id="kb-story-title">One place for what people read and what they learn.</h2>
    </div>
    <ol class="kb-chapters">
      {#each chapters as chapter, index}
        {@const Mock = chapter.mock}
        <li class="kb-chapter" class:rev={index % 2 === 1} data-rv>
          <div class="kb-chapter-copy">
            <span class="kb-chapter-n">{String(index + 1).padStart(2, '0')}</span>
            <h3>{chapter.title}</h3>
            <p>{chapter.body}</p>
          </div>
          <div class="kb-chapter-media" class:wide={chapter.wide}><Mock /></div>
        </li>
      {/each}
    </ol>
    <div class="kb-chapter-extra" data-rv>
      <div class="kb-chapter-extra-copy">
        <h3>Keep writing where you write today.</h3>
        <p>
          Sync from Notion and Confluence. Synced pages show up in the knowledge base, help center and Ask AI, and their
          edits flag lessons like any other page.
        </p>
      </div>
      <div class="kb-chapter-extra-media"><KbSourcesMock /></div>
      <div class="kb-chapter-extra-media"><KbLearnCardMock /></div>
    </div>
  </section>

  <section class="kb-dark" aria-labelledby="kb-honest-title">
    <div class="kb-dark-in">
      <div class="kb-center" data-rv>
        <span class="k-eyebrow">Being honest</span>
        <h2 class="h2" id="kb-honest-title">What we are not.</h2>
        <p class="sub">
          ClassroomIO is not a help desk. If you need these, keep the tool you have and link it to your help center.
        </p>
      </div>
      <KbGaps dark />
      <div class="kb-soon" data-rv>
        <span class="k-eyebrow">Coming soon</span>
        {#each KB_COMING_SOON as item}
          <p><b>{item.title}.</b> {item.description}</p>
        {/each}
      </div>
    </div>
  </section>

  <section class="kb-sec" id="compare" aria-labelledby="kb-compare-title">
    <div class="kb-center" data-rv>
      <span class="k-eyebrow">Side by side</span>
      <h2 class="h2" id="kb-compare-title">A typical help center answers. Ours also teaches.</h2>
    </div>
    <div class="kb-narrow" data-rv><KbComparisonTable rows={compareRows} showNotes={false} /></div>
  </section>

  <section class="kb-sec" id="use-cases" aria-labelledby="kb-uses-title">
    <div class="kb-center" data-rv>
      <span class="k-eyebrow">Where it fits</span>
      <h2 class="h2" id="kb-uses-title">Built for teams that document and train.</h2>
    </div>
    <KbUseCases />
  </section>

  <KbFaq />

  <CtaSection
    label="Keep your docs and your academy in step"
    sub="Start free, or book a demo and bring the page your training keeps getting wrong."
  >
    {#snippet title()}Keep your docs<br /> and your academy<br /> <span class="tone">in step.</span>{/snippet}
  </CtaSection>
</main>
