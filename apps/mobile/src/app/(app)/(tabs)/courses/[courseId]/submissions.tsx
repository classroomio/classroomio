import { useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { SubmissionsList, type SubmissionSegment } from '@/feature/staff/components/submissions-list';
import { useTeachingCoursesQuery } from '@/feature/teach/api/teaching-courses';

export default function CourseSubmissionsScreen() {
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();
  const course = useTeachingCoursesQuery().data?.find((candidate) => candidate.id === courseId);
  const [segment, setSegment] = useState<SubmissionSegment>('review');
  const scope = { kind: 'course' as const, id: courseId, title: course?.title ?? '', courseIds: [courseId] };

  return (
    <SubmissionsList
      stack={{ kind: 'course', courseId }}
      segment={segment}
      onSegmentChange={setSegment}
      scope={scope}
    />
  );
}
