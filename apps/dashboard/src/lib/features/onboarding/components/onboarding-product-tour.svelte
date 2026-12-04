<script lang="ts">
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import { Button } from '@cio/ui/base/button';
  import { ProductTour, type ProductTourFinishReason, type ProductTourStep } from '@cio/ui/custom/product-tour';
  import { ONBOARDING_TOUR_STEP_IDS, type TOnboardingTourStepId } from '@cio/utils/constants/onboarding';
  import { appInitApi } from '$features/app/init.svelte';
  import { courseApi } from '$features/course/api';
  import { authClient } from '$lib/utils/services/auth/client';
  import { onboardingFlowApi } from '$features/onboarding/api/onboarding-flow.svelte';
  import { TOUR_STEP_DEFINITIONS } from '$features/onboarding/utils/tour-steps';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';

  let isFinished = $state(false);
  let lastCompletedStepId = $state<TOnboardingTourStepId | null>(null);
  let sessionCompletedStepIds = $state<TOnboardingTourStepId[]>([]);

  const session = authClient.useSession();
  const onboarding = $derived(appInitApi.data?.success ? (appInitApi.data.onboarding ?? null) : null);
  const isEmailVerified = $derived(Boolean($profile.isEmailVerified || $session.data?.user?.emailVerified));
  const isTourActive = $derived(
    !isFinished && onboarding?.phase === 'complete' && onboarding.tourStatus === 'active' && isEmailVerified
  );
  const completedStepIds = $derived([
    ...new Set([...(onboardingFlowApi.state?.tour.completedStepIds ?? []), ...sessionCompletedStepIds])
  ]);
  const remainingStepCount = $derived(
    TOUR_STEP_DEFINITIONS.filter((definition) => !completedStepIds.includes(definition.id)).length
  );
  const isReady = $derived(isTourActive && onboardingFlowApi.state !== null);

  const tourOrg = $derived(onboardingFlowApi.state?.organization ?? null);
  const routeId = $derived(page.route.id ?? '');
  const isTourOrgCurrent = $derived(tourOrg !== null && tourOrg.id === $currentOrg.id);
  const isOnTourOrgPage = $derived(
    isTourOrgCurrent && routeId.startsWith('/(app)/org/[slug]') && page.params.slug === tourOrg?.siteName
  );
  const isOnTourOrgCourse = $derived(
    isTourOrgCurrent &&
      routeId.startsWith('/(app)/courses/[id]') &&
      courseApi.course?.group?.organizationId === tourOrg?.id
  );
  const showResumePrompt = $derived(isReady && isOnTourOrgCourse && remainingStepCount > 0);

  const steps = $derived<ProductTourStep[]>(
    TOUR_STEP_DEFINITIONS.map((definition) => ({
      id: definition.id,
      target: definition.target,
      advanceOnTargetClick: definition.advanceOnTargetClick,
      title: $t(`onboarding.v2.tour.steps.${definition.id}.title`),
      body: $t(`onboarding.v2.tour.steps.${definition.id}.body`),
      hint: definition.advanceOnTargetClick ? $t('onboarding.v2.tour.hint_click') : undefined
    }))
  );

  const labels = $derived({
    counter: (position: number, total: number) =>
      $t('onboarding.v2.tour.counter', { position: String(position), total: String(total) }),
    next: $t('onboarding.v2.tour.next'),
    back: $t('onboarding.v2.tour.back'),
    done: $t('onboarding.v2.tour.done'),
    skip: $t('onboarding.v2.tour.skip'),
    region: $t('onboarding.v2.tour.region')
  });

  $effect(() => {
    if (!isTourActive || onboardingFlowApi.state) return;

    void onboardingFlowApi.load();
  });

  function isTourStepId(stepId: string): stepId is TOnboardingTourStepId {
    return (ONBOARDING_TOUR_STEP_IDS as readonly string[]).includes(stepId);
  }

  function setLocalTourStatus(status: 'pending' | 'active' | 'completed' | 'dismissed') {
    if (!appInitApi.data?.success || !appInitApi.data.onboarding) return;

    appInitApi.data.onboarding.tourStatus = status;
  }

  function handleStepComplete(stepId: string) {
    if (!isTourStepId(stepId)) return;

    lastCompletedStepId = stepId;
    sessionCompletedStepIds = [...sessionCompletedStepIds, stepId];
    void onboardingFlowApi.updateTour({ completedStepId: stepId }).then((saved) => {
      if (saved) return;

      sessionCompletedStepIds = sessionCompletedStepIds.filter((id) => id !== stepId);
    });
  }

  async function handleFinish(reason: ProductTourFinishReason) {
    const status = reason === 'done' ? 'completed' : 'dismissed';
    const wasFinished = isFinished;
    const previousStatus = appInitApi.data?.success ? (appInitApi.data.onboarding?.tourStatus ?? null) : null;

    isFinished = true;
    setLocalTourStatus(status);
    const saved = await onboardingFlowApi.updateTour({
      status,
      ...(status === 'completed' && lastCompletedStepId ? { completedStepId: lastCompletedStepId } : {})
    });
    if (saved) return;

    isFinished = wasFinished;
    if (previousStatus) setLocalTourStatus(previousStatus);
  }
</script>

<ProductTour
  {steps}
  {labels}
  {completedStepIds}
  open={isReady && isOnTourOrgPage}
  onStepComplete={handleStepComplete}
  onFinish={handleFinish}
/>

{#if showResumePrompt && tourOrg}
  <section
    class="ui:bg-popover ui:text-popover-foreground ui:border-border ui:z-app-bar-elevated fixed right-4 bottom-4 flex w-80 max-w-[calc(100vw-2rem)] flex-col gap-3 rounded-lg border p-4 shadow-lg max-md:bottom-20"
    aria-label={labels.region}
    data-testid="onboarding-tour-resume"
  >
    <div class="flex flex-col gap-1">
      <h2 class="text-base font-semibold">{$t('onboarding.v2.tour.resume.title')}</h2>
      <p class="ui:text-muted-foreground text-sm">
        {$t('onboarding.v2.tour.resume.body', { count: remainingStepCount })}
      </p>
    </div>
    <div class="flex items-center justify-between gap-2">
      <Button size="sm" variant="ghost" onclick={() => handleFinish('skipped')}>{labels.skip}</Button>
      <Button size="sm" href={resolve(`/org/${tourOrg.siteName}/courses`, {})}>
        {$t('onboarding.v2.tour.resume.action')}
      </Button>
    </div>
  </section>
{/if}
