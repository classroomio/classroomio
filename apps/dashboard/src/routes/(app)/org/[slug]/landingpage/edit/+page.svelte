<script lang="ts">
  import { previewLandingHeroVideo } from '$features/ui/hero-video/utils';
  import { fly } from 'svelte/transition';
  import type { Component } from 'svelte';
  import { untrack } from 'svelte';
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import type { AccountOrg } from '$features/app/types';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import { orgApi } from '$features/org/api/org.svelte';
  import { landingPageSettings, landingPageEditorSelection } from '$features/settings/utils/store';
  import {
    buildOrgLandingPageProps,
    isLandingPageTheme,
    normalizeLandingPageSettings,
    resolvePreviewTheme
  } from '$features/org/utils/landing-page';
  import { landingPageThemeComponents } from '$features/org/utils/landing-page-components';
  import LandingpageEditor from '$features/settings/pages/landingpage-editor.svelte';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { setLandingPageEditContext, type LandingSectionKey } from '@cio/ui/custom/org-landing-page';
  import {
    ContentIcon,
    CourseIcon,
    ExploreIcon,
    ExternalLinkIcon,
    GoalIcon,
    HeaderIcon,
    PathIcon,
    SettingsIcon
  } from '@cio/ui/custom/moving-icons';
  import { t } from '$lib/utils/functions/translations';
  import { user, profile } from '$lib/utils/store/user';
  import { getPreviewOrgLandingAuthAction } from '$features/org/utils/org-landing-auth-action';
  import { getPreviewOrgLandingLearnerAccount } from '$features/org/utils/org-landing-learner-account';
  import { PublicPluginLandingFrame } from '$features/org';
  import { classroomio } from '$lib/utils/services/api';
  import {
    projectPublicLandingPageViewModel,
    type PublicLandingPluginDescriptor
  } from '@cio/utils/validation/organization';

  const sectionIcons: Record<LandingSectionKey, Component> = {
    navigation: ContentIcon,
    hero: HeaderIcon,
    courses: CourseIcon,
    learningPaths: PathIcon,
    links: ExploreIcon,
    embed: ExternalLinkIcon,
    callout: GoalIcon,
    footer: SettingsIcon
  };

  const sectionLabelKeys: Partial<Record<LandingSectionKey, string>> = { learningPaths: 'learning_paths' };

  // Reset selection on every mount so the editor opens to the section list.
  landingPageEditorSelection.set(null);

  // Mirror the store into a $state so the preview's wrappers ($derived) react
  // to selection changes. Reading store via get() inside an arrow is non-reactive.
  let selectedSectionKey = $state<LandingSectionKey | null>(null);
  $effect(() => landingPageEditorSelection.subscribe((value) => (selectedSectionKey = value)));

  setLandingPageEditContext({
    selectedKey: () => selectedSectionKey,
    selectKey: (key) => landingPageEditorSelection.set(key),
    labelFor: (key) => t.get(`settings.landing_page.editor.sections.${sectionLabelKeys[key] ?? key}`),
    iconFor: (key) => sectionIcons[key]
  });

  function handlePreviewClick(event: MouseEvent) {
    if (!(event.target instanceof Element)) return;
    if (event.target.closest('[data-landing-section]')) return;
    landingPageEditorSelection.set(null);
  }

  let sidebarOpen = $state(true);
  let hasInitialized = $state(false);

  const savedLandingPageSettings = $derived(normalizeLandingPageSettings($currentOrg.landingpage));
  const previewTheme = $derived(
    resolvePreviewTheme(page.url.searchParams.get('theme'), savedLandingPageSettings.theme)
  );
  const previewLandingPageSettings = $derived({
    ...$landingPageSettings,
    theme: previewTheme
  });

  const authAction = $derived(getPreviewOrgLandingAuthAction($user.isLoggedIn));

  const previewSiteName = $derived($currentOrg.siteName || page.params.slug || '');

  const coursesLoaded = $derived(!previewSiteName || orgApi.publicCoursesLoadedSiteName === previewSiteName);

  const learnerAccount = $derived(getPreviewOrgLandingLearnerAccount($profile, $currentOrg));

  const previewProps = $derived.by(() =>
    buildOrgLandingPageProps($currentOrg, previewLandingPageSettings, {
      courses: orgApi.publicCourses,
      learningPaths: orgApi.publicLearningPaths,
      hasMoreCourses: orgApi.hasMorePublicCourses,
      hasMoreLearningPaths: orgApi.hasMorePublicLearningPaths,
      coursesLoaded,
      authAction,
      learnerAccount,
      heroVideo: previewLandingHeroVideo(previewLandingPageSettings.hero.video)
    })
  );

  const ThemeComponent = $derived(landingPageThemeComponents[previewTheme] ?? landingPageThemeComponents.minimal);

  $effect(() => {
    if (!previewSiteName) return;

    untrack(() => {
      void orgApi.loadPublicCoursesIfNeeded(previewSiteName);
      void orgApi.loadPublicLearningPathsIfNeeded(previewSiteName);
    });
  });

  $effect(() => {
    if (hasInitialized || !$currentOrg.id) {
      return;
    }

    $landingPageSettings = normalizeLandingPageSettings($currentOrg.landingpage);
    hasInitialized = true;
  });

  let pluginDescriptor = $state<PublicLandingPluginDescriptor | null>(null);

  $effect(() => {
    const queryTheme = page.url.searchParams.get('theme');
    const isEditingNativeQueryTheme = isLandingPageTheme(queryTheme);
    const appearance = $currentOrg.landingpage?.appearance;
    const pluginKey = appearance?.kind === 'plugin' ? `${appearance.installationId}:${appearance.templateId}` : '';

    if (isEditingNativeQueryTheme || !pluginKey || !previewSiteName) {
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
          }
        }
      } catch {
        pluginDescriptor = null;
      }
    })();
  });

  function handleClose() {
    const queryTheme = page.url.searchParams.get('theme');
    const querySuffix = isLandingPageTheme(queryTheme) ? `?theme=${encodeURIComponent(queryTheme)}` : '';
    goto(resolve(`${$currentOrgPath}/landingpage${querySuffix}`, {}));
  }
