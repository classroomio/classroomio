<script lang="ts">
  import { onMount } from 'svelte';
  import * as Popover from '@cio/ui/base/popover';
  import { Button } from '@cio/ui/base/button';
  import { Input } from '@cio/ui/base/input';
  import BoldIcon from '@lucide/svelte/icons/bold';
  import ItalicIcon from '@lucide/svelte/icons/italic';
  import LinkIcon from '@lucide/svelte/icons/link';
  import ListIcon from '@lucide/svelte/icons/list';
  import ListOrderedIcon from '@lucide/svelte/icons/list-ordered';
  import { isAllowedHref } from '@cio/utils/validation/shared';

  import { t } from '$lib/utils/functions/translations';
  import { sanitizeRichTextHtml } from '../inspector-utils';

  interface Props {
    value: string;
    onchange: (html: string) => void;
  }

  let { value, onchange }: Props = $props();

  let editor = $state<HTMLDivElement | null>(null);
  let isLinkOpen = $state(false);
  let linkUrl = $state('');
  let savedRange: Range | null = null;

  const isLinkValid = $derived(isAllowedHref(linkUrl));

  $effect(() => {
    const html = value;

    if (!editor || sanitizeRichTextHtml(editor.innerHTML) === html) return;

    editor.innerHTML = html || '<p><br></p>';
  });

  onMount(() => {
    document.execCommand('defaultParagraphSeparator', false, 'p');
  });

  function emitChange() {
    if (!editor) return;

    onchange(sanitizeRichTextHtml(editor.innerHTML));
  }

  function runCommand(command: string, argument?: string) {
    editor?.focus();
    document.execCommand(command, false, argument);
    emitChange();
  }

  function rememberSelection() {
    const selection = window.getSelection();

    savedRange =
      selection && selection.rangeCount > 0 && editor?.contains(selection.anchorNode) ? selection.getRangeAt(0) : null;
  }

  function handleLinkOpenChange(nextOpen: boolean) {
    isLinkOpen = nextOpen;

    if (!nextOpen) return;

    linkUrl = '';
  }

  function applyLink() {
    if (!isLinkValid) return;

    editor?.focus();

    const selection = window.getSelection();

    if (savedRange && selection) {
      selection.removeAllRanges();
      selection.addRange(savedRange);
    }

    document.execCommand('createLink', false, linkUrl.trim());
    emitChange();
    isLinkOpen = false;
  }
</script>

<div class="flex flex-col gap-2">
  <div class="flex items-center gap-1" role="toolbar" aria-label={$t('site.inspector.rich_text.toolbar')}>
    <Button
      variant="secondary"
      size="icon-xs"
      aria-label={$t('site.inspector.rich_text.bold')}
      title={$t('site.inspector.rich_text.bold')}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => runCommand('bold')}
    >
      <BoldIcon />
    </Button>
    <Button
      variant="secondary"
      size="icon-xs"
      aria-label={$t('site.inspector.rich_text.italic')}
      title={$t('site.inspector.rich_text.italic')}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => runCommand('italic')}
    >
      <ItalicIcon />
    </Button>
    <Button
      variant="secondary"
      size="icon-xs"
      aria-label={$t('site.inspector.rich_text.bulleted_list')}
      title={$t('site.inspector.rich_text.bulleted_list')}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => runCommand('insertUnorderedList')}
    >
      <ListIcon />
    </Button>
    <Button
      variant="secondary"
      size="icon-xs"
      aria-label={$t('site.inspector.rich_text.numbered_list')}
      title={$t('site.inspector.rich_text.numbered_list')}
      onmousedown={(event) => event.preventDefault()}
      onclick={() => runCommand('insertOrderedList')}
    >
      <ListOrderedIcon />
    </Button>

    <Popover.Root open={isLinkOpen} onOpenChange={handleLinkOpenChange}>
      <Popover.Trigger>
        {#snippet child({ props })}
          <Button
            {...props}
            variant="secondary"
            size="icon-xs"
            aria-label={$t('site.inspector.rich_text.link')}
            title={$t('site.inspector.rich_text.link')}
            onmousedown={rememberSelection}
          >
            <LinkIcon />
          </Button>
        {/snippet}
      </Popover.Trigger>
      <Popover.Content class="w-64">
        <div class="flex flex-col gap-2">
          <Input
            value={linkUrl}
            placeholder="https://"
            aria-label={$t('site.inspector.rich_text.link_url')}
            aria-invalid={linkUrl && !isLinkValid ? 'true' : undefined}
            oninput={(event) => (linkUrl = event.currentTarget.value)}
          />
          <div class="flex justify-end gap-2">
            <Button variant="outline" size="sm" onclick={() => runCommand('unlink')}>
              {$t('site.inspector.rich_text.unlink')}
            </Button>
            <Button size="sm" disabled={!isLinkValid} onclick={applyLink}>
              {$t('site.inspector.rich_text.apply_link')}
            </Button>
          </div>
        </div>
      </Popover.Content>
    </Popover.Root>
  </div>

  <div
    bind:this={editor}
    role="textbox"
    aria-multiline="true"
    tabindex="0"
    contenteditable="true"
    class="ui:border-input ui:focus-visible:border-ring ui:focus-visible:ring-ring/50 min-h-24 rounded-md border px-3 py-2 text-sm outline-none focus-visible:ring-[3px] [&_a]:underline [&_ol]:list-decimal [&_ol]:ps-5 [&_p]:my-1 [&_ul]:list-disc [&_ul]:ps-5"
    oninput={emitChange}
  ></div>
</div>
