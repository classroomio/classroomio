import { STREAK_RISK_LOCAL_HOUR } from '@cio/utils/constants/learner-goals';
import { BellIcon } from 'phosphor-react-native/src/icons/Bell';

import { IconTile } from '@/feature/common/components/icon-tile';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Switch } from '@/feature/common/components/switch';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import {
  useNotificationPreferencesQuery,
  useUpdateNotificationPreferences
} from '@/feature/notifications/api/notification-preferences';
import { showToast } from '@/feature/toast/helpers/toast-store';

/** Turns the streak reminder push on or off; it is the `goals` notification category. */
export function DailyReminderRow() {
  const t = useTranslations(goalsCatalog);
  const format = useFormatters();
  const offline = useIsOffline();
  const preferences = useNotificationPreferencesQuery();
  const update = useUpdateNotificationPreferences();
  const category = preferences.data?.categories.find((row) => row.category === 'goals') ?? null;
  if (!category) return null;

  const reminderTime = new Date();
  reminderTime.setHours(STREAK_RISK_LOCAL_HOUR, 0, 0, 0);

  const toggle = (push: boolean) => {
    const change = { category: category.category, push };

    update.mutate(
      { categories: [change] },
      {
        onError: (error) =>
          showToast({ tone: 'danger', title: t('reminderNotSaved'), description: errorMessage(error) })
      }
    );
  };

  return (
    <ItemGroup>
      <Item>
        <ItemMedia>
          <IconTile icon={BellIcon} tone="primary" shape="circle" size={36} />
        </ItemMedia>
        <ItemContent>
          <ItemTitle>{t('dailyReminder')}</ItemTitle>
          <ItemDescription>{t('dailyReminderDescription', { time: format.time(reminderTime) })}</ItemDescription>
        </ItemContent>
        <ItemActions>
          <Switch
            accessibilityLabel={t('dailyReminder')}
            value={category.push}
            disabled={category.locked || offline}
            onValueChange={toggle}
          />
        </ItemActions>
      </Item>
    </ItemGroup>
  );
}
