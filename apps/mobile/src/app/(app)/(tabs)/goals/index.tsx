import { TargetIcon } from 'phosphor-react-native/src/icons/Target';

import { router, useFocusEffect } from 'expo-router';
import { StyleSheet } from 'react-native';

import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { Button, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Skeleton } from '@/feature/common/components/skeleton';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useEnrolledCoursesQuery } from '@/feature/course/api/enrolled-courses';
import { openCourseResume } from '@/feature/course/components/resume-card';
import { courseToResume, courseToStart } from '@/feature/course/helpers/learning-status';
import { useGoalsQuery } from '@/feature/goals/api/goals';
import { DailyReminderRow } from '@/feature/goals/components/daily-reminder-row';
import { LastSevenDays } from '@/feature/goals/components/last-seven-days';
import { MilestoneList } from '@/feature/goals/components/milestone-list';
import { StreakCard } from '@/feature/goals/components/streak-card';
import { WeeklyGoalCard } from '@/feature/goals/components/weekly-goal-card';
import { clearGoalsBadge } from '@/feature/goals/helpers/goals-badge-store';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

export default function GoalsScreen() {
  const t = useTranslations(goalsCatalog);
  const common = useTranslations(commonCatalog);
  const goals = useGoalsQuery();
  const courses = useEnrolledCoursesQuery();
  const data = goals.data;
  const enrolled = courses.data ?? [];
  const featured = courseToResume(enrolled) ?? courseToStart(enrolled);

  useFocusEffect(clearGoalsBadge);

  const learnNow = () => (featured ? openCourseResume(featured) : router.navigate('/learning'));

  if (goals.isPending) {
    return (
      <ScreenScrollView scrollEnabled={false}>
        <Skeleton height={250} radius={RADII.xl} />
        <Skeleton height={200} radius={RADII.xl} />
        <Skeleton height={160} radius={RADII.xl} />
      </ScreenScrollView>
    );
  }

  if (!data) {
    return (
      <ScreenScrollView onRefresh={() => goals.refetch()} {...assistantScrollHandlers}>
        <Empty>
          <EmptyMedia icon={TargetIcon} />
          <EmptyTitle>{t('loadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(goals.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => goals.refetch()}>
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      </ScreenScrollView>
    );
  }

  return (
    <>
      <ScreenScrollView
        onRefresh={() => goals.refetch()}
        contentContainerStyle={styles.content}
        {...assistantScrollHandlers}
      >
        <StreakCard streak={data.streak} onLearnNow={learnNow} />

        <ScreenSection>
          <ScreenSectionHeader title={t('weeklyTitle')} />
          <WeeklyGoalCard goal={data.weeklyGoal} />
        </ScreenSection>

        <ScreenSection>
          <ScreenSectionHeader title={t('lastSevenDays')} />
          <LastSevenDays days={data.streak.days} />
        </ScreenSection>

        <ScreenSection>
          <ScreenSectionHeader title={t('milestonesTitle')} />
          <MilestoneList milestones={data.milestones} current={data.streak.current} />
        </ScreenSection>

        <DailyReminderRow />
      </ScreenScrollView>
      <TabAssistant />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: SPACING.xxxl + 56 }
});
