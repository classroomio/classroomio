<script lang="ts">
  import CourseLandingPricing from '../../org-landing-page/course-pricing.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-pricing'> = $props();

  const ctx = getSiteRenderContext();

  const course = $derived(ctx.course);
</script>

{#if course}
  <CourseLandingPricing
    variant={ctx.theme}
    pricing={{
      ...course.pricing,
      ctaLabel: props.ctaLabel?.trim() || course.pricing.ctaLabel,
      showDiscount: props.showDiscount && course.pricing.showDiscount
    }}
    labels={ctx.courseLabels}
  />
{:else}
  <Missing />
{/if}
