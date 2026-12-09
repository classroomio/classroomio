<script lang="ts">
  import XIcon from '@lucide/svelte/icons/x';
  import InfoIcon from '@lucide/svelte/icons/info';
  import ChevronsUpDownIcon from '@lucide/svelte/icons/chevrons-up-down';
  import * as Item from '@cio/ui/base/item';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { t } from '$lib/utils/functions/translations';
  import type { OrgCourses } from '$features/course/types';
  import AddCoursesDialog from './add-courses-dialog.svelte';
  import { COURSE_MERGE_MAX_COURSES, capMergeSelection, suggestionKey } from '../utils/merge-utils';
  import type { CourseMergePlan, CourseMergeSuggestion } from '../utils/types';

  interface Props {
    courseIds: string[];
    primaryId: string;
    plan: CourseMergePlan | null;
    suggestions: CourseMergeSuggestion[] | null;
    orgCourses: OrgCourses;
    onSelectSuggestion: (suggestion: CourseMergeSuggestion) => void;
    onAddCourses: (courseIds: string[]) => void;
    onRemoveCourse: (courseId: string) => void;
    onChoosePrimary: (courseId: string) => void;
  }

  let {
    courseIds,
    primaryId,
    plan,
    suggestions,
    orgCourses,
    onSelectSuggestion,
    onAddCourses,
    onRemoveCourse,
    onChoosePrimary
  }: Props = $props();

  const selectedKey = $derived([...courseIds].sort().join(','));
  const otherSuggestions = $derived(
    (suggestions ?? []).filter((suggestion) => {
      const selectableIds = capMergeSelection(suggestion.courseIds, suggestion.recommendedPrimaryId);

      return suggestionKey({ ...suggestion, courseIds: selectableIds }) !== selectedKey;
    })
  );
  let isAddDialogOpen = $state(false);

  const isAtCourseLimit = $derived(courseIds.length >= COURSE_MERGE_MAX_COURSES);
  const addableCourses = $derived(orgCourses.filter((course) => course.isPublished && !courseIds.includes(course.id)));
  const titleById = $derived(new Map(orgCourses.map((course) => [course.id, course.title ?? ''])));
  const unmergeableCourseIds = $derived(
    (plan?.conflicts ?? []).flatMap((conflict) => (conflict.code === 'COURSE_NOT_MERGEABLE' ? [conflict.courseId] : []))
  );

  function statsFor(courseId: string) {
    return plan?.courses.find((course) => course.id === courseId) ?? null;
  }
</script>

