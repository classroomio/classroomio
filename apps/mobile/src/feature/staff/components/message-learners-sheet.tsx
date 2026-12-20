import type { Ref } from 'react';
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
import { Item, ItemContent, ItemDescription, ItemGroup, ItemMedia, ItemTitle } from '@/feature/common/components/item';
import { GUTTER } from '@/feature/common/constants/layout';
import { CourseThumbnail } from '@/feature/course/components/course-thumbnail';
import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { staffCatalog } from '@/feature/staff/translations/catalog';
import type { TeachingCourse } from '@/feature/teach/types/teach';

type CourseListProps = { courses: TeachingCourse[]; onSelect: (course: TeachingCourse) => void };

function CourseList({ courses, onSelect }: CourseListProps) {
  const t = useTranslations(staffCatalog);
  const dismiss = useSheetDismiss();

  return (
    <View style={styles.list}>
      <ItemGroup>
        {courses.map((course) => (
          <Item
            key={course.id}
            onPress={() => {
              dismiss();
              onSelect(course);
            }}
          >
            <ItemMedia>
              <CourseThumbnail uri={course.bannerImage || course.logo} size={40} recyclingKey={course.id} />
            </ItemMedia>
            <ItemContent>
              <ItemTitle numberOfLines={2}>{course.title}</ItemTitle>
              <ItemDescription numberOfLines={1}>{t('learnerCount', { count: course.enrolled })}</ItemDescription>
            </ItemContent>
          </Item>
        ))}
      </ItemGroup>
    </View>
  );
}

type MessageLearnersSheetProps = CourseListProps & { ref?: Ref<SheetRef> };

/** Picks the taught course whose learners get an announcement. Present it through its ref. */
export function MessageLearnersSheet({ ref, courses, onSelect }: MessageLearnersSheetProps) {
  const t = useTranslations(staffCatalog);

  return (
    <Sheet ref={ref}>
      <SheetHeader>
        <SheetHeading>
          <SheetTitle>{t('sendMessage')}</SheetTitle>
          <SheetDescription>{t('messageSheetDescription')}</SheetDescription>
        </SheetHeading>
        <SheetClose />
      </SheetHeader>
      <CourseList courses={courses} onSelect={onSelect} />
    </Sheet>
  );
}

const styles = StyleSheet.create({
  list: { paddingHorizontal: GUTTER }
});