</script>

<svelte:head>
  <title>Landing Page Editor - ClassroomIO</title>
</svelte:head>

<div
  class="ui:bg-background ui:z-modal fixed inset-0 h-screen w-screen"
  in:fly={{ y: 500, duration: 500 }}
  out:fly={{ y: 500, duration: 500 }}
>
  <Sidebar.Provider bind:open={sidebarOpen} style="--sidebar-width: 360px; --sidebar-width-icon: 4rem">
    <Sidebar.Root side="left" collapsible="icon" class="h-full">
      <LandingpageEditor
        bind:settings={$landingPageSettings}
        onSave={async () => {
          const queryTheme = page.url.searchParams.get('theme');
          const isEditingNativeQueryTheme = isLandingPageTheme(queryTheme);

          const updatedLandingPage = normalizeLandingPageSettings({
            ...$landingPageSettings,
            theme: previewTheme,
            appearance: isEditingNativeQueryTheme
              ? { kind: 'native', theme: previewTheme }
              : $currentOrg.landingpage?.appearance
          });

          await orgApi.update($currentOrg.id, {
            landingpage: updatedLandingPage as AccountOrg['landingpage']
          });
        }}
        onClose={handleClose}
      />
    </Sidebar.Root>

    <Sidebar.Inset
      class="relative h-screen! w-[calc(100vw-var(--sidebar-width))] overflow-y-auto group-data-[collapsible=icon]:w-[calc(100vw-var(--sidebar-width-icon))]"
      onclick={handlePreviewClick}
    >
      <div class="absolute top-2 left-2 z-60">
        <Sidebar.Trigger variant="secondary" />
      </div>

      {#if pluginDescriptor}
        <div class="pointer-events-none">
          <PublicPluginLandingFrame
            srcUrl={pluginDescriptor.entrypointUrl}
            viewModel={projectPublicLandingPageViewModel({
              theme: pluginDescriptor.templateId,
              templateId: pluginDescriptor.templateId,
              org: { ...$currentOrg, locale: $currentOrg.settings?.language?.locale },
              landingpage: previewLandingPageSettings,
              courses: orgApi.publicCourses,
              hasMoreCourses: orgApi.hasMorePublicCourses,
              isAuthenticated: Boolean($user.isLoggedIn),
              signInLabel: authAction?.label
            })}
          />
        </div>
      {:else}
        <ThemeComponent {...previewProps} disableCourseLinks={true} />
      {/if}
    </Sidebar.Inset>
  </Sidebar.Provider>
</div>
