import { BookOpenIcon } from 'phosphor-react-native/src/icons/BookOpen';
import { FileTextIcon } from 'phosphor-react-native/src/icons/FileText';
import { ShieldIcon } from 'phosphor-react-native/src/icons/Shield';
import { UserIcon } from 'phosphor-react-native/src/icons/User';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { useLoginActivityQuery } from '@/feature/admin/api/login-activity';
import { LearnerSummaryCard } from '@/feature/admin/components/learner-summary-card';
import { OrgCaption } from '@/feature/admin/components/org-caption';
import { PlanUsageCard } from '@/feature/admin/components/plan-usage-card';
import { TutorActivityRow } from '@/feature/admin/components/tutor-activity-row';
import { WeeklyLogins } from '@/feature/admin/components/weekly-logins';
import { adminCatalog } from '@/feature/admin/translations/catalog';
import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { ASSISTANT_CONTENT_INSET } from '@/feature/assistant/constants/assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { Button, ButtonText } from '@/feature/common/components/button';
import { IconTile } from '@/feature/common/components/icon-tile';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Progress } from '@/feature/common/components/progress';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Skeleton, SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useOrgHealthQuery, useOrgPeopleQuery, useStudentCapacityQuery } from '@/feature/staff/api/org-insights';
import { useRefreshStaff } from '@/feature/staff/api/refresh-staff';
import { ActivityPreview } from '@/feature/staff/components/activity-preview';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { DraftCourse } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import { Stat, StatGrid } from '@/feature/teach/components/stat-grid';

const TOP_COURSES = 3;
const TUTOR_PREVIEW = 3;

function openCourse(course: { id: string; title: string }) {
  router.push({ pathname: '/courses/[courseId]', params: { courseId: course.id, title: course.title } });
}

function DraftCoursesRow({ total, drafts }: { total: number; drafts: DraftCourse[] }) {
  const t = useTranslations(adminCatalog);
  const titles = drafts.map((course) => course.title).join(', ');

  return (
    <ItemGroup>
      <Item onPress={() => router.navigate('/courses')}>
        <ItemMedia>
          <IconTile icon={FileTextIcon} shape="circle" size={36} />
        </ItemMedia>
        <ItemContent>
          <ItemTitle numberOfLines={1}>{t('draftCourses', { count: total })}</ItemTitle>
          <ItemDescription numberOfLines={2}>{t('draftCoursesDetail', { titles })}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <ItemChevron />
        </ItemActions>
      </Item>
    </ItemGroup>
  );
}

/**
 * The admin Home: learner totals and trend, course, tutor and seat counts, the week's student logins, drafts waiting
 * to be published, plan usage, the most enrolled courses, tutor activity and recent learner activity.
 */
