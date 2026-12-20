import { CheckCircleIcon } from 'phosphor-react-native/src/icons/CheckCircle';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { useQuery } from '@tanstack/react-query';
import { useRef } from 'react';
import { StyleSheet, View } from 'react-native';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Progress } from '@/feature/common/components/progress';
import { SPACING } from '@/feature/common/constants/layout';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { DownloadSheet } from '@/feature/downloads/components/download-sheet';
import { courseDownloadPercent } from '@/feature/downloads/helpers/download-copy';
import { planDownload } from '@/feature/downloads/helpers/download-manager';
import { useCourseDownload } from '@/feature/downloads/helpers/download-store';
import { formatBytes } from '@/feature/downloads/helpers/format-bytes';
import { downloadsCatalog } from '@/feature/downloads/translations/catalog';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const PLAN_STALE_MS = 10 * 60 * 1000;

/** Downloads the course for offline use, showing its size, progress or stored size. Opens the download sheet. */
export function CourseDownloadButton({ courseId }: { courseId: string }) {
  const t = useTranslations(downloadsCatalog);
  const locale = useLocale();
  const offline = useIsOffline();
  const sheet = useRef<SheetRef>(null);
  const course = useCourseDownload(courseId);
  const status = course?.status ?? null;
  const plan = useQuery({
    queryKey: ['downloads', 'plan', courseId, null],
    queryFn: () => planDownload(courseId),
    enabled: !offline && !course,
    staleTime: PLAN_STALE_MS,
    retry: 1
  });
  const busy = status === 'downloading' || status === 'queued' || status === 'waiting' || status === 'paused';
  const plannedSize = plan.data && plan.data.sizeBytes > 0 ? formatBytes(plan.data.sizeBytes, locale) : null;

  const label =
    status === 'complete' && course
      ? t('downloadedWithSize', { size: formatBytes(course.bytes, locale) })
      : status === 'downloading'
        ? t('courseDownloading')
        : status === 'paused'
          ? t('coursePaused')
          : status === 'queued' || status === 'waiting'
            ? t('courseQueued')
            : plannedSize
              ? t('downloadWithSize', { size: plannedSize })
              : t('downloadCourse');

  return (
    <View style={styles.root}>
      <Button variant="outline" disabled={offline && !course} onPress={() => sheet.current?.present()}>
        <ButtonIcon icon={status === 'complete' ? CheckCircleIcon : DownloadSimpleIcon} />
        <ButtonText>{label}</ButtonText>
      </Button>
      {busy && course ? <Progress value={courseDownloadPercent(course)} /> : null}
      <DownloadSheet ref={sheet} courseId={courseId} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { gap: SPACING.xs }
});
