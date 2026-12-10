<script lang="ts">
  import FileTextIcon from '@lucide/svelte/icons/file-text';
  import PlusIcon from '@lucide/svelte/icons/plus';
  import { Button } from '@cio/ui/base/button';
  import { cn } from '@cio/ui/tools';
  import { t } from '$lib/utils/functions/translations';
  import { displayKbPageTitle } from '../utils/kb-page-list-utils';

  export type KbPageSubpage = {
    id: string;
    title: string;
    sortOrder?: number;
    updatedAt?: string;
  };

  interface Props {
    kbPageId: string;
    children?: KbPageSubpage[];
    canWrite?: boolean;
    kbPageHref: (childId: string) => string;
    onCreateChild?: () => void | Promise<void>;
    class?: string;
  }

  let { children = [], canWrite = false, kbPageHref, onCreateChild, class: className = '' }: Props = $props();

  const sortedChildren = $derived(
    [...children].sort(
      (left, right) =>
        (left.sortOrder ?? 0) - (right.sortOrder ?? 0) ||
        new Date(right.updatedAt ?? 0).getTime() - new Date(left.updatedAt ?? 0).getTime()
    )
  );
</script>

{#if canWrite || sortedChildren.length > 0}
  <section class={cn('mt-10 flex flex-col gap-0.5', className)}>
    {#if sortedChildren.length > 0}
      <h2 class="ui:text-muted-foreground mb-1 text-xs font-medium">{$t('kb.subpages.heading')}</h2>
    {/if}

    {#each sortedChildren as child (child.id)}
      <a
        href={kbPageHref(child.id)}
        class="ui:hover:bg-muted/60 -mx-2 flex items-center gap-2 rounded-md px-2 py-1.5 text-sm transition-colors"
      >
        <FileTextIcon size={15} class="ui:text-muted-foreground shrink-0" />
        <span class="truncate">{displayKbPageTitle(child.title)}</span>
      </a>
    {/each}

    {#if canWrite}
      <Button
        variant="ghost"
        size="sm"
        class="ui:text-muted-foreground -ml-2 w-fit justify-start"
        onclick={() => onCreateChild?.()}
      >
        <PlusIcon size={14} />
        {$t('kb.subpages.new')}
      </Button>
    {/if}
  </section>
{/if}
