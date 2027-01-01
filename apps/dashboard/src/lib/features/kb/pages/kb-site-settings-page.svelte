<script lang="ts">
  import { resolve } from '$app/paths';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import PaletteIcon from '@lucide/svelte/icons/palette';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { DomainInput } from '@cio/ui/custom/domain-input';
  import { InputField } from '@cio/ui/custom/input-field';
  import * as Page from '@cio/ui/base/page';
  import { Switch } from '@cio/ui/base/switch';
  import {
    DEFAULT_KB_SITE_SETTINGS,
    KB_SITE_NAME_MAX_LENGTH,
    isKbSitePathAvailable,
    type TKbSiteFeatures,
    type TKbSiteSettings
  } from '@cio/utils/validation/kb';
  import { UnsavedChanges } from '$features/ui';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgDomain, currentOrgPath } from '$lib/utils/store/org';
  import { kbApi } from '../api/kb.svelte';
  import { kbSiteApi } from '../api/kb-site.svelte';
  import { kbAskAvailability } from '../api/kb-ask.svelte';
  import { getKbSiteBasePath } from '../utils/kb-site-utils';
  import KbSiteSpaceReaders from '../components/site/kb-site-space-readers.svelte';

  const FEATURES: { key: keyof TKbSiteFeatures; title: string; description: string }[] = [
    {
      key: 'askAi',
      title: 'kb.site_settings.features.ask_ai',
      description: 'kb.site_settings.features.ask_ai_description'
    },
    {
      key: 'relatedCourses',
      title: 'kb.site_settings.features.related_courses',
      description: 'kb.site_settings.features.related_courses_description'
    },
    {
      key: 'showUpdated',
      title: 'kb.site_settings.features.show_updated',
      description: 'kb.site_settings.features.show_updated_description'
    },
    {
      key: 'searchIndexing',
      title: 'kb.site_settings.features.search_indexing',
      description: 'kb.site_settings.features.search_indexing_description'
    }
  ];

  let draft = $state<TKbSiteSettings>(structuredClone(DEFAULT_KB_SITE_SETTINGS));
  let hasUnsavedChanges = $state(false);
  let isReady = $state(false);
  let loadedOrgId = '';

  const isDirty = $derived(isReady && JSON.stringify(draft) !== JSON.stringify(kbSiteApi.settings));
  const pathIsValid = $derived(isKbSitePathAvailable(draft.address.path));
  const academyHost = $derived($currentOrgDomain.replace(/^https?:\/\//, ''));
  const draftUrl = $derived(`${$currentOrgDomain}${getKbSiteBasePath(draft)}`);
  const liveUrl = $derived(`${$currentOrgDomain}${getKbSiteBasePath(kbSiteApi.settings)}`);

  $effect(() => {
    hasUnsavedChanges = isDirty;
  });

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    isReady = false;
    void load(organizationId);
  });

  async function load(organizationId: string) {
    if (!kbApi.isSidebarLoaded) void kbApi.listSidebar();
    if (kbApi.spaces.length === 0) void kbApi.listSpaces();
    void kbAskAvailability.ensureLoaded();

    const loaded = await kbSiteApi.loadSettings();
    if (!loaded || organizationId !== $currentOrg.id) return;

    discard();
    isReady = true;
  }

  function discard() {
    Object.assign(draft, $state.snapshot(kbSiteApi.settings));
  }

  async function save() {
    if (!isReady || !pathIsValid) return;

    const saved = await kbSiteApi.saveSettings(draft, 'kb.site_settings.saved');
    if (saved) discard();
  }
</script>

<svelte:head>
  <title>{$t('kb.site_settings.page_title')} - ClassroomIO</title>
</svelte:head>

<UnsavedChanges bind:hasUnsavedChanges onAbandon={discard} />

