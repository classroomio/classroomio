import { ClipboardTextIcon } from 'phosphor-react-native/src/icons/ClipboardText';
import { VideoCameraIcon } from 'phosphor-react-native/src/icons/VideoCamera';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { SPACING } from '@/feature/common/constants/layout';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useOpenLink } from '@/feature/lesson/helpers/open-external';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { TeachingSession } from '@/feature/staff/types/staff';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import { SessionArtworkCard } from '@/feature/teach/components/session-artwork-card';

export function openSessionAttendance(session: TeachingSession) {
  router.push({
    pathname: '/courses/[courseId]/attendance',
    params: { courseId: session.courseId, lessonId: session.lessonId }
  });
}

function sameDay(first: Date, second: Date) {
  return first.toDateString() === second.toDateString();
}

type TutorSessionCardProps = { session: TeachingSession; onOpenSchedule?: () => void };

/** A live session in a taught course: its artwork, date, host and length, with Join while it runs and Take attendance. */
export function TutorSessionCard({ session, onOpenSchedule }: TutorSessionCardProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const { openInSystem } = useOpenLink();
  const course = useTeachingCoursesQuery().data?.find((candidate) => candidate.id === session.courseId);
  const start = new Date(parseTimestamp(session.lessonAt));
  const today = sameDay(start, new Date());
  const day = today ? t('today') : format.shortDate(start);
  const when = t('dayAtTime', { day, time: format.time(start) });
  const status = session.isLive ? t('sessionLiveNow') : today ? t('sessionLiveToday') : null;
  const detail = [
    session.host?.fullname,
    session.durationMinutes ? t('durationMinutes', { count: session.durationMinutes }) : null
  ]
    .filter(Boolean)
    .join(' · ');
  const callUrl = session.isLive ? session.callUrl : null;

  return (
    <SessionArtworkCard
      imageUri={course?.bannerImage || course?.logo}
      recyclingKey={session.lessonId}
      when={when}
      status={status}
      title={session.title}
      detail={detail || session.courseTitle}
      onPressWhen={onOpenSchedule}
      whenHint={onOpenSchedule ? t('openSchedule') : undefined}
    >
      <View style={styles.actions}>
        {callUrl ? (
          <Button onPress={() => openInSystem(callUrl)} style={styles.action}>
            <ButtonIcon icon={VideoCameraIcon} />
            <ButtonText>{t('joinSession')}</ButtonText>
          </Button>
        ) : null}
        <Button
          variant={callUrl || session.attendanceMarked ? 'outline' : 'primary'}
          onPress={() => openSessionAttendance(session)}
          style={styles.action}
        >
          <ButtonIcon icon={ClipboardTextIcon} />
          <ButtonText>{session.attendanceMarked ? t('sessionAttendanceTaken') : t('takeAttendance')}</ButtonText>
        </Button>
      </View>
    </SessionArtworkCard>
  );
}

const styles = StyleSheet.create({
  actions: { flexDirection: 'row', gap: SPACING.xs },
  action: { flex: 1 }
});
