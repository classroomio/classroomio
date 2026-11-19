<script lang="ts">
  import CourseLandingInstructor from '../../org-landing-page/course-instructor.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-instructor'> = $props();

  const ctx = getSiteRenderContext();

  const course = $derived(ctx.course);
</script>

{#if course}
  <CourseLandingInstructor
    variant={ctx.theme}
    instructor={course.instructor}
    logoUrl={ctx.logoUrl}
    labels={{ ...ctx.courseLabels, instructorHeading: props.title?.trim() || ctx.courseLabels?.instructorHeading }}
  />
{:else}
  <Missing />
{/if}
