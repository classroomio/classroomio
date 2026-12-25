<script lang="ts">
  import { previewLandingHeroVideo } from '$features/ui/hero-video/utils';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import ArrowRightIcon from '@lucide/svelte/icons/arrow-right';
  import EllipsisVerticalIcon from '@lucide/svelte/icons/ellipsis-vertical';
  import EyeIcon from '@lucide/svelte/icons/eye';
  import LayoutTemplateIcon from '@lucide/svelte/icons/layout-template';
  import PaintbrushIcon from '@lucide/svelte/icons/paintbrush';
  import ZapIcon from '@lucide/svelte/icons/zap';
  import { isFreeLandingPageTheme } from '@cio/utils/constants';

  import { currentOrg, currentOrgPath, canUsePaidLandingThemes } from '$lib/utils/store/org';
  import { openUpgradeModal } from '$lib/utils/store/upgrade-modal';
  import { t } from '$lib/utils/functions/translations';
  import { user, profile } from '$lib/utils/store/user';
  import type { AccountOrg } from '$features/app/types';
  import { orgApi } from '$features/org/api/org.svelte';
  import { getPreviewOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { getPreviewOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import { snackbar } from '$features/ui/snackbar/store';
  import { pluginsApi, PluginSlotRenderer } from '$features/plugins';
  import type { PluginActionEvent } from '$features/plugins/utils/types';
  import { PublicPluginLandingFrame } from '$features/org';
  import { classroomio } from '$lib/utils/services/api';
  import type { PublicLandingPluginDescriptor } from '$features/plugins/utils/types';
  import {
    projectPublicLandingPageViewModel,
    normalizeLandingPageAppearance,
    type LandingPageAppearance
  } from '@cio/utils/validation/organization';

  import { Button } from '@cio/ui/base/button';
  import { Badge } from '@cio/ui/base/badge';
  import * as Card from '@cio/ui/base/card';
  import * as DropdownMenu from '@cio/ui/base/dropdown-menu';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import { ZapIcon as MovingZapIcon } from '@cio/ui/custom/moving-icons';

  import ThemePreviewDialog from '$features/settings/components/theme-preview-dialog.svelte';
  import { StudentHomeNotice } from '$features/settings/components';

  import {
    createDefaultLandingPageSettings,
    landingPageThemes,
    normalizeLandingPageSettings,
    buildOrgLandingPageProps
  } from '$features/org/utils/landing-page';
  import { landingPageThemeComponents } from '$features/org/utils/landing-page-components';

  type LandingPageTheme = (typeof landingPageThemes)[number];
  const validThemes = new Set<LandingPageTheme>(landingPageThemes);

  let normalized = $state(createDefaultLandingPageSettings());
  let loadedOrgId = '';

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || organizationId === loadedOrgId) return;

    loadedOrgId = organizationId;
    normalized = normalizeLandingPageSettings($currentOrg.landingpage);
    void pluginsApi.listOrgInstallations(organizationId);
  });

  const currentAppearance = $derived.by<LandingPageAppearance>(() => {
    const rawAppearance = normalizeLandingPageAppearance(
      ($currentOrg.landingpage as Record<string, unknown> | undefined)?.appearance,
      normalized.theme
    );

    if (rawAppearance.kind !== 'plugin') {
      return rawAppearance;
    }

    const installation = pluginsApi.installations.find((item) => item.id === rawAppearance.installationId);
    if (installation && installation.status !== 'active') {
      return {
        kind: 'native',
        theme: rawAppearance.fallbackTheme
      };
    }

    if (pluginsApi.installations.length > 0 && !installation) {
      return {
        kind: 'native',
        theme: rawAppearance.fallbackTheme
      };
    }

    return rawAppearance;
  });

  const currentTheme = $derived(
    currentAppearance.kind === 'native'
      ? (currentAppearance.theme as LandingPageTheme)
      : (normalized.theme as LandingPageTheme)
  );

  async function handlePluginAction(detail: PluginActionEvent) {
    if (detail.target === 'landing.templates' && detail.action === 'preview') {
      const payloadData = (detail.data ?? {}) as Record<string, unknown>;
      const templateId =
        typeof payloadData.templateId === 'string'
          ? payloadData.templateId
          : typeof payloadData.id === 'string'
            ? payloadData.id
            : '';
      if (templateId) {
        handlePreviewPluginTemplate(detail.installationId, detail.contributionId, templateId);
        return { success: true, templateId };
      }
    }

    if (detail.target === 'landing.templates' && (detail.action === 'apply' || detail.action === 'select')) {
      const payloadData = (detail.data ?? {}) as Record<string, unknown>;
      const templateId =
        typeof payloadData.templateId === 'string'
          ? payloadData.templateId
          : typeof payloadData.id === 'string'
            ? payloadData.id
            : '';
      if (!templateId) return;

      await activatePluginTemplate(detail.installationId, detail.contributionId, templateId);
      return { success: true, templateId };
    }
  }

  async function handleRevertToNativeTheme() {
    if (!$currentOrg.id) return;

    pluginDescriptor = null;

    const fallbackTheme = currentAppearance.kind === 'plugin' ? currentAppearance.fallbackTheme : currentTheme;

    const appearance: LandingPageAppearance = {
      kind: 'native',
      theme: fallbackTheme
    };

    const updatedLandingPage = {
      ...normalized,
      theme: fallbackTheme,
      appearance
    };

    await orgApi.update($currentOrg.id, {
      landingpage: updatedLandingPage as AccountOrg['landingpage']
    });

    currentOrg.update((organization) => ({
      ...organization,
      landingpage: updatedLandingPage as AccountOrg['landingpage']
    }));

    normalized = normalizeLandingPageSettings(updatedLandingPage);
    snackbar.success('snackbar.success_update');
  }

  const CDN_BASE = 'https://assets.cdn.clsrio.com/templates';

  const themeCards = [
    {
      value: 'quartz',
      preview: `${CDN_BASE}/quartz.png`,
      titleKey: 'settings.landing_page.theme.cards.quartz.title',
      descriptionKey: 'settings.landing_page.theme.cards.quartz.description'
    },
    {
      value: 'minimal',
      preview: `${CDN_BASE}/minimal.png`,
      titleKey: 'settings.landing_page.theme.cards.minimal.title',
      descriptionKey: 'settings.landing_page.theme.cards.minimal.description'
    },
    {
      value: 'bold',
      preview: `${CDN_BASE}/bold.png`,
      titleKey: 'settings.landing_page.theme.cards.bold.title',
      descriptionKey: 'settings.landing_page.theme.cards.bold.description'
    },
    {
      value: 'classic',
      preview: `${CDN_BASE}/classic.png`,
      titleKey: 'settings.landing_page.theme.cards.classic.title',
      descriptionKey: 'settings.landing_page.theme.cards.classic.description'
    },
    {
      value: 'saas',
      preview: `${CDN_BASE}/saas.png`,
      titleKey: 'settings.landing_page.theme.cards.saas.title',
      descriptionKey: 'settings.landing_page.theme.cards.saas.description'
    },
    {
      value: 'tech',
      preview: `${CDN_BASE}/tech.png`,
      titleKey: 'settings.landing_page.theme.cards.tech.title',
      descriptionKey: 'settings.landing_page.theme.cards.tech.description'
    },
    {
      value: 'studio',
      preview: `${CDN_BASE}/studio.png`,
      titleKey: 'settings.landing_page.theme.cards.studio.title',
      descriptionKey: 'settings.landing_page.theme.cards.studio.description'
    },
    {
      value: 'corporate',
      preview: `${CDN_BASE}/corporate.png`,
      titleKey: 'settings.landing_page.theme.cards.corporate.title',
      descriptionKey: 'settings.landing_page.theme.cards.corporate.description'
    },
    {
      value: 'terminal',
      preview: `${CDN_BASE}/terminal.png`,
      titleKey: 'settings.landing_page.theme.cards.terminal.title',
      descriptionKey: 'settings.landing_page.theme.cards.terminal.description'
    },
    {
      value: 'editorial',
      preview: `${CDN_BASE}/editorial.png`,
      titleKey: 'settings.landing_page.theme.cards.editorial.title',
      descriptionKey: 'settings.landing_page.theme.cards.editorial.description'
    },
    {
      value: 'vibrant',
      preview: `${CDN_BASE}/vibrant.png`,
      titleKey: 'settings.landing_page.theme.cards.vibrant.title',
      descriptionKey: 'settings.landing_page.theme.cards.vibrant.description'
    }
  ] as const satisfies ReadonlyArray<{
    value: LandingPageTheme;
    preview: string;
    titleKey: string;
    descriptionKey: string;
  }>;

  const currentThemeCard = $derived(themeCards.find((card) => card.value === currentTheme) ?? themeCards[0]);
  const otherThemeCards = $derived(themeCards.filter((card) => card.value !== currentTheme));

  function isPaidTheme(theme: LandingPageTheme): boolean {
    return !isFreeLandingPageTheme(theme);
  }

  const authAction = $derived(getPreviewOrgLandingAuthAction($user.isLoggedIn));

  const previewSiteName = $derived($currentOrg.siteName || page.params.slug || '');

  const coursesLoaded = $derived(!previewSiteName || orgApi.publicCoursesLoadedSiteName === previewSiteName);

  const learnerAccount = $derived(getPreviewOrgLandingLearnerAccount($profile, $currentOrg));

  const previewLandingPage = $derived({
    ...normalized,
    theme: currentTheme,
    appearance: currentAppearance
  });

  const previewOrg = $derived({
    ...$currentOrg,
    locale: $currentOrg.settings?.language?.locale
  });

  const previewProps = $derived.by(() =>
    buildOrgLandingPageProps($currentOrg, previewLandingPage, {
      courses: orgApi.publicCourses,
      learningPaths: orgApi.publicLearningPaths,
      hasMoreCourses: orgApi.hasMorePublicCourses,
      hasMoreLearningPaths: orgApi.hasMorePublicLearningPaths,
      coursesLoaded,
      authAction,
      learnerAccount,
      heroVideo: previewLandingHeroVideo(previewLandingPage.hero.video)
    })
  );

  $effect(() => {
    if (!previewSiteName) return;

    void orgApi.refreshPublicCourses(previewSiteName);
    void orgApi.refreshPublicLearningPaths(previewSiteName);
  });

  let pluginDescriptor = $state<PublicLandingPluginDescriptor | null>(null);

  const pluginTemplateKey = $derived(
    currentAppearance.kind === 'plugin' ? `${currentAppearance.installationId}:${currentAppearance.templateId}` : ''
  );

  $effect(() => {
    if (!pluginTemplateKey || !previewSiteName) {
      pluginDescriptor = null;
      return;
    }

    void (async () => {
      try {
        const res = await classroomio.organization['landing-page'].public.$get({
          query: { siteName: previewSiteName }
        });
        if (res.ok) {
          const body = await res.json();
          if (body.success && body.data.isPlugin && body.data.pluginDescriptor) {
            pluginDescriptor = body.data.pluginDescriptor;
          } else {
            pluginDescriptor = null;
          }
        }
      } catch {
        pluginDescriptor = null;
      }
    })();
  });

  const ThemeComponent = $derived(landingPageThemeComponents[currentTheme] ?? landingPageThemeComponents.minimal);

  const customizeHref = $derived(resolve(`${$currentOrgPath}/landingpage/edit`, {}));

  function handleAddTheme(theme: LandingPageTheme) {
    if (!$canUsePaidLandingThemes && isPaidTheme(theme)) {
      openUpgradeModal();
      return;
    }

    goto(resolve(`${$currentOrgPath}/landingpage/edit?theme=${theme}`, {}));
  }

  async function handleApplyTheme(theme: LandingPageTheme) {
    if (!$currentOrg.id) return;

    if (!$canUsePaidLandingThemes && isPaidTheme(theme)) {
      openUpgradeModal();
      return;
    }

    pluginDescriptor = null;

    const updatedLandingPage = normalizeLandingPageSettings({
      ...normalized,
      theme,
      appearance: {
        kind: 'native',
        theme
      }
    });

    await orgApi.update($currentOrg.id, {
      landingpage: updatedLandingPage as AccountOrg['landingpage']
    });

    currentOrg.update((organization) => ({
      ...organization,
      landingpage: updatedLandingPage as AccountOrg['landingpage']
    }));

    normalized = updatedLandingPage;
    snackbar.success('snackbar.success_update');
  }

  async function activatePluginTemplate(installationId: string, contributionId: string, templateId: string) {
    if (!$currentOrg.id) return;

    const response = await classroomio.organization['landing-page']['plugin-template'].$post({
      json: {
        installationId,
        contributionId,
        templateId,
        fallbackTheme: currentTheme
      }
    });
    if (!response.ok) {
      throw new Error('Failed to activate landing template');
    }

    const body = await response.json();
    if (!body.success) {
      throw new Error('Failed to activate landing template');
    }

    if (body.data.pluginDescriptor) {
      pluginDescriptor = body.data.pluginDescriptor;
    }

    const appearance = body.data.appearance;
    const updatedLandingPage = {
      ...normalized,
      theme: appearance.fallbackTheme,
      appearance
    };

    currentOrg.update((organization) => ({
      ...organization,
      landingpage: updatedLandingPage as AccountOrg['landingpage']
    }));
    normalized = normalizeLandingPageSettings(updatedLandingPage);
    snackbar.success('snackbar.success_update');
  }

  function handlePreviewTheme(theme: string) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('preview', theme);
    goto(resolve(`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`, {}), {
      replaceState: false,
      keepFocus: true,
      noScroll: true
    });
  }

  function handlePreviewPluginTemplate(installationId: string, contributionId: string, templateId: string) {
    const nextUrl = new URL(window.location.href);
    nextUrl.searchParams.set('preview', templateId);
    nextUrl.searchParams.set('pluginInstallationId', installationId);
    nextUrl.searchParams.set('pluginContributionId', contributionId);
    goto(resolve(`${nextUrl.pathname}${nextUrl.search}${nextUrl.hash}`, {}), {
      replaceState: false,
      keepFocus: true,
      noScroll: true
    });
  }

  const navCount = $derived(normalized.navItems?.length ?? 0);
  const heroHeading = $derived(normalized.hero?.heading?.trim() || t.get('settings.landing_page.current.hero_empty'));
  const navCountLabel = $derived(
    t.get(
      navCount === 1
        ? 'settings.landing_page.current.field_nav_count_one'
        : 'settings.landing_page.current.field_nav_count_other',
      { count: navCount }
    )
  );

  // Disabled if the current theme is paid and the org is on a free plan (legacy state).
  const customizeLocked = $derived(!$canUsePaidLandingThemes && isPaidTheme(currentTheme));

  const PREVIEW_RENDER_WIDTH = 1440;
  let previewWidth = $state(0);
  const previewScale = $derived(previewWidth > 0 ? previewWidth / PREVIEW_RENDER_WIDTH : 0.5);
