<script lang="ts">
  import CourseLandingChips from '../../org-landing-page/course-chips.svelte';
  import CourseLandingInfoBlocks from '../../org-landing-page/course-info-blocks.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-chips'> = $props();

  const ctx = getSiteRenderContext();

  const course = $derived(ctx.course);
  const labels = $derived({
    ...ctx.courseLabels,
    chipsSkillsHeading: props.title?.trim() || ctx.courseLabels?.chipsSkillsHeading
  });
</script>

{#if course}
  {#if props.field === 'skills'}
    <CourseLandingChips variant={ctx.theme} chips={{ skills: course.chips?.skills }} {labels} />
  {:else if props.field === 'requirements'}
    <CourseLandingInfoBlocks
      variant={ctx.theme}
      info={{ requirements: course.info.requirements }}
      labels={ctx.courseLabels}
    />
  {:else}
    <CourseLandingInfoBlocks variant={ctx.theme} info={{ goals: course.info.goals }} labels={ctx.courseLabels} />
  {/if}
{:else}
  <Missing />
{/if}
