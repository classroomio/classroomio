import type { ReactNode, Ref } from 'react';
import { StyleSheet, View } from 'react-native';

import {
  Sheet,
  SheetClose,
  SheetDescription,
  SheetHeader,
  SheetHeading,
  SheetTitle,
  useSheetDismiss,
  type SheetRef
} from '@/feature/common/components/bottom-sheet';
import { Button, ButtonText } from '@/feature/common/components/button';
import { ChipGroup, ChipGroupItem } from '@/feature/common/components/chip-group';
import { Text } from '@/feature/common/components/text';
import { GUTTER, SPACING } from '@/feature/common/constants/layout';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { learningCatalog } from '@/feature/learning/translations/catalog';
import type {
  AssignmentFilter,
  ContentTypeFilter,
  DurationFilter,
  LevelFilter,
  StatusFilter
} from '@/feature/learning/types/learning';

export type FilterValues = {
  status?: StatusFilter;
  assignment?: AssignmentFilter;
  type?: ContentTypeFilter;
  level: LevelFilter;
  duration: DurationFilter;
};

type FilterSheetProps = {
  ref: Ref<SheetRef>;
  value: FilterValues;
  onChange: (value: FilterValues) => void;
};

/**
 * Bottom sheet for narrowing a list by status or content type, difficulty and duration, or by assignment status when
 * `value.assignment` is set. Changes apply at once.
 */
export function FilterSheet({ ref, value, onChange }: FilterSheetProps) {
  return (
    <Sheet ref={ref}>
      <FilterSheetBody value={value} onChange={onChange} />
    </Sheet>
  );
}

function FilterGroup({ label, children }: { label: string; children: ReactNode }) {
  return (
    <View style={styles.group}>
      <Text variant="captionStrong" tone="muted" importantForAccessibility="no" accessibilityElementsHidden>
        {label}
      </Text>
      {children}
    </View>
  );
}

function FilterSheetBody({ value, onChange }: Omit<FilterSheetProps, 'ref'>) {
  const t = useTranslations(learningCatalog);
  const { colors } = useTheme();
  const close = useSheetDismiss();
  const applied = activeFilterCount(value);
  const assignmentOnly = value.assignment !== undefined;

  const clearAll = () =>
    onChange({
      ...value,
      level: 'all',
      duration: 'all',
      ...(value.status ? { status: 'all' as const } : {}),
      ...(value.type ? { type: 'all' as const } : {}),
      ...(value.assignment ? { assignment: 'all' as const } : {})
    });

  return (
    <>
      <SheetHeader>
        <SheetHeading>
          <SheetTitle>{t('filters')}</SheetTitle>
          <SheetDescription>
            {applied > 0 ? t('filtersApplied', { count: applied }) : t('filtersHint')}
          </SheetDescription>
        </SheetHeading>
        <SheetClose />
      </SheetHeader>
      <View style={styles.body}>
        {value.assignment ? (
          <FilterGroup label={t('filterStatus')}>
            <ChipGroup
              wrap
              accessibilityLabel={t('filterStatus')}
              value={value.assignment}
              onValueChange={(assignment) => onChange({ ...value, assignment })}
            >
              <ChipGroupItem value="all">{t('all')}</ChipGroupItem>
              <ChipGroupItem value="todo">{t('statusTodo')}</ChipGroupItem>
              <ChipGroupItem value="submitted">{t('statusSubmitted')}</ChipGroupItem>
              <ChipGroupItem value="graded">{t('statusGraded')}</ChipGroupItem>
            </ChipGroup>
          </FilterGroup>
        ) : null}
        {value.type ? (
          <FilterGroup label={t('filterType')}>
            <ChipGroup
              wrap
              accessibilityLabel={t('filterType')}
              value={value.type}
              onValueChange={(type) => onChange({ ...value, type })}
            >
              <ChipGroupItem value="all">{t('all')}</ChipGroupItem>
              <ChipGroupItem value="paths">{t('typePaths')}</ChipGroupItem>
              <ChipGroupItem value="courses">{t('typeCourses')}</ChipGroupItem>
            </ChipGroup>
          </FilterGroup>
        ) : null}
        {value.status ? (
          <FilterGroup label={t('filterStatus')}>
            <ChipGroup
              wrap
              accessibilityLabel={t('filterStatus')}
              value={value.status}
              onValueChange={(status) => onChange({ ...value, status })}
            >
              <ChipGroupItem value="all">{t('all')}</ChipGroupItem>
              <ChipGroupItem value="not-started">{t('notStarted')}</ChipGroupItem>
              <ChipGroupItem value="in-progress">{t('inProgress')}</ChipGroupItem>
              <ChipGroupItem value="completed">{t('statusCompleted')}</ChipGroupItem>
            </ChipGroup>
          </FilterGroup>
        ) : null}
        {assignmentOnly ? null : (
          <FilterGroup label={t('filterDifficulty')}>
            <ChipGroup
              wrap
              accessibilityLabel={t('filterDifficulty')}
              value={value.level}
              onValueChange={(level) => onChange({ ...value, level })}
            >
              <ChipGroupItem value="all">{t('any')}</ChipGroupItem>
              <ChipGroupItem value="beginner">{t('levelBeginner')}</ChipGroupItem>
              <ChipGroupItem value="intermediate">{t('levelIntermediate')}</ChipGroupItem>
              <ChipGroupItem value="advanced">{t('levelAdvanced')}</ChipGroupItem>
            </ChipGroup>
          </FilterGroup>
        )}
        {assignmentOnly ? null : (
          <FilterGroup label={t('filterDuration')}>
            <ChipGroup
              wrap
              accessibilityLabel={t('filterDuration')}
              value={value.duration}
              onValueChange={(duration) => onChange({ ...value, duration })}
            >
              <ChipGroupItem value="all">{t('any')}</ChipGroupItem>
              <ChipGroupItem value="short">{t('durationShort')}</ChipGroupItem>
              <ChipGroupItem value="medium">{t('durationMedium')}</ChipGroupItem>
              <ChipGroupItem value="long">{t('durationLong')}</ChipGroupItem>
            </ChipGroup>
          </FilterGroup>
        )}
      </View>
      <View style={[styles.actions, { borderTopColor: colors.border }]}>
        <Button variant="outline" style={styles.action} disabled={applied === 0} onPress={clearAll}>
          <ButtonText>{t('clearAll')}</ButtonText>
        </Button>
        <Button style={styles.action} onPress={close}>
          <ButtonText>{t('showResults')}</ButtonText>
        </Button>
      </View>
    </>
  );
}

/** How many filters differ from their defaults. */
export function activeFilterCount(value: FilterValues) {
  return [
    value.status && value.status !== 'all',
    value.type && value.type !== 'all',
    value.assignment && value.assignment !== 'all',
    value.assignment === undefined && value.level !== 'all',
    value.assignment === undefined && value.duration !== 'all'
  ].filter(Boolean).length;
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: SPACING.lg, gap: SPACING.xl },
  group: { gap: SPACING.xs },
  actions: {
    flexDirection: 'row',
    gap: SPACING.sm,
    paddingHorizontal: GUTTER,
    paddingTop: SPACING.sm,
    borderTopWidth: 1
  },
  action: { flex: 1 }
});