<div class="flex flex-col gap-8">
  {#if otherSuggestions.length > 0}
    <section class="flex flex-col gap-3">
      <h2 class="text-sm font-medium">{$t('course.merge.choose.suggestions_title')}</h2>
      <Item.Group class="gap-2">
        {#each otherSuggestions as suggestion (suggestionKey(suggestion))}
          <Item.Root variant="outline" size="sm">
            <Item.Content>
              <Item.Title>{suggestion.title}</Item.Title>
              <Item.Description>
                {$t('course.merge.choose.suggestion_count', { count: suggestion.courseIds.length })}
              </Item.Description>
            </Item.Content>
            <Item.Actions>
              <Button variant="outline" size="sm" onclick={() => onSelectSuggestion(suggestion)}>
                {$t('course.merge.choose.use_suggestion')}
              </Button>
            </Item.Actions>
          </Item.Root>
        {/each}
      </Item.Group>
    </section>
  {:else if suggestions !== null && suggestions.length === 0 && courseIds.length === 0}
    <p class="ui:text-muted-foreground text-sm">{$t('course.merge.choose.suggestions_empty')}</p>
  {/if}

  <section class="flex flex-col gap-3">
    <div class="flex items-center justify-between gap-3">
      <div class="flex items-center gap-1.5">
        <h2 class="text-sm font-medium">{$t('course.merge.choose.selected_title')}</h2>
        <Tooltip.Root>
          <Tooltip.Trigger>
            {#snippet child({ props })}
              <span {...props} class="ui:text-muted-foreground inline-flex"><InfoIcon size={14} /></span>
            {/snippet}
          </Tooltip.Trigger>
          <Tooltip.Content class="max-w-xs">{$t('course.merge.choose.primary_hint')}</Tooltip.Content>
        </Tooltip.Root>
      </div>
      {#if !isAtCourseLimit && addableCourses.length > 0}
        <Button
          variant="outline"
          size="sm"
          class="w-56 justify-between font-normal"
          aria-haspopup="dialog"
          testId="course-merge-add-course"
          onclick={() => (isAddDialogOpen = true)}
        >
          <span class="ui:text-muted-foreground">{$t('course.merge.choose.add_label')}</span>
          <ChevronsUpDownIcon class="ui:text-muted-foreground size-4" />
        </Button>
      {/if}
    </div>

    <RadioGroup.Root value={primaryId} onValueChange={onChoosePrimary} class="gap-2">
      {#each courseIds as courseId (courseId)}
        {@const stats = statsFor(courseId)}
        <Item.Root variant="outline" size="sm">
          <Item.Media>
            <RadioGroup.Item
              value={courseId}
              id={`merge-primary-${courseId}`}
              aria-label={$t('course.merge.choose.primary')}
            />
          </Item.Media>
          <Item.Content>
            <Item.Title>
              <label for={`merge-primary-${courseId}`} class="cursor-pointer">
                {stats?.title ?? titleById.get(courseId) ?? ''}
              </label>
              {#if courseId === primaryId}
                <Badge variant="secondary">{$t('course.merge.choose.primary')}</Badge>
              {/if}
              {#if plan && courseId === plan.recommendedPrimaryId}
                <Tooltip.Root>
                  <Tooltip.Trigger>
                    {#snippet child({ props })}
                      <span {...props}><Badge variant="outline">{$t('course.merge.choose.recommended')}</Badge></span>
                    {/snippet}
                  </Tooltip.Trigger>
                  <Tooltip.Content>
                    {$t('course.merge.choose.recommended_reason', {
                      lessons: plan.recommendedReason.lessonCount,
                      exercises: plan.recommendedReason.exerciseCount
                    })}
                  </Tooltip.Content>
                </Tooltip.Root>
              {/if}
            </Item.Title>
            {#if stats}
              <Item.Description>
                {$t('course.merge.choose.stats', {
                  students: stats.studentCount,
                  lessons: stats.lessonCount,
                  exercises: stats.exerciseCount
                })}
                ·
                {stats.cohorts.length > 0
                  ? stats.cohorts.map((cohort) => cohort.cohortName).join(', ')
                  : $t('course.merge.choose.no_cohort')}
              </Item.Description>
            {:else}
              <Skeleton class="h-4 w-56" />
            {/if}
          </Item.Content>
          <Item.Actions>
            <Button
              variant="secondary"
              size="icon"
              aria-label={$t('course.merge.choose.remove')}
              onclick={() => onRemoveCourse(courseId)}
            >
              <XIcon size={16} />
            </Button>
          </Item.Actions>
        </Item.Root>
      {/each}
    </RadioGroup.Root>

    {#if courseIds.length < 2}
      <p class="ui:text-muted-foreground text-sm">{$t('course.merge.choose.need_two')}</p>
    {/if}

    {#each unmergeableCourseIds as courseId (courseId)}
      <p class="ui:text-destructive text-sm">
        {$t('course.merge.conflicts.course_not_mergeable', {
          course: statsFor(courseId)?.title ?? titleById.get(courseId) ?? ''
        })}
      </p>
    {/each}

    {#if isAtCourseLimit}
      <p class="ui:text-muted-foreground text-sm">
        {$t('course.merge.choose.limit_reached', { max: COURSE_MERGE_MAX_COURSES })}
      </p>
    {/if}
  </section>
</div>

<AddCoursesDialog
  bind:open={isAddDialogOpen}
  courses={orgCourses}
  {courseIds}
  maxCourses={COURSE_MERGE_MAX_COURSES}
  onAdd={onAddCourses}
/>
