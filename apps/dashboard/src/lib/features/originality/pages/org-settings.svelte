<script lang="ts">
  import ShieldCheckIcon from '@lucide/svelte/icons/shield-check';
  import GlobeIcon from '@lucide/svelte/icons/globe';
  import NotebookPenIcon from '@lucide/svelte/icons/notebook-pen';
  import InfoIcon from '@lucide/svelte/icons/info';
  import * as Page from '@cio/ui/base/page';
  import * as Field from '@cio/ui/base/field';
  import * as Select from '@cio/ui/base/select';
  import * as Alert from '@cio/ui/base/alert';
  import { Switch } from '@cio/ui/base/switch';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { NumberField } from '@cio/ui/custom/number-field';
  import { RadioOptionCardGroup } from '@cio/ui/custom/radio-option-card';
  import {
    INTEGRITY_CORPUS_SCOPES,
    INTEGRITY_STUDENT_VISIBILITY,
    type TIntegrityCorpusScope,
    type TIntegrityOrgSettingsUpdate,
    type TIntegrityStudentVisibility
  } from '@cio/utils/validation/integrity';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg } from '$lib/utils/store/org';
  import { UnsavedChanges, UpgradeBanner, UpgradeLock } from '$features/ui';
  import { originalityApi } from '../api/originality.svelte';

  type SettingsDraft = Required<TIntegrityOrgSettingsUpdate>;

  let draft = $state<SettingsDraft | null>(null);
  let fetchedOrgId = '';

  const saved = $derived(originalityApi.orgSettings?.settings ?? null);
  const entitlement = $derived(originalityApi.orgSettings?.entitlement ?? null);
  const isLocked = $derived(!entitlement?.entitled);
  const settings = $derived(draft ?? saved);
  const hasUnsavedChanges = $derived(
    Boolean(draft && saved && JSON.stringify(draft) !== JSON.stringify(toDraft(saved)))
  );
  const controlsDisabled = $derived(isLocked || originalityApi.saving);

  const visibilityOptions = $derived(
    INTEGRITY_STUDENT_VISIBILITY.map((value) => ({
      id: `originality-visibility-${value}`,
      value,
      title: $t(`originality.settings.visibility.${value}.title`),
      description: $t(`originality.settings.visibility.${value}.description`),
      disabled: controlsDisabled
    }))
  );

  function toDraft(values: SettingsDraft): SettingsDraft {
    return {
      enabled: values.enabled,
      defaultOn: values.defaultOn,
      studentVisibility: values.studentVisibility,
      corpusScope: values.corpusScope,
      indexSubmissions: values.indexSubmissions,
      retentionMonths: values.retentionMonths,
      minMatchWords: values.minMatchWords,
      excludeQuotes: values.excludeQuotes,
      excludeBibliography: values.excludeBibliography,
      paraphraseEnabled: values.paraphraseEnabled,
      webSourcesEnabled: values.webSourcesEnabled,
      processEvidenceEnabled: values.processEvidenceEnabled
    };
  }

  function update<K extends keyof SettingsDraft>(key: K, value: SettingsDraft[K]) {
    if (!saved) return;

    const base = draft ?? toDraft(saved);
    draft = { ...base, [key]: value };
  }

  async function handleSave() {
    if (!draft) return;

    const saveSucceeded = await originalityApi.updateOrgSettings(draft);
    if (saveSucceeded) draft = null;
  }

  function handleDiscard() {
    draft = null;
  }

  $effect(() => {
    const orgId = $currentOrg?.id;
    if (!orgId || orgId === fetchedOrgId) return;

    fetchedOrgId = orgId;
    draft = null;
    void originalityApi.fetchOrgSettings();
  });
</script>

