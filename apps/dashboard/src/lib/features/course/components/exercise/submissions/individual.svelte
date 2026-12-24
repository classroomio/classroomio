<script lang="ts">
  import { Spinner } from '@cio/ui/base/spinner';
  import { ExerciseQuestion } from '@cio/ui';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
  import { Badge } from '@cio/ui/base/badge';
  import QuestionTimeCoachMark from './question-time-coach-mark.svelte';
  import * as Select from '@cio/ui/base/select';
  import { Empty } from '@cio/ui/custom/empty';
  import ClipboardListIcon from '@lucide/svelte/icons/clipboard-list';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { onMount, untrack } from 'svelte';

  import { getQuestionsForSection, questionnaire } from '../store';
  import { t } from '$lib/utils/functions/translations';
  import type { Question } from '$features/course/types';
  import type { AnswerData } from '@cio/question-types';
  import { toExerciseQuestionModel } from '../question-type-utils';
  import { getExerciseQuestionLabels } from '../question-labels';
  import { getExerciseSectionDisplayTitle } from '$features/course/utils/exercise-section-utils';
  import {
    shouldCompleteExerciseFromSubmission,
    type ExerciseSubmissionStudentGroup
  } from '$features/course/utils/exercise-progression-utils';
  import type { SubmissionListItem } from '$features/course/utils/types';
  import { isQuestionTimingEnabled, questionTimeLabel } from '$features/course/utils/question-time-utils';

  interface Props {
    isLoading?: boolean;
    submissionGroups?: ExerciseSubmissionStudentGroup[];
    enrolledStudentKeys?: string[];
  }

  let { isLoading = $bindable(false), submissionGroups = [], enrolledStudentKeys = [] }: Props = $props();

  let studentSelected = $state(0);
  let selectedAttemptByStudentKey = $state<Record<string, number>>({});
  let hasNoSubmission = $state(false);

  function resolveStudentIndex(studentKeyParam: string | null): number | null {
    if (!studentKeyParam) return 0;

    const matchingIndex = submissionGroups.findIndex((group) => group.studentKey === studentKeyParam);

    return matchingIndex >= 0 ? matchingIndex : null;
  }

  function applyStudentParam(studentKeyParam: string | null) {
    const nextIndex = resolveStudentIndex(studentKeyParam);
    if (nextIndex !== null) {
      studentSelected = nextIndex;
      hasNoSubmission = false;
      return;
    }

    // A param that belongs to a real course student covers them only when they
    // genuinely have no submission. Anything else (stale, malformed, or foreign
    // profile IDs) falls back to the first submitter so the URL does not
    // misreport a student as having no submission.
    if (studentKeyParam && enrolledStudentKeys.includes(studentKeyParam)) {
      studentSelected = 0;
      hasNoSubmission = true;
      return;
    }
    studentSelected = 0;
    hasNoSubmission = false;
  }

  function applyAttemptParam(attemptId: string): boolean {
    const owningGroupIndex = submissionGroups.findIndex((group) =>
      group.attempts.some((attempt) => attempt.submission.id === attemptId)
    );
    if (owningGroupIndex < 0) return false;

    const group = submissionGroups[owningGroupIndex];
    const attemptIndex = group.attempts.findIndex((attempt) => attempt.submission.id === attemptId);
    if (attemptIndex < 0) return false;

    const currentIndex = selectedAttemptByStudentKey[group.studentKey];
    studentSelected = owningGroupIndex;
    hasNoSubmission = false;

    if (currentIndex !== attemptIndex) {
      selectedAttemptByStudentKey = {
        ...selectedAttemptByStudentKey,
        [group.studentKey]: attemptIndex
      };
    }

    return true;
  }

  function applyReviewParams() {
    const attemptId = page.url.searchParams.get('attempt');
    const appliedAttempt = attemptId ? applyAttemptParam(attemptId) : false;
    if (appliedAttempt) return;

    applyStudentParam(page.url.searchParams.get('student'));
  }

  onMount(() => {
    applyReviewParams();
  });

  // URL -> state: hydrate when the student or attempt param changes.
  $effect(() => {
    page.url.searchParams.get('student');
    page.url.searchParams.get('attempt');
    submissionGroups;
    enrolledStudentKeys;
    untrack(() => {
      applyReviewParams();
    });
  });

  // state -> URL: keep ?student= in sync so the open student is deep-linkable.
  $effect(() => {
    if (hasNoSubmission) return;

    // Don't touch the URL when on the summary tab — the parent
    // component owns submission/student URL state for non-individual views.
    const activeSubmission = page.url.searchParams.get('submission') ?? 'summary';
    if (activeSubmission !== 'individual') return;

    const currentStudent = page.url.searchParams.get('student') ?? '';
    const selectedStudent = submissionGroups[studentSelected]?.studentKey ?? '';
    if (!selectedStudent || currentStudent === selectedStudent) return;

    untrack(() => {
      const url = new URL(page.url);
      url.searchParams.set('student', selectedStudent);
      url.searchParams.delete('attempt');
      goto(`${url.pathname}${url.search}`, {
        replaceState: true,
        keepFocus: true,
        noScroll: true
      });
    });
  });

  const questionLabels = $derived(getExerciseQuestionLabels());
  const sectionFallbackTitle = $derived($t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'));
  const activeSections = $derived(
    [...($questionnaire.sections ?? [])].filter((section) => !section.deletedAt).sort((a, b) => a.order - b.order)
  );
  const hasSectionGroups = $derived(activeSections.length > 0);
  const emptyTimeHint = $derived(
    isQuestionTimingEnabled(hasSectionGroups, $questionnaire.sectionDisplayMode)
      ? $t('course.navItem.lessons.exercises.all_exercises.analytics.individual.time_empty')
      : undefined
  );

  function toNumericQuestionId(question: Question): number | null {
    const numericId = Number(question.id);
    return Number.isNaN(numericId) ? null : numericId;
  }

  function getStudentAnswerForQuestion(submission: SubmissionListItem, question: Question): AnswerData | undefined {
    if (!submission?.answers) return undefined;

    const questionId = toNumericQuestionId(question);
    if (questionId === null) return undefined;

    const submittedAnswer = submission.answers.find((answer) => answer.questionId === questionId);
    if (
      !submittedAnswer?.answerData ||
      typeof submittedAnswer.answerData !== 'object' ||
      !('type' in submittedAnswer.answerData)
    )
      return undefined;

    return submittedAnswer.answerData;
  }

  function getQuestionTimeLabel(submission: SubmissionListItem, question: Question): string | undefined {
    const questionId = toNumericQuestionId(question);
    if (questionId === null) return undefined;

    const answer = submission.answers?.find((item) => item.questionId === questionId);

    return questionTimeLabel(answer?.timeSpentSeconds);
  }

  function submissionHasTimedAnswers(submission: SubmissionListItem): boolean {
    return submission.answers?.some((answer) => questionTimeLabel(answer.timeSpentSeconds) !== undefined) ?? false;
  }

  function getSectionScore(submission: SubmissionListItem, questions: Question[]) {
    return questions.reduce((total, question) => {
      const questionId = toNumericQuestionId(question);
      if (questionId === null) return total;

      const answer = submission.answers.find((item) => item.questionId === questionId);
      return total + (answer?.point ?? 0);
    }, 0);
  }

  function getSectionMaxPoints(questions: Question[]) {
    return questions.reduce((total, question) => total + Number(question.points ?? 0), 0);
  }

  function getTotalScore(submission: SubmissionListItem) {
    const submissionTotal = Number(
      (submission as SubmissionListItem & { total?: number | string | null }).total ?? NaN
    );
    if (Number.isFinite(submissionTotal)) return submissionTotal;

    return submission.answers.reduce((total, answer) => total + Number(answer.point ?? 0), 0);
  }

  function getTotalPossiblePoints() {
    return getSectionMaxPoints($questionnaire.questions.filter((question) => !question.deletedAt));
  }

  function formatSubmittedAt(submission: SubmissionListItem) {
    const createdAt = (submission as SubmissionListItem & { createdAt?: string | Date | null }).createdAt;
    if (!createdAt) return t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.date_unknown');

    return new Date(createdAt).toLocaleString();
  }

  function getStatusLabel(submission: SubmissionListItem & { gradingState?: string | null }) {
    if (submission.gradingState === 'awaiting_manual') {
      return t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.status_awaiting_manual');
    }

    if (submission.gradingState === 'completed' || submission.statusId === 3) {
      return t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.status_completed');
    }

    return t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.status_pending');
  }

  function getAttemptPassLabel(submission: SubmissionListItem & { gradingState?: string | null }) {
    const completionPolicy = $questionnaire.completionPolicy ?? 'submitted';

    if (completionPolicy === 'none') {
      return t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.optional');
    }

    return didAttemptCompleteExercise(submission)
      ? completionPolicy === 'submitted'
        ? t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.counts_as_complete')
        : t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.passed')
      : t.get('course.navItem.lessons.exercises.all_exercises.analytics.individual.not_passed');
  }

  function didAttemptCompleteExercise(submission: SubmissionListItem & { gradingState?: string | null }) {
    return shouldCompleteExerciseFromSubmission({
      completionPolicy: $questionnaire.completionPolicy,
      passThreshold: $questionnaire.passThreshold,
      totalPossiblePoints: getTotalPossiblePoints(),
      submission
    });
  }

  function getSelectedGroup() {
    return submissionGroups[studentSelected] ?? submissionGroups[0];
  }

  function getSelectedAttemptIndex(group: ExerciseSubmissionStudentGroup) {
    const selectedAttemptIndex = selectedAttemptByStudentKey[group.studentKey] ?? group.attempts.length - 1;
    if (selectedAttemptIndex < 0 || selectedAttemptIndex >= group.attempts.length) return group.attempts.length - 1;

    return selectedAttemptIndex;
  }

  function selectAttempt(group: ExerciseSubmissionStudentGroup, value: string) {
    const selectedAttemptIndex = Number(value);
    if (Number.isNaN(selectedAttemptIndex)) return;

    const submissionId = group.attempts[selectedAttemptIndex]?.submission.id ?? '';
    selectedAttemptByStudentKey = {
      ...selectedAttemptByStudentKey,
      [group.studentKey]: selectedAttemptIndex
    };

    if (!submissionId || page.url.searchParams.get('attempt') === submissionId) return;

    const url = new URL(page.url);
    url.searchParams.set('attempt', submissionId);
    url.searchParams.set('student', group.studentKey);
    void goto(`${url.pathname}${url.search}`, {
      replaceState: true,
      keepFocus: true,
      noScroll: true
    });
  }
</script>

{#if isLoading}
  <Spinner />
{:else if submissionGroups?.length}
  <div class="mt-2 mb-5 flex w-full gap-1 overflow-auto">
    {#each submissionGroups as studentGroup, i (studentGroup.studentKey)}
      <button
        onclick={() => {
          studentSelected = i;
          hasNoSubmission = false;
        }}
        class="flex w-20 cursor-pointer flex-col items-center"
      >
        <div
          class={`flex h-12 w-12 items-center justify-center rounded-full ${
            !hasNoSubmission && studentSelected == i ? 'border-[3px] border-blue-500' : ''
          }`}
        >
          <UserAvatar
            src={studentGroup.studentAvatarUrl}
            alt={$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.student_avatar')}
            class="m-1 size-10"
          />
        </div>
        <p class="line-clamp-2 w-20 leading-4 whitespace-pre-wrap">
          {studentGroup.studentName}
        </p>
      </button>
    {/each}
  </div>

  {#if hasNoSubmission}
    <Empty
      title={$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.no_submission_title')}
      description={$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.no_submission_description')}
      icon={ClipboardListIcon}
      variant="page"
    />
  {:else}
    {@const selectedGroup = getSelectedGroup()}
    {#if selectedGroup}
      {@const selectedAttemptIndex = getSelectedAttemptIndex(selectedGroup)}
      {@const selectedAttempt = selectedGroup.attempts[selectedAttemptIndex]}
      {@const selectedSubmission = selectedAttempt.submission}
      <div class="mb-4 flex flex-col gap-3 md:flex-row md:items-end md:justify-between">
        <div>
          <p class="font-medium">
            {$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.answers_for', {
              name: selectedGroup.studentName
            })}
          </p>
          <p class="ui:text-muted-foreground text-sm">
            {$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.attempts_count', {
              count: selectedGroup.attempts.length
            })}
          </p>
        </div>

        <div class="w-full md:w-80">
          <Select.Root
            type="single"
            value={String(selectedAttemptIndex)}
            onValueChange={(value) => selectAttempt(selectedGroup, value)}
          >
            <Select.Trigger class="w-full">
              {$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.attempt_label', {
                number: selectedAttempt.attemptNumber
              })}
              -
              {getStatusLabel(selectedSubmission)}
            </Select.Trigger>
            <Select.Content>
              {#each selectedGroup.attempts as attempt, attemptIndex (attempt.submission.id)}
                {@const attemptScore = getTotalScore(attempt.submission)}
                <Select.Item value={String(attemptIndex)}>
                  {$t('course.navItem.lessons.exercises.all_exercises.analytics.individual.attempt_label', {
                    number: attempt.attemptNumber
                  })}
                  -
                  {formatSubmittedAt(attempt.submission)}
                  -
                  {getStatusLabel(attempt.submission)}
                  -
                  {attemptScore}/{getTotalPossiblePoints()}
                  -
                  {getAttemptPassLabel(attempt.submission)}
                </Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        </div>
      </div>

      <div class="mb-4 flex flex-wrap items-center gap-2">
        <Badge variant="outline">{getStatusLabel(selectedSubmission)}</Badge>
        <Badge variant="secondary">
          {getTotalScore(selectedSubmission)}/{getTotalPossiblePoints()}
          {$t('course.navItem.lessons.exercises.all_exercises.view_mode.points')}
        </Badge>
        <Badge variant={didAttemptCompleteExercise(selectedSubmission) ? 'success' : 'warning'}>
          {getAttemptPassLabel(selectedSubmission)}
        </Badge>
      </div>

      {#if hasSectionGroups}
        <div class="space-y-8">
          {#each activeSections as section, sectionIndex (section.id)}
            {@const sectionQuestions = getQuestionsForSection($questionnaire.questions, section.id)}
            <section class="space-y-4">
              <ExerciseQuestion.SectionHeader
                title={getExerciseSectionDisplayTitle({
                  title: section.title,
                  sectionNumber: sectionIndex + 1,
                  sectionLabel: sectionFallbackTitle
                })}
                description={section.description}
                sectionNumber={sectionIndex + 1}
                totalSections={activeSections.length}
                colorTheme={section.colorTheme}
                questionCount={sectionQuestions.length}
                totalPoints={getSectionMaxPoints(sectionQuestions)}
                labels={{
                  section: $t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'),
                  questions: $t('course.navItem.lessons.exercises.all_exercises.view_mode.questions'),
                  points: $t('course.navItem.lessons.exercises.all_exercises.view_mode.points')
                }}
              />

              {#each sectionQuestions as q, i (`${q.id}-${i}`)}
                <div class="relative pb-4">
                  <ExerciseQuestion.QuestionRenderer
                    contract={{
                      mode: 'review',
                      question: toExerciseQuestionModel(q),
                      answer: getStudentAnswerForQuestion(selectedSubmission, q),
                      labels: questionLabels,
                      disabled: true
                    }}
                    questionNumber={i + 1}
                    questionNumberActive={false}
                    meta={getQuestionTimeLabel(selectedSubmission, q)}
                    {emptyTimeHint}
                  />
                  {#if sectionIndex === 0 && i === 0 && submissionHasTimedAnswers(selectedSubmission)}
                    <QuestionTimeCoachMark
                      class="ui:top-10"
                      arrowClass="ui:right-6"
                      testId="question-time-coach-mark"
                    />
                  {/if}
                </div>
              {/each}

              <p class="border-t pt-2 text-sm font-medium">
                {getSectionScore(selectedSubmission, sectionQuestions)}/{getSectionMaxPoints(sectionQuestions)}
                {$t('course.navItem.lessons.exercises.all_exercises.view_mode.points')}
              </p>
            </section>
          {/each}
        </div>
      {:else if $questionnaire.questions}
        {#each $questionnaire.questions as q, i (`${q.id}-${i}`)}
          <div class="relative pb-4">
            <ExerciseQuestion.QuestionRenderer
              contract={{
                mode: 'review',
                question: toExerciseQuestionModel(q),
                answer: getStudentAnswerForQuestion(selectedSubmission, q),
                labels: questionLabels,
                disabled: true
              }}
              questionNumber={i + 1}
              questionNumberActive={false}
              meta={getQuestionTimeLabel(selectedSubmission, q)}
              {emptyTimeHint}
            />
            {#if i === 0 && submissionHasTimedAnswers(selectedSubmission)}
              <QuestionTimeCoachMark class="ui:top-10" arrowClass="ui:right-6" testId="question-time-coach-mark" />
            {/if}
          </div>
        {/each}
      {/if}
    {/if}
  {/if}
{/if}
