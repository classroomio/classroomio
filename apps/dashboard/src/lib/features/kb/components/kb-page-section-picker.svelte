<script lang="ts">
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import HashIcon from '@lucide/svelte/icons/hash';
  import * as Command from '@cio/ui/base/command';
  import * as Popover from '@cio/ui/base/popover';
  import { Spinner } from '@cio/ui/base/spinner';
  import type { TKbHeadingAnchor } from '@cio/utils/functions/kb-heading-anchors';
  import { t } from '$lib/utils/functions/translations';
  import { kbPageBlockApi } from '../api';
  import { toKbSectionLinkTarget, type KbPageSectionPickRequest } from '../utils/kb-section-link-utils';

  type Props = {
    request: KbPageSectionPickRequest | null;
    onClose: () => void;
  };

  let { request, onClose }: Props = $props();

  let headings = $state<TKbHeadingAnchor[]>([]);
  let isLoading = $state(false);

  const customAnchor = $derived.by(() => {
    if (!request) return null;

    const { editor, position } = request;
    const coords = editor.view.coordsAtPos(Math.min(position, editor.state.doc.content.size));

    return { getBoundingClientRect: () => new DOMRect(coords.left, coords.top, 0, coords.bottom - coords.top) };
  });

  $effect(() => {
    const current = request;
    headings = [];
    if (!current) return;

    isLoading = true;
    void kbPageBlockApi.listHeadings({ kbPageId: current.target.id }).then((loaded) => {
      if (request !== current) return;

      headings = loaded;
      isLoading = false;
    });
  });

  function insert(heading: TKbHeadingAnchor | null) {
    if (!request) return;

    const { editor, target, position } = request;
    const link = heading ? toKbSectionLinkTarget(target, heading) : target;
    const at = Math.min(position, editor.state.doc.content.size);
    onClose();
    editor.chain().focus().setTextSelection(at).insertKbPageLink(link).run();
  }

  function handleOpenChange(open: boolean) {
    if (open || !request) return;

    const { editor, position } = request;
    onClose();
    editor.chain().focus().setTextSelection(Math.min(position, editor.state.doc.content.size)).run();
  }
</script>

<Popover.Root open={Boolean(request)} onOpenChange={handleOpenChange}>
  <Popover.Content
    align="start"
    side="bottom"
    {customAnchor}
    class="w-80 p-0"
    onCloseAutoFocus={(event) => event.preventDefault()}
    data-testid="kb-section-picker"
  >
    <Command.Root>
      <Command.Input placeholder={$t('kb.section_picker.placeholder')} />
      <Command.List class="max-h-72 overflow-y-auto p-1">
        {#if isLoading}
          <div class="flex justify-center py-4"><Spinner /></div>
        {:else}
          <Command.Empty>{$t('kb.section_picker.empty')}</Command.Empty>
          <Command.Item value={`page ${request?.target.title ?? ''}`} onSelect={() => insert(null)}>
            <FileTextIcon size={14} />
            <span class="truncate">{$t('kb.section_picker.whole_page', { title: request?.target.title ?? '' })}</span>
          </Command.Item>
          {#if headings.length > 0}
            <Command.Group heading={$t('kb.section_picker.sections')}>
              {#each headings as heading (heading.anchor)}
                <Command.Item value={`${heading.anchor} ${heading.title}`} onSelect={() => insert(heading)}>
                  <span
                    class="flex min-w-0 items-center gap-2"
                    style:padding-left="{Math.max(0, heading.level - 2) * 12}px"
                  >
                    <HashIcon size={14} />
                    <span class="truncate">{heading.title}</span>
                  </span>
                </Command.Item>
              {/each}
            </Command.Group>
          {/if}
        {/if}
      </Command.List>
    </Command.Root>
  </Popover.Content>
</Popover.Root>
