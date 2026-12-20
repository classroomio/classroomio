import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { WifiSlashIcon } from 'phosphor-react-native/src/icons/WifiSlash';
import { Stack } from 'expo-router';
import { StyleSheet } from 'react-native';

import { Banner, BannerContent, BannerDescription, BannerIcon } from '@/feature/common/components/banner';
import { Card } from '@/feature/common/components/card';
import { Icon } from '@/feature/common/components/icon';
import { ItemGroup } from '@/feature/common/components/item';
import { ScreenScrollView } from '@/feature/common/components/screen';
import { Text } from '@/feature/common/components/text';
import { SPACING } from '@/feature/common/constants/layout';
import { DownloadCourseRow } from '@/feature/downloads/components/download-course-row';
import { DownloadSettingsGroup } from '@/feature/downloads/components/download-settings-group';
import { StorageSummary } from '@/feature/downloads/components/storage-summary';
import { availableDiskSpace } from '@/feature/downloads/helpers/download-files';
import { useDownloadedBytes, useDownloadedCourseIds } from '@/feature/downloads/helpers/download-store';
import { downloadsCatalog } from '@/feature/downloads/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { SyncQueuePanel } from '@/feature/offline/components/sync-queue-panel';
import { useUnsyncedCount } from '@/feature/offline/helpers/sync-queue';

export default function DownloadsScreen() {
  const t = useTranslations(downloadsCatalog);
  const courseIds = useDownloadedCourseIds();
  const usedBytes = useDownloadedBytes();
  const unsyncedCount = useUnsyncedCount();

  return (
    <>
      <Stack.Screen options={{ title: t('downloadsTitle') }} />
      <ScreenScrollView>
        <StorageSummary usedBytes={usedBytes} freeBytes={availableDiskSpace()} />

        {courseIds.length === 0 ? (
          <Card style={styles.empty}>
            <Icon icon={DownloadSimpleIcon} size={24} tone="muted" />
            <Text variant="bodyStrong">{t('noDownloadsTitle')}</Text>
            <Text variant="caption" tone="muted" style={styles.emptyDescription}>
              {t('noDownloadsDescription')}
            </Text>
          </Card>
        ) : (
          <ItemGroup>
            {courseIds.map((courseId) => (
              <DownloadCourseRow key={courseId} courseId={courseId} />
            ))}
          </ItemGroup>
        )}

        <DownloadSettingsGroup />

        {unsyncedCount > 0 ? <SyncQueuePanel /> : null}

        <Banner tone="info">
          <BannerIcon icon={WifiSlashIcon} />
          <BannerContent>
            <BannerDescription>{t('needsConnectionNote')}</BannerDescription>
          </BannerContent>
        </Banner>
      </ScreenScrollView>
    </>
  );
}

const styles = StyleSheet.create({
  empty: { alignItems: 'center', gap: SPACING.xs, paddingVertical: SPACING.xxl, paddingHorizontal: SPACING.xl },
  emptyDescription: { textAlign: 'center' }
});
