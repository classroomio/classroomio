<script lang="ts">
  import * as Page from '@cio/ui/base/page';
  import { Input } from '@cio/ui/base/input';
  import { Textarea } from '@cio/ui/base/textarea';
  import { Label } from '@cio/ui/base/label';
  import * as Select from '@cio/ui/base/select';
  import { Separator } from '@cio/ui/base/separator';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import { cohortApi } from '$features/cohort/api';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { currentOrgPath, isOrgAdmin } from '$lib/utils/store/org';
  import { profile } from '$lib/utils/store/user';
  import { ROLE } from '@cio/utils/constants';
  import GoalsSection from '$features/cohort/components/goals/goals-section.svelte';

  let { data } = $props();
  const cohortId = data.cohortId as string;

  let name = $state('');
  let description = $state('');
  let status = $state<'ACTIVE' | 'INACTIVE' | 'ARCHIVED'>('ACTIVE');
  let isSaving = $state(false);

  $effect(() => {
    const item = cohortApi.cohort;
    if (item) {
      name = item.name;
      description = item.description ?? '';
      status = (item.status as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') ?? 'ACTIVE';
    }
  });

  const currentMemberRole = $derived(cohortApi.members.find((m) => m.profileId === $profile.id)?.roleId ?? null);
  const canManageSettings = $derived(Boolean($isOrgAdmin) || currentMemberRole === ROLE.ADMIN);
  const canManageGoals = $derived(
    Boolean($isOrgAdmin) || currentMemberRole === ROLE.ADMIN || currentMemberRole === ROLE.TUTOR
  );

  const statusOptions = [
    { value: 'ACTIVE', label: $t('cohorts.status.active') || 'Active' },
    { value: 'INACTIVE', label: $t('cohorts.status.inactive') || 'Inactive' },
    { value: 'ARCHIVED', label: $t('cohorts.status.archived') || 'Archived' }
  ];

  const hasUnsavedChanges = $derived.by(() => {
    const currentCohort = cohortApi.cohort;
    if (!currentCohort) {
      return false;
    }

    return (
      name.trim() !== currentCohort.name ||
      description.trim() !== (currentCohort.description ?? '') ||
      status !== ((currentCohort.status as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') ?? 'ACTIVE')
    );
  });

  async function handleSave() {
    isSaving = true;

    try {
      await cohortApi.updateCohort(cohortId, {
        name: name.trim() || undefined,
        description: description.trim() || null,
        status
      });
    } finally {
      isSaving = false;
    }
  }

  function handleDiscard() {
    const currentCohort = cohortApi.cohort;
    if (!currentCohort) return;

    name = currentCohort.name;
    description = currentCohort.description ?? '';
    status = (currentCohort.status as 'ACTIVE' | 'INACTIVE' | 'ARCHIVED') ?? 'ACTIVE';
  }

  async function handleDelete() {
    if (
      !confirm(
        $t('cohorts.settings.confirm_delete') || 'Are you sure you want to delete this cohort? This cannot be undone.'
      )
    ) {
      return;
    }
    await cohortApi.deleteCohort(cohortId);
    goto(resolve(`${$currentOrgPath}/cohorts`, {}));
  }
</script>

<Page.Root class="mx-auto flex w-[90%] px-4 md:max-w-2xl lg:max-w-3xl">
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('cohorts.sidebar.settings') || 'Settings'}</Page.Title>
    </Page.HeaderContent>
  </Page.Header>
  <Page.Body>
    {#snippet child()}
      <div class="w-full px-4 py-6">
        <div class="flex flex-col gap-6">
          {#if canManageSettings}
            <section>
              <h2 class="mb-4 text-sm font-semibold">{$t('cohorts.settings.general') || 'General'}</h2>
              <div class="flex flex-col gap-4">
                <div class="flex flex-col gap-1.5">
                  <Label for="cohort-name">{$t('cohorts.settings.name_label') || 'Name'} *</Label>
                  <Input id="cohort-name" bind:value={name} maxlength={255} />
                </div>

                <div class="flex flex-col gap-1.5">
                  <Label for="cohort-desc">{$t('cohorts.settings.description_label') || 'Description'}</Label>
                  <Textarea id="cohort-desc" bind:value={description} rows={4} maxlength={2000} />
                </div>

                <div class="flex flex-col gap-1.5">
                  <Label>{$t('cohorts.settings.status_label') || 'Status'}</Label>
                  <Select.Root type="single" bind:value={status}>
                    <Select.Trigger class="w-48">
                      {statusOptions.find((o) => o.value === status)?.label}
                    </Select.Trigger>
                    <Select.Content style="z-index: 500 !important">
                      {#each statusOptions as option (option.value)}
                        <Select.Item value={option.value}>{option.label}</Select.Item>
                      {/each}
                    </Select.Content>
                  </Select.Root>
                </div>
              </div>
            </section>

            <Separator />
          {/if}

          <GoalsSection {cohortId} canManage={canManageGoals} />

          {#if canManageSettings}
            <Separator />

            <section>
              <h2 class="mb-1 text-sm font-semibold text-red-600">
                {$t('cohorts.settings.danger_zone') || 'Danger Zone'}
              </h2>
              <p class="ui:text-muted-foreground mb-4 text-sm">
                {$t('cohorts.settings.delete_description') ||
                  'Once deleted, this cohort and all its data cannot be recovered.'}
              </p>
              <Button variant="destructive" onclick={handleDelete} disabled={cohortApi.isLoading}>
                {$t('cohorts.settings.delete') || 'Delete Cohort'}
              </Button>
            </section>
          {/if}
        </div>
      </div>
    {/snippet}
  </Page.Body>
  {#if canManageSettings}
    <Page.SettingsActions
      hasChanges={hasUnsavedChanges}
      loading={isSaving}
      disabled={isSaving}
      statusLabel={$t('common.unsaved_changes.label')}
      discardLabel={$t('common.discard')}
      saveLabel={$t('common.save_changes')}
      onSave={handleSave}
      onDiscard={handleDiscard}
    />
  {/if}
</Page.Root>
