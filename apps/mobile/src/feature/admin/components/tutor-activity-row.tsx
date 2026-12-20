import { adminCatalog } from '@/feature/admin/translations/catalog';
import { Avatar } from '@/feature/common/components/avatar';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Text } from '@/feature/common/components/text';
import { parseTimestamp, timeAgo } from '@/feature/common/helpers/time-ago';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { OrgPerson } from '@/feature/staff/types/staff';

const ACTIVE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;

function isRecentlyActive(lastActiveAt: string | null, now: number) {
  if (!lastActiveAt) return false;

  return now - parseTimestamp(lastActiveAt) < ACTIVE_WINDOW_MS;
}

/** A tutor with their course count and last activity, marked Active when they were active in the last week. */
export function TutorActivityRow({ person }: { person: OrgPerson }) {
  const t = useTranslations(adminCatalog);
  const ts = useTranslations(staffCatalog);
  const locale = useLocale();
  const now = Date.now();
  const name = person.fullname || person.email || ts('learnerFallback');
  const status = person.invited
    ? ts('invitedStatus')
    : person.lastActiveAt
      ? ts('lastActive', { time: timeAgo(person.lastActiveAt, now, locale) })
      : ts('neverActive');
  const detail = [ts('courseCount', { count: person.courseCount }), status].join(' · ');

  return (
    <Item>
      <ItemMedia>
        <Avatar name={name} uri={person.avatarUrl} size={36} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{name}</ItemTitle>
        <ItemDescription numberOfLines={1}>{detail}</ItemDescription>
      </ItemContent>
      {!person.invited && isRecentlyActive(person.lastActiveAt, now) ? (
        <ItemActions>
          <Text variant="micro" tone="success">
            {t('tutorActive')}
          </Text>
        </ItemActions>
      ) : null}
    </Item>
  );
}
