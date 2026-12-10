<script lang="ts">
  import { resolve } from '$app/paths';
  import { page } from '$app/state';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { BackButton } from '@cio/ui';
  import {
    HoverableItem,
    PeopleIcon,
    AnalyticsIcon,
    LandingPageIcon,
    CertificateIcon,
    SettingsIcon,
    CourseIcon,
    PathIcon
  } from '@cio/ui/custom/moving-icons';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath } from '$lib/utils/store/org';
  import SidebarIdentity from '$features/ui/sidebar/sidebar-identity.svelte';
  import IdentityStepChain from '$features/ui/sidebar/identity/identity-step-chain.svelte';
  import { SidebarSwitcherApi } from '$features/ui/sidebar/api/sidebar-switcher.svelte';
  import type {
    SidebarSwitcherConfig,
    SidebarSwitcherEntry,
    SidebarSwitcherOption
  } from '$features/ui/sidebar/utils/types';
  import { learningPathApi } from '../../api/learning-path.svelte';
  import { parsePathListFilters } from '../../utils/path-list-filters';
  import { canReuseList, isListFor, type ListScope } from '$lib/utils/functions/list-scope';
  import type { LearningPathDetail } from '../../utils/types';

  interface Props {
    path: LearningPathDetail;
  }

  let { path }: Props = $props();

  const currentPath = $derived(page.url.pathname);
  const pathsListPath = $derived(`${$currentOrgPath}/paths`);
  const basePath = $derived(`/paths/${path.publicId}`);

  const tabs = $derived([
    {
      id: 'courses',
      label: $t('learningPath.workspace.tabs.courses'),
      href: basePath,
      isActive: currentPath === basePath,
      icon: CourseIcon,
      badge: path.courses ? path.courses.length : 0
    },
    {
      id: 'certificate',
      label: $t('learningPath.workspace.tabs.certificate'),
      href: `${basePath}/certificates`,
      isActive: currentPath.startsWith(`${basePath}/certificates`),
      icon: CertificateIcon
    },
    {
      id: 'analytics',
      label: $t('learningPath.workspace.tabs.analytics'),
      href: `${basePath}/analytics`,
      isActive: currentPath.startsWith(`${basePath}/analytics`),
      icon: AnalyticsIcon
    },
    {
      id: 'landing',
      label: $t('learningPath.workspace.tabs.landing'),
      href: `${basePath}/landingpage`,
      isActive: currentPath.startsWith(`${basePath}/landingpage`),
      icon: LandingPageIcon
    },
    {
      id: 'people',
      label: $t('learningPath.workspace.tabs.people'),
      href: `${basePath}/people`,
      isActive: currentPath.startsWith(`${basePath}/people`),
      icon: PeopleIcon
    },
    {
      id: 'settings',
      label: $t('learningPath.workspace.tabs.settings'),
      href: `${basePath}/settings`,
      isActive: currentPath.startsWith(`${basePath}/settings`),
      icon: SettingsIcon
    }
  ]);

  const courseCount = $derived(path.courses?.length ?? 0);
  const identityMeta = $derived(
    [
      $t('learningPath.sidebar.courses', { count: courseCount }),
      path.sequentialUnlock ? $t('learningPath.sidebar.unlock_in_order') : ''
    ]
      .filter(Boolean)
      .join(' · ')
  );

  const PATH_SWITCH_KEEPS_PAGE = ['setup', 'certificates', 'analytics', 'landingpage', 'people', 'settings'];

  const switcherApi = new SidebarSwitcherApi();
  const currentPathPage = $derived(currentPath.match(/^\/paths\/[^/]+\/([^/?#]+)/)?.[1] ?? '');

  function getSwitchPathHref(publicId: string) {
    const keptPage = PATH_SWITCH_KEEPS_PAGE.includes(currentPathPage) ? currentPathPage : '';

    return keptPage ? `/paths/${publicId}/${keptPage}` : `/paths/${publicId}`;
  }

  const orgPathScope = $derived<ListScope>({ orgId: $currentOrg.id, query: '' });

  const storedPathEntries = $derived.by((): SidebarSwitcherEntry[] | null => {
    if (!isListFor(learningPathApi.pathsScope, orgPathScope)) return null;

    return learningPathApi.paths.map((listedPath) => ({
      id: listedPath.publicId ?? listedPath.id,
      title: listedPath.name
    }));
  });

  const pathEntries = $derived(switcherApi.searchTerm ? switcherApi.searchEntries : storedPathEntries);

  const switcherOptions = $derived<SidebarSwitcherOption[] | null>(
    pathEntries?.map((entry) => ({ ...entry, href: getSwitchPathHref(entry.id) })) ?? null
  );

  function loadPaths() {
    const organizationId = $currentOrg.id;
    switcherApi.clearSearch();

    void switcherApi.ensureList(
      () => canReuseList(learningPathApi.pathsScope, orgPathScope, learningPathApi.paths.length),
      async () => {
        const defaultFilters = parsePathListFilters(new URLSearchParams());
        await learningPathApi.listPaths(organizationId, defaultFilters, 1);

        return learningPathApi.lastError === null;
      }
    );
  }

  function searchPaths(search: string) {
    void switcherApi.searchLearningPaths($currentOrg.id, search);
  }

  const pathSwitcher = $derived<SidebarSwitcherConfig>({
    switchLabel: $t('learningPath.sidebar.switch'),
    searchPlaceholder: $t('learningPath.sidebar.search'),
    footerLabel: $t('learningPath.sidebar.back_to_list'),
    footerHref: pathsListPath,
    currentId: path.publicId,
    options: switcherOptions,
    failed: switcherApi.failed,
    onOpen: loadPaths,
    onSearch: searchPaths
  });
</script>

<Sidebar.Group class="pt-0!">
  <BackButton
    href={resolve(pathsListPath, {})}
    label={$t('learningPath.sidebar.back_to_list')}
    class="mt-2 px-2! py-2!"
  />

  <SidebarIdentity
    icon={PathIcon}
    label={$t('learningPath.sidebar.label')}
    title={path.name}
    meta={identityMeta}
    switcher={pathSwitcher}
  >
    {#snippet particles()}
      <IdentityStepChain steps={courseCount} x={16} y={-28} delay={0.2} />
    {/snippet}
  </SidebarIdentity>

  <Sidebar.Menu>
    {#each tabs as tab (tab.id)}
      <Sidebar.MenuItem>
        <Sidebar.MenuButton tooltipContent={tab.label} isActive={tab.isActive}>
          {#snippet child({ props })}
            <HoverableItem>
              {#snippet children(isHovered)}
                <a href={resolve(tab.href, {})} {...props}>
                  <tab.icon {isHovered} size={16} />
                  <span>{tab.label}</span>
                  {#if tab.badge !== undefined && tab.badge > 0}
                    <span class="ui:text-muted-foreground ml-auto text-xs tabular-nums">
                      {tab.badge}
                    </span>
                  {/if}
                </a>
              {/snippet}
            </HoverableItem>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    {/each}
  </Sidebar.Menu>
</Sidebar.Group>
