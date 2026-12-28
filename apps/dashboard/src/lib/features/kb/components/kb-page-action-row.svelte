<script lang="ts">
  import CheckIcon from '@lucide/svelte/icons/check';
  import LinkIcon from '@lucide/svelte/icons/link';
  import PencilIcon from '@lucide/svelte/icons/pencil';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import MessageSquareIcon from '@lucide/svelte/icons/message-square';
  import PanelRightIcon from '@lucide/svelte/icons/panel-right';
  import ShareIcon from '@lucide/svelte/icons/share-2';
  import type { Snippet } from 'svelte';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { Button } from '@cio/ui/base/button';
  import * as Tooltip from '@cio/ui/base/tooltip';
  import * as Kbd from '@cio/ui/base/kbd';
  import { calDateDiff } from '$lib/utils/functions/date';
  import { t } from '$lib/utils/functions/translations';

  interface Props {
    updatedAt: string | null;
    editorName: string | null;
    isSaving?: boolean;
    canShare?: boolean;
    canComment?: boolean;
    commentsOpen?: boolean;
    detailsOpen?: boolean;
    shareOpen?: boolean;
    canEdit?: boolean;
    editing?: boolean;
    onToggleEdit?: () => void;
    onShare?: () => void;
    onToggleComments?: () => void;
    onCopyLink: () => void;
    onToggleDetails: () => void;
    menu?: Snippet;
    primary?: Snippet;
  }

  let {
    updatedAt,
    editorName,
    isSaving = false,
    canShare = false,
    canComment = false,
    commentsOpen = false,
    detailsOpen = false,
    shareOpen = false,
    canEdit = false,
    editing = false,
    onToggleEdit,
    onShare,
    onToggleComments,
    onCopyLink,
    onToggleDetails,
    menu,
    primary
  }: Props = $props();

  const editedLabel = $derived.by(() => {
    if (!updatedAt) return '';

    const time = calDateDiff(updatedAt);
    const firstName = editorName?.trim().split(/\s+/)[0];

    return firstName
      ? $t('kb.page_actions.edited_by', { time, name: firstName })
      : $t('kb.page_actions.edited', { time });
  });
</script>

<div class="flex h-12 shrink-0 items-center justify-end gap-1 px-3" data-testid="kb-page-action-row">
  {#if isSaving}
    <LoaderIcon size={14} class="ui:text-muted-foreground mr-1 animate-spin" />
  {/if}

  {#if editedLabel}
    <span class="ui:text-muted-foreground mr-1.5 truncate text-[13px] whitespace-nowrap">{editedLabel}</span>
  {/if}

  {#if canEdit}
    <Tooltip.Provider>
      <Tooltip.Root>
        <Tooltip.Trigger>
          {#snippet child({ props })}
            <Button
              {...props}
              variant={editing ? 'secondary' : 'outline'}
              size="sm"
              class="h-7 px-2.5 text-[13px]"
              aria-pressed={editing}
              aria-keyshortcuts={editing ? 'Escape' : 'E'}
              testId="kb-page-edit-toggle"
              onclick={onToggleEdit}
            >
              {#if editing}
                <CheckIcon size={14} />
                {$t('kb.page_actions.done')}
              {:else}
                <PencilIcon size={14} />
                {$t('kb.page_actions.edit')}
              {/if}
            </Button>
          {/snippet}
        </Tooltip.Trigger>
        <Tooltip.Content side="bottom">
          <span class="flex items-center gap-2">
            {editing ? $t('kb.palette.done_editing') : $t('kb.palette.edit_page')}
            <Kbd.Group>
              <Kbd.Root>{editing ? 'Esc' : 'E'}</Kbd.Root>
            </Kbd.Group>
          </span>
        </Tooltip.Content>
      </Tooltip.Root>
    </Tooltip.Provider>
  {/if}

  {#if canShare}
    <IconButton
      variant={shareOpen ? 'secondary' : 'outline'}
      size="icon-sm"
      aria-label={$t('kb.page_actions.share')}
      tooltip={$t('kb.page_actions.share')}
      tooltipSide="bottom"
      onclick={onShare}
    >
      <ShareIcon size={16} />
    </IconButton>
  {/if}

  {#if canComment}
    <IconButton
      variant={commentsOpen ? 'secondary' : 'outline'}
      size="icon-sm"
      aria-label={$t('kb.page_actions.comments')}
      aria-pressed={commentsOpen}
      testId="kb-page-comments-toggle"
      tooltip={$t('kb.page_actions.comments')}
      tooltipSide="bottom"
      onclick={onToggleComments}
    >
      <MessageSquareIcon size={16} />
    </IconButton>
  {/if}

  <IconButton
    variant="outline"
    size="icon-sm"
    aria-label={$t('kb.page_actions.copy_link')}
    tooltip={$t('kb.page_actions.copy_link')}
    tooltipSide="bottom"
    onclick={onCopyLink}
  >
    <LinkIcon size={16} />
  </IconButton>

  <IconButton
    variant={detailsOpen ? 'secondary' : 'outline'}
    size="icon-sm"
    aria-label={$t('kb.page_actions.details')}
    tooltip={$t('kb.page_actions.details')}
    tooltipSide="bottom"
    shortcut={[']']}
    aria-pressed={detailsOpen}
    data-testid="kb-page-details-toggle"
    onclick={onToggleDetails}
  >
    <PanelRightIcon size={16} />
  </IconButton>

  {@render menu?.()}

  {#if primary}
    <div class="ml-1 flex items-center">
      {@render primary()}
    </div>
  {/if}
</div>
