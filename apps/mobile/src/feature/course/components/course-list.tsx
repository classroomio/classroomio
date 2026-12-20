import { ArrowSquareOutIcon } from 'phosphor-react-native/src/icons/ArrowSquareOut';
import { DownloadSimpleIcon } from 'phosphor-react-native/src/icons/DownloadSimple';
import { LinkIcon } from 'phosphor-react-native/src/icons/Link';
import { FlashList } from '@shopify/flash-list';
import * as Clipboard from 'expo-clipboard';
import { router } from 'expo-router';
import { useRef, useState, type ReactElement } from 'react';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import {
  OptionSheet,
  OptionSheetCancel,
  OptionSheetItem,
  OptionSheetTitle
} from '@/feature/common/components/option-sheet';
import { PullRefreshControl, type RefreshHandler } from '@/feature/common/components/pull-refresh-control';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useCourseWebUrl } from '@/feature/course/helpers/course-web-url';
import { courseCatalog } from '@/feature/course/translations/catalog';
import type { EnrolledCourse } from '@/feature/course/types/course';
import { DownloadSheet } from '@/feature/downloads/components/download-sheet';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { showToast } from '@/feature/toast/helpers/toast-store';

import { CourseCard } from './course-card';

type CourseActions = {
  webUrl: (courseId: string) => string | null;
  onDownload: (courseId: string) => void;
  onCopyLink: (url: string) => void;
  onOpenMenu: (course: EnrolledCourse) => void;
};

function courseHref(courseId: string) {
  return { pathname: '/course/[courseId]', params: { courseId } } as const;
}

type CourseListProps = {
  courses: EnrolledCourse[];
  header?: ReactElement;
  footer?: ReactElement;
  empty?: ReactElement;
  onRefresh: RefreshHandler;
};

/** The learner's courses as full-width artwork cards. Long-press a card for Open, Download and Copy link. */
export function CourseList({ courses, header, footer, empty, onRefresh }: CourseListProps) {
  const t = useTranslations(courseCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const { width } = useWindowDimensions();
  const cardWidth = width - GUTTER * 2;
  const webUrl = useCourseWebUrl();
  const [downloadCourseId, setDownloadCourseId] = useState<string | null>(null);
  const downloadSheet = useRef<SheetRef>(null);
  const [menuCourse, setMenuCourse] = useState<EnrolledCourse | null>(null);
  const menu = useRef<SheetRef>(null);
  const menuUrl = menuCourse ? webUrl(menuCourse.id) : null;

  const actions: CourseActions = {
    webUrl,
    onDownload: (courseId) => {
      setDownloadCourseId(courseId);
      downloadSheet.current?.present();
    },
    onCopyLink: (url) => {
      void Clipboard.setStringAsync(url).then(() => showToast({ tone: 'success', title: t('linkCopied') }));
    },
    onOpenMenu: (course) => {
      setMenuCourse(course);
      menu.current?.present();
    }
  };

  return (
    <>
      <FlashList
        {...assistantScrollHandlers}
        data={courses}
        keyExtractor={(course) => course.id}
        renderItem={({ item }) => (
          <View style={styles.item}>
            <CourseCard course={item} width={cardWidth} showKind onLongPress={() => actions.onOpenMenu(item)} />
          </View>
        )}
        ListHeaderComponent={header}
        ListFooterComponent={footer}
        ListEmptyComponent={empty}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        refreshControl={<PullRefreshControl onRefresh={onRefresh} />}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />

      <DownloadSheet ref={downloadSheet} courseId={downloadCourseId} onDismiss={() => setDownloadCourseId(null)} />

      <OptionSheet ref={menu} onDismiss={() => setMenuCourse(null)}>
        {menuCourse ? (
          <>
            <OptionSheetTitle>{menuCourse.title}</OptionSheetTitle>
            <OptionSheetItem icon={ArrowSquareOutIcon} onSelect={() => router.push(courseHref(menuCourse.id))}>
              {common('open')}
            </OptionSheetItem>
            <OptionSheetItem icon={DownloadSimpleIcon} onSelect={() => actions.onDownload(menuCourse.id)}>
              {t('menuDownload')}
            </OptionSheetItem>
            {menuUrl ? (
              <OptionSheetItem icon={LinkIcon} onSelect={() => actions.onCopyLink(menuUrl)}>
                {t('menuCopyLink')}
              </OptionSheetItem>
            ) : null}
          </>
        ) : null}
        <OptionSheetCancel />
      </OptionSheet>
    </>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.xxxl },
  item: { paddingBottom: SPACING.lg }
});