</script>

<div class="w-full space-y-10 px-2 pb-12">
  <StudentHomeNotice />

  <section>
    <div class="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div
        class="ui:border-border ui:bg-background relative aspect-[16/10] w-full overflow-hidden rounded-xl border select-none"
        bind:clientWidth={previewWidth}
      >
        <div
          class="pointer-events-none absolute top-0 left-0 origin-top-left"
          style="width: {PREVIEW_RENDER_WIDTH}px; height: {PREVIEW_RENDER_WIDTH *
            0.625}px; transform: scale({previewScale});"
        >
          {#if $currentOrg.id}
            {#if currentAppearance.kind === 'plugin' && pluginDescriptor}
              {#key currentAppearance.templateId}
                <PublicPluginLandingFrame
                  srcUrl={pluginDescriptor.entrypointUrl}
                  viewModel={projectPublicLandingPageViewModel({
                    theme: currentAppearance.templateId,
                    templateId: currentAppearance.templateId,
                    org: previewOrg,
                    landingpage: previewLandingPage,
                    courses: orgApi.publicCourses,
                    hasMoreCourses: orgApi.hasMorePublicCourses,
                    isAuthenticated: Boolean($user.isLoggedIn),
                    signInLabel: authAction?.label
                  })}
                />
              {/key}
            {:else}
              <ThemeComponent {...previewProps} disableCourseLinks={true} />
            {/if}
          {/if}
        </div>
        <div
          class="from-background pointer-events-none absolute inset-x-0 bottom-0 h-24 bg-gradient-to-t to-transparent"
        ></div>
      </div>

      <Card.Root class="flex flex-col">
        <Card.Header>
          <Card.Title class="text-base">{$t('settings.landing_page.current.title')}</Card.Title>
          <Card.Description>{$t('settings.landing_page.current.description')}</Card.Description>
        </Card.Header>
        <Card.Content class="space-y-3 pb-4">
          <div class="flex items-center justify-between gap-3">
            <span class="ui:text-muted-foreground text-xs tracking-wider uppercase">
              {$t('settings.landing_page.current.field_theme')}
            </span>
            {#if currentAppearance.kind === 'plugin'}
              <Badge variant="secondary" class="text-[10px] uppercase">
                {currentAppearance.templateId} (Plugin)
              </Badge>
            {:else}
              <Badge variant="secondary" class="text-[10px] uppercase">
                {$t(currentThemeCard.titleKey)}
              </Badge>
            {/if}
          </div>
          {#if currentAppearance.kind === 'plugin'}
            <div class="pt-2">
              <Button variant="outline" size="sm" class="w-full text-xs" onclick={handleRevertToNativeTheme}>
                Revert to Native Theme ({currentAppearance.fallbackTheme})
              </Button>
            </div>
          {/if}
          <div class="flex items-start justify-between gap-3">
            <span class="ui:text-muted-foreground shrink-0 text-xs tracking-wider uppercase">
              {$t('settings.landing_page.current.field_hero')}
            </span>
            <span class="line-clamp-1 text-right text-xs font-medium">{heroHeading}</span>
          </div>
          <div class="flex items-center justify-between gap-3">
            <span class="ui:text-muted-foreground text-xs tracking-wider uppercase">
              {$t('settings.landing_page.current.field_nav')}
            </span>
            <span class="text-xs font-medium">{navCountLabel}</span>
          </div>
        </Card.Content>
        <Card.Footer class="mt-auto">
          <Button
            class="w-full justify-center"
            href={customizeLocked ? undefined : customizeHref}
            disabled={!$currentOrg.id}
            onclick={customizeLocked ? () => openUpgradeModal() : undefined}
          >
            {#if customizeLocked}
              <ZapIcon class="size-4" />
            {/if}
            {$t('settings.landing_page.current.customize')}
            <ArrowRightIcon class="size-4" />
          </Button>
        </Card.Footer>
      </Card.Root>
    </div>
  </section>

  {#if $currentOrg.id}
    <section>
      <PluginSlotRenderer
        target="landing.templates"
        resource={{
          type: 'organization',
          id: $currentOrg.id,
          selectedTemplateId: currentAppearance.kind === 'plugin' ? currentAppearance.templateId : undefined,
          appearance: currentAppearance
        }}
        onAction={handlePluginAction}
      />
    </section>
  {/if}

  <section>
    <div class="mb-6 flex items-start gap-4">
      <div class="ui:bg-primary/10 ui:text-primary flex size-12 shrink-0 items-center justify-center rounded-lg">
        <LayoutTemplateIcon class="size-6" />
      </div>
      <div>
        <h2 class="text-lg font-semibold">{$t('settings.landing_page.gallery.heading')}</h2>
        <p class="ui:text-muted-foreground text-sm">{$t('settings.landing_page.gallery.description')}</p>
      </div>
    </div>

    <div class="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
      {#each otherThemeCards as themeCard (themeCard.value)}
        {@const isLocked = !$canUsePaidLandingThemes && isPaidTheme(themeCard.value)}
        <div class="ui:border-border ui:bg-background relative overflow-hidden rounded-xl border">
          {#if isLocked}
            <div
              class="absolute top-2 left-2 z-10 flex items-center gap-1 rounded-full bg-blue-600 px-2 py-0.5 text-xs font-medium text-white shadow-sm"
            >
              <MovingZapIcon size={14} color="white" />
              {$t('settings.landing_page.gallery.upgrade')}
            </div>
          {/if}
          <DropdownMenu.Root>
            <DropdownMenu.Trigger class="absolute top-2 right-2 z-10">
              <IconButton variant="secondary" aria-label={$t('settings.landing_page.gallery.card_menu_label')}>
                <EllipsisVerticalIcon size={16} />
              </IconButton>
            </DropdownMenu.Trigger>
            <DropdownMenu.Content align="end">
              <DropdownMenu.Item onclick={() => handlePreviewTheme(themeCard.value)}>
                <EyeIcon size={16} class="mr-2" />
                {$t('settings.landing_page.gallery.preview')}
              </DropdownMenu.Item>
              {#if !isLocked}
                <DropdownMenu.Item onclick={() => handleApplyTheme(themeCard.value)}>
                  <PaintbrushIcon size={16} class="mr-2" />
                  {$t('settings.landing_page.gallery.apply_theme')}
                </DropdownMenu.Item>
              {/if}
            </DropdownMenu.Content>
          </DropdownMenu.Root>
          <!-- The preview image doubles as the card's click target, matching the menu's Preview action. -->
          <button
            type="button"
            class="ui:bg-background block aspect-[4/3] w-full cursor-pointer overflow-hidden"
            onclick={() => handlePreviewTheme(themeCard.value)}
            aria-label={`${$t('settings.landing_page.gallery.preview')}: ${$t(themeCard.titleKey)}`}
          >
            <img
              src={themeCard.preview}
              alt={$t(themeCard.titleKey)}
              class="h-full w-full object-cover object-top"
              loading="lazy"
            />
          </button>
          <div class="flex items-center justify-between gap-3 px-4 py-3">
            <div class="min-w-0">
              <p class="ui:text-primary truncate text-sm font-semibold">{$t(themeCard.titleKey)}</p>
              <p class="ui:text-muted-foreground truncate text-xs">
                {$t('settings.landing_page.gallery.by_classroomio')}
              </p>
            </div>
            <Button variant="outline" size="sm" onclick={() => handleAddTheme(themeCard.value)}>
              {$t('settings.landing_page.gallery.add')}
            </Button>
          </div>
        </div>
      {/each}
    </div>
  </section>
</div>

<ThemePreviewDialog
  onApplyTemplate={async (templateId, installationId, contributionId) => {
    if (validThemes.has(templateId as LandingPageTheme)) {
      await handleApplyTheme(templateId as LandingPageTheme);
    } else if (installationId && contributionId) {
      await activatePluginTemplate(installationId, contributionId, templateId);
    }
  }}
/>
