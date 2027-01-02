import * as z from 'zod';

import {
  ZPublicApiKbAskResponse,
  ZPublicApiKbDeletedPageResponse,
  ZPublicApiKbPageDetachResponse,
  ZPublicApiKbPageLessonsResponse,
  ZPublicApiLessonFromKbPageResponse,
  ZPublicApiLessonKbCitationsResponse,
  ZPublicApiKbPageDetailResponse,
  ZPublicApiKbPageResponse,
  ZPublicApiKbSearchHitResponse,
  ZPublicApiKbSiteSettingsResponse,
  ZPublicApiKbSourceDetailResponse,
  ZPublicApiKbSourceDisconnectResponse,
  ZPublicApiKbSourceResponse,
  ZPublicApiKbSpaceResponse
} from '@cio/utils/validation/public-api';
import { itemResponse, paginatedResponse } from '@api/utils/openapi/responses';

export const KB_SPACES_TAG = 'Knowledge Base Spaces';
export const KB_PAGES_TAG = 'Knowledge Base Pages';
export const KB_SEARCH_TAG = 'Knowledge Base Search';
export const KB_SITE_TAG = 'Knowledge Base Help Center';
export const KB_SOURCES_TAG = 'Knowledge Base Sources';

export const KB_MEMBER_RULE = 'the key creator must be an org member and sees only what they can read in the dashboard';
export const KB_TEAM_RULE = 'the key creator must be an org admin or tutor';
export const KB_PAGE_WRITE_RULE = 'the key creator must be able to edit the page in the dashboard';
export const KB_PAGE_TEAM_WRITE_RULE = 'the key creator must be an admin or tutor who can edit the page';
export const KB_ADMIN_RULE = 'the key creator must be an org admin';

const forbidden = (scope: string, actorRule: string) => ({
  description: `Missing the ${scope} scope, or ${actorRule}`
});

export const kbForbiddenResponses = {
  read: forbidden('kb:read', 'the key creator is not an org member'),
  ask: forbidden(
    'kb:read',
    'the key creator is not an org member, or Knowledge Base AI is turned off on the server (KB_AI_DISABLED)'
  ),
  list: forbidden('kb:read', 'the key creator is not an org member, or needsReview is asked by a student'),
  teamWrite: forbidden('kb:write', 'the key creator is not an org admin or tutor'),
  pageWrite: forbidden('kb:write', 'the key creator is not an org member, or a student adds a page to a space'),
  pageTeamWrite: forbidden('kb:write', 'the key creator is not an org admin or tutor'),
  teamRead: forbidden('kb:read', 'the key creator is not an org admin or tutor'),
  sourceAdminWrite: forbidden('kb:write', 'the key creator is not an org admin'),
  adminWrite: forbidden(
    'kb:write',
    'the key creator is not an org admin, or a paid theme needs a paid plan (UPGRADE_REQUIRED)'
  )
};

export const kbPageNotFoundResponse = {
  description: 'The page does not exist in this organization, or the key creator cannot read or edit it'
};

export const KbSpaceResponse = itemResponse(ZPublicApiKbSpaceResponse);
export const KbSpacesResponse = itemResponse(z.array(ZPublicApiKbSpaceResponse));
export const KbPageListResponse = paginatedResponse(ZPublicApiKbPageResponse);
export const KbPageDetailResponse = itemResponse(ZPublicApiKbPageDetailResponse);
export const KbDeletedPageResponse = itemResponse(ZPublicApiKbDeletedPageResponse);
export const KbSearchResponse = itemResponse(z.array(ZPublicApiKbSearchHitResponse));
export const KbSiteSettingsResponse = itemResponse(ZPublicApiKbSiteSettingsResponse);
export const KbPageDetachResponse = itemResponse(ZPublicApiKbPageDetachResponse);
export const KbSourcesResponse = itemResponse(z.array(ZPublicApiKbSourceResponse));
export const KbSourceDetailResponse = itemResponse(ZPublicApiKbSourceDetailResponse);
export const KbSourceDisconnectResponse = itemResponse(ZPublicApiKbSourceDisconnectResponse);
export const KbPageLessonsResponse = itemResponse(ZPublicApiKbPageLessonsResponse);
export const LessonFromKbPageResponse = itemResponse(ZPublicApiLessonFromKbPageResponse);
export const LessonKbCitationsResponse = itemResponse(ZPublicApiLessonKbCitationsResponse);
export const KB_CITATIONS_TAG = 'Knowledge Base Citations';
export const KbAskResponse = itemResponse(ZPublicApiKbAskResponse);
