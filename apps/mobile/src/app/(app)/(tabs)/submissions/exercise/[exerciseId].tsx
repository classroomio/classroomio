import { useLocalSearchParams } from 'expo-router';

import { ExerciseSubmissions } from '@/feature/staff/components/exercise-submissions';

const TAB_STACK = { kind: 'tab' } as const;

export default function ExerciseScreen() {
  const { exerciseId = '' } = useLocalSearchParams<{ exerciseId: string }>();

  return <ExerciseSubmissions exerciseId={exerciseId} stack={TAB_STACK} />;
}
