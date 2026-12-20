import { useLocalSearchParams } from 'expo-router';

import { withModalSafeArea } from '@/feature/common/components/modal-safe-area';
import { SubmissionReviewScreen } from '@/feature/teach/components/submission-review-screen';

function CourseSubmissionScreen() {
  const {
    courseId = '',
    submissionId = '',
    view
  } = useLocalSearchParams<{ courseId: string; submissionId: string; view?: string }>();

  return (
    <SubmissionReviewScreen submissionId={submissionId} stack={{ kind: 'course', courseId }} readOnly={view === '1'} />
  );
}

export default withModalSafeArea(CourseSubmissionScreen);
