<script lang="ts">
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import { Button } from '@cio/ui/base/button';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { SafeHtmlContent } from '@cio/ui/custom/safe-html-content';
  import { t } from '$lib/utils/functions/translations';
  import { snackbar } from '$features/ui/snackbar/store';
  import { cn } from '@cio/ui/tools';
  import { kbApi } from '../api';
  import type { KbPageVersionHistoryItem } from '../utils/types';
  import { buildKbVersionDiff, type KbVersionBlock, type KbVersionDiffRow } from '../utils/kb-version-diff';

  interface Props {
    kbPageId: string;
    open?: boolean;
    onClose?: () => void;
    onRestore?: (content: string) => void;
  }

  let { kbPageId, open = false, onClose, onRestore }: Props = $props();

  let versions = $state<KbPageVersionHistoryItem[]>([]);
  let selectedVersionIndex = $state(0);
  let endRange = $state(9);
  let isLoading = $state(false);
  let isRestoring = $state(false);

  const hasMoreVersions = $derived(versions.length > endRange);

  const selectedVersion = $derived(versions[selectedVersionIndex]);

  function formatTimestamp(timestamp: string | Date) {
    const date = new Date(timestamp);
    if (Number.isNaN(date.getTime())) {
      return '';
    }

    return new Intl.DateTimeFormat(undefined, {
      month: 'long',
      day: 'numeric',
      hour: 'numeric',
      minute: 'numeric'
    }).format(date);
  }

  const diffRows = $derived(
    selectedVersion?.oldContent ? buildKbVersionDiff(selectedVersion.oldContent, selectedVersion.newContent ?? '') : []
  );

  const rowClass: Record<KbVersionDiffRow['status'], string> = {
    unchanged: 'border-transparent ui:text-muted-foreground',
    added: 'border-green-600 bg-green-600/10 text-green-700 dark:text-green-400',
    removed: 'border-red-600 bg-red-600/10 text-red-700 line-through dark:text-red-400',
    changed: 'border-amber-500 bg-amber-500/10'
  };

  function blockClass(block: KbVersionBlock) {
    if (block.kind === 'heading') return block.level && block.level <= 2 ? 'text-base font-semibold' : 'font-semibold';
    if (block.kind === 'code') return 'font-mono text-xs';
    if (block.kind === 'quote') return 'italic';

    return '';
  }

  function blockMarker(block: KbVersionBlock) {
    if (block.kind === 'bulletItem' || block.kind === 'orderedItem') return '•';
    if (block.kind === 'taskItem') return '☐';
    if (block.kind === 'heading') return `H${block.level ?? ''}`;

    return '';
  }

  async function loadVersionHistory() {
    isLoading = true;
    versions = await kbApi.getVersionHistory(kbPageId, endRange);
    selectedVersionIndex = 0;
    isLoading = false;
  }

  async function restoreSelectedVersion() {
    if (!selectedVersion || selectedVersionIndex === 0) return;

    isRestoring = true;
    const restored = await kbApi.restoreVersion(kbPageId, selectedVersion.id);
    isRestoring = false;

    if (!restored) {
      snackbar.error('kb.editor.version_history.restore_error');
      return;
    }

    snackbar.success('kb.editor.version_history.restore_success');
    onRestore?.(restored.content);
    onClose?.();
  }

  function loadMoreVersions() {
    endRange += 10;
  }

  $effect(() => {
    if (!open || !kbPageId) return;

    endRange;

    void loadVersionHistory();
  });
</script>

