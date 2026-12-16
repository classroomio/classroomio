<script lang="ts">
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import * as Select from '@cio/ui/base/select';
  import * as Field from '@cio/ui/base/field';
  import { Switch } from '@cio/ui/base/switch';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import {
    INTEGRITY_REFERENCE_TEXT_MAX_LENGTH,
    INTEGRITY_STUDENT_VISIBILITY,
    type TIntegrityExerciseSettingsUpdate,
    type TIntegrityStudentVisibility
  } from '@cio/utils/validation/integrity';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgPath } from '$lib/utils/store/org';
  import UpgradeLock from '$features/ui/upgrade-lock.svelte';
  import { originalityApi } from '../api/originality.svelte';
  import type { ExerciseOriginalityOverrides } from '../utils/types';

  interface Props {
    courseId: string;
    exerciseId: string;
    /** Unsaved overrides; null when nothing changed. Bound so the host can save them with its own form. */
    pendingChanges?: TIntegrityExerciseSettingsUpdate | null;
  }

  let { courseId, exerciseId, pendingChanges = $bindable(null) }: Props = $props();

  const INHERIT = 'inherit';

  const settings = $derived(originalityApi.exerciseSettingsId === exerciseId ? originalityApi.exerciseSettings : null);
  const isLocked = $derived(Boolean(settings && !settings.entitlement.entitled));
  const overrides = $derived<ExerciseOriginalityOverrides | null>(
    settings ? { ...settings.overrides, ...(pendingChanges ?? {}) } : null
  );

  function setOverride<K extends keyof TIntegrityExerciseSettingsUpdate>(
    key: K,
    value: TIntegrityExerciseSettingsUpdate[K]
  ) {
    pendingChanges = { ...(pendingChanges ?? {}), [key]: value };
  }

  function toBooleanOverride(value: string): boolean | null {
    if (value === INHERIT) return null;

    return value === 'on';
  }

  function fromBooleanOverride(value: boolean | null | undefined): string {
    if (value === null || value === undefined) return INHERIT;

    return value ? 'on' : 'off';
  }

  function onOffLabel(value: boolean): string {
    return value ? $t('originality.exercise.on') : $t('originality.exercise.off');
  }

  let loadedExerciseId = '';

  $effect(() => {
    const id = exerciseId;
    if (!id || !courseId || id === loadedExerciseId) return;

    loadedExerciseId = id;
    pendingChanges = null;
    void originalityApi.fetchExerciseSettings(courseId, id);
  });
</script>

