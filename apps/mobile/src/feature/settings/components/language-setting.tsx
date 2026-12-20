import { router } from 'expo-router';

import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemTitle
} from '@/feature/common/components/item';
import { LOCALE_NAMES } from '@/feature/i18n/constants/locales';
import { useLocalePreference } from '@/feature/i18n/helpers/locale-store';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { settingsCatalog } from '@/feature/settings/translations/catalog';

export function LanguageSetting() {
  const t = useTranslations(settingsCatalog);
  const preference = useLocalePreference();

  return (
    <Item onPress={() => router.push('/profile/language')}>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{t('language')}</ItemTitle>
        <ItemDescription numberOfLines={1}>
          {preference === 'system' ? t('languageSystem') : LOCALE_NAMES[preference]}
        </ItemDescription>
      </ItemContent>
      <ItemActions>
        <ItemChevron />
      </ItemActions>
    </Item>
  );
}
