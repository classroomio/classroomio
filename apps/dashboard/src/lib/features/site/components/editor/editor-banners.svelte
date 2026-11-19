<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import { t } from '$lib/utils/functions/translations';
  import { getSiteEditorContext } from '../../editor/editor-context';

  const session = getSiteEditorContext();
  const store = $derived(session.store!);
</script>

{#if store.status === 'conflict'}
  <div
    class="ui:bg-destructive/10 ui:text-destructive flex items-center justify-between gap-3 border-b px-4 py-2 text-sm"
    role="alert"
    data-testid="site-conflict-banner"
  >
    <span class="flex items-center gap-2">
      <TriangleAlertIcon class="size-4" />
      {$t('site.editor.conflict.message')}
    </span>
    <Button size="sm" variant="outline" onclick={() => session.reloadAfterConflict()}>
      {$t('site.editor.conflict.reload')}
    </Button>
  </div>
{/if}

{#if store.status === 'offline'}
  <div
    class="flex items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900"
    role="status"
  >
    <span>{$t('site.editor.offline.message')}</span>
    <Button size="sm" variant="outline" onclick={() => store.retry()}>{$t('site.editor.offline.retry')}</Button>
  </div>
{/if}

{#if store.status === 'error' && store.errorMessage}
  <div class="ui:bg-destructive/10 ui:text-destructive border-b px-4 py-2 text-sm" role="alert">
    {$t('site.editor.error.message', { message: store.errorMessage })}
  </div>
{/if}

{#if store.localBackup}
  <div
    class="flex items-center justify-between gap-3 border-b bg-amber-50 px-4 py-2 text-sm text-amber-900"
    role="status"
  >
    <span>{$t('site.editor.backup.message')}</span>
    <span class="flex gap-2">
      <Button size="sm" variant="outline" onclick={() => store.discardLocalBackup()}>
        {$t('site.editor.backup.discard')}
      </Button>
      <Button size="sm" onclick={() => store.restoreLocalBackup()}>{$t('site.editor.backup.restore')}</Button>
    </span>
  </div>
{/if}
