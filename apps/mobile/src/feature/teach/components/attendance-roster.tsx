import { router } from 'expo-router';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { QrCodeIcon } from 'phosphor-react-native/src/icons/QrCode';
import { createContext, use, useRef, type ReactNode } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import Animated, { LinearTransition } from 'react-native-reanimated';
import { KeyboardStickyView } from 'react-native-keyboard-controller';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Avatar } from '@/feature/common/components/avatar';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Icon } from '@/feature/common/components/icon';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/feature/common/components/input';
import { ItemGroup } from '@/feature/common/components/item';
import {
  OptionSheet,
  OptionSheetCancel,
  OptionSheetItem,
  OptionSheetTitle
} from '@/feature/common/components/option-sheet';
import { Text, type TextTone } from '@/feature/common/components/text';
import { GUTTER, HIT_SLOP, RADII, SPACING } from '@/feature/common/constants/layout';
import { DURATION, EASE_OUT } from '@/feature/common/constants/motion';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { countdownOf } from '@/feature/check-in/helpers/check-in-window';
import { groupCheckInCode } from '@/feature/check-in/helpers/check-in-code';
import { useNow } from '@/feature/check-in/helpers/use-now';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import type { Translator } from '@/feature/i18n/helpers/translate';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import type { Locale } from '@/feature/i18n/types/i18n';
import { useCheckInCodeQuery } from '@/feature/teach/api/check-in-code';
import { ROSTER_POLL_MS, useTeachCourseQuery } from '@/feature/teach/api/teach-course';
import { SessionArtworkCard } from '@/feature/teach/components/session-artwork-card';
import { formatDateTime } from '@/feature/teach/helpers/relative-time';
import {
  isSessionLive,
  learnerName,
  useAttendanceRoster,
  type AttendanceSession
} from '@/feature/teach/helpers/use-attendance-roster';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { en } from '@/feature/teach/translations/en';
import type { AttendanceStatus, TeachCourse, TeachCourseMember } from '@/feature/teach/types/teach';

import { AttendanceStatusControl } from './attendance-status-control';

type RosterContextValue = ReturnType<typeof useAttendanceRoster> & {
  course: TeachCourse;
  session: AttendanceSession | null;
};

const RosterContext = createContext<RosterContextValue | null>(null);

function useRoster() {
  const roster = use(RosterContext);
  if (!roster) throw new Error('Attendance parts must be used inside AttendanceRoster');

  return roster;
}

type AttendanceRosterProps = {
  course: TeachCourse;
  session: AttendanceSession | null;
  children: ReactNode | ((roster: RosterContextValue) => ReactNode);
};

/** Holds the attendance draft for one session; mount with a `key` of the session id. */
export function AttendanceRoster({ course, session, children }: AttendanceRosterProps) {
  const roster = useAttendanceRoster(course, session?.id ?? null);
  const value = { ...roster, course, session };

  return <RosterContext value={value}>{typeof children === 'function' ? children(value) : children}</RosterContext>;
}

export function sessionLabel(session: AttendanceSession, t: Translator<typeof en>, locale: Locale) {
  if (isSessionLive(session)) return t('sessionLiveNow');

  return session.lessonAt ? formatDateTime(session.lessonAt, locale) : t('sessionNumber', { number: session.number });
}

type AttendanceSessionCardProps = {
  sessions: AttendanceSession[];
  host?: string | null;
  onSelect: (session: AttendanceSession) => void;
};

/** The session being marked: its artwork, when it runs, host, length and roster size, with a way to switch session. */
export function AttendanceSessionCard({ sessions, host, onSelect }: AttendanceSessionCardProps) {
  const t = useTranslations(teachCatalog);
  const locale = useLocale();
  const { colors } = useTheme();
  const { course, session, learners } = useRoster();
  const picker = useRef<SheetRef>(null);
  const live = session ? isSessionLive(session) : false;
  const start = session?.lessonAt ? new Date(parseTimestamp(session.lessonAt)) : null;
  const today = start ? start.toDateString() === new Date().toDateString() : false;
  const when = start
    ? formatDateTime(session!.lessonAt!, locale)
    : session
      ? t('sessionNumber', { number: session.number })
      : '';
  const status = live ? t('sessionLiveNow') : today ? t('sessionLiveToday') : null;
  const detail = [
    host,
    session?.sessionDurationMinutes ? t('durationMinutes', { count: session.sessionDurationMinutes }) : null,
    t('learnerCount', { count: learners.length })
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <>
      <SessionArtworkCard
        imageUri={course.bannerImage || course.logo}
        recyclingKey={course.id}
        when={when}
        status={status}
        title={session?.title ?? t('chooseSession')}
        detail={detail}
      >
        {sessions.length > 1 ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={session ? t('sessionA11y', { title: session.title }) : t('noSessionA11y')}
            hitSlop={HIT_SLOP}
            onPress={() => picker.current?.present()}
            style={({ pressed }) => [styles.changeSession, pressed && styles.pressed]}
          >
            <Text variant="captionStrong" style={{ color: colors.primaryText }}>
              {t('changeSession')}
            </Text>
          </Pressable>
        ) : null}
      </SessionArtworkCard>

      <OptionSheet ref={picker}>
        <OptionSheetTitle>{t('sessions')}</OptionSheetTitle>
        {sessions.map((candidate) => (
          <OptionSheetItem
            key={candidate.id}
            selected={candidate.id === session?.id}
            onSelect={() => onSelect(candidate)}
          >
            {`${candidate.title} · ${sessionLabel(candidate, t, locale)}`}
          </OptionSheetItem>
        ))}
        <OptionSheetCancel />
      </OptionSheet>
    </>
  );
}

