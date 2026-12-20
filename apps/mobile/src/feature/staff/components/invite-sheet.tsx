import { CopyIcon } from 'phosphor-react-native/src/icons/Copy';
import { PaperPlaneTiltIcon } from 'phosphor-react-native/src/icons/PaperPlaneTilt';
import { ShareNetworkIcon } from 'phosphor-react-native/src/icons/ShareNetwork';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import * as Clipboard from 'expo-clipboard';
import { useState, type Ref } from 'react';
import { Share, StyleSheet, View } from 'react-native';

import { Banner, BannerContent, BannerDescription, BannerIcon, BannerTitle } from '@/feature/common/components/banner';
import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetHeader,
  SheetHeading,
  SheetTitle,
  useSheetDismiss,
  type SheetRef
} from '@/feature/common/components/bottom-sheet';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@/feature/common/components/field';
import { SegmentedControl, SegmentedControlItem } from '@/feature/common/components/segmented-control';
import { Skeleton } from '@/feature/common/components/skeleton';
import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useCourseInviteLinkQuery, useInviteByEmailMutation } from '@/feature/staff/api/course-people';
import { useStudentCapacityQuery } from '@/feature/staff/api/org-insights';
import { SheetTextArea } from '@/feature/staff/components/sheet-text-area';
import { parseEmailList } from '@/feature/staff/helpers/email-list';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { InvitePreset } from '@/feature/staff/types/staff';
import { showToast } from '@/feature/toast/helpers/toast-store';

const UPGRADE_REQUIRED = 'UPGRADE_REQUIRED';
const DEFAULT_PRESET: InvitePreset = 'MULTI_USE_7D';

type InviteFormProps = { courseId: string; courseTitle: string | null };

