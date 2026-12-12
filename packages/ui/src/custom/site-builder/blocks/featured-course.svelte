<script lang="ts">
  import { cn } from '../../../tools';
  import LandingButton from '../../org-landing-page/landing-button.svelte';
  import { getCourseCoverImage } from '../../org-landing-page/landing-page-utils';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props }: SiteBlockProps<'featured-course'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const course = $derived(ctx.dataFor(id).course);
  const href = $derived(
    ctx.disableLinks || !course?.slug ? undefined : (course.link ?? ctx.href({ kind: 'course', value: course.slug }))
  );
</script>

{#if course}
  <article class={cn(t.card, 'ui:grid ui:items-center ui:gap-8 ui:overflow-hidden ui:p-0 ui:@[800px]:grid-cols-2')}>
    <img
      src={getCourseCoverImage(course)}
      alt=""
      loading="lazy"
      class="ui:block ui:h-full ui:min-h-56 ui:w-full ui:object-cover"
    />
    <div class="ui:flex ui:min-w-0 ui:flex-col ui:items-start ui:gap-4 ui:p-8 ui:break-words">
      {#if props.label}<p class={t.eyebrow}>{props.label}</p>{/if}
      <h3 class={cn(t.title, 'ui:text-2xl ui:@[768px]:text-3xl')}>{course.title}</h3>
      {#if course.description}<p class={cn(t.subtitle, 'ui:line-clamp-4')}>{course.description}</p>{/if}
      {#if href}
        <LandingButton {href} size="lg">{props.ctaLabel?.trim() || ctx.label('viewCourse')}</LandingButton>
      {/if}
    </div>
  </article>
{:else}
  <BlockEmpty message={ctx.label('emptyFeaturedCourse')} />
{/if}
