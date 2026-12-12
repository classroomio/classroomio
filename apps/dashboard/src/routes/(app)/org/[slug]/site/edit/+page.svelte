<script lang="ts">
  import { onDestroy, untrack } from 'svelte';
  import { beforeNavigate, goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { Button } from '@cio/ui/base/button';
  import { Skeleton } from '@cio/ui/base/skeleton';
  import LoaderIcon from '@lucide/svelte/icons/loader';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import SiteAssistantPanel from '$features/site/components/assistant/site-assistant-panel.svelte';
  import Canvas from '$features/site/components/canvas/canvas.svelte';
  import EditorBanners from '$features/site/components/editor/editor-banners.svelte';
  import TopBar from '$features/site/components/editor/top-bar.svelte';
  import Inspector from '$features/site/components/inspector/inspector.svelte';
  import LeftRail from '$features/site/components/rail/left-rail.svelte';
  import { setSiteEditorContext } from '$features/site/editor/editor-context';
  import { SiteEditorSession } from '$features/site/editor/editor-session.svelte';
  import { isSiteBuilderEnabled } from '$features/site/utils/feature-flag';
  import { handleEditorShortcut } from '$features/site/utils/editor-shortcuts';

  const session = new SiteEditorSession();

  setSiteEditorContext(session);

  let loadedKey = '';

  const requestedPageId = $derived(page.url.searchParams.get('page'));

  $effect(() => {
    const organizationId = $currentOrg.id;
    const pageId = requestedPageId;
    const loadKey = `${organizationId}:${pageId ?? ''}`;

    const isMemberOrg = Boolean($currentOrg.roleId);

    if (!organizationId || !isMemberOrg || $currentOrg.siteName !== page.params.slug || loadKey === loadedKey) return;

    if (!isSiteBuilderEnabled($currentOrg, page.url)) {
      void goto(resolve(`${$currentOrgPath}/landingpage`, {}));

      return;
    }

    loadedKey = loadKey;
    untrack(() => void session.load(pageId));
  });

  beforeNavigate(async () => {
    await session.store?.flush();
    await session.flushSiteSettings();
  });

  function handleKeydown(event: KeyboardEvent) {
    if (!session.store || session.isAssistantWorking) return;

    if (handleEditorShortcut(event, session.store)) event.preventDefault();
  }

  function handleBeforeUnload(event: BeforeUnloadEvent) {
    const hasPendingChanges =
      session.store?.hasUnsavedChanges ||
      session.themeStatus === 'saving' ||
      session.chromeStatus === 'saving' ||
      session.isAssistantWorking;

    if (hasPendingChanges) event.preventDefault();
  }

  function handleReload() {
    loadedKey = '';
    void session.load(requestedPageId);
  }

  onDestroy(() => session.dispose());
</script>

<svelte:head>
  <title>{$t('site.editor.title')} - ClassroomIO</title>
</svelte:head>

<svelte:window onkeydown={handleKeydown} onbeforeunload={handleBeforeUnload} />

<div
  class="ui:bg-background ui:z-app-bar-elevated fixed inset-0 flex h-screen w-screen flex-col"
  data-testid="site-editor"
>
  {#if session.loadError}
    <div class="flex flex-1 flex-col items-center justify-center gap-3 p-6 text-center">
      <p class="text-lg font-semibold">{$t('site.editor.load_error.title')}</p>
      <p class="ui:text-muted-foreground max-w-md text-sm">{session.loadError}</p>
      <Button variant="outline" size="sm" onclick={handleReload}>{$t('site.editor.load_error.retry')}</Button>
    </div>
  {:else if session.isLoading || !session.store}
    <div class="flex h-14 items-center gap-3 border-b px-3">
      <Skeleton class="size-9 rounded-md" />
      <Skeleton class="h-8 w-40 rounded-md" />
    </div>
    <div class="flex min-h-0 flex-1">
      <Skeleton class="h-full w-72 rounded-none" />
      <Skeleton class="m-6 h-[calc(100%-3rem)] flex-1 rounded-xl" />
      <Skeleton class="h-full w-80 rounded-none" />
    </div>
  {:else}
    <TopBar />
    <EditorBanners />
    <div class="flex min-h-0 flex-1">
      <div
        class="relative flex min-w-0 flex-1"
        inert={session.isAssistantWorking}
        aria-busy={session.isAssistantWorking}
        data-testid="site-editor-workspace"
      >
        <LeftRail />
        <main class="min-w-0 flex-1">
          <Canvas />
        </main>
        {#if !session.isAssistantOpen}
          <Inspector />
        {/if}
        {#if session.isAssistantWorking}
          <div class="ui:bg-background/40 pointer-events-none absolute inset-0 flex items-start justify-center pt-6">
            <p class="ui:bg-background flex items-center gap-2 rounded-full border px-3 py-1.5 text-xs shadow-sm">
              <LoaderIcon size={14} class="animate-spin" />
              {$t('site.assistant.working')}
            </p>
          </div>
        {/if}
      </div>
      <div class={session.isAssistantOpen ? 'contents' : 'hidden'}>
        <SiteAssistantPanel />
      </div>
    </div>
  {/if}
</div>
