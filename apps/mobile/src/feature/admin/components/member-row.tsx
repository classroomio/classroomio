import { adminCatalog } from '@/feature/admin/translations/catalog';
import { Avatar } from '@/feature/common/components/avatar';
import {
  Item,
  ItemActions,
  ItemChevron,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Text } from '@/feature/common/components/text';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { OrgPerson } from '@/feature/staff/types/staff';
import { showToast } from '@/feature/toast/helpers/toast-store';

/** A member of the organization with their email; tapping it says roles are managed on the web. */
export function MemberRow({ person }: { person: OrgPerson }) {
  const t = useTranslations(adminCatalog);
  const ts = useTranslations(staffCatalog);
  const name = person.fullname || person.email || ts('learnerFallback');

  return (
    <Item onPress={() => showToast({ tone: 'info', title: t('peopleFootnote') })}>
      <ItemMedia>
        <Avatar name={name} uri={person.avatarUrl} size={36} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{name}</ItemTitle>
        {person.email && person.email !== name ? (
          <ItemDescription numberOfLines={1}>{person.email}</ItemDescription>
        ) : null}
      </ItemContent>
      <ItemActions>
        {person.invited ? (
          <Text variant="micro" tone="muted">
            {ts('invitedStatus')}
          </Text>
        ) : null}
        <ItemChevron />
      </ItemActions>
    </Item>
  );
}
