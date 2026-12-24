<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import EllipsisIcon from '@lucide/svelte/icons/ellipsis';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import RefreshCwIcon from '@lucide/svelte/icons/refresh-cw';
  import UnlinkIcon from '@lucide/svelte/icons/unlink';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import * as Field from '@cio/ui/base/field';
  import * as Page from '@cio/ui/base/page';
  import * as Select from '@cio/ui/base/select';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Switch } from '@cio/ui/base/switch';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { snackbar } from '$features/ui/snackbar/store';
  import { UnsavedChanges } from '$features/ui';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { kbApi, kbSourcesApi } from '../api';
  import KbSourceGlyph from '../components/sources/kb-source-glyph.svelte';
  import KbSourceSpaceSelect from '../components/sources/kb-source-space-select.svelte';
  import KbSourceStatus from '../components/sources/kb-source-status.svelte';
  import { KB_SOURCE_NEW_SPACE, kbSourceProviderName } from '../utils/kb-source-utils';
  import type { KbSourceDetail, KbSourceDraft, KbSourceRun, KbSourceSchedule } from '../utils/types';

  interface Props {
    sourceId: string;
  }

  let { sourceId }: Props = $props();

  const POLL_MS = 2000;
  const SCHEDULES: KbSourceSchedule[] = ['hourly', 'daily', 'manual'];

  let draft = $state<KbSourceDraft | null>(null);
  let loadedKey = '';
  let openRuns = $state<Record<string, boolean>>({});

  const source = $derived(kbSourcesApi.source?.id === sourceId ? kbSourcesApi.source : null);
  const providerName = $derived(source ? kbSourceProviderName(source.provider) : '');
  const savedDraft = $derived(source ? toDraft(source) : null);
  const hasChanges = $derived(Boolean(draft && savedDraft && JSON.stringify(draft) !== JSON.stringify(savedDraft)));
  const canManage = $derived($isOrgAdmin);
  const isBusy = $derived(Boolean(source?.activeRun) || kbSourcesApi.isSyncing);

  function toDraft(value: KbSourceDetail): KbSourceDraft {
    const containers = value.containers.map((container) => ({
      externalId: container.externalId,
      isSynced: container.isSynced,
      targetSpaceId: container.targetSpaceId
    }));

    return {
      schedule: value.schedule,
      skipRestricted: value.skipRestricted,
      flagLessons: value.flagLessons,
      containers
    };
  }

  $effect(() => {
    const key = `${$currentOrg.id}:${sourceId}`;
    if (!$currentOrg.id || key === loadedKey) return;

    loadedKey = key;
    if (!kbApi.isSidebarLoaded) void kbApi.listSidebar();
    draft = null;
    kbSourcesApi.loadSource(sourceId).then(() => {
      if (kbSourcesApi.source?.id === sourceId) draft = toDraft(kbSourcesApi.source);
      const newest = kbSourcesApi.source?.runs[0];
      if (newest && newest.items.length > 0) openRuns = { [newest.id]: true };
    });
  });

  $effect(() => {
    if (!source?.activeRun) return;

    const timer = setTimeout(async () => {
      const wasDirty = hasChanges;
      await kbSourcesApi.loadSource(sourceId);
      if (!wasDirty && kbSourcesApi.source) draft = toDraft(kbSourcesApi.source);
    }, POLL_MS);

    return () => clearTimeout(timer);
  });

  function scheduleLabel(schedule: KbSourceSchedule) {
    return $t(`kb.sources.settings.schedule_${schedule}`);
  }

  function runSummary(run: KbSourceRun) {
    if (run.status === 'queued' || run.status === 'running') return $t('kb.sources.activity.running');
    if (run.status === 'failed') return $t('kb.sources.activity.failed', { error: run.error ?? '' });

    const parts = [
      run.createdCount &&
        $t(run.kind === 'import' ? 'kb.sources.activity.imported' : 'kb.sources.activity.created', {
          count: run.createdCount
        }),
      run.updatedCount && $t('kb.sources.activity.updated', { count: run.updatedCount }),
      run.removedCount && $t('kb.sources.activity.removed', { count: run.removedCount }),
      run.skippedCount && $t('kb.sources.activity.skipped', { count: run.skippedCount }),
      run.failedCount && $t('kb.sources.activity.failed_pages', { count: run.failedCount })
    ].filter(Boolean);

    return parts.length > 0 ? parts.join(' · ') : $t('kb.sources.activity.no_changes');
  }

  function itemLabel(action: KbSourceRun['items'][number]['action']) {
    return $t(`kb.sources.activity.action_${action}`);
  }

  function runWhen(run: KbSourceRun) {
    return new Date(run.finishedAt ?? run.createdAt).toLocaleString(undefined, {
      month: 'short',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit'
    });
  }

  function setTarget(entry: KbSourceDraft['containers'][number], next: string) {
    entry.targetSpaceId = next === KB_SOURCE_NEW_SPACE ? null : next;
  }

  function toggleContainer(externalId: string) {
    if (!draft) return;

    const container = draft.containers.find((item) => item.externalId === externalId);
    if (container) container.isSynced = !container.isSynced;
  }

  async function save() {
    if (!draft) return;

    const saved = await kbSourcesApi.saveSettings(sourceId, draft);
    if (saved && kbSourcesApi.source) draft = toDraft(kbSourcesApi.source);
  }

  function discard() {
    if (savedDraft) draft = structuredClone($state.snapshot(savedDraft));
  }

  async function syncNow() {
    await kbSourcesApi.syncNow(sourceId);
  }

  async function disconnect() {
    const detached = await kbSourcesApi.disconnect(sourceId);
    if (detached === null) return;

    snackbar.success($t('kb.sources.settings.disconnected', { provider: providerName, count: detached }));
    await goto(resolve(`${$currentOrgPath}/kb/sources`, {}));
  }
