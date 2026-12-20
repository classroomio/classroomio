import { Avatar } from '@/feature/common/components/avatar';
import { Button, ButtonText } from '@/feature/common/components/button';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { timeAgo } from '@/feature/common/helpers/time-ago';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useLocale } from '@/feature/i18n/helpers/use-locale';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { CourseMember } from '@/feature/staff/types/staff';

/** The name shown for a course member, falling back to their email and then a generic label. */
export function memberName(member: CourseMember, fallback: string) {
  return member.profile?.fullname || member.profile?.username || member.profile?.email || member.email || fallback;
}

type StudentRowProps = {
  member: CourseMember;
  onPress?: (member: CourseMember) => void;
  onRemove: (member: CourseMember) => void;
};

/** A student in a course with their progress, and a Remove button. */
export function StudentRow({ member, onPress, onRemove }: StudentRowProps) {
  const t = useTranslations(staffCatalog);
  const format = useFormatters();
  const locale = useLocale();
  const name = memberName(member, t('learnerFallback'));
  const progress = member.completedAt
    ? t('learnerCompleted')
    : t('progressComplete', { percent: format.percent(member.progressPercent) });
  const active = member.lastLoginAt
    ? t('lastActive', { time: timeAgo(member.lastLoginAt, Date.now(), locale) })
    : t('neverActive');

  return (
    <Item
      onPress={onPress ? () => onPress(member) : undefined}
      accessibilityLabel={[name, progress, active].join(', ')}
    >
      <ItemMedia>
        <Avatar name={name} uri={member.profile?.avatarUrl ?? null} size={36} />
      </ItemMedia>
      <ItemContent>
        <ItemTitle numberOfLines={1}>{name}</ItemTitle>
        <ItemDescription numberOfLines={1}>{progress}</ItemDescription>
      </ItemContent>
      <ItemActions>
        <Button
          variant="outline"
          size="sm"
          accessibilityLabel={t('removeFromCourseA11y', { name })}
          onPress={() => onRemove(member)}
        >
          <ButtonText>{t('remove')}</ButtonText>
        </Button>
      </ItemActions>
    </Item>
  );
}