/** Starts check-in for the session, or shows the open code and its time left. */
export function AttendanceCheckInButton() {
  const t = useTranslations(teachCatalog);
  const { course, session } = useRoster();
  const code = useCheckInCodeQuery(course.id, session?.id ?? null);
  if (!session) return null;

  const open = () =>
    router.push({
      pathname: '/courses/[courseId]/check-in',
      params: { courseId: course.id, lessonId: session.id }
    });

  return code.data ? (
    <OpenCheckInButton courseId={course.id} code={code.data.code} expiresAt={code.data.expiresAt} onPress={open} />
  ) : (
    <Button variant="outline" size="sm" onPress={open} style={styles.checkIn}>
      <ButtonIcon icon={QrCodeIcon} />
      <ButtonText>{t('startCheckIn')}</ButtonText>
    </Button>
  );
}

type OpenCheckInButtonProps = { courseId: string; code: string; expiresAt: string; onPress: () => void };

function OpenCheckInButton({ courseId, code, expiresAt, onPress }: OpenCheckInButtonProps) {
  const t = useTranslations(teachCatalog);
  const now = useNow(1000);
  const countdown = countdownOf(expiresAt, now);
  useTeachCourseQuery(courseId, { pollMs: countdown ? ROSTER_POLL_MS : undefined });

  return (
    <Button variant="outline" size="sm" onPress={onPress} style={styles.checkIn}>
      <ButtonIcon icon={QrCodeIcon} />
      <ButtonText>
        {countdown
          ? t('checkInOpenDetail', { code: groupCheckInCode(code), time: countdown.label })
          : t('startCheckIn')}
      </ButtonText>
    </Button>
  );
}

const STATUS_KEYS = {
  present: 'present',
  late: 'statusLate',
  absent: 'absent',
  unmarked: 'notMarked'
} as const satisfies Record<AttendanceStatus | 'unmarked', keyof typeof en>;

const STATUS_TONES = {
  present: 'success',
  late: 'warning',
  absent: 'danger',
  unmarked: 'muted'
} as const satisfies Record<AttendanceStatus | 'unmarked', TextTone>;

