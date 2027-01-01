<script lang="ts">
  import CompaniesStrip from '$lib/components/homepage/companies-strip.svelte';
  import CtaSection from '$lib/components/homepage/cta-section.svelte';
  import FaqSection from '$lib/components/homepage/faq-section.svelte';
  import PrototypeHead from '$lib/components/homepage/prototype-head.svelte';
  import AssistantSection from '$lib/features/video-maker/components/assistant-section.svelte';
  import CompareSection from '$lib/features/video-maker/components/compare-section.svelte';
  import GallerySection from '$lib/features/video-maker/components/gallery-section.svelte';
  import HeroWall from '$lib/features/video-maker/components/hero-wall.svelte';
  import LessonSection from '$lib/features/video-maker/components/lesson-section.svelte';
  import PlacesSection from '$lib/features/video-maker/components/places-section.svelte';
  import WorkflowSection from '$lib/features/video-maker/components/workflow-section.svelte';
  import { VIDEO_FAQ } from '$lib/features/video-maker/content';
  import { TRY_IT_OUT } from '$lib/features/video-maker/links';
  import { loadPrototypeScripts } from '$lib/utils/load-prototype-scripts';
  import { onMount } from 'svelte';

  onMount(() => loadPrototypeScripts(['/home/kit.js', '/home/flow.js']));
</script>

<PrototypeHead />

<main id="top" class="kit vm">
  <HeroWall />
  <CompaniesStrip />
  <CompareSection />
  <LessonSection />
  <AssistantSection />
  <GallerySection />
  <WorkflowSection />
  <PlacesSection />
  <FaqSection items={VIDEO_FAQ} lead="What people ask before they make their first video." />
  <CtaSection sub="Open a lesson, press Video Maker, then Make video, and watch it draw." signup={TRY_IT_OUT}>
    {#snippet title()}Your next lesson video <span class="tone">is already written.</span>{/snippet}
  </CtaSection>
  <p class="vm-credit vm-marks">
    Example videos. Slack, Notion, Linear and Google Calendar are trademarks of their owners, who are not connected to
    these videos. The history example is adapted from
    <a href="https://en.wikipedia.org/wiki/History_of_Ghana">Wikipedia</a>,
    <a href="https://creativecommons.org/licenses/by-sa/4.0/">CC BY-SA 4.0</a>.
  </p>
</main>
