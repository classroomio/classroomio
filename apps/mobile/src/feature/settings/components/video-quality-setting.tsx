import { router } from 'expo-router';

import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemTitle
} from '@/feature/common/components/item';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { VIDEO_QUALITY_OPTIONS } from '@/feature/settings/constants/settings';
import { useVideoQuality } from '@/feature/settings/helpers/video-quality-store';
import { settingsCatalog } from '@/feature/settings/translations/catalog';

export function VideoQualitySetting() {
  const t = useTranslations(settingsCatalog);
  const quality = useVideoQuality();
  const option = VIDEO_QUALITY_OPTIONS.find((item) => item.value === quality);

  return (
    <Item onPress={() => router.push('/profile/video-quality')}>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{t('videoQuality')}</ItemTitle>
        {option ? <ItemDescription numberOfLines={1}>{t(option.labelKey)}</ItemDescription> : null}
      </ItemContent>
      <ItemActions>
        <ItemChevron />
      </ItemActions>
    </Item>
  );
}
