import { ArrowsClockwiseIcon } from 'phosphor-react-native/src/icons/ArrowsClockwise';
import { MagnifyingGlassIcon } from 'phosphor-react-native/src/icons/MagnifyingGlass';
import { PlusIcon } from 'phosphor-react-native/src/icons/Plus';
import { UsersThreeIcon } from 'phosphor-react-native/src/icons/UsersThree';
import { FlashList } from '@shopify/flash-list';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState, type ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { MemberRow } from '@/feature/admin/components/member-row';
import { peopleGroupRows, personRows, type PeopleListRow } from '@/feature/admin/helpers/people-groups';
import { adminCatalog } from '@/feature/admin/translations/catalog';
import { TabAssistant } from '@/feature/assistant/components/tab-assistant';
import { ASSISTANT_CONTENT_INSET } from '@/feature/assistant/constants/assistant';
import { assistantScrollHandlers } from '@/feature/assistant/helpers/assistant-scroll-store';
import { Button, ButtonIcon, ButtonText } from '@/feature/common/components/button';
import { Empty, EmptyContent, EmptyDescription, EmptyMedia, EmptyTitle } from '@/feature/common/components/empty';
import { Icon } from '@/feature/common/components/icon';
import { InputGroup, InputGroupAddon, InputGroupInput } from '@/feature/common/components/input';
import { PullRefreshControl } from '@/feature/common/components/pull-refresh-control';
import { ChipGroup, ChipGroupItem } from '@/feature/common/components/chip-group';
import { SkeletonList } from '@/feature/common/components/skeleton';
import { Spinner } from '@/feature/common/components/spinner';
import { Text } from '@/feature/common/components/text';
import { GUTTER, RADII, SPACING } from '@/feature/common/constants/layout';
import { errorMessage } from '@/feature/common/helpers/error-message';
import { useDebouncedValue } from '@/feature/common/helpers/use-debounced-value';
import { useTheme } from '@/feature/common/helpers/use-theme';
import { commonCatalog } from '@/feature/common/translations/catalog';
import { useFormatters } from '@/feature/i18n/helpers/use-formatters';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { useOrgPeopleQuery } from '@/feature/staff/api/org-insights';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { PeopleRoleFilter } from '@/feature/staff/types/staff';

function isRoleFilter(value: string | undefined): value is PeopleRoleFilter {
  return value === 'all' || value === 'students' || value === 'tutors' || value === 'admins';
}

function showRole(role: PeopleRoleFilter) {
  router.setParams({ role });
}

