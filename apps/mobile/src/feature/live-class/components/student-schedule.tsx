import { CalendarBlankIcon } from 'phosphor-react-native/src/icons/CalendarBlank';
import { CalendarPlusIcon } from 'phosphor-react-native/src/icons/CalendarPlus';
import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { VideoCameraIcon } from 'phosphor-react-native/src/icons/VideoCamera';
import { WifiSlashIcon } from 'phosphor-react-native/src/icons/WifiSlash';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import { Banner, BannerContent, BannerDescription, BannerIcon } from '@/feature/common/components/banner';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { IconTile } from '@/feature/common/components/icon-tile';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { parseTimestamp } from '@/feature/common/helpers/time-ago';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useCohortGoalsQuery } from '@/feature/course/api/cohort-goals';
import type { CohortGoalDeadline } from '@/feature/course/types/cohort-goal';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useLiveClassesQuery } from '@/feature/live-class/api/live-classes';
import { LiveClassRegisteredSheet } from '@/feature/live-class/components/live-class-registered-sheet';
import { liveClassDetail, scheduleDayHeading } from '@/feature/live-class/helpers/live-class-copy';
import { useLiveClassActions } from '@/feature/live-class/helpers/use-live-class-actions';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';
import type { LiveClass } from '@/feature/live-class/types/live-class';

type ScheduleEntry =
  | { kind: 'class'; key: string; at: Date; liveClass: LiveClass }
  | { kind: 'goal'; key: string; at: Date; goal: CohortGoalDeadline };

type ScheduleDay = { key: string; date: Date; entries: ScheduleEntry[] };

function startOfToday() {
  const now = new Date();

  return new Date(now.getFullYear(), now.getMonth(), now.getDate());
}

function scheduleDaysOf(liveClasses: LiveClass[], goals: CohortGoalDeadline[]): ScheduleDay[] {
  const today = startOfToday();
  const entries: ScheduleEntry[] = [
    ...liveClasses.map((liveClass) => {
      const at = new Date(parseTimestamp(liveClass.startsAt));

      return { kind: 'class' as const, key: `class-${liveClass.lessonId}`, at, liveClass };
    }),
    ...goals.map((goal) => {
      const at = new Date(parseTimestamp(goal.dueDate));

      return { kind: 'goal' as const, key: `goal-${goal.id}`, at, goal };
    })
  ]
    .filter((entry) => entry.at >= today)
    .sort((a, b) => a.at.getTime() - b.at.getTime());

  const days: ScheduleDay[] = [];
  for (const entry of entries) {
    const key = entry.at.toDateString();
    const last = days.at(-1);
    if (last?.key === key) {
      last.entries.push(entry);
      continue;
    }

    days.push({ key, date: entry.at, entries: [entry] });
  }

  return days;
}