export function AdminHome() {
  const t = useTranslations(adminCatalog);
  const ts = useTranslations(staffCatalog);
  const format = useFormatters();
  const { org } = useActiveOrg();
  const health = useOrgHealthQuery();
  const capacity = useStudentCapacityQuery();
  const logins = useLoginActivityQuery();
  const tutors = useOrgPeopleQuery('tutors', '');
  const courses = useTeachingCoursesQuery();
  const refresh = useRefreshStaff();
  const data = health.data;
  const seatLimit = capacity.data?.limit ?? null;
  const tutorPage = tutors.data?.pages[0];
  const tutorCount = tutorPage?.counts.tutors;
  const topCourses = (courses.data ?? [])
    .filter((course) => course.isPublished)
    .sort((first, second) => second.enrolled - first.enrolled)
    .slice(0, TOP_COURSES);
  const firstTutor = tutorPage?.items[0];
  const firstTutorName = firstTutor ? firstTutor.fullname || firstTutor.email || '' : '';
  const tutorsDetail =
    !firstTutor || tutorCount === undefined
      ? undefined
      : tutorCount > 1
        ? t('tutorNameAndMore', { name: firstTutorName, count: tutorCount - 1 })
        : firstTutorName;

  return (
    <>
      <ScreenScrollView onRefresh={refresh} contentContainerStyle={styles.content} {...assistantScrollHandlers}>
        <OrgCaption />

        <ScreenSection>
          {health.isPending ? <Skeleton height={248} radius={RADII.xl} /> : null}
          {health.isError ? (
            <Text variant="caption" tone="danger">
              {ts('healthLoadErrorInline', { error: errorMessage(health.error) })}
            </Text>
          ) : null}
          {data ? <LearnerSummaryCard health={data} orgName={org?.name ?? ''} /> : null}
          {data ? (
            <StatGrid>
              <Stat
                label={t('courses')}
                icon={BookOpenIcon}
                tone="primary"
                value={format.number(data.courses.total)}
                detail={data.courses.drafts > 0 ? t('draftCount', { count: data.courses.drafts }) : undefined}
              />
              <Stat
                label={t('tutors')}
                icon={UserIcon}
                tone="primary"
                value={tutorCount === undefined ? '–' : format.number(tutorCount)}
                detail={tutorsDetail}
              />
              {capacity.data && seatLimit !== null ? (
                <Stat
                  label={t('seatsLeft')}
                  icon={ShieldIcon}
                  tone={capacity.data.reached ? 'warning' : 'primary'}
                  value={format.number(capacity.data.remaining ?? 0)}
                  detail={t('seatsOf', { limit: format.number(seatLimit) })}
                />
              ) : null}
            </StatGrid>
          ) : null}
        </ScreenSection>

        <ScreenSection>
          <ScreenSectionHeader
            title={t('weeklyActivity')}
            action={
              <Text variant="micro" tone="muted">
                {t('studentLogins')}
              </Text>
            }
          />
          {logins.isPending ? <Skeleton height={112} radius={RADII.xl} /> : null}
          {logins.isError ? (
            <Text variant="caption" tone="danger">
              {errorMessage(logins.error)}
            </Text>
          ) : null}
          {logins.data ? <WeeklyLogins rows={logins.data} /> : null}
        </ScreenSection>

        <ScreenSection>
          <ScreenSectionHeader title={t('needsAttention')} />
          {health.isPending ? <SkeletonList count={1} /> : null}
          {data && data.courses.drafts === 0 ? (
            <Text variant="caption" tone="muted">
              {t('nothingNeedsAttention')}
            </Text>
          ) : null}
          {data && data.courses.drafts > 0 ? (
            <DraftCoursesRow total={data.courses.drafts} drafts={data.draftCourses} />
          ) : null}
        </ScreenSection>

        {capacity.data && seatLimit !== null ? (
          <ScreenSection>
            <ScreenSectionHeader title={t('planUsage')} />
            <PlanUsageCard used={capacity.data.used} limit={seatLimit} />
          </ScreenSection>
        ) : null}

        <ScreenSection>
          <ScreenSectionHeader
            title={t('topCourses')}
            action={
              <Button variant="ghost" size="sm" onPress={() => router.navigate('/courses')}>
                <ButtonText>{t('seeAll')}</ButtonText>
              </Button>
            }
          />
          {courses.isPending ? <SkeletonList count={3} media="thumbnail" /> : null}
          {courses.data && topCourses.length === 0 ? (
            <Text variant="caption" tone="muted">
              {t('noCourses')}
            </Text>
          ) : null}
          {topCourses.length > 0 ? (
            <ItemGroup>
              {topCourses.map((course) => (
                <Item key={course.id} onPress={() => openCourse(course)}>
                  <ItemMedia>
                    <CourseThumbnail uri={course.bannerImage || course.logo} size={56} recyclingKey={course.id} />
                  </ItemMedia>
                  <ItemContent>
                    <ItemTitle numberOfLines={2}>{course.title}</ItemTitle>
                    <ItemDescription numberOfLines={1}>
                      {t('learnerTotal', { count: course.enrolled, formatted: format.number(course.enrolled) })}
                    </ItemDescription>
                    <View style={styles.courseProgress}>
                      <Progress value={course.completionRate} />
                    </View>
                  </ItemContent>
                  <ItemActions>
                    <Text variant="label" style={styles.figure}>
                      {format.percent(course.completionRate)}
                    </Text>
                  </ItemActions>
                </Item>
              ))}
            </ItemGroup>
          ) : null}
        </ScreenSection>

        <ScreenSection>
          <ScreenSectionHeader
            title={t('tutorActivity')}
            action={
              tutorCount !== undefined && tutorCount > TUTOR_PREVIEW ? (
                <Button
                  variant="ghost"
                  size="sm"
                  onPress={() => router.navigate({ pathname: '/people', params: { role: 'tutors' } })}
                >
                  <ButtonText>{t('seeAll')}</ButtonText>
                </Button>
              ) : null
            }
          />
          {tutors.isPending ? <SkeletonList count={2} /> : null}
          {tutorPage && tutorPage.items.length === 0 ? (
            <Text variant="caption" tone="muted">
              {t('noTutors')}
            </Text>
          ) : null}
          {tutorPage && tutorPage.items.length > 0 ? (
            <ItemGroup>
              {tutorPage.items.slice(0, TUTOR_PREVIEW).map((person) => (
                <TutorActivityRow key={person.memberId} person={person} />
              ))}
            </ItemGroup>
          ) : null}
        </ScreenSection>

        <ActivityPreview />
      </ScreenScrollView>
      <TabAssistant />
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingBottom: ASSISTANT_CONTENT_INSET },
  courseProgress: { marginTop: SPACING.xxs },
  figure: { fontVariant: ['tabular-nums'] }
});
