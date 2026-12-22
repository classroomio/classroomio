import * as z from 'zod';

export const ZCiteKbPage = z.object({
  kbPageId: z.uuid()
});

export const ZKbPageCitationIdParam = z.object({
  citationId: z.uuid()
});

export const ZCreateLessonFromKbPage = z.object({
  courseId: z.uuid(),
  sectionId: z.uuid().nullable().optional(),
  title: z.string().trim().min(1).max(500)
});

export type TCiteKbPage = z.infer<typeof ZCiteKbPage>;
export type TKbPageCitationIdParam = z.infer<typeof ZKbPageCitationIdParam>;
export type TCreateLessonFromKbPage = z.infer<typeof ZCreateLessonFromKbPage>;
