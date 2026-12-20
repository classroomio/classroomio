import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { FlameIcon } from 'phosphor-react-native/src/icons/Flame';
import { StyleSheet, View } from 'react-native';

import { IconTile } from '@/feature/common/components/icon-tile';
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { Progress } from '@/feature/common/components/progress';
import { goalsCatalog } from '@/feature/goals/translations/catalog';
import type { StreakMilestone } from '@/feature/goals/types/goals';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';

const ICON_SIZE = 36;

type MilestoneListProps = { milestones: StreakMilestone[]; current: number };

/** Every streak milestone reached so far, then the next one with progress toward it. */
export function MilestoneList({ milestones, current }: MilestoneListProps) {
  const t = useTranslations(goalsCatalog);
  const next = milestones.find((milestone) => !milestone.achieved);
  const achieved = milestones.filter((milestone) => milestone.achieved);
  const shown = next ? [...achieved, next] : achieved;

  return (
    <ItemGroup>
      {shown.map((milestone) => (
        <Item key={milestone.days}>
          <ItemMedia>
            <IconTile
              icon={milestone.achieved ? CheckIcon : FlameIcon}
              tone={milestone.achieved ? 'success' : 'primary'}
              shape="circle"
              size={ICON_SIZE}
            />
          </ItemMedia>
          <ItemContent>
            <ItemTitle>{t('milestoneName', { count: milestone.days })}</ItemTitle>
            <ItemDescription>
              {milestone.achieved
                ? t('milestoneAchieved')
                : t('milestoneRemaining', { count: milestone.daysRemaining })}
            </ItemDescription>
            {milestone.achieved ? null : (
              <View style={styles.progress}>
                <Progress value={(Math.min(current, milestone.days) / milestone.days) * 100} />
              </View>
            )}
          </ItemContent>
        </Item>
      ))}
    </ItemGroup>
  );
}

const styles = StyleSheet.create({
  progress: { marginTop: 6 }
});
