import {
  ZPublicApiCiteKbPage,
  ZPublicApiCourseLessonParam,
  ZPublicApiCreateLessonFromKbPage,
  ZPublicApiLessonKbCitationParam,
  ZPublicApiUpdateKbPageCitation,
  ZPublicApiCreateKbPage,
  ZPublicApiCreateKbSpace,
  ZPublicApiKbPageParam,
  ZPublicApiKbPagesQuery,
  ZPublicApiKbAsk,
  ZPublicApiKbSearchQuery,
  ZPublicApiKbSourceParam,
  ZPublicApiKbSpaceParam,
  ZPublicApiReorderKbSpaces,
  ZPublicApiUpdateKbPage,
  ZPublicApiUpdateKbPageOwner,
  ZPublicApiUpdateKbSiteSettings,
  ZPublicApiUpdateKbSpace,
  ZPublicApiVerifyKbPage
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';

import { DESTRUCTIVE, READ_ONLY, WRITE, WRITE_IDEMPOTENT, jsonContent, withNotes } from './tool-text';

const MEMBER_RULE = 'The API key creator must be an org member and sees only what they can read in the dashboard.';
const TEAM_RULE = 'The API key creator must be an org admin or tutor, otherwise 403.';
const PAGE_WRITE_RULE = 'The API key creator must be able to edit the page, otherwise 404.';
const COURSE_TEAM_RULE =
  'The API key creator must be a course tutor/admin or an org admin, and the key needs kb:read as well as the course scope.';
const ADMIN_RULE = 'The API key creator must be an org admin, otherwise 403.';
const PAGE_TEAM_RULE =
  'The API key creator must be an admin or tutor who can edit the page, and the page must be in a space.';

export const ZListKbSpacesToolInput = ZPublicApiKbSpaceParam.pick({});
export const ZGetKbSpaceToolInput = ZPublicApiKbSpaceParam;
export const ZCreateKbSpaceToolInput = ZPublicApiCreateKbSpace;
export const ZUpdateKbSpaceToolInput = ZPublicApiUpdateKbSpace.safeExtend({
  spaceId: ZPublicApiKbSpaceParam.shape.spaceId
});
export const ZReorderKbSpacesToolInput = ZPublicApiReorderKbSpaces;
export const ZListKbPagesToolInput = ZPublicApiKbPagesQuery;
export const ZKbPageToolInput = ZPublicApiKbPageParam;
export const ZCreateKbPageToolInput = ZPublicApiCreateKbPage;
export const ZUpdateKbPageToolInput = ZPublicApiUpdateKbPage.safeExtend({
  pageId: ZPublicApiKbPageParam.shape.pageId,
  content: withNotes(ZPublicApiUpdateKbPage.shape.content.unwrap(), [
    'Read the page with get_kb_page first: a page with image, video or other non-text blocks returns 409 KB_PAGE_HAS_RICH_BLOCKS.'
  ]).optional()
});
export const ZVerifyKbPageToolInput = ZPublicApiVerifyKbPage.extend({ pageId: ZPublicApiKbPageParam.shape.pageId });
export const ZSetKbPageOwnerToolInput = ZPublicApiUpdateKbPageOwner.extend({
  pageId: ZPublicApiKbPageParam.shape.pageId,
  ownerId: withNotes(ZPublicApiUpdateKbPageOwner.shape.ownerId, [
    'Find admin and tutor profile ids with list_team_members.'
  ])
});
export const ZSearchKnowledgeToolInput = ZPublicApiKbSearchQuery;
export const ZAskKnowledgeToolInput = ZPublicApiKbAsk;
export const ZUpdateKbSiteSettingsToolInput = ZPublicApiUpdateKbSiteSettings;
export const ZKbSourceToolInput = ZPublicApiKbSourceParam;
export const ZCreateLessonFromKbPageToolInput = ZPublicApiCreateLessonFromKbPage.extend({
  pageId: ZPublicApiKbPageParam.shape.pageId
});
export const ZLessonKbCitationsToolInput = ZPublicApiCourseLessonParam;
export const ZCiteKbPageInLessonToolInput = ZPublicApiCourseLessonParam.extend(ZPublicApiCiteKbPage.shape);
export const ZLessonKbCitationToolInput = ZPublicApiLessonKbCitationParam;
export const ZUpdateLessonKbCitationToolInput = ZPublicApiUpdateKbPageCitation.safeExtend(
  ZPublicApiLessonKbCitationParam.shape
);

const shape = (schema: { shape: object }) => schema.shape as unknown as ZodRawShapeCompat;

export function registerKbTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'search_knowledge',
    `Search the organization's Knowledge Base pages by title and text, best match first, with a highlighted snippet. ${MEMBER_RULE} Open a hit with get_kb_page.`,
    shape(ZSearchKnowledgeToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.searchKnowledge(ZSearchKnowledgeToolInput.parse(args)))
  );

  server.tool(
    'ask_knowledge',
    `Ask the organization's Knowledge Base a question and get an answer written only from pages the key creator can read, with [n] markers pointing at the cited sources. When nothing answers it, answered is false and admins and tutors get the closest pages. Each question uses the organization's AI credits, costs 1 MCP credit, and is limited to 20 a minute per key and 120 per organization. Returns 403 KB_AI_DISABLED, with no credit used, while the server has Knowledge Base AI turned off. ${MEMBER_RULE}`,
    shape(ZAskKnowledgeToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.askKnowledge(ZAskKnowledgeToolInput.parse(args)))
  );

  server.tool(
    'list_kb_spaces',
    `List Knowledge Base spaces in sidebar order with who can read each. ${MEMBER_RULE}`,
    shape(ZListKbSpacesToolInput),
    READ_ONLY,
    async () => jsonContent(await apiClient.listKbSpaces())
  );

  server.tool(
    'get_kb_space',
    `Get one Knowledge Base space. ${MEMBER_RULE}`,
    shape(ZGetKbSpaceToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.getKbSpace(ZGetKbSpaceToolInput.parse(args).spaceId))
  );

  server.tool(
    'create_kb_space',
    `Create a Knowledge Base space. ${TEAM_RULE}`,
    shape(ZCreateKbSpaceToolInput),
    WRITE,
    async (args) => jsonContent(await apiClient.createKbSpace(ZCreateKbSpaceToolInput.parse(args)))
  );

  server.tool(
    'update_kb_space',
    `Rename a Knowledge Base space, change its icon, or change who can read it. ${TEAM_RULE}`,
    shape(ZUpdateKbSpaceToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { spaceId, ...payload } = ZUpdateKbSpaceToolInput.parse(args);
      return jsonContent(await apiClient.updateKbSpace(spaceId, payload));
    }
  );

  server.tool(
    'reorder_kb_spaces',
    `Set the sidebar order of Knowledge Base spaces. ${TEAM_RULE}`,
    shape(ZReorderKbSpacesToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.reorderKbSpaces(ZReorderKbSpacesToolInput.parse(args)))
  );

  server.tool(
    'list_kb_pages',
    `List Knowledge Base pages without their content, newest change first; filter by space, status, needsReview or inTrash. ${MEMBER_RULE}`,
    shape(ZListKbPagesToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.listKbPages(ZListKbPagesToolInput.parse(args)))
  );

  server.tool(
    'get_kb_page',
    `Get a Knowledge Base page with its blocks in reading order, its headings (link to a section with the page's help center URL and #<anchor>), its subpages, help center views and reader feedback counts. ${MEMBER_RULE}`,
    shape(ZKbPageToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.getKbPage(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'create_kb_page',
    `Create a draft Knowledge Base page with an HTML body, in a space or under a parent page. ${MEMBER_RULE} Students can only create private pages.`,
    shape(ZCreateKbPageToolInput),
    WRITE,
    async (args) => jsonContent(await apiClient.createKbPage(ZCreateKbPageToolInput.parse(args)))
  );

  server.tool(
    'update_kb_page',
    `Change a Knowledge Base page's title, icon, HTML body, space, parent or position among its sibling pages; only the fields you send change. ${PAGE_WRITE_RULE}`,
    shape(ZUpdateKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pageId, ...payload } = ZUpdateKbPageToolInput.parse(args);
      return jsonContent(await apiClient.updateKbPage(pageId, payload));
    }
  );

  server.tool(
    'delete_kb_page',
    `Move a Knowledge Base page to the trash; its owner can bring it back with restore_kb_page. ${PAGE_WRITE_RULE}`,
    shape(ZKbPageToolInput),
    DESTRUCTIVE,
    async (args) => jsonContent(await apiClient.deleteKbPage(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'restore_kb_page',
    'Bring a Knowledge Base page back from the trash; the API key creator must own it. Find trashed pages with list_kb_pages inTrash=true.',
    shape(ZKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.restoreKbPage(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'publish_kb_page',
    `Publish a draft Knowledge Base page so the readers of its space see it. ${PAGE_TEAM_RULE}`,
    shape(ZKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.publishKbPage(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'unpublish_kb_page',
    `Move a published Knowledge Base page back to draft so only the team can read it. ${PAGE_TEAM_RULE}`,
    shape(ZKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.unpublishKbPage(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'verify_kb_page',
    `Mark a Knowledge Base page as verified by the API key creator for 30, 90 or 180 days. ${PAGE_TEAM_RULE}`,
    shape(ZVerifyKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pageId, ...payload } = ZVerifyKbPageToolInput.parse(args);
      return jsonContent(await apiClient.verifyKbPage(pageId, payload));
    }
  );

  server.tool(
    'remove_kb_page_verification',
    `Remove a Knowledge Base page's verification. ${PAGE_TEAM_RULE}`,
    shape(ZKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.removeKbPageVerification(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'set_kb_page_owner',
    `Hand a Knowledge Base page to another admin or tutor. ${PAGE_TEAM_RULE}`,
    shape(ZSetKbPageOwnerToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { pageId, ...payload } = ZSetKbPageOwnerToolInput.parse(args);
      return jsonContent(await apiClient.setKbPageOwner(pageId, payload));
    }
  );

  server.tool(
    'get_kb_site_settings',
    'Read the help center settings: address (path and name), layout, theme, accent, breadcrumbs, home page and feature toggles. The API key creator must be an org member.',
    shape(ZListKbSpacesToolInput),
    READ_ONLY,
    async () => jsonContent(await apiClient.getKbSiteSettings())
  );

  server.tool(
    'update_kb_site_settings',
    'Change help center settings, including its address path and name and the Ask AI, related courses, last-updated and search engine indexing toggles; fields you leave out keep their value. Set who reads each space with update_kb_space. The API key creator must be an org admin, and paid themes need a paid plan.',
    shape(ZUpdateKbSiteSettingsToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.updateKbSiteSettings(ZUpdateKbSiteSettingsToolInput.parse(args)))
  );

  server.tool(
    'detach_kb_page',
    `Stop syncing a Knowledge Base page from Notion or Confluence so it can be edited here; later syncs leave it alone. A synced page refuses title and content edits with 409 KB_PAGE_SYNCED until it is detached. ${PAGE_WRITE_RULE}`,
    shape(ZKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.detachKbPage(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'list_kb_sources',
    `List the Notion and Confluence sources that sync pages into the Knowledge Base, with status, schedule, page counts and any import or sync in progress. ${TEAM_RULE}`,
    shape(ZListKbSpacesToolInput),
    READ_ONLY,
    async () => jsonContent(await apiClient.listKbSources())
  );

  server.tool(
    'get_kb_source',
    `Get a Knowledge Base source with the Notion pages or Confluence spaces it syncs, where each lands, and its 20 most recent runs with the pages each created, updated, removed, skipped or failed. ${TEAM_RULE}`,
    shape(ZKbSourceToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.getKbSource(ZKbSourceToolInput.parse(args).sourceId))
  );

  server.tool(
    'sync_kb_source',
    `Start a sync of a Knowledge Base source now; it runs in the background, so poll get_kb_source for activeRun. Returns 409 KB_SOURCE_RUN_ACTIVE while another run is going. ${ADMIN_RULE}`,
    shape(ZKbSourceToolInput),
    WRITE,
    async (args) => jsonContent(await apiClient.syncKbSource(ZKbSourceToolInput.parse(args).sourceId))
  );

  server.tool(
    'disconnect_kb_source',
    `Disconnect a Knowledge Base source and delete its stored credential. Every synced page stays and becomes editable; reconnecting needs the dashboard. ${ADMIN_RULE}`,
    shape(ZKbSourceToolInput),
    DESTRUCTIVE,
    async (args) => jsonContent(await apiClient.disconnectKbSource(ZKbSourceToolInput.parse(args).sourceId))
  );

  server.tool(
    'list_kb_page_lessons',
    `List the lessons written from a Knowledge Base page, which are outdated because the page changed since, and which blocks changed. Lesson names are returned only for courses the key creator teaches (an org admin sees all); the rest are counted. ${TEAM_RULE}`,
    shape(ZKbPageToolInput),
    READ_ONLY,
    async (args) => jsonContent(await apiClient.listKbPageLessons(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'confirm_kb_page_lessons',
    `Mark the outdated lessons of a changed Knowledge Base page as still right, in the courses the key creator teaches (all courses for an org admin); the other teachers of those courses are emailed. ${TEAM_RULE}`,
    shape(ZKbPageToolInput),
    WRITE_IDEMPOTENT,
    async (args) => jsonContent(await apiClient.confirmKbPageLessons(ZKbPageToolInput.parse(args).pageId))
  );

  server.tool(
    'create_lesson_from_kb_page',
    `Draft a lesson from a copy of a Knowledge Base page's blocks in a course the key creator teaches, and cite the page in it. The key needs kb:write and course:write. ${TEAM_RULE}`,
    shape(ZCreateLessonFromKbPageToolInput),
    WRITE,
    async (args) => {
      const { pageId, ...payload } = ZCreateLessonFromKbPageToolInput.parse(args);
      return jsonContent(await apiClient.createLessonFromKbPage(pageId, payload));
    }
  );

  server.tool(
    'list_lesson_kb_citations',
    `List the Knowledge Base pages a lesson cites, with whether each is required reading, the heading it supports, its note, and whether the page changed after it was cited. ${COURSE_TEAM_RULE}`,
    shape(ZLessonKbCitationsToolInput),
    READ_ONLY,
    async (args) => {
      const { courseId, lessonId } = ZLessonKbCitationsToolInput.parse(args);
      return jsonContent(await apiClient.listLessonKbCitations(courseId, lessonId));
    }
  );

  server.tool(
    'cite_kb_page_in_lesson',
    `Record that a lesson builds on a Knowledge Base page the key creator can read: learners see it beside the lesson under Go deeper, and the lesson is flagged when the page changes. Optionally make it required reading, anchor it to a lesson heading and add a note. Citing a page the lesson already cites resets it to the page's current version. ${COURSE_TEAM_RULE}`,
    shape(ZCiteKbPageInLessonToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { courseId, lessonId, ...payload } = ZCiteKbPageInLessonToolInput.parse(args);
      return jsonContent(await apiClient.citeKbPageInLesson(courseId, lessonId, payload));
    }
  );

  server.tool(
    'update_lesson_kb_citation',
    `Set whether a Knowledge Base page cited in a lesson is required reading (learners must read it to the end before completing the lesson), which lesson heading it supports, its order, or its "why read this" note. Get the citation id from list_lesson_kb_citations. ${COURSE_TEAM_RULE}`,
    shape(ZUpdateLessonKbCitationToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { courseId, lessonId, citationId, ...payload } = ZUpdateLessonKbCitationToolInput.parse(args);
      return jsonContent(await apiClient.updateLessonKbCitation(courseId, lessonId, citationId, payload));
    }
  );

  server.tool(
    'uncite_kb_page_in_lesson',
    `Remove a Knowledge Base page citation from a lesson; the lesson content is unchanged. Get the citation id from list_lesson_kb_citations. ${COURSE_TEAM_RULE}`,
    shape(ZLessonKbCitationToolInput),
    WRITE,
    async (args) => {
      const { courseId, lessonId, citationId } = ZLessonKbCitationToolInput.parse(args);
      return jsonContent(await apiClient.unciteKbPageInLesson(courseId, lessonId, citationId));
    }
  );

  server.tool(
    'mark_lesson_kb_citation_reviewed',
    `Mark one lesson as checked against its changed Knowledge Base page, so it is no longer outdated. ${COURSE_TEAM_RULE}`,
    shape(ZLessonKbCitationToolInput),
    WRITE_IDEMPOTENT,
    async (args) => {
      const { courseId, lessonId, citationId } = ZLessonKbCitationToolInput.parse(args);
      return jsonContent(await apiClient.markLessonKbCitationReviewed(courseId, lessonId, citationId));
    }
  );
}
