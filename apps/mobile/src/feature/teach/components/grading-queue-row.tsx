import { ClipboardTextIcon } from 'phosphor-react-native/src/icons/ClipboardText';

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
import { SwipeActionRow } from '@/feature/common/components/swipe-action-row';
import { Text } from '@/feature/common/components/text';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { AGO_KEYS, elapsedCopy } from '@/feature/teach/helpers/relative-time';
import { teachCatalog } from '@/feature/teach/translations/catalog';
import type { GradingQueueItem } from '@/feature/teach/types/teach';

type GradingQueueRowProps = { item: GradingQueueItem; onPress: (item: GradingQueueItem) => void };

/** A submission waiting for a score: who sent it, for which exercise and when. Swiping left opens it to grade. */
export function GradingQueueRow({ item, onPress }: GradingQueueRowProps) {
  const t = useTranslations(teachCatalog);
  const learner = item.student?.fullname || t('formerLearner');
  const ago = elapsedCopy(t, AGO_KEYS, item.submittedAt);
  const detail = [item.exerciseTitle, ago].filter(Boolean).join(' · ');

  return (
    <SwipeActionRow
      resetKey={item.id}
      trailing={{ label: t('gradeAction'), icon: ClipboardTextIcon, onCommit: () => onPress(item) }}
    >
      <Item
        onPress={() => onPress(item)}
        accessibilityLabel={[learner, item.exerciseTitle, item.courseTitle, ago, item.isLate && t('submittedLate')]
          .filter(Boolean)
          .join(', ')}
      >
        <ItemMedia>
          <Avatar name={learner} uri={item.student?.avatarUrl} size={36} />
        </ItemMedia>
        <ItemContent>
          <ItemTitle numberOfLines={1}>{learner}</ItemTitle>
          <ItemDescription numberOfLines={1}>{detail}</ItemDescription>
        </ItemContent>
        <ItemActions>
          {item.isLate ? (
            <Text variant="caption" tone="danger">
              {t('late')}
            </Text>
          ) : null}
          <ItemChevron />
        </ItemActions>
      </Item>
    </SwipeActionRow>
  );
}
