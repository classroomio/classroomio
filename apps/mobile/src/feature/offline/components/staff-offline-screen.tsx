import { useState } from 'react';
import { StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, ButtonSpinner, ButtonText } from '@/feature/common/components/button';
import {
  Empty,
  EmptyContent,
  EmptyDescription,
  EmptyIllustration,
  EmptyTitle
} from '@/feature/common/components/empty';
import { GUTTER } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { recheckNetwork } from '@/feature/offline/helpers/recheck-network';
import { offlineCatalog } from '@/feature/offline/translations/catalog';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { showToast } from '@/feature/toast/helpers/toast-store';

/** Shown to tutors and admins in place of a tab's content while the device has no connection. */
export function StaffOfflineScreen() {
  const t = useTranslations(offlineCatalog);
  const tc = useTranslations(commonCatalog);
  const { colors } = useTheme();
  const insets = useSafeAreaInsets();
  const { isAdmin } = useActiveOrg();
  const [checking, setChecking] = useState(false);

  const tryAgain = async () => {
    setChecking(true);
    const online = await recheckNetwork().catch(() => false);
    setChecking(false);
    if (online) return;

    showToast({ tone: 'warning', title: t('stillOffline'), description: t('stillOfflineDescription') });
  };

  return (
    <View
      style={[
        styles.screen,
        { backgroundColor: colors.background, paddingTop: insets.top, paddingBottom: insets.bottom }
      ]}
    >
      <Empty>
        <EmptyIllustration name="offline" />
        <EmptyTitle>{t('staffOfflineTitle')}</EmptyTitle>
        <EmptyDescription>{isAdmin ? t('adminOfflineDescription') : t('staffOfflineDescription')}</EmptyDescription>
        <EmptyContent>
          <Button disabled={checking} onPress={tryAgain}>
            {checking ? <ButtonSpinner /> : <ButtonText>{tc('retry')}</ButtonText>}
          </Button>
        </EmptyContent>
      </Empty>
    </View>
  );
}

const styles = StyleSheet.create({
  screen: { flex: 1, justifyContent: 'center', paddingHorizontal: GUTTER }
});
