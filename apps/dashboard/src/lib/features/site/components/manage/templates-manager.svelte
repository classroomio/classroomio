<script lang="ts">
  import FileIcon from '@lucide/svelte/icons/file';
  import { Badge } from '@cio/ui/base/badge';
  import { Button } from '@cio/ui/base/button';
  import * as Dialog from '@cio/ui/base/dialog';
  import { Label } from '@cio/ui/base/label';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import { SITE_STARTER_KIT_IDS, getSiteStarterKitTheme, type TSiteStarterKitId } from '@cio/utils/site-builder';
  import { SITE_THEME_PRESETS, type TSiteThemePreset } from '@cio/utils/validation/site';
  import { snackbar } from '$features/ui/snackbar/store';
  import { t } from '$lib/utils/functions/translations';
  import { siteApi } from '$features/site/api/site.svelte';
  import { resolveStarterKitCopy } from '$features/site/utils/template-copy';
  import { requiresPaidPlan } from '$features/site/components/rail/theme/theme-utils';
  import { isFreePlan } from '$lib/utils/store/org';

  type TPendingTemplate =
    | { type: 'kit'; kitId: TSiteStarterKitId }
    | { type: 'theme'; preset: TSiteThemePreset }
    | { type: 'blank' };

  let pending = $state<TPendingTemplate | null>(null);
  let kitMode = $state<'replace' | 'theme'>('replace');
  let isApplying = $state(false);

  const customPageCount = $derived(siteApi.overview?.pages.filter((page) => page.kind === 'CUSTOM').length ?? 0);
  const canReplacePages = $derived(!$isFreePlan);
  const isKitThemeAllowed = $derived(
    pending?.type !== 'kit' || !$isFreePlan || !requiresPaidPlan(getSiteStarterKitTheme(pending.kitId).preset)
  );
  const isPendingAllowed = $derived.by(() => {
    if (!pending) return false;

    if (pending.type === 'theme') return !$isFreePlan || !requiresPaidPlan(pending.preset);

    if (pending.type === 'blank') return canReplacePages;

    return kitMode === 'replace' ? canReplacePages : isKitThemeAllowed;
  });

  function openKit(kitId: TSiteStarterKitId) {
    kitMode = canReplacePages ? 'replace' : 'theme';
    pending = { type: 'kit', kitId };
  }

  function handleOpenChange(isOpen: boolean) {
    if (!isOpen && !isApplying) pending = null;
  }

  async function handleApply() {
    if (!pending) return;

    isApplying = true;

    const result = await siteApi.applyTemplate(buildRequestBody(pending));

    isApplying = false;

    if (!result) return;

    pending = null;
    snackbar.success('site.templates.applied');
  }

  function buildRequestBody(template: TPendingTemplate) {
    if (template.type === 'theme') return { mode: 'theme' as const, preset: template.preset };

    if (template.type === 'blank') return { mode: 'replace' as const, kit: 'blank' as const, copy: {} };

    if (kitMode === 'theme')
      return { mode: 'theme' as const, preset: getSiteStarterKitTheme(template.kitId).preset as TSiteThemePreset };

    return { mode: 'replace' as const, kit: template.kitId, copy: resolveStarterKitCopy(template.kitId) };
  }
</script>

