<script lang="ts">
  import { untrack } from 'svelte';
  import { SvelteSet } from 'svelte/reactivity';
  import { Button } from '@cio/ui/base/button';
  import { Checkbox } from '@cio/ui/base/checkbox';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Spinner } from '@cio/ui/base/spinner';
  import { t } from '$lib/utils/functions/translations';
  import { kbSourcesApi } from '../../api';
  import { KB_SOURCE_COMING_SOON, KB_SOURCE_NEW_SPACE, kbSourceProviderName } from '../../utils/kb-source-utils';
  import type { KbSourceDetail, KbSourceProvider } from '../../utils/types';
  import KbSourceGlyph from './kb-source-glyph.svelte';
  import KbSourceSpaceSelect from './kb-source-space-select.svelte';

  type Step = 'providers' | 'connecting' | 'pick';

  interface Props {
    open?: boolean;
    initialSource?: KbSourceDetail | null;
    onImported?: (sourceId: string) => void;
  }

  let { open = $bindable(false), initialSource = null, onImported }: Props = $props();

  let step = $state<Step>('providers');
  let connectingProvider = $state<KbSourceProvider | null>(null);
  let connected = $state<KbSourceDetail | null>(null);
  let target = $state(KB_SOURCE_NEW_SPACE);
  let isStarting = $state(false);
  const selected = new SvelteSet<string>();

  const totalPages = $derived(
    (connected?.containers ?? [])
      .filter((container) => selected.has(container.externalId))
      .reduce((sum, container) => sum + container.pageCount, 0)
  );

  $effect(() => {
    const source = initialSource;
    if (!open || !source) return;

    untrack(() => showPicker(source));
  });

  function reset() {
    step = 'providers';
    connectingProvider = null;
    connected = null;
    target = KB_SOURCE_NEW_SPACE;
    selected.clear();
  }

  function showPicker(source: KbSourceDetail) {
    connected = source;
    selected.clear();
    source.containers.slice(0, 2).forEach((container) => selected.add(container.externalId));
    step = 'pick';
  }

  async function connect(provider: KbSourceProvider) {
    connectingProvider = provider;
    step = 'connecting';
    const source = await kbSourcesApi.connect(provider);
    if (!source) {
      step = 'providers';
      return;
    }

    showPicker(source);
  }

  function toggle(externalId: string) {
    if (selected.has(externalId)) selected.delete(externalId);
    else selected.add(externalId);
  }

  async function startImport() {
    if (!connected) return;

    isStarting = true;
    const containers = connected.containers.map((container) => ({
      externalId: container.externalId,
      isSynced: selected.has(container.externalId),
      targetSpaceId: target === KB_SOURCE_NEW_SPACE ? null : target
    }));
    const started = await kbSourcesApi.startImport(connected.id, containers);
    isStarting = false;
    if (!started) return;

    const sourceId = connected.id;
    open = false;
    reset();
    onImported?.(sourceId);
  }

  function handleOpenChange(next: boolean) {
    if (!next) reset();
  }
</script>

<Dialog.Root bind:open onOpenChange={handleOpenChange}>
  <Dialog.Content class="max-w-xl gap-0 p-0">
    {#if step === 'providers'}
      <Dialog.Header class="border-b px-5 pt-5 pb-4">
        <Dialog.Title class="text-base">{$t('kb.sources.add.title')}</Dialog.Title>
        <Dialog.Description class="text-[13px]">{$t('kb.sources.add.description')}</Dialog.Description>
      </Dialog.Header>
      <div class="grid grid-cols-2 gap-2 px-5 py-4">
        {#each kbSourcesApi.providers as item (item.provider)}
          <button
            type="button"
            class="hover:ui:bg-muted flex items-center gap-3 rounded-lg border px-3 py-2.5 text-left disabled:cursor-not-allowed disabled:opacity-50"
            disabled={!item.configured}
            onclick={() => connect(item.provider)}
          >
            <KbSourceGlyph provider={item.provider} />
            <span class="flex min-w-0 flex-col">
              <span class="text-[13px] font-medium">{kbSourceProviderName(item.provider)}</span>
              <span class="ui:text-muted-foreground text-xs">
                {item.configured ? $t(`kb.sources.add.hint_${item.provider}`) : $t('kb.sources.add.not_set_up')}
              </span>
            </span>
          </button>
        {/each}
        {#each KB_SOURCE_COMING_SOON as comingSoon (comingSoon)}
          <div class="flex items-center gap-3 rounded-lg border border-dashed px-3 py-2.5 opacity-60">
            <span class="ui:bg-muted inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-md text-xs"
              >·</span
            >
            <span class="flex min-w-0 flex-col">
              <span class="text-[13px] font-medium">{$t(`kb.sources.add.coming_${comingSoon}`)}</span>
              <span class="ui:text-muted-foreground text-xs">{$t('kb.sources.add.coming_soon')}</span>
            </span>
          </div>
        {/each}
      </div>
      <Dialog.Footer class="border-t px-5 py-3">
        <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('kb.sources.add.cancel')}</Button>
      </Dialog.Footer>
    {:else if step === 'connecting' && connectingProvider}
      <Dialog.Header class="px-5 pt-5 pb-4">
        <Dialog.Title class="text-base">
          {$t('kb.sources.add.connecting', { provider: kbSourceProviderName(connectingProvider) })}
        </Dialog.Title>
        <Dialog.Description class="text-[13px]">{$t('kb.sources.add.approve')}</Dialog.Description>
      </Dialog.Header>
      <div class="flex items-center justify-center px-5 pt-2 pb-8">
        <Spinner class="ui:text-muted-foreground size-5" />
      </div>
    {:else if step === 'pick' && connected}
      <Dialog.Header class="border-b px-5 pt-5 pb-4">
        <Dialog.Title class="text-base">
          {$t('kb.sources.add.pick_title', { provider: kbSourceProviderName(connected.provider) })}
        </Dialog.Title>
        <Dialog.Description class="text-[13px]">{$t('kb.sources.add.pick_description')}</Dialog.Description>
      </Dialog.Header>
      <div class="flex max-h-[50vh] flex-col gap-1 overflow-y-auto px-5 py-3">
        {#each connected.containers as container (container.externalId)}
          <label class="hover:ui:bg-muted flex cursor-pointer items-center gap-3 rounded-md px-2 py-1.5 text-[13px]">
            <Checkbox
              checked={selected.has(container.externalId)}
              onCheckedChange={() => toggle(container.externalId)}
            />
            <span class="min-w-0 flex-1 truncate">{container.name}</span>
            <span class="ui:text-muted-foreground text-xs">
              {$t('kb.sources.pages_count', { count: container.pageCount })}
            </span>
          </label>
        {:else}
          <p class="ui:text-muted-foreground py-4 text-center text-[13px]">{$t('kb.sources.add.nothing_shared')}</p>
        {/each}
      </div>
      <div class="flex flex-col gap-1.5 border-t px-5 py-3">
        <span class="text-xs font-medium">{$t('kb.sources.add.import_into')}</span>
        <KbSourceSpaceSelect bind:value={target} provider={connected.provider} class="w-full" />
      </div>
      <Dialog.Footer class="border-t px-5 py-3">
        <Button variant="outline" size="sm" onclick={() => (open = false)}>{$t('kb.sources.add.cancel')}</Button>
        <Button size="sm" disabled={totalPages === 0 || isStarting} loading={isStarting} onclick={startImport}>
          {$t('kb.sources.add.import', { count: totalPages })}
        </Button>
      </Dialog.Footer>
    {/if}
  </Dialog.Content>
</Dialog.Root>
