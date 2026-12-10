<script lang="ts">
  import { page } from '$app/state';
  import { resolve } from '$app/paths';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { BackButton } from '@cio/ui';
  import {
    HoverableItem,
    NewsFeedIcon,
    CourseIcon,
    PeopleIcon,
    AnalyticsIcon,
    PremiumIcon,
    SettingsIcon,
    GoalIcon
  } from '@cio/ui/custom/moving-icons';
  import { t } from '$lib/utils/functions/translations';
  import { currentOrg, currentOrgPath, isOrgAdmin, isStudentLimitReached } from '$lib/utils/store/org';
  import { isStudentExperience } from '$lib/utils/store/app';
  import { profile } from '$lib/utils/store/user';
  import { cohortApi } from '$features/cohort/api';
  import { ENROLLED_COHORTS_SCOPE_QUERY } from '$features/cohort/api/cohort.svelte';
  import { canReuseList, isListFor, type ListScope } from '$lib/utils/functions/list-scope';
  import { ROLE } from '@cio/utils/constants';
  import SidebarIdentity from '$features/ui/sidebar/sidebar-identity.svelte';
  import IdentityChip from '$features/ui/sidebar/identity/identity-chip.svelte';
  import LearningEntityIcon from '$features/ui/learning-entity-icon.svelte';
  import { SidebarSwitcherApi } from '$features/ui/sidebar/api/sidebar-switcher.svelte';
  import type { SidebarSwitcherConfig, SidebarSwitcherOption } from '$features/ui/sidebar/utils/types';

  interface Props {
    path: string;
    id: string;
  }

  let { path, id }: Props = $props();

  const currentPath = $derived(path || page.url.pathname);
  const isLmsCohortContext = $derived(page.url.searchParams.get('source') === 'lms' || $isStudentExperience);
  const cohortsListPath = $derived(isLmsCohortContext ? '/lms/cohorts' : `${$currentOrgPath}/cohorts`);

  const currentMemberRole = $derived(cohortApi.members.find((m) => m.profileId === $profile.id)?.roleId ?? null);

  // Admin + Tutor can manage members; org admins always can
  const canManageMembers = $derived(
    $isOrgAdmin === true || (currentMemberRole !== null && currentMemberRole <= ROLE.TUTOR)
  );

  // Only Admins and org admins can access settings
  const canManageSettings = $derived($isOrgAdmin === true || currentMemberRole === ROLE.ADMIN);

  const navItems = $derived(
    [
      {
        id: 'newsfeed',
        title: $t('cohorts.sidebar.newsfeed') || 'Newsfeed',
        url: `/cohorts/${id}/newsfeed`,
        isActive: currentPath.endsWith('/newsfeed'),
        icon: NewsFeedIcon,
        show: () => true
      },
      {
        id: 'courses',
        title: $t('cohorts.sidebar.courses') || 'Courses',
        url: `/cohorts/${id}/courses`,
        isActive: currentPath.endsWith('/courses'),
        icon: CourseIcon,
        show: () => true
      },
      {
        id: 'people',
        title: $t('cohorts.sidebar.people') || 'People',
        url: `/cohorts/${id}/people`,
        isActive: currentPath.endsWith('/people'),
        icon: PeopleIcon,
        show: () => canManageMembers
      },
      {
        id: 'analytics',
        title: $t('cohorts.sidebar.analytics'),
        url: `/cohorts/${id}/analytics`,
        isActive: currentPath.endsWith('/analytics'),
        icon: AnalyticsIcon,
        show: () => canManageMembers
      },
      {
        id: 'settings',
        title: $t('cohorts.sidebar.settings') || 'Settings',
        url: `/cohorts/${id}/settings`,
        isActive: currentPath.endsWith('/settings'),
        icon: SettingsIcon,
        show: () => canManageSettings
      }
    ].filter((item) => item.show())
  );

  const studentCount = $derived(cohortApi.members.filter((member) => member.roleId === ROLE.STUDENT).length);
  const courseCount = $derived(cohortApi.courses.length);
  const identityMeta = $derived(
    [
      $t('cohorts.sidebar.identity.students', { count: studentCount }),
      $t('cohorts.sidebar.identity.courses', { count: courseCount })
    ].join(' · ')
  );

  const COHORT_SWITCH_KEEPS_PAGE = ['newsfeed', 'courses'];
  const COHORT_ADMIN_SWITCH_KEEPS_PAGE = ['people', 'analytics', 'settings'];

  const switcherApi = new SidebarSwitcherApi();
  const currentCohortPage = $derived(currentPath.match(/^\/cohorts\/[^/]+\/([^/?#]+)/)?.[1] ?? '');
  const switchSearchSuffix = $derived(page.url.searchParams.get('source') === 'lms' ? '?source=lms' : '');

  function getSwitchCohortHref(cohortId: string) {
    const keepsPage =
      COHORT_SWITCH_KEEPS_PAGE.includes(currentCohortPage) ||
      ($isOrgAdmin === true && COHORT_ADMIN_SWITCH_KEEPS_PAGE.includes(currentCohortPage));
    const targetPage = keepsPage ? currentCohortPage : 'newsfeed';

    return `/cohorts/${cohortId}/${targetPage}${switchSearchSuffix}`;
  }

  const cohortListScope = $derived<ListScope>({
    orgId: $currentOrg.id,
    query: isLmsCohortContext ? ENROLLED_COHORTS_SCOPE_QUERY : ''
  });

  const switcherOptions = $derived.by((): SidebarSwitcherOption[] | null => {
    if (!isListFor(cohortApi.cohortsScope, cohortListScope)) return null;

    return cohortApi.cohorts.map((cohort) => ({
      id: cohort.id,
      title: cohort.name,
      href: getSwitchCohortHref(cohort.id)
    }));
  });

  function loadCohorts() {
    void switcherApi.ensureList(
      () => canReuseList(cohortApi.cohortsScope, cohortListScope, cohortApi.cohorts.length),
      async () => {
        if (isLmsCohortContext) {
          await cohortApi.listEnrolledCohorts();
        } else {
          await cohortApi.listCohorts();
        }

        return cohortApi.lastError === null;
      }
    );
  }

  const cohortSwitcher = $derived<SidebarSwitcherConfig>({
    switchLabel: $t('cohorts.sidebar.identity.switch'),
    searchPlaceholder: $t('cohorts.sidebar.identity.search'),
    footerLabel: $t('cohorts.sidebar.identity.back_to_list'),
    footerHref: cohortsListPath,
    currentId: id,
    options: switcherOptions,
    failed: switcherApi.failed,
    onOpen: loadCohorts
  });
</script>

<Sidebar.Group class="pt-0!">
  <BackButton
    href={resolve(cohortsListPath, {})}
    label={$t('cohorts.sidebar.identity.back_to_list')}
    class="mt-2 px-2! py-2!"
  />

  <SidebarIdentity
    icon={GoalIcon}
    label={$t('cohorts.sidebar.identity.label')}
    title={cohortApi.cohort?.name}
    meta={identityMeta}
    switcher={cohortSwitcher}
  >
    {#snippet particles()}
      <IdentityChip x={-10} y={-27} rotate={-6}>
        <img src="/images/avatar.svg" alt="" class="size-3 rounded-full" />
        {studentCount}
      </IdentityChip>
      <IdentityChip x={30} y={-28} rotate={6} delay={0.1}>
        <LearningEntityIcon type="course" size={12} />
        {courseCount}
      </IdentityChip>
    {/snippet}
  </SidebarIdentity>

  <Sidebar.Menu>
    {#each navItems as item (item.id)}
      <Sidebar.MenuItem>
        <Sidebar.MenuButton tooltipContent={item.title} isActive={item.isActive}>
          {#snippet child({ props })}
            <HoverableItem>
              {#snippet children(isHovered)}
                {@const Icon = item.icon}
                <a href={resolve(item.url, {})} {...props}>
                  <Icon {isHovered} size={16} />
                  <span>{item.title}</span>
                  {#if item.id === 'people' && $isStudentLimitReached}
                    <PremiumIcon {isHovered} size={16} class="ui:text-primary ml-auto" />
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

<style>
  a {
    text-decoration: none;
  }
</style>
