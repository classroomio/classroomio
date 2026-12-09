<script lang="ts">
  import { onDestroy } from 'svelte';
  import { goto } from '$app/navigation';
  import { page } from '$app/state';
  import * as Alert from '@cio/ui/base/alert';
  import * as Page from '@cio/ui/base/page';
  import { Button } from '@cio/ui/base/button';
  import { BackButton } from '@cio/ui';
  import { Stepper } from '@cio/ui/custom/stepper';
  import { cohortApi } from '$features/cohort/api';
  import { coursesApi } from '$features/course/api/courses.svelte';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { courseMergeApi } from '../api';
  import {
    MERGE_WIZARD_STEPS,
    buildMergeStartInput,
    capMergeSelection,
    defaultCopyChoices,
    emptyMergeActions,
    type MergeWizardStep
  } from '../utils/merge-utils';
  import type { CourseMergeActions, CourseMergeCopyChoice, CourseMergeSuggestion } from '../utils/types';
  import StepChoose from './step-choose.svelte';
  import StepReview from './step-review.svelte';
  import StepCohorts from './step-cohorts.svelte';
  import StepConfirm from './step-confirm.svelte';
  import MergeProgress from './merge-progress.svelte';
  import MergeResult from './merge-result.svelte';

  const requestedCourseIds = (page.url.searchParams.get('courses') ?? '').split(',').filter(Boolean);
  const initialCourseIds = capMergeSelection(requestedCourseIds, page.url.searchParams.get('primary') ?? '');

  let step = $state<MergeWizardStep>('choose');
  let courseIds = $state<string[]>(initialCourseIds);
  let primaryId = $state(page.url.searchParams.get('primary') ?? initialCourseIds[0] ?? '');
  let primaryChosen = $state(Boolean(page.url.searchParams.get('primary')));
  let actions = $state<CourseMergeActions>(emptyMergeActions());
  let choices = $state<Record<string, CourseMergeCopyChoice>>({});
  let title = $state('');
  let confirmed = $state(false);
  let isMerging = $state(false);
  let seededFor = '';
  let loadedOrgId = '';

  const plan = $derived(courseMergeApi.plan);
  const stepIndex = $derived(MERGE_WIZARD_STEPS.indexOf(step));
  const copyTitles = $derived(Object.fromEntries((plan?.courses ?? []).map((course) => [course.id, course.title])));
  const primaryTitle = $derived(plan?.courses.find((course) => course.id === plan.primaryCourseId)?.title ?? '');
  const hasUnmergeable = $derived(
    plan?.conflicts.some((conflict) => conflict.code === 'COURSE_NOT_MERGEABLE') ?? false
  );
  const canContinue = $derived.by(() => {
    if (!plan || courseMergeApi.isPlanning) return false;
    if (step === 'choose') return courseIds.length >= 2 && !hasUnmergeable;
    if (step === 'cohorts' || step === 'confirm') return plan.conflicts.length === 0;

    return true;
  });
  const canSubmit = $derived(canContinue && confirmed && title.trim().length > 0);

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void loadOrgData();
  });

  onDestroy(() => courseMergeApi.reset());

  async function loadOrgData() {
    void coursesApi.getOrgCourses({ status: 'published' });
    void cohortApi.listCohorts();
    await courseMergeApi.loadSuggestions();

    const [first] = courseMergeApi.suggestions ?? [];
    if (courseIds.length === 0 && first) {
      selectSuggestion(first);
      return;
    }

    void replan();
  }

  async function replan() {
    const copyCourseIds = courseIds.filter((id) => id !== primaryId);
    if (!primaryId || copyCourseIds.length === 0) {
      courseMergeApi.clearPlan();
      return;
    }

    await courseMergeApi.loadPlan({ primaryCourseId: primaryId, copyCourseIds }, actions);
    const result = courseMergeApi.plan;
    if (!result || result.primaryCourseId !== primaryId) return;

    if (!primaryChosen && result.recommendedPrimaryId !== primaryId) {
      primaryId = result.recommendedPrimaryId;
      void replan();
      return;
    }

    const selectionKey = `${primaryId}|${[...copyCourseIds].sort().join(',')}`;
    if (seededFor === selectionKey) return;

    seededFor = selectionKey;
    choices = defaultCopyChoices(result);
    title = result.suggestedTitle;
    const withActivity = result.onlyInCopy
      .filter((item) => item.hasActivity)
      .map((item) => ({ copyCourseId: item.copyCourseId, itemType: item.itemType, itemId: item.itemId }));
    if (withActivity.length > 0) {
      actions = { ...actions, addToPrimary: withActivity };
      void replan();
    }
  }

  function resetSelectionState() {
    actions = emptyMergeActions();
    seededFor = '';
    confirmed = false;
  }

  function selectSuggestion(suggestion: CourseMergeSuggestion) {
    courseIds = capMergeSelection(suggestion.courseIds, suggestion.recommendedPrimaryId);
    primaryId = suggestion.recommendedPrimaryId;
    primaryChosen = false;
    resetSelectionState();
    void replan();
  }

  function addCourses(newCourseIds: string[]) {
    if (newCourseIds.length === 0) return;

    courseIds = capMergeSelection([...courseIds, ...newCourseIds], primaryId);
    if (!primaryId) primaryId = courseIds[0];
    resetSelectionState();
    void replan();
  }

  function removeCourse(courseId: string) {
    courseIds = courseIds.filter((id) => id !== courseId);
    if (primaryId === courseId) {
      primaryId = courseIds[0] ?? '';
      primaryChosen = false;
    }
    resetSelectionState();
    void replan();
  }

  function choosePrimary(courseId: string) {
    primaryId = courseId;
    primaryChosen = true;
    resetSelectionState();
    void replan();
  }

  function changeActions(next: CourseMergeActions) {
    actions = next;
    void replan();
  }

  function recheckConflicts() {
    if (!plan || plan.conflicts.length === 0 || courseMergeApi.isPlanning || isMerging) return;

    void replan();
  }

  function goBack() {
    step = MERGE_WIZARD_STEPS[Math.max(0, stepIndex - 1)]!;
  }

  function goNext() {
    step = MERGE_WIZARD_STEPS[Math.min(MERGE_WIZARD_STEPS.length - 1, stepIndex + 1)]!;
  }

  async function submit() {
    if (!plan || !canSubmit) return;

    isMerging = await courseMergeApi.start(buildMergeStartInput(plan, actions, choices, title));
  }
