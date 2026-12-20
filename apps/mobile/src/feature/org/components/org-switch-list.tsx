import { CheckIcon } from 'phosphor-react-native/src/icons/Check';

import { Avatar } from '@/feature/common/components/avatar';
import { Icon } from '@/feature/common/components/icon';
import { Item, ItemActions, ItemContent, ItemGroup, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { useActiveOrgId } from '@/feature/org/helpers/active-org-store';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { useOrgSwitcher } from '@/feature/org/helpers/use-org-switcher';

/** The account's organizations with the active one checked; tapping another switches to it. */
export function OrgSwitchList() {
  const { organizations } = useActiveOrg();
  const activeOrgId = useActiveOrgId();
  const { switchTo } = useOrgSwitcher();

  return (
    <ItemGroup>
      {organizations.map((org) => {
        const active = org.id === activeOrgId;

        return (
          <Item key={org.id} onPress={() => switchTo(org)} accessibilityState={{ selected: active }}>
            <ItemMedia>
              <Avatar name={org.name} uri={org.avatarUrl} size={32} />
            </ItemMedia>
            <ItemContent>
              <ItemTitle numberOfLines={1}>{org.name}</ItemTitle>
            </ItemContent>
            {active ? (
              <ItemActions>
                <Icon icon={CheckIcon} size={18} tone="primary" weight="bold" />
              </ItemActions>
            ) : null}
          </Item>
        );
      })}
    </ItemGroup>
  );
}