function InviteForm({ courseId, courseTitle }: InviteFormProps) {
  const t = useTranslations(staffCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const dismiss = useSheetDismiss();
  const capacity = useStudentCapacityQuery();
  const limitReached = capacity.data?.reached === true;
  const link = useCourseInviteLinkQuery(courseId);
  const invite = useInviteByEmailMutation(courseId);
  const [emailText, setEmailText] = useState('');
  const [preset, setPreset] = useState<InvitePreset>(DEFAULT_PRESET);
  const [submitted, setSubmitted] = useState(false);
  const { valid, invalid } = parseEmailList(emailText);
  const canSend = valid.length > 0 && invalid.length === 0 && !invite.isPending;

  const send = () => {
    setSubmitted(true);
    if (!canSend) return;

    invite.mutate(
      { emails: valid, preset },
      {
        onSuccess: () => {
          successHaptic();
          showToast({
            tone: 'success',
            title: t('invitesSent', { count: valid.length }),
            description: courseTitle ?? undefined
          });
          dismiss();
        },
        onError: (error) => {
          if ('code' in error && error.code === UPGRADE_REQUIRED) void capacity.refetch();

          showToast({ tone: 'danger', title: t('inviteFailed'), description: errorMessage(error) });
        }
      }
    );
  };

  const copyLink = async () => {
    if (!link.data) return;

    try {
      await Clipboard.setStringAsync(link.data.inviteLink);
      successHaptic();
      showToast({ tone: 'success', title: t('linkCopied') });
    } catch (error) {
      showToast({ tone: 'danger', title: errorMessage(error) });
    }
  };

  const shareLink = () => {
    if (!link.data) return;

    void Share.share({ message: courseTitle ? `${courseTitle}\n${link.data.inviteLink}` : link.data.inviteLink });
  };

  return (
    <View style={styles.body}>
      {limitReached ? (
        <Banner tone="warning">
          <BannerIcon icon={WarningCircleIcon} />
          <BannerContent>
            <BannerTitle>{t('studentLimitTitle')}</BannerTitle>
            <BannerDescription>
              {t('studentLimitDescription', {
                used: format.number(capacity.data?.used ?? 0),
                limit: format.number(capacity.data?.limit ?? 0)
              })}
            </BannerDescription>
          </BannerContent>
        </Banner>
      ) : null}

      <Field invalid={submitted && invalid.length > 0}>
        <FieldLabel>{t('emailsLabel')}</FieldLabel>
        <SheetTextArea
          value={emailText}
          onChangeText={setEmailText}
          invalid={submitted && invalid.length > 0}
          autoCapitalize="none"
          autoCorrect={false}
          keyboardType="email-address"
          textContentType="emailAddress"
          placeholder={t('emailsPlaceholder')}
          accessibilityLabel={t('emailsLabel')}
        />
        {invalid.length > 0 ? (
          <FieldError>{t('invalidEmails', { count: invalid.length, emails: invalid.join(', ') })}</FieldError>
        ) : (
          <FieldDescription>{t('emailsDescription')}</FieldDescription>
        )}
      </Field>

      <View style={styles.group}>
        <Text variant="captionStrong" tone="muted">
          {t('inviteExpiry')}
        </Text>
        <SegmentedControl value={preset} onValueChange={setPreset}>
          <SegmentedControlItem value="ONE_TIME_24H">{t('expiry24h')}</SegmentedControlItem>
          <SegmentedControlItem value="MULTI_USE_7D">{t('expiry7d')}</SegmentedControlItem>
          <SegmentedControlItem value="MULTI_USE_30D">{t('expiry30d')}</SegmentedControlItem>
        </SegmentedControl>
      </View>

      <Button size="lg" disabled={!canSend} onPress={send}>
        {invite.isPending ? <ButtonSpinner /> : <ButtonIcon icon={PaperPlaneTiltIcon} />}
        <ButtonText>{valid.length > 0 ? t('sendInvites', { count: valid.length }) : t('sendInvitesEmpty')}</ButtonText>
      </Button>

      <View style={styles.group}>
        <Text variant="subheading">{t('shareLink')}</Text>
        <Text variant="caption" tone="muted">
          {t('shareLinkDescription')}
        </Text>
        {link.isPending ? <Skeleton height={20} width="80%" /> : null}
        {link.isError ? (
          <Text variant="caption" tone="danger">
            {t('linkLoadErrorInline', { error: errorMessage(link.error) })}
          </Text>
        ) : null}
        {link.data ? (
          <>
            <Text variant="body" selectable numberOfLines={2}>
              {link.data.inviteLink}
            </Text>
            {link.data.isRevoked ? (
              <Text variant="caption" tone="warning">
                {t('linkDisabled')}
              </Text>
            ) : link.data.joinCount > 0 ? (
              <Text variant="caption" tone="subtle">
                {t('linkJoins', { count: link.data.joinCount })}
              </Text>
            ) : null}
            {!link.data.isRevoked ? (
              <View style={styles.linkActions}>
                <Button variant="secondary" style={styles.linkAction} onPress={copyLink}>
                  <ButtonIcon icon={CopyIcon} />
                  <ButtonText>{t('copyLink')}</ButtonText>
                </Button>
                <Button variant="secondary" style={styles.linkAction} onPress={shareLink}>
                  <ButtonIcon icon={ShareNetworkIcon} />
                  <ButtonText>{common('share')}</ButtonText>
                </Button>
              </View>
            ) : null}
          </>
        ) : null}
      </View>
    </View>
  );
}

type InviteSheetProps = InviteFormProps & { ref?: Ref<SheetRef> };

/** Invites students to a course by email or with the course link. Present it through its ref. */
export function InviteSheet({ ref, courseId, courseTitle }: InviteSheetProps) {
  const t = useTranslations(staffCatalog);
  const [formKey, setFormKey] = useState(0);

  return (
    <Sheet ref={ref} onDismiss={() => setFormKey((key) => key + 1)}>
      <SheetHeader>
        <SheetHeading>
          <SheetTitle>{t('inviteTitle')}</SheetTitle>
          {courseTitle ? <SheetDescription>{courseTitle}</SheetDescription> : null}
        </SheetHeading>
        <SheetClose />
      </SheetHeader>
      <InviteForm key={formKey} courseId={courseId} courseTitle={courseTitle} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  body: { gap: SPACING.lg, paddingHorizontal: GUTTER },
  group: { gap: SPACING.xs },
  linkActions: { flexDirection: 'row', gap: SPACING.xs },
  linkAction: { flex: 1 }
});
