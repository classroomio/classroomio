import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { CalendarXIcon } from 'phosphor-react-native/src/icons/CalendarX';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { SquaresFourIcon } from 'phosphor-react-native/src/icons/SquaresFour';
import { UserMinusIcon } from 'phosphor-react-native/src/icons/UserMinus';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import { withModalSafeArea } from '@/feature/common/components/modal-safe-area';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { IconTile } from '@/feature/common/components/icon-tile';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { Skeleton } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { GUTTER, RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useOpenLink } from '@/feature/lesson/helpers/open-external';
import { useTeachingSessionsQuery } from '@/feature/staff/api/teaching-insights';
import { showToast } from '@/feature/toast/helpers/toast-store';
import { useTeachCourseQuery } from '@/feature/teach/api/teach-course';
import {
  AttendanceCheckInButton,
  AttendanceProgress,
  AttendanceRoster,
  AttendanceRows,
  AttendanceSaveBar,
  AttendanceSearch,
  AttendanceSessionCard,
  AttendanceSummary
} from '@/feature/teach/components/attendance-roster';
import {
  defaultSessionOf,
  learnerName,
  sessionsOf,
  type AttendanceCounts,
  type AttendanceSession
} from '@/feature/teach/helpers/use-attendance-roster';
import { formatDateTime } from '@/feature/teach/helpers/relative-time';
import { webDashboardUrl } from '@/feature/teach/helpers/web-dashboard';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { TeachCourse } from '@/feature/teach/types/teach';

const SEARCH_THRESHOLD = 8;
const SAVE_BAR_HEIGHT = 84;

type SavedSummary = { session: AttendanceSession; counts: AttendanceCounts };

function AttendanceSaved({
  course,
  saved,
  onMarkAnother
}: {
  course: TeachCourse;
  saved: SavedSummary;
  onMarkAnother: () => void;
}) {
  const t = useTranslations(teachCatalog);
  const locale = useLocale();
  const format = useFormatters();
  const { colors } = useTheme();
  const { openExternal } = useOpenLink();
  const webUrl = webDashboardUrl(`/courses/${course.id}/attendance`);
  const when = saved.session.lessonAt ? formatDateTime(saved.session.lessonAt, locale) : null;
  const tiles = [
    { label: t('present'), value: saved.counts.present, tone: 'success' },
    { label: t('statusLate'), value: saved.counts.late, tone: 'warning' },
    { label: t('absent'), value: saved.counts.absent, tone: 'danger' }
  ] as const;

  return (
    <ScrollView
      contentInsetAdjustmentBehavior="automatic"
      style={{ backgroundColor: colors.background }}
      contentContainerStyle={styles.content}
    >
      <View style={styles.savedHeader}>
        <IconTile icon={CheckIcon} tone="success" shape="circle" size={64} />
        <Text variant="title" accessibilityRole="header" style={styles.centerText}>
          {t('attendanceSaved')}
        </Text>
        <Text variant="caption" tone="muted" style={styles.centerText}>
          {[saved.session.title, when].filter(Boolean).join(' · ')}
        </Text>
      </View>

      <View style={styles.tiles}>
        {tiles.map((tile) => (
          <View
            key={tile.label}
            accessible
            accessibilityLabel={`${tile.label}: ${tile.value}`}
            style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
          >
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {tile.label}
            </Text>
            <Text variant="title" tone={tile.tone} style={styles.tabular}>
              {format.number(tile.value)}
            </Text>
          </View>
        ))}
      </View>

      {webUrl ? (
        <Card style={styles.webCard}>
          <IconTile icon={SquaresFourIcon} tone="primary" shape="circle" size={36} />
          <View style={styles.webCopy}>
            <Text variant="bodyStrong">{t('fullRecordOnWeb')}</Text>
            <Text variant="caption" tone="muted">
              {t('fullRecordOnWebDescription')}
            </Text>
          </View>
        </Card>
      ) : null}

      <View style={styles.doneActions}>
        {webUrl ? (
          <Button onPress={() => void openExternal(webUrl)}>
            <ButtonText>{t('viewOnWeb')}</ButtonText>
          </Button>
        ) : null}
        <Button variant={webUrl ? 'outline' : 'primary'} onPress={() => router.back()}>
          <ButtonText>{t('done')}</ButtonText>
        </Button>
        <Button variant="ghost" onPress={onMarkAnother}>
          <ButtonText>{t('markAnotherSession')}</ButtonText>
        </Button>
      </View>
    </ScrollView>
  );
}

