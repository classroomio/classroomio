import * as z from 'zod';

import {
  KB_PAGE_STATUSES,
  KB_PAGE_VERIFICATION_DURATIONS,
  KB_SPACE_VISIBILITIES,
  ZKbSiteHome,
  KB_ASK_QUESTION_MAX_LENGTH,
  KB_CITATION_NOTE_MAX_LENGTH,
  ZKbSiteAddress,
  ZKbSiteFeatures,
  ZKbSiteSettings
} from '../kb';
import { ZPublicApiCourseLessonParam } from './course-lesson';
import { ZPublicApiPaginationQuery } from './pagination';

const atLeastOneField = (value: object) => Object.values(value).some((field) => field !== undefined);
const queryBoolean = z
  .union([z.boolean(), z.enum(['true', 'false'])])
  .transform((value) => value === true || value === 'true');

const spaceName = z.string().trim().min(1).max(120).describe('Space name shown in the sidebar and on the help center');
const spaceIcon = z.string().max(32).nullable().describe('An emoji shown next to the name; null removes it');
const spaceVisibility = z
  .enum(KB_SPACE_VISIBILITIES)
  .describe('Who can read published pages: team (admins and tutors), members (signed-in members) or anyone');
const pageTitle = z.string().trim().min(1).max(500).describe('Page title');
const pageContent = z
  .string()
  .max(500_000)
  .describe('Page body as HTML; it is stored as one text block and sanitized like the editor');
const pageIcon = z.string().max(32).nullable().describe('An emoji shown before the title; null removes it');

export const ZPublicApiKbSpaceParam = z.object({
  spaceId: z.uuid()
});
export type TPublicApiKbSpaceParam = z.infer<typeof ZPublicApiKbSpaceParam>;

export const ZPublicApiKbPageParam = z.object({
  pageId: z.uuid()
});
export type TPublicApiKbPageParam = z.infer<typeof ZPublicApiKbPageParam>;

export const ZPublicApiKbSourceParam = z.object({
  sourceId: z.uuid()
});
export type TPublicApiKbSourceParam = z.infer<typeof ZPublicApiKbSourceParam>;

export const ZPublicApiCreateKbSpace = z.object({
  name: spaceName,
  icon: spaceIcon.optional(),
  visibility: spaceVisibility.default('team')
});
export type TPublicApiCreateKbSpace = z.infer<typeof ZPublicApiCreateKbSpace>;

export const ZPublicApiUpdateKbSpace = z
  .object({
    name: spaceName.optional(),
    icon: spaceIcon.optional(),
    visibility: spaceVisibility.optional()
  })
  .refine(atLeastOneField, { message: 'At least one field is required' })
  .describe('Only the fields you send change');
export type TPublicApiUpdateKbSpace = z.infer<typeof ZPublicApiUpdateKbSpace>;

export const ZPublicApiReorderKbSpaces = z.object({
  spaceIds: z
    .array(z.uuid())
    .min(1)
    .max(200)
    .describe('Space ids in their new order, normally every space; spaces you leave out keep their stored position')
});
export type TPublicApiReorderKbSpaces = z.infer<typeof ZPublicApiReorderKbSpaces>;

export const ZPublicApiKbPagesQuery = ZPublicApiPaginationQuery.extend({
  spaceId: z.uuid().optional().describe('Only pages in this space'),
  status: z.enum(KB_PAGE_STATUSES).optional().describe('Only drafts or only published pages'),
  needsReview: queryBoolean
    .optional()
    .describe('true returns only pages in a space whose verification has expired; needs an admin or tutor'),
  inTrash: queryBoolean.optional().describe("true returns the key creator's own pages in the trash instead")
});
export type TPublicApiKbPagesQuery = z.infer<typeof ZPublicApiKbPagesQuery>;

export const ZPublicApiCreateKbPage = z
  .object({
    title: pageTitle,
    content: pageContent.optional(),
    spaceId: z
      .uuid()
      .optional()
      .describe('Space to add the page to; without spaceId or parentId it follows the organization default'),
    parentId: z.uuid().optional().describe('Nest the page under this page; it takes the parent page space'),
    icon: pageIcon.optional()
  })
  .refine((value) => !(value.spaceId && value.parentId), {
    message: 'Send spaceId or parentId, not both',
    path: ['parentId']
  });
export type TPublicApiCreateKbPage = z.infer<typeof ZPublicApiCreateKbPage>;

