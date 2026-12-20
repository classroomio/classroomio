import { ArrowCounterClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowCounterClockwise';
import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { FileXIcon } from 'phosphor-react-native/src/icons/FileX';
import { TrashIcon } from 'phosphor-react-native/src/icons/Trash';
import { UserCircleIcon } from 'phosphor-react-native/src/icons/UserCircle';
import { router, Stack } from 'expo-router';
import { useState } from 'react';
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
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { Skeleton } from '@/feature/common/components/skeleton';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { openLearner, openSubmission, type SubmissionStack } from '@/feature/staff/helpers/submission-routes';
import { showToast } from '@/feature/toast/helpers/toast-store';
import {
  useDeleteSubmissionMutation,
  useGradingQueueQuery,
  useGradingSubmissionQuery,
  useReturnSubmissionMutation,
  useSaveGradesMutation
} from '@/feature/teach/api/grading-queue';
import {
  GradingFeedbackField,
  GradingFeedbackView,
  GradingForm,
  GradingQuestion,
  GradingQuestionAnswer,
  GradingQuestionHeader,
  GradingQuestionScore,
  GradingQuestionScoreView,
  GradingSaveBar,
  useGradingFormContext
} from '@/feature/teach/components/grading-form';
import { HeaderTextButton } from '@/feature/teach/components/header-text-button';
import { SubmissionHeader } from '@/feature/teach/components/submission-header';
import type { GradingFormState } from '@/feature/teach/helpers/use-grading-form';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { GradingSubmission } from '@/feature/teach/types/teach';

const SAVE_BAR_HEIGHT = 84;

function ResubmitButton({ onPress }: { onPress: (feedback: string) => void }) {
  const t = useTranslations(teachCatalog);
  const form = useGradingFormContext();

  return (
    <Button variant="outline" onPress={() => onPress(form.feedback.trim())}>
      <ButtonIcon icon={ArrowCounterClockwiseIcon} />
      <ButtonText>{t('requestResubmission')}</ButtonText>
    </Button>
  );
}

type SubmissionReviewProps = { submission: GradingSubmission; stack: SubmissionStack; readOnly: boolean };

function SubmissionReview({ submission, stack, readOnly }: SubmissionReviewProps) {
  const t = useTranslations(teachCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const queue = useGradingQueueQuery();
  const saveGrades = useSaveGradesMutation();
  const deleteSubmission = useDeleteSubmissionMutation();
  const returnSubmission = useReturnSubmissionMutation();
  const [editing, setEditing] = useState(!readOnly);
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [resubmitFeedback, setResubmitFeedback] = useState<string | null>(null);
  const learner = submission.student?.fullname || null;
  const learnerId = submission.student?.id ?? null;
  const next = readOnly ? null : (queue.data?.find((item) => item.id !== submission.id) ?? null);

  const goToNextOrBack = () => {
    if (next) {
      openSubmission(stack, next.id, { replace: true });
      return;
    }

    router.back();
  };

  const save = (form: GradingFormState) => {
    if (form.firstInvalid) {
      form.setShowErrors(true);
      showToast({
        tone: 'warning',
        title: t('scoreEveryQuestionTitle'),
        description: t('scoreEveryQuestionDescription')
      });
      return;
    }

    const grades = form.toGrades();
    saveGrades.mutate(
      { submission, grades },
      {
        onSuccess: () => {
          const score = { total: grades.total, max: form.maxPoints };
          showToast({
            tone: 'success',
            title: t('gradeSaved'),
            description: learner
              ? t('gradeSavedDescription', { learner, ...score })
              : t('gradeSavedDescriptionNoName', score)
          });
          goToNextOrBack();
        },
        onError: (error) => showToast({ tone: 'danger', title: t('gradeNotSaved'), description: errorMessage(error) })
      }
    );
  };

  const confirmResubmission = () => {
    const feedback = resubmitFeedback || undefined;
    returnSubmission.mutate(
      { submission, feedback },
      {
        onSuccess: () => {
          setResubmitFeedback(null);
          showToast({
            tone: 'success',
            title: t('resubmissionRequested'),
            description: learner ?? undefined
          });
          goToNextOrBack();
        },
        onError: (error) => {
          setResubmitFeedback(null);
          showToast({ tone: 'danger', title: t('resubmissionNotRequested'), description: errorMessage(error) });
        }
      }
    );
  };

  const confirmDelete = () => {
    deleteSubmission.mutate(submission, {
      onSuccess: () => {
        setConfirmingDelete(false);
        showToast({ tone: 'success', title: t('submissionDeleted') });
        goToNextOrBack();
      },
      onError: (error) => {
        setConfirmingDelete(false);
        showToast({ tone: 'danger', title: t('submissionNotDeleted'), description: errorMessage(error) });
      }
    });
  };

  const viewLearner = () => {
    if (!learnerId) return;

    router.back();
    openLearner(stack, submission.courseId, learnerId);
  };

  const questions = [...submission.questions].sort((first, second) => first.order - second.order);

  return (
    <GradingForm key={submission.id} submission={submission}>
      <Stack.Screen
        options={{
          title: learner ?? common('titleSubmission'),
          headerRight: editing
            ? undefined
            : () => <HeaderTextButton onPress={() => setEditing(true)}>{t('editGrade')}</HeaderTextButton>
        }}
      />
      <View style={[styles.fill, { backgroundColor: colors.background }]}>
        <KeyboardAwareScrollView
          contentInsetAdjustmentBehavior="automatic"
          bottomOffset={SAVE_BAR_HEIGHT + SPACING.md}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          style={{ backgroundColor: colors.background }}
          contentContainerStyle={[styles.content, editing && styles.contentWithBar]}
        >
          <SubmissionHeader submission={submission} editing={editing} />

          {questions.map((question, index) => (
            <GradingQuestion key={question.id} question={question} number={index + 1}>
              <GradingQuestionHeader />
              <GradingQuestionAnswer />
              {editing ? <GradingQuestionScore /> : <GradingQuestionScoreView />}
            </GradingQuestion>
          ))}

          {editing ? <GradingFeedbackField /> : <GradingFeedbackView />}

          {!editing && learnerId ? (
            <Button variant="outline" onPress={viewLearner}>
              <ButtonIcon icon={UserCircleIcon} />
              <ButtonText>{t('viewLearnerProfile')}</ButtonText>
            </Button>
          ) : null}

          {editing ? (
            <View style={styles.secondary}>
              <ResubmitButton onPress={setResubmitFeedback} />
              <Button variant="ghost" onPress={() => setConfirmingDelete(true)} style={styles.delete}>
                <ButtonIcon icon={TrashIcon} />
                <ButtonText>{t('deleteSubmission')}</ButtonText>
              </Button>
            </View>
          ) : null}
        </KeyboardAwareScrollView>

        {editing ? (
          <GradingSaveBar label={t('approveAndSendFeedback')} saving={saveGrades.isPending} onSave={save} />
        ) : null}
      </View>

      <AlertDialog
        open={resubmitFeedback !== null}
        onOpenChange={(open) => !open && setResubmitFeedback(null)}
        busy={returnSubmission.isPending}
      >
        <AlertDialogContent>
          <AlertDialogTitle>{t('requestResubmissionTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {resubmitFeedback
              ? t('requestResubmissionWithFeedback', { learner: learner ?? t('formerLearner') })
              : t('requestResubmissionDescription', { learner: learner ?? t('formerLearner') })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel />
            <AlertDialogAction loading={returnSubmission.isPending} onPress={confirmResubmission}>
              {t('requestResubmission')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmingDelete} onOpenChange={setConfirmingDelete} busy={deleteSubmission.isPending}>
        <AlertDialogContent>
          <AlertDialogTitle>{t('deleteSubmissionTitle')}</AlertDialogTitle>
          <AlertDialogDescription>
            {learner
              ? t('deleteSubmissionDescription', { learner, exercise: submission.exerciseTitle })
              : t('deleteSubmissionDescriptionNoName', { exercise: submission.exerciseTitle })}
          </AlertDialogDescription>
          <AlertDialogFooter>
            <AlertDialogCancel />
            <AlertDialogAction variant="destructive" loading={deleteSubmission.isPending} onPress={confirmDelete}>
              {common('delete')}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </GradingForm>
  );
}

type SubmissionReviewScreenProps = { submissionId: string; stack: SubmissionStack; readOnly: boolean };

/** One submission to grade, or read-only with an Edit action when it was opened from the graded history. */
export function SubmissionReviewScreen({ submissionId, stack, readOnly }: SubmissionReviewScreenProps) {
  const t = useTranslations(teachCatalog);
  const common = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const submission = useGradingSubmissionQuery(submissionId);

  if (submission.isPending) {
    return (
      <View style={[styles.fill, styles.loading, { backgroundColor: colors.background }]}>
        <Skeleton height={56} />
        <Skeleton height={220} radius={14} />
        <Skeleton height={180} radius={14} />
      </View>
    );
  }

  if (submission.isError) {
    return (
      <View style={[styles.fill, styles.centered, { backgroundColor: colors.background }]}>
        <Empty>
          <EmptyMedia icon={FileXIcon} />
          <EmptyTitle>{t('submissionLoadError')}</EmptyTitle>
          <EmptyDescription>{errorMessage(submission.error)}</EmptyDescription>
          <EmptyContent>
            <Button variant="outline" onPress={() => submission.refetch()}>
              <ButtonIcon icon={ArrowsClockwiseIcon} />
              <ButtonText>{common('retry')}</ButtonText>
            </Button>
          </EmptyContent>
        </Empty>
      </View>
    );
  }

  return <SubmissionReview submission={submission.data} stack={stack} readOnly={readOnly} />;
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
  loading: { paddingHorizontal: GUTTER, paddingTop: SPACING.lg, gap: SPACING.md },
  centered: { justifyContent: 'center' },
  content: {
    paddingHorizontal: GUTTER,
    paddingTop: SPACING.lg,
    paddingBottom: SPACING.xxl,
    gap: SPACING.lg
  },
  contentWithBar: { paddingBottom: SAVE_BAR_HEIGHT + SPACING.xl },
  secondary: { gap: SPACING.xs },
  delete: { alignSelf: 'center' }
});
