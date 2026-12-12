<script lang="ts">
  import { cn } from '../../../tools';
  import ThemeCourseCard from '../adapters/theme-course-card.svelte';
  import { THEME_COMPONENTS } from '../adapters/theme-components';
  import { getSiteRenderContext } from '../context';
  import CourseCard from './course-card.svelte';
  import type { TSiteCourseQuery } from '@cio/utils/validation/site';
  import type { SiteCourseItem } from '../types';

  interface Props {
    courses: SiteCourseItem[];
    variant?: string;
    fields?: TSiteCourseQuery['fields'];
    ctaLabel?: string;
  }

  let { courses, variant, fields, ctaLabel }: Props = $props();

  const ctx = getSiteRenderContext();

  const useTheme = $derived(variant === undefined && ctx.themeVariants);
</script>

{#if useTheme}
  <div class={THEME_COMPONENTS[ctx.theme].coursesGridClass}>
    {#each courses as course, index (course.id)}
      <ThemeCourseCard {course} {index} />
    {/each}
  </div>
{:else if variant === 'list'}
  <div class="ui:flex ui:flex-col ui:gap-4">
    {#each courses as course (course.id)}
      <CourseCard {course} {fields} {ctaLabel} layout="row" />
    {/each}
  </div>
{:else if variant === 'carousel'}
  <ul class="ui:m-0 ui:flex ui:list-none ui:snap-x ui:snap-mandatory ui:gap-4 ui:overflow-x-auto ui:p-0 ui:pb-4">
    {#each courses as course (course.id)}
      <li class="ui:w-[min(85%,340px)] ui:shrink-0 ui:snap-start"><CourseCard {course} {fields} {ctaLabel} /></li>
    {/each}
  </ul>
{:else}
  <ul
    class={cn(
      'ui:m-0 ui:grid ui:list-none ui:gap-5 ui:p-0 ui:grid-cols-1 ui:@[640px]:grid-cols-2 ui:@[1000px]:grid-cols-3'
    )}
  >
    {#each courses as course (course.id)}
      <li><CourseCard {course} {fields} {ctaLabel} /></li>
    {/each}
  </ul>
{/if}
