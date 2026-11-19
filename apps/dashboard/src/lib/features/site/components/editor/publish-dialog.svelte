<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Dialog from '@cio/ui/base/dialog';
  import * as Field from '@cio/ui/base/field';
  import InputField from '@cio/ui/custom/input-field';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { siteApi } from '../../api/site.svelte';
  import { getSiteEditorContext } from '../../editor/editor-context';

  interface Props {
    open: boolean;
  }

  let { open = $bindable(false) }: Props = $props();

  const session = getSiteEditorContext();

  let label = $state('');
  let publishAll = $state(true);
  const selectedPageIds = new SvelteSet<string>();

  const checks = $derived(siteApi.checks);
  const errorCount = $derived(checks?.errors.length ?? 0);
  const warningCount = $derived(checks?.warnings.length ?? 0);
  const canPublish = $derived(!siteApi.isPublishing && errorCount === 0 && (publishAll || selectedPageIds.size > 0));

  function resetForm() {
    label = '';
    publishAll = true;
    selectedPageIds.clear();
  }

  async function prepareToPublish() {
    await session.store?.flush();
    await session.flushSiteSettings();
    await siteApi.loadChecks();
  }

  let wasOpen = false;

  $effect(() => {
    const isOpen = open;

    if (isOpen === wasOpen) return;

    wasOpen = isOpen;
    untrack(() => (isOpen ? void prepareToPublish() : resetForm()));
  });

  function togglePage(pageId: string, isSelected: boolean) {
    if (isSelected) selectedPageIds.add(pageId);
    else selectedPageIds.delete(pageId);
  }

  async function handlePublish() {
    const pageIds = publishAll ? undefined : [...selectedPageIds];
    const trimmedLabel = label.trim();
    const result = await siteApi.publish({
      ...(pageIds ? { pageIds } : {}),
      ...(trimmedLabel ? { label: trimmedLabel } : {})
    });

    if (!result) return;

    snackbar.success('site.snackbar.published');
    open = false;
    resetForm();
    await siteApi.load();
  }
</script>

<Dialog.Root bind:open>
  <Dialog.Content class="max-w-lg">
    <Dialog.Header>
      <Dialog.Title>{$t('site.editor.publish.title')}</Dialog.Title>
      <Dialog.Description>{$t('site.editor.publish.description')}</Dialog.Description>
    </Dialog.Header>

    <Field.Group>
      <Field.Set>
        <Field.Group>
          {#if errorCount > 0}
            <p class="ui:text-destructive text-sm" role="alert">
              {$t('site.editor.publish.blocked', { count: errorCount })}
            </p>
          {:else if warningCount > 0}
            <p class="text-sm text-amber-600">
              {$t('site.editor.publish.warnings', { count: warningCount })}
            </p>
          {/if}

          <Field.Field orientation="horizontal">
            <Checkbox bind:checked={publishAll} id="site-publish-all" />
            <Field.Label for="site-publish-all">{$t('site.editor.publish.all_pages')}</Field.Label>
          </Field.Field>

          {#if !publishAll}
            <ul class="flex max-h-40 flex-col gap-2 overflow-y-auto">
              {#each session.pages as summary (summary.id)}
                <li>
                  <Field.Field orientation="horizontal">
                    <Checkbox
                      id={`site-publish-${summary.id}`}
                      checked={selectedPageIds.has(summary.id)}
                      onCheckedChange={(checked) => togglePage(summary.id, checked === true)}
                    />
                    <Field.Label for={`site-publish-${summary.id}`}>{summary.title}</Field.Label>
                  </Field.Field>
                </li>
              {/each}
            </ul>
          {/if}

          <InputField
            label={$t('site.editor.publish.label')}
            placeholder={$t('site.editor.publish.label_placeholder')}
            bind:value={label}
          />
        </Field.Group>
      </Field.Set>
    </Field.Group>

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('common.cancel')}</Button>
      <Button size="sm" disabled={!canPublish} loading={siteApi.isPublishing} onclick={handlePublish}>
        {$t('site.editor.publish.confirm')}
      </Button>
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
