<script lang="ts">
  import { resolve } from '$app/paths';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import PaletteIcon from '@lucide/svelte/icons/palette';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import * as InputGroup from '@cio/ui/base/input-group';
  import { Input } from '@cio/ui/base/input';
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

    const loaded = await kbSiteApi.loadSettings();
    if (!loaded || organizationId !== $currentOrg.id) return;

    discard();
    isReady = true;
  }

  function discard() {
    Object.assign(draft, $state.snapshot(kbSiteApi.settings));
  }

  function handlePathInput(event: Event) {
    draft.address.path = (event.currentTarget as HTMLInputElement).value.trim().toLowerCase();
  }

  function handleNameInput(event: Event) {
    const name = (event.currentTarget as HTMLInputElement).value;
    draft.address.name = name.trim() ? name : null;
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
  <div class="flex justify-end px-4 pt-3">
    <Button variant="outline" size="sm" href={liveUrl} target="_blank" rel="noreferrer">
      <ExternalLinkIcon class="size-3.5" />
      {$t('kb.site_settings.view_site')}
    </Button>
  </div>

  <div class="mx-auto w-full max-w-2xl px-6 pt-6 pb-28">
    <h1 class="text-2xl font-semibold tracking-tight">{$t('kb.site_settings.heading')}</h1>
    <p class="ui:text-muted-foreground mt-1 text-sm">{$t('kb.site_settings.description')}</p>

    <div inert={!isReady} class={isReady ? undefined : 'opacity-60'}>
      <Field.Group class="mt-8 gap-8">
        <Field.Set class="gap-3">
          <Field.Legend class="mb-0 text-sm font-semibold">{$t('kb.site_settings.address.heading')}</Field.Legend>
          <div class="flex flex-col gap-4 rounded-lg border p-4 [&_[data-slot=field]]:gap-1.5">
            <Field.Field>
              <Field.Label for="kb-site-path">{$t('kb.site_settings.address.path')}</Field.Label>
              <InputGroup.Root>
                <InputGroup.Addon>
                  <InputGroup.Text class="max-w-56 truncate">{academyHost}/</InputGroup.Text>
                </InputGroup.Addon>
                <InputGroup.Input
                  id="kb-site-path"
                  value={draft.address.path}
                  oninput={handlePathInput}
                  aria-invalid={!pathIsValid}
                  autocomplete="off"
                  spellcheck={false}
                />
              </InputGroup.Root>
              {#if pathIsValid}
                <Field.Description>
                  {$t('kb.site_settings.address.url')}
                  <a
                    href={liveUrl}
                    target="_blank"
                    rel="noreferrer"
                    class="ui:text-foreground font-medium hover:underline"
                  >
                    {draftUrl}
                  </a>
                </Field.Description>
              {:else}
                <Field.Error>{$t('kb.site_settings.address.path_invalid')}</Field.Error>
              {/if}
            </Field.Field>

            <Field.Field>
              <Field.Label for="kb-site-name">{$t('kb.site_settings.address.name')}</Field.Label>
              <Input
                id="kb-site-name"
                value={draft.address.name ?? ''}
                oninput={handleNameInput}
                maxlength={KB_SITE_NAME_MAX_LENGTH}
                placeholder={$t('kb.site.help_center')}
              />
              <Field.Description>{$t('kb.site_settings.address.name_description')}</Field.Description>
            </Field.Field>

            <p class="ui:text-muted-foreground border-t pt-3 text-xs">{$t('kb.site_settings.address.custom_domain')}</p>
          </div>
        </Field.Set>

        <Field.Set class="gap-3">
          <Field.Legend class="mb-0 text-sm font-semibold">{$t('kb.site_settings.readers.heading')}</Field.Legend>
          <Field.Description class="text-xs">{$t('kb.site_settings.readers.description')}</Field.Description>
          <KbSiteSpaceReaders disabled={!isReady} />
        </Field.Set>

        <Field.Set class="gap-3">
          <Field.Legend class="mb-0 text-sm font-semibold">{$t('kb.site_settings.features.heading')}</Field.Legend>
          <div class="divide-y rounded-lg border">
            {#each FEATURES as feature (feature.key)}
              <Field.Field orientation="horizontal" class="items-center justify-between gap-4 px-4 py-3">
                <Field.Content>
                  <Field.Label for={`kb-site-${feature.key}`} class="font-medium">
                    {$t(feature.title)}
                    {#if feature.key === 'askAi'}
                      <Badge variant="secondary" class="font-normal">{$t('kb.site_settings.soon')}</Badge>
                    {/if}
                  </Field.Label>
                  <Field.Description class="text-xs">{$t(feature.description)}</Field.Description>
                </Field.Content>
                <Switch id={`kb-site-${feature.key}`} bind:checked={draft.features[feature.key]} />
              </Field.Field>
            {/each}
          </div>
        </Field.Set>

        <Field.Set class="gap-3">
          <Field.Legend class="mb-0 text-sm font-semibold">{$t('kb.site_settings.appearance.heading')}</Field.Legend>
          <div class="flex items-center gap-3 rounded-lg border px-4 py-3">
            <PaletteIcon class="ui:text-muted-foreground size-4 shrink-0" />
            <div class="min-w-0 flex-1">
              <p class="text-sm font-medium">{$t('kb.site_settings.appearance.title')}</p>
              <p class="ui:text-muted-foreground text-xs">{$t('kb.site_settings.appearance.description')}</p>
            </div>
            <Button variant="outline" size="sm" href={resolve(`${$currentOrgPath}/kb/appearance`, {})}>
              {$t('kb.site_settings.appearance.edit')}
            </Button>
          </div>
        </Field.Set>
      </Field.Group>
    </div>
  </div>
</div>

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
