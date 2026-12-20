import { useLocalSearchParams } from 'expo-router';

import { ExerciseSubmissions } from '@/feature/staff/components/exercise-submissions';

export default function CourseExerciseScreen() {
  const { courseId = '', exerciseId = '' } = useLocalSearchParams<{ courseId: string; exerciseId: string }>();

  return <ExerciseSubmissions exerciseId={exerciseId} stack={{ kind: 'course', courseId }} />;
}
