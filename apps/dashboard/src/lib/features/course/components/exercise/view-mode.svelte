<script lang="ts">
  import { get } from 'svelte/store';
  import { onDestroy, onMount, untrack } from 'svelte';
  import { MediaQuery } from 'svelte/reactivity';
  import { fly } from 'svelte/transition';
  import { cubicInOut } from 'svelte/easing';
  import { courseApi } from '$features/course/api';
  import {
    getQuestionsForSection,
    hasSections,
    questionnaire,
    questionnaireMetaData,
    resetStudentExerciseTake
  } from './store';
  import Preview from './preview.svelte';
  import ExerciseDescription from './exercise-description.svelte';
  import { ExerciseQuestion } from '@cio/ui';
  import * as Alert from '@cio/ui/base/alert';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Sheet from '@cio/ui/base/sheet';
  import { RoleBasedSecurity } from '$features/ui';
  import { Empty } from '@cio/ui/custom/empty';
  import FileQuestionIcon from '@lucide/svelte/icons/file-question';
  import { Progress } from '@cio/ui/base/progress';
  import { getExerciseQuestionContractKey } from '@cio/question-types';
  import { STATUS } from './constants';
  import { filterOutDeleted } from './functions';
  import { formatAnswers } from '$features/course/utils/functions';
  import {
    getTextareaAnswerCharacterCount,
    toApiPayload,
    type AnswerData,
    type ExerciseQuestionVideoRecordingUploader,
    validateTextareaAnswer
  } from '@cio/question-types';
  import { exerciseApi, presignApi } from '$features/course/api';
  import type { SubmissionListItem } from '$features/course/utils/types';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { toggleConfetti } from '$features/ui/confetti/store';
  import { ContentType } from '@cio/utils/constants/content';
  import { openCourseCompletionIfDone } from '$features/course/utils/toggle-lesson-completion';
  import { isSelfPacedLikeCourse } from '$features/course/utils/compliance-utils';
  import { toExerciseQuestionModel } from './question-type-utils';
  import { getExerciseQuestionLabels } from './question-labels';
  import { getExerciseSectionDisplayTitle } from '$features/course/utils/exercise-section-utils';
  import { shouldCompleteExerciseFromSubmission } from '$features/course/utils/exercise-progression-utils';
  import axios from 'axios';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import ChevronLeftIcon from '@lucide/svelte/icons/chevron-left';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import InfoIcon from '@lucide/svelte/icons/info';
  import XIcon from '@lucide/svelte/icons/x';
  import type { Question } from '$features/course/types';
  import { getResolvedUploadLimits } from '$lib/utils/config/upload-limits-context';
  import type { TExerciseSubmissionCreate } from '@cio/utils/validation/exercise';
  import { QuestionTimer } from '$features/course/utils/question-timer';
  import { hasNewerForeignCheckpoint, isQuestionTimingEnabled } from '$features/course/utils/question-time-utils';
  import { profile } from '$lib/utils/store/user';

  interface Props {
    preview?: boolean;
    exerciseId?: string;
    isFetchingExercise?: boolean;
    /** Current user's submissions (ordered by attempt) */
    mySubmissions?: SubmissionListItem[];
  }

  let { preview = false, exerciseId = '', isFetchingExercise = false, mySubmissions = [] }: Props = $props();

  const uploadLimits = getResolvedUploadLimits();
  const platformMaxFileSizeMb = uploadLimits.exerciseFileMb;

  let isSubmitting = $state(false);
  /** When true, do not re-apply a past submission over a fresh take (Try again). */
  let skipHydrateFromSubmissions = $state(false);
  let isLoadingAutoSavedData = $state(false);
  let alreadyCheckedAutoSavedData = $state(false);
  let prevExerciseId = $state('');
  let slideDirection = $state<'next' | 'prev'>('next');
  let selectedTryIndex = $state(-1);
  let isInstructionsOpen = $state(false);
  let feedbackElement = $state<HTMLElement | null>(null);
  let isFeedbackTruncated = $state(false);
  let isFeedbackSheetOpen = $state(false);
  const questionTimer = new QuestionTimer();
  const checkpointOwnerId =
    typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random()}`;
  let lastWrittenCheckpointSavedAt = 0;
  let warnedForeignCheckpointSavedAt = 0;
  let takeGeneration = 0;

  $effect(() => {
    void $questionnaireMetaData.comment;
    if (!feedbackElement) return;

    isFeedbackTruncated = feedbackElement.scrollHeight > feedbackElement.clientHeight;
  });
  const isWideScreen = new MediaQuery('(min-width: 1280px)');
  const questionLabels = $derived(getExerciseQuestionLabels());
  const sectionFallbackTitle = $derived($t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'));

  /** Submissions created in this session — the `mySubmissions` prop only refreshes on page load. */
  let localSubmissions = $state<SubmissionListItem[]>([]);

  const submissionList = $derived.by(() => {
    const loadedSubmissions = Array.isArray(mySubmissions) ? mySubmissions : [];
    const newSubmissions = localSubmissions.filter(
      (localSubmission) => !loadedSubmissions.some((loadedSubmission) => loadedSubmission.id === localSubmission.id)
    );
    return [...loadedSubmissions, ...newSubmissions];
  });

  /** Attempt currently shown: -1 means "latest" (e.g. right after submitting). */
  const viewedAttemptIndex = $derived(selectedTryIndex >= 0 ? selectedTryIndex : submissionList.length - 1);

  const isTakingQuestions = $derived(
    !preview &&
      $questionnaire.questions.length > 0 &&
      !$questionnaireMetaData.isFinished &&
      $questionnaireMetaData.currentQuestionIndex > 0
  );
  const hasInstructions = $derived(Boolean($questionnaire.description?.trim()));
  const showInstructions = $derived(isTakingQuestions && hasInstructions && isInstructionsOpen);
  const isInstructionsDocked = $derived(showInstructions && isWideScreen.current);
  const isInstructionsSheetOpen = $derived(showInstructions && !isWideScreen.current);

  function toggleInstructions() {
    isInstructionsOpen = !isInstructionsOpen;
  }

  function handleInstructionsSheetOpenChange(isOpen: boolean) {
    isInstructionsOpen = isOpen;
  }

  function handleStart() {
    questionnaireMetaData.update((m) => ({
      ...m,
      currentQuestionIndex: 1,
      currentSectionIndex: 0,
      sectionPhase: hasSectionedExercise ? 'overview' : 'questions'
    }));
  }

  function normalizeAnswerValue(
    previousValue: AnswerData | undefined,
    nextValue: AnswerData | undefined
  ): AnswerData | undefined {
    if (nextValue && typeof nextValue === 'object' && 'type' in nextValue) {
      return nextValue;
    }
    return previousValue;
  }

  function mapAnswerToApiPayload(question, answerData: AnswerData | null | undefined) {
    const questionId = Number(question.id);
    if (Number.isNaN(questionId) || !answerData) return null;
    return toApiPayload(answerData, questionId);
  }

  async function submitExercise() {
    if (!courseApi.course?.id || isSubmitting) return;

    isSubmitting = true;
    const submittedExerciseId = exerciseId;
    const submittedTakeGeneration = takeGeneration;
    const submittedCheckpoint = readSavedCheckpoint(submittedExerciseId);

    const updated = get(questionnaireMetaData);
    const totalPossibleGrade = getTotalPossibleGrade($questionnaire.questions);

    const answersForApi = Object.entries(updated.answers)
      .map(([questionKey, val]) => {
        const question = $questionnaire.questions.find(
          (item) => getExerciseQuestionContractKey(toExerciseQuestionModel(item)) === questionKey
        );
        if (!question) return null;

        const payload = mapAnswerToApiPayload(question, val);
        const timeSpentSeconds = questionTimer.secondsFor(questionKey);
        if (!payload || timeSpentSeconds === null) return payload;

        return { ...payload, timeSpentSeconds };
      })
      .filter((answer) => answer !== null) as TExerciseSubmissionCreate['answers'];

    if (answersForApi.length === 0) {
      isSubmitting = false;
      snackbar.error(t.get('course.navItem.lessons.exercises.all_exercises.view_mode.answers_required'));
      return;
    }

    const submitResult = await exerciseApi.submit(courseApi.course.id, submittedExerciseId, answersForApi);

    if (exerciseApi.success && submitResult?.data) {
      if (submittedTakeGeneration === takeGeneration) {
        const savedCheckpoint = readSavedCheckpoint(submittedExerciseId);
        const isSubmittedCheckpoint =
          savedCheckpoint !== null &&
          submittedCheckpoint !== null &&
          savedCheckpoint.questionTimeCheckpointSavedAt === submittedCheckpoint.questionTimeCheckpointSavedAt &&
          savedCheckpoint.questionTimeCheckpointOwnerId === submittedCheckpoint.questionTimeCheckpointOwnerId;
        if (isSubmittedCheckpoint) {
          localStorage.removeItem(`autosave-exercise-${submittedExerciseId}`);
        }
        questionTimer.reset();
        takeGeneration++;
      }
      skipHydrateFromSubmissions = false;
      const sub = submitResult.data as unknown as SubmissionListItem & { gradingState?: string };
      localSubmissions = [...localSubmissions, sub];
      selectedTryIndex = submissionList.length - 1;
      if (sub.gradingState === 'completed' && sub.statusId === STATUS.GRADED && Array.isArray(sub.answers)) {
        applyMySubmission(sub);
      } else {
        questionnaireMetaData.update((m) => ({
          ...m,
          status: 1,
          totalPossibleGrade,
          grades: {},
          comment: '',
          isFinished: true,
          exerciseId
        }));
      }
      const shouldMarkComplete = shouldCompleteExerciseFromSubmission({
        completionPolicy: $questionnaire.completionPolicy,
        passThreshold: $questionnaire.passThreshold,
        totalPossiblePoints: totalPossibleGrade,
        submission: sub
      });

      courseApi.updateContentItem(exerciseId, ContentType.Exercise, { isComplete: shouldMarkComplete });

      if (shouldMarkComplete) {
        toggleConfetti();
        setTimeout(toggleConfetti, 3000);
      }

      if (shouldMarkComplete && courseApi.course?.id) {
        await openCourseCompletionIfDone(courseApi.course.id);
      }
    }

    isSubmitting = false;
  }

  function evaluateSectionAfterBehavior() {
    if (!currentSection) return;

    const behavior = currentSection.afterBehavior;
    if (behavior.action === 'submit') {
      submitExercise();
      return;
    }

    if (behavior.action === 'go_to_section' && behavior.exerciseSectionId) {
      const targetIndex = activeSections.findIndex((section) => section.id === behavior.exerciseSectionId);
      if (targetIndex >= 0) {
        questionnaireMetaData.update((m) => ({
          ...m,
          currentSectionIndex: targetIndex,
          currentQuestionIndex: 1,
          sectionPhase: 'overview'
        }));
        return;
      }
    }

    const nextSectionIndex = $questionnaireMetaData.currentSectionIndex + 1;
    if (nextSectionIndex < activeSections.length) {
      questionnaireMetaData.update((m) => ({
        ...m,
        currentSectionIndex: nextSectionIndex,
        currentQuestionIndex: 1,
        sectionPhase: 'overview'
      }));
      return;
    }

    submitExercise();
  }

  async function onSubmit(id, value) {
    if (!courseApi.course?.id) return;

    const { answers } = $questionnaireMetaData;
    const questions = hasSectionedExercise ? currentSectionQuestions : $questionnaire.questions;
    const prevAnswer = answers[id];
    const formattedAnswer = normalizeAnswerValue(prevAnswer, value);

    if (!hasAnswerValue(formattedAnswer)) {
      snackbar.error(t.get('course.navItem.lessons.exercises.all_exercises.view_mode.answer_required'));
      return;
    }

    const question = questions.find((q) => getExerciseQuestionContractKey(toExerciseQuestionModel(q)) === id);
    if (question && !mapAnswerToApiPayload(question, formattedAnswer as AnswerData)) {
      snackbar.error(t.get('course.navItem.lessons.exercises.all_exercises.view_mode.answer_required'));
      return;
    }

    const newAnswers = { ...answers, [id]: formattedAnswer };
    questionnaireMetaData.update((m) => ({ ...m, answers: newAnswers }));

    const currentIndex = $questionnaireMetaData.currentQuestionIndex;
    const isLastQuestion = currentIndex === questions.length;

    if (isLastQuestion) {
      if (hasSectionedExercise) {
        evaluateSectionAfterBehavior();
      } else {
        await submitExercise();
      }
    } else {
      // Advance to next question
      slideDirection = 'next';
      questionnaireMetaData.update((m) => ({ ...m, currentQuestionIndex: m.currentQuestionIndex + 1 }));
      if (!writeAutosaveCheckpoint()) {
        warnIfNewerForeignCheckpoint(true);
      }
    }
  }

  function onPrevious() {
    if (hasSectionedExercise && $questionnaireMetaData.currentQuestionIndex <= 1) {
      questionnaireMetaData.update((m) => ({ ...m, sectionPhase: 'overview' }));
      return;
    }

    slideDirection = 'prev';
    questionnaireMetaData.update((m) => ({ ...m, currentQuestionIndex: m.currentQuestionIndex - 1 }));
  }

  function getProgressValue(currentQuestionIndex) {
    if ($questionnaireMetaData.isFinished) {
      return 100;
    }

    if (hasSectionedExercise) {
      const activeQuestionCount = $questionnaire.questions.filter((question) => !question.deletedAt).length;
      const answeredCount = Object.values($questionnaireMetaData.answers).filter((answer) =>
        hasAnswerValue(answer)
      ).length;
      return Math.round((answeredCount / activeQuestionCount) * 100) || 0;
    }

    return Math.round(((currentQuestionIndex - 1) / $questionnaire.questions.length) * 100) || 0;
  }

  function getTotalPossibleGrade(questions) {
    return questions.reduce((acc, question) => {
      acc += parseFloat(question.points);
      return acc;
    }, 0);
  }

  function formatPercent(value: number) {
    return new Intl.NumberFormat(undefined, {
      maximumFractionDigits: 1
    }).format(value);
  }

  function getAutoSavedData() {
    isLoadingAutoSavedData = true;

    const stringifiedQuestionnaireMetaData = localStorage.getItem(`autosave-exercise-${exerciseId}`);

    if (stringifiedQuestionnaireMetaData) {
      const autoSavedData = JSON.parse(stringifiedQuestionnaireMetaData);
      if (autoSavedData) {
        const {
          questionTimeMs,
          questionTimeCheckpointSavedAt,
          questionTimeCheckpointOwnerId: _savedCheckpointOwnerId,
          questionTimeCheckpointProfileId,
          ...savedMetaData
        } = autoSavedData;
        if (typeof questionTimeCheckpointSavedAt === 'number' && Number.isFinite(questionTimeCheckpointSavedAt)) {
          lastWrittenCheckpointSavedAt = questionTimeCheckpointSavedAt;
        }
        const currentProfileId = get(profile).id;
        const canRestoreQuestionTime = currentProfileId !== '' && questionTimeCheckpointProfileId === currentProfileId;
        questionTimer.restore(canRestoreQuestionTime ? questionTimeMs : undefined);
        questionnaireMetaData.update((metaData) => ({ ...savedMetaData, exerciseId: metaData.exerciseId }));
      }
    }
    isLoadingAutoSavedData = false;
    alreadyCheckedAutoSavedData = true;
  }

  async function handleFileUpload(
    file: File,
    context: { acceptedTypes: string[] }
  ): Promise<{ fileKey: string; fileName: string; fileUrl?: string }> {
    const uploadResult = await presignApi.getDocumentUploadUrl(
      file.name,
      file.type,
      file.size > 0 ? file.size : undefined,
      context.acceptedTypes
    );
    if (!uploadResult) {
      throw new Error('Failed to get upload URL');
    }
    await axios.put(uploadResult.url, file, {
      headers: { 'Content-Type': file.type },
      maxContentLength: Infinity,
      maxBodyLength: Infinity
    });
    const urls = await presignApi.getDocumentDownloadUrls([uploadResult.fileKey]);
    const fileUrl = urls[uploadResult.fileKey];

    return { fileKey: uploadResult.fileKey, fileName: file.name, fileUrl };
  }

  const handleVideoRecordingUpload: ExerciseQuestionVideoRecordingUploader = async (input) => {
    if (!courseApi.course?.id || !exerciseId) {
      throw new Error('Exercise is not ready for upload');
    }

    const initResult = await exerciseApi.initVideoRecordingUpload(courseApi.course.id, exerciseId, input.questionId, {
      fileName: input.fileName,
      mimeType: input.mimeType as 'video/webm' | 'video/mp4' | 'video/quicktime',
      size: input.size
    });
    if (!initResult?.data) {
      throw new Error('Failed to get upload URL');
    }

    await axios.put(initResult.data.uploadUrl, input.blob, {
      headers: { 'Content-Type': input.mimeType },
      maxContentLength: Infinity,
      maxBodyLength: Infinity
    });

    const completeResult = await exerciseApi.completeVideoRecordingUpload(
      courseApi.course.id,
      exerciseId,
      input.questionId,
      {
        assetId: initResult.data.assetId,
        storageKey: initResult.data.storageKey,
        fileName: input.fileName,
        mimeType: input.mimeType as 'video/webm' | 'video/mp4' | 'video/quicktime',
        size: input.size,
        durationSeconds: input.durationSeconds,
        recordedAt: input.recordedAt,
        retakeCount: input.retakeCount
      }
    );
    if (!completeResult?.data) {
      throw new Error('Failed to complete upload');
    }

    return completeResult.data;
  };

  function hasAnswerValue(answerValue: AnswerData | null | undefined): boolean {
    if (answerValue === null || answerValue === undefined) return false;
    if (typeof answerValue === 'object' && 'type' in answerValue) {
      switch (answerValue.type) {
        case 'RADIO':
        case 'TRUE_FALSE':
        case 'THUMBS':
        case 'NUMERIC':
        case 'STAR':
          return true;
        case 'CHECKBOX':
          return answerValue.optionIds.length > 0;
        case 'TEXTAREA':
          return getTextareaAnswerCharacterCount(answerValue.text) > 0;
        case 'SHORT_ANSWER':
          return answerValue.text.trim().length > 0;
        case 'FILL_BLANK':
          return answerValue.values.length > 0;
        case 'WORD_BANK': {
          const filled = answerValue.filledBlanks ?? [];
          return filled.length > 0 && filled.every((v) => String(v).trim().length > 0);
        }
        case 'FILE_UPLOAD':
          return !!answerValue.fileKey;
        case 'VIDEO_RECORDING':
          return !!answerValue.assetId && !!answerValue.storageKey;
        case 'MATCHING':
          return answerValue.pairs.length > 0;
        case 'ORDERING':
          return answerValue.orderedValues.length > 0;
        case 'LINK':
          return answerValue.urls.length > 0;
        case 'HOTSPOT':
          return answerValue.coordinates.length > 0;
        default:
          return false;
      }
    }
    return false;
  }

  function onSharedAnswerChange(answerValue: AnswerData | null) {
    if (!sharedCurrentQuestionKey) return;

    questionnaireMetaData.update((metaData) => {
      const answers = { ...metaData.answers };
      if (answerValue === null) {
        delete answers[sharedCurrentQuestionKey];
      } else {
        answers[sharedCurrentQuestionKey] = answerValue;
      }

      return {
        ...metaData,
        answers
      };
    });
  }

  function onSharedNext(valueOverride?: AnswerData) {
    if (!sharedCurrentQuestionKey) return;
    const valueToUse = valueOverride !== undefined ? valueOverride : sharedCurrentAnswer;
    if (!hasAnswerValue(valueToUse)) {
      snackbar.error(t.get('course.navItem.lessons.exercises.all_exercises.view_mode.answer_required'));
      return;
    }

    const textareaError = getTextareaValidationError(valueToUse);
    if (textareaError) {
      snackbar.error(textareaError);
      return;
    }

    onSubmit(sharedCurrentQuestionKey, valueToUse);
  }

  function beginCurrentSection() {
    questionnaireMetaData.update((m) => ({
      ...m,
      currentQuestionIndex: 1,
      sectionPhase: 'questions'
    }));
  }

  function goBackFromSectionOverview() {
    if ($questionnaireMetaData.currentSectionIndex <= 0) {
      questionnaireMetaData.update((m) => ({
        ...m,
        currentQuestionIndex: 0,
        sectionPhase: 'overview'
      }));
      return;
    }

    questionnaireMetaData.update((m) => ({
      ...m,
      currentSectionIndex: m.currentSectionIndex - 1,
      currentQuestionIndex: 1,
      sectionPhase: 'overview'
    }));
  }

  function onSectionQuestionAnswerChange(question: Question, answerValue: AnswerData | null) {
    const questionKey = getExerciseQuestionContractKey(toExerciseQuestionModel(question));
    questionnaireMetaData.update((metaData) => {
      const answers = { ...metaData.answers };
      if (answerValue === null) {
        delete answers[questionKey];
      } else {
        answers[questionKey] = answerValue;
      }

      return {
        ...metaData,
        answers
      };
    });
  }

  function completeAllQuestionsSection() {
    const missingAnswer = currentSectionQuestions.find((question) => {
      const questionKey = getExerciseQuestionContractKey(toExerciseQuestionModel(question));
      return !hasAnswerValue($questionnaireMetaData.answers[questionKey]);
    });

    if (missingAnswer) {
      snackbar.error(t.get('course.navItem.lessons.exercises.all_exercises.view_mode.answer_required'));
      return;
    }

    evaluateSectionAfterBehavior();
  }

  function handleEnterKey(e: KeyboardEvent) {
    if (hasSectionedExercise && $questionnaire.sectionDisplayMode === 'all_questions') return;
    if (e.key !== 'Enter' || e.defaultPrevented || isSubmitting || !currentQuestion) return;

    const target = e.target as HTMLElement;
    if (target?.tagName === 'TEXTAREA' || isTextEditorTarget(target)) return;
    if (target?.closest('[role="dialog"], [data-instructions-control]')) return;

    e.preventDefault();

    const valueToUse: AnswerData | undefined = sharedCurrentAnswer as AnswerData | undefined;
    if (!hasAnswerValue(valueToUse)) {
      snackbar.error($t('course.navItem.lessons.exercises.all_exercises.view_mode.answer_required'));
      return;
    }
    onSharedNext(valueToUse);
  }

  function isTextEditorTarget(target: EventTarget | null): boolean {
    if (!(target instanceof HTMLElement)) return false;

    if (target.isContentEditable) return true;

    return target.closest('[contenteditable="true"], .ProseMirror') !== null;
  }

  function getTextareaValidationError(answerValue: AnswerData | null | undefined): string | null {
    if (!sharedQuestionModel || !answerValue || answerValue.type !== 'TEXTAREA') return null;

    const validation = validateTextareaAnswer(answerValue.text, sharedQuestionModel);
    if (validation.isValid) return null;

    if (validation.minCharacters !== undefined && validation.maxCharacters !== undefined) {
      return t.get('course.navItem.lessons.exercises.all_exercises.shared_question.textarea.take.range_error', {
        min: validation.minCharacters,
        max: validation.maxCharacters
      });
    }

    if (validation.reason === 'below_min' && validation.minCharacters !== undefined) {
      return t.get('course.navItem.lessons.exercises.all_exercises.shared_question.textarea.take.min_error', {
        min: validation.minCharacters
      });
    }

    if (validation.reason === 'above_max' && validation.maxCharacters !== undefined) {
      return t.get('course.navItem.lessons.exercises.all_exercises.shared_question.textarea.take.max_error', {
        max: validation.maxCharacters
      });
    }

    return null;
  }

  $effect(() => {
    if (!alreadyCheckedAutoSavedData) {
      getAutoSavedData();
    }
  });

  const progressValue = $derived(getProgressValue($questionnaireMetaData.currentQuestionIndex));
  const activeSections = $derived(
    [...($questionnaire.sections ?? [])].filter((section) => !section.deletedAt).sort((a, b) => a.order - b.order)
  );
  const hasSectionedExercise = $derived(hasSections($questionnaire.sections ?? []));
  const currentSection = $derived(
    hasSectionedExercise ? activeSections[$questionnaireMetaData.currentSectionIndex] : null
  );
  const currentSectionQuestions = $derived(
    currentSection ? getQuestionsForSection($questionnaire.questions, currentSection.id) : []
  );
  const currentSectionDisplayTitle = $derived(
    currentSection
      ? getExerciseSectionDisplayTitle({
          title: currentSection.title,
          sectionNumber: $questionnaireMetaData.currentSectionIndex + 1,
          sectionLabel: sectionFallbackTitle
        })
      : ''
  );
  const currentQuestionList = $derived(hasSectionedExercise ? currentSectionQuestions : $questionnaire.questions);
  const currentQuestion = $derived(currentQuestionList[$questionnaireMetaData.currentQuestionIndex - 1]);
  const isExerciseLoaded = $derived(alreadyCheckedAutoSavedData && $questionnaire.questions.length > 0);
  const isFinished = $derived(
    isExerciseLoaded &&
      $questionnaireMetaData.currentQuestionIndex > 0 &&
      !currentQuestion &&
      (!hasSectionedExercise || $questionnaireMetaData.isFinished)
  );
  const sharedQuestionModel = $derived(currentQuestion ? toExerciseQuestionModel(currentQuestion) : null);
  const sharedCurrentQuestionKey = $derived(
    sharedQuestionModel ? getExerciseQuestionContractKey(sharedQuestionModel) : null
  );
  const sharedCurrentAnswer = $derived(
    sharedCurrentQuestionKey ? $questionnaireMetaData.answers[sharedCurrentQuestionKey] : undefined
  );
  const canGoNextForSharedQuestion = $derived(hasAnswerValue(sharedCurrentAnswer));
  const isQuestionTimingOn = $derived(isQuestionTimingEnabled(hasSectionedExercise, $questionnaire.sectionDisplayMode));
  const isOnSectionOverview = $derived(hasSectionedExercise && $questionnaireMetaData.sectionPhase === 'overview');
  const timedQuestionKey = $derived(
    isTakingQuestions && isQuestionTimingOn && !isOnSectionOverview ? sharedCurrentQuestionKey : null
  );
  const sectionQuestionTotalPoints = $derived(getTotalPossibleGrade(currentSectionQuestions));
  const passThresholdPercent = $derived(Number($questionnaire.passThreshold ?? 100));
  const gradedScorePercent = $derived.by(() => {
    const finalGrade = Number($questionnaireMetaData.finalTotalGrade);
    const totalGrade = Number($questionnaireMetaData.totalPossibleGrade);
    if (!Number.isFinite(finalGrade) || !Number.isFinite(totalGrade) || totalGrade <= 0) return null;

    return (finalGrade / totalGrade) * 100;
  });
  const shouldShowPassedCompletionResult = $derived(
    ($questionnaire.completionPolicy ?? 'submitted') === 'passed' &&
      STATUS.GRADED === $questionnaireMetaData.status &&
      gradedScorePercent !== null
  );
  const didCurrentAttemptPass = $derived(
    shouldShowPassedCompletionResult && gradedScorePercent !== null && gradedScorePercent >= passThresholdPercent
  );
  const gradedScorePercentLabel = $derived(gradedScorePercent === null ? '' : formatPercent(gradedScorePercent));
  const passThresholdPercentLabel = $derived(formatPercent(passThresholdPercent));
  const sectionNavigationGroups = $derived(
    activeSections.map((section, sectionIndex) => {
      const sectionQuestions = getQuestionsForSection($questionnaire.questions, section.id);
      return {
        id: section.id,
        title: getExerciseSectionDisplayTitle({
          title: section.title,
          sectionNumber: sectionIndex + 1,
          sectionLabel: sectionFallbackTitle
        }),
        isCurrent: currentSection?.id === section.id,
        questions: sectionQuestions.map((question, questionIndex) => {
          const questionKey = getExerciseQuestionContractKey(toExerciseQuestionModel(question));
          return {
            key: questionKey,
            label: `Q${questionIndex + 1}`,
            isAnswered: hasAnswerValue($questionnaireMetaData.answers[questionKey]),
            isCurrent:
              sectionIndex === $questionnaireMetaData.currentSectionIndex &&
              questionIndex === $questionnaireMetaData.currentQuestionIndex - 1 &&
              $questionnaireMetaData.sectionPhase === 'questions'
          };
        })
      };
    })
  );

  const flyX = $derived(slideDirection === 'next' ? 300 : -300);
  const flyOutX = $derived(-flyX);

  $effect(() => {
    questionTimer.focus(timedQuestionKey);
  });

  function writeAutosaveCheckpoint(): boolean {
    const existingCheckpoint = readSavedCheckpoint();
    if (
      existingCheckpoint &&
      hasNewerForeignCheckpoint(
        {
          savedAt: existingCheckpoint.questionTimeCheckpointSavedAt,
          ownerId: existingCheckpoint.questionTimeCheckpointOwnerId
        },
        checkpointOwnerId,
        lastWrittenCheckpointSavedAt
      )
    ) {
      return false;
    }

    const questionnaireState = get(questionnaireMetaData);
    const savedAt = Date.now();
    try {
      localStorage.setItem(
        `autosave-exercise-${exerciseId}`,
        JSON.stringify({
          ...questionnaireState,
          questionTimeMs: questionTimer.snapshot(),
          questionTimeCheckpointSavedAt: savedAt,
          questionTimeCheckpointOwnerId: checkpointOwnerId,
          questionTimeCheckpointProfileId: get(profile).id || undefined
        })
      );
    } catch {
      return false;
    }
    lastWrittenCheckpointSavedAt = savedAt;

    return true;
  }

  function warnIfNewerForeignCheckpoint(forceWarning = false) {
    if (preview || !exerciseId || isSubmitting || !timedQuestionKey) return;

    const savedCheckpoint = readSavedCheckpoint();
    if (!savedCheckpoint) return;

    const foreignSavedAt = savedCheckpoint.questionTimeCheckpointSavedAt;
    const hasNewerForeignDraft = hasNewerForeignCheckpoint(
      { savedAt: foreignSavedAt, ownerId: savedCheckpoint.questionTimeCheckpointOwnerId },
      checkpointOwnerId,
      lastWrittenCheckpointSavedAt
    );
    if (!hasNewerForeignDraft) return;
    if (!forceWarning && foreignSavedAt === warnedForeignCheckpointSavedAt) return;

    warnedForeignCheckpointSavedAt = foreignSavedAt as number;
    const warnedExerciseId = exerciseId;
    const warnedSavedAt = foreignSavedAt as number;
    snackbar.error(t.get('course.navItem.lessons.exercises.all_exercises.view_mode.foreign_draft_warning'), undefined, {
      label: t.get('course.navItem.lessons.exercises.all_exercises.view_mode.take_over_draft'),
      onClick: () => takeOverCheckpointSaving(warnedExerciseId, warnedSavedAt)
    });
  }

  function takeOverCheckpointSaving(warnedExerciseId: string, warnedSavedAt: number) {
    if (warnedExerciseId !== exerciseId) return;

    const savedCheckpoint = readSavedCheckpoint(warnedExerciseId);
    if (savedCheckpoint?.questionTimeCheckpointSavedAt !== warnedSavedAt) {
      warnIfNewerForeignCheckpoint(true);

      return;
    }

    lastWrittenCheckpointSavedAt = warnedSavedAt;
    writeAutosaveCheckpoint();
  }

  function readSavedCheckpoint(checkpointExerciseId: string = exerciseId): {
    questionTimeCheckpointSavedAt?: unknown;
    questionTimeCheckpointOwnerId?: unknown;
    questionTimeCheckpointProfileId?: unknown;
  } | null {
    const savedCheckpoint = localStorage.getItem(`autosave-exercise-${checkpointExerciseId}`);
    if (!savedCheckpoint) return null;

    try {
      const parsedCheckpoint: unknown = JSON.parse(savedCheckpoint);

      return parsedCheckpoint && typeof parsedCheckpoint === 'object' ? parsedCheckpoint : null;
    } catch {
      return null;
    }
  }

  function saveOutgoingExerciseCheckpoint(outgoingExerciseId: string) {
    if (preview || !outgoingExerciseId) return;

    const timerSnapshot = questionTimer.snapshot();
    if (!Object.keys(timerSnapshot).length) return;

    const existingCheckpoint = readSavedCheckpoint(outgoingExerciseId);
    if (!existingCheckpoint) return;

    const hasNewerForeignDraft = hasNewerForeignCheckpoint(
      {
        savedAt: existingCheckpoint.questionTimeCheckpointSavedAt,
        ownerId: existingCheckpoint.questionTimeCheckpointOwnerId
      },
      checkpointOwnerId,
      lastWrittenCheckpointSavedAt
    );
    if (hasNewerForeignDraft) return;

    const currentProfileId = get(profile).id;
    const savedAt = Date.now();
    try {
      localStorage.setItem(
        `autosave-exercise-${outgoingExerciseId}`,
        JSON.stringify({
          ...existingCheckpoint,
          questionTimeMs: timerSnapshot,
          questionTimeCheckpointSavedAt: savedAt,
          questionTimeCheckpointOwnerId: checkpointOwnerId,
          questionTimeCheckpointProfileId: currentProfileId || existingCheckpoint.questionTimeCheckpointProfileId
        })
      );
    } catch {
      return;
    }
    lastWrittenCheckpointSavedAt = savedAt;
  }

  function checkpointQuestionTimer() {
    if (preview || !exerciseId || isSubmitting || !timedQuestionKey) return;

    writeAutosaveCheckpoint();
  }

  function syncQuestionTimerVisibility() {
    const isVisible = document.visibilityState === 'visible';
    try {
      if (!isVisible) {
        checkpointQuestionTimer();
      } else {
        warnIfNewerForeignCheckpoint();
      }
    } finally {
      questionTimer.setVisible(isVisible);
    }
  }

  onMount(syncQuestionTimerVisibility);
  onDestroy(checkpointQuestionTimer);

  $effect(() => {
    const finished = isFinished;

    untrack(() => {
      $questionnaireMetaData.isFinished = finished;
    });
  });

  $effect(() => {
    const progress = progressValue;

    untrack(() => {
      $questionnaireMetaData.progressValue = progress;
    });
  });

  $effect(() => {
    if (!exerciseId || isFetchingExercise || skipHydrateFromSubmissions) return;
    if (!isExerciseLoaded) return;
    if (!submissionList.length || $questionnaireMetaData.isFinished) return;
    let idx = selectedTryIndex;
    if (idx < 0 || idx >= submissionList.length) {
      idx = submissionList.length - 1;
      selectedTryIndex = idx;
    }
    const sub = submissionList[idx];
    if (sub) applyMySubmission(sub);
  });

  function goPrevTry() {
    if (viewedAttemptIndex <= 0) return;
    selectedTryIndex = viewedAttemptIndex - 1;
    const sub = submissionList[selectedTryIndex];
    if (sub) applyMySubmission(sub);
  }

  function goNextTry() {
    if (viewedAttemptIndex >= submissionList.length - 1) return;
    selectedTryIndex = viewedAttemptIndex + 1;
    const sub = submissionList[selectedTryIndex];
    if (sub) applyMySubmission(sub);
  }

  function tryAgain() {
    if (!$questionnaire.allowMultipleAttempts) return;
    localStorage.removeItem(`autosave-exercise-${exerciseId}`);
    selectedTryIndex = -1;
    skipHydrateFromSubmissions = true;
    takeGeneration++;
    questionTimer.reset();
    resetStudentExerciseTake();
  }

  function applyMySubmission(submission: SubmissionListItem) {
    const totalPossibleGrade = getTotalPossibleGrade($questionnaire.questions);
    let finalTotalGrade = 0;
    const grades = (submission.answers ?? []).reduce<Record<string, number>>((acc, answer) => {
      const point = answer.point ?? 0;
      acc[String(answer.questionId)] = point;
      finalTotalGrade += point;
      return acc;
    }, {});

    const answers = formatAnswers({
      questions: $questionnaire.questions,
      answers: submission.answers ?? []
    });

    questionnaireMetaData.update((m) => ({
      ...m,
      answers,
      totalPossibleGrade,
      currentQuestionIndex: $questionnaire.questions.length + 1,
      currentSectionIndex: activeSections.length > 0 ? activeSections.length - 1 : 0,
      sectionPhase: 'questions',
      isFinished: true,
      status: submission.statusId ?? STATUS.PENDING,
      finalTotalGrade,
      comment: submission.feedback ?? '',
      grades,
      exerciseId
    }));
  }

  $effect(() => {
    if (prevExerciseId === exerciseId) return;
    if (prevExerciseId) {
      saveOutgoingExerciseCheckpoint(prevExerciseId);
      takeGeneration++;
      isSubmitting = false;
      alreadyCheckedAutoSavedData = false;
      skipHydrateFromSubmissions = false;
      selectedTryIndex = -1;
      localSubmissions = [];
      isInstructionsOpen = false;
      questionTimer.reset();
    }
    prevExerciseId = exerciseId;
  });
</script>

<svelte:window onkeydown={handleEnterKey} onpagehide={checkpointQuestionTimer} />
<svelte:document onvisibilitychange={syncQuestionTimerVisibility} />

{#if isTakingQuestions}
  <div class="mb-6 flex min-w-0 items-center gap-3">
    <span class="ui:text-muted-foreground shrink-0 text-sm tabular-nums">
      {#if hasSectionedExercise}
        {Object.values($questionnaireMetaData.answers).filter((answer) => hasAnswerValue(answer))
          .length}/{$questionnaire.questions.length}
      {:else}
        {$questionnaireMetaData.currentQuestionIndex}/{$questionnaire.questions.length}
      {/if}
    </span>
    <Progress class="min-w-0 flex-1" value={$questionnaireMetaData.progressValue} />
    {#if hasInstructions}
      <Button
        data-instructions-control
        type="button"
        variant="outline"
        size="sm"
        class="shrink-0"
        aria-pressed={isInstructionsOpen}
        onclick={toggleInstructions}
      >
        <InfoIcon />
        {$t('course.navItem.lessons.exercises.all_exercises.view_mode.instructions')}
      </Button>
    {/if}
  </div>
{/if}

<div class={isInstructionsDocked ? 'grid items-start gap-6 xl:grid-cols-[minmax(0,1fr)_22rem]' : ''}>
  <div class="min-w-0">
    {#if preview}
      <RoleBasedSecurity allowedRoles={[1, 2]}>
        <Preview
          questions={filterOutDeleted($questionnaire.questions)}
          sections={$questionnaire.sections}
          questionnaireMetaData={$questionnaireMetaData}
        />
      </RoleBasedSecurity>
    {:else if !$questionnaire.questions.length}
      <Empty
        title={$t('course.navItem.lessons.exercises.all_exercises.view_mode.no_question')}
        icon={FileQuestionIcon}
        variant="page"
      >
        <RoleBasedSecurity allowedRoles={[1, 2]}>
          <p class="ui:text-primary text-center text-sm">
            {$t('course.navItem.lessons.exercises.all_exercises.view_mode.empty_edit_hint_prefix')}

            <span class="font-semibold">
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.edit')}
            </span>

            {$t('course.navItem.lessons.exercises.all_exercises.view_mode.empty_edit_hint_suffix')}
          </p>
        </RoleBasedSecurity>
      </Empty>
    {:else if $questionnaireMetaData.currentQuestionIndex === 0}
      <RoleBasedSecurity allowedRoles={[3]}>
        <div>
          <h2 class="my-1">{$questionnaire.title}</h2>

          <div class="flex items-center">
            <p class="mx-2 dark:text-white">
              <strong>{$questionnaire.questions.length}</strong>
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.questions')}
            </p>
            |
            {#if hasSectionedExercise}
              <p class="mx-2 dark:text-white">
                <strong>{activeSections.length}</strong>
                {$t('course.navItem.lessons.exercises.all_exercises.view_mode.sections')}
              </p>
              |
            {/if}
            <p class="mx-2 dark:text-white">
              <strong>{getTotalPossibleGrade($questionnaire.questions)}</strong>
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.points')}.
            </p>
            |
            <p class="mx-2 dark:text-white">{$t('course.navItem.lessons.exercises.all_exercises.view_mode.all')}</p>
            {#if $questionnaire.dueBy}
              |
              <p class="mx-2 dark:text-white">
                <strong>{$t('course.navItem.lessons.exercises.all_exercises.view_mode.due')}:</strong>
                {new Date($questionnaire.dueBy).toLocaleString()}
              </p>
            {/if}
          </div>

          {#if isQuestionTimingOn}
            <p class="ui:text-muted-foreground mx-2 mt-2 text-sm">
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.time_tracking_notice')}
            </p>
          {/if}

          <ExerciseDescription
            class="mt-3 p-2"
            content={$questionnaire.description ||
              $t('course.navItem.lessons.exercises.all_exercises.view_mode.no_description')}
          />

          <Button onclick={handleStart} type="button" class="float-right my-5">
            {$t('course.navItem.lessons.exercises.all_exercises.view_mode.start')}
          </Button>
        </div>
      </RoleBasedSecurity>
    {:else if $questionnaireMetaData.isFinished}
      {#if !isLoadingAutoSavedData}
        <div class="flex w-full flex-col items-start lg:flex-row lg:items-center lg:space-x-4">
          {#if STATUS.GRADED === $questionnaireMetaData.status}
            <div class="mb-8 w-full space-y-2">
              <Badge
                variant="success"
                title={$t('course.navItem.lessons.exercises.all_exercises.view_mode.status_graded')}
              >
                {$t('course.navItem.lessons.exercises.all_exercises.view_mode.graded')}
              </Badge>

              <div class="flex w-full flex-col items-stretch gap-2 md:flex-row md:items-center">
                <div class="flex shrink-0 flex-col justify-between gap-2 rounded-md border p-4">
                  <p>
                    <span class="text-2xl font-bold">{$questionnaireMetaData.finalTotalGrade}/</span>

                    <span class="text-xl">{$questionnaireMetaData.totalPossibleGrade}</span>
                  </p>
                </div>
                {#if shouldShowPassedCompletionResult}
                  <Alert.Root
                    variant={didCurrentAttemptPass ? 'information' : 'warning'}
                    class="h-fit! w-full! flex-1!"
                  >
                    <div class="col-start-2 flex w-full flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                      <div class="min-w-0 space-y-1">
                        <p class="font-medium">
                          {didCurrentAttemptPass
                            ? $t(
                                'course.navItem.lessons.exercises.all_exercises.view_mode.passed_completion_result_title'
                              )
                            : $t(
                                'course.navItem.lessons.exercises.all_exercises.view_mode.not_passed_completion_result_title'
                              )}
                        </p>
                        <p class="ui:text-muted-foreground text-sm">
                          {didCurrentAttemptPass
                            ? $t(
                                'course.navItem.lessons.exercises.all_exercises.view_mode.passed_completion_result_description',
                                {
                                  scorePercent: gradedScorePercentLabel,
                                  requiredPercent: passThresholdPercentLabel
                                }
                              )
                            : $t(
                                'course.navItem.lessons.exercises.all_exercises.view_mode.not_passed_completion_result_description',
                                {
                                  scorePercent: gradedScorePercentLabel,
                                  requiredPercent: passThresholdPercentLabel
                                }
                              )}
                        </p>
                      </div>
                      {#if $questionnaire.allowMultipleAttempts && !didCurrentAttemptPass}
                        <Button type="button" variant="outline" onclick={tryAgain} class="shrink-0">
                          {$t('course.navItem.lessons.exercises.all_exercises.view_mode.try_again')}
                        </Button>
                      {/if}
                    </div>
                  </Alert.Root>
                {/if}
              </div>

              {#if $questionnaireMetaData.comment}
                <Alert.Root variant="information" class="h-fit! w-full!">
                  <Alert.Title>
                    {$t('course.navItem.lessons.exercises.all_exercises.view_mode.instructor_feedback')}
                  </Alert.Title>
                  <Alert.Description class="w-full">
                    <p bind:this={feedbackElement} class="line-clamp-2 whitespace-pre-line">
                      {$questionnaireMetaData.comment}
                    </p>
                    {#if isFeedbackTruncated}
                      <Button
                        type="button"
                        variant="link"
                        size="sm"
                        class="h-auto p-0"
                        onclick={() => (isFeedbackSheetOpen = true)}
                      >
                        {$t('course.navItem.lessons.exercises.all_exercises.view_mode.show_more')}
                      </Button>
                    {/if}
                  </Alert.Description>
                </Alert.Root>
              {/if}
            </div>
          {:else if isSelfPacedLikeCourse(courseApi.course?.type)}
            <Badge
              variant="success"
              title={$t('course.navItem.lessons.exercises.all_exercises.view_mode.status_submitted')}
            >
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.submitted')}
            </Badge>
          {:else}
            <Badge
              variant="warning"
              title={$t('course.navItem.lessons.exercises.all_exercises.view_mode.status_pending')}
            >
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.pending')}
            </Badge>
          {/if}
        </div>

        {#if submissionList.length > 1}
          <div class="mb-4 flex flex-wrap items-center gap-2">
            <IconButton
              disabled={viewedAttemptIndex <= 0}
              onclick={goPrevTry}
              tooltip={$t('course.navItem.lessons.exercises.all_exercises.view_mode.previous_try')}
            >
              <ChevronLeftIcon class="h-4 w-4" />
            </IconButton>
            <span class="ui:text-muted-foreground text-sm">
              {$t('course.navItem.lessons.exercises.all_exercises.view_mode.attempt_counter', {
                current: viewedAttemptIndex + 1,
                total: submissionList.length
              })}
            </span>
            <IconButton
              disabled={viewedAttemptIndex >= submissionList.length - 1}
              onclick={goNextTry}
              tooltip={$t('course.navItem.lessons.exercises.all_exercises.view_mode.next_try')}
            >
              <ChevronRightIcon class="h-4 w-4" />
            </IconButton>
          </div>
        {/if}

        <Preview
          questions={[...$questionnaire.questions].sort(
            (leftQuestion, rightQuestion) => leftQuestion.order - rightQuestion.order
          )}
          sections={$questionnaire.sections}
          questionnaireMetaData={$questionnaireMetaData}
          grades={$questionnaireMetaData.grades}
          disableGrading={true}
        />

        <RoleBasedSecurity allowedRoles={[3]}>
          {#if $questionnaire.allowMultipleAttempts && !shouldShowPassedCompletionResult}
            <div class="mt-4">
              <Button type="button" variant="secondary" onclick={tryAgain}>
                {$t('course.navItem.lessons.exercises.all_exercises.view_mode.try_again')}
              </Button>
            </div>
          {/if}
        </RoleBasedSecurity>
      {/if}
    {:else if hasSectionedExercise && currentSection && $questionnaireMetaData.sectionPhase === 'overview'}
      <ExerciseQuestion.SectionOverview
        sectionTitle={currentSectionDisplayTitle}
        sectionDescription={currentSection.description}
        sectionNumber={$questionnaireMetaData.currentSectionIndex + 1}
        totalSections={activeSections.length}
        questionCount={currentSectionQuestions.length}
        totalPoints={sectionQuestionTotalPoints}
        colorTheme={currentSection.colorTheme}
        onBegin={beginCurrentSection}
        onBack={goBackFromSectionOverview}
        labels={{
          beginSection: $t('course.navItem.lessons.exercises.all_exercises.view_mode.begin_section'),
          back: $t('course.navItem.lessons.exercises.all_exercises.view_mode.back'),
          questions: $t('course.navItem.lessons.exercises.all_exercises.view_mode.questions'),
          points: $t('course.navItem.lessons.exercises.all_exercises.view_mode.points'),
          section: $t('course.navItem.lessons.exercises.all_exercises.section.fallback_title')
        }}
      />
    {:else if hasSectionedExercise && currentSection && $questionnaire.sectionDisplayMode === 'all_questions' && $questionnaireMetaData.sectionPhase === 'questions'}
      <div class="grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)]">
        <ExerciseQuestion.SectionNavigationSidebar sections={sectionNavigationGroups} />
        <section class="space-y-4">
          <ExerciseQuestion.SectionHeader
            title={currentSectionDisplayTitle}
            description={currentSection.description}
            sectionNumber={$questionnaireMetaData.currentSectionIndex + 1}
            totalSections={activeSections.length}
            colorTheme={currentSection.colorTheme}
            questionCount={currentSectionQuestions.length}
            totalPoints={sectionQuestionTotalPoints}
            labels={{
              section: $t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'),
              questions: $t('course.navItem.lessons.exercises.all_exercises.view_mode.questions'),
              points: $t('course.navItem.lessons.exercises.all_exercises.view_mode.points')
            }}
          />

          {#each currentSectionQuestions as sectionQuestion, sectionQuestionIndex (sectionQuestion.id)}
            {@const sectionQuestionModel = toExerciseQuestionModel(sectionQuestion)}
            {@const sectionQuestionKey = getExerciseQuestionContractKey(toExerciseQuestionModel(sectionQuestion))}
            <ExerciseQuestion.QuestionRenderer
              contract={{
                mode: 'take',
                question: sectionQuestionModel,
                answer: $questionnaireMetaData.answers[sectionQuestionKey],
                labels: questionLabels,
                disabled: isSubmitting,
                platformMaxFileSizeMb,
                onFileUpload: handleFileUpload,
                onVideoRecordingUpload: handleVideoRecordingUpload
              }}
              questionNumber={sectionQuestionIndex + 1}
              questionNumberActive={false}
              onAnswerChange={(answerValue) => onSectionQuestionAnswerChange(sectionQuestion, answerValue)}
            />
          {/each}

          <div class="flex justify-end">
            <Button type="button" onclick={completeAllQuestionsSection} disabled={isSubmitting} loading={isSubmitting}>
              {$questionnaireMetaData.currentSectionIndex === activeSections.length - 1
                ? $t('course.navItem.lessons.exercises.all_exercises.finish')
                : $t('course.navItem.lessons.exercises.all_exercises.view_mode.complete_section')}
            </Button>
          </div>
        </section>
      </div>
    {:else if currentQuestion && currentQuestion?.id}
      <div class={hasSectionedExercise ? 'grid gap-4 lg:grid-cols-[180px_minmax(0,1fr)]' : ''}>
        {#if hasSectionedExercise}
          <ExerciseQuestion.SectionNavigationSidebar sections={sectionNavigationGroups} />
        {/if}
        <div class="flex min-w-0 flex-col gap-4">
          {#if hasSectionedExercise && currentSection}
            <ExerciseQuestion.SectionHeader
              title={currentSectionDisplayTitle}
              description={currentSection.description}
              sectionNumber={$questionnaireMetaData.currentSectionIndex + 1}
              totalSections={activeSections.length}
              colorTheme={currentSection.colorTheme}
              questionCount={currentSectionQuestions.length}
              totalPoints={sectionQuestionTotalPoints}
              labels={{
                section: $t('course.navItem.lessons.exercises.all_exercises.section.fallback_title'),
                questions: $t('course.navItem.lessons.exercises.all_exercises.view_mode.questions'),
                points: $t('course.navItem.lessons.exercises.all_exercises.view_mode.points')
              }}
            />
          {/if}
          <div class="grid overflow-hidden" style="grid-template-areas: 'slot';">
            {#key currentQuestion.id}
              <div
                id="question"
                class="min-w-0 [grid-area:slot]"
                in:fly={{ x: flyX, duration: 350, easing: cubicInOut }}
                out:fly={{ x: flyOutX, duration: 350, easing: cubicInOut }}
              >
                {#if sharedQuestionModel}
                  <ExerciseQuestion.QuestionRenderer
                    contract={{
                      mode: 'take',
                      question: sharedQuestionModel,
                      answer: sharedCurrentAnswer,
                      labels: questionLabels,
                      disabled: isSubmitting,
                      platformMaxFileSizeMb,
                      onFileUpload: handleFileUpload,
                      onVideoRecordingUpload: handleVideoRecordingUpload
                    }}
                    questionNumber={$questionnaireMetaData.currentQuestionIndex}
                    onAnswerChange={onSharedAnswerChange}
                  />
                {/if}
              </div>
            {/key}
          </div>
          <div>
            <ExerciseQuestion.QuestionNavigation
              canGoBack={hasSectionedExercise || $questionnaireMetaData.currentQuestionIndex > 1}
              canGoNext={canGoNextForSharedQuestion && !isSubmitting}
              isLast={$questionnaireMetaData.currentQuestionIndex === currentQuestionList.length}
              {isSubmitting}
              previousLabel={t.get('course.navItem.lessons.exercises.all_exercises.previous')}
              nextLabel={t.get('course.navItem.lessons.exercises.all_exercises.next')}
              finishLabel={t.get('course.navItem.lessons.exercises.all_exercises.finish')}
              {onPrevious}
              onNext={onSharedNext}
            />
          </div>
        </div>
      </div>
    {/if}
  </div>

  {#if isInstructionsDocked}
    <aside data-instructions-control class="sticky top-4 flex max-h-[calc(100vh-2rem)] flex-col rounded-md border">
      <div class="flex items-center gap-2 border-b px-3 py-1">
        <p class="min-w-0 flex-1 truncate text-sm font-semibold">
          {$t('course.navItem.lessons.exercises.all_exercises.view_mode.instructions')}
        </p>
        <IconButton
          onclick={toggleInstructions}
          tooltip={$t('course.navItem.lessons.exercises.all_exercises.view_mode.close_instructions')}
          size="icon-xs"
        >
          <XIcon class="h-3.5 w-3.5" />
        </IconButton>
      </div>
      <ExerciseDescription class="overflow-y-auto p-4" content={$questionnaire.description} />
    </aside>
  {/if}
</div>

<Sheet.Root bind:open={isFeedbackSheetOpen}>
  <Sheet.Content side="right" class="w-full gap-0 overflow-y-auto sm:max-w-md">
    <Sheet.Header>
      <Sheet.Title>
        {$t('course.navItem.lessons.exercises.all_exercises.view_mode.instructor_feedback')}
      </Sheet.Title>
    </Sheet.Header>
    <p class="px-4 text-sm whitespace-pre-line">{$questionnaireMetaData.comment}</p>
    <Sheet.Footer>
      <Button type="button" variant="outline" size="sm" onclick={() => (isFeedbackSheetOpen = false)}>
        {$t('course.navItem.lessons.exercises.all_exercises.view_mode.show_less')}
      </Button>
    </Sheet.Footer>
  </Sheet.Content>
</Sheet.Root>

<Sheet.Root open={isInstructionsSheetOpen} onOpenChange={handleInstructionsSheetOpenChange}>
  <Sheet.Content side="right" class="w-full gap-0 overflow-y-auto sm:max-w-md">
    <Sheet.Header>
      <Sheet.Title>{$t('course.navItem.lessons.exercises.all_exercises.view_mode.instructions')}</Sheet.Title>
    </Sheet.Header>
    <ExerciseDescription class="px-4 pb-6" content={$questionnaire.description} />
  </Sheet.Content>
</Sheet.Root>
