import { CaretDownIcon } from 'phosphor-react-native/src/icons/CaretDown';
import { Pressable, StyleSheet } from 'react-native';

import { accountCatalog } from '@/feature/account/translations/catalog';
import { Avatar } from '@/feature/common/components/avatar';
import { Icon } from '@/feature/common/components/icon';
import { Text } from '@/feature/common/components/text';
import { HIT_SLOP, SPACING } from '@/feature/common/constants/layout';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useOrgSwitcher } from '@/feature/org/helpers/use-org-switcher';
import { orgCatalog } from '@/feature/org/translations/catalog';

/** The active organization and the user's role in it; opens the organization switcher when there is more than one. */
export function OrgCaption() {
  const t = useTranslations(accountCatalog);
  const to = useTranslations(orgCatalog);
  const { org, isAdmin } = useActiveOrg();
  const switcher = useOrgSwitcher();
  if (!org) return null;

  return (
    <Pressable
      accessibilityRole={switcher.canSwitch ? 'button' : undefined}
      accessibilityHint={switcher.canSwitch ? to('switchTitle') : undefined}
      disabled={!switcher.canSwitch}
      hitSlop={HIT_SLOP}
      onPress={switcher.open}
      style={styles.caption}
    >
      <Avatar name={org.name} uri={org.avatarUrl} shape="square" size={20} />
      <Text variant="caption" tone="muted" numberOfLines={1} style={styles.text}>
        {t('orgRole', { org: org.name, role: to(isAdmin ? 'roleAdmin' : 'roleTutor') })}
      </Text>
      {switcher.canSwitch ? <Icon icon={CaretDownIcon} size={12} tone="muted" weight="bold" /> : null}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  caption: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs, alignSelf: 'flex-start' },
  text: { flexShrink: 1 }
});
