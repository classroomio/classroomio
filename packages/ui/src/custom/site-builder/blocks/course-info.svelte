<script lang="ts">
  import CourseLandingInfoBlocks from '../../org-landing-page/course-info-blocks.svelte';
  import { getSiteRenderContext } from '../context';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-info'> = $props();

  const ctx = getSiteRenderContext();

  const course = $derived(ctx.course);
  const info = $derived(
    props.section === 'certificate'
      ? { certificateUrl: course?.info.certificateUrl }
      : { description: course?.info.description }
  );
  const labels = $derived({
    ...ctx.courseLabels,
    infoDescriptionHeading: props.title?.trim() || ctx.courseLabels?.infoDescriptionHeading,
    infoCertificateHeading: props.title?.trim() || ctx.courseLabels?.infoCertificateHeading
  });
</script>

{#if course}
  <CourseLandingInfoBlocks variant={ctx.theme} {info} {labels} />
{:else}
  <Missing />
{/if}
