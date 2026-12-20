import { router, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';

import { ALL_SCOPE, type SubmissionScope } from '@/feature/staff/components/submission-scope-sheet';
import { SubmissionsList, type SubmissionSegment } from '@/feature/staff/components/submissions-list';

const TAB_STACK = { kind: 'tab' } as const;

function isSegment(value: string | undefined): value is SubmissionSegment {
  return value === 'upcoming' || value === 'review' || value === 'history';
}

export default function SubmissionsScreen() {
  const params = useLocalSearchParams<{ segment?: string; courseId?: string; courseTitle?: string }>();
  const segment: SubmissionSegment = isSegment(params.segment) ? params.segment : 'review';
  const [scope, setScope] = useState<SubmissionScope>(() =>
    params.courseId
      ? { kind: 'course', id: params.courseId, title: params.courseTitle ?? '', courseIds: [params.courseId] }
      : ALL_SCOPE
  );

  return (
    <SubmissionsList
      stack={TAB_STACK}
      segment={segment}
      onSegmentChange={(next) => router.setParams({ segment: next })}
      scope={scope}
      onScopeChange={setScope}
    />
  );
}
