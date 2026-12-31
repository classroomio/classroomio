<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { transcriptionApi } from '$features/settings/api/transcription.svelte';
  import {
    BuyTranscriptionMinutesDialog,
    TranscriptionHistoryCard,
    TranscriptionMinutesCard
  } from '$features/settings/components/video';
  import { snackbar } from '$features/ui/snackbar/store';
  import { canUploadLessonMedia, currentOrg, isOrgAdmin } from '$lib/utils/store/org';
  import { UpgradeBanner, UpgradeLock } from '$features/ui';
  import { PLAN_FEATURE } from '@cio/utils/plans';
  import { t } from '$lib/utils/functions/translations';

  let buyOpen = $state(false);
  let lastFetchedOrgId = $state<string | null>(null);

  $effect(() => {
    const orgId = $currentOrg.id;

    if (!orgId || orgId === lastFetchedOrgId) {
      return;
    }

    lastFetchedOrgId = orgId;
    void transcriptionApi.fetchSummary(orgId);

    if ($isOrgAdmin) {
      void transcriptionApi.fetchHistory();
    }
  });

  onMount(() => {
    if (page.url.searchParams.get('minutes') === 'success') {
      snackbar.success('snackbar.transcription.purchase_success');
    }
  });

  function handleEnabledChange(enabled: boolean) {
    if (!$currentOrg.id) return;

    void transcriptionApi.setEnabled($currentOrg.id, enabled);
  }
</script>

<div class="mx-auto flex w-full max-w-3xl flex-col gap-8 px-2 pb-12">
  <UpgradeBanner visible={!$canUploadLessonMedia}>{$t('upgrade.video')}</UpgradeBanner>

  <Field.Group>
    <Field.Set>
      <Field.Legend>{$t('settings.video.transcription.heading')}</Field.Legend>
      <Field.Field orientation="horizontal" class="justify-between">
        <div class="max-w-md min-w-0 space-y-0.5">
          <Field.Label class="flex items-center gap-2">
            {$t('settings.video.transcription.label')}
            <UpgradeLock locked={!$canUploadLessonMedia} feature={PLAN_FEATURE.VIDEO_UPLOAD} />
          </Field.Label>
          <Field.Description>{$t('settings.video.transcription.description')}</Field.Description>
        </div>
        <Switch
          checked={transcriptionApi.summary?.enabled ?? false}
          onCheckedChange={handleEnabledChange}
          disabled={!$isOrgAdmin || !$canUploadLessonMedia || !transcriptionApi.summary || transcriptionApi.isSaving}
          data-testid="transcription-enabled-switch"
        />
      </Field.Field>
    </Field.Set>
  </Field.Group>

  <TranscriptionMinutesCard summary={transcriptionApi.summary} onBuy={() => (buyOpen = true)} />

  {#if $isOrgAdmin}
    <TranscriptionHistoryCard
      history={transcriptionApi.history}
      loadingMore={transcriptionApi.isLoadingMoreHistory}
      onLoadMore={() => transcriptionApi.loadMoreHistory()}
    />
  {/if}
</div>

<BuyTranscriptionMinutesDialog bind:open={buyOpen} />
