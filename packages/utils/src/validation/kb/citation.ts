import * as z from 'zod';

export const KB_CITATION_NOTE_MAX_LENGTH = 280;

export const ZKbPageCitationSettings = z.object({
  isRequired: z.boolean().optional(),
  anchorBlockId: z.string().trim().min(1).max(200).nullable().optional(),
  sortOrder: z.number().int().min(0).max(10_000).optional(),
  note: z.string().trim().max(KB_CITATION_NOTE_MAX_LENGTH).nullable().optional()
});

export const ZCiteKbPage = ZKbPageCitationSettings.extend({
  kbPageId: z.uuid()
});

export const ZUpdateKbPageCitation = ZKbPageCitationSettings.refine(
  (settings) => Object.values(settings).some((value) => value !== undefined),
  { message: 'Nothing to update' }
);

export const ZKbPageReadProgress = z.object({
  progress: z.number().int().min(0).max(100),
  reachedEnd: z.boolean()
});

export const ZKbPageCitationIdParam = z.object({
  citationId: z.uuid()
});

export const ZCreateLessonFromKbPage = z.object({
  courseId: z.uuid(),
  sectionId: z.uuid().nullable().optional(),
  title: z.string().trim().min(1).max(500)
});

export type TKbPageCitationSettings = z.infer<typeof ZKbPageCitationSettings>;
export type TCiteKbPage = z.infer<typeof ZCiteKbPage>;
export type TUpdateKbPageCitation = z.infer<typeof ZUpdateKbPageCitation>;
export type TKbPageReadProgress = z.infer<typeof ZKbPageReadProgress>;
export type TKbPageCitationIdParam = z.infer<typeof ZKbPageCitationIdParam>;
export type TCreateLessonFromKbPage = z.infer<typeof ZCreateLessonFromKbPage>;
