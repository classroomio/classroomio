import { router } from 'expo-router';
import { useRef, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import type { AccountOrganization } from '@/feature/account/types/account';
import {
  Sheet,
  SheetClose,
  SheetHeader,
  SheetHeading,
  SheetTitle,
  useSheetDismiss,
  type SheetRef
} from '@/feature/common/components/bottom-sheet';
import { GUTTER } from '@/feature/common/constants/layout';
import { selectionHaptic } from '@/feature/common/helpers/haptics';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { OrgList } from '@/feature/org/components/org-list';
import { setActiveOrg, useActiveOrgId } from '@/feature/org/helpers/active-org-store';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { OrgSwitcherContext } from '@/feature/org/helpers/use-org-switcher';
import { orgCatalog } from '@/feature/org/translations/catalog';
import { showToast } from '@/feature/toast/helpers/toast-store';

/** Holds the organization sheet for the signed-in app and exposes it through `useOrgSwitcher()`. */
export function OrgSwitcherProvider({ children }: { children: ReactNode }) {
  const t = useTranslations(orgCatalog);
  const { organizations } = useActiveOrg();
  const activeOrgId = useActiveOrgId();
  const sheet = useRef<SheetRef>(null);
  const chosen = useRef<AccountOrganization | null>(null);
  const canSwitch = organizations.length > 1;

  const open = () => {
    if (canSwitch) sheet.current?.present();
  };

  const switchTo = (org: AccountOrganization) => {
    if (org.id === activeOrgId) return;

    setActiveOrg(org.id);
    showToast({ tone: 'success', title: t('switchedTo', { org: org.name }) });
    router.navigate('/home');
  };

  const switchToChosen = () => {
    const next = chosen.current;
    chosen.current = null;
    if (next) switchTo(next);
  };

  return (
    <OrgSwitcherContext value={{ canSwitch, open, switchTo }}>
      {children}
      <Sheet ref={sheet} onDismiss={switchToChosen}>
        <OrgSwitcherBody
          organizations={organizations}
          onChoose={(org) => {
            chosen.current = org;
          }}
        />
      </Sheet>
    </OrgSwitcherContext>
  );
}

function OrgSwitcherBody({
  organizations,
  onChoose
}: {
  organizations: AccountOrganization[];
  onChoose: (org: AccountOrganization) => void;
}) {
  const t = useTranslations(orgCatalog);
  const activeOrgId = useActiveOrgId();
  const dismiss = useSheetDismiss();

  return (
    <>
      <SheetHeader>
        <SheetHeading>
          <SheetTitle>{t('switchTitle')}</SheetTitle>
        </SheetHeading>
        <SheetClose />
      </SheetHeader>
      <View style={styles.list}>
        <OrgList
          organizations={organizations}
          activeOrgId={activeOrgId}
          onSelect={(org) => {
            if (org.id !== activeOrgId) {
              selectionHaptic();
              onChoose(org);
            }
            dismiss();
          }}
        />
      </View>
    </>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: GUTTER }
});
