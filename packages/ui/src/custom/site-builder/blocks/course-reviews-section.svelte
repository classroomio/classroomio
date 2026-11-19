<script lang="ts">
  import CourseLandingReviews from '../../org-landing-page/course-reviews.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-reviews-section'> = $props();

  const ctx = getSiteRenderContext();

  const course = $derived(ctx.course);
</script>

{#if course}
  <CourseLandingReviews
    variant={ctx.theme}
    reviews={{ ...course.reviews, items: course.reviews.items.slice(0, props.limit ?? 6) }}
    labels={{ ...ctx.courseLabels, reviewsHeading: props.title?.trim() || ctx.courseLabels?.reviewsHeading }}
  />
{:else}
  <Missing />
{/if}