function AttendanceSheet({ course, initialSessionId }: { course: TeachCourse; initialSessionId?: string }) {
  const t = useTranslations(teachCatalog);
  const { colors } = useTheme();
  const sessions = sessionsOf(course);
  const [sessionId, setSessionId] = useState(
    () => sessions.find((session) => session.id === initialSessionId)?.id ?? defaultSessionOf(sessions)?.id ?? null
  );
  const [search, setSearch] = useState('');
  const [saved, setSaved] = useState<SavedSummary | null>(null);
  const session = sessions.find((candidate) => candidate.id === sessionId) ?? null;
  const host =
    useTeachingSessionsQuery().data?.find((candidate) => candidate.lessonId === sessionId)?.host?.fullname ?? null;

  if (sessions.length === 0) {
    return (
      <View style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}>
        <Empty>
          <EmptyMedia icon={CalendarXIcon} />
          <EmptyTitle>{t('noSessionsTitle')}</EmptyTitle>
          <EmptyDescription>{t('noSessionsDescription')}</EmptyDescription>
        </Empty>
      </View>
    );
  }

  if (saved) return <AttendanceSaved course={course} saved={saved} onMarkAnother={() => setSaved(null)} />;

  return (
    <AttendanceRoster key={sessionId ?? 'none'} course={course} session={session}>
      {(roster) => {
        const query = search.trim().toLowerCase();
        const visible = query
          ? roster.learners.filter((learner) => (learnerName(learner) ?? '').toLowerCase().includes(query))
          : roster.learners;

        const save = () => {
          if (!session) return;

          const counts = roster.counts;
          roster
            .save()
            .then(() => {
              successHaptic();
              setSaved({ session, counts });
            })
            .catch((error: unknown) =>
              showToast({
                tone: 'danger',
                title: t('marksNotSaved', { count: roster.changes.length }),
                description: errorMessage(error)
              })
            );
        };

        return (
          <View style={styles.fill}>
            <KeyboardAwareScrollView
              contentInsetAdjustmentBehavior="automatic"
              bottomOffset={SAVE_BAR_HEIGHT + SPACING.md}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              style={{ backgroundColor: colors.background }}
              contentContainerStyle={[styles.content, roster.learners.length > 0 && styles.contentWithBar]}
            >
              <AttendanceSessionCard sessions={sessions} host={host} onSelect={(next) => setSessionId(next.id)} />

              {roster.learners.length === 0 ? (
                <Empty>
                  <EmptyMedia icon={UserMinusIcon} />
                  <EmptyTitle>{t('noLearnersEnrolledTitle')}</EmptyTitle>
                  <EmptyDescription>{t('noLearnersEnrolledDescription')}</EmptyDescription>
                </Empty>
              ) : (
                <>
                  <View style={styles.section}>
                    <AttendanceSummary />
                    <AttendanceCheckInButton />
                  </View>
                  <View style={styles.section}>
                    <AttendanceProgress />
                    {roster.learners.length > SEARCH_THRESHOLD && (
                      <AttendanceSearch value={search} onChangeText={setSearch} />
                    )}
                    {visible.length === 0 ? (
                      <Text variant="caption" tone="muted">
                        {t('noLearnerMatches', { query: search.trim() })}
                      </Text>
                    ) : (
                      <AttendanceRows learners={visible} />
                    )}
                  </View>
                </>
              )}
            </KeyboardAwareScrollView>
            {roster.learners.length > 0 ? <AttendanceSaveBar onSave={save} onDone={() => router.back()} /> : null}
          </View>
        );
      }}
    </AttendanceRoster>
  );
}

function AttendanceScreen() {
  const t = useTranslations(teachCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const { courseId = '', lessonId } = useLocalSearchParams<{ courseId: string; lessonId?: string }>();
  const course = useTeachCourseQuery(courseId);

  if (course.isPending) {
    return (
      <View style={[styles.fill, styles.loading, { backgroundColor: colors.background }]}>
        <Skeleton height={128} radius={RADII.xl} />
        <Skeleton height={124} radius={RADII.xl} />
        <Skeleton height={320} radius={RADII.xl} />
      </View>
    );
  }

  if (course.isError) {
    return (
      <View style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}>
        <Empty>
          <EmptyMedia icon={CalendarXIcon} />
          <EmptyTitle>{t('rosterLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(course.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => course.refetch()}>
              <ButtonIcon icon={ArrowsClockwiseIcon} />
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      </View>
    );
  }

  return (
    // The native modal covers the root sheet host, so this screen hosts its own sheets.
    <BottomSheetModalProvider>
      <AttendanceSheet course={course.data} initialSessionId={lessonId} />
    </BottomSheetModalProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  centered: { justifyContent: 'center' },
  loading: { paddingHorizontal: GUTTER, paddingTop: SPACING.lg, gap: SPACING.md },
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.lg, paddingBottom: SPACING.xxxl, gap: SPACING.lg },
  contentWithBar: { paddingBottom: SAVE_BAR_HEIGHT + SPACING.xl },
  section: { gap: SPACING.sm },
  savedHeader: { alignItems: 'center', gap: SPACING.xs, paddingTop: SPACING.xl },
  centerText: { textAlign: 'center' },
  tiles: { flexDirection: 'row', gap: SPACING.xs },
  tile: {
    flex: 1,
    gap: 2,
    padding: SPACING.sm,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: RADII.xl,
    borderCurve: 'continuous'
  },
  tabular: { fontVariant: ['tabular-nums'] },
  webCard: { flexDirection: 'row', alignItems: 'flex-start', gap: SPACING.sm, padding: SPACING.md },
  webCopy: { flex: 1, gap: 2 },
  doneActions: { gap: SPACING.xs }
});

export default withModalSafeArea(AttendanceScreen);
