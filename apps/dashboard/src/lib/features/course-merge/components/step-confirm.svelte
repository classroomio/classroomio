<script lang="ts">
  import { CheckboxField } from '@cio/ui/custom/checkbox-field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { t } from '$lib/utils/functions/translations';
  import { movingStudentCount } from '../utils/merge-utils';
  import type { CourseMergePlan } from '../utils/types';

  interface Props {
    plan: CourseMergePlan;
    title: string;
    confirmed: boolean;
  }

  let { plan, title = $bindable(), confirmed = $bindable() }: Props = $props();

  const gainedCount = $derived(plan.copies.reduce((sum, copy) => sum + copy.gainedItemCount, 0));
  const finalTitle = $derived(
    title.trim() || (plan.courses.find((course) => course.id === plan.primaryCourseId)?.title ?? '')
  );
</script>

<div class="flex flex-col gap-6">
  <InputField label={$t('course.merge.confirm.name_label')} bind:value={title} isRequired testId="course-merge-title" />

  <ul class="ui:text-muted-foreground flex list-disc flex-col gap-1.5 pl-5 text-sm">
    <li>{$t('course.merge.confirm.summary_courses', { count: plan.courses.length, course: finalTitle })}</li>
    <li>
      {$t('course.merge.confirm.summary_students', {
        count: movingStudentCount(plan),
        submissions: plan.activity.submissions,
        completions: plan.activity.completions
      })}
    </li>
    {#if gainedCount > 0}
      <li>{$t('course.merge.confirm.summary_gains', { count: gainedCount })}</li>
    {/if}
    <li>{$t('course.merge.confirm.summary_archived')}</li>
    <li>{$t('course.merge.confirm.summary_undo')}</li>
  </ul>

  <CheckboxField name="course-merge-confirm" label={$t('course.merge.confirm.checkbox')} bind:checked={confirmed} />
</div>
