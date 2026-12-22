import * as z from 'zod';

import { BLOCK_TYPES } from '../block';
import { KB_PAGE_STATUSES, KB_SPACE_VISIBILITIES, ZKbSiteSettings } from '../kb';

// Response shapes for OpenAPI docs only; handlers don't validate against them. Timestamps are Postgres text, not strict ISO.
export const ZPublicApiKbSpaceResponse = z.object({
  id: z.uuid(),
  name: z.string(),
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
  children: z
    .array(z.object({ id: z.uuid(), title: z.string(), icon: z.string().nullable(), status: z.enum(KB_PAGE_STATUSES) }))
    .describe('Subpages the key creator may read'),
  publicPageViews: z.number().int().describe('Views of the page on the help center'),
  readerFeedback: z
    .object({ helpful: z.number().int(), notHelpful: z.number().int() })
    .describe('Help center readers who answered whether the page was helpful')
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
