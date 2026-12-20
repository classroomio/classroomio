import { useRef } from 'react';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemTitle
} from '@/feature/common/components/item';
import {
  OptionSheet,
  OptionSheetCancel,
  OptionSheetItem,
  OptionSheetTitle
} from '@/feature/common/components/option-sheet';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { THEME_OPTIONS } from '@/feature/settings/constants/settings';
import { setThemePreference, useThemePreference } from '@/feature/settings/helpers/theme-preference-store';
import { settingsCatalog } from '@/feature/settings/translations/catalog';

/** The theme row; tapping it offers System, Light and Dark, and a choice applies at once. */
export function ThemeSetting() {
  const t = useTranslations(settingsCatalog);
  const preference = useThemePreference();
  const sheet = useRef<SheetRef>(null);
  const current = THEME_OPTIONS.find((option) => option.value === preference);

  return (
    <>
      <Item onPress={() => sheet.current?.present()}>
        <ItemContent>
          <ItemTitle numberOfLines={1}>{t('theme')}</ItemTitle>
          {current ? <ItemDescription numberOfLines={1}>{t(current.labelKey)}</ItemDescription> : null}
        </ItemContent>
        <ItemActions>
          <ItemChevron />
        </ItemActions>
      </Item>

      <OptionSheet ref={sheet}>
        <OptionSheetTitle>{t('theme')}</OptionSheetTitle>
        {THEME_OPTIONS.map((option) => (
          <OptionSheetItem
            key={option.value}
            selected={option.value === preference}
            onSelect={() => setThemePreference(option.value)}
          >
            {t(option.labelKey)}
          </OptionSheetItem>
        ))}
        <OptionSheetCancel />
      </OptionSheet>
    </>
  );
}