{#if settings && overrides}
  <div
    class="rounded-lg border border-neutral-200 p-4 dark:border-neutral-700"
    data-testid="exercise-originality-settings"
  >
    <Field.Set>
      <Field.Legend class="flex items-center gap-2 text-sm!">
        <ShieldCheckIcon class="size-4" />
        {$t('originality.exercise.heading')}
        <UpgradeLock locked={isLocked} />
      </Field.Legend>
      <Field.Description>{$t('originality.exercise.description')}</Field.Description>

      <Field.Group class="gap-4">
        <Field.Field>
          <Field.Label>{$t('originality.exercise.enabled')}</Field.Label>
          <Select.Root
            type="single"
            value={fromBooleanOverride(overrides.enabled)}
            disabled={isLocked}
            onValueChange={(value) => setOverride('enabled', toBooleanOverride(value))}
          >
            <Select.Trigger class="w-full" data-testid="exercise-originality-enabled">
              {#if overrides.enabled === null}
                {$t('originality.exercise.use_org_default')}
              {:else}
                {onOffLabel(overrides.enabled)}
              {/if}
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={INHERIT}>{$t('originality.exercise.use_org_default')}</Select.Item>
              <Select.Item value="on">{$t('originality.exercise.on')}</Select.Item>
              <Select.Item value="off">{$t('originality.exercise.off')}</Select.Item>
            </Select.Content>
          </Select.Root>
          <Field.Description>
            {settings.effective.enabled ? $t('originality.exercise.status_on') : $t('originality.exercise.status_off')}
            {#if !settings.effective.enabled}
              <a class="ui:text-primary underline" href="{$currentOrgPath}/settings/originality">
                {$t('originality.exercise.org_settings_link')}
              </a>
            {/if}
          </Field.Description>
        </Field.Field>

        <Field.Field>
          <Field.Label>{$t('originality.exercise.visibility')}</Field.Label>
          <Select.Root
            type="single"
            value={overrides.studentVisibility ?? INHERIT}
            disabled={isLocked}
            onValueChange={(value) =>
              setOverride('studentVisibility', value === INHERIT ? null : (value as TIntegrityStudentVisibility))}
          >
            <Select.Trigger class="w-full">
              {overrides.studentVisibility
                ? $t(`originality.settings.visibility.${overrides.studentVisibility}.title`)
                : $t('originality.exercise.use_org_default')}
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={INHERIT}>{$t('originality.exercise.use_org_default')}</Select.Item>
              {#each INTEGRITY_STUDENT_VISIBILITY as visibility (visibility)}
                <Select.Item value={visibility}>{$t(`originality.settings.visibility.${visibility}.title`)}</Select.Item
                >
              {/each}
            </Select.Content>
          </Select.Root>
        </Field.Field>

        <Field.Field>
          <Field.Label>{$t('originality.exercise.index')}</Field.Label>
          <Select.Root
            type="single"
            value={fromBooleanOverride(overrides.indexSubmissions)}
            disabled={isLocked}
            onValueChange={(value) => setOverride('indexSubmissions', toBooleanOverride(value))}
          >
            <Select.Trigger class="w-full">
              {#if overrides.indexSubmissions === null}
                {$t('originality.exercise.use_org_default')}
              {:else if overrides.indexSubmissions}
                {$t('originality.exercise.index_keep')}
              {:else}
                {$t('originality.exercise.index_skip')}
              {/if}
            </Select.Trigger>
            <Select.Content>
              <Select.Item value={INHERIT}>{$t('originality.exercise.use_org_default')}</Select.Item>
              <Select.Item value="on">{$t('originality.exercise.index_keep')}</Select.Item>
              <Select.Item value="off">{$t('originality.exercise.index_skip')}</Select.Item>
            </Select.Content>
          </Select.Root>
          <Field.Description>{$t('originality.exercise.index_help')}</Field.Description>
        </Field.Field>

        <Field.Field orientation="horizontal">
          <Switch
            id="exercise-originality-web-sources"
            checked={settings.organization.webSourcesEnabled && overrides.webSourcesEnabled !== false}
            disabled={isLocked || !settings.organization.webSourcesEnabled}
            onCheckedChange={(checked) => setOverride('webSourcesEnabled', checked ? null : false)}
          />
          <Field.Content>
            <Field.Label for="exercise-originality-web-sources">{$t('originality.exercise.web')}</Field.Label>
            <Field.Description>
              {settings.organization.webSourcesEnabled
                ? $t('originality.exercise.web_help')
                : $t('originality.exercise.web_org_off')}
            </Field.Description>
          </Field.Content>
        </Field.Field>

        <Field.Field orientation="horizontal">
          <Switch
            id="exercise-originality-writing-process"
            checked={settings.organization.processEvidenceEnabled && Boolean(overrides.processEvidenceEnabled)}
            disabled={isLocked || !settings.organization.processEvidenceEnabled}
            onCheckedChange={(checked) => setOverride('processEvidenceEnabled', checked)}
            data-testid="exercise-originality-writing-process"
          />
          <Field.Content>
            <Field.Label for="exercise-originality-writing-process">
              {$t('originality.exercise.writing_process')}
            </Field.Label>
            <Field.Description>
              {settings.organization.processEvidenceEnabled
                ? $t('originality.exercise.writing_process_help')
                : $t('originality.exercise.writing_process_org_off')}
            </Field.Description>
          </Field.Content>
        </Field.Field>

        <TextareaField
          label={$t('originality.exercise.reference_text')}
          helperMessage={$t('originality.exercise.reference_text_help')}
          placeholder={$t('originality.exercise.reference_text_placeholder')}
          value={overrides.referenceText ?? ''}
          maxlength={INTEGRITY_REFERENCE_TEXT_MAX_LENGTH}
          rows={4}
          disabled={isLocked}
          oninput={(event) => {
            const text = event.currentTarget.value;
            setOverride('referenceText', text.trim() ? text : null);
          }}
        />
      </Field.Group>
    </Field.Set>
  </div>
{/if}