</script>

<UnsavedChanges hasUnsavedChanges={hasChanges} />

<div class="h-full min-h-0 overflow-y-auto">
  <Page.Root class="mx-auto w-full max-w-3xl px-6">
    {#if !source || !draft}
      <Page.Header>
        <Page.HeaderContent class="flex-row items-center gap-3">
          <Skeleton class="h-9 w-9 rounded-lg" />
          <div class="flex flex-col gap-1.5">
            <Skeleton class="h-6 w-32" />
            <Skeleton class="h-3.5 w-40" />
          </div>
        </Page.HeaderContent>
      </Page.Header>
      <Skeleton class="h-40 w-full rounded-lg" />
    {:else}
      <Page.Header>
        <Page.HeaderContent class="flex-row items-center gap-3">
          <KbSourceGlyph provider={source.provider} size="lg" />
          <div class="flex flex-col gap-1">
            <Page.Title>{providerName}</Page.Title>
            <Page.Subtitle>{source.accountName}</Page.Subtitle>
          </div>
        </Page.HeaderContent>
        {#if canManage}
          <Page.Action>
            <DropdownMenu.Root>
              <DropdownMenu.Trigger>
                {#snippet child({ props })}
                  <IconButton {...props} aria-label={$t('kb.sources.settings.more')}>
                    <EllipsisIcon />
                  </IconButton>
                {/snippet}
              </DropdownMenu.Trigger>
              <DropdownMenu.Content align="end" class="w-64">
                {#if source.accountUrl}
                  <DropdownMenu.Item onclick={() => window.open(source.accountUrl!, '_blank', 'noopener')}>
                    <ExternalLinkIcon size={14} />
                    {$t('kb.sources.settings.open', { provider: providerName })}
                  </DropdownMenu.Item>
                  <DropdownMenu.Separator />
                {/if}
                <DropdownMenu.Item variant="destructive" onclick={disconnect}>
                  <UnlinkIcon size={14} />
                  {$t('kb.sources.settings.disconnect')}
                </DropdownMenu.Item>
                <p class="ui:text-muted-foreground px-2 pt-1 pb-1.5 text-xs leading-snug">
                  {$t('kb.sources.settings.disconnect_note')}
                </p>
              </DropdownMenu.Content>
            </DropdownMenu.Root>
            <Button disabled={isBusy} loading={kbSourcesApi.isSyncing} onclick={syncNow}>
              <RefreshCwIcon class={source.activeRun ? 'animate-spin' : ''} />
              {$t('kb.sources.settings.sync_now')}
            </Button>
          </Page.Action>
        {/if}
      </Page.Header>

      <Page.Body>
        {#snippet child()}
          <p class="ui:text-muted-foreground text-sm">
            {#if source.activeRun || source.status === 'error' || !source.lastSyncedAt}
              <KbSourceStatus {source} />
              {#if source.status === 'error' && source.lastError}
                <span class="ui:text-destructive block text-xs">{source.lastError}</span>
              {/if}
            {:else}
              {$t('kb.sources.settings.lede', {
                time: calDateDiff(source.lastSyncedAt),
                schedule: $t(`kb.sources.settings.lede_${source.schedule}`)
              })}
            {/if}
          </p>

          <Field.Group class="gap-5">
            <Field.Set>
              <Field.Legend>{$t('kb.sources.settings.what_syncs')}</Field.Legend>
              <Field.Description>
                {$t('kb.sources.settings.what_syncs_description', { provider: providerName })}
              </Field.Description>
              <div class="overflow-hidden rounded-lg border">
                {#each source.containers as container (container.externalId)}
                  {@const entry = draft.containers.find((item) => item.externalId === container.externalId)}
                  <div class="flex items-center gap-3 border-b px-3.5 py-2.5 last:border-b-0">
                    <Checkbox
                      checked={entry?.isSynced ?? false}
                      disabled={!canManage}
                      onCheckedChange={() => toggleContainer(container.externalId)}
                    />
                    <div class="flex min-w-0 flex-1 flex-col">
                      <span class="truncate text-[13px] font-medium">{container.name}</span>
                      <span class="ui:text-muted-foreground text-xs"
                        >{$t('kb.sources.pages_count', { count: container.pageCount })}</span
                      >
                    </div>
                    {#if entry?.isSynced}
                      <span class="ui:text-muted-foreground text-xs">{$t('kb.sources.settings.into')}</span>
                      <KbSourceSpaceSelect
                        bind:value={() => entry.targetSpaceId ?? KB_SOURCE_NEW_SPACE, (next) => setTarget(entry, next)}
                        provider={source.provider}
                        disabled={!canManage}
                        class="w-52"
                      />
                    {:else}
                      <span class="ui:text-muted-foreground text-xs">{$t('kb.sources.settings.not_synced')}</span>
                    {/if}
                  </div>
                {/each}
              </div>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('kb.sources.settings.how_changes_flow')}</Field.Legend>
              <Field.Description>
                {$t('kb.sources.settings.how_changes_flow_description', { provider: providerName })}
              </Field.Description>
              <div class="overflow-hidden rounded-lg border">
                <div class="flex items-center gap-3 border-b px-3.5 py-2.5">
                  <span class="flex-1 text-[13px] font-medium">{$t('kb.sources.settings.check_for_changes')}</span>
                  <Select.Root type="single" bind:value={draft.schedule} disabled={!canManage}>
                    <Select.Trigger class="h-8 w-40 text-[13px]">{scheduleLabel(draft.schedule)}</Select.Trigger>
                    <Select.Content>
                      {#each SCHEDULES as schedule (schedule)}
                        <Select.Item value={schedule}>{scheduleLabel(schedule)}</Select.Item>
                      {/each}
                    </Select.Content>
                  </Select.Root>
                </div>
                {#if source.provider === 'confluence'}
                  <div class="flex items-center gap-3 px-3.5 py-2.5">
                    <div class="flex flex-1 flex-col">
                      <span class="text-[13px] font-medium">{$t('kb.sources.settings.skip_restricted')}</span>
                      <span class="ui:text-muted-foreground text-xs">
                        {$t('kb.sources.settings.skip_restricted_description', { provider: providerName })}
                      </span>
                    </div>
                    <Switch bind:checked={draft.skipRestricted} disabled={!canManage} />
                  </div>
                {:else}
                  <div class="px-3.5 py-2.5">
                    <span class="ui:text-muted-foreground text-xs">{$t('kb.sources.settings.notion_sharing')}</span>
                  </div>
                {/if}
              </div>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('kb.sources.settings.activity')}</Field.Legend>
              <div class="overflow-hidden rounded-lg border">
                {#each source.runs as run (run.id)}
                  <button
                    type="button"
                    class="ui:hover:bg-muted/60 flex w-full items-center gap-4 border-b px-3.5 py-2.5 text-left text-[13px] last:border-b-0 disabled:cursor-default disabled:hover:bg-transparent"
                    disabled={run.items.length === 0}
                    onclick={() => (openRuns = { ...openRuns, [run.id]: !openRuns[run.id] })}
                  >
                    <span class="ui:text-muted-foreground w-28 shrink-0 text-xs">{runWhen(run)}</span>
                    <span class={`flex-1 ${run.status === 'failed' ? 'text-red-600' : ''}`}>{runSummary(run)}</span>
                    {#if run.items.length > 0}
                      <ChevronRightIcon
                        size={12}
                        class={`ui:text-muted-foreground transition-transform ${openRuns[run.id] ? 'rotate-90' : ''}`}
                      />
                    {/if}
                  </button>
                  {#if openRuns[run.id] && run.items.length > 0}
                    <ul class="ui:bg-muted/30 flex flex-col gap-1 border-b py-2 pr-3.5 pl-36 text-xs">
                      {#each run.items as item (item.id)}
                        <li class="flex gap-2">
                          {#if item.kbPageId && item.action !== 'removed'}
                            <a
                              class="font-medium hover:underline"
                              href={resolve(`${$currentOrgPath}/kb/${item.kbPageId}`, {})}>{item.title}</a
                            >
                          {:else}
                            <span class="font-medium">{item.title}</span>
                          {/if}
                          <span class="ui:text-muted-foreground">
                            {itemLabel(item.action)}{item.detail ? ` · ${item.detail}` : ''}
                          </span>
                        </li>
                      {/each}
                    </ul>
                  {/if}
                {:else}
                  <p class="ui:text-muted-foreground px-3.5 py-3 text-[13px]">{$t('kb.sources.activity.empty')}</p>
                {/each}
              </div>
            </Field.Set>
          </Field.Group>
        {/snippet}
      </Page.Body>
    {/if}

    <Page.SettingsActions
      {hasChanges}
      loading={kbSourcesApi.isSaving}
      disabled={kbSourcesApi.isSaving}
      statusLabel={$t('common.unsaved_changes.label')}
      discardLabel={$t('common.discard')}
      saveLabel={$t('common.save_changes')}
      onSave={save}
      onDiscard={discard}
    />
  </Page.Root>
</div>
