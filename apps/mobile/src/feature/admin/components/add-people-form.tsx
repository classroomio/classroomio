import { UsersIcon } from 'phosphor-react-native/src/icons/Users';
import { WarningCircleIcon } from 'phosphor-react-native/src/icons/WarningCircle';
import { ROLE } from '@cio/utils/constants/roles';
import * as Clipboard from 'expo-clipboard';
import { useState } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  useInviteStudentsMutation,
  useInviteTeamMutation,
  useOrgInviteLinkMutation
} from '@/feature/admin/api/org-invites';
import { studentInviteSummary } from '@/feature/admin/helpers/student-invite-summary';
import { adminCatalog } from '@/feature/admin/translations/catalog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogTitle
} from '@/feature/common/components/alert-dialog';
import { Banner, BannerContent, BannerDescription, BannerIcon, BannerTitle } from '@/feature/common/components/banner';
import { Button, ButtonIcon, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import { ChipGroup, ChipGroupItem } from '@/feature/common/components/chip-group';
import { Field, FieldDescription, FieldError } from '@/feature/common/components/field';
import { InputGroup, InputGroupInput } from '@/feature/common/components/input';
import { SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { errorHaptic, successHaptic } from '@/feature/common/helpers/haptics';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { orgCatalog } from '@/feature/org/translations/catalog';
import { useStudentCapacityQuery } from '@/feature/staff/api/org-insights';
import { parseEmailList } from '@/feature/staff/helpers/email-list';
import { showToast } from '@/feature/toast/helpers/toast-store';

type InviteRole = 'student' | 'tutor';

const ROLE_IDS: Record<InviteRole, number> = { student: ROLE.STUDENT, tutor: ROLE.TUTOR };

const ROLE_NAME_KEYS = { student: 'roleStudent', tutor: 'roleTutor' } as const;

const COPY_LINK_KEYS = { student: 'copyLinkStudent', tutor: 'copyLinkTutor' } as const;

const INSTRUCTION_KEYS = { student: 'inviteInstructionsStudent', tutor: 'inviteInstructionsTutor' } as const;

function isInviteRole(value: string): value is InviteRole {
  return value === 'student' || value === 'tutor';
}

/** Invites students or tutors to the organization by email, or copies the role's shareable invite link. */
export function AddPeopleForm({ onDone }: { onDone: () => void }) {
  const t = useTranslations(adminCatalog);
  const to = useTranslations(orgCatalog);
  const format = useFormatters();
  const [role, setRole] = useState<InviteRole>('student');
  const [emailText, setEmailText] = useState('');
  const [teamError, setTeamError] = useState<string | null>(null);
  const [studentEmails, setStudentEmails] = useState<string[]>([]);
  const capacity = useStudentCapacityQuery();
  const inviteStudents = useInviteStudentsMutation();
  const inviteTeam = useInviteTeamMutation();
  const inviteLink = useOrgInviteLinkMutation();
  const { valid, invalid } = parseEmailList(emailText);
  const limitReached = role === 'student' && capacity.data?.reached === true;
  const sending = inviteStudents.isPending || inviteTeam.isPending;
  const canSend = valid.length > 0 && invalid.length === 0 && !limitReached && !sending;
  const roleName = to(ROLE_NAME_KEYS[role]);

  const resetErrors = () => {
    setTeamError(null);
    inviteStudents.reset();
    inviteTeam.reset();
  };

  const sendStudents = () =>
    inviteStudents.mutate(valid, {
      onSuccess: (result) => {
        const summary = studentInviteSummary(result.rows);
        const details = [
          summary.skipped > 0 ? t('importSkipped', { count: summary.skipped }) : null,
          summary.overLimit > 0 ? t('importOverLimit', { count: summary.overLimit }) : null
        ].filter((detail): detail is string => detail !== null);
        const description = details.length > 0 ? details.join('\n') : undefined;

        if (result.imported === 0) {
          errorHaptic();
          showToast({ tone: 'warning', title: t('noStudentsInvited'), description });
          return;
        }

        successHaptic();
        showToast({ tone: 'success', title: t('studentsInvited', { count: result.imported }), description });
        onDone();
      },
      onError: () => errorHaptic()
    });

  const sendTeam = (confirmedStudentEmails: string[] = []) =>
    inviteTeam.mutate(
      { emails: valid, roleId: ROLE_IDS[role], confirmedStudentEmails },
      {
        onSuccess: (result) => {
          if (result.existingTeamMembers.length > 0) {
            errorHaptic();
            const emails = result.existingTeamMembers.map((member) => member.email).join(', ');
            setTeamError(t('alreadyOnTeam', { emails }));
            return;
          }

          if (result.requiresConfirmation) {
            setStudentEmails(result.studentEmails);
            return;
          }

          setStudentEmails([]);
          successHaptic();
          const failedCount = result.failedEmails.length;
          const description =
            failedCount > 0
              ? t('teamInvitesFailed', { count: failedCount, emails: result.failedEmails.join(', ') })
              : undefined;
          showToast({
            tone: failedCount > 0 ? 'warning' : 'success',
            title: t('teamInvitesSent', { count: result.queuedCount }),
            description
          });
          onDone();
        },
        onError: () => {
          setStudentEmails([]);
          errorHaptic();
        }
      }
    );

  const send = () => {
    if (!canSend) return;

    resetErrors();
    if (role === 'student') {
      sendStudents();
      return;
    }

    sendTeam();
  };

  const copyLink = () =>
    inviteLink.mutate(ROLE_IDS[role], {
      onSuccess: async (link) => {
        if (link.isRevoked) {
          showToast({ tone: 'warning', title: t('linkTurnedOff'), description: t('linkTurnedOffDescription') });
          return;
        }

        await Clipboard.setStringAsync(link.inviteLink);
        successHaptic();
        showToast({ tone: 'success', title: t('linkCopied'), description: t('linkCopiedDescription') });
      },
      onError: (error) => showToast({ tone: 'danger', title: t('linkFailed'), description: errorMessage(error) })
    });

  const sendError =
    teamError ??
    (inviteStudents.error || inviteTeam.error ? errorMessage(inviteStudents.error ?? inviteTeam.error) : null);
  const seatsLeft = role === 'student' && capacity.data?.limit != null ? capacity.data.remaining : null;

  return (
    <View style={styles.form}>
      <ChipGroup
        value={role}
        onValueChange={(next) => {
          if (!isInviteRole(next)) return;

          setRole(next);
          resetErrors();
        }}
      >
        <ChipGroupItem value="student">{to('roleStudent')}</ChipGroupItem>
        <ChipGroupItem value="tutor">{to('roleTutor')}</ChipGroupItem>
      </ChipGroup>

      {limitReached && capacity.data ? (
        <Banner tone="warning">
          <BannerIcon icon={WarningCircleIcon} />
          <BannerContent>
            <BannerTitle>{t('studentLimitReached')}</BannerTitle>
            <BannerDescription>{t('studentLimitDescription', { limit: capacity.data.limit ?? 0 })}</BannerDescription>
          </BannerContent>
        </Banner>
      ) : null}

      <Field invalid={invalid.length > 0 || sendError !== null}>
        <FieldDescription>{t(INSTRUCTION_KEYS[role])}</FieldDescription>
        <InputGroup style={styles.emailGroup}>
          <InputGroupInput
            accessibilityLabel={t('emailsLabel')}
            accessibilityLabelledBy={undefined}
            value={emailText}
            onChangeText={(text) => {
              setEmailText(text);
              resetErrors();
            }}
            multiline
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            textContentType="emailAddress"
            textAlignVertical="top"
            placeholder={t('emailsPlaceholder')}
            style={styles.emailInput}
          />
        </InputGroup>
        {invalid.length > 0 ? (
          <FieldError>{t('invalidEmails', { count: invalid.length, emails: invalid.join(', ') })}</FieldError>
        ) : sendError ? (
          <FieldError>{sendError}</FieldError>
        ) : seatsLeft !== null && !limitReached ? (
          <FieldDescription>
            {t('seatsRemaining', { count: seatsLeft, formatted: format.number(seatsLeft) })}
          </FieldDescription>
        ) : null}
      </Field>

      <View style={styles.actions}>
        <Button size="lg" disabled={!canSend} onPress={send}>
          {sending ? <ButtonSpinner /> : null}
          <ButtonText>{t('sendInvites')}</ButtonText>
        </Button>
        <Button size="lg" variant="outline" disabled={inviteLink.isPending} onPress={copyLink}>
          {inviteLink.isPending ? <ButtonSpinner /> : <ButtonIcon icon={UsersIcon} />}
          <ButtonText>{t(COPY_LINK_KEYS[role])}</ButtonText>
        </Button>
      </View>

      <AlertDialog
        open={studentEmails.length > 0}
        onOpenChange={(open) => {
          if (!open) setStudentEmails([]);
        }}
        busy={inviteTeam.isPending}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t('confirmStudentsTitle', { count: studentEmails.length })}</AlertDialogTitle>
          <AlertDialogDescription>
            {t('confirmStudentsBody', {
              count: studentEmails.length,
              emails: studentEmails.join(', '),
              role: roleName
            })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel />
            <AlertDialogAction loading={inviteTeam.isPending} onPress={() => sendTeam(studentEmails)}>
              {t('sendInvitation')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: SPACING.lg },
  emailGroup: { alignItems: 'flex-start', minHeight: 132 },
  emailInput: { minHeight: 116, paddingTop: SPACING.sm },
  actions: { gap: SPACING.sm }
});
