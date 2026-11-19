<script lang="ts">
  import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { SITE_REDIRECTS_MAX } from '@cio/utils/validation/site';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import { Empty } from '@cio/ui/custom/empty';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { InputField } from '@cio/ui/custom/input-field';
  import SortSelect from '$features/ui/sort-select.svelte';
  import { t } from '$lib/utils/functions/translations';
  import { siteApi } from '../../api/site.svelte';
  import type { RedirectsDraft } from './redirects-draft.svelte';

  interface Props {
    draft: RedirectsDraft;
  }

  let { draft }: Props = $props();

  const typeOptions = $derived([
    { value: '301', label: $t('site.redirects.type.permanent') },
    { value: '302', label: $t('site.redirects.type.temporary') }
  ]);

  function getFieldError(index: number, field: 'fromPath' | 'toPath') {
    const localKey = draft.errors[`${index}.${field}`];

    if (localKey) return $t(localKey);

    return siteApi.errors[`redirects.${index}.${field}`] ?? '';
  }
</script>

<div class="flex flex-col gap-4">
  <div class="flex flex-wrap items-center justify-between gap-3">
    <p class="ui:text-muted-foreground max-w-2xl text-sm">{$t('site.redirects.description')}</p>
    <Button size="sm" variant="secondary" onclick={() => draft.addRow()} data-testid="site-add-redirect">
      <PlusIcon class="size-4" />
      {$t('site.redirects.add')}
    </Button>
  </div>

  {#if draft.errors.general}
    <p class="ui:text-destructive text-sm">{$t(draft.errors.general, { count: SITE_REDIRECTS_MAX })}</p>
  {:else if siteApi.errors.general}
    <p class="ui:text-destructive text-sm">{siteApi.errors.general}</p>
  {/if}

  {#if !draft.isLoaded}
    <div class="flex flex-col gap-3">
      {#each [0, 1, 2] as index (index)}
        <Skeleton class="h-14 w-full" />
      {/each}
    </div>
  {:else if draft.rows.length === 0}
    <Empty title={$t('site.redirects.empty.title')} description={$t('site.redirects.empty.description')} variant="page">
      <Button size="sm" onclick={() => draft.addRow()}>
        <PlusIcon class="size-4" />
        {$t('site.redirects.add')}
      </Button>
    </Empty>
  {:else}
    <div class="flex flex-col gap-3">
      {#each draft.rows as row, index (index)}
        <div
          class="ui:border-border grid items-start gap-3 rounded-lg border p-3 md:grid-cols-[1fr_auto_1fr_9rem_auto]"
        >
          <InputField
            label={index === 0 ? $t('site.redirects.from') : ''}
            placeholder="/old-page"
            bind:value={row.fromPath}
            errorMessage={getFieldError(index, 'fromPath')}
            onInput={() => draft.clearError(index, 'fromPath')}
          />
          <ArrowRightIcon class="ui:text-muted-foreground mt-3 hidden size-4 md:block {index === 0 ? 'md:mt-9' : ''}" />
          <InputField
            label={index === 0 ? $t('site.redirects.to') : ''}
            placeholder="/new-page"
            bind:value={row.toPath}
            errorMessage={getFieldError(index, 'toPath')}
            onInput={() => draft.clearError(index, 'toPath')}
          />
          <div class={index === 0 ? 'md:mt-6' : ''}>
            <SortSelect
              options={typeOptions}
              value={row.permanent ? '301' : '302'}
              class="w-full"
              onValueChange={(value) => (row.permanent = value === '301')}
            />
          </div>
          <div class={index === 0 ? 'md:mt-6' : ''}>
            <IconButton
              variant="secondary"
              aria-label={$t('site.redirects.remove')}
              onclick={() => draft.removeRow(index)}
            >
              <Trash2Icon size={16} />
            </IconButton>
          </div>
        </div>
      {/each}
    </div>
  {/if}
</div>