{#if open}
  <div class="fixed inset-0 z-[120]">
    <button
      type="button"
      class="absolute inset-0 bg-black/40"
      aria-label={$t('kb.share.cancel')}
      onclick={() => onClose?.()}
    ></button>

    <aside
      class="ui:bg-background ui:border-border absolute inset-y-0 right-0 flex w-full max-w-5xl border-l shadow-xl"
    >
      <div class="ui:bg-background flex min-w-0 flex-1 flex-col overflow-hidden">
        <header class="ui:border-border flex h-16 shrink-0 items-center gap-3 border-b px-5">
          <IconButton onclick={() => onClose?.()} aria-label={$t('common.back')} tooltip={$t('common.back')}>
            <ArrowLeftIcon size={18} />
          </IconButton>

          <h2 class="text-sm font-semibold">{$t('kb.editor.version_history.title')}</h2>

          {#if selectedVersionIndex !== 0}
            <Button class="ml-auto" size="sm" loading={isRestoring} onclick={restoreSelectedVersion}>
              {$t('kb.editor.version_history.restore')}
            </Button>
          {/if}
        </header>

        <div class="min-h-0 flex-1 overflow-y-auto p-6">
          {#if isLoading}
            <div class="ui:text-muted-foreground flex h-40 items-center justify-center text-sm">
              <LoaderIcon size={18} class="mr-2 animate-spin" />
              {$t('kb.editor.version_history.loading')}
            </div>
          {:else if !selectedVersion}
            <p class="ui:text-muted-foreground py-6 text-center text-sm">{$t('kb.editor.version_history.empty')}</p>
          {:else}
            <div class="ui:bg-card ui:border-border rounded-lg border p-4">
              <p class="ui:text-muted-foreground mb-3 text-xs font-medium uppercase">
                {$t('kb.editor.version_history.preview')}
              </p>
              <div class="prose dark:prose-invert max-w-none">
                <SafeHtmlContent content={selectedVersion.newContent ?? ''} />
              </div>
            </div>

            {#if selectedVersion.oldContent}
              <div class="ui:bg-muted/30 mt-6 rounded-lg p-4">
                <p class="ui:text-muted-foreground mb-3 text-xs font-medium uppercase">
                  {$t('kb.editor.version_history.changes')}
                </p>
                <ol class="flex flex-col gap-1 text-sm leading-relaxed">
                  {#each diffRows as row, index (index)}
                    {@const marker = blockMarker(row.block)}
                    <li
                      class={cn('flex gap-2 rounded-sm border-l-2 py-1 pr-2 pl-2', rowClass[row.status])}
                      data-diff-status={row.status}
                    >
                      <span
                        class="ui:text-muted-foreground w-5 shrink-0 text-right font-mono text-[11px] leading-6 no-underline"
                      >
                        {marker}
                      </span>
                      <span class={cn('min-w-0 flex-1 whitespace-pre-wrap', blockClass(row.block))}>
                        {#if row.status === 'changed'}
                          {#each row.parts as part, partIndex (partIndex)}
                            <span
                              class={cn(
                                part.added && 'rounded-sm bg-green-600/20 text-green-700 dark:text-green-400',
                                part.removed && 'rounded-sm bg-red-600/20 text-red-700 line-through dark:text-red-400'
                              )}>{part.value}</span
                            >
                          {/each}
                        {:else}
                          {row.block.text}
                        {/if}
                      </span>
                    </li>
                  {/each}
                </ol>
              </div>
            {/if}
          {/if}
        </div>
      </div>

      <div class="ui:border-border ui:bg-muted/30 w-80 shrink-0 overflow-y-auto border-l">
        <div class="ui:border-border flex h-16 shrink-0 items-center border-b px-5">
          <h3 class="text-base font-semibold">{$t('kb.editor.version_history.versions')}</h3>
        </div>

        {#if isLoading}
          <div class="px-4 py-2">
            <LoaderIcon size={16} class="animate-spin" />
          </div>
        {:else}
          {#each versions as version, index (version.id)}
            <button
              type="button"
              onclick={() => {
                selectedVersionIndex = index;
              }}
              class="ui:hover:bg-muted flex w-full flex-col items-start px-4 py-3 text-left {index ===
              selectedVersionIndex
                ? 'ui:bg-muted'
                : ''}"
            >
              <span class="text-sm font-medium">{formatTimestamp(version.timestamp)}</span>
              {#if index === 0}
                <span class="ui:text-muted-foreground text-xs italic">
                  {$t('kb.editor.version_history.current')}
                </span>
              {/if}
            </button>
          {/each}

          {#if hasMoreVersions}
            <div class="px-4 py-3">
              <Button variant="secondary" size="sm" onclick={loadMoreVersions}>
                {$t('kb.editor.version_history.load_more')}
              </Button>
            </div>
          {/if}
        {/if}
      </div>
    </aside>
  </div>
{/if}
