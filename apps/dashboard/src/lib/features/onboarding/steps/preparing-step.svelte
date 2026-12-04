<script lang="ts">
  import { t } from '$lib/utils/functions/translations';
  import { onMount, untrack } from 'svelte';
  import { browser } from '$app/environment';
  import { Button } from '@cio/ui/base/button';
  import { Alert, AlertDescription, AlertTitle } from '@cio/ui/base/alert';
  import { HighlightText } from '@cio/ui/custom/highlight-text';
  import CheckIcon from '@lucide/svelte/icons/check';
  import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import OnboardingLogo from '$features/onboarding/components/onboarding-logo.svelte';
  import PreparingBlocksPanel from '$features/onboarding/components/preparing-blocks-panel.svelte';
  import { onboardingFlowApi } from '$features/onboarding/api/onboarding-flow.svelte';
  import {
    buildEnding,
    PREPARING_ROWS,
    rowStatus,
    sampleProgress,
    starterBlocks,
    starterProgress,
    websiteBlocks,
    websiteProgress,
    type BuildEnding,
    type PreparingBlockLabels,
    type PreparingRow
  } from '$features/onboarding/utils/preparing';
  import {
    buildHeadingKey,
    canRetryCourseBuild,
    gateReasonKey,
    outlineReasonKey,
    readyCourseIds,
    sourceKindKey,
    sourceLabel
  } from '$features/course-build';
  import type { CourseBuildSummary } from '$features/course-build';

  const ROW_LABELS: Record<PreparingRow, string> = {
    understanding: 'onboarding.v2.preparing.rows.understanding',
    drafting: 'onboarding.v2.preparing.rows.drafting',
    organising: 'onboarding.v2.preparing.rows.organising',
    finishing: 'onboarding.v2.preparing.rows.finishing'
  };

  const HEADINGS: Record<PreparingRow, string> = {
    understanding: 'onboarding.v2.preparing.headings.understanding',
    drafting: 'onboarding.v2.preparing.headings.drafting',
    organising: 'onboarding.v2.preparing.headings.organising',
    finishing: 'onboarding.v2.preparing.headings.finishing'
  };

  const HIGHLIGHTS: Record<PreparingRow, string> = {
    understanding: 'onboarding.v2.preparing.headings_highlight.understanding',
    drafting: 'onboarding.v2.preparing.headings_highlight.drafting',
    organising: 'onboarding.v2.preparing.headings_highlight.organising',
    finishing: 'onboarding.v2.preparing.headings_highlight.finishing'
  };

  const TICK_MS = 250;

  const reducedMotion = browser && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  let now = $state(Date.now());
  let sampleStartedAt = $state<number | null>(null);
  let poll: AbortController | null = null;
  let isUnmounted = false;

  const starter = $derived(onboardingFlowApi.starter);
  const isSample = $derived(starter?.mode === 'sample');
  const build = $derived(starter?.mode === 'website' ? starter.build : null);
  const starterDone = $derived(Boolean(starter && starter.status !== 'PENDING' && starter.status !== 'RUNNING'));
  const regenerationsLeft = $derived(starter?.regenerationsLeft ?? 0);

  const progress = $derived.by(() => {
    if (build) return websiteProgress(build);
    if (isSample) return sampleProgress(reducedMotion ? Infinity : now - (sampleStartedAt ?? now), starterDone);

    return starterProgress(starter?.stage ?? 'queued', starterDone);
  });

  const currentRow = $derived(PREPARING_ROWS[Math.min(progress.current, PREPARING_ROWS.length - 1)]);
  const ending = $derived(buildEnding(build));
  const buildStopped = $derived(ending === 'nothing' || ending === 'failed' || ending === 'canceled');
  const canTryBuildAgain = $derived(
    (ending === 'nothing' || ending === 'failed') && canRetryCourseBuild(build) && regenerationsLeft > 0
  );

  const canContinue = $derived(
    build || isSample ? progress.finished : onboardingFlowApi.isStarterReady(now) || onboardingFlowApi.isStarterMissing
  );

  const failed = $derived(starter?.status === 'FAILED');
  const hasDrafts = $derived((starter?.drafts.length ?? 0) > 0);
  const warning = $derived(starter?.warning ?? null);
  const canTryStarterAgain = $derived(failed && !hasDrafts && regenerationsLeft > 0);
  const canContinueInBackground = $derived(
    (starter?.mode === 'website' || starter?.mode === 'ai') && !canContinue && !ending && !failed
  );

  const orgName = $derived(
    onboardingFlowApi.state?.organization?.name ?? onboardingFlowApi.state?.brand.productName ?? ''
  );

  const startingFrom = $derived.by(() => {
    const business = onboardingFlowApi.state?.business;
    const websiteUrl = business?.websiteUrl ?? build?.sources[0]?.url;
    if (starter?.mode === 'website' && websiteUrl) {
      return $t('onboarding.v2.preparing.subtitle_from_site', { site: sourceLabel({ url: websiteUrl }) });
    }
    if (starter?.mode === 'ai' && business?.contextMode === 'description') {
      return $t('onboarding.v2.preparing.subtitle_from_description');
    }

    return '';
  });

  const visibleSources = $derived(
    (build?.sources ?? []).filter((source) => source.status !== 'FAILED' || source.pagesRead)
  );

  const blockLabels = $derived<PreparingBlockLabels>({
    workspace: orgName || $t('onboarding.v2.preparing.workspace_block'),
    waiting: $t('onboarding.v2.preparing.waiting_block'),
    courseKind: $t('onboarding.v2.preparing.block_kind.course'),
    workspaceKind: $t('onboarding.v2.preparing.block_kind.workspace'),
    states: {
      planned: $t('onboarding.v2.preparing.block_status.planned'),
      writing: $t('onboarding.v2.preparing.block_status.writing'),
      ready: $t('onboarding.v2.preparing.block_status.ready'),
      failed: $t('onboarding.v2.preparing.block_status.failed')
    }
  });

  const blocks = $derived(
    build
      ? websiteBlocks(build, progress, blockLabels)
      : starterBlocks(starter?.drafts.map((draft) => draft.title) ?? [], progress, blockLabels)
  );

  interface EndingCopy {
    heading: string;
    highlight: string;
    body: string;
  }

  function endingCopy(kind: BuildEnding, stoppedBuild: CourseBuildSummary, canTryAgain: boolean): EndingCopy {
    if (kind === 'canceled') {
      return {
        heading: 'onboarding.v2.preparing.canceled.heading',
        highlight: 'onboarding.v2.preparing.canceled.heading_highlight',
        body: 'onboarding.v2.preparing.canceled.body'
      };
    }

    const heading = buildHeadingKey(stoppedBuild);
    const bodyByEnding: Record<Exclude<BuildEnding, 'canceled'>, string> = {
      outline: outlineReasonKey(stoppedBuild.gateReason),
      nothing: gateReasonKey(stoppedBuild.gateReason),
      failed: canTryAgain ? 'onboarding.v2.preparing.failed_body' : 'onboarding.v2.preparing.failed_body_final'
    };

    return { heading, highlight: `${heading}_highlight`, body: bodyByEnding[kind] };
  }

  const stoppedCopy = $derived(ending && build ? endingCopy(ending, build, canTryBuildAgain) : null);

  const statusLine = $derived.by(() => {
    if (stoppedCopy) return $t(stoppedCopy.heading);

    const readyCount = build ? readyCourseIds(build).size : 0;
    const courses = build?.courses.length
      ? $t('onboarding.v2.preparing.status_courses', { ready: readyCount, total: build.courses.length })
      : '';
    const step = canContinue
      ? $t('onboarding.v2.preparing.status_ready')
      : $t('onboarding.v2.preparing.status_step', {
          current: PREPARING_ROWS.indexOf(currentRow) + 1,
          total: PREPARING_ROWS.length,
          row: $t(ROW_LABELS[currentRow])
        });

    return [step, courses].filter(Boolean).join(' ');
  });

  $effect(() => {
    if (!starter || untrack(() => sampleStartedAt) !== null) return;

    sampleStartedAt = Date.now();
  });

  function watchStarter() {
    if (isUnmounted) return;

    poll?.abort();
    const controller = new AbortController();
    poll = controller;
    void onboardingFlowApi.pollStarter(controller.signal);
  }

  async function handleContinue() {
    await onboardingFlowApi.navigateTo('/onboarding/customise');
  }

  async function handleRegenerate() {
    const started = await onboardingFlowApi.regenerateStarter();
    if (started) watchStarter();
  }

  onMount(() => {
    watchStarter();

    const ticker = setInterval(() => {
      now = Date.now();
    }, TICK_MS);

    return () => {
      isUnmounted = true;
      poll?.abort();
      clearInterval(ticker);
    };
  });
