<script lang="ts">
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import { Button } from '@cio/ui/base/button';
  import * as ButtonGroup from '@cio/ui/base/button-group';
  import * as UnderlineTabs from '@cio/ui/custom/underline-tabs';
  import { Empty } from '@cio/ui/custom/empty';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import LockKeyhole from '@lucide/svelte/icons/lock-keyhole';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import { onDestroy, onMount, tick, untrack } from 'svelte';
  import { get } from 'svelte/store';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import CirclePlusIcon from '@lucide/svelte/icons/circle-plus';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import MoreHorizontalIcon from '@lucide/svelte/icons/more-horizontal';
  import * as Page from '@cio/ui/base/page';
  import { ContentType } from '@cio/utils/constants/content';

  import {
    type ExerciseEditorErrors,
    clearQuestionnaireValidation,
    handleAddQuestion,
    handleAddSection,
    getQuestionsForSection,
    hasSections,
    questionnaire,
    questionnaireMetaData,
    questionnaireOrder,
    reset,
    mapZodErrorsToQuestionErrors,
    questionnaireValidation
  } from '$features/course/components/exercise/store';
  import { ZExerciseUpdate, type TExerciseUpdate } from '@cio/utils/validation/exercise';
  import { mapZodErrorsToTranslations } from '$lib/utils/validation';
  import { transformQuestionsToApiFormat } from '$features/course/components/exercise/functions';
  import { isOrgStudent, isCourseLearnerView, isStudentExperience } from '$lib/utils/store/app';
  import { profile } from '$lib/utils/store/user';
  import { isMobileStore } from '@cio/ui/hooks/is-mobile.svelte';
  import { getCourseProgress } from '$features/course/utils/content';
  import { isCourseMobileBottomNavVisible } from '$features/course/utils/mobile-bottom-nav';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { exerciseApi } from '$features/course/api';
  import { courseApi } from '$features/course/api';
  import EditMode from '$features/course/components/exercise/edit-mode.svelte';
  import ExerciseSettingsTab from '$features/course/components/exercise/exercise-settings-tab.svelte';
  import ViewMode from '$features/course/components/exercise/view-mode.svelte';
  import type { ExerciseAnswerKey } from '@cio/question-types';
  import Submissions from '$features/course/components/exercise/submissions/submissions.svelte';
  import UpdateDescription from '$features/course/components/exercise/update-description.svelte';
  import { ContentNavigationActions } from '$features/course/components/lesson';
  import { PublicConversionBanner } from '$features/course/components';
  import { publicConversionFlow } from '$features/course/store/public-conversion.svelte';
  import { getManualQuestionsFromList } from '$features/course/utils/public-conversion-utils';
  import {
    // RefreshPageData,
    RoleBasedSecurity,
    UnsavedChanges
  } from '$features/ui';
  import { isSelfPacedLikeCourse } from '$features/course/utils/compliance-utils';
  import { getOrderedNavigableContent } from '$features/course/utils/content';
  import { clearExerciseDraft, saveExerciseDraft } from '$features/course/utils/exercise-draft';
  import { onUpgradeCheckoutHandoff } from '$lib/utils/store/upgrade-modal';
  import {
    applyAssistantExerciseConflicts,
    clearExercisePageState,
    dismissExerciseRemoteUpdateNotice,
    exerciseRemoteUpdateNotice,
    getExerciseServerState,
    hasUnsavedExerciseState,
    hydrateExercisePageData
    // , refreshExercisePageData
  } from '$features/course/utils/exercise-page-utils';
  import StudentContentLockedNotice from '$features/course/components/student-content-locked-notice.svelte';
  import { getProgressionBlockingItemTitle } from '$features/course/utils/content-lock-utils';
  import {
    getQuestionTypeId,
    getQuestionTypeKeyFromId
  } from '$features/course/components/exercise/question-type-utils';
  import type { SubmissionListItem } from '$features/course/utils/types';
  import { Badge } from '@cio/ui/base/badge';
  import * as Alert from '@cio/ui/base/alert';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import InfoIcon from '@lucide/svelte/icons/info';
  import { isAutoGradableQuestionType, isAutoGradableQuestionTypeId } from '@cio/question-types';
  import * as Dialog from '@cio/ui/base/dialog';
  import type { ExerciseSectionState } from '$features/course/components/exercise/store';
  import {
    getActiveExerciseQuestions,
    getManualGradedExerciseQuestions,
    getTotalPossibleExercisePoints
  } from '$features/course/utils/exercise-progression-utils';

  interface Props {
    exerciseId?: string;
    goBack?: () => void;
    isFetching?: boolean;
    submissions: SubmissionListItem[];
    mySubmissions?: SubmissionListItem[];
    myAnswerKey?: ExerciseAnswerKey | null;
    canGradeSubmissions?: boolean;
  }

  let {
    exerciseId = $bindable(''),
    goBack = () => {},
    isFetching = false,
    submissions,
    mySubmissions = [],
    myAnswerKey = null,
    canGradeSubmissions = false
  }: Props = $props();

  const showMobileBottomNav = $derived(
    isCourseMobileBottomNavVisible({
      isCourseLearnerView: $isCourseLearnerView,
      isMobile: isMobileStore.current,
      isContentPage: Boolean(exerciseId),
      courseProgress: getCourseProgress(courseApi.course)
    })
  );

  type ExerciseTab = 'questions' | 'settings' | 'submissions';

  function normalizeExerciseTab(tabParam: string | null): ExerciseTab {
    if (tabParam === 'submissions' || tabParam === 'analytics') {
      return 'submissions';
    }
    if (tabParam === 'settings') {
      return 'settings';
    }

    return 'questions';
  }

  let preview: boolean = $state(false);
  let shouldDeleteExercise = $state(false);
  let isSaving = $state(false);
  let isDeleting = $state(false);
  let reorderQuestions = $state(false);
  let selectedTab = $state<ExerciseTab>('questions');
  // eslint-disable-next-line svelte/prefer-writable-derived -- must be writable: cleared before intentional navigations and bound to UnsavedChanges
  let hasUnsavedChanges = $state(false);
  type PassedPolicySaveAction = 'cancel' | 'save';
  type PassedPolicyAttemptChoice = 'retry' | 'single';
  type PassedPolicyDialogState = {
    open: boolean;
    manualQuestions: ReturnType<typeof getManualGradedExerciseQuestions>;
    hasManualWarning: boolean;
    hasSingleAttemptWarning: boolean;
    resolve: ((action: PassedPolicySaveAction) => void) | null;
  };

  let passedPolicyDialog = $state<PassedPolicyDialogState>({
    open: false,
    manualQuestions: [],
    hasManualWarning: false,
    hasSingleAttemptWarning: false,
    resolve: null
  });
  let acknowledgedPassedPolicyReviewSignature = $state<string | null>(null);
  let passedPolicyAttemptChoice = $state<PassedPolicyAttemptChoice>('retry');
  const passedPolicyReviewStoragePrefix = 'classroomio:passed-policy-review';
  let lastHandledHighlight = $state<string | null>(null);
  let draftSaveTimer: ReturnType<typeof setTimeout> | null = null;
  const questionnaireHasChanges = $derived(!$isOrgStudent && hasUnsavedExerciseState(exerciseId, $questionnaire));

  function hasDirtyQuestionnaire() {
    return questionnaireHasChanges;
  }

  function discardExerciseDraft() {
    const courseId = courseApi.course?.id;
    const profileId = get(profile).id;

    if (draftSaveTimer) {
      clearTimeout(draftSaveTimer);
      draftSaveTimer = null;
    }

    if (courseId && profileId) {
      clearExerciseDraft(courseId, exerciseId, profileId);
    }
  }

  function applyAssistantExerciseConflictChoice() {
    const shouldClearDraft = $exerciseRemoteUpdateNotice?.source === 'draft';
    applyAssistantExerciseConflicts(exerciseId);

    if (!shouldClearDraft) return;

    const courseId = courseApi.course?.id;
    const profileId = get(profile).id;
    if (courseId && profileId) {
      clearExerciseDraft(courseId, exerciseId, profileId);
    }
  }

  async function handleDeleteExercise() {
    if (!courseApi.course?.id) return;
    isDeleting = true;

    await exerciseApi.delete(courseApi.course.id, exerciseId);

    if (exerciseApi.success) {
      hasUnsavedChanges = false;
      courseApi.removeContentItem(exerciseId, ContentType.Exercise);
      goBack();
    }
    isDeleting = false;
    shouldDeleteExercise = false;
  }

  function patchExerciseListItemLocally() {
    const nonDeletedQuestionsCount = ($questionnaire.questions || []).filter((question) => !question.deletedAt).length;

    courseApi.updateContentItem(exerciseId, ContentType.Exercise, {
      title: $questionnaire.title ?? '',
      dueBy: $questionnaire.dueBy || null,
      questionCount: nonDeletedQuestionsCount
    });
  }

  function getSectionValidationErrors(sections: ExerciseSectionState[]): ExerciseEditorErrors {
    const sectionErrors: ExerciseEditorErrors = {};
    const requiredFieldMessage = t.get('validations.generic.required_field');

    for (const section of sections) {
      const nextSectionErrors: ExerciseEditorErrors[string] = {};

      if (!section.title?.trim()) {
        nextSectionErrors.title = requiredFieldMessage;
      }

      if (Object.keys(nextSectionErrors).length === 0) continue;

      sectionErrors[section.id] = nextSectionErrors;
    }

    return sectionErrors;
  }

  function getQuestionDisplayTitle(
    question: ReturnType<typeof getManualGradedExerciseQuestions>[number],
    index: number
  ) {
    return (
      question.title?.trim() ||
      t.get('course.navItem.lessons.exercises.all_exercises.guard.question_fallback', {
        number: index + 1
      })
    );
  }

  function setPassedPolicyPointValidationErrors() {
    const activeQuestions = getActiveExerciseQuestions($questionnaire.questions ?? []);
    const pointErrors: ExerciseEditorErrors = {};

    for (const question of activeQuestions) {
      pointErrors[question.id] = {
        points: t.get('course.navItem.lessons.exercises.all_exercises.guard.zero_points_field')
      };
    }

    questionnaireValidation.set(pointErrors);
    snackbar.error('snackbar.exercise.passed_requires_points');
  }

  function getPassedPolicyReviewStorageKey() {
    return `${passedPolicyReviewStoragePrefix}:${courseApi.course?.id ?? 'course'}:${exerciseId}`;
  }

  function getPassedPolicyReviewSignature(params: {
    manualQuestions: ReturnType<typeof getManualGradedExerciseQuestions>;
    hasManualWarning: boolean;
    hasSingleAttemptWarning: boolean;
  }) {
    const manualQuestionProfile = params.manualQuestions
      .map((question) => String(getQuestionTypeId(question)))
      .sort()
      .join(',');

    return [
      'v1',
      `manual:${params.hasManualWarning ? manualQuestionProfile : 'none'}`,
      `single_attempt:${params.hasSingleAttemptWarning ? 'yes' : 'no'}`
    ].join('|');
  }

  function hasAcknowledgedPassedPolicyReview(signature: string) {
    if (acknowledgedPassedPolicyReviewSignature === signature) return true;

    try {
      const storedSignatures = localStorage.getItem(getPassedPolicyReviewStorageKey())?.split('\n') ?? [];
      return storedSignatures.includes(signature);
    } catch {
      return false;
    }
  }

  function acknowledgePassedPolicyReview(signature: string) {
    acknowledgedPassedPolicyReviewSignature = signature;

    try {
      const storedSignatures = localStorage.getItem(getPassedPolicyReviewStorageKey())?.split('\n') ?? [];
      const nextSignatures = new Set([...storedSignatures, signature].filter(Boolean));
      localStorage.setItem(getPassedPolicyReviewStorageKey(), [...nextSignatures].join('\n'));
    } catch {
      // localStorage may be full or unavailable
    }
  }

  function openPassedPolicyDialog(params: {
    manualQuestions: ReturnType<typeof getManualGradedExerciseQuestions>;
    hasManualWarning: boolean;
    hasSingleAttemptWarning: boolean;
  }) {
    passedPolicyAttemptChoice = 'retry';

    return new Promise<PassedPolicySaveAction>((resolve) => {
      passedPolicyDialog = {
        ...params,
        open: true,
        resolve
      };
    });
  }

  function closePassedPolicyDialog(action: PassedPolicySaveAction) {
    const resolveDialog = passedPolicyDialog.resolve;
    passedPolicyDialog = {
      open: false,
      manualQuestions: [],
      hasManualWarning: false,
      hasSingleAttemptWarning: false,
      resolve: null
    };
    resolveDialog?.(action);
  }

  async function runPassedPolicySaveGuard() {
    if (($questionnaire.completionPolicy ?? 'submitted') !== 'passed') return true;

    const totalPossiblePoints = getTotalPossibleExercisePoints($questionnaire.questions ?? []);
    if (totalPossiblePoints <= 0) {
      setPassedPolicyPointValidationErrors();
      return false;
    }

    const manualQuestions = getManualGradedExerciseQuestions($questionnaire.questions ?? []);
    const hasManualWarning = manualQuestions.length > 0;
    const hasSingleAttemptWarning = !$questionnaire.allowMultipleAttempts;
    if (!hasManualWarning && !hasSingleAttemptWarning) return true;

    const passedPolicyReviewSignature = getPassedPolicyReviewSignature({
      manualQuestions,
      hasManualWarning,
      hasSingleAttemptWarning
    });
    if (hasAcknowledgedPassedPolicyReview(passedPolicyReviewSignature)) {
      return true;
    }

    const action = await openPassedPolicyDialog({
      manualQuestions,
      hasManualWarning,
      hasSingleAttemptWarning
    });

    if (action === 'cancel') return false;

    if (hasSingleAttemptWarning && passedPolicyAttemptChoice === 'retry') {
      questionnaire.update((state) => ({ ...state, allowMultipleAttempts: true }));

      const retryEnabledSignature = getPassedPolicyReviewSignature({
        manualQuestions,
        hasManualWarning,
        hasSingleAttemptWarning: false
      });
      acknowledgePassedPolicyReview(retryEnabledSignature);
    }

    acknowledgePassedPolicyReview(passedPolicyReviewSignature);
    return true;
  }

  async function handleSave(options?: { silent?: boolean }): Promise<boolean> {
    const silent = options?.silent ?? false;
    if ($isOrgStudent || !courseApi.course?.id) return false;

    // Transform questionnaire to API format for validation
    // Include all non-deleted options (even empty ones) so Zod can catch validation errors
    const transformedQuestions = transformQuestionsToApiFormat($questionnaire.questions, {
      shouldFilterEmptyLabels: false
    });
    const activeSections = $questionnaire.sections.filter((section) => !section.deletedAt);
    const sectionsPayload: TExerciseUpdate['sections'] = activeSections.map((section) => ({
      id: section.id,
      title: section.title,
      description: section.description,
      order: section.order,
      colorTheme: section.colorTheme,
      afterBehavior:
        section.afterBehavior.action === 'go_to_section' && section.afterBehavior.exerciseSectionId
          ? {
              action: 'go_to_section',
              exerciseSectionId: section.afterBehavior.exerciseSectionId
            }
          : section.afterBehavior.action === 'submit'
            ? { action: 'submit' }
            : { action: 'continue' },
      questionIds: getQuestionsForSection($questionnaire.questions, section.id)
        .map((question) => question.id)
        .filter((id): id is string | number => id != null)
    }));
    const shouldSyncSections = $questionnaire.sections.length > 0 || hasSections($questionnaire.sections);
    const sectionValidationErrors = getSectionValidationErrors(activeSections);

    // Validate using Zod schema
    const zodResult = ZExerciseUpdate.safeParse({
      questions: transformedQuestions,
      sections: shouldSyncSections ? sectionsPayload : undefined,
      sectionDisplayMode: $questionnaire.sectionDisplayMode
    });

    if (!zodResult.success || Object.keys(sectionValidationErrors).length > 0) {
      const zodErrors = !zodResult.success ? mapZodErrorsToTranslations(zodResult.error, 'exercise') : {};
      const questionErrors = mapZodErrorsToQuestionErrors(zodErrors, $questionnaire.questions);
      questionnaireValidation.set({
        ...questionErrors,
        ...sectionValidationErrors
      });
      snackbar.error('snackbar.exercise.validation_errors');
      return false;
    }

    if (requiresPositivePointsForAutoGrade) {
      const zeroPointQuestions = ($questionnaire.questions ?? []).filter(
        (question) =>
          !question.deletedAt &&
          Number(question.points) === 0 &&
          isAutoGradableQuestionTypeId(getQuestionTypeId(question))
      );

      if (zeroPointQuestions.length > 0) {
        const pointErrors: Record<string, { option?: string; title?: string; points?: string }> = {};

        for (const q of zeroPointQuestions) {
          pointErrors[q.id] = {
            points: t.get('course.navItem.lessons.exercises.all_exercises.points_required_auto_grade')
          };
        }

        questionnaireValidation.set(pointErrors);

        snackbar.error('snackbar.exercise.points_required_auto_grade');

        return false;
      }
    }

    const passedPolicyCanSave = await runPassedPolicySaveGuard();
    if (!passedPolicyCanSave) return false;

    isSaving = true;
    clearQuestionnaireValidation();
    try {
      // Transform questionnaire to API format (filter empty options for API, include deleted items)
      const questions = transformQuestionsToApiFormat($questionnaire.questions, {
        shouldFilterEmptyLabels: true,
        shouldIncludeDeleted: true
      });

      const allowMultipleAttempts = !!$questionnaire.allowMultipleAttempts;
      const randomizeQuestionOrder = !!$questionnaire.randomizeQuestionOrder;
      const randomizeOptionOrder = !!$questionnaire.randomizeOptionOrder;
      const completionPolicy = $questionnaire.completionPolicy ?? 'submitted';
      const passThreshold = $questionnaire.passThreshold ?? 100;

      await exerciseApi.update(courseApi.course.id, exerciseId, {
        title: $questionnaire.title ?? '',
        description: $questionnaire.description ?? '',
        dueBy: $questionnaire.dueBy ?? '',
        questions: questions,
        sections: shouldSyncSections ? sectionsPayload : undefined,
        sectionDisplayMode: $questionnaire.sectionDisplayMode,
        allowMultipleAttempts,
        randomizeQuestionOrder,
        randomizeOptionOrder,
        completionPolicy,
        passThreshold
      });

      // Check if there are validation errors from the API
      if (Object.keys(exerciseApi.errors || {}).length > 0) {
        console.log('Validation errors from API:', exerciseApi.errors);
        snackbar.error('snackbar.exercise.validation_errors');
        isSaving = false;
        return false;
      }

      if (exerciseApi.success) {
        if (exerciseApi.exercise) {
          hydrateExercisePageData(exerciseApi.exercise, exerciseId, false);
        }
        const profileId = get(profile).id;
        if (profileId) {
          clearExerciseDraft(courseApi.course.id, exerciseId, profileId);
        }
        hasUnsavedChanges = false;
        patchExerciseListItemLocally();
        if (!silent) {
          snackbar.success('snackbar.exercise.success');
        }

        if (publicConversionFlow.isActive && publicConversionFlow.courseId === courseApi.course?.id) {
          const activeQuestions = getActiveExerciseQuestions($questionnaire.questions ?? []);
          const manualQuestions = getManualQuestionsFromList(activeQuestions);
          const exerciseTitle = exerciseApi.exercise?.title || $questionnaire.title || 'Untitled Exercise';

          publicConversionFlow.syncExerciseQuestions(exerciseId, manualQuestions, exerciseTitle);
        }
        isSaving = false;
        return true;
      }
    } catch {
      snackbar.error();
    } finally {
      isSaving = false;
    }
    return false;
  }

  onDestroy(() => {
    if (draftSaveTimer) {
      clearTimeout(draftSaveTimer);
    }

    const courseId = courseApi.course?.id;
    const profileId = get(profile).id;
    if (hasUnsavedChanges && courseId && profileId && hasDirtyQuestionnaire()) {
      const baseState = getExerciseServerState(exerciseId);
      if (baseState) {
        saveExerciseDraft(courseId, exerciseId, profileId, $questionnaire, baseState);
      }
    }

    clearExercisePageState(exerciseId);
    reset();
    questionnaire.update((q) => ({ ...q, questions: [] }));
  });

  onMount(() => {
    selectedTab = normalizeExerciseTab(page.url.searchParams.get('tab'));
  });

  // Upgrading from a premium question type sends the browser to an external checkout. Stash the
  // editor so it can be restored on the way back, and stand the leave guard down — with the work
  // persisted there is nothing to warn about.
  onMount(() =>
    onUpgradeCheckoutHandoff(() => {
      const courseId = courseApi.course?.id;
      const profileId = get(profile).id;
      if ($isOrgStudent || !courseId || !profileId || !hasDirtyQuestionnaire()) return;

      const baseState = getExerciseServerState(exerciseId);
      if (!baseState) return;

      const isDraftSaved = saveExerciseDraft(courseId, exerciseId, profileId, $questionnaire, baseState);
      if (!isDraftSaved) return;

      hasUnsavedChanges = false;
    })
  );

  $effect(() => {
    if (courseApi.course?.id) {
      publicConversionFlow.restoreForCourse(courseApi.course.id);
    }
  });

  $effect(() => {
    const nextTab = normalizeExerciseTab(page.url.searchParams.get('tab'));
    if (nextTab === untrack(() => selectedTab)) return;
    selectedTab = nextTab;
  });

  $effect(() => {
    hasUnsavedChanges = questionnaireHasChanges;
  });

  $effect(() => {
    const courseId = courseApi.course?.id;
    const profileId = get(profile).id;
    const state = $questionnaire;
    const hasUnresolvedDraftConflict =
      $exerciseRemoteUpdateNotice?.exerciseId === exerciseId &&
      $exerciseRemoteUpdateNotice.source === 'draft' &&
      $exerciseRemoteUpdateNotice.type === 'conflict';
    const shouldSaveDraft = !!courseId && !!profileId && questionnaireHasChanges && !hasUnresolvedDraftConflict;

    if (draftSaveTimer) {
      clearTimeout(draftSaveTimer);
      draftSaveTimer = null;
    }

    if (!shouldSaveDraft || !courseId || !profileId) return;

    draftSaveTimer = setTimeout(() => {
      const baseState = getExerciseServerState(exerciseId);
      if (baseState) {
        saveExerciseDraft(courseId, exerciseId, profileId, state, baseState);
      }
      draftSaveTimer = null;
    }, 750);
  });

  $effect(() => {
    const hasActiveSections = hasSections($questionnaire.sections);
    if (!hasActiveSections && reorderQuestions) {
      reorderQuestions = false;
    }
  });

  $effect(() => {
    const currentTab = normalizeExerciseTab(page.url.searchParams.get('tab'));
    // Prevent self-navigation loops: only update URL when it actually changes.
    if (currentTab === selectedTab) return;

    untrack(() => {
      const url = new URL(page.url);
      url.searchParams.set('tab', selectedTab);
      url.searchParams.delete('highlight');

      if (selectedTab !== 'submissions') {
        url.searchParams.delete('submission');
        url.searchParams.delete('student');
      }

      goto(`${url.pathname}${url.search}`, {
        replaceState: true,
        keepFocus: true,
        noScroll: true
      });
    });
  });

  $effect(() => {
    const highlight = page.url.searchParams.get('highlight');
    if (!highlight || !highlight.startsWith('exercise-question-')) {
      // param is gone — clear memory so a future highlight (even the same id) is treated as new
      if (untrack(() => lastHandledHighlight) !== null) {
        lastHandledHighlight = null;
      }
      return;
    }

    // already acted on this exact highlight — a re-run caused by unrelated page.url
    // churn (e.g. tab switching) should not re-force the tab back to 'questions'
    if (highlight === untrack(() => lastHandledHighlight)) return;

    lastHandledHighlight = highlight;
    selectedTab = 'questions';
    preview = false;
    reorderQuestions = false;
  });

  $effect(() => {
    if ($isOrgStudent) return;
    if ($questionnaireMetaData.exerciseId !== exerciseId) return;

    const addNewQ = $questionnaire?.questions?.length < 1;

    if (addNewQ) {
      untrack(() => {
        handleAddQuestion();
      });
    }
  });

  const exerciseContentItem = $derived(
    getOrderedNavigableContent(courseApi.course).find(
      (item) => item.type === ContentType.Exercise && item.id === exerciseId
    )
  );
  const enrolledStudentKeys = $derived(
    courseApi.group.students.map((student) => student.profileId).filter((profileId): profileId is string => !!profileId)
  );
  const isCourseContentReady = $derived(courseApi.course?.id != null);
  const isExercisePathLocked = $derived(exerciseContentItem?.lockReason === 'path_locked');
  const isExerciseTeacherLocked = $derived((exerciseContentItem?.isUnlocked ?? true) === false);
  const isExerciseProgressionLocked = $derived(
    $isOrgStudent && exerciseContentItem?.accessible === false && !isExerciseTeacherLocked
  );
  const progressionBlockingItemTitle = $derived(
    isExerciseProgressionLocked
      ? getProgressionBlockingItemTitle(courseApi.course, exerciseId, ContentType.Exercise)
      : null
  );
  const isExerciseAccessible = $derived.by(() => {
    if ($isOrgStudent && (!isCourseContentReady || !exerciseContentItem)) {
      return false;
    }

    return !isExerciseTeacherLocked && !isExerciseProgressionLocked;
  });
  const exerciseDisplayTitle = $derived(
    exerciseContentItem?.title ||
      $questionnaire.title ||
      t.get('course.navItem.lessons.exercises.all_exercises.heading')
  );

  const isPublicCourse = $derived(courseApi.course?.type === 'PUBLIC');
  const activeQuestionTypeIds = $derived(
    ($questionnaire.questions ?? []).filter((q) => !q.deletedAt).map((q) => getQuestionTypeId(q))
  );
  function isExerciseFullyAutoGradable(typeIds: number[]): boolean {
    return typeIds.length > 0 && typeIds.every((id) => isAutoGradableQuestionType(getQuestionTypeKeyFromId(id)));
  }

  const isFullyAutoGradable = $derived(isExerciseFullyAutoGradable(activeQuestionTypeIds));

  /** When true, every question must have points &gt; 0 before save (for meaningful auto-grading) */
  const requiresPositivePointsForAutoGrade = $derived(isFullyAutoGradable);

  const teacherAutoGradeBadge = $derived.by(() => {
    if ($isOrgStudent || isPublicCourse || activeQuestionTypeIds.length === 0) return null;
    return isFullyAutoGradable ? ('auto' as const) : ('manual' as const);
  });

  async function scrollToExerciseElement(elementId: string) {
    await tick();
    requestAnimationFrame(() => {
      document.getElementById(elementId)?.scrollIntoView({
        block: 'start',
        behavior: 'smooth',
        inline: 'nearest'
      });
    });
  }

  $inspect('$isStudentExperience', $isStudentExperience);
  $inspect('isExerciseAccessible', isExerciseAccessible);
  $inspect('isExerciseAccessible', isExerciseAccessible);
  $inspect('mySubmissions', mySubmissions);

  function getFirstActiveSectionId() {
    const [firstActiveSection] = [...($questionnaire.sections ?? [])]
      .filter((section) => !section.deletedAt)
      .sort((leftSection, rightSection) => leftSection.order - rightSection.order);

    return firstActiveSection?.id ?? null;
  }

  async function addQuestionFromHeader() {
    preview = false;
    const questionId = handleAddQuestion(getFirstActiveSectionId());
    await scrollToExerciseElement(`exercise-question-${questionId}`);
  }

  async function addSectionFromHeader() {
    preview = false;
    const sectionId = handleAddSection();
    await scrollToExerciseElement(`exercise-section-${sectionId}`);
  }

  function togglePreviewMode() {
    preview = !preview;
    reorderQuestions = false;
  }

  const isConversionActive = $derived(
    publicConversionFlow.isActive && publicConversionFlow.courseId === courseApi.course?.id
  );
