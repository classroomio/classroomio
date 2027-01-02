<script lang="ts">
  import ImageIcon from '@lucide/svelte/icons/image';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { UserAvatar } from '@cio/ui/custom/user-avatar';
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
    ownerName?: string | null;
    coverImageUrl?: string | null;
    canWrite?: boolean;
    /** Whether the page is in Edit mode; title, icon and cover are read-only while reading. */
    editing?: boolean;
    isSavingCover?: boolean;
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
    ownerName = null,
    coverImageUrl = null,
    canWrite = false,
    editing = true,
    isSavingCover = false,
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

  const canEdit = $derived(canWrite && editing);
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
    if (!titleRef || !canEdit || title || kbPageId === focusedKbPageId) return;

    focusedKbPageId = kbPageId;
    titleRef.focus();
  });
</script>

<article class={cn('flex min-h-full w-full flex-col', className)}>
  <div class="group/cover relative w-full shrink-0">
    <div class="ui:bg-muted h-36 w-full">
      {#key coverImageUrl ?? defaultCover.id}
        <img
          src={coverImageUrl ?? kbPageCoverUrl(defaultCover.id)}
          alt=""
          class="kb-page-cover h-36 w-full object-cover"
          onload={(event) => event.currentTarget.classList.add('is-loaded')}
        />
      {/key}
    </div>

    {#if canEdit}
      <div
        class="absolute right-4 bottom-2.5 flex items-center gap-1.5 opacity-0 transition-opacity group-hover/cover:opacity-100 focus-within:opacity-100"
      >
        <Button
          type="button"
          variant="overlay"
          size="sm"
          class="h-7"
          loading={isSavingCover}
          onclick={() => (showCoverPicker = true)}
        >
          <ImageIcon size={14} />
          {coverImageUrl ? $t('kb.page.change_cover') : $t('kb.page.add_cover')}
        </Button>
        {#if coverImageUrl}
          <Button
            type="button"
            variant="overlay"
            size="sm"
            class="h-7"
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

  <div class="mx-auto flex w-full max-w-[760px] flex-1 flex-col px-6 pb-40 md:px-[72px]">
    <div class="relative z-10 -mt-8 mb-2 w-fit">
      {#if canEdit}
        <KbPageEmojiPicker selected={icon} onSelect={(next) => onIconChange?.(next)}>
          <span
            class="ui:hover:bg-muted -ml-1 flex size-14 items-center justify-center rounded-lg text-[44px] leading-none transition-colors"
          >
            {displayIcon}
          </span>
        </KbPageEmojiPicker>
      {:else}
        <span class="block text-[44px] leading-none">{displayIcon}</span>
      {/if}
    </div>

    <textarea
      bind:this={titleRef}
      use:resizeTitle
      value={title}
      readonly={!canEdit}
      rows={1}
      data-testid="kb-page-title"
      class="ui:placeholder:text-muted-foreground/45 mb-2.5 w-full resize-none border-0 bg-transparent p-0 text-[32px] leading-[1.2] font-bold tracking-tight shadow-none outline-none focus:ring-0"
      placeholder={$t('kb.org.new_page_title')}
      oninput={onTitleInput}
      onkeydown={onTitleKeydown}
    ></textarea>

    {#if properties}
      <div class="mb-7">{@render properties()}</div>
    {:else}
      <div class="ui:text-muted-foreground -mx-1.5 mb-7 flex flex-wrap items-center gap-0.5 text-[13px]">
        <span class="flex h-[26px] items-center gap-1.5 px-1.5">
          <UserAvatar class="size-[18px]" />
          {#if ownerName}
            <span>{ownerName}</span>
          {/if}
        </span>
        <span class="flex h-[26px] items-center px-1.5">{visibilityLabel}</span>
        {@render meta?.()}
      </div>
    {/if}

    <div class="flex min-h-0 flex-1 flex-col">
      {@render children?.()}
    </div>
  </div>
</article>

{#if canEdit}
  <KbPageCoverPicker
    bind:open={showCoverPicker}
    currentUrl={coverImageUrl}
    onSelect={(url) => onCoverSelected?.(url)}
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
