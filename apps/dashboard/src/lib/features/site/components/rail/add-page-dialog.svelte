<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import { Label } from '@cio/ui/base/label';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Select from '@cio/ui/base/select';
  import { InputField } from '@cio/ui/custom/input-field';
  import { t } from '$lib/utils/functions/translations';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { sitePageApi } from '../../api/site-page.svelte';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { deriveSlugFromTitle, formatPagePath, normalizeSlugInput, validatePageSlug } from './utils/page-slug';

  interface Props {
    duplicateFromPageId?: string;
    onClose: () => void;
  }

  let { duplicateFromPageId, onClose }: Props = $props();

  const session = getSiteEditorContext();
  const uid = $props.id();

  function createInitialTitle(): string {
    const source = session.pages.find((page) => page.id === duplicateFromPageId);

    return source ? $t('site.pages.add.copy_title', { title: source.title }) : '';
  }

  let title = $state(createInitialTitle());
  let slugOverride = $state('');
  let isSlugEdited = $state(false);
  let sourceKind = $state<'blank' | 'duplicate'>(duplicateFromPageId ? 'duplicate' : 'blank');
  let sourcePageId = $state(duplicateFromPageId ?? session.pages[0]?.id ?? '');
  let isCreating = $state(false);

  sitePageApi.resetErrors();

  const slug = $derived(isSlugEdited ? slugOverride : deriveSlugFromTitle(title));
  const sourcePage = $derived(session.pages.find((page) => page.id === sourcePageId));
  const slugError = $derived(
    validatePageSlug(
      slug,
      session.pages.map((page) => page.slug)
    )
  );
  const isLimitReached = $derived(session.pages.length >= session.maxPages);
  const isBlockedByPlan = $derived(!session.isPaid || isLimitReached);
  const canCreate = $derived(
    !isBlockedByPlan && title.trim() !== '' && !slugError && !(sourceKind === 'duplicate' && !sourcePage)
  );

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen && !isCreating) onClose();
  }

  async function handleCreate() {
    if (!canCreate) return;

    isCreating = true;

    const created = await session.createPage({
      title: title.trim(),
      slug,
      showInNav: false,
      access: 'public',
      seo: {},
      source: sourceKind === 'duplicate' ? { kind: 'duplicate', pageId: sourcePageId } : { kind: 'blank' }
    });

    isCreating = false;

    if (!created) return;

    onClose();
    await session.openPage(created.id);
  }
</script>

<Dialog.Root open onOpenChange={handleOpenChange}>
  <Dialog.Content class="max-w-md">
    <Dialog.Header>
      <Dialog.Title>{$t('site.pages.add.title')}</Dialog.Title>
      <Dialog.Description>{$t('site.pages.add.description')}</Dialog.Description>
    </Dialog.Header>

    <form
      class="flex flex-col gap-4"
      onsubmit={(event) => {
        event.preventDefault();
        void handleCreate();
      }}
    >
      <InputField
        name={`add-page-title-${uid}`}
        label={$t('site.page_settings.title')}
        bind:value={title}
        maxLength={140}
        autoFocus
        isRequired
        errorMessage={sitePageApi.errors.title}
        onInput={() => sitePageApi.clearError('title')}
      />

      <InputField
        name={`add-page-slug-${uid}`}
        label={$t('site.page_settings.slug')}
        value={slug}
        isRequired
        errorMessage={slug !== '' && slugError
          ? $t(`site.page_settings.errors.slug_${slugError}`)
          : sitePageApi.errors.slug}
        helperMessage={slug ? formatPagePath(slug) : $t('site.pages.add.slug_helper')}
        onInput={(event) => {
          slugOverride = normalizeSlugInput(event.currentTarget.value);
          isSlugEdited = true;
          sitePageApi.clearError('slug');
        }}
      />

      <Field.Field>
        <Field.Label>{$t('site.pages.add.start_from')}</Field.Label>
        <RadioGroup.Root
          value={sourceKind}
          onValueChange={(value) => (sourceKind = value === 'duplicate' ? 'duplicate' : 'blank')}
          class="grid gap-2"
        >
          <Label class="flex items-center gap-2 font-normal" for={`add-page-blank-${uid}`}>
            <RadioGroup.Item id={`add-page-blank-${uid}`} value="blank" />
            {$t('site.pages.add.blank')}
          </Label>
          <Label class="flex items-center gap-2 font-normal" for={`add-page-duplicate-${uid}`}>
            <RadioGroup.Item id={`add-page-duplicate-${uid}`} value="duplicate" />
            {$t('site.pages.add.duplicate')}
          </Label>
        </RadioGroup.Root>

        {#if sourceKind === 'duplicate'}
          <Select.Root type="single" value={sourcePageId} onValueChange={(value) => (sourcePageId = value)}>
            <Select.Trigger class="w-full max-w-none" aria-label={$t('site.pages.add.duplicate_source')}>
              {sourcePage?.title ?? $t('site.pages.add.duplicate_source')}
            </Select.Trigger>
            <Select.Content>
              {#each session.pages as page (page.id)}
                <Select.Item value={page.id}>{page.title}</Select.Item>
              {/each}
            </Select.Content>
          </Select.Root>
        {/if}
      </Field.Field>

      {#if !session.isPaid}
        <div class="ui:bg-muted flex items-center justify-between gap-3 rounded-md p-3 text-sm">
          <span>{$t('site.pages.add.plan_paid')}</span>
          <Button type="button" variant="outline" size="sm" onclick={openUpgradeModal}
            >{$t('site.pages.add.upgrade')}</Button
          >
        </div>
      {:else if isLimitReached}
        <p class="ui:bg-muted rounded-md p-3 text-sm">{$t('site.pages.add.plan_limit', { count: session.maxPages })}</p>
      {/if}

      {#if sitePageApi.errors.general}
        <Field.Error>{sitePageApi.errors.general}</Field.Error>
      {/if}

      <Dialog.Footer>
        <Button type="button" variant="outline" size="sm" disabled={isCreating} onclick={onClose}>
          {$t('common.cancel')}
        </Button>
        <Button type="submit" size="sm" loading={isCreating} disabled={!canCreate || isCreating}>
          {$t('site.pages.add.create')}
        </Button>
      </Dialog.Footer>
    </form>
  </Dialog.Content>
</Dialog.Root>
