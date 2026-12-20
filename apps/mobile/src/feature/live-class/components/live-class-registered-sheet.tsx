import { CalendarPlusIcon } from 'phosphor-react-native/src/icons/CalendarPlus';
import { XCircleIcon } from 'phosphor-react-native/src/icons/XCircle';
import type { Ref } from 'react';

import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import {
  OptionSheet,
  OptionSheetCancel,
  OptionSheetItem,
  OptionSheetTitle
} from '@/feature/common/components/option-sheet';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';

type LiveClassRegisteredSheetProps = {
  ref: Ref<SheetRef>;
  title: string;
  onAddToCalendar: () => void;
  onCancelRegistration: () => void;
};

/** Actions for a live class the learner is registered for. */
export function LiveClassRegisteredSheet({
  ref,
  title,
  onAddToCalendar,
  onCancelRegistration
}: LiveClassRegisteredSheetProps) {
  const t = useTranslations(liveClassCatalog);

  return (
    <OptionSheet ref={ref}>
      <OptionSheetTitle>{title}</OptionSheetTitle>
      <OptionSheetItem icon={CalendarPlusIcon} onSelect={onAddToCalendar}>
        {t('addToCalendar')}
      </OptionSheetItem>
      <OptionSheetItem icon={XCircleIcon} destructive onSelect={onCancelRegistration}>
        {t('cancelRegistration')}
      </OptionSheetItem>
      <OptionSheetCancel />
    </OptionSheet>
  );
}
