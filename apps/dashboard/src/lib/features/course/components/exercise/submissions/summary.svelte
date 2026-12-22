<script lang="ts">
  import { browser } from '$app/environment';
  import { page } from '$app/state';
  import { Spinner } from '@cio/ui/base/spinner';
  import { ExerciseQuestion } from '@cio/ui';

  import { submissions } from './store';
  import { getQuestionsForSection, questionnaire } from '../store';
  import { t } from '$lib/utils/functions/translations';
  import type { Question } from '$features/course/types';
  import type { ExerciseSubmissions } from './types';
  import type { AnswerData, ExerciseQuestionLabels, ExerciseSubmissionModel } from '@cio/question-types';
  import { getExerciseQuestionContractKey } from '@cio/question-types';
  import { toExerciseQuestionModel } from '../question-type-utils';
  import { getExerciseSectionDisplayTitle } from '$features/course/utils/exercise-section-utils';
  import {
    isQuestionTimingEnabled,
    questionTimeLabel,
    summarizeQuestionTimes
  } from '$features/course/utils/question-time-utils';
  import { QUESTION_TIME_MIN_STUDENTS } from '@cio/utils/constants/question-time';

  interface Props {
    isLoading?: boolean;
  }

  let { isLoading = $bindable(true) }: Props = $props();
  const sectionFallbackTitle = $derived($t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'));

  function toAnswerData(answerData: unknown): AnswerData | null {
    if (!answerData || typeof answerData !== 'object' || !('type' in answerData)) return null;
    return answerData as AnswerData;
  }

  function studentReviewHref(profileId: string, submissionId: string): string {
    const url = new URL(page.url);
    url.searchParams.set('tab', 'submissions');
    url.searchParams.set('submission', 'individual');
    url.searchParams.set('student', profileId);
    if (submissionId) url.searchParams.set('attempt', submissionId);

    return `${url.pathname}${url.search}`;
  }

  function toSubmissionModel(submission: ExerciseSubmissions): ExerciseSubmissionModel {
    const profileId = submission.groupmember?.profile.id ?? '';
    const submissionId = submission.id ?? '';
    const studentName = submission.groupmember?.profile.fullname;
    const studentAvatarUrl = submission.groupmember?.profile.avatarUrl;
    const studentHref = profileId ? studentReviewHref(profileId, submissionId) : undefined;
    const answers = submission.answers.map((answer) => ({
      questionId: answer.questionId,
      answerData: toAnswerData(answer.answerData)
    }));

    return {
      id: submission.id,
      studentName,
      studentAvatarUrl,
      studentProfileId: profileId || undefined,
      submittedAt: submission.createdAt,
      studentHref,
      answers
    };
  }

  const submissionLabels = $derived.by(
    (): ExerciseQuestionLabels => ({
      'submission.common.no_answer': $t('course.navItem.lessons.exercises.all_exercises.analytics.individual.no'),
      'submission.common.other': $t('course.navItem.lessons.exercises.all_exercises.analytics.summary.other'),
      'submission.chart.responses': $t('course.navItem.lessons.exercises.all_exercises.analytics.summary.attempts'),
      'submission.chart.no_data': $t('course.navItem.lessons.exercises.all_exercises.analytics.summary.no_responses'),
      'submission.list.responses': $t('course.navItem.lessons.exercises.all_exercises.analytics.summary.attempts'),
      'submission.list.no_responses': $t(
        'course.navItem.lessons.exercises.all_exercises.analytics.summary.no_responses'
      ),
      'submission.list.unknown_student': $t(
        'course.navItem.lessons.exercises.all_exercises.analytics.summary.unknown_student'
      ),
      'submission.list.no_file': $t('course.navItem.lessons.exercises.all_exercises.analytics.summary.no_file')
    })
  );

  const submissionModels = $derived($submissions.map((submission) => toSubmissionModel(submission)));

  const submissionQuestions = $derived(
    $questionnaire.questions
      .filter((question) => !question.deletedAt)
      .map((question) => toExerciseQuestionModel(question))
  );
  const activeSections = $derived(
    [...($questionnaire.sections ?? [])].filter((section) => !section.deletedAt).sort((a, b) => a.order - b.order)
  );
  const hasSectionGroups = $derived(activeSections.length > 0);
  const isTimed = $derived(isQuestionTimingEnabled(hasSectionGroups, $questionnaire.sectionDisplayMode));
  const questionTimes = $derived.by(() => {
    const summaryByQuestionId = summarizeQuestionTimes($submissions);
    const medianLabelByKey: Record<string, string> = {};
    const emptyHintByKey: Record<string, string> = {};

    for (const question of $questionnaire.questions) {
      const summary = summaryByQuestionId.get(String(question.id));
      const time = questionTimeLabel(summary?.medianSeconds);
      const questionKey = getExerciseQuestionContractKey(toExerciseQuestionModel(question));

      if (time) {
        medianLabelByKey[questionKey] = $t(
          'course.navItem.lessons.exercises.all_exercises.analytics.summary.median_time',
          {
            time
          }
        );
      } else if (isTimed) {
        emptyHintByKey[questionKey] = $t(
          'course.navItem.lessons.exercises.all_exercises.analytics.summary.median_time_empty',
          {
            required: QUESTION_TIME_MIN_STUDENTS,
            timed: summary?.timedCount ?? 0
          }
        );
      }
    }

    return { medianLabelByKey, emptyHintByKey };
  });

  function getSectionPoints(questions: Question[]) {
    return questions.reduce((total, question) => total + Number(question.points ?? 0), 0);
  }
</script>

{#if isLoading}
  <Spinner />
{:else if browser}
  <div class="flex flex-col gap-6">
    <p class="mb-3 text-2xl">
      {$t('course.navItem.lessons.exercises.all_exercises.analytics.summary.question_chart')}
    </p>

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
              totalPoints={getSectionPoints(sectionQuestions)}
              labels={{
                section: $t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'),
                questions: $t('course.navItem.lessons.exercises.all_exercises.view_mode.questions'),
                points: $t('course.navItem.lessons.exercises.all_exercises.view_mode.points')
              }}
            />

            <ExerciseQuestion.QuestionList
              contract={{
                mode: 'submission',
                questions: sectionQuestions.map((question) => toExerciseQuestionModel(question)),
                submissions: submissionModels,
                labels: submissionLabels,
                disabled: true
              }}
              metaByKey={questionTimes.medianLabelByKey}
              emptyTimeHintByKey={questionTimes.emptyHintByKey}
            />
          </section>
        {/each}
      </div>
    {:else}
      <ExerciseQuestion.QuestionList
        contract={{
          mode: 'submission',
          questions: submissionQuestions,
          submissions: submissionModels,
          labels: submissionLabels,
          disabled: true
        }}
        metaByKey={questionTimes.medianLabelByKey}
        emptyTimeHintByKey={questionTimes.emptyHintByKey}
      />
    {/if}
  </div>
{/if}
