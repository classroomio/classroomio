import * as z from 'zod';

import { ZUuid } from '../shared/id';

export const ZAttendanceUpsert = z.object({
  courseId: ZUuid,
  lessonId: ZUuid,
  studentId: ZUuid,
  isPresent: z.boolean()
});
export type TAttendanceUpsert = z.infer<typeof ZAttendanceUpsert>;

export const ZAttendanceListQuery = z.object({
  courseId: ZUuid,
  lessonId: z.string().optional()
});
export type TAttendanceListQuery = z.infer<typeof ZAttendanceListQuery>;