<div class="flex flex-col gap-8" data-testid="site-templates">
  <p class="ui:text-muted-foreground max-w-2xl text-sm">{$t('site.templates.description')}</p>

  <section class="flex flex-col gap-3">
    <h2 class="flex items-center gap-2 text-sm font-semibold">
      {$t('site.templates.kits.heading')}
      <Badge variant="secondary">{SITE_STARTER_KIT_IDS.length}</Badge>
    </h2>
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {#each SITE_STARTER_KIT_IDS as kitId (kitId)}
        <button
          type="button"
          class="ui:border-border ui:hover:border-primary flex flex-col gap-2 rounded-lg border p-4 text-left transition-colors"
          data-testid="site-kit-card"
          onclick={() => openKit(kitId)}
        >
          <span class="text-sm font-semibold">{$t(`site.templates.kits.${kitId}.name`)}</span>
          <span class="ui:text-muted-foreground text-sm">{$t(`site.templates.kits.${kitId}.description`)}</span>
          <Badge variant="secondary" class="mt-auto w-fit">
            {$t('site.templates.theme_label', {
              theme: $t(`site.theme.presets.names.${getSiteStarterKitTheme(kitId).preset}`)
            })}
          </Badge>
        </button>
      {/each}
    </div>
  </section>

  <section class="flex flex-col gap-3">
    <div>
      <h2 class="flex items-center gap-2 text-sm font-semibold">
        {$t('site.templates.themes.heading')}
        <Badge variant="secondary">{SITE_THEME_PRESETS.length}</Badge>
      </h2>
      <p class="ui:text-muted-foreground text-sm">{$t('site.templates.themes.description')}</p>
    </div>
    <div class="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      {#each SITE_THEME_PRESETS as preset (preset)}
        <button
          type="button"
          class="ui:border-border ui:hover:border-primary rounded-lg border p-4 text-left text-sm font-semibold transition-colors"
          data-testid="site-theme-card"
          onclick={() => (pending = { type: 'theme', preset })}
        >
          {$t(`site.theme.presets.names.${preset}`)}
        </button>
      {/each}
    </div>
  </section>

  <section class="flex flex-col gap-3">
    <h2 class="text-sm font-semibold">{$t('site.templates.blank.heading')}</h2>
    <div class="ui:border-border flex flex-wrap items-center gap-4 rounded-lg border p-4">
      <FileIcon class="ui:text-muted-foreground size-5" />
      <div class="min-w-0 flex-1">
        <p class="text-sm font-medium">{$t('site.templates.blank.title')}</p>
        <p class="ui:text-muted-foreground text-sm">{$t('site.templates.blank.description')}</p>
      </div>
      <Button variant="outline" size="sm" onclick={() => (pending = { type: 'blank' })} data-testid="site-blank-start">
        {$t('site.templates.blank.cta')}
      </Button>
    </div>
  </section>
</div>

<Dialog.Root open={pending !== null} onOpenChange={handleOpenChange}>
  <Dialog.Content class="sm:max-w-lg">
    {#if pending?.type === 'kit'}
      <Dialog.Header>
        <Dialog.Title
          >{$t('site.templates.apply.kit_title', {
            name: $t(`site.templates.kits.${pending.kitId}.name`)
          })}</Dialog.Title
        >
        <Dialog.Description
          >{$t('site.templates.apply.kit_description', { count: customPageCount + 1 })}</Dialog.Description
        >
      </Dialog.Header>

      <RadioGroup.Root bind:value={kitMode} class="grid gap-3">
        <Label class="flex items-start gap-3 font-normal" for="site-kit-mode-replace">
          <RadioGroup.Item id="site-kit-mode-replace" value="replace" class="mt-1" disabled={!canReplacePages} />
          <span>
            <span class="block text-sm font-medium">{$t('site.templates.apply.replace')}</span>
            <span class="ui:text-muted-foreground block text-sm">{$t('site.templates.apply.replace_description')}</span>
          </span>
        </Label>
        <Label class="flex items-start gap-3 font-normal" for="site-kit-mode-theme">
          <RadioGroup.Item id="site-kit-mode-theme" value="theme" class="mt-1" disabled={!isKitThemeAllowed} />
          <span>
            <span class="block text-sm font-medium">{$t('site.templates.apply.theme_only')}</span>
            <span class="ui:text-muted-foreground block text-sm"
              >{$t('site.templates.apply.theme_only_description')}</span
            >
          </span>
        </Label>
      </RadioGroup.Root>

      <p class="ui:text-muted-foreground text-xs">{$t('site.templates.apply.draft_note')}</p>
    {:else if pending?.type === 'theme'}
      <Dialog.Header>
        <Dialog.Title
          >{$t('site.templates.apply.theme_title', {
            name: $t(`site.theme.presets.names.${pending.preset}`)
          })}</Dialog.Title
        >
        <Dialog.Description>{$t('site.templates.apply.theme_description')}</Dialog.Description>
      </Dialog.Header>
    {:else if pending?.type === 'blank'}
      <Dialog.Header>
        <Dialog.Title>{$t('site.templates.apply.blank_title')}</Dialog.Title>
        <Dialog.Description
          >{$t('site.templates.apply.blank_description', { count: customPageCount + 1 })}</Dialog.Description
        >
      </Dialog.Header>
    {/if}

    {#if pending && !isPendingAllowed}
      <p class="ui:text-muted-foreground text-sm" data-testid="site-template-paid-note">
        {$t('site.templates.apply.paid_note')}
      </p>
    {/if}

    <Dialog.Footer>
      <Button variant="outline" size="sm" onclick={() => (pending = null)} disabled={isApplying}>
        {$t('site.manage.actions.cancel')}
      </Button>
      <Button size="sm" onclick={handleApply} loading={isApplying} disabled={!isPendingAllowed}
        >{$t('site.templates.apply.confirm')}</Button
      >
    </Dialog.Footer>
  </Dialog.Content>
</Dialog.Root>
