import { ApiError } from '@/feature/common/api/request';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useNudgeLearnerMutation } from '@/feature/staff/api/teaching-insights';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import { showToast } from '@/feature/toast/helpers/toast-store';

const NUDGE_RATE_LIMITED = 'NUDGE_RATE_LIMITED';

type NudgeTarget = { courseId: string; profileId: string; name: string };

/** Sends one learner a reminder for one course and reports the result in a toast. */
export function useSendNudge({ onRateLimited }: { onRateLimited?: () => void } = {}) {
  const t = useTranslations(staffCatalog);
  const nudge = useNudgeLearnerMutation();

  const send = ({ courseId, profileId, name }: NudgeTarget, onSettled?: () => void) =>
    nudge.mutate(
      { courseId, profileId },
      {
        onSuccess: () => {
          successHaptic();
          showToast({ tone: 'success', title: t('nudgeSent', { name }), description: t('nudgeSentDescription') });
        },
        onError: (error) => {
          if (error instanceof ApiError && error.code === NUDGE_RATE_LIMITED) {
            onRateLimited?.();
            showToast({ tone: 'info', title: t('nudgeLimited'), description: t('nudgeLimitedDescription') });
            return;
          }

          showToast({ tone: 'danger', title: t('nudgeFailed'), description: errorMessage(error) });
        },
        onSettled
      }
    );

  return { send, pending: nudge.isPending };
}