</script>

<Page.Header
  isSticky={!isConversionActive}
  class="ui:my-0 ui:border-border ui:bg-background min-h-9 w-full border-b px-4 pt-4 pb-3 md:px-6 md:pt-5 md:pb-4 {isConversionActive
    ? ''
    : 'ui:top-12 ui:z-app-bar'}"
>
  <Page.HeaderContent>
    <Page.Title class="flex flex-col gap-2">
      <span>{exerciseDisplayTitle}</span>
      <RoleBasedSecurity allowedRoles={[1, 2]}>
        {#if teacherAutoGradeBadge === 'auto'}
          <Badge variant="outline" class="font-normal">
            {$t('course.navItem.lessons.exercises.all_exercises.auto_graded_badge')}
          </Badge>
        {:else if teacherAutoGradeBadge === 'manual'}
          <Badge variant="warning" class="font-normal">
            {$t('course.navItem.lessons.exercises.all_exercises.manual_grading_required_badge')}
          </Badge>
        {/if}
      </RoleBasedSecurity>
    </Page.Title>
  </Page.HeaderContent>
  <Page.Action>
    <div class="flex items-center gap-2">
      {#if $isCourseLearnerView && courseApi.course?.id && exerciseId && !showMobileBottomNav}
        <ContentNavigationActions courseId={courseApi.course.id} {exerciseId} />
      {/if}

      <RoleBasedSecurity allowedRoles={[1, 2]}>
        {#if selectedTab === 'questions'}
          <div class="right-0 flex w-full items-center justify-end">
            <div class="flex flex-wrap items-center justify-end gap-2">
              <ButtonGroup.Root>
                <Button variant="outline" size="sm" onclick={addQuestionFromHeader}>
                  <CirclePlusIcon size={16} />
                  {$t('course.navItem.lessons.exercises.all_exercises.add_question')}
                </Button>
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    {#snippet child({ props })}
                      <Button
                        {...props}
                        type="button"
                        variant="outline"
                        size="icon-sm"
                        aria-label={$t('course.navItem.lessons.exercises.all_exercises.add')}
                      >
                        <ChevronDownIcon size={16} />
                      </Button>
                    {/snippet}
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end">
                    <DropdownMenu.Item onclick={addSectionFromHeader}>
                      {$t('course.navItem.lessons.exercises.all_exercises.add_section')}
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </ButtonGroup.Root>

              <ButtonGroup.Root>
                <Button variant="outline" size="sm" onclick={togglePreviewMode}>
                  {#if preview}
                    <PencilIcon size={16} />
                    {$t('course.navItem.lessons.exercises.all_exercises.view_mode.edit')}
                  {:else}
                    <EyeIcon size={16} />
                    {$t('course.navItem.lessons.exercises.all_exercises.preview')}
                  {/if}
                </Button>
              </ButtonGroup.Root>

              <ButtonGroup.Root>
                <Button size="sm" onclick={handleSave} loading={isSaving}>
                  {$t('course.navItem.lessons.exercises.all_exercises.save')}
                </Button>
                <ButtonGroup.Separator />
                <DropdownMenu.Root>
                  <DropdownMenu.Trigger>
                    {#snippet child({ props })}
                      <Button
                        {...props}
                        type="button"
                        variant="default"
                        size="icon-sm"
                        aria-label={$t('course.navItem.lessons.exercises.all_exercises.more')}
                      >
                        <MoreHorizontalIcon class="h-4 w-4" />
                      </Button>
                    {/snippet}
                  </DropdownMenu.Trigger>
                  <DropdownMenu.Content align="end">
                    {#if hasSections($questionnaire.sections)}
                      <DropdownMenu.Item onclick={() => (reorderQuestions = !reorderQuestions)}>
                        {reorderQuestions
                          ? $t('course.navItem.lessons.exercises.all_exercises.reorder_done')
                          : $t('course.navItem.lessons.exercises.all_exercises.reorder')}
                      </DropdownMenu.Item>
                    {:else}
                      <DropdownMenu.Item onclick={() => ($questionnaireOrder.open = true)}>
                        {$t('course.navItem.lessons.exercises.all_exercises.reorder')}
                      </DropdownMenu.Item>
                    {/if}
                    <DropdownMenu.Item
                      disabled={!courseApi.course?.id || !exerciseId}
                      onclick={() => {
                        if (courseApi.course?.id && exerciseId) {
                          exerciseApi.notifyStudents(courseApi.course.id, exerciseId);
                        }
                      }}
                    >
                      {$t('course.navItem.lessons.exercises.all_exercises.notify.action')}
                    </DropdownMenu.Item>
                    <DropdownMenu.Separator />
                    <DropdownMenu.Item
                      class="text-red-600 focus:text-red-600 dark:text-red-400"
                      onclick={() => (shouldDeleteExercise = true)}
                    >
                      {$t('course.navItem.lessons.exercises.all_exercises.delete_exercise')}
                    </DropdownMenu.Item>
                  </DropdownMenu.Content>
                </DropdownMenu.Root>
              </ButtonGroup.Root>
            </div>
          </div>
        {/if}

        <!-- <RefreshPageData onRefresh={() => refreshExercisePageData(courseApi.course?.id ?? '', exerciseId)} /> -->
      </RoleBasedSecurity>
    </div>
  </Page.Action>
</Page.Header>

{#if $exerciseRemoteUpdateNotice?.exerciseId === exerciseId}
  <Alert.Root variant="information" class="mx-3 mb-4 sm:mx-4">
    <InfoIcon />
    <Alert.Title>
      {$exerciseRemoteUpdateNotice.type === 'conflict'
        ? $t('course.navItem.lessons.exercises.all_exercises.remote_update.conflict_title')
        : $t('course.navItem.lessons.exercises.all_exercises.remote_update.merged_title')}
    </Alert.Title>
    <Alert.Description class="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <span>
        {$exerciseRemoteUpdateNotice.type === 'conflict'
          ? $t('course.navItem.lessons.exercises.all_exercises.remote_update.conflict_description', {
              count: $exerciseRemoteUpdateNotice.conflictCount
            })
          : $t('course.navItem.lessons.exercises.all_exercises.remote_update.merged_description')}
      </span>
      <div class="flex shrink-0 gap-2">
        {#if $exerciseRemoteUpdateNotice.type === 'conflict'}
          <Button size="sm" variant="outline" onclick={dismissExerciseRemoteUpdateNotice}>
            {$t('course.navItem.lessons.exercises.all_exercises.remote_update.keep_mine')}
          </Button>
          <Button size="sm" onclick={applyAssistantExerciseConflictChoice}>
            {$t('course.navItem.lessons.exercises.all_exercises.remote_update.use_assistant')}
          </Button>
        {:else}
          <Button size="sm" variant="outline" onclick={dismissExerciseRemoteUpdateNotice}>
            {$t('course.navItem.lessons.exercises.all_exercises.remote_update.dismiss')}
          </Button>
        {/if}
      </div>
    </Alert.Description>
  </Alert.Root>
{/if}

<Page.Body class="w-full gap-0">
  {#snippet child()}
    <div class="mx-auto w-full overflow-x-hidden px-3 pt-4 pb-20 sm:w-[90%] sm:px-4 lg:max-w-5xl">
      {#if !$isStudentExperience}
        <PublicConversionBanner
          {exerciseId}
          onJumpToQuestion={() => {
            selectedTab = 'questions';
            preview = false;
            reorderQuestions = false;
          }}
          onSave={handleSave}
        />
      {/if}

      {#if $isStudentExperience}
        {#if isExerciseAccessible}
          <ViewMode {preview} {exerciseId} isFetchingExercise={isFetching} {mySubmissions} {myAnswerKey} />
        {:else}
          <StudentContentLockedNotice
            reason={isExercisePathLocked
              ? 'path_locked'
              : isExerciseProgressionLocked
                ? 'progression_locked'
                : 'teacher_locked'}
            contentType={ContentType.Exercise}
            blockingItemTitle={progressionBlockingItemTitle}
          />
        {/if}
      {:else}
        <UnderlineTabs.Root bind:value={selectedTab} class="mb-4">
          <UnderlineTabs.List>
            <UnderlineTabs.Trigger value="questions">
              {$t('course.navItem.lessons.exercises.all_exercises.questions')}
            </UnderlineTabs.Trigger>
            <UnderlineTabs.Trigger value="settings">
              {$t('course.navItem.lessons.exercises.all_exercises.settings')}
            </UnderlineTabs.Trigger>
            <UnderlineTabs.Trigger value="submissions">
              {$t('course.navItem.lessons.exercises.all_exercises.analytics.submissions')}

              <Badge variant="outline">{submissions.length}</Badge>
            </UnderlineTabs.Trigger>
          </UnderlineTabs.List>
          <UnderlineTabs.Content value="questions" class="mx-auto w-full md:max-w-3xl">
            <UpdateDescription {preview} />
            {#if !preview}
              <EditMode
                {exerciseId}
                {goBack}
                {requiresPositivePointsForAutoGrade}
                {isPublicCourse}
                {reorderQuestions}
              />
            {:else}
              <ViewMode {preview} {exerciseId} isFetchingExercise={isFetching} {mySubmissions} {myAnswerKey} />
            {/if}
          </UnderlineTabs.Content>
          <UnderlineTabs.Content value="settings">
            <ExerciseSettingsTab
              {exerciseId}
              onBeforeSave={runPassedPolicySaveGuard}
              totalSubmissions={submissions.length}
            />
          </UnderlineTabs.Content>
          <UnderlineTabs.Content value="submissions">
            {#if canGradeSubmissions}
              <Submissions bind:exerciseId {submissions} {enrolledStudentKeys} />
            {:else}
              <Empty
                title={$t('course.navItem.submissions.access.denied_title')}
                description={$t('course.navItem.submissions.access.denied_description')}
                icon={LockKeyhole}
                variant="page"
              />
            {/if}
          </UnderlineTabs.Content>
        </UnderlineTabs.Root>

        <Dialog.Root
          bind:open={shouldDeleteExercise}
          onOpenChange={(isOpen) => {
            if (!isOpen) shouldDeleteExercise = false;
          }}
        >
          <Dialog.Content class="w-2/4">
            <Dialog.Header>
              <Dialog.Title>{$t('course.navItem.lessons.exercises.all_exercises.edit_mode.delete_modal')}</Dialog.Title>
            </Dialog.Header>
            <form onsubmit={(e) => e.preventDefault()}>
              <h1 class="text-xl dark:text-white">
                {$t('course.navItem.lessons.exercises.all_exercises.edit_mode.sure')}
              </h1>

              <div class="mt-5 flex items-center justify-between">
                <Button variant="outline" type="submit" onclick={() => (shouldDeleteExercise = false)}>
                  {$t('course.navItem.lessons.exercises.all_exercises.edit_mode.no')}
                </Button>
                <Button disabled={isDeleting} onclick={handleDeleteExercise} loading={isDeleting}>
                  {isDeleting
                    ? $t('course.navItem.lessons.exercises.all_exercises.edit_mode.deleting')
                    : $t('course.navItem.lessons.exercises.all_exercises.edit_mode.yes')}
                </Button>
              </div>
            </form>
          </Dialog.Content>
        </Dialog.Root>

        <Dialog.Root
          open={passedPolicyDialog.open}
          onOpenChange={(isOpen) => {
            if (!isOpen && passedPolicyDialog.open) closePassedPolicyDialog('cancel');
          }}
        >
          <Dialog.Content class="max-h-[90dvh] w-[min(92vw,36rem)] overflow-y-auto">
            <Dialog.Header>
              <Dialog.Title>
                {passedPolicyDialog.hasSingleAttemptWarning
                  ? $t('course.navItem.lessons.exercises.all_exercises.guard.attempts_title')
                  : $t('course.navItem.lessons.exercises.all_exercises.guard.title')}
              </Dialog.Title>
              <Dialog.Description>
                {$t('course.navItem.lessons.exercises.all_exercises.guard.description')}
              </Dialog.Description>
            </Dialog.Header>

            <div class="space-y-4">
              {#if passedPolicyDialog.hasSingleAttemptWarning}
                <RadioGroup.Root
                  value={passedPolicyAttemptChoice}
                  onValueChange={(value) => {
                    if (value === 'retry' || value === 'single') {
                      passedPolicyAttemptChoice = value;
                    }
                  }}
                  class="gap-3"
                >
                  <label
                    for="passed-policy-retry"
                    class="flex cursor-pointer items-start gap-3 rounded-md border p-3 {passedPolicyAttemptChoice ===
                    'retry'
                      ? 'ui:border-primary'
                      : ''}"
                  >
                    <RadioGroup.Item value="retry" id="passed-policy-retry" class="mt-0.5" />
                    <div class="flex flex-col gap-1">
                      <span class="flex flex-wrap items-center gap-2 text-sm font-medium">
                        {$t('course.navItem.lessons.exercises.all_exercises.guard.retry_option')}
                        <Badge variant="secondary">
                          {$t('course.navItem.lessons.exercises.all_exercises.guard.recommended')}
                        </Badge>
                      </span>
                      <span class="ui:text-muted-foreground text-sm">
                        {$t('course.navItem.lessons.exercises.all_exercises.guard.retry_option_description')}
                      </span>
                    </div>
                  </label>

                  <label
                    for="passed-policy-single"
                    class="flex cursor-pointer items-start gap-3 rounded-md border p-3 {passedPolicyAttemptChoice ===
                    'single'
                      ? 'ui:border-primary'
                      : ''}"
                  >
                    <RadioGroup.Item value="single" id="passed-policy-single" class="mt-0.5" />
                    <div class="flex flex-col gap-1">
                      <span class="text-sm font-medium">
                        {$t('course.navItem.lessons.exercises.all_exercises.guard.single_attempt_option')}
                      </span>
                      <span class="ui:text-muted-foreground text-sm">
                        {$t('course.navItem.lessons.exercises.all_exercises.guard.single_attempt_option_description')}
                      </span>
                    </div>
                  </label>
                </RadioGroup.Root>
              {/if}

              {#if passedPolicyDialog.hasManualWarning}
                <Alert.Root variant="information">
                  <InfoIcon />
                  <Alert.Title>
                    {$t('course.navItem.lessons.exercises.all_exercises.guard.manual_notice_title')}
                  </Alert.Title>
                  <Alert.Description>
                    {$t('course.navItem.lessons.exercises.all_exercises.guard.manual_notice_description')}
                    <ul class="list-disc pl-5">
                      {#each passedPolicyDialog.manualQuestions as question, index (question.id)}
                        <li>{getQuestionDisplayTitle(question, index)}</li>
                      {/each}
                    </ul>
                  </Alert.Description>
                </Alert.Root>
              {/if}
            </div>

            <div class="mt-6 flex justify-end gap-2">
              <Button variant="outline" type="button" onclick={() => closePassedPolicyDialog('cancel')}>
                {$t('course.navItem.lessons.exercises.all_exercises.guard.cancel')}
              </Button>
              <Button type="button" onclick={() => closePassedPolicyDialog('save')}>
                {passedPolicyDialog.hasSingleAttemptWarning
                  ? $t('course.navItem.lessons.exercises.all_exercises.guard.save_continue')
                  : $t('course.navItem.lessons.exercises.all_exercises.guard.save_anyway')}
              </Button>
            </div>
          </Dialog.Content>
        </Dialog.Root>
      {/if}
    </div>
  {/snippet}
</Page.Body>

<UnsavedChanges bind:hasUnsavedChanges onAbandon={discardExerciseDraft} />
