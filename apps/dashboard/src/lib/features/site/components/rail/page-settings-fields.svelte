<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Field from '@cio/ui/base/field';
  import { Label } from '@cio/ui/base/label';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import { Switch } from '@cio/ui/base/switch';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrgDomain } from '$lib/utils/store/org';
  import { sitePageApi } from '../../api/site-page.svelte';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import ImagePicker from '../inspector/image-picker.svelte';
  import { isSystemPage } from './utils/page-status';
  import {
    SEO_DESCRIPTION_SOFT_LIMIT,
    SEO_TITLE_SOFT_LIMIT,
    buildPageSettingsBody,
    isPageSettingsDirty,
    isSlugChanged,
    toPageSettingsDraft,
    validatePageSettingsDraft,
    type PageSettingsDraft
  } from './utils/page-settings';
  import { formatPagePath, normalizeSlugInput } from './utils/page-slug';

  interface Props {
    pageId: string;
  }

  let { pageId }: Props = $props();

  const session = getSiteEditorContext();
  const uid = $props.id();

  const summary = $derived(session.pages.find((page) => page.id === pageId) ?? null);
  const isSystem = $derived(summary ? isSystemPage(summary) : true);
  const baseline = $derived(summary ? toPageSettingsDraft(summary) : null);
  const takenSlugs = $derived(session.pages.filter((page) => page.id !== pageId).map((page) => page.slug));
  const siteHost = $derived($currentOrgDomain.replace(/^https?:\/\//, ''));

  function createInitialDraft(): PageSettingsDraft {
    const initial = session.pages.find((page) => page.id === pageId);

    if (initial) return toPageSettingsDraft(initial);

    return {
      title: '',
      slug: '',
      showInNav: false,
      access: 'public',
      seoTitle: '',
      seoDescription: '',
      ogImage: undefined,
      noindex: false,
      canonicalUrl: '',
      createRedirect: false
    };
  }

  let draft = $state(createInitialDraft());
  let isSaving = $state(false);

  const errors = $derived(validatePageSettingsDraft(draft, { isSystemPage: isSystem, takenSlugs }));
  const isDirty = $derived(baseline ? isPageSettingsDirty(draft, baseline) : false);
  const hasErrors = $derived(Object.keys(errors).length > 0);
  const slugChanged = $derived(baseline ? !isSystem && isSlugChanged(draft, baseline) : false);
  const canUseLearnersAccess = $derived(session.isPaid && summary?.kind !== 'HOME');
  const previewTitle = $derived(draft.seoTitle.trim() || draft.title.trim());
  const previewPath = $derived(
    isSystem ? formatPagePath(baseline?.slug ?? '') : formatPagePath(normalizeSlugInput(draft.slug))
  );

  function fieldError(field: keyof typeof errors, serverField: string): string {
    const clientKey = errors[field];

    if (clientKey) return $t(clientKey);

    return sitePageApi.errors[serverField] ?? '';
  }

  function handleDiscard() {
    if (!baseline) return;

    Object.assign(draft, baseline);
    sitePageApi.resetErrors();
  }

  async function handleSave() {
    if (!baseline || !isDirty || hasErrors) return;

    isSaving = true;

    const result = await session.updatePageSettings(pageId, buildPageSettingsBody(draft, baseline, isSystem));

    isSaving = false;

    if (!result) return;

    snackbar.success('site.page_settings.saved');

    const saved = session.pages.find((page) => page.id === pageId);

    if (saved) Object.assign(draft, toPageSettingsDraft(saved));
  }
</script>

{#if baseline}
  <form
    class="flex min-w-0 flex-col"
    onsubmit={(event) => {
      event.preventDefault();
      void handleSave();
    }}
  >
    <Field.Group class="gap-5">
      <Field.Set>
        <Field.Legend>{$t('site.page_settings.general.legend')}</Field.Legend>

        <Field.Group class="gap-4">
          <InputField
            name={`page-title-${uid}`}
            label={$t('site.page_settings.title')}
            bind:value={draft.title}
            maxLength={140}
            errorMessage={fieldError('title', 'title')}
            onInput={() => sitePageApi.clearError('title')}
          />

          <InputField
            name={`page-slug-${uid}`}
            label={$t('site.page_settings.slug')}
            value={draft.slug}
            isDisabled={isSystem}
            errorMessage={fieldError('slug', 'slug')}
            helperMessage={isSystem ? $t('site.page_settings.slug_locked') : `${siteHost}${previewPath}`}
            onInput={(event) => {
              draft.slug = normalizeSlugInput(event.currentTarget.value);
              sitePageApi.clearError('slug');
            }}
          />

          {#if slugChanged}
            <Field.Field orientation="horizontal">
              <Checkbox id={`page-redirect-${uid}`} bind:checked={draft.createRedirect} />
              <Field.Content>
                <Label for={`page-redirect-${uid}`} class="font-normal">
                  {$t('site.page_settings.create_redirect', { path: formatPagePath(baseline.slug) })}
                </Label>
              </Field.Content>
            </Field.Field>
          {/if}

          <Field.Field orientation="horizontal">
            <Field.Content>
              <Field.Label for={`page-nav-${uid}`}>{$t('site.page_settings.show_in_nav')}</Field.Label>
            </Field.Content>
            <Switch id={`page-nav-${uid}`} bind:checked={draft.showInNav} />
          </Field.Field>

          <Field.Field>
            <Field.Label>{$t('site.page_settings.access.label')}</Field.Label>
            <RadioGroup.Root
              value={draft.access}
              onValueChange={(value) => (draft.access = value === 'learners' ? 'learners' : 'public')}
              class="grid gap-2"
            >
              <Label class="flex items-start gap-2 font-normal" for={`page-access-public-${uid}`}>
                <RadioGroup.Item id={`page-access-public-${uid}`} value="public" class="mt-0.5" />
                <span>
                  <span class="block text-sm font-medium">{$t('site.page_settings.access.public')}</span>
                  <span class="ui:text-muted-foreground block text-xs"
                    >{$t('site.page_settings.access.public_description')}</span
                  >
                </span>
              </Label>
              <Label
                class="flex items-start gap-2 font-normal {canUseLearnersAccess ? '' : 'opacity-60'}"
                for={`page-access-learners-${uid}`}
              >
                <RadioGroup.Item
                  id={`page-access-learners-${uid}`}
                  value="learners"
                  disabled={!canUseLearnersAccess}
                  class="mt-0.5"
                />
                <span>
                  <span class="block text-sm font-medium">{$t('site.page_settings.access.learners')}</span>
                  <span class="ui:text-muted-foreground block text-xs">
                    {#if summary?.kind === 'HOME'}
                      {$t('site.page_settings.access.home_public_only')}
                    {:else if !session.isPaid}
                      {$t('site.page_settings.access.learners_paid')}
                    {:else}
                      {$t('site.page_settings.access.learners_description')}
                    {/if}
                  </span>
                </span>
              </Label>
            </RadioGroup.Root>
            {#if sitePageApi.errors.access}
              <Field.Error>{sitePageApi.errors.access}</Field.Error>
            {/if}
          </Field.Field>
        </Field.Group>
      </Field.Set>

      <Field.Separator />

      <Field.Set>
        <Field.Legend>{$t('site.page_settings.seo.legend')}</Field.Legend>

        <Field.Group class="gap-4">
          <div
            class="ui:bg-card flex flex-col gap-0.5 rounded-lg border p-3"
            aria-label={$t('site.page_settings.seo.preview_label')}
          >
            <span class="ui:text-muted-foreground truncate text-xs"
              >{siteHost}{previewPath === '/' ? '' : previewPath}</span
            >
            <span class="line-clamp-2 text-base leading-snug text-blue-700 dark:text-blue-400">
              {previewTitle || $t('site.page_settings.seo.preview_title_placeholder')}
            </span>
            <span class="ui:text-muted-foreground line-clamp-3 text-xs">
              {draft.seoDescription.trim() || $t('site.page_settings.seo.preview_description_placeholder')}
            </span>
          </div>

          <InputField
            name={`page-seo-title-${uid}`}
            label={$t('site.page_settings.seo.title')}
            placeholder={draft.title}
            bind:value={draft.seoTitle}
            errorMessage={fieldError('seoTitle', 'seo.title')}
            onInput={() => sitePageApi.clearError('seo.title')}
          >
            {#snippet labelAction()}
              <span
                class="text-xs {draft.seoTitle.length > SEO_TITLE_SOFT_LIMIT
                  ? 'text-amber-600'
                  : 'ui:text-muted-foreground'}"
              >
                {draft.seoTitle.length}/{SEO_TITLE_SOFT_LIMIT}
              </span>
            {/snippet}
          </InputField>

          <TextareaField
            name={`page-seo-description-${uid}`}
            label={$t('site.page_settings.seo.description')}
            rows={4}
            bind:value={draft.seoDescription}
            errorMessage={fieldError('seoDescription', 'seo.description')}
            oninput={() => sitePageApi.clearError('seo.description')}
          >
            {#snippet labelAction()}
              <span
                class="text-xs {draft.seoDescription.length > SEO_DESCRIPTION_SOFT_LIMIT
                  ? 'text-amber-600'
                  : 'ui:text-muted-foreground'}"
              >
                {draft.seoDescription.length}/{SEO_DESCRIPTION_SOFT_LIMIT}
              </span>
            {/snippet}
          </TextareaField>

          <Field.Field>
            <Field.Label>{$t('site.page_settings.seo.og_image')}</Field.Label>
            <ImagePicker value={draft.ogImage} requireAlt={false} onchange={(image) => (draft.ogImage = image)} />
            <Field.Description>{$t('site.page_settings.seo.og_image_description')}</Field.Description>
          </Field.Field>

          <Field.Field orientation="horizontal">
            <Field.Content>
              <Field.Label for={`page-noindex-${uid}`}>{$t('site.page_settings.seo.noindex')}</Field.Label>
              <Field.Description>{$t('site.page_settings.seo.noindex_description')}</Field.Description>
            </Field.Content>
            <Switch id={`page-noindex-${uid}`} bind:checked={draft.noindex} />
          </Field.Field>

          <InputField
            name={`page-canonical-${uid}`}
            label={$t('site.page_settings.seo.canonical')}
            type="url"
            placeholder="https://"
            bind:value={draft.canonicalUrl}
            errorMessage={fieldError('canonicalUrl', 'seo.canonicalUrl')}
            helperMessage={$t('site.page_settings.seo.canonical_description')}
            onInput={() => sitePageApi.clearError('seo.canonicalUrl')}
          />
        </Field.Group>
      </Field.Set>

      {#if sitePageApi.errors.general}
        <Field.Error>{sitePageApi.errors.general}</Field.Error>
      {/if}
    </Field.Group>

    {#if isDirty}
      <div
        class="ui:bg-background sticky bottom-0 z-10 -mx-1 mt-4 flex items-center justify-between gap-2 border-t px-1 py-2"
      >
        <span class="ui:text-muted-foreground truncate text-xs">{$t('common.unsaved_changes.label')}</span>
        <div class="flex shrink-0 items-center gap-1.5">
          <Button variant="secondary" size="xs" type="button" disabled={isSaving} onclick={handleDiscard}>
            {$t('common.discard')}
          </Button>
          <Button size="xs" type="submit" loading={isSaving} disabled={isSaving || hasErrors}>
            {$t('common.save_changes')}
          </Button>
        </div>
      </div>
    {/if}
  </form>
{/if}
