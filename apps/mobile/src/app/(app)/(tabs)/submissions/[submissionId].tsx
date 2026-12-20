import { useLocalSearchParams } from 'expo-router';

import { withModalSafeArea } from '@/feature/common/components/modal-safe-area';
import { SubmissionReviewScreen } from '@/feature/teach/components/submission-review-screen';

const TAB_STACK = { kind: 'tab' } as const;

function SubmissionScreen() {
  const { submissionId = '', view } = useLocalSearchParams<{ submissionId: string; view?: string }>();

  return <SubmissionReviewScreen submissionId={submissionId} stack={TAB_STACK} readOnly={view === '1'} />;
}

export default withModalSafeArea(SubmissionScreen);
