import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';

import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useTeachingSessionsQuery } from '@/feature/staff/api/teaching-insights';
import { TutorSessionCard } from '@/feature/staff/components/tutor-session-card';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { TeachingSession } from '@/feature/staff/types/staff';

type ScheduleDay = { key: string; date: Date; sessions: TeachingSession[] };

function scheduleDaysOf(sessions: TeachingSession[]) {
  const days: ScheduleDay[] = [];
  for (const session of sessions) {
    const date = new Date(parseTimestamp(session.lessonAt));
    const key = date.toDateString();
    const last = days.at(-1);
    if (last?.key === key) {
      last.sessions.push(session);
      continue;
    }

    days.push({ key, date, sessions: [session] });
  }

  return days;
}

/** Upcoming live sessions in the viewer's courses, grouped by day, each with Take attendance. */
export function TutorSchedule() {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const sessions = useTeachingSessionsQuery();
  const days = scheduleDaysOf(sessions.data ?? []);
  const today = new Date().toDateString();

  return (
    <ScreenScrollView onRefresh={() => sessions.refetch()}>
      {sessions.isPending ? <SkeletonList count={4} /> : null}

      {sessions.isError && !sessions.data ? (
        <Empty>
          <EmptyMedia icon={CalendarBlankIcon} />
          <EmptyTitle>{t('scheduleLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(sessions.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => sessions.refetch()}>
              <ButtonIcon icon={ArrowsClockwiseIcon} />
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}

      {sessions.isSuccess && days.length === 0 ? (
        <Empty>
          <EmptyIllustration name="courses" />
          <EmptyTitle>{t('scheduleEmptyTitle')}</EmptyTitle>
          <EmptyDescription>{t('noSessions')}</EmptyDescription>
        </Empty>
      ) : null}

      {days.map((day) => (
        <ScreenSection key={day.key}>
          <ScreenSectionHeader title={day.key === today ? t('today') : format.shortDate(day.date)} />
          {day.sessions.map((session) => (
            <TutorSessionCard key={session.lessonId} session={session} />
          ))}
        </ScreenSection>
      ))}
    </ScreenScrollView>
  );
}