</script>

<svelte:head>
  <title>{$t('onboarding.v2.preparing.title')}</title>
</svelte:head>

<div class="ui:bg-background grid min-h-screen grid-cols-1 lg:grid-cols-2" data-testid="onboarding-preparing">
  <section class="relative isolate flex min-w-0 flex-col justify-center px-6 pt-24 pb-6 lg:px-[8vw] lg:pt-20 lg:pb-16">
    <div class="prep-wash absolute inset-0 -z-20" aria-hidden="true"></div>
    <div class="prep-dots absolute inset-0 -z-10" aria-hidden="true"></div>

    <OnboardingLogo class="absolute top-7 left-6 pt-0 md:pt-0 lg:left-[8vw]" />

    <p class="sr-only" role="status" data-testid="onboarding-preparing-status">{statusLine}</p>

    {#if stoppedCopy}
      <div
        class="prep-orb grid size-14 place-items-center rounded-full"
        class:prep-orb-warning={buildStopped}
        aria-hidden="true"
      >
        {#if buildStopped}
          <TriangleAlertIcon class="custom size-6" />
        {:else}
          <CheckIcon class="custom size-6" />
        {/if}
      </div>

      <h2
        class="mt-5 text-[clamp(32px,4vw,52px)] leading-[1.04] font-extrabold tracking-[-0.05em] text-balance"
        data-testid="onboarding-preparing-stopped"
      >
        <HighlightText variant="swipe" text={$t(stoppedCopy.heading)} highlight={$t(stoppedCopy.highlight)} />
      </h2>

      <p class="ui:text-muted-foreground mt-3.5 max-w-[30rem] text-[18px] leading-[1.5]">{$t(stoppedCopy.body)}</p>

      <div class="mt-8 flex flex-wrap gap-2">
        {#if canTryBuildAgain}
          <Button
            variant="outline"
            size="sm"
            onclick={handleContinue}
            loading={onboardingFlowApi.isNavigating}
            testId="onboarding-preparing-continue-without"
          >
            {$t('onboarding.v2.preparing.continue_without')}
          </Button>
          <Button
            size="sm"
            onclick={handleRegenerate}
            loading={onboardingFlowApi.isRegenerating}
            disabled={onboardingFlowApi.isRegenerating}
            testId="onboarding-preparing-try-again"
          >
            {$t('onboarding.v2.preparing.try_again')}
          </Button>
        {:else if buildStopped && ending !== 'canceled'}
          <Button
            onclick={handleContinue}
            loading={onboardingFlowApi.isNavigating}
            testId="onboarding-preparing-continue-without"
          >
            {$t('onboarding.v2.preparing.continue_without')}
            <ArrowRightIcon class="custom size-4" aria-hidden="true" />
          </Button>
        {:else}
          <Button
            onclick={handleContinue}
            loading={onboardingFlowApi.isNavigating}
            testId="onboarding-preparing-continue"
          >
            {$t('onboarding.v2.common.continue')}
            <ArrowRightIcon class="custom size-4" aria-hidden="true" />
          </Button>
        {/if}
      </div>
    {:else}
      <p class="ui:text-muted-foreground font-mono text-xs tracking-[0.12em] uppercase">
        {$t('onboarding.v2.preparing.counter', {
          current: String(PREPARING_ROWS.indexOf(currentRow) + 1),
          total: String(PREPARING_ROWS.length)
        })}
      </p>

      <h2 class="mt-3.5 text-[clamp(36px,4.4vw,60px)] leading-[1.02] font-extrabold tracking-[-0.05em] text-balance">
        <HighlightText variant="swipe" text={$t(HEADINGS[currentRow])} highlight={$t(HIGHLIGHTS[currentRow])} />
      </h2>

      <p class="ui:text-muted-foreground mt-3.5 max-w-[30rem] text-[18px] leading-[1.5]">
        {$t(isSample ? 'onboarding.v2.preparing.subtitle_sample' : 'onboarding.v2.preparing.subtitle', { orgName })}
        {#if !isSample && startingFrom}
          {startingFrom}
        {/if}
      </p>

      <ol class="mt-8 max-w-[30rem]" aria-label={$t('onboarding.v2.preparing.checklist_label')}>
        {#each PREPARING_ROWS as row (row)}
          {@const status = rowStatus(progress, row)}
          <li
            class="prep-step border-t py-[13px] text-[15px] last:border-b"
            class:now={status === 'now'}
            class:done={status === 'done'}
            aria-current={status === 'now' ? 'step' : undefined}
          >
            <div class="flex items-center gap-3">
              <i class="grid size-[18px] shrink-0 place-items-center rounded-full border-[1.5px] border-current">
                <CheckIcon class="custom size-2.5" aria-hidden="true" />
              </i>
              <span class="flex-1">{$t(ROW_LABELS[row])}</span>
              <em class="font-mono text-[11px] tracking-[0.1em] uppercase not-italic">
                {#if status === 'done'}
                  {$t('onboarding.v2.preparing.states.done')}
                {:else if status === 'now'}
                  {$t('onboarding.v2.preparing.states.now')}
                {/if}
              </em>
            </div>

            {#if build && row === 'understanding' && visibleSources.length}
              <ul
                class="ui:text-muted-foreground mt-1.5 pl-[30px] text-[13px]"
                data-testid="onboarding-preparing-sources"
              >
                {#each visibleSources as source (source.url)}
                  <li class="truncate">
                    {$t(sourceKindKey(source.kind))} · {$t('course_build.source_pages', { count: source.pagesRead })}
                  </li>
                {/each}
              </ul>
            {:else if build && row === 'organising' && build.courses.length}
              <ul
                class="ui:text-muted-foreground mt-1.5 pl-[30px] text-[13px]"
                data-testid="onboarding-preparing-titles"
              >
                {#each build.courses as course (course.id)}
                  <li class="truncate">{course.title}</li>
                {/each}
              </ul>
            {/if}
          </li>
        {/each}
      </ol>

      {#if warning === 'WEBSITE_UNREADABLE'}
        <Alert class="mt-6 max-w-[30rem]">
          <AlertTitle>{$t('onboarding.v2.preparing.warning.title')}</AlertTitle>
          <AlertDescription>{$t('onboarding.v2.preparing.warning.body')}</AlertDescription>
        </Alert>
      {:else if failed && hasDrafts}
        <Alert class="mt-6 max-w-[30rem]">
          <AlertTitle>{$t('onboarding.v2.preparing.failed_partial.title')}</AlertTitle>
          <AlertDescription>{$t('onboarding.v2.preparing.failed_partial.body')}</AlertDescription>
        </Alert>
      {:else if failed && !hasDrafts}
        <Alert variant="destructive" class="mt-6 max-w-[30rem]">
          <AlertTitle>{$t('onboarding.v2.preparing.failed.title')}</AlertTitle>
          <AlertDescription>{$t('onboarding.v2.preparing.failed.body')}</AlertDescription>
        </Alert>
      {/if}

      {#if starter?.mode === 'website'}
        <p class="ui:text-muted-foreground mt-6 max-w-[30rem] text-sm" data-testid="onboarding-preparing-note">
          {$t('onboarding.v2.preparing.background_note')}
        </p>
      {:else if canContinueInBackground}
        <p class="ui:text-muted-foreground mt-6 max-w-[30rem] text-sm" data-testid="onboarding-preparing-note">
          {$t('onboarding.v2.preparing.background_note_ai')}
        </p>
      {/if}

      {#if failed && !hasDrafts}
        <div class="mt-8 flex flex-wrap gap-2">
          {#if canTryStarterAgain}
            <Button
              variant="secondary"
              size="sm"
              onclick={handleRegenerate}
              loading={onboardingFlowApi.isRegenerating}
              disabled={onboardingFlowApi.isRegenerating}
              testId="onboarding-preparing-try-again"
            >
              {$t('onboarding.v2.preparing.try_again')}
            </Button>
          {/if}
          <Button
            variant={canTryStarterAgain ? 'outline' : 'default'}
            size="sm"
            onclick={handleContinue}
            loading={onboardingFlowApi.isNavigating}
            testId="onboarding-preparing-continue-without"
          >
            {$t('onboarding.v2.preparing.continue_without')}
          </Button>
        </div>
      {:else if canContinue}
        <Button
          class="mt-8 w-full sm:w-fit"
          onclick={handleContinue}
          loading={onboardingFlowApi.isNavigating}
          testId="onboarding-preparing-continue"
        >
          {$t('onboarding.v2.common.continue')}
          <ArrowRightIcon class="custom size-4" aria-hidden="true" />
        </Button>
      {:else if canContinueInBackground}
        <Button
          class="mt-6 w-full sm:w-fit"
          variant="secondary"
          onclick={handleContinue}
          loading={onboardingFlowApi.isNavigating}
          testId="onboarding-preparing-continue-background"
        >
          {$t('onboarding.v2.preparing.continue_background')}
          <ArrowRightIcon class="custom size-4" aria-hidden="true" />
        </Button>
      {/if}
    {/if}
  </section>

  <PreparingBlocksPanel {blocks} />
</div>

<style>
  .prep-wash {
    background: linear-gradient(180deg, #e8eeff 0%, #f1f0fa 46%, #fafafa 100%);
  }

  :global(.dark) .prep-wash {
    background: linear-gradient(
      180deg,
      color-mix(in oklab, var(--primary) 14%, var(--background)) 0%,
      color-mix(in oklab, var(--primary) 6%, var(--background)) 46%,
      var(--background) 100%
    );
  }

  .prep-dots {
    background-image: radial-gradient(rgb(2 51 189 / 0.16) 1.2px, transparent 1.2px);
    background-size: 18px 18px;
    mask-image: radial-gradient(ellipse 70% 60% at 50% 30%, #000 0%, transparent 75%);
    -webkit-mask-image: radial-gradient(ellipse 70% 60% at 50% 30%, #000 0%, transparent 75%);
    pointer-events: none;
  }

  :global(.dark) .prep-dots {
    background-image: radial-gradient(color-mix(in oklab, var(--primary) 32%, transparent) 1.2px, transparent 1.2px);
  }

  .prep-step {
    color: var(--muted-foreground);
    transition: color 240ms cubic-bezier(0.22, 1, 0.36, 1);
  }

  .prep-step i :global(svg) {
    opacity: 0;
  }

  .prep-step em {
    color: var(--muted-foreground);
  }

  .prep-step.now {
    color: var(--foreground);
  }

  .prep-step.now i {
    border-style: dashed;
    animation: prep-spin 2.4s linear infinite;
  }

  .prep-step.now em {
    color: var(--primary);
  }

  .prep-step.done {
    color: color-mix(in oklab, var(--foreground) 82%, var(--background));
  }

  .prep-step.done i {
    background: var(--primary);
    border-color: var(--primary);
    color: var(--primary-foreground);
  }

  .prep-step.done i :global(svg) {
    opacity: 1;
  }

  .prep-orb {
    background: color-mix(in oklab, var(--primary) 12%, var(--background));
    color: var(--primary);
  }

  .prep-orb-warning {
    background: #fef3c7;
    color: #b45309;
  }

  :global(.dark) .prep-orb-warning {
    background: color-mix(in oklab, #f59e0b 18%, var(--background));
    color: #fbbf24;
  }

  @keyframes prep-spin {
    to {
      transform: rotate(360deg);
    }
  }

  @media (prefers-reduced-motion: reduce) {
    .prep-step.now i {
      animation: none;
    }
  }
</style>
