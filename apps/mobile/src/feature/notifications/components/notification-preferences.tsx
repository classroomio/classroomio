import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { SlidersHorizontalIcon } from 'phosphor-react-native/src/icons/SlidersHorizontal';
import type { TNotificationCategory } from '@cio/utils/constants/notifications';
import { createContext, use, useRef, useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemTitle
} from '@/feature/common/components/item';
import {
  OptionSheet,
  OptionSheetCancel,
  OptionSheetItem,
  OptionSheetTitle
} from '@/feature/common/components/option-sheet';
import { Skeleton } from '@/feature/common/components/skeleton';
import { Switch } from '@/feature/common/components/switch';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import {
  useNotificationPreferencesQuery,
  useUpdateNotificationPreferences
} from '@/feature/notifications/api/notification-preferences';
import { NOTIFICATION_CATEGORY_DISPLAY } from '@/feature/notifications/constants/notifications';
import {
  DEFAULT_QUIET_HOURS,
  QUIET_HOURS_OPTIONS,
  deviceTimezone,
  formatMinuteOfDay
} from '@/feature/notifications/helpers/quiet-hours';
import { notificationsCatalog } from '@/feature/notifications/translations/catalog';
import type {
  CategoryPreference,
  NotificationPreferences as Preferences,
  NotificationPreferencesUpdate
} from '@/feature/notifications/types/notifications';
import { SettingValue } from '@/feature/settings/components/setting-value';
import { showToast } from '@/feature/toast/helpers/toast-store';

type NotificationPreferencesContextValue = {
  preferences: Preferences | undefined;
  query: ReturnType<typeof useNotificationPreferencesQuery>;
  update: (update: NotificationPreferencesUpdate) => void;
};

const NotificationPreferencesContext = createContext<NotificationPreferencesContextValue | null>(null);

function useNotificationPreferences() {
  const context = use(NotificationPreferencesContext);
  if (!context) throw new Error('Notification preference parts must be inside NotificationPreferences');

  return context;
}

export function NotificationPreferences({ children }: { children: ReactNode }) {
  const t = useTranslations(notificationsCatalog);
  const query = useNotificationPreferencesQuery();
  const mutation = useUpdateNotificationPreferences();

  const update = (change: NotificationPreferencesUpdate) => {
    mutation.mutate(change, {
      onError: (error) => showToast({ tone: 'danger', title: t('changeNotSaved'), description: errorMessage(error) })
    });
  };

  return (
    <NotificationPreferencesContext value={{ preferences: query.data, query, update }}>
      {children}
    </NotificationPreferencesContext>
  );
}

/** Skeleton while loading and an error with retry; renders nothing once preferences are loaded. */
export function NotificationPreferencesStatus() {
  const t = useTranslations(notificationsCatalog);
  const common = useTranslations(commonCatalog);
  const { preferences, query } = useNotificationPreferences();
  if (preferences) return null;

  if (query.isError) {
    return (
      <Empty>
        <EmptyMedia icon={SlidersHorizontalIcon} />
        <EmptyTitle>{t('settingsLoadError')}</EmptyTitle>
        <EmptyDescription>{errorMessage(query.error)}</EmptyDescription>
        <EmptyContent>
          <Button variant="outline" onPress={() => void query.refetch()}>
            <ButtonIcon icon={ArrowsClockwiseIcon} />
            <ButtonText>{common('retry')}</ButtonText>
          </Button>
        </EmptyContent>
      </Empty>
    );
  }

  return (
    <View style={styles.skeleton}>
      <Skeleton height={232} radius={RADII.xl} />
      <Skeleton height={64} radius={RADII.xl} />
    </View>
  );
}

function categoryEnabled(row: CategoryPreference) {
  return row.push || row.inApp || row.email === true;
}

/** One switch per category, in `categories` order; each switch sets push, in-app and email together. */
export function NotificationCategoryGroup({ categories }: { categories: TNotificationCategory[] }) {
  const { preferences } = useNotificationPreferences();
  if (!preferences) return null;

  const rows = categories
    .map((category) => preferences.categories.find((row) => row.category === category))
    .filter((row): row is CategoryPreference => Boolean(row));
  if (rows.length === 0) return null;

  return (
    <ItemGroup>
      {rows.map((row) => (
        <NotificationCategorySwitch key={row.category} row={row} />
      ))}
    </ItemGroup>
  );
}

