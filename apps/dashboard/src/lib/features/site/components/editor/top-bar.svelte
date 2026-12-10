<script lang="ts">
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { env } from '$env/dynamic/public';
  import { Button } from '@cio/ui/base/button';
  import * as Select from '@cio/ui/base/select';
  import * as ToggleGroup from '@cio/ui/base/toggle-group';
  import ArrowLeftIcon from '@lucide/svelte/icons/arrow-left';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import MonitorIcon from '@lucide/svelte/icons/monitor';
  import RedoIcon from '@lucide/svelte/icons/redo-2';
  import RocketIcon from '@lucide/svelte/icons/rocket';
  import SmartphoneIcon from '@lucide/svelte/icons/smartphone';
  import SparklesIcon from '@lucide/svelte/icons/sparkles';
  import TabletIcon from '@lucide/svelte/icons/tablet';
  import UndoIcon from '@lucide/svelte/icons/undo-2';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { t } from '$lib/utils/functions/translations';
  import { siteApi } from '../../api/site.svelte';
  import { getSiteEditorContext } from '../../editor/editor-context';
  import { SITE_ZOOM_STEPS } from '../../utils/constants';
  import type { SiteDevice, SiteEditorZoom } from '../../utils/types';
  import AutosaveStatus from './autosave-status.svelte';
  import ChecksPopover from './checks-popover.svelte';
  import CoursePreviewPicker from './course-preview-picker.svelte';
  import PageSwitcher from './page-switcher.svelte';
  import PublishDialog from './publish-dialog.svelte';

  const session = getSiteEditorContext();
  const store = $derived(session.store!);

  const zoomOptions: SiteEditorZoom[] = ['fit', ...SITE_ZOOM_STEPS];

  let isPublishOpen = $state(false);
  let isOpeningPreview = $state(false);

  const zoomValue = $derived(String(session.zoom));
  const status = $derived(
    session.themeStatus === 'saving' || session.chromeStatus === 'saving' ? 'saving' : store.status
  );

  async function handleClose() {
    await store.flush();
    await session.flushSiteSettings();
    await goto(resolve(`${$currentOrgPath}/site`, {}));
  }

  function handleDeviceChange(value: string) {
    if (value) store.setBreakpoint(value as SiteDevice);
  }

  function handleZoomChange(value: string) {
    session.zoom = (value === 'fit' ? 'fit' : Number(value)) as SiteEditorZoom;
  }

  async function handlePreview() {
    if (!session.page) return;

    const previewWindow = window.open('about:blank', '_blank');

    isOpeningPreview = true;
    await store.flush();
    await session.flushSiteSettings();

    const result = await siteApi.createPreviewToken(session.page.id);

    isOpeningPreview = false;

    if (!result || !previewWindow) {
      previewWindow?.close();

      return;
    }

    const base = (env.PUBLIC_SITE_PREVIEW_URL || window.location.origin).replace(/\/$/, '');

    previewWindow.opener = null;
    previewWindow.location.href = `${base}/_site-preview/${session.page.id}?token=${encodeURIComponent(result.data.token)}`;
  }
</script>

<header class="ui:bg-background flex h-14 shrink-0 items-center gap-3 border-b px-3">
  <Button
    variant="secondary"
    size="icon"
    aria-label={$t('site.editor.close')}
    title={$t('site.editor.close')}
    onclick={handleClose}
    data-testid="site-editor-close"
  >
    <ArrowLeftIcon />
  </Button>

  <div class="hidden min-w-0 flex-col leading-tight lg:flex">
    <span class="truncate text-sm font-semibold">{$currentOrg.name}</span>
    <span class="ui:text-muted-foreground text-xs">{$t('site.editor.title')}</span>
  </div>

  <PageSwitcher />

  {#if session.isCourseTemplate}
    <CoursePreviewPicker />
  {/if}

  <div class="flex flex-1 items-center justify-center gap-3">
    <ToggleGroup.Root
      type="single"
      variant="outline"
      value={store.breakpoint}
      onValueChange={handleDeviceChange}
      aria-label={$t('site.editor.device.label')}
    >
      <ToggleGroup.Item
        value="desktop"
        aria-label={$t('site.editor.device.desktop')}
        title={$t('site.editor.device.desktop')}
      >
        <MonitorIcon />
      </ToggleGroup.Item>
      <ToggleGroup.Item
        value="tablet"
        aria-label={$t('site.editor.device.tablet')}
        title={$t('site.editor.device.tablet')}
      >
        <TabletIcon />
      </ToggleGroup.Item>
      <ToggleGroup.Item
        value="mobile"
        aria-label={$t('site.editor.device.mobile')}
        title={$t('site.editor.device.mobile')}
      >
        <SmartphoneIcon />
      </ToggleGroup.Item>
    </ToggleGroup.Root>

    <Select.Root type="single" value={zoomValue} onValueChange={handleZoomChange}>
      <Select.Trigger class="w-28" size="sm" aria-label={$t('site.editor.zoom.label')}>
        {session.zoom === 'fit' ? $t('site.editor.zoom.fit') : `${session.zoom}%`}
      </Select.Trigger>
      <Select.Content>
        {#each zoomOptions as option (option)}
          <Select.Item value={String(option)}>
            {option === 'fit' ? $t('site.editor.zoom.fit') : `${option}%`}
          </Select.Item>
        {/each}
      </Select.Content>
    </Select.Root>

    <div class="flex items-center gap-1">
      <Button
        variant="secondary"
        size="icon"
        aria-label={$t('site.editor.undo')}
        title={$t('site.editor.undo')}
        disabled={!store.canUndo}
        onclick={() => store.undo()}
        data-testid="site-editor-undo"
      >
        <UndoIcon />
      </Button>
      <Button
        variant="secondary"
        size="icon"
        aria-label={$t('site.editor.redo')}
        title={$t('site.editor.redo')}
        disabled={!store.canRedo}
        onclick={() => store.redo()}
        data-testid="site-editor-redo"
      >
        <RedoIcon />
      </Button>
    </div>
  </div>

  <ChecksPopover />

  <Button
    variant={session.isAssistantOpen ? 'secondary' : 'outline'}
    size="sm"
    aria-pressed={session.isAssistantOpen}
    onclick={() => (session.isAssistantOpen = !session.isAssistantOpen)}
    data-testid="site-editor-assistant"
  >
    <SparklesIcon />
    {$t('site.assistant.open')}
  </Button>

  <Button
    variant="outline"
    size="sm"
    loading={isOpeningPreview}
    onclick={handlePreview}
    data-testid="site-editor-preview"
  >
    <EyeIcon />
    {$t('site.editor.preview')}
  </Button>

  <AutosaveStatus {status} errorMessage={store.errorMessage} />

  <Button size="sm" onclick={() => (isPublishOpen = true)} data-testid="site-editor-publish">
    <RocketIcon />
    {$t('site.editor.publish.button')}
  </Button>
</header>

<PublishDialog bind:open={isPublishOpen} />
