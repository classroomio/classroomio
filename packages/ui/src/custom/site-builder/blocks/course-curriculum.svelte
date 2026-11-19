<script lang="ts">
  import CourseLandingCurriculum from '../../org-landing-page/course-curriculum.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-curriculum'> = $props();

  const ctx = getSiteRenderContext();

  const course = $derived(ctx.course);
</script>

{#if course}
  <CourseLandingCurriculum
    variant={ctx.theme}
    curriculum={course.curriculum}
    labels={{ ...ctx.courseLabels, curriculumHeading: props.title?.trim() || ctx.courseLabels?.curriculumHeading }}
  />
{:else}
  <Missing />
{/if}
