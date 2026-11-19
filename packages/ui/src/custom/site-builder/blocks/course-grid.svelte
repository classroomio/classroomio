<script lang="ts">
  import { cn } from '../../../tools';
  import { getSiteRenderContext } from '../context';
  import BlockEmpty from '../primitives/block-empty.svelte';
  import BlockHeader from '../primitives/block-header.svelte';
  import CourseList from '../primitives/course-list.svelte';
  import type { SiteBlockProps } from '../types';

  let { id, props, variant }: SiteBlockProps<'course-grid'> = $props();

  const ctx = getSiteRenderContext();

  const courses = $derived(ctx.dataFor(id).courses ?? []);
</script>

<div class={cn('ui:flex ui:flex-col ui:gap-10')}>
  <BlockHeader eyebrow={props.eyebrow} title={props.title} subtitle={props.subtitle} />

  {#if courses.length > 0}
    <CourseList {courses} {variant} fields={props.query?.fields} ctaLabel={props.ctaLabel} />
  {:else}
    <BlockEmpty message={props.emptyMessage?.trim() || ctx.label('emptyCourses')} />
  {/if}
</div>
