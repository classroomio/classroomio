import { CheckIcon } from 'phosphor-react-native/src/icons/Check';
import { SquaresFourIcon } from 'phosphor-react-native/src/icons/SquaresFour';
import type { Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Sheet,
  SheetClose,
  SheetHeader,
  SheetHeading,
  SheetTitle,
  useSheetDismiss,
  type SheetRef
} from '@/feature/common/components/bottom-sheet';
import { Icon } from '@/feature/common/components/icon';
import { IconTile } from '@/feature/common/components/icon-tile';
import {
  Item,
  ItemActions,
  ItemContent,
  ItemDescription,
  ItemGroup,
  ItemMedia,
  ItemTitle
} from '@/feature/common/components/item';
import { Text } from '@/feature/common/components/text';
import { GUTTER } from '@/feature/common/constants/layout';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useTeachingPathsQuery } from '@/feature/staff/api/teaching-insights';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';
import type { GradingQueueItem } from '@/feature/teach/types/teach';

export type SubmissionScope =
  | { kind: 'all' }
  | { kind: 'course' | 'path'; id: string; title: string; courseIds: string[] };

export const ALL_SCOPE: SubmissionScope = { kind: 'all' };

type ScopeOption = {
  scope: SubmissionScope;
  key: string;
  type: string | null;
  title: string;
  image: string | null;
  toReview: number;
};

function ScopeList({
  options,
  value,
  onSelect
}: {
  options: ScopeOption[];
  value: SubmissionScope;
  onSelect: (scope: SubmissionScope) => void;
}) {
  const t = useTranslations(staffCatalog);
  const dismiss = useSheetDismiss();
  const selectedKey = value.kind === 'all' ? 'all' : `${value.kind}-${value.id}`;

  return (
    <View style={styles.list}>
      <ItemGroup>
        {options.map((option) => {
          const selected = option.key === selectedKey;
          const toReview = t('toReviewCount', { count: option.toReview });

          return (
            <Item
              key={option.key}
              accessibilityState={{ selected }}
              accessibilityLabel={[option.type, option.title, toReview].filter(Boolean).join(', ')}
              onPress={() => {
                onSelect(option.scope);
                dismiss();
              }}
            >
              <ItemMedia>
                {option.scope.kind === 'all' ? (
                  <IconTile icon={SquaresFourIcon} tone="primary" shape="circle" size={40} />
                ) : (
                  <CourseThumbnail uri={option.image} size={40} recyclingKey={option.key} />
                )}
              </ItemMedia>
              <ItemContent>
                {option.type ? (
                  <Text variant="micro" tone="muted" numberOfLines={1}>
                    {option.type}
                  </Text>
                ) : null}
                <ItemTitle numberOfLines={2}>{option.title}</ItemTitle>
                <ItemDescription numberOfLines={1}>{toReview}</ItemDescription>
              </ItemContent>
              {selected ? (
                <ItemActions>
                  <Icon icon={CheckIcon} size={18} tone="primary" weight="bold" />
                </ItemActions>
              ) : null}
            </Item>
          );
        })}
      </ItemGroup>
    </View>
  );
}

type SubmissionScopeSheetProps = {
  ref?: Ref<SheetRef>;
  value: SubmissionScope;
  queue: GradingQueueItem[];
  onSelect: (scope: SubmissionScope) => void;
};

/** Narrows the submissions to one course or learning path, showing how many submissions each has waiting. */
export function SubmissionScopeSheet({ ref, value, queue, onSelect }: SubmissionScopeSheetProps) {
  const t = useTranslations(staffCatalog);
  const courses = useTeachingCoursesQuery().data ?? [];
  const paths = useTeachingPathsQuery().data ?? [];
  const waitingIn = (courseIds: string[]) =>
    queue.filter((item) => item.courseId !== null && courseIds.includes(item.courseId)).length;

  const options: ScopeOption[] = [
    {
      scope: ALL_SCOPE,
      key: 'all',
      type: null,
      title: t('allCoursesAndPaths'),
      image: null,
      toReview: queue.length
    },
    ...paths.map((path) => ({
      scope: { kind: 'path' as const, id: path.id, title: path.name, courseIds: path.courseIds },
      key: `path-${path.id}`,
      type: t('typeLearningPath'),
      title: path.name,
      image: path.coverImage,
      toReview: waitingIn(path.courseIds)
    })),
    ...courses.map((course) => ({
      scope: { kind: 'course' as const, id: course.id, title: course.title, courseIds: [course.id] },
      key: `course-${course.id}`,
      type: t('typeCourse'),
      title: course.title,
      image: course.bannerImage || course.logo,
      toReview: course.toGrade
    }))
  ];

  return (
    <Sheet ref={ref}>
      <SheetHeader>
        <SheetHeading>
          <SheetTitle>{t('chooseScope')}</SheetTitle>
        </SheetHeading>
        <SheetClose />
      </SheetHeader>
      <ScopeList options={options} value={value} onSelect={onSelect} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: GUTTER }
});
