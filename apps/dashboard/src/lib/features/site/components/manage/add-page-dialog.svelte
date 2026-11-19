<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { InputField } from '@cio/ui/custom/input-field';
  import { t } from '$lib/utils/functions/translations';
  import { sitePageApi } from '../../api/site-page.svelte';
  import { normalizeSlugInput, slugifyTitle, validatePageSlug } from './manage-utils';

  interface Props {
    open: boolean;
    takenSlugs: string[];
    onCreated: (pageId: string) => void;
  }

  let { open = $bindable(false), takenSlugs, onCreated }: Props = $props();

  let title = $state('');
  let slug = $state('');
  let isSlugEdited = $state(false);
  let titleError = $state('');
  let slugError = $state('');
  let isSaving = $state(false);

  function resetForm() {
    title = '';
    slug = '';
    isSlugEdited = false;
    titleError = '';
    slugError = '';
    sitePageApi.errors = {};
  }

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) resetForm();
  }

  function handleTitleInput() {
    titleError = '';

    if (!isSlugEdited) slug = slugifyTitle(title);

    slugError = '';
  }

  function handleSlugInput() {
    isSlugEdited = true;
    slugError = '';
  }

  async function handleSubmit(event: SubmitEvent) {
    event.preventDefault();

    const trimmedTitle = title.trim();
    const slugIssue = validatePageSlug(slug, takenSlugs);

    titleError = trimmedTitle ? '' : t.get('site.manage.add_page.errors.title_required');
    slugError = slugIssue ? t.get(`site.manage.slug_errors.${slugIssue}`) : '';

    if (titleError || slugError) return;

    isSaving = true;

    const result = await sitePageApi.createPage({
      title: trimmedTitle,
      slug: normalizeSlugInput(slug),
      seo: {},
      showInNav: false,
      access: 'public',
      source: { kind: 'blank' }
    });

    isSaving = false;

    if (!result) {
      slugError = sitePageApi.errors.slug ?? '';

      return;
    }

    open = false;
    resetForm();
    onCreated(result.data.id);
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.manage.add_page.title')}</Dialog.Title>
      <Dialog.Description>{$t('site.manage.add_page.description')}</Dialog.Description>
    </Dialog.Header>

    <form class="grid gap-4" onsubmit={handleSubmit}>
      <InputField
        label={$t('site.manage.fields.title')}
        placeholder={$t('site.manage.add_page.title_placeholder')}
        bind:value={title}
        onInput={handleTitleInput}
        errorMessage={titleError}
        maxLength={120}
        autoFocus
        isRequired
      />
      <InputField
        label={$t('site.manage.fields.slug')}
        placeholder={$t('site.manage.add_page.slug_placeholder')}
        bind:value={slug}
        onInput={handleSlugInput}
        errorMessage={slugError}
        helperMessage={$t('site.manage.add_page.slug_hint')}
        isRequired
      />

      <Dialog.Footer>
        <Button type="button" variant="outline" size="sm" onclick={() => handleOpenChange(false)} disabled={isSaving}>
          {$t('site.manage.actions.cancel')}
        </Button>
        <Button type="submit" size="sm" loading={isSaving}>{$t('site.manage.add_page.submit')}</Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
