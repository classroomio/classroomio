import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { GearSixIcon } from 'phosphor-react-native/src/icons/GearSix';
import { BottomSheetModalProvider } from '@gorhom/bottom-sheet';
import * as ImagePicker from 'expo-image-picker';
import { router, useLocalSearchParams, usePreventRemove } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { KeyboardAwareScrollView } from 'react-native-keyboard-controller';

import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/feature/common/components/alert-dialog';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Card } from '@/feature/common/components/card';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { Field, FieldError, FieldLabel } from '@/feature/common/components/field';
import { InputGroup, InputGroupInput } from '@/feature/common/components/input';
import { withModalSafeArea } from '@/feature/common/components/modal-safe-area';
import { Skeleton } from '@/feature/common/components/skeleton';
import { Spinner } from '@/feature/common/components/spinner';
import { Switch } from '@/feature/common/components/switch';
import { Text } from '@/feature/common/components/text';
import { GUTTER, RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useUpdateCourseMutation, useUploadImageMutation } from '@/feature/staff/api/course-settings';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import { useTeachCourseQuery } from '@/feature/teach/api/teach-course';
import type { TeachCourse } from '@/feature/teach/types/teach';
import { showToast } from '@/feature/toast/helpers/toast-store';

type Draft = {
  title: string;
  description: string;
  bannerImage: string;
  isPublished: boolean;
  allowSelfEnrollment: boolean;
  certificateDownloadable: boolean;
};

function draftOf(course: TeachCourse): Draft {
  const metadata = course.metadata ?? {};

  return {
    title: course.title ?? '',
    description: course.description ?? '',
    bannerImage: course.bannerImage ?? '',
    isPublished: course.isPublished === true,
    allowSelfEnrollment: metadata.allowSelfEnrollment ?? metadata.allowNewStudent ?? true,
    certificateDownloadable: course.certificate?.isDownloadable === true
  };
}

type SettingSwitchProps = {
  label: string;
  description: string;
  value: boolean;
  onValueChange: (value: boolean) => void;
};

function SettingSwitch({ label, description, value, onValueChange }: SettingSwitchProps) {
  return (
    <View style={styles.settingRow}>
      <View style={styles.settingCopy}>
        <Text variant="bodyStrong">{label}</Text>
        <Text variant="caption" tone="muted">
          {description}
        </Text>
      </View>
      <Switch value={value} onValueChange={onValueChange} accessibilityLabel={label} />
    </View>
  );
}

