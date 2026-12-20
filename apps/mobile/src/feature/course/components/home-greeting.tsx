import { StyleSheet, View } from 'react-native';

import { useAccountQuery } from '@/feature/account/api/account';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { relativeDays } from '@/feature/course/helpers/compliance-deadline';
import { dayPartOf, firstNameOf, type HomeStatus } from '@/feature/course/helpers/home-status';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { en } from '@/feature/course/translations/en';
import type { Translator } from '@/feature/i18n/helpers/translate';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const GREETING_KEYS = {
  morning: { named: 'greetingMorning', plain: 'greetingMorningNoName' },
  afternoon: { named: 'greetingAfternoon', plain: 'greetingAfternoonNoName' },
  evening: { named: 'greetingEvening', plain: 'greetingEveningNoName' }
} as const;

function statusText(status: HomeStatus, overallPercent: string, t: Translator<typeof en>) {
  if (status.kind === 'overdue') return t('homeStatusOverdue', { count: status.count });
  if (status.kind === 'due') return t('homeStatusDue', { title: status.title, relative: relativeDays(status.days, t) });

  return t('homeOverallProgress', { percent: overallPercent });
}

type HomeGreetingProps = { status: HomeStatus | null; overallPercent: number };

export function HomeGreeting({ status, overallPercent }: HomeGreetingProps) {
  const t = useTranslations(courseCatalog);
  const account = useAccountQuery();
  const name = firstNameOf(account.data?.profile.fullname);
  const keys = GREETING_KEYS[dayPartOf()];
  const format = useFormatters();

  return (
    <View style={styles.greeting}>
      <Text variant="captionStrong" tone="muted">
        {format.weekdayDate(new Date())}
      </Text>
      <Text variant="display" accessibilityRole="header" numberOfLines={2}>
        {name ? t(keys.named, { name }) : t(keys.plain)}
      </Text>
      {status ? (
        <Text variant="body" tone="muted" numberOfLines={2}>
          {statusText(status, format.percent(overallPercent), t)}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  greeting: { gap: SPACING.xxs }
});
