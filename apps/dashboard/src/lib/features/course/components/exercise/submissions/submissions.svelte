<script lang="ts">
  import * as Tabs from '@cio/ui/base/tabs';
  import { Empty } from '@cio/ui/custom/empty';
  import ClipboardListIcon from '@lucide/svelte/icons/clipboard-list';
  import Summary from './summary.svelte';
  import Individual from './individual.svelte';
  import { ExerciseOriginalityOverview } from '$features/originality';
  import { submissions } from './store';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { untrack } from 'svelte';
  import { t } from '$lib/utils/functions/translations';
  import type { ExerciseSubmissions } from './types';
  import type { SubmissionListItem } from '$features/course/utils/types';
  import { groupSubmissionsByStudentAndAttempt } from '$features/course/utils/exercise-progression-utils';

  interface Props {
    exerciseId: string;
    submissions: SubmissionListItem[];
    enrolledStudentKeys?: string[];
  }

  let { exerciseId = $bindable(''), submissions: submissionsData, enrolledStudentKeys = [] }: Props = $props();

  type SubmissionTab = 'summary' | 'individual' | 'originality';

  function normalizeSubmissionTab(tabParam: string | null): SubmissionTab {
    if (tabParam === 'individual' || tabParam === 'originality') {
      return tabParam;
    }

    return 'summary';
  }

  let currentTab = $derived(normalizeSubmissionTab(page.url.searchParams.get('submission')));
  const submissionGroups = $derived(groupSubmissionsByStudentAndAttempt(submissionsData));

  $effect(() => {
    const currentSubmission = page.url.searchParams.get('submission') ?? '';
    if (currentSubmission === currentTab) return;

    if ((page.url.searchParams.get('tab') ?? '') !== 'submissions') return;

    untrack(() => {
      const url = new URL(page.url);
      url.searchParams.set('submission', currentTab);

      if (currentTab !== 'individual') {
        url.searchParams.delete('student');
        url.searchParams.delete('attempt');
      }

      goto(`${url.pathname}${url.search}`, {
        replaceState: true,
        keepFocus: true,
        noScroll: true
      });
    });
  });

  function normalizeSubmissions(items: SubmissionListItem[]): ExerciseSubmissions[] {
    return items.map(
      (submission): ExerciseSubmissions => ({
        id: submission.id,
        statusId: submission.statusId ?? 1,
        createdAt: typeof submission.createdAt === 'string' ? submission.createdAt : null,
        groupmember: submission.groupmember?.profile
          ? {
              profile: {
                id: submission.groupmember.profile.id ?? '',
                fullname: submission.groupmember.profile.fullname ?? '',
                avatarUrl: submission.groupmember.profile.avatarUrl ?? ''
              }
            }
          : null,
        answers: (submission.answers || []).map((answer) => ({
          id: answer.id,
          questionId: answer.questionId,
          answerData: answer.answerData,
          point: answer.point ?? 0,
          submissionId: answer.submissionId ?? submission.id,
          groupMemberId: answer.groupMemberId ?? ''
        }))
      })
    );
  }

  $effect(() => {
    submissions.set(normalizeSubmissions(submissionsData));
  });
</script>

{#if $submissions.length > 0}
  <Tabs.Root bind:value={currentTab} class="w-full">
    <Tabs.List class="grid w-full max-w-md grid-cols-3">
      <Tabs.Trigger value="summary">
        {$t('course.navItem.lessons.exercises.all_exercises.analytics.summary.heading')}
      </Tabs.Trigger>
      <Tabs.Trigger value="individual">
        {$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.heading')}
      </Tabs.Trigger>
      <Tabs.Trigger value="originality" data-testid="exercise-submissions-originality-tab">
        {$t('originality.overview.tab')}
      </Tabs.Trigger>
    </Tabs.List>

    <Tabs.Content value="summary" class="pt-2">
      <Summary isLoading={false} />
    </Tabs.Content>

    <Tabs.Content value="individual" class="pt-2">
      <Individual isLoading={false} {submissionGroups} {enrolledStudentKeys} />
    </Tabs.Content>

    <Tabs.Content value="originality" class="pt-2">
      {#if page.params.id && exerciseId}
        <ExerciseOriginalityOverview
          courseId={page.params.id}
          {exerciseId}
          returnTo={`${page.url.pathname}${page.url.search}`}
        />
      {/if}
    </Tabs.Content>
  </Tabs.Root>
{:else}
  <Empty
    title={$t('course.navItem.lessons.exercises.all_exercises.analytics.empty_title')}
    description={$t('course.navItem.lessons.exercises.all_exercises.analytics.empty_description')}
    icon={ClipboardListIcon}
    variant="page"
  />
{/if}