function SettingsForm({ course }: { course: TeachCourse }) {
  const t = useTranslations(staffCatalog);
  const { colors } = useTheme();
  const initial = useRef(draftOf(course));
  const [draft, setDraft] = useState<Draft>(initial.current);
  const [submitted, setSubmitted] = useState(false);
  const [confirmingDiscard, setConfirmingDiscard] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const pendingLeave = useRef<(() => void) | null>(null);
  const update = useUpdateCourseMutation(course.id);
  const upload = useUploadImageMutation();
  const titleMissing = draft.title.trim().length === 0;
  const descriptionMissing = draft.description.trim().length === 0;
  const invalid = titleMissing || descriptionMissing;
  const dirty = JSON.stringify(draft) !== JSON.stringify(initial.current);
  const busy = update.isPending || upload.isPending;

  const set = <Key extends keyof Draft>(key: Key, value: Draft[Key]) =>
    setDraft((current) => ({ ...current, [key]: value }));

  usePreventRemove(dirty && !leaving, ({ repeat }) => {
    pendingLeave.current = repeat;
    setConfirmingDiscard(true);
  });

  useEffect(() => {
    if (!leaving) return;

    pendingLeave.current?.();
    pendingLeave.current = null;
  }, [leaving]);

  const pickImage = async () => {
    let result: ImagePicker.ImagePickerResult;
    try {
      result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: 'images',
        quality: 0.85,
        allowsEditing: true,
        aspect: [16, 9]
      });
    } catch (error) {
      showToast({ tone: 'danger', title: t('imageUploadFailed'), description: errorMessage(error) });
      return;
    }
    const asset = result.canceled ? null : result.assets[0];
    if (!asset) return;

    upload.mutate(
      { uri: asset.uri, mimeType: asset.mimeType, fileName: asset.fileName },
      {
        onSuccess: (url) => set('bannerImage', url),
        onError: (error) =>
          showToast({ tone: 'danger', title: t('imageUploadFailed'), description: errorMessage(error) })
      }
    );
  };

  const save = () => {
    setSubmitted(true);
    if (invalid || !dirty || busy) return;

    const metadata = { ...(course.metadata ?? {}), allowSelfEnrollment: draft.allowSelfEnrollment };
    const certificate = { ...(course.certificate ?? {}), isDownloadable: draft.certificateDownloadable };

    update.mutate(
      {
        title: draft.title.trim(),
        description: draft.description.trim(),
        bannerImage: draft.bannerImage,
        isPublished: draft.isPublished,
        metadata,
        certificate
      },
      {
        onSuccess: () => {
          successHaptic();
          showToast({ tone: 'success', title: t('settingsSaved') });
          initial.current = draft;
          pendingLeave.current = null;
          setLeaving(true);
          router.back();
        },
        onError: (error) =>
          showToast({ tone: 'danger', title: t('settingsSaveFailed'), description: errorMessage(error) })
      }
    );
  };

  return (
    <>
      <KeyboardAwareScrollView
        contentInsetAdjustmentBehavior="automatic"
        bottomOffset={SPACING.xl}
        keyboardShouldPersistTaps="handled"
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      >
        <Card style={styles.card}>
          <Field invalid={submitted && titleMissing}>
            <FieldLabel>{t('titleLabel')}</FieldLabel>
            <InputGroup>
              <InputGroupInput value={draft.title} onChangeText={(value) => set('title', value)} />
            </InputGroup>
            {submitted && titleMissing ? <FieldError>{t('titleRequired')}</FieldError> : null}
          </Field>
          <Field invalid={submitted && descriptionMissing}>
            <FieldLabel>{t('descriptionLabel')}</FieldLabel>
            <InputGroup style={styles.multilineGroup}>
              <InputGroupInput
                value={draft.description}
                onChangeText={(value) => set('description', value)}
                multiline
                textAlignVertical="top"
                style={styles.multilineInput}
              />
            </InputGroup>
            {submitted && descriptionMissing ? <FieldError>{t('descriptionRequired')}</FieldError> : null}
          </Field>

          <View style={styles.settingRow}>
            <View>
              <CourseThumbnail uri={draft.bannerImage || course.logo} size={52} recyclingKey={course.id} />
              {upload.isPending ? (
                <View style={[StyleSheet.absoluteFill, styles.thumbnailBusy]}>
                  <Spinner />
                </View>
              ) : null}
            </View>
            <View style={styles.settingCopy}>
              <Text variant="bodyStrong">{t('thumbnailLabel')}</Text>
              <Text variant="caption" tone="muted">
                {t('thumbnailDescription')}
              </Text>
            </View>
            <Button variant="outline" size="sm" disabled={busy} onPress={pickImage}>
              <ButtonText>{t('changeThumbnail')}</ButtonText>
            </Button>
          </View>

          <SettingSwitch
            label={t('publishedLabel')}
            description={draft.isPublished ? t('visibleToLearners') : t('hiddenFromLearners')}
            value={draft.isPublished}
            onValueChange={(value) => set('isPublished', value)}
          />
          <SettingSwitch
            label={t('accessLabel')}
            description={draft.allowSelfEnrollment ? t('accessAnyone') : t('accessInviteOnly')}
            value={draft.allowSelfEnrollment}
            onValueChange={(value) => set('allowSelfEnrollment', value)}
          />
          <SettingSwitch
            label={t('certificateLabel')}
            description={draft.certificateDownloadable ? t('certificateIssued') : t('certificateNotIssued')}
            value={draft.certificateDownloadable}
            onValueChange={(value) => set('certificateDownloadable', value)}
          />
        </Card>

        <Button size="lg" disabled={!dirty || busy} onPress={save}>
          {update.isPending ? <ButtonSpinner /> : <ButtonText>{t('saveChanges')}</ButtonText>}
        </Button>
      </KeyboardAwareScrollView>

      <AlertDialog
        open={confirmingDiscard}
        onOpenChange={(open) => {
          setConfirmingDiscard(open);
          if (!open && !leaving) pendingLeave.current = null;
        }}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t('discardTitle')}</AlertDialogTitle>
          <AlertDialogDescription>{t('discardDescription')}</AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel>{t('keepEditing')}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onPress={() => {
                setLeaving(true);
                setConfirmingDiscard(false);
              }}
            >
              {t('discard')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function CourseSettingsScreen() {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();
  const course = useTeachCourseQuery(courseId);

  return (
    <BottomSheetModalProvider>
      {course.data ? (
        <SettingsForm course={course.data} />
      ) : (
        <View style={[styles.fill, styles.loading, { backgroundColor: colors.background }]}>
          {course.isError ? (
            <Empty>
              <EmptyMedia icon={GearSixIcon} />
              <EmptyTitle>{t('settingsLoadError')}</EmptyTitle>
              <EmptyDescription>{errorMessage(course.error)}</EmptyDescription>
              <EmptyContent>
                <Button variant="outline" onPress={() => course.refetch()}>
                  <ButtonIcon icon={ArrowsClockwiseIcon} />
                  <ButtonText>{common('retry')}</ButtonText>
                </Button>
              </EmptyContent>
            </Empty>
          ) : (
            <>
              <Skeleton height={180} radius={RADII.xl} />
              <Skeleton height={48} />
              <Skeleton height={120} />
              <Skeleton height={48} />
            </>
          )}
        </View>
      )}
    </BottomSheetModalProvider>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  loading: { paddingHorizontal: GUTTER, paddingTop: SPACING.lg, gap: SPACING.md },
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.lg, paddingBottom: SPACING.xxl, gap: SPACING.md },
  card: { padding: SPACING.md, gap: SPACING.md },
  settingRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.sm },
  settingCopy: { flex: 1, gap: 2 },
  thumbnailBusy: { alignItems: 'center', justifyContent: 'center' },
  multilineGroup: { alignItems: 'stretch', minHeight: 120 },
  multilineInput: { minHeight: 120 }
});

export default withModalSafeArea(CourseSettingsScreen);
