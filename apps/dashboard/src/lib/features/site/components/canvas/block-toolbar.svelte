<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import ArrowDownIcon from '@lucide/svelte/icons/arrow-down';
  import ArrowUpIcon from '@lucide/svelte/icons/arrow-up';
  import CopyIcon from '@lucide/svelte/icons/copy';
  import EyeOffIcon from '@lucide/svelte/icons/eye-off';
  import GripVerticalIcon from '@lucide/svelte/icons/grip-vertical';
  import SquareDashedMousePointerIcon from '@lucide/svelte/icons/square-dashed-mouse-pointer';
  import Trash2Icon from '@lucide/svelte/icons/trash-2';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { SITE_DOCUMENT_MIME } from '../../utils/constants';
  import type { NodeLocation } from '../../utils/types';

  interface Props {
    location: NodeLocation;
    ondragstart: (nodeId: string) => void;
    ondragend: () => void;
  }

  let { location, ondragstart, ondragend }: Props = $props();

  const session = getSiteEditorContext();
  const store = $derived(session.store!);
  const id = $derived(location.node.id);
  const isColumn = $derived(location.kind === 'column');
  const isHiddenHere = $derived(Boolean(location.node.hidden?.[store.breakpoint]));

  function handleDragStart(event: DragEvent) {
    if (!event.dataTransfer) return;

    event.dataTransfer.setData(SITE_DOCUMENT_MIME.node, id);
    event.dataTransfer.effectAllowed = 'move';
    ondragstart(id);
  }
</script>

<div
  class="ui:bg-background ui:border-border flex items-center gap-0.5 rounded-md border p-0.5 shadow-md"
  role="toolbar"
  aria-label={$t('site.canvas.toolbar.label')}
>
  {#if !isColumn}
    <span
      class="ui:text-muted-foreground flex size-8 cursor-grab items-center justify-center"
      draggable="true"
      role="button"
      tabindex="-1"
      aria-label={$t('site.canvas.toolbar.drag')}
      title={$t('site.canvas.toolbar.drag')}
      ondragstart={handleDragStart}
      ondragend={() => ondragend()}
    >
      <GripVerticalIcon class="size-4" />
    </span>
    <Button
      variant="secondary"
      size="icon-sm"
      aria-label={$t('site.canvas.toolbar.move_up')}
      title={$t('site.canvas.toolbar.move_up')}
      onclick={() => store.moveBy(id, -1)}
    >
      <ArrowUpIcon />
    </Button>
    <Button
      variant="secondary"
      size="icon-sm"
      aria-label={$t('site.canvas.toolbar.move_down')}
      title={$t('site.canvas.toolbar.move_down')}
      onclick={() => store.moveBy(id, 1)}
    >
      <ArrowDownIcon />
    </Button>
    <Button
      variant="secondary"
      size="icon-sm"
      aria-label={$t('site.canvas.toolbar.duplicate')}
      title={$t('site.canvas.toolbar.duplicate')}
      onclick={() => store.duplicateNodeById(id)}
    >
      <CopyIcon />
    </Button>
  {/if}
  <Button
    variant="secondary"
    size="icon-sm"
    aria-label={$t('site.canvas.toolbar.select_parent')}
    title={$t('site.canvas.toolbar.select_parent')}
    onclick={() => store.selectParent()}
  >
    <SquareDashedMousePointerIcon />
  </Button>
  <Button
    variant="secondary"
    size="icon-sm"
    aria-label={$t('site.canvas.toolbar.hide_on_device')}
    aria-pressed={isHiddenHere}
    title={$t('site.canvas.toolbar.hide_on_device')}
    onclick={() => store.setHidden(id, !isHiddenHere)}
  >
    <EyeOffIcon />
  </Button>
  <Button
    variant="secondary"
    size="icon-sm"
    aria-label={$t('site.canvas.toolbar.delete')}
    title={$t('site.canvas.toolbar.delete')}
    onclick={() => store.deleteNodeById(id)}
  >
    <Trash2Icon />
  </Button>
</div>