export default function PeopleScreen() {
  const t = useTranslations(staffCatalog);
  const ta = useTranslations(adminCatalog);
  const common = useTranslations(commonCatalog);
  const format = useFormatters();
  const { colors } = useTheme();
  const params = useLocalSearchParams<{ role?: string }>();
  const role: PeopleRoleFilter = isRoleFilter(params.role) ? params.role : 'all';
  const [query, setQuery] = useState('');
  const search = useDebouncedValue(query.trim());
  const grouped = role === 'all' && !search;
  const people = useOrgPeopleQuery(role, search, { enabled: !grouped });
  const admins = useOrgPeopleQuery('admins', '', { enabled: grouped });
  const tutors = useOrgPeopleQuery('tutors', '', { enabled: grouped });
  const students = useOrgPeopleQuery('students', '', { enabled: grouped });
  const groupQueries = [admins, tutors, students];
  const active = grouped ? groupQueries : [people];
  const isPending = active.some((result) => result.isPending);
  const failed = active.find((result) => result.isError);
  const counts = (grouped ? admins : people).data?.pages[0]?.counts;
  const total = people.data?.pages[0]?.pagination.total;

  const rows: PeopleListRow[] = isPending
    ? []
    : grouped
      ? peopleGroupRows([
          { role: 'admins', label: t('segmentAdmins'), pages: admins.data?.pages },
          { role: 'tutors', label: t('segmentTutors'), pages: tutors.data?.pages },
          { role: 'students', label: t('segmentStudents'), pages: students.data?.pages }
        ])
      : personRows(people.data?.pages.flatMap((page) => page.items) ?? [], 'all');

  const chipCount = (count: number | undefined) => (count === undefined ? undefined : format.number(count));

  const refresh = () => Promise.all(active.map((result) => result.refetch()));

  const empty = isPending ? (
    <SkeletonList count={8} />
  ) : failed ? (
    <Empty>
      <EmptyMedia icon={UsersThreeIcon} />
      <EmptyTitle>{t('peopleLoadError')}</EmptyTitle>
      <EmptyDescription>{errorMessage(failed.error)}</EmptyDescription>
      <EmptyContent>
        <Button variant="outline" onPress={refresh}>
          <ButtonIcon icon={ArrowsClockwiseIcon} />
          <ButtonText>{common('retry')}</ButtonText>
        </Button>
      </EmptyContent>
    </Empty>
  ) : search ? (
    <Empty>
      <EmptyMedia icon={MagnifyingGlassIcon} />
      <EmptyDescription>{t('noPeopleMatches', { search })}</EmptyDescription>
    </Empty>
  ) : (
    <Empty>
      <EmptyMedia icon={UsersThreeIcon} />
      <EmptyTitle>{t('noPeopleTitle')}</EmptyTitle>
      <EmptyDescription>{t('noPeopleDescription')}</EmptyDescription>
    </Empty>
  );

  return (
    <>
      <FlashList
        {...assistantScrollHandlers}
        data={rows}
        keyExtractor={(row) => row.key}
        getItemType={(row) => row.kind}
        renderItem={({ item }) => {
          if (item.kind === 'heading') {
            return (
              <Text
                variant="caption"
                tone="muted"
                accessibilityRole="header"
                style={[styles.heading, item.first ? undefined : styles.groupGap]}
              >
                {ta('groupHeading', { label: item.label, count: format.number(item.total) })}
              </Text>
            );
          }

          if (item.kind === 'more') {
            return (
              <Button variant="ghost" size="sm" onPress={() => showRole(item.role)} style={styles.more}>
                <ButtonText>{ta('seeAllCount', { count: format.number(item.total) })}</ButtonText>
              </Button>
            );
          }

          return (
            <CardSegment first={item.first} last={item.last}>
              <MemberRow person={item.person} />
            </CardSegment>
          );
        }}
        ListHeaderComponent={
          <View style={styles.header}>
            <View style={styles.searchRow}>
              <InputGroup style={styles.search}>
                <InputGroupAddon>
                  <Icon icon={MagnifyingGlassIcon} size={18} tone="muted" />
                </InputGroupAddon>
                <InputGroupInput
                  value={query}
                  onChangeText={setQuery}
                  placeholder={t('searchPeople')}
                  returnKeyType="search"
                  clearButtonMode="while-editing"
                  autoCorrect={false}
                  autoCapitalize="none"
                  accessibilityLabel={t('searchPeople')}
                />
              </InputGroup>
              <Button onPress={() => router.push('/people/add')} accessibilityLabel={ta('addPeople')}>
                <ButtonIcon icon={PlusIcon} />
                <ButtonText>{ta('add')}</ButtonText>
              </Button>
            </View>
            <ChipGroup value={role} onValueChange={showRole}>
              <ChipGroupItem value="all" count={chipCount(counts?.all)}>
                {t('segmentAll')}
              </ChipGroupItem>
              <ChipGroupItem value="students" count={chipCount(counts?.students)}>
                {t('segmentStudents')}
              </ChipGroupItem>
              <ChipGroupItem value="tutors" count={chipCount(counts?.tutors)}>
                {t('segmentTutors')}
              </ChipGroupItem>
              <ChipGroupItem value="admins" count={chipCount(counts?.admins)}>
                {t('segmentAdmins')}
              </ChipGroupItem>
            </ChipGroup>
            {!grouped && total !== undefined && rows.length > 0 ? (
              <Text variant="caption" tone="muted">
                {t('peopleCount', { count: total, formatted: format.number(total) })}
              </Text>
            ) : null}
          </View>
        }
        ListEmptyComponent={empty}
        ListFooterComponent={
          <View style={styles.footer}>
            {people.isFetchingNextPage ? <Spinner /> : null}
            {rows.length > 0 ? (
              <Text variant="caption" tone="subtle" style={styles.footnote}>
                {ta('peopleFootnote')}
              </Text>
            ) : null}
          </View>
        }
        onEndReached={() => {
          if (!grouped && people.hasNextPage && !people.isFetchingNextPage) void people.fetchNextPage();
        }}
        onEndReachedThreshold={0.5}
        contentInsetAdjustmentBehavior="automatic"
        keyboardDismissMode="on-drag"
        refreshControl={<PullRefreshControl onRefresh={refresh} />}
        style={{ backgroundColor: colors.background }}
        contentContainerStyle={styles.content}
      />
      <TabAssistant />
    </>
  );
}

function CardSegment({ first, last, children }: { first: boolean; last: boolean; children: ReactNode }) {
  const { colors } = useTheme();

  return (
    <View
      style={[
        styles.segment,
        { backgroundColor: colors.surface, borderColor: colors.border },
        first && styles.segmentFirst,
        last && styles.segmentLast
      ]}
    >
      {first ? null : <View style={[styles.divider, { backgroundColor: colors.border }]} />}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  content: { paddingHorizontal: GUTTER, paddingTop: SPACING.xs, paddingBottom: ASSISTANT_CONTENT_INSET },
  header: { gap: SPACING.sm, paddingBottom: SPACING.sm },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: SPACING.xs },
  search: { flex: 1 },
  heading: { paddingBottom: SPACING.xs, paddingHorizontal: SPACING.xxs },
  groupGap: { paddingTop: SPACING.lg },
  segment: {
    borderLeftWidth: StyleSheet.hairlineWidth * 2,
    borderRightWidth: StyleSheet.hairlineWidth * 2,
    borderCurve: 'continuous',
    overflow: 'hidden'
  },
  segmentFirst: {
    borderTopWidth: StyleSheet.hairlineWidth * 2,
    borderTopLeftRadius: RADII.xl,
    borderTopRightRadius: RADII.xl
  },
  segmentLast: {
    borderBottomWidth: StyleSheet.hairlineWidth * 2,
    borderBottomLeftRadius: RADII.xl,
    borderBottomRightRadius: RADII.xl
  },
  divider: { height: StyleSheet.hairlineWidth * 2, marginLeft: SPACING.md },
  more: { alignSelf: 'flex-start', marginTop: SPACING.xxs },
  footer: { paddingVertical: SPACING.lg, gap: SPACING.md },
  footnote: { textAlign: 'center' }
});
