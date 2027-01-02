<script lang="ts">
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { kbPageCommentsBridge } from '../utils/kb-page-comments-bridge.svelte';
  import { kbPageCommentsApi } from '../api';
  import KbPageCommentsPanel from './kb-page-comments-panel.svelte';

  interface Props {
    class?: string;
  }

  let { class: className = '' }: Props = $props();

  const bridge = kbPageCommentsBridge;
</script>

<aside
  class={cn(
    'border-border ui:bg-background/95 sticky top-0 flex h-[calc(100dvh-4rem)] w-72 shrink-0 flex-col border-l backdrop-blur-sm',
    className
  )}
>
  <header class="border-border shrink-0 border-b px-4 py-3">
    <p class="text-sm font-semibold">{$t('kb.comments.heading')}</p>
    <p class="ui:text-muted-foreground text-xs">
      {$t('kb.comments.count', { count: kbPageCommentsApi.threads.length })}
    </p>
  </header>

  {#if bridge.kbPageId}
    <div class="min-h-0 flex-1 overflow-hidden">
      <KbPageCommentsPanel
        kbPageId={bridge.kbPageId}
        canComment={bridge.canComment}
        currentUserId={bridge.currentUserId}
        mentionItems={bridge.mentionItems}
        bind:pendingComposer={bridge.pendingComposer}
        activeThreadId={bridge.activeThreadId}
        onSelectThread={(threadId) => {
          bridge.activeThreadId = threadId;
          bridge.handlers.onSelectThread?.(threadId);
        }}
        onRequestScroll={(thread) => bridge.handlers.onRequestScroll?.(thread)}
        onSubmitPending={() => bridge.handlers.onSubmitPending?.()}
        onCancelPending={() => bridge.handlers.onCancelPending?.()}
        onResolveThread={(thread) => bridge.handlers.onResolveThread?.(thread)}
        onReopenThread={(thread) => bridge.handlers.onReopenThread?.(thread)}
        embedded
      />
    </div>
  {/if}
</aside>
