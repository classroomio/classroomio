import { Stack } from 'expo-router';

import { useTranslations } from '@/feature/i18n/helpers/use-translations';
import { StudentSchedule } from '@/feature/live-class/components/student-schedule';
import { liveClassCatalog } from '@/feature/live-class/translations/catalog';
import { useActiveOrg } from '@/feature/org/helpers/use-active-org';
import { TutorSchedule } from '@/feature/staff/components/tutor-schedule';

export default function ScheduleScreen() {
  const t = useTranslations(liveClassCatalog);
  const { role } = useActiveOrg();

  return (
    <>
      <Stack.Screen options={{ title: t('scheduleTitle') }} />
      {role === 'student' ? <StudentSchedule /> : <TutorSchedule />}
    </>
  );
}
