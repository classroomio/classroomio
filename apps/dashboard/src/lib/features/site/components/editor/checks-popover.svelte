<script lang="ts">
  import { Button } from '@cio/ui/base/button';
  import * as Popover from '@cio/ui/base/popover';
  import CircleAlertIcon from '@lucide/svelte/icons/circle-alert';
  import TriangleAlertIcon from '@lucide/svelte/icons/triangle-alert';
  import CircleCheckIcon from '@lucide/svelte/icons/circle-check';
  import { t } from '$lib/utils/functions/translations';
  import { siteApi } from '../../api/site.svelte';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import type { SiteCheck } from '../../utils/types';

  const session = getSiteEditorContext();

  let open = $state(false);

  const checks = $derived(siteApi.checks);
  const total = $derived((checks?.errors.length ?? 0) + (checks?.warnings.length ?? 0));

  function describe(check: SiteCheck): string {
    const message = t.get(`site.checks.code.${check.code}`);

    return check.detail ? `${message} (${check.detail})` : message;
  }

  function pageTitle(pageId: string | null): string {
    return session.pages.find((summary) => summary.id === pageId)?.title ?? '';
  }

  async function handleOpenChange(isOpen: boolean) {
    open = isOpen;

    if (isOpen) {
      await session.store?.flush();
      await session.flushSiteSettings();
      await siteApi.loadChecks();
    }
  }
</script>

<Popover.Root {open} onOpenChange={handleOpenChange}>
  <Popover.Trigger>
    {#snippet child({ props })}
      <Button {...props} variant="outline" size="sm" data-testid="site-checks-trigger">
        <TriangleAlertIcon />
        {$t('site.editor.checks.label')}
        {#if total > 0}
          <span
            class="ui:bg-destructive ui:text-white inline-flex min-w-5 items-center justify-center rounded-full px-1 text-xs"
          >
            {total}
          </span>
        {/if}
      </Button>
    {/snippet}
  </Popover.Trigger>
  <Popover.Content align="end" class="w-96 p-0">
    <div class="border-b p-3">
      <p class="text-sm font-semibold">{$t('site.editor.checks.title')}</p>
      <p class="ui:text-muted-foreground text-xs">{$t('site.editor.checks.description')}</p>
    </div>
    <div class="max-h-80 overflow-y-auto p-2">
      {#if !checks}
        <p class="ui:text-muted-foreground p-3 text-sm">{$t('site.editor.checks.loading')}</p>
      {:else if total === 0}
        <div class="flex items-center gap-2 p-3 text-sm">
          <CircleCheckIcon class="size-4 text-green-600" />
          {$t('site.editor.checks.all_clear')}
        </div>
      {:else}
        <ul class="flex flex-col gap-1">
          {#each checks.errors as check, index (`error-${index}`)}
            <li class="flex items-start gap-2 rounded-md p-2 text-sm">
              <CircleAlertIcon class="ui:text-destructive mt-0.5 size-4 shrink-0" />
              <div class="flex min-w-0 flex-1 flex-col">
                <span>{describe(check)}</span>
                {#if check.pageId}
                  <button
                    type="button"
                    class="ui:text-primary w-fit text-xs underline"
                    onclick={() => check.pageId && session.openPage(check.pageId)}
                  >
                    {pageTitle(check.pageId)}
                  </button>
                {/if}
              </div>
            </li>
          {/each}
          {#each checks.warnings as check, index (`warning-${index}`)}
            <li class="flex items-start gap-2 rounded-md p-2 text-sm">
              <TriangleAlertIcon class="mt-0.5 size-4 shrink-0 text-amber-500" />
              <div class="flex min-w-0 flex-1 flex-col">
                <span>{describe(check)}</span>
                {#if check.pageId}
                  <button
                    type="button"
                    class="ui:text-primary w-fit text-xs underline"
                    onclick={() => check.pageId && session.openPage(check.pageId)}
                  >
                    {pageTitle(check.pageId)}
                  </button>
                {/if}
              </div>
            </li>
          {/each}
        </ul>
      {/if}
    </div>
  </Popover.Content>
</Popover.Root>