/** Present, late and absent counts as three tiles. */
export function AttendanceSummary() {
  const t = useTranslations(teachCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const { counts } = useRoster();

  return (
    <View style={styles.tiles}>
      {(['present', 'late', 'absent'] as const).map((status) => (
        <View
          key={status}
          accessible
          accessibilityLabel={`${t(STATUS_KEYS[status])}: ${counts[status]}`}
          style={[styles.tile, { backgroundColor: colors.surface, borderColor: colors.border }]}
        >
          <Text variant="caption" tone="muted" numberOfLines={1}>
            {t(STATUS_KEYS[status])}
          </Text>
          <Text variant="title" tone={STATUS_TONES[status]} style={styles.tabular}>
            {format.number(counts[status])}
          </Text>
        </View>
      ))}
    </View>
  );
}

/** How many are marked, a bar of the marks so far, and Mark all present and Clear. */
export function AttendanceProgress() {
  const t = useTranslations(teachCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const { counts, learners, changes, markAllPresent, clear } = useRoster();
  const marked = learners.length - counts.unmarked;
  const segments = (['present', 'late', 'absent', 'unmarked'] as const).filter((status) => counts[status] > 0);
  const fill = {
    present: colors.success,
    late: colors.warning,
    absent: colors.danger,
    unmarked: colors.mutedStrong
  };
  const caption = [
    t('markedOf', { marked: format.number(marked), count: learners.length }),
    counts.unmarked > 0 ? t('leftToMark', { count: counts.unmarked }) : null
  ]
    .filter(Boolean)
    .join(' · ');

  return (
    <View style={styles.progress}>
      <View style={styles.progressRow}>
        <Text variant="caption" tone="muted" style={[styles.fill, styles.tabular]}>
          {caption}
        </Text>
        {changes.length > 0 ? (
          <Button variant="ghost" size="sm" onPress={clear}>
            <ButtonText>{t('clearMarks')}</ButtonText>
          </Button>
        ) : null}
        <Button variant="outline" size="sm" disabled={counts.present === learners.length} onPress={markAllPresent}>
          <ButtonText>{t('markAllPresent')}</ButtonText>
        </Button>
      </View>
      <View style={[styles.bar, { backgroundColor: colors.muted }]}>
        {segments.map((status) => (
          <Animated.View
            key={status}
            layout={LinearTransition.duration(DURATION.base).easing(EASE_OUT)}
            style={[styles.segment, { flex: counts[status], backgroundColor: fill[status] }]}
          />
        ))}
      </View>
    </View>
  );
}

export function AttendanceSearch({ value, onChangeText }: { value: string; onChangeText: (value: string) => void }) {
  const t = useTranslations(teachCatalog);

  return (
    <InputGroup>
      <InputGroupAddon>
        <View style={styles.searchIcon}>
          <Icon icon={MagnifyingGlassIcon} size={17} tone="muted" />
        </View>
      </InputGroupAddon>
      <InputGroupInput
        value={value}
        onChangeText={onChangeText}
        placeholder={t('findLearner')}
        autoCorrect={false}
        autoCapitalize="none"
        returnKeyType="search"
        clearButtonMode="while-editing"
        accessibilityLabel={t('findLearner')}
        style={styles.searchInput}
      />
    </InputGroup>
  );
}

export function AttendanceRows({ learners }: { learners: TeachCourseMember[] }) {
  return (
    <ItemGroup>
      {learners.map((learner) => (
        <AttendanceRow key={learner.id} learner={learner} />
      ))}
    </ItemGroup>
  );
}

function AttendanceRow({ learner }: { learner: TeachCourseMember }) {
  const t = useTranslations(teachCatalog);
  const format = useFormatters();
  const { statusOf, recordOf, setStatus } = useRoster();
  const status = statusOf(learner.id);
  const name = learnerName(learner) ?? t('invitedLearner');
  const checkedInAt = recordOf(learner.id)?.checkedInAt;
  const checkedInTime = checkedInAt && status !== 'absent' ? parseTimestamp(checkedInAt) : Number.NaN;
  const checkedIn = Number.isFinite(checkedInTime)
    ? t('checkedInAt', { time: format.time(new Date(checkedInTime)) })
    : null;

  return (
    <View style={styles.row}>
      <View style={styles.rowHeader}>
        <Avatar name={name} uri={learner.profile?.avatarUrl} size={36} />
        <View style={styles.fill}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {name}
          </Text>
          {checkedIn ? (
            <Text variant="caption" tone="muted" numberOfLines={1}>
              {checkedIn}
            </Text>
          ) : null}
        </View>
        {status ? null : (
          <Text variant="caption" tone="muted">
            {t('notMarked')}
          </Text>
        )}
      </View>
      <AttendanceStatusControl value={status} learner={name} onChange={(next) => setStatus(learner.id, next)} />
    </View>
  );
}

type AttendanceSaveBarProps = { onSave: () => void; onDone: () => void };

/** Save pinned to the bottom: asks for the remaining marks first, and offers Done when nothing changed. */
export function AttendanceSaveBar({ onSave, onDone }: AttendanceSaveBarProps) {
  const t = useTranslations(teachCatalog);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { counts, changes, saving } = useRoster();
  const label =
    counts.unmarked > 0
      ? t('markMoreToSave', { count: counts.unmarked })
      : changes.length > 0
        ? t('saveAttendance')
        : t('done');

  return (
    <KeyboardStickyView offset={{ closed: 0, opened: insets.bottom }}>
      <View
        style={[
          styles.saveBar,
          {
            backgroundColor: colors.background,
            borderTopColor: colors.border,
            paddingBottom: insets.bottom + SPACING.sm
          }
        ]}
      >
        <Button size="lg" disabled={counts.unmarked > 0 || saving} onPress={changes.length > 0 ? onSave : onDone}>
          {saving ? <ButtonSpinner /> : <ButtonText>{label}</ButtonText>}
        </Button>
      </View>
    </KeyboardStickyView>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  tabular: { fontVariant: ['tabular-nums'] },
  changeSession: { alignSelf: 'flex-start' },
  pressed: { opacity: 0.6 },
  checkIn: { alignSelf: 'flex-start' },
  tiles: { flexDirection: 'row', gap: SPACING.xs },
  tile: {
    flex: 1,
    gap: 2,
    padding: SPACING.sm,
    borderWidth: StyleSheet.hairlineWidth * 2,
    borderRadius: RADII.xl,
    borderCurve: 'continuous'
  },
  progress: { gap: SPACING.xs },
  progressRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  bar: { flexDirection: 'row', gap: 3, height: 6, borderRadius: RADII.pill, overflow: 'hidden' },
  segment: { height: '100%', borderRadius: RADII.xs },
  row: { gap: SPACING.sm, paddingHorizontal: SPACING.md, paddingVertical: SPACING.sm },
  rowHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  searchIcon: { paddingLeft: SPACING.sm },
  searchInput: { paddingLeft: SPACING.xs },
  saveBar: {
    paddingHorizontal: GUTTER,
    paddingTop: SPACING.sm,
    borderTopWidth: StyleSheet.hairlineWidth
  }
});
