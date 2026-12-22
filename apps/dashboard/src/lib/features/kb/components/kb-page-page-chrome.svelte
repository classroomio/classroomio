<script lang="ts">
  import ImageIcon from '@lucide/svelte/icons/image';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { cn } from '@cio/ui/tools';
  import { Button } from '@cio/ui/base/button';
  import { t } from '$lib/utils/functions/translations';
  import type { KbPageShareVisibility } from '../utils/types';
  import type { Snippet } from 'svelte';
  import KbPageCoverPicker from './kb-page-cover-picker.svelte';
  import KbPageEmojiPicker from './kb-page-emoji-picker.svelte';
  import { pickDefaultKbPageCover, kbPageCoverUrl } from '../utils/kb-page-covers';
  import { pickDefaultKbPageEmoji } from '../utils/kb-page-emoji';

  interface Props {
    title?: string;
    kbPageId?: string;
    icon?: string | null;
    visibility?: KbPageShareVisibility;
    updatedAt?: string | null;
    coverImageUrl?: string | null;
    canWrite?: boolean;
    isSavingCover?: boolean;
    actions?: Snippet;
    meta?: Snippet;
    properties?: Snippet;
    children?: Snippet;
    onTitleInput?: (event: Event) => void;
    onTitleKeydown?: (event: KeyboardEvent) => void;
    onCoverSelected?: (url: string) => void | Promise<void>;
    onIconChange?: (icon: string | null) => void | Promise<void>;
    onCoverRemoved?: () => void | Promise<void>;
    class?: string;
  }

  let {
    title = '',
    kbPageId = '',
    icon = null,
    visibility = 'private',
    updatedAt = null,
    coverImageUrl = null,
    canWrite = false,
    isSavingCover = false,
    actions,
    meta,
    properties,
    children,
    onTitleInput,
    onTitleKeydown,
    onCoverSelected,
    onIconChange,
    onCoverRemoved,
    class: className = ''
  }: Props = $props();

  let titleRef = $state<HTMLTextAreaElement | null>(null);
  let showCoverPicker = $state(false);

  const visibilityLabel = $derived(
    visibility === 'team'
      ? t.get('kb.page.visibility_team')
      : canWrite
        ? t.get('kb.page.visibility_private')
        : t.get('kb.page.visibility_shared_with_you')
  );

  const defaultCover = $derived(pickDefaultKbPageCover(kbPageId));
  const displayIcon = $derived(icon ?? pickDefaultKbPageEmoji(kbPageId));

  function resizeTitle(node: HTMLTextAreaElement) {
    const resize = () => {
      node.style.height = '0px';
      node.style.height = `${node.scrollHeight}px`;
    };

    resize();
    node.addEventListener('input', resize);

    return {
      destroy() {
        node.removeEventListener('input', resize);
      }
    };
  }

  $effect(() => {
    title;
    titleRef?.dispatchEvent(new Event('input'));
  });

  let focusedKbPageId = '';

  $effect(() => {
    if (!titleRef || !canWrite || title || kbPageId === focusedKbPageId) return;

    focusedKbPageId = kbPageId;
    titleRef.focus();
  });
</script>

<article class={cn('flex min-h-full w-full flex-col', className)}>
  <div class="group/cover relative w-full shrink-0">
    <div class="ui:bg-muted h-48 w-full">
      {#key coverImageUrl ?? defaultCover.id}
        <img
          src={coverImageUrl ?? kbPageCoverUrl(defaultCover.id)}
          alt=""
          class="kb-page-cover h-48 w-full object-cover"
          onload={(event) => event.currentTarget.classList.add('is-loaded')}
        />
      {/key}
    </div>

    {#if actions}
      <div
        class="[&_button]:bg-background/70 absolute top-3 right-4 z-20 flex items-center gap-1.5 [&_button]:backdrop-blur-sm"
      >
        {@render actions()}
      </div>
    {/if}

    {#if canWrite}
      <div
        class="absolute right-4 bottom-3 flex items-center gap-2 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100"
      >
        <Button
          type="button"
          variant="secondary"
          size="sm"
          class="bg-background/90 backdrop-blur-sm"
          loading={isSavingCover}
          onclick={() => (showCoverPicker = true)}
        >
          <ImageIcon size={14} />
          {coverImageUrl ? $t('kb.page.change_cover') : $t('kb.page.add_cover')}
        </Button>
        {#if coverImageUrl}
          <Button
            type="button"
            variant="secondary"
            size="sm"
            class="bg-background/90 backdrop-blur-sm"
            loading={isSavingCover}
            onclick={() => onCoverRemoved?.()}
          >
            <Trash2Icon size={14} />
            {$t('kb.page.remove_cover')}
          </Button>
        {/if}
      </div>
    {/if}
  </div>

  <div class="mx-auto flex w-full max-w-3xl flex-1 flex-col px-6 pb-24 md:px-10">
    <div class="relative z-10 -mt-10 mb-2 w-fit">
      {#if canWrite}
        <KbPageEmojiPicker selected={icon} onSelect={(next) => onIconChange?.(next)}>
          <span
            class="ui:hover:bg-muted -ml-1 flex size-[4.5rem] items-center justify-center rounded-xl text-6xl leading-none transition-colors"
          >
            {displayIcon}
          </span>
        </KbPageEmojiPicker>
      {:else}
        <span class="block text-6xl leading-none">{displayIcon}</span>
      {/if}
    </div>

    <textarea
      bind:this={titleRef}
      use:resizeTitle
      value={title}
      readonly={!canWrite}
      rows={1}
      class="placeholder:ui:text-muted-foreground/45 w-full resize-none border-0 bg-transparent p-0 text-3xl leading-[1.2] font-semibold tracking-tight shadow-none outline-none focus:ring-0"
      placeholder={$t('kb.org.new_page_title')}
      oninput={onTitleInput}
      onkeydown={onTitleKeydown}
    ></textarea>

    {#if properties}
      <div class="mt-2">{@render properties()}</div>
    {:else}
      <p class="ui:text-muted-foreground mt-3 flex items-center gap-2 text-xs">
        <UserAvatar class="size-4" />
        {#if updatedAt}
          <span>{$t('kb.page.updated_ago', { time: calDateDiff(updatedAt) })}</span>
          <span aria-hidden="true">·</span>
        {/if}
        <span>{visibilityLabel}</span>
      </p>
    {/if}

    {#if meta}
      <div class="mt-4 flex flex-col gap-3">
        {@render meta()}
      </div>
    {/if}

    <div class="mt-8 flex min-h-0 flex-1 flex-col">
      {@render children?.()}
    </div>
  </div>
</article>

{#if canWrite}
  <KbPageCoverPicker
    bind:open={showCoverPicker}
    currentUrl={coverImageUrl}
    onSelect={(url) => onCoverSelected?.(url)}
    onRemove={() => onCoverRemoved?.()}
  />
{/if}

<style>
  .kb-page-cover {
    opacity: 0;
    transition: opacity 150ms ease-out;
  }

  .kb-page-cover:global(.is-loaded) {
    opacity: 1;
  }
</style>
