import { useFocusEffect } from 'expo-router';
import { useRef } from 'react';
import { Platform } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AskAiButton } from '@/feature/assistant/components/ask-ai-button';
import { AssistantSheet } from '@/feature/assistant/components/assistant-sheet';
import { setAssistantHidden } from '@/feature/assistant/helpers/assistant-scroll-store';
import { ASSISTANT_COPY_KEYS } from '@/feature/assistant/constants/assistant';
import { assistantCatalog } from '@/feature/assistant/translations/catalog';
import type { SheetRef } from '@/feature/common/components/bottom-sheet';
import { SPACING } from '@/feature/common/constants/layout';
import { useIsOffline } from '@/feature/common/helpers/network-status';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';

// iOS tab screens already include the native tab bar in the bottom safe-area inset.
const TAB_BAR_CLEARANCE = Platform.select({ ios: 0, default: 80 });

function showAssistant() {
  setAssistantHidden(false);
}

/**
 * The floating Ask AI button and the assistant sheet it opens, for a tab's root screen. The assistant matches the
 * user's role in the active organization. Hidden offline.
 */
export function TabAssistant() {
  const offline = useIsOffline();
  const insets = useSafeAreaInsets();
  const sheet = useRef<SheetRef>(null);
  const { role } = useActiveOrg();
  const t = useTranslations(assistantCatalog);

  useFocusEffect(showAssistant);

  return (
    <>
      {offline ? null : (
        <AskAiButton
          bottom={insets.bottom + TAB_BAR_CLEARANCE + SPACING.sm}
          hint={t(ASSISTANT_COPY_KEYS[role].description)}
          onPress={() => sheet.current?.present()}
        />
      )}
      <AssistantSheet ref={sheet} role={role} />
    </>
  );
}
