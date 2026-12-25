<script lang="ts">
  import { page } from '$app/state';
  import { goto } from '$app/navigation';
  import { resolve } from '$app/paths';
  import { Badge } from '@cio/ui/base/badge';
  import Plus from '@lucide/svelte/icons/plus';
  import * as Sidebar from '@cio/ui/base/sidebar';
  import { BackButton } from '@cio/ui';

  import TableOfContentsIcon from '@lucide/svelte/icons/table-of-contents';
  import {
    AnalyticsIcon,
    AttendanceIcon,
    CourseIcon,
    BotIcon,
    CertificateIcon,
    ContentIcon,
    HoverableItem,
    LandingPageIcon,
    MarksIcon,
    NewsFeedIcon,
    PackageCheckIcon,
    PeopleIcon,
    ZapIcon,
    SettingsIcon,
    ShieldCheckIcon,
    SubmissionIcon
  } from '@cio/ui/custom/moving-icons';
  import { ContentType } from '@cio/utils/constants/content';
  import { contentCreateStoreUtils, contentEditingStore } from '$features/course/components/content/store';
  import { openAddContentModal } from '$features/course/components/content/open-content-create';
  import { getCourseContent, getContentRoute, getCourseProgress } from '$features/course/utils/content';
  import CourseContentTree from './course-content-tree.svelte';
  import ContentCountBadges from '../content-count-badges.svelte';

  import { NAV_IDS } from './constants';
  import { courseApi } from '$features/course/api';
  import { complianceApi } from '$features/course/api/compliance.svelte';
  import {
    DEFAULT_COMPLIANCE_SETTINGS,
    getComplianceStatusVariant,
    getLearnerComplianceLine
  } from '$features/course/utils/compliance-utils';
  import { profile } from '$lib/utils/store/user';
  import { courseOriginStore } from '$features/course/store/course-origin.svelte';
  import { learnerPathStore } from '$features/learning-path/api/learning-path.svelte';
  import { PluginIcon, PluginSlotRenderer, pluginsApi } from '$features/plugins';
  import type { ResolvedContributionItem } from '$features/plugins/utils/types';
  import { t } from '$lib/utils/functions/translations';
  import { IS_AI_ENABLED } from '$lib/utils/constants/ai';
  import { currentOrg, isStudentLimitReached, currentOrgPath } from '$lib/utils/store/org';
  import { isStudentExperience } from '$lib/utils/store/app';
  import {
    getNavItemRoute,
    getLessonsRoute,
    getPathPublicIdFromPath,
    getSingleActivityNavLabelKey
  } from '$features/course/utils/functions';
  import { isSingleActivityCourse } from '$features/course/utils/course-format';
  import { useSidebar } from '@cio/ui/base/sidebar';
  import { IconButton } from '@cio/ui/custom/icon-button';
  import ChevronRightIcon from '@lucide/svelte/icons/chevron-right';
  import SidebarIdentity from '$features/ui/sidebar/sidebar-identity.svelte';
  import IdentityChip from '$features/ui/sidebar/identity/identity-chip.svelte';
  import LearningEntityIcon from '$features/ui/learning-entity-icon.svelte';
  import { SidebarSwitcherApi } from '$features/ui/sidebar/api/sidebar-switcher.svelte';
  import { coursesApi, ENROLLED_STANDALONE_SCOPE_QUERY } from '$features/course/api/courses.svelte';
  import { ORG_COURSES_PAGE_SIZE } from '$features/course/utils/course-list-filters';
  import { canReuseList, isListFor, type ListScope } from '$lib/utils/functions/list-scope';
  import type {
    SidebarSwitcherConfig,
    SidebarSwitcherEntry,
    SidebarSwitcherOption
  } from '$features/ui/sidebar/utils/types';
  import { getStudentCourseContinuePath } from '$features/course/utils/student-course-navigation';

  interface Props {
    path: string;
    id: string;
    isStudent?: boolean;
  }

  let { path, id, isStudent = false }: Props = $props();

  const coursesListPath = $derived($isStudentExperience ? '/lms/mylearning' : `${$currentOrgPath}/courses`);
  const mirrorPublicId = $derived(getPathPublicIdFromPath(path));

  const currentPath = $derived(path || page.url.pathname);
  const lessonsRoute = $derived(getLessonsRoute(id));
  const isOnContentRoute = $derived(
    currentPath.includes('/lessons') ||
      currentPath.includes('/exercises') ||
      currentPath.includes('/activities') ||
      currentPath === lessonsRoute
  );

  const isSingleActivity = $derived(isSingleActivityCourse(courseApi.course));
  const singleActivityItem = $derived.by(() => {
    if (!isSingleActivity) return null;

    const items = contentData.grouped ? contentData.sections.flatMap((section) => section.items) : contentData.items;

    return items.find((item) => item.type === ContentType.Activity) ?? null;
  });
  const singleActivityKind = $derived.by(() => {
    const kind = (singleActivityItem as { activityKind?: unknown } | null)?.activityKind;

    return typeof kind === 'string' ? kind : null;
  });
  const scormPackageRoute = $derived.by(() => {
    if (!singleActivityItem) return lessonsRoute;

    return getContentRoute(id, singleActivityItem);
  });

  let contentTreeCollapsed = $state(false);
  let trackedContentKey = $state('');
  let loadedPluginNavigationKey = '';
  let pluginNavigationContributions = $state<ResolvedContributionItem[]>([]);
  const activeInstallationIds = $derived(
    pluginsApi.installations
      .filter((inst) => inst.status === 'active')
      .map((inst) => inst.id)
      .sort()
      .join(',')
  );

  const contentData = $derived(getCourseContent(courseApi.course));
  const sidebar = useSidebar();
  const contentCount = $derived.by(() => {
    const contentItems = contentData.grouped
      ? contentData.sections.flatMap((section) => section.items)
      : contentData.items;
    const lessons = contentItems.filter((item) => item.type === ContentType.Lesson).length;
    const exercises = contentItems.filter((item) => item.type === ContentType.Exercise).length;
    const activities = contentItems.filter((item) => item.type === ContentType.Activity).length;

    return {
      lessons,
      exercises,
      activities,
      total: lessons + exercises + activities
    };
  });
  const showContentCount = $derived(sidebar.open && !sidebar.isMobile && contentCount.total > 0);
  const isContentTreeExpanded = $derived(!contentTreeCollapsed);
  const isComplianceCourse = $derived(courseApi.course?.type === 'COMPLIANCE');
  const courseOrganizationId = $derived(courseApi.course?.group?.organizationId ?? '');
  const pluginNavigationItems = $derived(
    pluginNavigationContributions
      .filter((item) => {
        if (item.target !== 'course.navigation' || !item.page) return false;

        const installation = pluginsApi.installations.find((inst) => inst.id === item.installationId);
        if (installation && installation.status !== 'active') return false;

        return true;
      })
      .map((item) => {
        const routeKey = item.pluginSlug ?? item.pluginId;
        const url = `/courses/${id}/plugins/${routeKey}/${item.page}`;

        return {
          id: `${item.pluginId}:${item.contributionId}`,
          title: item.title,
          iconUrl: item.iconUrl ?? null,
          url,
          isActive: currentPath === url
        };
      })
  );

  const navItems = $derived(
    [
      {
        id: NAV_IDS.NEWS_FEED,
        title: $t('course.navItems.nav_news_feed'),
        url: getNavItemRoute(id),
        isActive: currentPath === getNavItemRoute(id),
        show() {
          return isStudent ? $currentOrg.customization?.['course']?.['newsfeed'] : true;
        },
        icon: getNavIcon(NAV_IDS.NEWS_FEED)
      },
      {
        id: NAV_IDS.LESSONS,
        title: isSingleActivity
          ? $t(getSingleActivityNavLabelKey(singleActivityKind))
          : $t('course.navItems.nav_content'),
        url: isSingleActivity ? scormPackageRoute : lessonsRoute,
        isActive: isSingleActivity ? currentPath.includes('/activities') : isOnContentRoute,
        isLesson: true,
        isPackage: isSingleActivity,
        icon: getNavIcon(NAV_IDS.LESSONS)
      },
      {
        id: NAV_IDS.CERTIFICATES,
        title: $t('course.navItems.nav_certificates'),
        url: getNavItemRoute(id, 'certificates'),
        isActive: currentPath === getNavItemRoute(id, 'certificates'),
        icon: getNavIcon(NAV_IDS.CERTIFICATES)
      },
      {
        id: NAV_IDS.ANALYTICS,
        title: $t('course.navItems.nav_analytics'),
        url: getNavItemRoute(id, 'analytics', '/courses'),
        isActive: currentPath === getNavItemRoute(id, 'analytics', '/courses'),
        show() {
          if (courseApi.course?.isTemplate) return false;
          return !isStudent;
        },
        icon: getNavIcon(NAV_IDS.ANALYTICS)
      },
      {
        id: NAV_IDS.ATTENDANCE,
        title: $t('course.navItems.nav_attendance'),
        url: getNavItemRoute(id, 'attendance'),
        isActive: currentPath === getNavItemRoute(id, 'attendance'),
        show() {
          if (courseApi.course?.type !== 'LIVE_CLASS') return false;
          return true;
        },
        icon: getNavIcon(NAV_IDS.ATTENDANCE)
      },
      {
        id: NAV_IDS.SUBMISSIONS,
        title: $t('course.navItems.nav_submissions'),
        url: getNavItemRoute(id, 'submissions', '/courses'),
        isActive: currentPath === getNavItemRoute(id, 'submissions', '/courses'),
        show() {
          if (courseApi.course?.isTemplate) return false;
          if (isStudent) return false;
          if (isSingleActivity) return false;

          return courseApi.course?.canGrade === true;
        },
        icon: getNavIcon(NAV_IDS.SUBMISSIONS)
      },
      {
        id: NAV_IDS.MARKS,
        title: $t('course.navItems.nav_marks'),
        url: getNavItemRoute(id, 'marks'),
        isActive: currentPath === getNavItemRoute(id, 'marks'),
        show() {
          if (courseApi.course?.isTemplate) return false;
          if (isSingleActivity) return false;
          return isStudent ? ($currentOrg.customization?.['course']?.['grading'] ?? false) : true;
        },
        icon: getNavIcon(NAV_IDS.MARKS)
      },
      {
        id: NAV_IDS.COMPLIANCE,
        title: $t('course.navItems.nav_compliance'),
        url: getNavItemRoute(id, 'compliance'),
        isActive: currentPath === getNavItemRoute(id, 'compliance'),
        show() {
          return courseApi.course?.type === 'COMPLIANCE';
        },
        icon: getNavIcon(NAV_IDS.COMPLIANCE)
      },
      {
        id: NAV_IDS.LANDING_PAGE,
        title: $t('course.navItems.nav_landing_page'),
        url: getNavItemRoute(id, 'landingpage', '/courses'),
        isActive: currentPath === getNavItemRoute(id, 'landingpage', '/courses'),
        show() {
          return !isStudent;
        },
        icon: getNavIcon(NAV_IDS.LANDING_PAGE)
      },
      {
        id: NAV_IDS.PEOPLE,
        title: $t('course.navItems.nav_people'),
        url: getNavItemRoute(id, 'people', '/courses'),
        isActive: currentPath === getNavItemRoute(id, 'people', '/courses'),
        show() {
          if (courseApi.course?.isTemplate) return false;
          return !isStudent;
        },
        icon: getNavIcon(NAV_IDS.PEOPLE)
      },
      {
        id: NAV_IDS.AI_ASSISTANT,
        title: $t('course.navItems.nav_ai_tutor'),
        url: getNavItemRoute(id, 'ai-tutor', '/courses'),
        isActive: currentPath === getNavItemRoute(id, 'ai-tutor', '/courses'),
        show() {
          return !isStudent && IS_AI_ENABLED;
        },
        icon: getNavIcon(NAV_IDS.AI_ASSISTANT)
      },
      {
        id: NAV_IDS.SETTINGS,
        title: $t('course.navItems.nav_settings'),
        url: getNavItemRoute(id, 'settings', '/courses'),
        isActive: currentPath === getNavItemRoute(id, 'settings', '/courses'),
        show() {
          return !isStudent;
        },
        icon: getNavIcon(NAV_IDS.SETTINGS)
      }
    ].filter((item) => !item.show || item.show())
  );

  const courseOrigin = $derived(courseOriginStore.getFor(id));

  const backLink = $derived.by(() => {
    if (mirrorPublicId) {
      return { href: `/lms/paths/${mirrorPublicId}`, label: $t('course.sidebar.back_to_path') };
    }

    if (courseOrigin) {
      const labelKey = courseOrigin.kind === 'cohort' ? 'course.sidebar.back_to_cohort' : 'course.sidebar.back_to_path';

      return { href: courseOrigin.href, label: $t(labelKey) };
    }

    return { href: coursesListPath, label: $t('course.sidebar.identity.back_to_list') };
  });

  const DAY_COUNT_REFRESH_MS = 5 * 60 * 1000;
  let now = $state(new Date());

  const learnerComplianceRecord = $derived.by(() => {
    if (!isStudent || !isComplianceCourse) return null;

    const record = complianceApi.learnerHistory?.currentRecord;
    const isCurrentLearnerRecord = record?.courseId === courseApi.course?.id && record?.profileId === $profile.id;

    return isCurrentLearnerRecord ? record : null;
  });
  const complianceStatusLabel = $derived(
    learnerComplianceRecord ? $t(`course.navItem.compliance.status.${learnerComplianceRecord.status}`) : ''
  );
  const complianceBadgeLabel = $derived(complianceStatusLabel || $t('course.sidebar.compliance.title'));
  const complianceLine = $derived.by(() => {
    if (!learnerComplianceRecord) return '';

    const gracePeriodDays =
      courseApi.course?.compliance?.gracePeriodDays ?? DEFAULT_COMPLIANCE_SETTINGS.gracePeriodDays;

    return getLearnerComplianceLine(learnerComplianceRecord, gracePeriodDays, now, {
      formatDate: (value) => new Intl.DateTimeFormat('en-US', { dateStyle: 'medium' }).format(new Date(value)),
      translate: (key, values) => $t(key, values)
    });
  });

  const identityMeta = $derived.by(() => {
    if (complianceLine) return complianceLine;

    if (isStudent) {
      const progress = getCourseProgress(courseApi.course);

      return progress.total > 0
        ? $t('course.sidebar.progress.completed', { completed: progress.completed, total: progress.total })
        : '';
    }

    const parts = [
      contentCount.lessons > 0 ? $t('course.sidebar.identity.lessons', { count: contentCount.lessons }) : '',
      contentCount.exercises > 0 ? $t('course.sidebar.identity.exercises', { count: contentCount.exercises }) : '',
      contentCount.activities > 0 ? $t('course.sidebar.identity.activities', { count: contentCount.activities }) : ''
    ];

    return parts.filter(Boolean).join(' · ');
  });

  const COURSE_SWITCH_KEEPS_PAGE = [
    'settings',
    'people',
    'marks',
    'analytics',
    'certificates',
    'submissions',
    'landingpage',
    'ai-tutor'
  ];

  const COURSE_TYPE_SWITCH_KEEPS_PAGE: Record<string, string> = {
    attendance: 'LIVE_CLASS',
    compliance: 'COMPLIANCE'
  };

  const switcherApi = new SidebarSwitcherApi();
  const studentPathNodes = $derived(isStudent ? (learnerPathStore.pathContext?.nodes ?? null) : null);
  const isStudentPathMissing = $derived(isStudent && !!mirrorPublicId && !studentPathNodes);
  const isWaitingForStudentPath = $derived(isStudentPathMissing && !learnerPathStore.pathContextSettled);
  const hasStudentPathFailed = $derived(isStudentPathMissing && learnerPathStore.pathContextSettled);
  const currentCoursePage = $derived(currentPath.match(/\/courses\/[^/]+\/([^/?#]+)/)?.[1] ?? '');

  function getKeptCoursePage(targetCourseType: string | null | undefined) {
    if (COURSE_SWITCH_KEEPS_PAGE.includes(currentCoursePage)) return currentCoursePage;

    const requiredCourseType = COURSE_TYPE_SWITCH_KEEPS_PAGE[currentCoursePage];
    if (requiredCourseType && requiredCourseType === targetCourseType) return currentCoursePage;

    return undefined;
  }

  function getSwitchCourseHref(entry: SidebarSwitcherEntry) {
    if (isStudent) return getStudentCourseContinuePath(entry.id);

    return getNavItemRoute(entry.id, getKeptCoursePage(entry.courseType), '/courses');
  }

  const orgCourseScope = $derived<ListScope>({ orgId: $currentOrg.id, query: '' });
  const studentCourseScope = $derived<ListScope>({ orgId: $currentOrg.id, query: ENROLLED_STANDALONE_SCOPE_QUERY });

  const storedCourseEntries = $derived.by((): SidebarSwitcherEntry[] | null => {
    if (isStudent) {
      if (!isListFor(coursesApi.enrolledCoursesScope, studentCourseScope)) return null;

      return coursesApi.enrolledCourses.map((course) => ({ id: course.id, title: course.title }));
    }

    if (!isListFor(coursesApi.orgCoursesScope, orgCourseScope)) return null;

    return coursesApi.orgCourses.map((course) => ({ id: course.id, title: course.title, courseType: course.type }));
  });

  const courseEntries = $derived(switcherApi.searchTerm ? switcherApi.searchEntries : storedCourseEntries);

  const switcherOptions = $derived.by((): SidebarSwitcherOption[] | null => {
    if (studentPathNodes) {
      return studentPathNodes.map((node) => ({
        id: node.courseId,
        title: node.title,
        href: node.href,
        isLocked: node.state === 'LOCKED'
      }));
    }

    if (isStudentPathMissing) return null;

    return courseEntries?.map((entry) => ({ ...entry, href: getSwitchCourseHref(entry) })) ?? null;
  });

  function loadSwitcherOptions() {
    switcherApi.clearSearch();

    if (hasStudentPathFailed) {
      void learnerPathStore.loadPathContext(id, mirrorPublicId ?? undefined);
      return;
    }

    if (studentPathNodes || isWaitingForStudentPath) return;

    if (isStudent) {
      void switcherApi.ensureList(
        () => canReuseList(coursesApi.enrolledCoursesScope, studentCourseScope, coursesApi.enrolledCourses.length),
        async () => !!(await coursesApi.getEnrolledCourses({ nonPathOnly: true }))
      );
      return;
    }

    void switcherApi.ensureList(
      () => canReuseList(coursesApi.orgCoursesScope, orgCourseScope, coursesApi.orgCourses.length),
      async () => !!(await coursesApi.getOrgCoursesPage({ page: 1, limit: ORG_COURSES_PAGE_SIZE }))
    );
  }

  const courseSwitcher = $derived<SidebarSwitcherConfig>({
    switchLabel: $t('course.sidebar.identity.switch'),
    searchPlaceholder: $t('course.sidebar.identity.search'),
    footerLabel: $t('course.sidebar.identity.back_to_list'),
    footerHref: coursesListPath,
    currentId: id,
    options: switcherOptions,
    failed: hasStudentPathFailed || (!isStudentPathMissing && !studentPathNodes && switcherApi.failed),
    onOpen: loadSwitcherOptions,
    onSearch: isStudent ? undefined : (search) => void switcherApi.searchOrgCourses(search)
  });

  $effect(() => {
    if (!learnerComplianceRecord) return;

    const timer = setInterval(() => (now = new Date()), DAY_COUNT_REFRESH_MS);

    return () => clearInterval(timer);
  });

  $effect(() => {
    const courseId = courseApi.course?.id;
    const profileId = $profile.id;

    if (!isStudent || !isComplianceCourse || !courseId || !profileId || courseApi.course?.pathLock) return;

    void complianceApi.ensureLearnerHistory(courseId, profileId);
  });

  $effect(() => {
    const contentKey = `${id}${currentPath}`;

    if (contentKey === trackedContentKey) {
      return;
    }

    trackedContentKey = contentKey;
    contentTreeCollapsed = false;
  });

  $effect(() => {
    const organizationId = $currentOrg.id;
    if (!organizationId || !courseOrganizationId || organizationId !== courseOrganizationId) {
      loadedPluginNavigationKey = '';
      pluginNavigationContributions = [];
      return;
    }

    const key = `${organizationId}:${id}:${activeInstallationIds}`;
    if (key === loadedPluginNavigationKey) return;

    const scopePrefix = `${organizationId}:${id}:`;
    if (!loadedPluginNavigationKey.startsWith(scopePrefix)) {
      pluginNavigationContributions = [];
    }

    loadedPluginNavigationKey = key;
    void pluginsApi.listOrgContributions(organizationId, 'course.navigation').then((items) => {
      if (key === loadedPluginNavigationKey && $currentOrg.id === organizationId) {
        pluginNavigationContributions = items;
      }
    });
  });
  function handleContentNavClick() {
    contentTreeCollapsed = false;
  }

  function handleContentTreeToggle(event: MouseEvent) {
    event.preventDefault();
    event.stopPropagation();
    contentTreeCollapsed = !contentTreeCollapsed;
  }

  function openSectionEditor(courseId: string, sectionId: string) {
    goto(resolve(`/courses/${courseId}/lessons`, {}));
    contentCreateStoreUtils.close();
    contentEditingStore.set(sectionId);
  }

  function getNavIcon(id: string) {
    if (!id) return null;

    if (id === NAV_IDS.SECTION) {
      return TableOfContentsIcon;
    } else if (id === NAV_IDS.NEWS_FEED) {
      return NewsFeedIcon;
    } else if (id === NAV_IDS.LESSONS) {
      return isSingleActivity ? PackageCheckIcon : ContentIcon;
    } else if (id === NAV_IDS.ATTENDANCE) {
      return AttendanceIcon;
    } else if (id === NAV_IDS.SUBMISSIONS) {
      return SubmissionIcon;
    } else if (id === NAV_IDS.MARKS) {
      return MarksIcon;
    } else if (id === NAV_IDS.COMPLIANCE) {
      return ShieldCheckIcon;
    } else if (id === NAV_IDS.PEOPLE) {
      return PeopleIcon;
    } else if (id === NAV_IDS.ANALYTICS) {
      return AnalyticsIcon;
    } else if (id === NAV_IDS.LANDING_PAGE) {
      return LandingPageIcon;
    } else if (id === NAV_IDS.CERTIFICATES) {
      return CertificateIcon;
    } else if (id === NAV_IDS.SETTINGS) {
      return SettingsIcon;
    } else if (id === NAV_IDS.AI_ASSISTANT) {
      return BotIcon;
    }

    return null;
  }
</script>

<Sidebar.Group class="pt-0!">
  <BackButton href={resolve(backLink.href, {})} label={backLink.label} class="mt-2 px-2! py-2!" />

  <SidebarIdentity
    icon={CourseIcon}
    label={$t('course.sidebar.identity.label')}
    title={courseApi.course?.title}
    meta={identityMeta}
    switcher={courseSwitcher}
    labelBadgeText={isComplianceCourse ? complianceBadgeLabel : ''}
  >
    {#snippet labelBadge()}
      {#if isComplianceCourse}
        <Badge
          variant={learnerComplianceRecord ? getComplianceStatusVariant(learnerComplianceRecord.status) : 'success'}
          class="px-1.5! py-0! text-[10px]!"
        >
          {complianceBadgeLabel}
        </Badge>
      {/if}
    {/snippet}
    {#snippet particles()}
      {#if contentCount.lessons > 0}
        <IdentityChip x={-10} y={-27} rotate={-6}>
          <LearningEntityIcon type="lesson" size={12} />
          {contentCount.lessons}
        </IdentityChip>
      {/if}
      {#if contentCount.exercises > 0}
        <IdentityChip x={30} y={-28} rotate={6} delay={0.1}>
          <LearningEntityIcon type="exercise" size={12} />
          {contentCount.exercises}
        </IdentityChip>
      {/if}
      {#if contentCount.activities > 0}
        <IdentityChip x={70} y={-27} rotate={-4} delay={0.2}>
          <LearningEntityIcon type="activity" size={12} />
          {contentCount.activities}
        </IdentityChip>
      {/if}
    {/snippet}
  </SidebarIdentity>

  <Sidebar.Menu>
    {#each navItems as item (item.id)}
      {#if item.isPackage}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton tooltipContent={item.title} isActive={item.isActive}>
            {#snippet child({ props })}
              <HoverableItem>
                {#snippet children(isHovered)}
                  {@const Icon = item.icon}
                  <a href={resolve(item.url, {})} data-testid="course-nav-package" {...props}>
                    {#if Icon}
                      <Icon {isHovered} size={16} />
                    {/if}
                    <span>{item.title}</span>
                  </a>
                {/snippet}
              </HoverableItem>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {:else if item.isLesson}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton tooltipContent={item.title} isActive={item.isActive}>
            {#snippet child({ props })}
              <HoverableItem class="">
                {#snippet children(isHovered)}
                  <a
                    href={resolve(item.url, {})}
                    data-testid="course-content-nav"
                    {...props}
                    onclick={handleContentNavClick}
                  >
                    {#if item.icon}
                      {@const Icon = item.icon}
                      <Icon size={16} {isHovered} />
                    {/if}

                    <span>{item.title}</span>

                    <div class="ml-auto flex items-center gap-2">
                      {#if !isStudent}
                        <IconButton
                          variant="ghost"
                          size="icon-2xs"
                          class="ui:text-muted-foreground ui:hover:text-foreground transition-opacity duration-150 {isHovered
                            ? 'opacity-100'
                            : 'opacity-0'}"
                          aria-label={$t('course.navItem.lessons.add_content')}
                          aria-keyshortcuts="Control+Shift+N"
                          tooltip={$t('course.navItem.lessons.add_content')}
                          shortcut={['Ctrl', '⇧', 'N']}
                          onclick={(event) => {
                            event.preventDefault();
                            event.stopPropagation();
                            openAddContentModal(id);
                          }}
                        >
                          <Plus class="size-3.5" />
                        </IconButton>
                      {/if}
                      {#if showContentCount && !item.isPackage}
                        <ContentCountBadges
                          lessons={contentCount.lessons}
                          exercises={contentCount.exercises}
                          activities={contentCount.activities}
                        />
                      {/if}

                      <IconButton
                        variant="ghost"
                        size="icon-2xs"
                        class="ui:text-muted-foreground ui:hover:text-foreground"
                        aria-expanded={isContentTreeExpanded}
                        aria-label={$t(
                          isContentTreeExpanded
                            ? 'course.navItem.lessons.collapse_content'
                            : 'course.navItem.lessons.expand_content'
                        )}
                        testId="course-content-nav-toggle"
                        onclick={handleContentTreeToggle}
                      >
                        <ChevronRightIcon
                          class="size-3.5 transition-transform duration-200 {isContentTreeExpanded ? 'rotate-90' : ''}"
                        />
                      </IconButton>
                    </div>
                  </a>
                {/snippet}
              </HoverableItem>
            {/snippet}
          </Sidebar.MenuButton>

          {#if isContentTreeExpanded}
            <CourseContentTree
              {path}
              {id}
              {isStudent}
              className="mt-1 ml-2"
              onOpenContentModal={isStudent ? undefined : (sectionId) => openAddContentModal(id, sectionId)}
              onEditSection={isStudent ? undefined : (sectionId) => openSectionEditor(id, sectionId)}
            />
          {/if}
        </Sidebar.MenuItem>
      {:else}
        <Sidebar.MenuItem>
          <Sidebar.MenuButton tooltipContent={item.title} isActive={item.isActive}>
            {#snippet child({ props })}
              <HoverableItem>
                {#snippet children(isHovered)}
                  {@const Icon = item.icon}
                  <a href={resolve(item.url, {})} {...props}>
                    {#if Icon === TableOfContentsIcon}
                      <Icon size={16} />
                    {:else}
                      <Icon {isHovered} size={16} />
                    {/if}
                    <span>{item.title}</span>
                    {#if item.id === NAV_IDS.PEOPLE && $isStudentLimitReached}
                      <ZapIcon {isHovered} size={16} class="ui:text-primary ml-auto" />
                    {/if}
                  </a>
                {/snippet}
              </HoverableItem>
            {/snippet}
          </Sidebar.MenuButton>
        </Sidebar.MenuItem>
      {/if}
    {/each}
    {#each pluginNavigationItems as item (item.id)}
      <Sidebar.MenuItem>
        <Sidebar.MenuButton tooltipContent={item.title} isActive={item.isActive}>
          {#snippet child({ props })}
            <a href={item.url} {...props} data-testid="course-plugin-nav-{item.id}">
              <PluginIcon src={item.iconUrl} alt={item.title} />
              <span>{item.title}</span>
            </a>
          {/snippet}
        </Sidebar.MenuButton>
      </Sidebar.MenuItem>
    {/each}
  </Sidebar.Menu>

  {#if (sidebar.open || sidebar.isMobile) && id}
    <div class="mt-3 px-2">
      <PluginSlotRenderer target="course.sidebar" resource={{ type: 'course', id }} />
    </div>
  {/if}
</Sidebar.Group>

<style>
  a {
    text-decoration: none;
  }
</style>
