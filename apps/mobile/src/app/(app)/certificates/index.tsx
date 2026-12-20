import { MedalIcon } from 'phosphor-react-native/src/icons/Medal';
import { router } from 'expo-router';
import { StyleSheet, View } from 'react-native';

import {
  CertificateCard,
  CertificateCardBody,
  CertificateCardHeader
} from '@/feature/certificate/components/certificate-card';
import { PendingCertificateRow } from '@/feature/certificate/components/pending-certificate-row';
import { certificatesSummaryText, useCertificateCopy } from '@/feature/certificate/helpers/certificate-copy';
import { useCertificateWallet } from '@/feature/certificate/helpers/certificate-wallet';
import type { Certificate, PendingCertificate } from '@/feature/certificate/types/certificate';
import { Button, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyMedia,
  EmptyTitle
} from '@/feature/common/components/empty';
import { Card } from '@/feature/common/components/card';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { ScreenScrollView, ScreenSection, ScreenSectionHeader } from '@/feature/common/components/screen';
import { Skeleton } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useEnrolledCoursesQuery } from '@/feature/course/api/enrolled-courses';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import type { EnrolledCourse } from '@/feature/course/types/course';
import { useExploreCoursesQuery } from '@/feature/explore/api/explore-courses';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

function openCertificate(certificate: Certificate) {
  router.push({ pathname: '/certificates/[courseId]', params: { courseId: certificate.courseId } });
}

function openCourse(pending: PendingCertificate) {
  router.push({ pathname: '/course/[courseId]', params: { courseId: pending.courseId } });
}

function openExploreCourse(courseId: string) {
  router.push({ pathname: '/explore/[courseId]', params: { courseId } });
}

function lessonsLeftOf(course: EnrolledCourse | undefined) {
  if (!course?.nextLesson) return null;

  return course.lessonCount - course.nextLesson.position + 1;
}

const AVAILABLE_LIMIT = 5;

function CertificateStat({ value, label }: { value: string; label: string }) {
  return (
    <Card style={styles.stat} accessible accessibilityLabel={`${value} ${label}`}>
      <Text variant="title" style={styles.statValue}>
        {value}
      </Text>
      <Text variant="caption" tone="muted" numberOfLines={1}>
        {label}
      </Text>
    </Card>
  );
}

export default function CertificatesScreen() {
  const { query: certificates, earned, pending, offline, savedCourseIds, refresh } = useCertificateWallet();
  const copy = useCertificateCopy();
  const tc = useTranslations(commonCatalog);
  const { org } = useActiveOrg();
  const { t } = copy;
  const format = useFormatters();
  const offlineNow = useIsOffline();
  const enrolled = useEnrolledCoursesQuery();
  const explore = useExploreCoursesQuery();
  const enrolledById = new Map((enrolled.data ?? []).map((course) => [course.id, course]));
  const available = (explore.data?.pages[0]?.data ?? [])
    .filter((course) => course.hasCertificate)
    .slice(0, AVAILABLE_LIMIT);
  const showStats = certificates.isSuccess || earned.length > 0;

  return (
    <ScreenScrollView onRefresh={refresh}>
      {certificates.isPending && (
        <>
          <Skeleton height={216} radius={RADII.sheet} />
          <SkeletonList count={2} media="thumbnail" />
        </>
      )}

      {certificates.isError && earned.length === 0 && (
        <Empty>
          <EmptyMedia icon={MedalIcon} />
          <EmptyTitle>{t('listLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(certificates.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={refresh}>
              <ButtonText>{tc('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      )}

      {certificates.isSuccess && earned.length === 0 && (
        <Empty>
          <EmptyIllustration name="certificate" />
          <EmptyTitle>{t('emptyTitle')}</EmptyTitle>
          <EmptyDescription>{t('emptyDescription')}</EmptyDescription>
        </Empty>
      )}

      {showStats && (
        <View style={styles.stats}>
          <CertificateStat value={format.number(earned.length)} label={t('statEarned')} />
          <CertificateStat value={format.number(pending.length)} label={t('statInProgress')} />
          <CertificateStat value={format.number(available.length)} label={t('statAvailable')} />
        </View>
      )}

      {earned.length > 0 && (
        <ScreenSection>
          <Text variant="caption" tone="muted">
            {offline ? t('offlineNotice') : certificatesSummaryText(earned, copy)}
          </Text>
          <View style={styles.wallet}>
            {earned.map((certificate) => (
              <CertificateCard key={certificate.courseId} certificate={certificate} onPress={openCertificate}>
                <CertificateCardHeader issuer={org?.name} saved={savedCourseIds.has(certificate.courseId)} />
                <CertificateCardBody />
              </CertificateCard>
            ))}
          </View>
        </ScreenSection>
      )}

      {pending.length > 0 && (
        <ScreenSection>
          <ScreenSectionHeader title={t('sectionOnYourWay')} />
          <ItemGroup>
            {pending.map((item) => (
              <PendingCertificateRow
                key={item.courseId}
                pending={item}
                lessonsLeft={lessonsLeftOf(enrolledById.get(item.courseId))}
                onPress={openCourse}
              />
            ))}
          </ItemGroup>
        </ScreenSection>
      )}

      {!offlineNow && available.length > 0 && (
        <ScreenSection>
          <ScreenSectionHeader title={t('sectionAvailable')} />
          <ItemGroup>
            {available.map((course) => (
              <Item key={course.id} onPress={() => openExploreCourse(course.id)}>
                <ItemMedia>
                  <CourseThumbnail uri={course.bannerImage || course.logo} size={52} recyclingKey={course.id} />
                </ItemMedia>
                <ItemContent>
                  <ItemTitle>{course.title}</ItemTitle>
                  <ItemDescription>{t('availableDescription')}</ItemDescription>
                </ItemContent>
                <ItemActions>
                  <Button size="sm" variant="secondary" onPress={() => openExploreCourse(course.id)}>
                    <ButtonText>{t('start')}</ButtonText>
                  </Button>
                </ItemActions>
              </Item>
            ))}
          </ItemGroup>
        </ScreenSection>
      )}
    </ScreenScrollView>
  );
}

const styles = StyleSheet.create({
  wallet: { gap: SPACING.md },
  stats: { flexDirection: 'row', gap: SPACING.sm },
  stat: { flex: 1, gap: 2, padding: SPACING.md },
  statValue: { fontVariant: ['tabular-nums'] }
});
