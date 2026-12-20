import { useLocalSearchParams } from 'expo-router';

import { withModalSafeArea } from '@/feature/common/components/modal-safe-area';
import { AnnouncementComposer } from '@/feature/teach/components/announcement-composer';

function LearnersAnnounceScreen() {
  const { courseId = '' } = useLocalSearchParams<{ courseId: string }>();

  return <AnnouncementComposer courseId={courseId} />;
}

export default withModalSafeArea(LearnersAnnounceScreen);
