<script lang="ts">
  import { onMount } from 'svelte';
  import { page } from '$app/state';
  import * as Field from '@cio/ui/base/field';
  import { Button } from '@cio/ui/base/button';
  import { Switch } from '@cio/ui/base/switch';
  import { transcriptionApi } from '$features/settings/api/transcription.svelte';
  import {
    BuyTranscriptionMinutesDialog,
    TranscriptionHistoryCard,
    TranscriptionMinutesCard
  } from '$features/settings/components/video';
  import { snackbar } from '$features/ui/snackbar/store';
  import { canUploadLessonMedia, currentOrg, isOrgAdmin } from '$lib/utils/store/org';
  import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';
  import { t } from '$lib/utils/functions/translations';

  let buyOpen = $state(false);
  let lastFetchedOrgId = $state<string | null>(null);

  $effect(() => {
    const orgId = $currentOrg.id;

    if (!$canUploadLessonMedia || !orgId || orgId === lastFetchedOrgId) {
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
  {#if !$canUploadLessonMedia}
    <div class="flex flex-col items-start gap-2 rounded-lg border p-6">
      <p class="font-medium">{$t('settings.video.upgrade.title')}</p>
      <p class="text-muted-foreground text-sm">{$t('settings.video.upgrade.description')}</p>
      <Button size="sm" class="mt-2" onclick={() => openLimitReachedPrompt(null)}>
        {$t('settings.video.upgrade.action')}
      </Button>
    </div>
  {:else}
    <Field.Group>
      <Field.Set>
        <Field.Legend>{$t('settings.video.transcription.heading')}</Field.Legend>
        <Field.Field orientation="horizontal">
          <div class="max-w-md min-w-0 flex-1 space-y-0.5">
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
  {/if}
</div>

<BuyTranscriptionMinutesDialog bind:open={buyOpen} />
