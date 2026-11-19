<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { InputField } from '@cio/ui/custom/input-field';
  import { isReservedSiteSlug } from '@cio/utils/constants';
  import { isSitePagePath } from '@cio/utils/validation/site';

  import { t } from '$lib/utils/functions/translations';
  import { sitePostsApi } from '../../api/site-posts.svelte';
  import { normalizeSlugInput } from '../manage/manage-utils';

  interface Props {
    open: boolean;
    homePath: string;
    onSaved: () => void;
  }

  let { open = $bindable(false), homePath, onSaved }: Props = $props();

  const uid = $props.id();

  let draft = $state('');
  let isSaving = $state(false);

  const normalizedDraft = $derived(normalizeSlugInput(draft));
  const errorMessage = $derived.by(() => {
    if (!normalizedDraft) return $t('site.posts.home.errors.required');

    if (!isSitePagePath(normalizedDraft)) return $t('site.posts.home.errors.invalid');

    if (isReservedSiteSlug(normalizedDraft)) return $t('site.posts.home.errors.reserved');

    return sitePostsApi.errors.homePath ?? '';
  });

  function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (!isOpen) return;

    draft = homePath;
    sitePostsApi.errors = {};
  }

  async function save() {
    if (errorMessage || isSaving) return;

    isSaving = true;

    const result = await sitePostsApi.updateHomePath(normalizedDraft);

    isSaving = false;

    if (!result) return;

    open = false;
    onSaved();
  }
</script>

<Dialog.Root {open} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.posts.home.title')}</Dialog.Title>
      <Dialog.Description>{$t('site.posts.home.description')}</Dialog.Description>
    </Dialog.Header>

    <InputField
      name={`posts-home-${uid}`}
      label={$t('site.posts.home.label')}
      placeholder={$t('site.posts.home.placeholder')}
      bind:value={draft}
      {errorMessage}
    />

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (open = false)} disabled={isSaving}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button size="sm" onclick={save} loading={isSaving} disabled={Boolean(errorMessage)}>
        {$t('common.save_changes')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