function ClassEntry({ liveClass, offline }: { liveClass: LiveClass; offline: boolean }) {
  const t = useTranslations(liveClassCatalog);
  const format = useFormatters();
  const actions = useLiveClassActions(liveClass);
  const registeredSheet = useRef<SheetRef>(null);
  const startsAt = new Date(parseTimestamp(liveClass.startsAt));
  const time = liveClass.isLive ? t('liveNow') : format.time(startsAt);

  return (
    <Card style={styles.entry}>
      <View style={styles.entryHeader}>
        <IconTile icon={CalendarBlankIcon} tone={liveClass.isLive ? 'primary' : 'neutral'} shape="circle" />
        <View style={styles.entryCopy}>
          <Text variant="subheading" numberOfLines={2}>
            {liveClass.title}
          </Text>
          <Text variant="caption" tone={liveClass.isLive ? 'primary' : 'muted'} numberOfLines={2}>
            {`${time} · ${liveClassDetail(liveClass, t)}`}
          </Text>
        </View>
      </View>
      <View style={styles.actions}>
        {actions.join ? (
          <Button size="sm" disabled={offline} onPress={actions.join}>
            <ButtonIcon icon={VideoCameraIcon} />
            <ButtonText>{t('joinNow')}</ButtonText>
          </Button>
        ) : liveClass.isRegistered ? (
          <Button
            size="sm"
            variant="outline"
            disabled={actions.pending || offline}
            onPress={() => registeredSheet.current?.present()}
          >
            {actions.pending ? <ButtonSpinner /> : <ButtonIcon icon={CheckIcon} />}
            <ButtonText>{t('registered')}</ButtonText>
          </Button>
        ) : liveClass.canRegister ? (
          <Button size="sm" disabled={actions.pending || offline} onPress={actions.register}>
            {actions.pending ? <ButtonSpinner /> : <ButtonText>{t('register')}</ButtonText>}
          </Button>
        ) : null}
        {liveClass.isLive ? null : (
          <Button size="sm" variant="outline" onPress={actions.addToCalendar}>
            <ButtonIcon icon={CalendarPlusIcon} />
            <ButtonText>{t('addToCalendar')}</ButtonText>
          </Button>
        )}
      </View>
      <LiveClassRegisteredSheet
        ref={registeredSheet}
        title={liveClass.title}
        onAddToCalendar={actions.addToCalendar}
        onCancelRegistration={actions.unregister}
      />
    </Card>
  );
}

function GoalEntry({ goal }: { goal: CohortGoalDeadline }) {
  const t = useTranslations(liveClassCatalog);

  return (
    <Card style={styles.entry}>
      <View style={styles.entryHeader}>
        <IconTile icon={CheckIcon} shape="circle" />
        <View style={styles.entryCopy}>
          <Text variant="subheading" numberOfLines={2}>
            {goal.title}
          </Text>
          <Text variant="caption" tone="muted" numberOfLines={2}>
            {t('cohortGoalDue', { cohort: goal.cohortName })}
          </Text>
        </View>
      </View>
    </Card>
  );
}

/** The learner's upcoming live classes and cohort goal deadlines from today on, grouped by day. */
export function StudentSchedule() {
  const t = useTranslations(liveClassCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const offline = useIsOffline();
  const liveClasses = useLiveClassesQuery();
  const goals = useCohortGoalsQuery();
  const days = scheduleDaysOf(liveClasses.data ?? [], goals.data ?? []);
  const refresh = () => Promise.all([liveClasses.refetch(), goals.refetch()]);

  return (
    <ScreenScrollView onRefresh={refresh}>
      {offline ? (
        <Banner tone="neutral">
          <BannerIcon icon={WifiSlashIcon} />
          <BannerContent>
            <BannerDescription>{t('scheduleOffline')}</BannerDescription>
          </BannerContent>
        </Banner>
      ) : null}

      {liveClasses.isPending ? <SkeletonList count={4} /> : null}

      {liveClasses.isError && !liveClasses.data ? (
        <Empty>
          <EmptyMedia icon={CalendarBlankIcon} />
          <EmptyTitle>{t('scheduleLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(liveClasses.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={refresh}>
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      ) : null}

      {liveClasses.isSuccess && days.length === 0 ? (
        <Empty>
          <EmptyIllustration name="courses" />
          <EmptyTitle>{t('scheduleEmptyTitle')}</EmptyTitle>
          <EmptyDescription>{t('scheduleEmptyDescription')}</EmptyDescription>
        </Empty>
      ) : null}

      {days.map((day) => (
        <ScreenSection key={day.key}>
          <ScreenSectionHeader title={scheduleDayHeading(day.date, t, format)} />
          {day.entries.map((entry) =>
            entry.kind === 'class' ? (
              <ClassEntry key={entry.key} liveClass={entry.liveClass} offline={offline} />
            ) : (
              <GoalEntry key={entry.key} goal={entry.goal} />
            )
          )}
        </ScreenSection>
      ))}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  entry: { gap: SPACING.sm, padding: SPACING.md },
  entryHeader: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  entryCopy: { flex: 1, gap: 2 },
  actions: { flexDirection: 'row', flexWrap: 'wrap', gap: SPACING.xs }
});
