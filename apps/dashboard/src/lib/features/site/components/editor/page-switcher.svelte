<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import ChevronDownIcon from '@lucide/svelte/icons/chevron-down';
  import FileIcon from '@lucide/svelte/icons/file';
  import LockIcon from '@lucide/svelte/icons/lock';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';

  const session = getSiteEditorContext();

  const currentTitle = $derived(session.page?.title ?? '');
</script>

<DropdownMenu.Root>
  <DropdownMenu.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="outline" size="sm" data-testid="site-page-switcher">
        <FileIcon />
        <span class="max-w-40 truncate">{currentTitle}</span>
        <ChevronDownIcon />
      </Button>
    {/snippet}
  </DropdownMenu.Trigger>
  <DropdownMenu.Content align="start" class="w-64">
    <DropdownMenu.Label>{$t('site.editor.pages')}</DropdownMenu.Label>
    <DropdownMenu.Separator />
    {#each session.pages as summary (summary.id)}
      <DropdownMenu.Item onclick={() => session.openPage(summary.id)}>
        <div class="flex min-w-0 flex-1 flex-col">
          <span class="truncate">{summary.title}</span>
          <span class="ui:text-muted-foreground truncate text-xs">/{summary.slug}</span>
        </div>
        {#if summary.kind !== 'CUSTOM'}
          <LockIcon class="ui:text-muted-foreground size-3.5" />
        {/if}
      </DropdownMenu.Item>
    {/each}
    <DropdownMenu.Separator />
    <DropdownMenu.Item onclick={() => (session.railPanel = 'pages')}>
      {$t('site.editor.manage_pages')}
    </DropdownMenu.Item>
  </DropdownMenu.Content>
</DropdownMenu.Root>