function NotificationCategorySwitch({ row }: { row: CategoryPreference }) {
  const t = useTranslations(notificationsCatalog);
  const { update } = useNotificationPreferences();
  const label = t(NOTIFICATION_CATEGORY_DISPLAY[row.category].label);

  const toggle = (enabled: boolean) => {
    const email = row.email === null ? undefined : enabled;
    update({ categories: [{ category: row.category, push: enabled, inApp: enabled, email }] });
  };

  return (
    <Item>
      <ItemContent>
        <ItemTitle>{label}</ItemTitle>
      </ItemContent>
      <ItemActions>
        <Switch accessibilityLabel={label} value={categoryEnabled(row)} disabled={row.locked} onValueChange={toggle} />
      </ItemActions>
    </Item>
  );
}

type QuietHoursField = 'startMinute' | 'endMinute';

export function QuietHoursGroup() {
  const t = useTranslations(notificationsCatalog);
  const locale = useLocale();
  const { preferences, update } = useNotificationPreferences();
  const [editing, setEditing] = useState<QuietHoursField | null>(null);
  const picker = useRef<SheetRef>(null);
  if (!preferences || !preferences.pushAvailable) return null;

  const quietHours = preferences.quietHours;
  const range = quietHours ?? DEFAULT_QUIET_HOURS;
  const start = formatMinuteOfDay(range.startMinute, locale);
  const end = formatMinuteOfDay(range.endMinute, locale);

  const edit = (field: QuietHoursField) => {
    setEditing(field);
    picker.current?.present();
  };

  const toggle = (enabled: boolean) => {
    const timezone = deviceTimezone();
    update({ quietHours: enabled ? { ...DEFAULT_QUIET_HOURS, timezone } : null });
  };

  const setField = (field: QuietHoursField, minute: number) => {
    const timezone = deviceTimezone();
    const current = quietHours ?? { ...DEFAULT_QUIET_HOURS, timezone };
    update({ quietHours: { ...current, [field]: minute, timezone } });
  };

  return (
    <>
      <ItemGroup>
        <Item>
          <ItemContent>
            <ItemTitle>{t('quietHours')}</ItemTitle>
            <ItemDescription>{t('quietHoursRange', { start, end })}</ItemDescription>
          </ItemContent>
          <ItemActions>
            <Switch accessibilityLabel={t('quietHours')} value={Boolean(quietHours)} onValueChange={toggle} />
          </ItemActions>
        </Item>
        {quietHours ? (
          <Item onPress={() => edit('startMinute')}>
            <ItemContent>
              <ItemTitle>{t('quietFrom')}</ItemTitle>
            </ItemContent>
            <ItemActions>
              <SettingValue>{start}</SettingValue>
              <ItemChevron />
            </ItemActions>
          </Item>
        ) : null}
        {quietHours ? (
          <Item onPress={() => edit('endMinute')}>
            <ItemContent>
              <ItemTitle>{t('quietUntil')}</ItemTitle>
            </ItemContent>
            <ItemActions>
              <SettingValue>{end}</SettingValue>
              <ItemChevron />
            </ItemActions>
          </Item>
        ) : null}
      </ItemGroup>

      <OptionSheet ref={picker} onDismiss={() => setEditing(null)}>
        <OptionSheetTitle>{editing === 'endMinute' ? t('quietEnd') : t('quietStart')}</OptionSheetTitle>
        {QUIET_HOURS_OPTIONS.map((minute) => (
          <OptionSheetItem
            key={minute}
            selected={editing !== null && quietHours?.[editing] === minute}
            onSelect={() => editing && setField(editing, minute)}
          >
            {formatMinuteOfDay(minute, locale)}
          </OptionSheetItem>
        ))}
        <OptionSheetCancel />
      </OptionSheet>
    </>
  );
}

const styles = StyleSheet.create({
  skeleton: { gap: SPACING.xl }
});
