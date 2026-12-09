<script lang="ts">
  import * as Table from '@cio/ui/base/table';
  import { t } from '$lib/utils/functions/translations';
  import { getWrittenQuestionNumbers } from '$features/course/utils/presented-order-utils';
  import { questionnaire } from '../store';
  import { submissions } from './store';

  const writtenQuestionNumbers = $derived(
    getWrittenQuestionNumbers($questionnaire.questions, $questionnaire.sections ?? [])
  );

  const rows = $derived.by(() => {
    const attemptCountByStudent = new Map<string, number>();

    return [...$submissions]
      .sort((left, right) => String(left.createdAt).localeCompare(String(right.createdAt)))
      .flatMap((submission) => {
        const studentId = submission.groupmember?.profile.id ?? submission.id;
        const attempt = (attemptCountByStudent.get(studentId) ?? 0) + 1;
        attemptCountByStudent.set(studentId, attempt);
        if (!submission.presentedOrder) return [];

        return [
          {
            id: submission.id,
            student: submission.groupmember?.profile.fullname ?? '',
            attempt,
            order: submission.presentedOrder.questions
              .map((questionId) => writtenQuestionNumbers.get(String(questionId)))
              .filter((questionNumber) => questionNumber !== undefined)
          }
        ];
      })
      .sort((left, right) => left.student.localeCompare(right.student) || left.attempt - right.attempt);
  });

  const positionCount = $derived(Math.max(0, ...rows.map((row) => row.order.length)));
</script>

{#if rows.length > 0}
  <div class="space-y-3">
    <div>
      <p class="text-2xl">{$t('course.navItem.lessons.exercises.all_exercises.order_table_heading')}</p>
      <p class="ui:text-muted-foreground text-sm">
        {$t('course.navItem.lessons.exercises.all_exercises.order_table_description')}
      </p>
    </div>

    <div class="overflow-x-auto rounded-md border">
      <Table.Root>
        <Table.Header>
          <Table.Row>
            <Table.Head>{$t('course.navItem.lessons.exercises.all_exercises.order_table_student')}</Table.Head>
            <Table.Head>{$t('course.navItem.lessons.exercises.all_exercises.order_table_attempt')}</Table.Head>
            {#each Array.from({ length: positionCount }, (_, position) => position + 1) as position (position)}
              <Table.Head class="text-center tabular-nums">{position}</Table.Head>
            {/each}
          </Table.Row>
        </Table.Header>
        <Table.Body>
          {#each rows as row (row.id)}
            <Table.Row>
              <Table.Cell class="whitespace-nowrap">{row.student}</Table.Cell>
              <Table.Cell class="tabular-nums">{row.attempt}</Table.Cell>
              {#each row.order as questionNumber, position (position)}
                <Table.Cell class="text-center tabular-nums">{questionNumber}</Table.Cell>
              {/each}
            </Table.Row>
          {/each}
        </Table.Body>
      </Table.Root>
    </div>
  </div>
{/if}
