<script lang="ts">
  import { onMount } from 'svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import KbHero from '$lib/features/knowledge-base/components/kb-hero.svelte';
  import KbMoment from '$lib/features/knowledge-base/components/kb-moment.svelte';
  import KbConnectVisual from '$lib/features/knowledge-base/components/kb-connect-visual.svelte';
  import KbSyncVisual from '$lib/features/knowledge-base/components/kb-sync-visual.svelte';
  import KbReadingVisual from '$lib/features/knowledge-base/components/kb-reading-visual.svelte';
  import KbDriftVisual from '$lib/features/knowledge-base/components/kb-drift-visual.svelte';
  import KbHelpVisual from '$lib/features/knowledge-base/components/kb-help-visual.svelte';
  import KbAgentsVisual from '$lib/features/knowledge-base/components/kb-agents-visual.svelte';
  import KbUseWhen from '$lib/features/knowledge-base/components/kb-use-when.svelte';
  import KbFaq from '$lib/features/knowledge-base/components/kb-faq.svelte';

  onMount(() => loadPrototypeScripts(['/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kb-page">
  <KbHero />

  <CompaniesStrip />

  <KbMoment
    tag="Docs + academy"
    sub="Your knowledge base and your courses live side by side. Lessons cite the pages they teach."
    points={['Spaces for team, members and public', 'Same editor as lessons', 'Create a lesson from a page']}
    photo="/home/images/hero-team-room.jpg"
    photoPosition="50% 30%"
  >
    {#snippet title()}Write it once. <span class="tone">Teach it everywhere.</span>{/snippet}
    {#snippet children(shown)}<KbConnectVisual {shown} />{/snippet}
  </KbMoment>

  <KbMoment
    reverse
    tag="Notion and Confluence"
    sub="Keep writing where your team writes today. Pages sync into ClassroomIO read-only, and Edit in Notion opens the source."
    points={['One-way sync', 'Read-only here', 'Edit at the source']}
    photo="/home/images/team-laptops.jpg"
  >
    {#snippet title()}Not another wiki. <span class="tone">Your docs stay the source.</span>{/snippet}
    {#snippet children(shown)}<KbSyncVisual {shown} />{/snippet}
  </KbMoment>

  <KbMoment
    tag="Go deeper"
    sub="Link a page to a lesson and learners read it right there. Make it required and they finish it before moving on."
    points={['Read inside the lesson', 'Required reading', 'Read progress']}
    photo="/home/images/team-focus-smile.jpg"
  >
    {#snippet title()}Reading that <span class="tone">counts.</span>{/snippet}
    {#snippet children(shown)}<KbReadingVisual {shown} />{/snippet}
  </KbMoment>

  <KbMoment
    reverse
    tag="Drift alerts"
    sub="When a cited page changes, every lesson built on it is flagged with the change highlighted."
    points={['Changed blocks highlighted', 'Needs review queue', 'Works with synced pages']}
    photo="/home/images/team-dev-meeting.jpg"
  >
    {#snippet title()}Docs change. <span class="tone">Courses keep up.</span>{/snippet}
    {#snippet children(shown)}<KbDriftVisual {shown} />{/snippet}
  </KbMoment>

  <KbMoment
    tag="Help center"
    sub="Publish public pages as a help center on your academy, in your colours. Readers search every page and see the match highlighted."
    points={['Your brand and colours', 'Search with highlights', 'Learn this in a course']}
    photo="/home/images/team-mission.jpg"
  >
    {#snippet title()}A help center <span class="tone">that looks like you.</span>{/snippet}
    {#snippet children(shown)}<KbHelpVisual {shown} />{/snippet}
  </KbMoment>

  <KbMoment
    reverse
    tag="API and MCP"
    sub="Agents can search, write pages, cite them in lessons and turn docs into lessons."
    points={['Public API', 'MCP server', 'Claude, Cursor and more']}
    photo="/home/images/team-dev.jpg"
  >
    {#snippet title()}Built for <span class="tone">your agents too.</span>{/snippet}
    {#snippet children(shown)}<KbAgentsVisual {shown} />{/snippet}
  </KbMoment>

  <KbUseWhen />

  <KbFaq />

  <CtaSection
    label="Bring your docs and your academy together"
    sub="Start free, or book a demo and we will set up your knowledge base with you."
  >
    {#snippet title()}Bring your docs<br /> and your academy<br /> <span class="tone">together.</span>{/snippet}
  </CtaSection>
</main>