export const ZPublicApiUpdateKbPage = z
  .object({
    title: pageTitle.optional(),
    content: pageContent
      .optional()
      .describe('Replaces the page body; refused with 409 when the page holds blocks other than text'),
    spaceId: z
      .uuid()
      .nullable()
      .optional()
      .describe('Move the page and its subpages to this space; null makes it a private page of its owner'),
    parentId: z.uuid().nullable().optional().describe('Nest the page under this page; null moves it to the top level'),
    sortOrder: z
      .number()
      .int()
      .min(0)
      .optional()
      .describe(
        'Position among the pages that share its parent (or the top level of its space), 0 first; applied after any move'
      ),
    icon: pageIcon.optional()
  })
  .refine(atLeastOneField, { message: 'At least one field is required' })
  .refine((value) => !(value.spaceId !== undefined && value.parentId), {
    message: 'Send spaceId or a parentId, not both',
    path: ['parentId']
  })
  .describe('Only the fields you send change');
export type TPublicApiUpdateKbPage = z.infer<typeof ZPublicApiUpdateKbPage>;

export const ZPublicApiVerifyKbPage = z.object({
  duration: z.enum(KB_PAGE_VERIFICATION_DURATIONS).describe('How long the page stays verified: 30, 90 or 180 days')
});
export type TPublicApiVerifyKbPage = z.infer<typeof ZPublicApiVerifyKbPage>;

export const ZPublicApiUpdateKbPageOwner = z.object({
  ownerId: z.uuid().describe('Profile id of an admin or tutor of the organization')
});
export type TPublicApiUpdateKbPageOwner = z.infer<typeof ZPublicApiUpdateKbPageOwner>;

export const ZPublicApiKbSearchQuery = z.object({
  q: z.string().trim().min(1).max(200).describe('Words to look for in page titles and text'),
  spaceId: z.uuid().optional().describe('Only search this space'),
  limit: z.coerce.number().int().min(1).max(50).default(10).describe('Most results to return, 1-50. Default: 10.')
});
export type TPublicApiKbSearchQuery = z.infer<typeof ZPublicApiKbSearchQuery>;

export const ZPublicApiUpdateKbSiteSettings = ZKbSiteSettings.partial()
  .extend({
    home: ZKbSiteHome.partial().optional().describe('Home page fields to change; the others keep their value'),
    address: ZKbSiteAddress.partial()
      .optional()
      .describe('Help site path on the academy domain (e.g. help) and the name shown in its header'),
    features: ZKbSiteFeatures.partial()
      .optional()
      .describe(
        'Toggles for Ask AI, related courses, the last-updated date on pages and whether search engines may index the help site'
      )
  })
  .refine(atLeastOneField, { message: 'At least one field is required' })
  .describe('Only the fields you send change; null theme follows the landing page theme');
export type TPublicApiUpdateKbSiteSettings = z.infer<typeof ZPublicApiUpdateKbSiteSettings>;

export const ZPublicApiCreateLessonFromKbPage = z.object({
  courseId: z.uuid().describe('A course in this organization that the key creator teaches or administers'),
  sectionId: z.uuid().nullable().optional().describe('Section of that course to add the lesson to'),
  title: z.string().trim().min(1).max(500).describe('Lesson title')
});
export type TPublicApiCreateLessonFromKbPage = z.infer<typeof ZPublicApiCreateLessonFromKbPage>;

const ZPublicApiKbPageCitationSettings = z.object({
  isRequired: z
    .boolean()
    .optional()
    .describe('Required reading: learners must read the page to the end before they can complete the lesson'),
  anchorBlockId: z
    .string()
    .trim()
    .min(1)
    .max(200)
    .nullable()
    .optional()
    .describe(
      "The lesson heading the page supports: the heading's id attribute, or its text in lower case with spaces as dashes. null for the whole lesson"
    ),
  sortOrder: z.number().int().min(0).max(10_000).optional().describe('Order among the lesson citations, lowest first'),
  note: z
    .string()
    .trim()
    .max(KB_CITATION_NOTE_MAX_LENGTH)
    .nullable()
    .optional()
    .describe('"Why read this" note shown to learners above the page')
});

export const ZPublicApiCiteKbPage = ZPublicApiKbPageCitationSettings.extend({
  pageId: z.uuid().describe('A Knowledge Base page the key creator can read')
});
export type TPublicApiCiteKbPage = z.infer<typeof ZPublicApiCiteKbPage>;

export const ZPublicApiUpdateKbPageCitation = ZPublicApiKbPageCitationSettings.refine(atLeastOneField, {
  message: 'At least one field is required'
});
export type TPublicApiUpdateKbPageCitation = z.infer<typeof ZPublicApiUpdateKbPageCitation>;

export const ZPublicApiLessonKbCitationParam = ZPublicApiCourseLessonParam.extend({
  citationId: z.uuid()
});
export type TPublicApiLessonKbCitationParam = z.infer<typeof ZPublicApiLessonKbCitationParam>;

export const ZPublicApiKbAsk = z.object({
  question: z
    .string()
    .trim()
    .min(2)
    .max(KB_ASK_QUESTION_MAX_LENGTH)
    .describe('A question in plain words, answered only from pages the key creator can read')
});
export type TPublicApiKbAsk = z.infer<typeof ZPublicApiKbAsk>;
