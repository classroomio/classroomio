<script lang="ts">
  import { resolve } from '$app/paths';
  import * as Alert from '@cio/ui/base/alert';
  import * as Item from '@cio/ui/base/item';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import type { CourseMergePlan, CourseMergeStatus } from '../utils/types';

  interface Props {
    merge: CourseMergeStatus;
    plan: CourseMergePlan;
    title: string;
  }

  let { merge, plan, title }: Props = $props();

  const cohortCount = $derived(
    plan.courses.reduce((sum, course) => sum + course.cohorts.length, 0) +
      plan.copies.filter((copy) => copy.needsCohort).length
  );
  const studentCount = $derived(plan.courses.reduce((sum, course) => sum + course.studentCount, 0));
  const undoDate = $derived(merge.undoUntil ? new Date(merge.undoUntil).toLocaleDateString() : '');
</script>

<div class="flex flex-col gap-6">
  <h2 class="text-lg font-semibold">{$t('course.merge.result.title')}</h2>

  <Item.Root variant="outline">
    <Item.Content>
      <Item.Title>{title}</Item.Title>
      <Item.Description>
        {$t('course.merge.result.summary', { cohorts: cohortCount, students: studentCount })}
      </Item.Description>
    </Item.Content>
    <Item.Actions>
      <Button size="sm" href={resolve(`/courses/${merge.primaryCourseId}`, {})}>{$t('course.merge.result.open')}</Button
      >
    </Item.Actions>
  </Item.Root>

  <Alert.Root variant="information">
    <Alert.Description>{$t('course.merge.result.undo_note', { date: undoDate })}</Alert.Description>
  </Alert.Root>
</div>
