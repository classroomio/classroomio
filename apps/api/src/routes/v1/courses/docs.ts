import {
  ZPublicApiCertificateActionResponse,
  ZPublicApiCertificateDetailResponse,
  ZPublicApiCertificateRequestListItemResponse,
  ZPublicApiCertificateSettingsResponse,
  ZPublicApiIssuedCertificateListItemResponse,
  ZPublicApiVerifyResultResponse
} from '@cio/utils/validation/public-api';
import { itemResponse, paginatedResponse } from '@api/utils/openapi/responses';

export const COURSE_MEMBER_RULE =
  'the key creator must be a course member (directly or through a program) or an org admin';
export const COURSE_TEAM_RULE = 'the key creator must be a course tutor/admin or an org admin';
export const ANY_KEY_RULE = 'any key with the public_api:* scope may call it';
export const ORG_TEAM_RULE = 'the key creator must be an org admin or tutor';

const MEMBER_FORBIDDEN =
  'the key creator is not a course member or org admin, or the Free plan student limit is reached';
const TEAM_FORBIDDEN = 'the key creator is not a course tutor/admin or org admin';

const COMMENTS_OFF = 'comments are off (COMMENTS_DISABLED)';

const forbidden = (scope: string, actorRule: string) => ({
  description: `Missing the ${scope} scope, or ${actorRule}`
});

export const courseForbiddenResponses = {
  member: forbidden('course:certificate:read', MEMBER_FORBIDDEN),
  team: forbidden('course:certificate:read', TEAM_FORBIDDEN),
  teamWrite: forbidden(
    'course:certificate:write',
    `${TEAM_FORBIDDEN}, or the plan has no certificates (UPGRADE_REQUIRED)`
  )
};

export const contentForbiddenResponses = {
  read: forbidden('course:read', TEAM_FORBIDDEN),
  write: forbidden('course:write', TEAM_FORBIDDEN),
  comments: forbidden('course:read', `${TEAM_FORBIDDEN}, or ${COMMENTS_OFF}`),
  commentWrite: forbidden('course:write', `${TEAM_FORBIDDEN}, or ${COMMENTS_OFF}`),
  commentEdit: forbidden(
    'course:write',
    `${COMMENTS_OFF}, or the key creator is not a course tutor/admin or org admin who wrote the comment`
  ),
  commentDelete: forbidden('course:write', `${TEAM_FORBIDDEN}, or ${COMMENTS_OFF}`)
};

export const cloneForbiddenResponse = forbidden(
  'course:write',
  'the key creator is not an org admin or tutor, or the course is a template'
);

export const exerciseForbiddenResponses = {
  read: forbidden('course:exercise:read', TEAM_FORBIDDEN),
  write: forbidden('course:exercise:write', TEAM_FORBIDDEN),
  writeWithPlan: forbidden(
    'course:exercise:write',
    `${TEAM_FORBIDDEN}, or a question type needs a paid plan (UPGRADE_REQUIRED)`
  )
};

export const submissionForbiddenResponses = {
  read: forbidden('course:submission:read', TEAM_FORBIDDEN),
  write: forbidden('course:submission:write', TEAM_FORBIDDEN),
  marks: forbidden('course:submission:read', MEMBER_FORBIDDEN)
};

export const COURSE_GRADER_RULE =
  'the key creator must grade the course: a course tutor/admin, a cohort mentor or an org admin';

const GRADER_FORBIDDEN = 'the key creator cannot grade this course';
const ORIGINALITY_PLAN = 'the plan has no Originality (UPGRADE_REQUIRED)';

export const originalityForbiddenResponses = {
  read: forbidden('course:submission:read', GRADER_FORBIDDEN),
  write: forbidden('course:submission:write', `${GRADER_FORBIDDEN}, or ${ORIGINALITY_PLAN}`),
  source: forbidden('course:submission:read', `${GRADER_FORBIDDEN} or the matched one (INTEGRITY_SOURCE_FORBIDDEN)`),
  settingsRead: forbidden('course:exercise:read', GRADER_FORBIDDEN),
  settingsWrite: forbidden('course:exercise:write', `${TEAM_FORBIDDEN}, or ${ORIGINALITY_PLAN}`)
};

export const originalityUnavailableResponse = {
  description: 'Originality checks are not set up on this instance (INTEGRITY_ENGINE_NOT_CONFIGURED)'
};

export const studentForbiddenResponse = forbidden(
  'course:student:write',
  `${TEAM_FORBIDDEN}, or the content is locked for the student`
);

export const mcpRateLimitResponse = {
  description: 'MCP keys only: the per-key or per-organization MCP rate limit was hit'
};

export const inviteRateLimitUnavailableResponse = {
  description: 'The invite rate limit could not be checked (code RATE_LIMIT_UNAVAILABLE); retry later'
};

export const forbiddenResponse = {
  description: `Missing the course:member:read/write scope, or ${TEAM_FORBIDDEN}`
};

export const CertificateSettingsResponse = itemResponse(ZPublicApiCertificateSettingsResponse);

export const IssuedCertificatesResponse = paginatedResponse(ZPublicApiIssuedCertificateListItemResponse);

export const CertificateRequestsResponse = paginatedResponse(ZPublicApiCertificateRequestListItemResponse);

export const CertificateFileResponse = {
  description: 'The certificate file',
  content: {
    'application/pdf': { schema: { type: 'string' as const, format: 'binary' } },
    'image/png': { schema: { type: 'string' as const, format: 'binary' } }
  }
};

export const VerifyResultResponse = itemResponse(ZPublicApiVerifyResultResponse);

export const CertificateDetailResponse = itemResponse(ZPublicApiCertificateDetailResponse);

export const CertificateActionResponse = itemResponse(ZPublicApiCertificateActionResponse);

export const LIVE_EDIT_NOTE = 'Applies immediately, even on published courses; past submissions are not regraded.';

export const studentWorkConflictResponse = {
  description: 'Students have submissions or lesson completions here; pass force=true to delete them too'
};

const ACTIVITY_PLAN = 'the plan has no SCORM (UPGRADE_REQUIRED)';

export const activityForbiddenResponses = {
  read: forbidden('course:read', TEAM_FORBIDDEN),
  resultsRead: forbidden('course:member:read', TEAM_FORBIDDEN),
  resultsWrite: forbidden('course:member:write', TEAM_FORBIDDEN),
  write: forbidden('course:write', TEAM_FORBIDDEN),
  writeWithPlan: forbidden('course:write', `${TEAM_FORBIDDEN}, or ${ACTIVITY_PLAN}`)
};
