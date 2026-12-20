import { useLocalSearchParams } from 'expo-router';

import { LearnerDetail } from '@/feature/staff/components/learner-detail';

export default function CourseLearnerScreen() {
  const {
    courseId = '',
    profileId = '',
    status
  } = useLocalSearchParams<{
    courseId: string;
    profileId: string;
    status?: string;
  }>();

  return <LearnerDetail courseId={courseId} profileId={profileId} status={status} />;
}
