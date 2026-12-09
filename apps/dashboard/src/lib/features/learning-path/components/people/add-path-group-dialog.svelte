<script lang="ts">
  import { onMount } from 'svelte';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Select from '@cio/ui/base/select';
  import { Button } from '@cio/ui/base/button';
  import { Label } from '@cio/ui/base/label';
  import { Switch } from '@cio/ui/base/switch';
  import { t } from '$lib/utils/functions/translations';
  import { cohortApi } from '$features/cohort/api';
  import { pathGroupsApi } from '../../api';
  import type { AddPathEnrollmentRuleInput } from '../../utils/types';

  type GroupKind = AddPathEnrollmentRuleInput['kind'];

  interface Props {
    pathId: string;
    canAddAllLearners: boolean;
    onAdded: () => void;
    onClose: () => void;
  }

  let { pathId, canAddAllLearners, onAdded, onClose }: Props = $props();

  let open = $state(true);
  let kind = $state<GroupKind>('COHORT');
  let cohortId = $state('');
  let sendWelcomeEmail = $state(true);
  let isSaving = $state(false);
  let isLoadingCohorts = $state(true);

  const enrolledCohortIds = $derived((pathGroupsApi.rules ?? []).map((rule) => rule.cohortId));
  const hasAllLearnersGroup = $derived((pathGroupsApi.rules ?? []).some((rule) => rule.kind === 'ALL_LEARNERS'));
  const showAllLearners = $derived(canAddAllLearners && !hasAllLearnersGroup);
  const availableCohorts = $derived(cohortApi.cohorts.filter((cohort) => !enrolledCohortIds.includes(cohort.id)));
  const selectedCohortName = $derived(availableCohorts.find((cohort) => cohort.id === cohortId)?.name);
  const canSave = $derived(kind === 'ALL_LEARNERS' || Boolean(cohortId));

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) {
      pathGroupsApi.errors = {};
      onClose();
    }
  }

  function handleKindChange(value: string) {
    kind = value as GroupKind;
    sendWelcomeEmail = kind === 'COHORT';
  }

  async function handleSave() {
    isSaving = true;
    const input: AddPathEnrollmentRuleInput =
      kind === 'COHORT' ? { kind, cohortId, sendWelcomeEmail } : { kind, sendWelcomeEmail };
    const added = await pathGroupsApi.addRule(pathId, input);
    isSaving = false;

    if (!added) return;

    onAdded();
    handleOpenChange(false);
  }

  onMount(async () => {
    await cohortApi.listCohorts();
    isLoadingCohorts = false;
  });
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('learningPath.people.groups.add.title')}</Dialog.Title>
      <Dialog.Description>{$t('learningPath.people.groups.add.description')}</Dialog.Description>
    </Dialog.Header>

    <Field.Group>
      {#if showAllLearners}
        <RadioGroup.Root value={kind} onValueChange={handleKindChange} class="grid gap-3">
          <Label class="flex items-start gap-3 font-normal" for="path-group-kind-cohort">
            <RadioGroup.Item id="path-group-kind-cohort" value="COHORT" class="mt-1" />
            <span class="block text-sm font-medium">{$t('learningPath.people.groups.add.kind_cohort')}</span>
          </Label>
          <Label class="flex items-start gap-3 font-normal" for="path-group-kind-all">
            <RadioGroup.Item id="path-group-kind-all" value="ALL_LEARNERS" class="mt-1" />
            <span class="flex flex-col gap-0.5">
              <span class="block text-sm font-medium">{$t('learningPath.people.groups.add.kind_all_learners')}</span>
              <span class="ui:text-muted-foreground text-xs">
                {$t('learningPath.people.groups.add.kind_all_learners_hint')}
              </span>
            </span>
          </Label>
        </RadioGroup.Root>
      {/if}

      {#if kind === 'COHORT'}
        <Field.Field>
          <Field.Label>{$t('learningPath.people.groups.add.cohort_label')}</Field.Label>
          <Select.Root type="single" name="cohort" bind:value={cohortId} disabled={isLoadingCohorts}>
            <Select.Trigger class="w-full">
              {selectedCohortName ??
                (isLoadingCohorts
                  ? $t('learningPath.people.groups.add.cohort_loading')
                  : $t('learningPath.people.groups.add.cohort_placeholder'))}
            </Select.Trigger>
            <Select.Content>
              <Select.Group>
                {#each availableCohorts as cohort (cohort.id)}
                  <Select.Item value={cohort.id} label={cohort.name}>{cohort.name}</Select.Item>
                {/each}
              </Select.Group>
            </Select.Content>
          </Select.Root>
          {#if !isLoadingCohorts && availableCohorts.length === 0}
            <Field.Description>{$t('learningPath.people.groups.add.no_cohorts')}</Field.Description>
          {/if}
          {#if pathGroupsApi.errors.cohortId}
            <Field.Error>{pathGroupsApi.errors.cohortId}</Field.Error>
          {/if}
        </Field.Field>
      {/if}

      <Field.Field orientation="horizontal">
        <Switch id="path-group-welcome-email" bind:checked={sendWelcomeEmail} />
        <Field.Label for="path-group-welcome-email"
          >{$t('learningPath.people.groups.add.send_welcome_email')}</Field.Label
        >
      </Field.Field>

      <p class="ui:text-muted-foreground text-sm">{$t('learningPath.people.groups.add.sync_hint')}</p>
    </Field.Group>

    <Dialog.Footer>
      <Button size="sm" variant="outline" onclick={() => handleOpenChange(false)}>
        {$t('learningPath.people.remove.cancel')}
      </Button>
      <Button
        size="sm"
        onclick={handleSave}
        loading={isSaving}
        disabled={!canSave || isSaving}
        testId="path-groups-add-submit"
      >
        {$t('learningPath.people.groups.add.submit')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