<Page.Root class="mx-auto flex w-[90%] px-4 md:max-w-2xl lg:max-w-3xl">
  <UnsavedChanges {hasUnsavedChanges} />
  <Page.Header>
    <Page.HeaderContent>
      <Page.Title>{$t('originality.settings.title')}</Page.Title>
      <Page.Subtitle>{$t('originality.settings.subtitle')}</Page.Subtitle>
    </Page.HeaderContent>
  </Page.Header>

  <Page.Body>
    {#snippet child()}
      {#if !settings}
        <div class="flex flex-col gap-4">
          <Skeleton class="h-24 w-full rounded-xl" />
          <Skeleton class="h-40 w-full rounded-xl" />
          <Skeleton class="h-32 w-full rounded-xl" />
        </div>
      {:else}
        <div class="flex flex-col gap-6" data-testid="originality-settings">
          {#if isLocked}
            <UpgradeBanner visible>{$t('originality.settings.upgrade')}</UpgradeBanner>
          {:else if entitlement && !entitlement.engineConfigured}
            <Alert.Root variant="information">
              <InfoIcon />
              <Alert.Title>{$t('originality.settings.engine_missing_title')}</Alert.Title>
              <Alert.Description>{$t('originality.settings.engine_missing_description')}</Alert.Description>
            </Alert.Root>
          {/if}

          <Field.Group>
            <Field.Set>
              <Field.Legend class="flex items-center gap-2">
                <ShieldCheckIcon class="size-5" />
                {$t('originality.settings.checks.heading')}
                <UpgradeLock locked={isLocked} />
              </Field.Legend>
              <Field.Description>{$t('originality.settings.checks.description')}</Field.Description>

              <Field.Group>
                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-enabled"
                    checked={settings.enabled}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('enabled', checked)}
                  />
                  <Field.Content>
                    <Field.Label for="originality-enabled">{$t('originality.settings.checks.enabled')}</Field.Label>
                    <Field.Description>{$t('originality.settings.checks.enabled_help')}</Field.Description>
                  </Field.Content>
                </Field.Field>

                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-default-on"
                    checked={settings.defaultOn}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('defaultOn', checked)}
                  />
                  <Field.Content>
                    <Field.Label for="originality-default-on"
                      >{$t('originality.settings.checks.default_on')}</Field.Label
                    >
                    <Field.Description>{$t('originality.settings.checks.default_on_help')}</Field.Description>
                  </Field.Content>
                </Field.Field>
              </Field.Group>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('originality.settings.visibility.heading')}</Field.Legend>
              <Field.Description>{$t('originality.settings.visibility.description')}</Field.Description>

              <RadioOptionCardGroup
                options={visibilityOptions}
                bind:value={
                  () => settings.studentVisibility,
                  (value) => update('studentVisibility', value as TIntegrityStudentVisibility)
                }
                class="md:grid-cols-3"
              />
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('originality.settings.comparison.heading')}</Field.Legend>
              <Field.Description>{$t('originality.settings.comparison.description')}</Field.Description>

              <Field.Group>
                <Field.Field>
                  <Field.Label>{$t('originality.settings.comparison.scope')}</Field.Label>
                  <Select.Root
                    type="single"
                    value={settings.corpusScope}
                    disabled={controlsDisabled}
                    onValueChange={(value) => update('corpusScope', value as TIntegrityCorpusScope)}
                  >
                    <Select.Trigger class="w-full">
                      {$t(`originality.settings.comparison.scope_option.${settings.corpusScope}`)}
                    </Select.Trigger>
                    <Select.Content>
                      {#each INTEGRITY_CORPUS_SCOPES as scope (scope)}
                        <Select.Item value={scope}>
                          {$t(`originality.settings.comparison.scope_option.${scope}`)}
                        </Select.Item>
                      {/each}
                    </Select.Content>
                  </Select.Root>
                  <Field.Description>{$t('originality.settings.comparison.scope_help')}</Field.Description>
                </Field.Field>

                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-index"
                    checked={settings.indexSubmissions}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('indexSubmissions', checked)}
                  />
                  <Field.Content>
                    <Field.Label for="originality-index">{$t('originality.settings.comparison.index')}</Field.Label>
                    <Field.Description>{$t('originality.settings.comparison.index_help')}</Field.Description>
                  </Field.Content>
                </Field.Field>
              </Field.Group>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('originality.settings.matching.heading')}</Field.Legend>
              <Field.Description>{$t('originality.settings.matching.description')}</Field.Description>

              <Field.Group>
                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-exclude-quotes"
                    checked={settings.excludeQuotes}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('excludeQuotes', checked)}
                  />
                  <Field.Label for="originality-exclude-quotes"
                    >{$t('originality.settings.matching.exclude_quotes')}</Field.Label
                  >
                </Field.Field>

                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-exclude-bibliography"
                    checked={settings.excludeBibliography}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('excludeBibliography', checked)}
                  />
                  <Field.Label for="originality-exclude-bibliography">
                    {$t('originality.settings.matching.exclude_bibliography')}
                  </Field.Label>
                </Field.Field>

                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-paraphrase"
                    checked={settings.paraphraseEnabled}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('paraphraseEnabled', checked)}
                  />
                  <Field.Content>
                    <Field.Label for="originality-paraphrase">
                      {$t('originality.settings.matching.paraphrase')}
                    </Field.Label>
                    <Field.Description>{$t('originality.settings.matching.paraphrase_help')}</Field.Description>
                  </Field.Content>
                </Field.Field>

                <NumberField
                  integer
                  min={5}
                  max={200}
                  label={$t('originality.settings.matching.min_words')}
                  helperMessage={$t('originality.settings.matching.min_words_help')}
                  value={settings.minMatchWords}
                  isDisabled={controlsDisabled}
                  onValueChange={(value) => {
                    if (value !== null) update('minMatchWords', value);
                  }}
                />
              </Field.Group>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend class="flex items-center gap-2">
                <GlobeIcon class="size-5" />
                {$t('originality.settings.web.heading')}
              </Field.Legend>
              <Field.Description>{$t('originality.settings.web.description')}</Field.Description>

              <Field.Group>
                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-web-sources"
                    checked={settings.webSourcesEnabled}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('webSourcesEnabled', checked)}
                  />
                  <Field.Content>
                    <Field.Label for="originality-web-sources">{$t('originality.settings.web.enabled')}</Field.Label>
                    <Field.Description>{$t('originality.settings.web.enabled_help')}</Field.Description>
                  </Field.Content>
                </Field.Field>
              </Field.Group>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend class="flex items-center gap-2">
                <NotebookPenIcon class="size-5" />
                {$t('originality.settings.writing_process.heading')}
              </Field.Legend>
              <Field.Description>{$t('originality.settings.writing_process.description')}</Field.Description>

              <Field.Group>
                <Field.Field orientation="horizontal">
                  <Switch
                    id="originality-writing-process"
                    checked={settings.processEvidenceEnabled}
                    disabled={controlsDisabled}
                    onCheckedChange={(checked) => update('processEvidenceEnabled', checked)}
                  />
                  <Field.Content>
                    <Field.Label for="originality-writing-process">
                      {$t('originality.settings.writing_process.enabled')}
                    </Field.Label>
                    <Field.Description>{$t('originality.settings.writing_process.enabled_help')}</Field.Description>
                  </Field.Content>
                </Field.Field>
              </Field.Group>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('originality.settings.retention.heading')}</Field.Legend>
              <Field.Description>{$t('originality.settings.retention.description')}</Field.Description>

              <NumberField
                integer
                min={1}
                max={120}
                label={$t('originality.settings.retention.months')}
                value={settings.retentionMonths}
                isDisabled={controlsDisabled}
                onValueChange={(value) => {
                  if (value !== null) update('retentionMonths', value);
                }}
              />
            </Field.Set>
          </Field.Group>
        </div>
      {/if}
    {/snippet}
  </Page.Body>

  <Page.SettingsActions
    hasChanges={hasUnsavedChanges}
    loading={originalityApi.saving}
    disabled={isLocked || originalityApi.saving}
    statusLabel={$t('common.unsaved_changes.label')}
    discardLabel={$t('common.discard')}
    saveLabel={$t('common.save_changes')}
    onSave={handleSave}
    onDiscard={handleDiscard}
  />
</Page.Root>