<div class="h-full overflow-y-auto">
  <Page.Root class="mx-auto w-full max-w-3xl px-6">
    <Page.Header>
      <Page.HeaderContent>
        <Page.Title>{$t('kb.site_settings.heading')}</Page.Title>
        <Page.Subtitle>{$t('kb.site_settings.description')}</Page.Subtitle>
      </Page.HeaderContent>
      <Page.Action>
        <Button variant="outline" href={liveUrl} target="_blank" rel="noreferrer">
          <ExternalLinkIcon />
          {$t('kb.site_settings.view_site')}
        </Button>
      </Page.Action>
    </Page.Header>

    <Page.Body>
      {#snippet child()}
        <div inert={!isReady} class={isReady ? undefined : 'opacity-60'}>
          <Field.Group class="gap-5">
            <Field.Set>
              <Field.Legend>{$t('kb.site_settings.address.heading')}</Field.Legend>
              <Field.Description>{$t('kb.site_settings.address.custom_domain')}</Field.Description>
              <Field.Group>
                <Field.Field>
                  <Field.Label for="kb-site-path">{$t('kb.site_settings.address.path')}</Field.Label>
                  <DomainInput
                    id="kb-site-path"
                    prefix={`${academyHost}/`}
                    suffix=""
                    placeholder=""
                    bind:value={() => draft.address.path, (next) => (draft.address.path = next.trim().toLowerCase())}
                    aria-invalid={!pathIsValid}
                    autocomplete="off"
                    spellcheck={false}
                  />
                  {#if pathIsValid}
                    <Field.Description>
                      {$t('kb.site_settings.address.url')}
                      <a href={liveUrl} target="_blank" rel="noreferrer">{draftUrl}</a>
                    </Field.Description>
                  {:else}
                    <Field.Error>{$t('kb.site_settings.address.path_invalid')}</Field.Error>
                  {/if}
                </Field.Field>

                <InputField
                  name="kb-site-name"
                  label={$t('kb.site_settings.address.name')}
                  bind:value={
                    () => draft.address.name ?? '', (next) => (draft.address.name = next?.trim() ? next : null)
                  }
                  maxLength={KB_SITE_NAME_MAX_LENGTH}
                  placeholder={$t('kb.site.help_center')}
                  helperMessage={$t('kb.site_settings.address.name_description')}
                />
              </Field.Group>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('kb.site_settings.appearance.heading')}</Field.Legend>
              <Field.Field orientation="horizontal">
                <Field.Content>
                  <Field.Label>{$t('kb.site_settings.appearance.title')}</Field.Label>
                  <Field.Description>{$t('kb.site_settings.appearance.description')}</Field.Description>
                </Field.Content>
                <Button variant="outline" href={resolve(`${$currentOrgPath}/kb/appearance`, {})}>
                  <PaletteIcon />
                  {$t('kb.site_settings.appearance.edit')}
                </Button>
              </Field.Field>
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('kb.site_settings.readers.heading')}</Field.Legend>
              <Field.Description>{$t('kb.site_settings.readers.description')}</Field.Description>
              <KbSiteSpaceReaders disabled={!isReady} />
            </Field.Set>

            <Field.Separator />

            <Field.Set>
              <Field.Legend>{$t('kb.site_settings.features.heading')}</Field.Legend>
              <Field.Group>
                {#each FEATURES as feature (feature.key)}
                  <Field.Field orientation="horizontal">
                    <Switch id={`kb-site-${feature.key}`} bind:checked={draft.features[feature.key]} />
                    <Field.Content>
                      <Field.Label for={`kb-site-${feature.key}`}>{$t(feature.title)}</Field.Label>
                      <Field.Description>{$t(feature.description)}</Field.Description>
                      {#if feature.key === 'askAi' && kbAskAvailability.loaded && !kbAskAvailability.anonymousEnabled}
                        <Field.Description>{$t('kb.site_settings.features.ask_ai_guest_unavailable')}</Field.Description
                        >
                      {/if}
                    </Field.Content>
                  </Field.Field>
                {/each}
              </Field.Group>
            </Field.Set>
          </Field.Group>
        </div>
      {/snippet}
    </Page.Body>

    <Page.SettingsActions
      hasChanges={hasUnsavedChanges}
      loading={kbSiteApi.isSaving}
      disabled={!isReady || !pathIsValid}
      statusLabel={$t('common.unsaved_changes.label')}
      discardLabel={$t('common.discard')}
      saveLabel={$t('common.save_changes')}
      onSave={save}
      onDiscard={discard}
    />
  </Page.Root>
</div>
