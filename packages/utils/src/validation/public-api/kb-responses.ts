import * as z from 'zod';

import { BLOCK_TYPES } from '../block';
import {
  KB_PAGE_STATUSES,
  KB_SOURCE_PROVIDERS,
  KB_SOURCE_SCHEDULES,
  KB_SPACE_VISIBILITIES,
  ZKbSiteSettings
} from '../kb';

// Response shapes for OpenAPI docs only; handlers don't validate against them. Timestamps are Postgres text, not strict ISO.
export const ZPublicApiKbSpaceResponse = z.object({
  id: z.uuid(),
  name: z.string(),
  slug: z
    .string()
    .describe(
      'The space address on the help site, /<site path>/s/<slug>. Unique in the organization and kept when the space is renamed'
    ),
  icon: z.string().nullable(),
  visibility: z.enum(KB_SPACE_VISIBILITIES),
  sortOrder: z.number().describe('Position in the sidebar, lowest first'),
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ZPublicApiKbReviewReason = z.object({
  kind: z.enum(['verification_expired']),
  since: z.string().describe('When the reason started, such as the verification expiry')
});

export const ZPublicApiKbPageResponse = z.object({
  id: z.uuid(),
  title: z.string(),
  icon: z.string().nullable(),
  coverImageUrl: z.string().nullable(),
  slug: z.string().nullable().describe('Help center address of the page once it is published'),
  status: z.enum(KB_PAGE_STATUSES),
  isPrivate: z.boolean().describe('A private page belongs to its owner and is in no space'),
  spaceId: z.uuid().nullable(),
  spaceName: z.string().nullable(),
  parentId: z.uuid().nullable(),
  sortOrder: z.number(),
  owner: z.object({ id: z.uuid(), fullname: z.string().nullable() }),
  verifiedAt: z.string().nullable(),
  verifiedUntil: z.string().nullable(),
  verifiedBy: z.uuid().nullable(),
  needsReview: z.boolean().describe('True when the page has at least one review reason'),
  reviewReasons: z.array(ZPublicApiKbReviewReason),
  canWrite: z.boolean().describe('Whether the key creator may edit the page'),
  createdAt: z.string(),
  updatedAt: z.string(),
  deletedAt: z.string().nullable().describe('When the page went to the trash; null for live pages')
});

export const ZPublicApiKbBlockResponse = z.object({
  id: z.uuid(),
  placementId: z.uuid(),
  type: z.enum(BLOCK_TYPES),
  position: z.string().describe('Sort key; blocks are returned in reading order'),
  version: z.number(),
  data: z.record(z.string(), z.unknown()).describe('Type-specific settings; see the lesson block types guide'),
  content: z.string().nullable().describe('HTML text of a text block, null for media blocks')
});

export const ZPublicApiKbPageDetailResponse = ZPublicApiKbPageResponse.extend({
  plainText: z.string().describe('The page text without markup, as search indexes it'),
  blocks: z.array(ZPublicApiKbBlockResponse).describe('The page content in reading order'),
  headings: z
    .array(
      z.object({
        id: z
          .string()
          .nullable()
          .describe("Stable id kept in the heading's data-toc-id; it does not change when the heading is renamed"),
        anchor: z
          .string()
          .describe('Readable URL fragment, such as install-the-cli. Link to a section with <page URL>#<anchor>'),
        title: z.string(),
        level: z.number().int().min(1).max(6)
      })
    )
    .describe('Headings of the page in reading order, for linking to a section'),
  children: z
    .array(z.object({ id: z.uuid(), title: z.string(), icon: z.string().nullable(), status: z.enum(KB_PAGE_STATUSES) }))
    .describe('Subpages the key creator may read'),
  publicPageViews: z.number().int().describe('Views of the page on the help center'),
  readerFeedback: z
    .object({ helpful: z.number().int(), notHelpful: z.number().int() })
    .describe('Help center readers who answered whether the page was helpful'),
  syncedFrom: z
    .object({
      sourceId: z.uuid(),
      provider: z.enum(KB_SOURCE_PROVIDERS),
      accountName: z.string(),
      externalUrl: z.string().nullable(),
      externalPath: z.string(),
      lastSyncedAt: z.string()
    })
    .nullable()
    .describe('The Notion or Confluence page this one syncs from; null for pages written here or detached')
});

export const ZPublicApiKbSearchHitResponse = z.object({
  id: z.uuid(),
  title: z.string(),
  icon: z.string().nullable(),
  status: z.enum(KB_PAGE_STATUSES),
  spaceId: z.uuid().nullable(),
  spaceName: z.string().nullable(),
  snippet: z.string().describe('Matching text with the matched words wrapped in <mark>')
});

export const ZPublicApiKbSiteSettingsResponse = ZKbSiteSettings;

export const ZPublicApiKbDeletedPageResponse = z.object({ id: z.uuid() });

const KB_SOURCE_STATUSES = ['connected', 'importing', 'syncing', 'synced', 'error'] as const;
const KB_SOURCE_RUN_KINDS = ['import', 'sync'] as const;
const KB_SOURCE_RUN_STATUSES = ['queued', 'running', 'succeeded', 'failed'] as const;

const ZPublicApiKbSourceActiveRun = z
  .object({
    id: z.uuid(),
    kind: z.enum(KB_SOURCE_RUN_KINDS),
    status: z.enum(KB_SOURCE_RUN_STATUSES),
    pagesTotal: z.number().int(),
    pagesDone: z.number().int()
  })
  .nullable()
  .describe('The import or sync in progress, if any');

const ZPublicApiKbSourceBase = z.object({
  id: z.uuid(),
  provider: z.enum(KB_SOURCE_PROVIDERS),
  accountName: z.string().describe('The connected Notion workspace or Confluence site'),
  accountUrl: z.string().nullable(),
  status: z.enum(KB_SOURCE_STATUSES),
  schedule: z.enum(KB_SOURCE_SCHEDULES),
  skipRestricted: z.boolean().describe('Pages restricted in the source are not imported'),
  flagLessons: z.boolean(),
  lastSyncedAt: z.string().nullable(),
  nextSyncAt: z.string().nullable(),
  lastError: z.string().nullable(),
  pageCount: z.number().int().describe('Pages that sync from this source, not counting the trash'),
  activeRun: ZPublicApiKbSourceActiveRun,
  createdAt: z.string(),
  updatedAt: z.string()
});

export const ZPublicApiKbSourceResponse = ZPublicApiKbSourceBase.extend({
  syncedContainerNames: z.array(z.string()).describe('Names of the Notion pages or Confluence spaces being synced')
});

export const ZPublicApiKbSourceDetailResponse = ZPublicApiKbSourceBase.extend({
  containers: z
    .array(
      z.object({
        id: z.uuid(),
        externalId: z.string(),
        name: z.string(),
        externalUrl: z.string().nullable(),
        pageCount: z.number().int(),
        isSynced: z.boolean(),
        targetSpaceId: z.uuid().nullable()
      })
    )
    .describe('Notion pages or Confluence spaces in the account, and where each one syncs to'),
  runs: z
    .array(
      z.object({
        id: z.uuid(),
        kind: z.enum(KB_SOURCE_RUN_KINDS),
        trigger: z.enum(['initial', 'manual', 'schedule']),
        status: z.enum(KB_SOURCE_RUN_STATUSES),
        pagesTotal: z.number().int(),
        createdCount: z.number().int(),
        updatedCount: z.number().int(),
        removedCount: z.number().int(),
        skippedCount: z.number().int(),
        failedCount: z.number().int(),
        error: z.string().nullable(),
        createdAt: z.string(),
        finishedAt: z.string().nullable(),
        items: z.array(
          z.object({
            id: z.uuid(),
            kbPageId: z.uuid().nullable(),
            title: z.string(),
            action: z.enum(['created', 'updated', 'moved', 'removed', 'skipped', 'failed']),
            detail: z.string().nullable()
          })
        )
      })
    )
    .describe('The 20 most recent imports and syncs, newest first, with what happened to each page')
});

export const ZPublicApiKbSourceDisconnectResponse = z.object({
  detachedPages: z.number().int().describe('Synced pages that stay and become editable')
});

export const ZPublicApiKbPageDetachResponse = z.object({
  kbPageId: z.uuid()
});

export const ZPublicApiKbPageLessonsResponse = z.object({
  lessons: z
    .array(
      z.object({
        citationId: z.uuid(),
        lessonId: z.uuid(),
        lessonTitle: z.string(),
        courseId: z.uuid(),
        courseTitle: z.string(),
        citedAt: z.string(),
        isOutdated: z.boolean().describe('The page changed after the lesson cited it')
      })
    )
    .describe('Citing lessons in courses the key creator teaches; an org admin sees all'),
  lessonCount: z.number().int().describe('Every lesson that cites the page'),
  hiddenLessonCount: z.number().int().describe('Citing lessons in courses the key creator does not teach'),
  outdatedLessonCount: z.number().int(),
  changedBlockIds: z.array(z.string()).describe('Page blocks changed since the oldest outdated citation'),
  removedBlockCount: z.number().int(),
  changedSince: z.string().nullable(),
  changedInSource: z.enum(KB_SOURCE_PROVIDERS).nullable().describe('Set when the change came from a synced source')
});

export const ZPublicApiLessonFromKbPageResponse = z.object({
  courseId: z.uuid(),
  lessonId: z.uuid()
});

export const ZPublicApiLessonKbCitationsResponse = z.object({
  citations: z.array(
    z.object({
      id: z.uuid(),
      kbPageId: z.uuid(),
      kbPageTitle: z.string(),
      kbPageSlug: z.string().nullable().describe('Help center address of the page once it is published'),
      kbPageIcon: z.string().nullable(),
      kbPageCoverImageUrl: z.string().nullable(),
      kbPageSpaceName: z.string().nullable(),
      kbPageExcerpt: z.string().describe('The start of the page text'),
      kbPageReadingMinutes: z.number().int(),
      kbPageVerifiedUntil: z.string().nullable(),
      kbPageUpdatedAt: z.string(),
      citedAt: z.string(),
      isRequired: z.boolean().describe('Learners must read the page to the end before they can complete the lesson'),
      anchorBlockId: z.string().nullable().describe('The lesson heading the page supports; null for the whole lesson'),
      sortOrder: z.number().int(),
      note: z.string().nullable().describe('"Why read this" note shown to learners'),
      isOutdated: z.boolean(),
      changedBlockCount: z.number().int(),
      isVisibleToLearners: z
        .boolean()
        .describe("False for drafts and private pages, which learners of the lesson can't open"),
      isTeamOnly: z
        .boolean()
        .describe('The page is team-only in the Knowledge Base; learners of the lesson can still read it'),
      read: z
        .object({ progress: z.number().int(), completedAt: z.string().nullable() })
        .nullable()
        .describe("The key creator's own reading progress")
    })
  ),
  hiddenCount: z.number().int().describe('Cited pages the key creator cannot read')
});

const ZPublicApiKbAskPage = z.object({
  id: z.uuid(),
  title: z.string(),
  slug: z.string().nullable(),
  icon: z.string().nullable(),
  spaceName: z.string().nullable(),
  isDraft: z.boolean()
});

export const ZPublicApiKbAskResponse = z.object({
  question: z.string(),
  answered: z.boolean().describe('False when no readable page answers the question'),
  answer: z.string().nullable().describe('The answer, with [1], [2] markers pointing at sources in order'),
  sources: z.array(ZPublicApiKbAskPage).describe('The pages the answer cites'),
  closestPages: z.array(ZPublicApiKbAskPage).describe('For admins and tutors, the nearest pages when unanswered'),
  supportUrl: z.string().nullable()
});
