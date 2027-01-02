<script lang="ts">
  import { fly } from 'svelte/transition';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import ExternalLinkIcon from '@lucide/svelte/icons/external-link';
  import LockIcon from '@lucide/svelte/icons/lock';
  import MonitorIcon from '@lucide/svelte/icons/monitor';
  import SmartphoneIcon from '@lucide/svelte/icons/smartphone';
  import TabletIcon from '@lucide/svelte/icons/tablet';
  import { Button } from '@cio/ui/base/button';
  import * as Field from '@cio/ui/base/field';
  import { Input } from '@cio/ui/base/input';
  import { FieldDraft } from '@cio/ui/hooks/field-draft.svelte';
  import * as RadioGroup from '@cio/ui/base/radio-group';
  import * as Select from '@cio/ui/base/select';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { Switch } from '@cio/ui/base/switch';
  import * as ToggleGroup from '@cio/ui/base/toggle-group';
  import { themeStyle } from '@cio/ui/custom/org-landing-page/theme-style';
  import { isFreeLandingPageTheme } from '@cio/utils/constants';
  import {
    DEFAULT_KB_SITE_SETTINGS,
    KB_SITE_BREADCRUMB_STYLES,
    KB_SITE_MAX_POPULAR_SEARCHES,
    ZKbSiteHome,
    KB_SITE_LAYOUTS,
    KB_SITE_THEMES,
    type TKbSiteHeroStyle,
    type TKbSiteSettings,
    type TKbSiteTheme
  } from '@cio/utils/validation/kb';
  import { CloseButton, UnsavedChanges } from '$features/ui';
  import { normalizeLandingPageSettings } from '$features/org/utils/landing-page';
  import { getPreviewOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { getPreviewOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import { profile, user } from '$lib/utils/store/user';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgDomain, currentOrgPath, isFreePlan } from '$lib/utils/store/org';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { kbSiteApi } from '../api/kb-site.svelte';
  import KbSiteArticleBody from '../components/site/kb-site-article-body.svelte';
  import KbSiteView from '../components/site/kb-site-view.svelte';
  import KbSiteHeroStylePicker from '../components/kb-site-hero-style-picker.svelte';
  import KbSiteSilkPresetPicker from '../components/kb-site-silk-preset-picker.svelte';
  import { KB_PAGE_COVERS, kbPageCoverUrl, pickDefaultKbPageCover } from '../utils/kb-page-covers';
  import {
    buildKbSiteThemeStyle,
    getKbSiteBasePath,
    prepareKbSiteArticle,
    resolveKbSiteTheme,
    withKbAiAvailability
  } from '../utils/kb-site-utils';
  import { kbAiAvailability } from '../api/kb-ask.svelte';

  type PreviewDevice = 'desktop' | 'tablet' | 'phone';

  const PREVIEW_WIDTHS: Record<PreviewDevice, string> = {
    desktop: '100%',
    tablet: '820px',
    phone: '390px'
  };
  const DEFAULT_ACCENT = '#1d4ed8';

  let draft = $state<TKbSiteSettings>(structuredClone(DEFAULT_KB_SITE_SETTINGS));
  let loadedOrgId = '';
  let sidebarOpen = $state(true);
  let device = $state<PreviewDevice>('desktop');
  let previewSlug = $state<string | null>(null);
  let previewSpaceSlug = $state<string | null>(null);
  let hasUnsavedChanges = $state(false);

  const landingTheme = $derived(normalizeLandingPageSettings($currentOrg.landingpage).theme);
  const siteName = $derived($currentOrg.siteName);
  const previewAuthAction = $derived(getPreviewOrgLandingAuthAction($user.isLoggedIn));
  const previewLearnerAccount = $derived(getPreviewOrgLandingLearnerAccount($profile, $currentOrg));
  const effectiveTheme = $derived(resolveKbSiteTheme(draft, landingTheme));
  const matchesAcademy = $derived(draft.theme === null);
  const previewThemeStyle = $derived(buildKbSiteThemeStyle(draft, landingTheme));
  const isDirty = $derived(JSON.stringify(draft) !== JSON.stringify(kbSiteApi.settings));
  const previewSettings = $derived(withKbAiAvailability(draft, kbAiAvailability.enabled));
  const previewPage = $derived(previewSlug ? kbSiteApi.previewPages.get(previewSlug) : undefined);
  const previewCoverUrl = $derived(
    previewPage ? (previewPage.coverImageUrl ?? kbPageCoverUrl(pickDefaultKbPageCover(previewPage.id).id)) : null
  );
  const previewBasePath = $derived(getKbSiteBasePath(kbSiteApi.settings));
  const publicSiteUrl = $derived(`${$currentOrgDomain}${previewBasePath}`);
  const previewArticle = $derived(previewPage ? prepareKbSiteArticle(previewPage.blocks) : null);
  const previewOptions = $derived([
    { value: '', label: $t('kb.site.help_center') },
    ...kbSiteApi.pages.map((page) => ({ value: page.slug, label: page.title }))
  ]);

  $effect(() => {
    hasUnsavedChanges = isDirty;
  });

  function parsePopularSearches(text: string) {
    return text
      .split(',')
      .map((term) => term.trim().slice(0, 40))
      .filter((term) => term.length > 0)
      .slice(0, KB_SITE_MAX_POPULAR_SEARCHES);
  }

  function parseSupportUrl(text: string) {
    const trimmed = text.trim();
    if (!trimmed) return null;

    const parsed = ZKbSiteHome.shape.supportUrl.safeParse(trimmed);

    return parsed.success ? parsed.data : undefined;
  }

  const popularSearches = new FieldDraft<string[]>({
    value: () => draft.home.popularSearches,
    format: (terms) => terms.join(', '),
    parse: parsePopularSearches,
    normalize: parsePopularSearches,
    onChange: (terms) => (draft.home.popularSearches = terms)
  });

  const supportUrl = new FieldDraft<string | null>({
    value: () => draft.home.supportUrl,
    format: (url) => url ?? '',
    parse: parseSupportUrl,
    onChange: (url) => (draft.home.supportUrl = url)
  });

  const supportUrlInvalid = $derived(parseSupportUrl(supportUrl.draft) === undefined);

  function handleHeroChange(hero: TKbSiteHeroStyle) {
    draft.home.hero = hero;
    if (draft.home.hero === 'image' && !draft.home.heroImage) {
      draft.home.heroImage = KB_PAGE_COVERS[0].id;
    }
  }

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    void loadEditor(organizationId);
  });

  async function loadEditor(organizationId: string) {
    void kbAiAvailability.ensureLoaded();
    await kbSiteApi.loadSettings();
    if (organizationId !== $currentOrg.id) return;

    Object.assign(draft, $state.snapshot(kbSiteApi.settings));

    if (siteName) {
      await kbSiteApi.loadPages(siteName);
    }
  }

  function isLockedTheme(theme: TKbSiteTheme) {
    return $isFreePlan && !isFreeLandingPageTheme(theme);
  }

  function handleMatchAcademyChange(checked: boolean) {
    draft.theme = checked ? null : (effectiveTheme as TKbSiteTheme);
  }

  function selectTheme(theme: TKbSiteTheme) {
    if (isLockedTheme(theme)) {
      openUpgradeModal();
      return;
    }

    draft.theme = theme;
  }

  function handleAccentToggle(checked: boolean) {
    draft.accent = checked ? DEFAULT_ACCENT : null;
  }

  function handleAccentInput(event: Event) {
    const value = (event.currentTarget as HTMLInputElement).value;
    if (/^#[0-9a-fA-F]{6}$/.test(value)) {
      draft.accent = value.toLowerCase();
    }
  }

  function openPreviewPage(slug: string | null) {
    previewSlug = slug;
    previewSpaceSlug = null;
    if (slug && siteName) {
      void kbSiteApi.loadPreviewPage(siteName, slug);
    }
  }

  function handlePreviewClick(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;

    const anchor = event.target.closest('a');
    if (!anchor) return;

    event.preventDefault();
    const spaceSlug = anchor.getAttribute('data-kb-space-link');
    if (spaceSlug) {
      previewSlug = null;
      previewSpaceSlug = spaceSlug;
      return;
    }

    const slug = anchor.getAttribute('data-kb-link');
    if (slug === null) return;

    openPreviewPage(slug || null);
  }

  async function handleSave() {
    const saved = await kbSiteApi.saveSettings(draft);
    if (saved) {
      Object.assign(draft, $state.snapshot(kbSiteApi.settings));
    }
  }

  function handleAbandon() {
    Object.assign(draft, $state.snapshot(kbSiteApi.settings));
  }

  function handleClose() {
    goto(resolve(`${$currentOrgPath}/kb`, {}));
  }
