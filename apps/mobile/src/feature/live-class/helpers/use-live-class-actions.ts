import { errorMessage } from '@/feature/common/helpers/error-message';
import { successHaptic } from '@/feature/common/helpers/haptics';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useOpenLink } from '@/feature/lesson/helpers/open-external';
import { useLiveClassRegistrationMutation } from '@/feature/live-class/api/live-classes';
import { addLiveClassToCalendar } from '@/feature/live-class/helpers/add-to-calendar';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';
import type { LiveClass } from '@/feature/live-class/types/live-class';
import { showToast } from '@/feature/toast/helpers/toast-store';

/** Register, cancel, join and add-to-calendar for one live class, with their toasts. */
export function useLiveClassActions(liveClass: LiveClass) {
  const t = useTranslations(liveClassCatalog);
  const { openInSystem } = useOpenLink();
  const registration = useLiveClassRegistrationMutation();
  const pending = registration.isPending && registration.variables?.lessonId === liveClass.lessonId;
  const callUrl = liveClass.canJoin ? liveClass.callUrl : null;

  const setRegistered = (next: boolean) =>
    registration.mutate(
      { lessonId: liveClass.lessonId, register: next },
      {
        onSuccess: () => {
          if (!next) return;

          successHaptic();
          showToast({ tone: 'success', title: t('registered'), description: liveClass.title });
        },
        onError: (error) =>
          showToast({
            tone: 'danger',
            title: next ? t('registerFailed') : t('unregisterFailed'),
            description: errorMessage(error)
          })
      }
    );

  const addToCalendar = () =>
    addLiveClassToCalendar(liveClass).catch((error: unknown) =>
      showToast({ tone: 'danger', title: t('calendarFailed'), description: errorMessage(error) })
    );

  const join = callUrl ? () => openInSystem(callUrl) : null;

  return { pending, join, register: () => setRegistered(true), unregister: () => setRegistered(false), addToCalendar };
}
