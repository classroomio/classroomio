<script lang="ts">
  import { untrack } from 'svelte';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { CheckboxField } from '@cio/ui/custom/checkbox-field';
  import { InputField } from '@cio/ui/custom/input-field';
  import { TextareaField } from '@cio/ui/custom/textarea-field';
  import { SITE_PAGE_ACCESS_VALUES } from '@cio/utils/constants';
  import { ZUpdateSitePageSettings } from '@cio/utils/validation/site';
  import SortSelect from '$features/ui/sort-select.svelte';
  import { mapZodErrorsToTranslations } from '$lib/utils/validation/validation';
  import { t } from '$lib/utils/functions/translations';
  import { sitePageApi } from '../../api/site-page.svelte';
  import type { SitePageSummary } from '../../utils/types';
  import { normalizeSlugInput, validatePageSlug } from './manage-utils';

  interface Props {
    page: SitePageSummary;
    takenSlugs: string[];
    onClose: () => void;
    onSaved: () => void;
  }

  let { page, takenSlugs, onClose, onSaved }: Props = $props();

  const isSystemPage = untrack(() => page.kind !== 'CUSTOM');
  const isPublished = untrack(() => page.status === 'PUBLISHED');
  const initialSlug = untrack(() => page.slug);

  const form = $state(
    untrack(() => ({
      title: page.title,
      slug: page.slug,
      seoTitle: page.seo.title ?? '',
      seoDescription: page.seo.description ?? '',
      canonicalUrl: page.seo.canonicalUrl ?? '',
      noindex: page.seo.noindex ?? false,
      showInNav: page.showInNav,
      access: page.access as string,
      createRedirect: false
    }))
  );
  let errors = $state<Record<string, string>>({});
  let isSaving = $state(false);

  const accessOptions = $derived(
    SITE_PAGE_ACCESS_VALUES.map((value) => ({ value, label: $t(`site.manage.access.${value}`) }))
  );
  const isSlugChanged = $derived(!isSystemPage && normalizeSlugInput(form.slug) !== initialSlug);

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();

    const nextErrors: Record<string, string> = {};
    const otherSlugs = takenSlugs.filter((slug) => slug !== initialSlug);
    const slugIssue = isSystemPage ? null : validatePageSlug(form.slug, otherSlugs);
    const canonicalUrl = form.canonicalUrl.trim();

    if (!form.title.trim()) nextErrors.title = t.get('site.manage.add_page.errors.title_required');

    if (slugIssue) nextErrors.slug = t.get(`site.manage.slug_errors.${slugIssue}`);

    if (canonicalUrl && !/^https:\/\//i.test(canonicalUrl)) {
      nextErrors.canonicalUrl = t.get('site.manage.settings.errors.canonical');
    }

    const seo = {
      ...page.seo,
      title: form.seoTitle.trim() || undefined,
      description: form.seoDescription.trim() || undefined,
      canonicalUrl: canonicalUrl || undefined,
      noindex: form.noindex || undefined
    };
    const parsed = ZUpdateSitePageSettings.safeParse({
      title: form.title.trim(),
      slug: isSystemPage ? undefined : normalizeSlugInput(form.slug),
      seo,
      showInNav: form.showInNav,
      access: form.access,
      createRedirect: isSlugChanged && isPublished && form.createRedirect
    });

    if (!parsed.success && Object.keys(nextErrors).length === 0) {
      errors = mapZodErrorsToTranslations(parsed.error);

      return;
    }

    errors = nextErrors;

    if (!parsed.success || Object.keys(nextErrors).length > 0) return;

    isSaving = true;

    const result = await sitePageApi.updateSettings(page.id, parsed.data);

    isSaving = false;

    if (!result) {
      errors = { ...sitePageApi.errors };

      return;
    }

    onSaved();
  }
</script>

<Dialog.Root open onOpenChange={(isOpen) => !isOpen && !isSaving && onClose()}>
  <Dialog.Content class="max-h-[90vh] overflow-y-auto sm:max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('site.manage.settings.title')}</Dialog.Title>
      <Dialog.Description>{$t('site.manage.settings.description')}</Dialog.Description>
    </Dialog.Header>

    <form class="grid gap-4" onsubmit={handleSubmit}>
      <InputField
        label={$t('site.manage.fields.title')}
        bind:value={form.title}
        errorMessage={errors.title}
        maxLength={120}
        isRequired
      />
      <InputField
        label={$t('site.manage.fields.slug')}
        bind:value={form.slug}
        errorMessage={errors.slug}
        helperMessage={isSystemPage ? $t('site.manage.settings.slug_locked') : $t('site.manage.add_page.slug_hint')}
        isDisabled={isSystemPage}
      />
      {#if isSlugChanged && isPublished}
        <CheckboxField bind:checked={form.createRedirect} label={$t('site.manage.settings.create_redirect')} />
      {/if}

      <InputField
        label={$t('site.manage.settings.seo_title')}
        bind:value={form.seoTitle}
        errorMessage={errors['seo.title']}
        maxLength={70}
      />
      <TextareaField
        label={$t('site.manage.settings.seo_description')}
        bind:value={form.seoDescription}
        errorMessage={errors['seo.description']}
        maxlength={320}
        rows={3}
      />
      <InputField
        label={$t('site.manage.settings.canonical_url')}
        placeholder="https://"
        bind:value={form.canonicalUrl}
        errorMessage={errors.canonicalUrl ?? errors['seo.canonicalUrl']}
      />
      <CheckboxField bind:checked={form.noindex} label={$t('site.manage.settings.noindex')} />
      <CheckboxField bind:checked={form.showInNav} label={$t('site.manage.settings.show_in_nav')} />

      <div class="grid gap-1.5">
        <span class="text-sm font-medium">{$t('site.manage.settings.access')}</span>
        <SortSelect
          options={accessOptions}
          value={form.access}
          class="w-full max-w-none"
          onValueChange={(value) => (form.access = value)}
        />
        {#if form.access === 'learners'}
          <p class="ui:text-muted-foreground text-xs">{$t('site.manage.settings.access_learners_hint')}</p>
        {/if}
      </div>

      {#if errors.general}
        <p class="ui:text-destructive text-sm">{errors.general}</p>
      {/if}

      <Dialog.Footer>
        <Button type="button" variant="outline" size="sm" onclick={onClose} disabled={isSaving}>
          {$t('site.manage.actions.cancel')}
        </Button>
        <Button type="submit" size="sm" loading={isSaving}>{$t('site.manage.actions.save')}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
