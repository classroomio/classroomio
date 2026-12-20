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
  import { currentOrg, isOrgAdmin } from '$lib/utils/store/org';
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
  <Field.Group>
    <Field.Set>
      <Field.Legend>{$t('settings.video.transcription.heading')}</Field.Legend>
      <Field.Field orientation="horizontal">
        <div class="min-w-0 flex-1 space-y-0.5">
          <Field.Label>{$t('settings.video.transcription.label')}</Field.Label>
          <Field.Description>{$t('settings.video.transcription.description')}</Field.Description>
        </div>
        <Switch
          checked={transcriptionApi.summary?.enabled ?? false}
          onCheckedChange={handleEnabledChange}
          disabled={!$isOrgAdmin || !transcriptionApi.summary || transcriptionApi.isSaving}
          data-testid="transcription-enabled-switch"
        />
      </Field.Field>
    </Field.Set>
  </Field.Group>

  <TranscriptionMinutesCard summary={transcriptionApi.summary} onBuy={() => (buyOpen = true)} />

  {#if $isOrgAdmin}
    <TranscriptionHistoryCard history={transcriptionApi.history} />
  {/if}
</div>

<BuyTranscriptionMinutesDialog bind:open={buyOpen} />