</script>

<svelte:window onfocus={recheckConflicts} />

<Page.Root class="w-full">
  <Page.Header>
    <Page.HeaderContent>
      <BackButton href={`${$currentOrgPath}/courses`} label={$t('course.merge.back')} class="p-0!" />
      <Page.Title>{$t('course.merge.title')}</Page.Title>
      <Page.Subtitle>{$t('course.merge.subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
  </Page.Header>

  <Page.Body>
    {#snippet child()}
      <div class="mx-auto flex w-full max-w-3xl flex-col gap-8 pb-16">
        {#if isMerging && courseMergeApi.merge && plan}
          {#if courseMergeApi.merge.status === 'COMPLETED'}
            <MergeResult merge={courseMergeApi.merge} {plan} {title} />
          {:else}
            <MergeProgress merge={courseMergeApi.merge} primaryTitle={title || primaryTitle} {copyTitles} />
          {/if}
        {:else}
          <Stepper
            current={stepIndex + 1}
            total={MERGE_WIZARD_STEPS.length}
            stepText={$t('course.merge.step_count', { current: stepIndex + 1, total: MERGE_WIZARD_STEPS.length })}
            label={$t(`course.merge.steps.${step}`)}
          />

          {#if step === 'choose'}
            <StepChoose
              {courseIds}
              {primaryId}
              {plan}
              suggestions={courseMergeApi.suggestions}
              orgCourses={coursesApi.orgCourses}
              onSelectSuggestion={selectSuggestion}
              onAddCourses={addCourses}
              onRemoveCourse={removeCourse}
              onChoosePrimary={choosePrimary}
            />
          {:else if plan && step === 'review'}
            <StepReview {plan} {actions} onChangeActions={changeActions} />
          {:else if plan && step === 'cohorts'}
            <StepCohorts {plan} bind:choices cohorts={cohortApi.cohorts} />
          {:else if plan && step === 'confirm'}
            <StepConfirm {plan} bind:title bind:confirmed />
          {/if}

          {#if courseMergeApi.error}
            <Alert.Root variant="destructive">
              <Alert.Description>{courseMergeApi.error}</Alert.Description>
            </Alert.Root>
          {/if}

          <div class="flex items-center justify-end gap-2">
            {#if stepIndex > 0}
              <Button variant="secondary" size="sm" class="mr-auto" onclick={goBack}>
                {$t('course.merge.actions.back')}
              </Button>
            {/if}
            <Button variant="outline" size="sm" onclick={() => goto(`${$currentOrgPath}/courses`)}>
              {$t('course.merge.actions.cancel')}
            </Button>
            {#if step === 'confirm'}
              <Button
                size="sm"
                onclick={submit}
                disabled={!canSubmit}
                loading={courseMergeApi.isStarting}
                testId="course-merge-submit"
              >
                {$t('course.merge.actions.submit')}
              </Button>
            {:else}
              <Button size="sm" onclick={goNext} disabled={!canContinue} loading={courseMergeApi.isPlanning}>
                {$t('course.merge.actions.next')}
              </Button>
            {/if}
          </div>
        {/if}
      </div>
    {/snippet}
  </Page.Body>
</Page.Root>
