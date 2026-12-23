import { router } from 'expo-router';
import { NativeTabs } from 'expo-router/native-tabs';
import { useEffect, useEffectEvent } from 'react';

import { useHasAppeared } from '@/feature/common/helpers/use-has-appeared';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { tabIcon, useTabIcons } from '@/feature/common/helpers/use-tab-icons';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useSyncTimeZone } from '@/feature/goals/api/goals';
import { useGoalsBadge } from '@/feature/goals/helpers/goals-badge-store';
import { OrgSwitcherProvider } from '@/feature/org/components/org-switcher-provider';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useGradingQueueCount } from '@/feature/teach/api/grading-queue';

const BADGE_CAP = 99;

export default function TabsLayout() {
  const { colors, isDark } = useTheme();
  const tabIcons = useTabIcons();
  // iOS 26 mis-lays out tab labels when item images are set before the tab bar is in the window.
  const icons = useHasAppeared() ? tabIcons : null;
  const { role, org } = useActiveOrg();
  const offline = useIsOffline();
  const t = useTranslations(commonCatalog);
  const format = useFormatters();
  const toGrade = useGradingQueueCount(role === 'tutor').data ?? 0;
  const toGradeBadge = toGrade > BADGE_CAP ? `${format.number(BADGE_CAP)}+` : format.number(toGrade);
  const student = role === 'student';
  const goalsBadge = useGoalsBadge();

  const syncTimeZone = useEffectEvent(useSyncTimeZone());
  const orgId = org?.id ?? null;

  useEffect(() => {
    if (student && offline) router.navigate('/learning');
  }, [student, offline]);

  useEffect(() => {
    if (!student || offline || !orgId) return;

    void syncTimeZone().catch(() => {});
  }, [student, offline, orgId]);

  return (
    <OrgSwitcherProvider>
      <NativeTabs
        tintColor={colors.primary}
        labelStyle={offline ? { default: { color: colors.inkSubtle }, selected: { color: colors.primary } } : undefined}
      >
        <NativeTabs.Trigger name="home" disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'house', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabHome')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="learning" hidden={!student}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'book-open', false, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabMyLearning')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="explore" hidden={!student} disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'compass', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabExplore')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="goals" hidden={!student} disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'target', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabGoals')}</NativeTabs.Trigger.Label>
          {goalsBadge && !offline ? <NativeTabs.Trigger.Badge>{goalsBadge}</NativeTabs.Trigger.Badge> : null}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="people" hidden={role !== 'admin'} disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'users-three', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabPeople')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="courses" hidden={student} disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'books', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabCourses')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="learners" hidden={role !== 'tutor'} disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'student', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabLearners')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="submissions" hidden={role !== 'tutor'} disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'tray', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabSubmissions')}</NativeTabs.Trigger.Label>
          {toGrade > 0 && !offline ? <NativeTabs.Trigger.Badge>{toGradeBadge}</NativeTabs.Trigger.Badge> : null}
        </NativeTabs.Trigger>
        <NativeTabs.Trigger name="profile" disabled={offline}>
          <NativeTabs.Trigger.Icon {...tabIcon(icons, 'user-circle', offline, isDark)} />
          <NativeTabs.Trigger.Label>{t('tabProfile')}</NativeTabs.Trigger.Label>
        </NativeTabs.Trigger>
      </NativeTabs>
    </OrgSwitcherProvider>
  );
}
