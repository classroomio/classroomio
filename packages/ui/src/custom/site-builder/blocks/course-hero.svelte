<script lang="ts">
  import { cn } from '../../../tools';
  import { THEME_COMPONENTS } from '../adapters/theme-components';
  import CourseLandingSocialProof from '../../org-landing-page/course-social-proof.svelte';
  import { getSiteRenderContext } from '../context';
  import SiteButton from '../primitives/site-button.svelte';
  import type { SiteBlockProps } from '../types';
  import Missing from './course-template-missing.svelte';

  let { props }: SiteBlockProps<'course-hero'> = $props();

  const ctx = getSiteRenderContext();
  const t = $derived(ctx.tokens);

  const course = $derived(ctx.course);
  const Hero = $derived(THEME_COMPONENTS[ctx.theme].hero);
  const hero = $derived(
    course
      ? {
          ...course.hero,
          eyebrow: course.hero.eyebrow ?? '',
          primaryAction: {
            ...course.hero.primaryAction,
            label: props.ctaLabel?.trim() || course.hero.primaryAction.label
          }
        }
      : undefined
  );
</script>

{#snippet noNavigation()}{/snippet}

{#if course && hero}
  {#if props.showBreadcrumb}
    <nav aria-label="Breadcrumb" class={cn(t.body, 'ui:mb-4 ui:text-xs')}>
      <a href="/" class="ui:text-inherit">{ctx.label('breadcrumbHome')}</a> /
      <a href="/courses" class="ui:text-inherit">{ctx.label('breadcrumbCourses')}</a> /
      <span>{course.course.title}</span>
    </nav>
  {/if}
  {#if ctx.themeVariants}
    <Hero {hero} compact navigation={noNavigation} />
  {:else}
    <div class="ui:flex ui:flex-col ui:items-start ui:gap-4">
      <h1 class={cn(t.title, 'ui:text-4xl ui:@[768px]:text-5xl')}>{hero.heading}</h1>
      {#if hero.subheading}<p class={t.subtitle}>{hero.subheading}</p>{/if}
      <SiteButton
        button={{
          id: 'course-hero-cta',
          label: hero.primaryAction.label,
          link: { kind: 'url', value: hero.primaryAction.href || 'https://example.com' },
          variant: 'primary'
        }}
      />
    </div>
  {/if}
  {#if props.showFacts}
    <CourseLandingSocialProof variant={ctx.theme} socialProof={course.socialProof} labels={ctx.courseLabels} />
  {/if}
{:else}
  <Missing />
{/if}