</script>

<svelte:head>
  <title>{$t('kb.appearance.page_title')}</title>
</svelte:head>

<UnsavedChanges bind:hasUnsavedChanges onAbandon={handleAbandon} />

<div
  class="ui:bg-background ui:z-modal fixed inset-0 h-screen w-screen"
  in:fly={{ y: 500, duration: 500 }}
  out:fly={{ y: 500, duration: 500 }}
>
  <Sidebar.Provider bind:open={sidebarOpen} style="--sidebar-width: 360px; --sidebar-width-icon: 4rem">
    <Sidebar.Root side="left" collapsible="icon" class="h-full">
      <Sidebar.Header class="flex flex-row! items-center justify-between border-b px-2 py-2">
        <CloseButton onClick={handleClose} />
        <div class="flex items-center gap-3">
          {#if isDirty}
            <span class="ui:text-muted-foreground text-xs">{$t('kb.appearance.unsaved')}</span>
          {/if}
          <Button
            type="button"
            size="sm"
            onclick={handleSave}
            loading={kbSiteApi.isSaving}
            disabled={!isDirty || kbSiteApi.isSaving}
          >
            {$t('kb.appearance.save')}
          </Button>
        </div>
      </Sidebar.Header>

      <Sidebar.Content class="min-w-0 overflow-x-hidden overflow-y-auto p-4">
        <div class="mb-6">
          <h1 class="text-base font-semibold">{$t('kb.appearance.heading')}</h1>
          <p class="ui:text-muted-foreground mt-1 text-sm">{$t('kb.appearance.description')}</p>
          <a
            href={publicSiteUrl}
            target="_blank"
            rel="noreferrer"
            class="ui:text-primary mt-2 inline-flex items-center gap-1 text-sm hover:underline"
          >
            {$t('kb.appearance.open_site')}
            <ExternalLinkIcon class="size-3.5" />
          </a>
        </div>

        <Field.Group>
          <Field.Set>
            <Field.Legend>{$t('kb.appearance.layout.heading')}</Field.Legend>
            <RadioGroup.Root bind:value={draft.layout} class="gap-3">
              {#each KB_SITE_LAYOUTS as layout (layout)}
                <Field.Field orientation="horizontal" class="items-start">
                  <RadioGroup.Item value={layout} id={`kb-layout-${layout}`} class="mt-0.5" />
                  <Field.Content>
                    <Field.Label for={`kb-layout-${layout}`}>{$t(`kb.appearance.layout.${layout}.title`)}</Field.Label>
                    <Field.Description>{$t(`kb.appearance.layout.${layout}.description`)}</Field.Description>
                  </Field.Content>
                </Field.Field>
              {/each}
            </RadioGroup.Root>
          </Field.Set>

          <Field.Separator />

          <Field.Set>
            <Field.Legend>{$t('kb.appearance.home.heading')}</Field.Legend>
            <Field.Group>
              <Field.Field>
                <Field.Label>{$t('kb.appearance.home.hero')}</Field.Label>
                <KbSiteHeroStylePicker
                  value={draft.home.hero}
                  silkPreset={draft.home.silkPreset}
                  themeStyle={previewThemeStyle}
                  imageId={draft.home.heroImage ?? KB_PAGE_COVERS[0].id}
                  onChange={handleHeroChange}
                />
              </Field.Field>

              {#if draft.home.hero === 'silk'}
                <Field.Field>
                  <Field.Label>{$t('kb.appearance.home.silk_preset')}</Field.Label>
                  <KbSiteSilkPresetPicker
                    value={draft.home.silkPreset}
                    themeStyle={previewThemeStyle}
                    onChange={(preset) => (draft.home.silkPreset = preset)}
                  />
                </Field.Field>
              {/if}

              {#if draft.home.hero === 'image'}
                <Field.Field>
                  <Field.Label>{$t('kb.appearance.home.hero_image_pick')}</Field.Label>
                  <div class="grid grid-cols-3 gap-2">
                    {#each KB_PAGE_COVERS as cover (cover.id)}
                      <button
                        type="button"
                        class="ui:border-border h-12 overflow-hidden rounded-md border-2"
                        class:ui:border-primary={draft.home.heroImage === cover.id}
                        aria-label={cover.label}
                        aria-pressed={draft.home.heroImage === cover.id}
                        onclick={() => (draft.home.heroImage = cover.id)}
                      >
                        <img src={kbPageCoverUrl(cover.id, 320)} alt="" class="size-full object-cover" />
                      </button>
                    {/each}
                  </div>
                </Field.Field>
              {/if}

              <Field.Field orientation="horizontal" class="items-start">
                <Switch id="kb-colorful-topics" bind:checked={draft.home.colorfulTopics} />
                <Field.Content>
                  <Field.Label for="kb-colorful-topics">{$t('kb.appearance.home.colorful_topics')}</Field.Label>
                  <Field.Description>{$t('kb.appearance.home.colorful_topics_description')}</Field.Description>
                </Field.Content>
              </Field.Field>

              <Field.Field orientation="horizontal">
                <Switch id="kb-greeting" bind:checked={draft.home.greeting} />
                <Field.Label for="kb-greeting">{$t('kb.appearance.home.greeting')}</Field.Label>
              </Field.Field>

              <Field.Field>
                <Field.Label for="kb-popular-searches">{$t('kb.appearance.home.popular_searches')}</Field.Label>
                <Input
                  id="kb-popular-searches"
                  value={popularSearches.draft}
                  oninput={(event) => popularSearches.input(event.currentTarget.value)}
                  onchange={() => popularSearches.commit()}
                  placeholder={$t('kb.appearance.home.popular_searches_placeholder')}
                />
                <Field.Description>{$t('kb.appearance.home.popular_searches_description')}</Field.Description>
              </Field.Field>

              <Field.Field>
                <Field.Label for="kb-support-url">{$t('kb.appearance.home.support_url')}</Field.Label>
                <Input
                  id="kb-support-url"
                  value={supportUrl.draft}
                  oninput={(event) => supportUrl.input(event.currentTarget.value)}
                  aria-invalid={supportUrlInvalid}
                  placeholder={$t('kb.appearance.home.support_url_placeholder')}
                />
                {#if supportUrlInvalid}
                  <Field.Error>{$t('kb.appearance.home.support_url_invalid')}</Field.Error>
                {:else}
                  <Field.Description>{$t('kb.appearance.home.support_url_description')}</Field.Description>
                {/if}
              </Field.Field>
            </Field.Group>
          </Field.Set>

          <Field.Separator />

          <Field.Set>
            <Field.Legend>{$t('kb.appearance.theme.heading')}</Field.Legend>
            <Field.Field orientation="horizontal">
              <Switch id="kb-match-academy" checked={matchesAcademy} onCheckedChange={handleMatchAcademyChange} />
              <Field.Content>
                <Field.Label for="kb-match-academy">{$t('kb.appearance.theme.match_academy')}</Field.Label>
                <Field.Description>{$t('kb.appearance.theme.match_academy_description')}</Field.Description>
              </Field.Content>
            </Field.Field>

            {#if !matchesAcademy}
              <div class="grid grid-cols-2 gap-2">
                {#each KB_SITE_THEMES as theme (theme)}
                  {@const locked = isLockedTheme(theme)}
                  <button
                    type="button"
                    class="ui:border-border ui:hover:bg-muted flex items-center gap-2 rounded-md border px-2.5 py-2 text-left text-sm"
                    class:ui:border-primary={draft.theme === theme}
                    class:ui:ring-1={draft.theme === theme}
                    class:ui:ring-primary={draft.theme === theme}
                    aria-pressed={draft.theme === theme}
                    onclick={() => selectTheme(theme)}
                  >
                    <span
                      class="flex size-6 shrink-0 items-center justify-center rounded border bg-[var(--landing-bg)]"
                      style={themeStyle(theme)}
                    >
                      <span class="size-2.5 rounded-full bg-[var(--landing-accent)]"></span>
                    </span>
                    <span class="truncate">{$t(`settings.landing_page.theme.cards.${theme}.title`)}</span>
                    {#if locked}
                      <LockIcon class="ui:text-muted-foreground ml-auto size-3.5 shrink-0" />
                    {/if}
                  </button>
                {/each}
              </div>

              <Field.Field orientation="horizontal">
                <Switch id="kb-accent" checked={draft.accent !== null} onCheckedChange={handleAccentToggle} />
                <Field.Label for="kb-accent">{$t('kb.appearance.theme.custom_accent')}</Field.Label>
              </Field.Field>

              {#if draft.accent !== null}
                <Field.Field orientation="horizontal">
                  <input
                    type="color"
                    value={draft.accent}
                    oninput={handleAccentInput}
                    aria-label={$t('kb.appearance.theme.accent')}
                    class="ui:border-border h-9 w-12 rounded border bg-transparent p-1"
                  />
                  <Input value={draft.accent} oninput={handleAccentInput} class="font-mono text-sm" maxlength={7} />
                </Field.Field>
              {/if}
            {/if}
          </Field.Set>

          <Field.Separator />

          <Field.Set>
            <Field.Legend>{$t('kb.appearance.breadcrumbs.heading')}</Field.Legend>
            <RadioGroup.Root bind:value={draft.breadcrumbs} class="gap-3">
              {#each KB_SITE_BREADCRUMB_STYLES as style (style)}
                <Field.Field orientation="horizontal" class="items-start">
                  <RadioGroup.Item value={style} id={`kb-crumbs-${style}`} class="mt-0.5" />
                  <Field.Content>
                    <Field.Label for={`kb-crumbs-${style}`}
                      >{$t(`kb.appearance.breadcrumbs.${style}.title`)}</Field.Label
                    >
                    <Field.Description>{$t(`kb.appearance.breadcrumbs.${style}.description`)}</Field.Description>
                  </Field.Content>
                </Field.Field>
              {/each}
            </RadioGroup.Root>
          </Field.Set>
        </Field.Group>
      </Sidebar.Content>
    </Sidebar.Root>

    <Sidebar.Inset
      class="ui:bg-muted relative flex h-screen! w-[calc(100vw-var(--sidebar-width))] flex-col group-data-[collapsible=icon]:w-[calc(100vw-var(--sidebar-width-icon))]"
    >
      <div class="ui:border-border ui:bg-background flex items-center gap-3 border-b px-3 py-2">
        <Sidebar.Trigger variant="secondary" />
        <Select.Root type="single" value={previewSlug ?? ''} onValueChange={(value) => openPreviewPage(value || null)}>
          <Select.Trigger class="h-8 w-64 text-sm">
            {previewOptions.find((option) => option.value === (previewSlug ?? ''))?.label}
          </Select.Trigger>
          <Select.Content>
            {#each previewOptions as option (option.value)}
              <Select.Item value={option.value} label={option.label}>{option.label}</Select.Item>
            {/each}
          </Select.Content>
        </Select.Root>
        <ToggleGroup.Root
          type="single"
          value={device}
          onValueChange={(value) => value && (device = value as PreviewDevice)}
          variant="outline"
          size="sm"
          class="ml-auto"
        >
          <ToggleGroup.Item value="desktop" aria-label={$t('kb.appearance.device.desktop')}>
            <MonitorIcon class="custom size-4" />
          </ToggleGroup.Item>
          <ToggleGroup.Item value="tablet" aria-label={$t('kb.appearance.device.tablet')}>
            <TabletIcon class="custom size-4" />
          </ToggleGroup.Item>
          <ToggleGroup.Item value="phone" aria-label={$t('kb.appearance.device.phone')}>
            <SmartphoneIcon class="custom size-4" />
          </ToggleGroup.Item>
        </ToggleGroup.Root>
      </div>

      <div class="min-h-0 flex-1 overflow-auto p-4">
        <!-- svelte-ignore a11y_click_events_have_key_events, a11y_no_static_element_interactions -->
        <div
          class="ui:border-border mx-auto h-full overflow-y-auto rounded-lg border transition-[width]"
          style:width={PREVIEW_WIDTHS[device]}
          style:max-width="100%"
          onclick={handlePreviewClick}
        >
          {#snippet article()}
            {#if previewPage}
              <KbSiteArticleBody
                kbPage={previewPage}
                blocks={previewArticle?.blocks ?? []}
                siteName={siteName ?? ''}
                features={previewSettings.features}
                preview
              />
            {/if}
          {/snippet}
          <KbSiteView
            orgName={$currentOrg.name}
            siteName={siteName ?? ''}
            logoUrl={$currentOrg.avatarUrl}
            settings={previewSettings}
            {landingTheme}
            pages={kbSiteApi.pages}
            spaces={kbSiteApi.spaces}
            basePath={previewBasePath}
            popularPageIds={kbSiteApi.popularPageIds}
            outline={previewArticle?.outline ?? []}
            shortcuts={false}
            currentSlug={previewSlug}
            currentSpaceSlug={previewSpaceSlug}
            coverUrl={previewCoverUrl}
            articleHasContent={(previewPage?.blocks.length ?? 0) > 0}
            {article}
            authAction={previewAuthAction}
            learnerAccount={previewLearnerAccount}
          />
        </div>
      </div>
    </Sidebar.Inset>
  </Sidebar.Provider>
</div>
