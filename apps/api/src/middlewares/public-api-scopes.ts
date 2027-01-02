import { Context, Next } from 'hono';
import type { TOrganizationApiKeyScope } from '@cio/utils/validation/organization';

import { type ApiErrorResponse, ErrorCodes } from '@api/utils/errors';
import { ORG_ANALYTICS_PAGE } from '@cio/utils/constants/analytics-pages';
import { isZapierPublicApiRoute } from '@cio/utils/constants/zapier';
import { organizationApiKeyHasScopes } from '@api/services/organization/automation-key';
import { getConnectedAppKind } from '@api/services/oauth/clients';

const COHORT_PATH = /^(?:\/public-api\/v1)?\/cohorts(?:\/|$)/;
const LEARNING_PATH_PATH = /^(?:\/public-api\/v1)?\/learning-paths(?:\/|$)/;
const COURSE_STUDENT_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/members\/[^/]+\/(?:lessons|exercises)(?:\/|$)/;
const COURSE_MEMBER_PATH =
  /^(?:\/public-api\/v1)?\/courses\/[^/]+\/(?:members|invites|enrollments|activities\/[^/]+\/results)(?:\/|$)/;
const WEBHOOK_DELIVERY_PATH = /^(?:\/public-api\/v1)?\/webhooks\/deliveries(?:\/|$)/;
const WEBHOOK_SUBSCRIPTION_PATH = /^(?:\/public-api\/v1)?\/webhooks(?:\/|$)/;
const IDENTITY_PATH = /^(?:\/public-api\/v1)?\/me\/?$/;

export function isPublicApiIdentityPath(path: string): boolean {
  return IDENTITY_PATH.test(path);
}
const CERTIFICATE_VERIFY_PATH = /^(?:\/public-api\/v1)?\/certificates\/verify(?:\/|$)/;
const COURSE_CERTIFICATE_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/certificate(?:s|-requests)?(?:\/|$)/;
const COURSE_CONTENT_PATH =
  /^(?:\/public-api\/v1)?\/courses\/[^/]+\/(?:sections|lessons|content|settings|activities)(?:\/|$)/;
const SCORM_PACKAGE_PATH = /^(?:\/public-api\/v1)?\/scorm-packages(?:\/|$)/;
const COURSE_CLONE_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/clone\/?$/;
const COURSE_STRUCTURE_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/structure\/?$/;
const COURSE_PUBLISH_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/(?:publish|unpublish|convert-to-standard)\/?$/;
const COURSE_RELATED_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/related\/?$/;
const COURSE_EXERCISE_PATH = /^(?:\/public-api\/v1)?\/(?:courses\/[^/]+\/exercises|exercise-templates)(?:\/|$)/;
const COURSE_SUBMISSION_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/(?:submissions|marks)(?:\/|$)/;
const COURSE_TEMPLATE_PATH = /^(?:\/public-api\/v1)?(?:\/course-templates|\/courses\/[^/]+\/template)(?:\/|$)/;
const AUDIENCE_PATH = /^(?:\/public-api\/v1)?\/audience(?:\/|$)/;
const TEAM_PATH = /^(?:\/public-api\/v1)?\/team(?:\/|$)/;
const ORGANIZATION_DOMAIN_PATH = /^(?:\/public-api\/v1)?\/organization\/domain(?:\/|$)/;
const ORGANIZATION_PATH = /^(?:\/public-api\/v1)?\/organization(?:\/|$)/;
const ANALYTICS_QUERY_PATH = new RegExp(`^(?:/public-api/v1)?/analytics/${ORG_ANALYTICS_PAGE.slug}/query/?$`);
const ANALYTICS_PATH =
  /^(?:\/public-api\/v1)?(?:\/analytics|\/courses\/[^/]+\/analytics|\/cohorts\/[^/]+\/analytics|\/learning-paths\/[^/]+\/analytics|\/organization\/overview|\/audience\/[^/]+\/analytics)(?:\/|$)/;
const MEDIA_PATH = /^(?:\/public-api\/v1)?\/assets(?:\/|$)/;
const TAG_PATH = /^(?:\/public-api\/v1)?\/tags(?:\/|$)/;
const COURSE_ITEM_PATH = /^(?:\/public-api\/v1)?\/courses\/[^/]+\/?$/;
const COURSE_LIST_PATH = /^(?:\/public-api\/v1)?\/courses\/?$/;
const ENROLLED_PATH = /^(?:\/public-api\/v1)?\/enrolled\/?$/;
const KB_PATH = /^(?:\/public-api\/v1)?\/kb(?:\/|$)/;
const KB_ASK_PATH = /^(?:\/public-api\/v1)?\/kb\/ask\/?$/;

export function getPublicApiRouteScope(method: string, path: string): TOrganizationApiKeyScope | null {
  const isRead = method === 'GET' || method === 'HEAD';

  // The analytics query is a POST body, but it stays a read; it must be mapped before the analytics rule,
  // which only covers GET analytics, so any other analytics POST still falls through to null.
  if (ANALYTICS_QUERY_PATH.test(path) && method === 'POST') {
    return 'analytics:read';
  }

  // The analytics pages of cohorts, learning paths, the organization and the audience sit under paths the family
  // rules below would claim, so they are mapped first.
  if (ANALYTICS_PATH.test(path) && isRead) {
    return 'analytics:read';
  }

  if (COHORT_PATH.test(path)) {
    return isRead ? 'cohort:read' : 'cohort:write';
  }

  if (LEARNING_PATH_PATH.test(path)) {
    return isRead ? 'learning_path:read' : 'learning_path:write';
  }

  if (AUDIENCE_PATH.test(path)) {
    return isRead ? 'audience:read' : 'audience:write';
  }

  if (TEAM_PATH.test(path)) {
    return isRead ? 'team:read' : 'team:write';
  }

  if (ORGANIZATION_DOMAIN_PATH.test(path)) {
    return isRead ? 'organization:read' : 'organization:domain:write';
  }

  if (ORGANIZATION_PATH.test(path)) {
    return isRead ? 'organization:read' : 'organization:write';
  }

  if (COURSE_STUDENT_PATH.test(path)) {
    return 'course:student:write';
  }

  if (COURSE_MEMBER_PATH.test(path)) {
    return method === 'GET' || method === 'HEAD' ? 'course:member:read' : 'course:member:write';
  }

  if (CERTIFICATE_VERIFY_PATH.test(path) && isRead) {
    return 'course:certificate:read';
  }

  if (COURSE_CERTIFICATE_PATH.test(path)) {
    return method === 'GET' || method === 'HEAD' ? 'course:certificate:read' : 'course:certificate:write';
  }

  if (COURSE_CONTENT_PATH.test(path) || COURSE_TEMPLATE_PATH.test(path)) {
    return method === 'GET' || method === 'HEAD' ? 'course:read' : 'course:write';
  }

  if (SCORM_PACKAGE_PATH.test(path)) {
    return isRead ? 'course:read' : 'course:write';
  }

  if (COURSE_CLONE_PATH.test(path)) {
    return isRead ? null : 'course:write';
  }

  if (COURSE_PUBLISH_PATH.test(path)) {
    return method === 'POST' ? 'course:write' : null;
  }

  if (COURSE_STRUCTURE_PATH.test(path)) {
    return isRead ? 'course:read' : null;
  }

  if (COURSE_LIST_PATH.test(path)) {
    return isRead ? 'course:read' : method === 'POST' ? 'course:write' : null;
  }

  if (ENROLLED_PATH.test(path)) {
    return isRead ? 'course:read' : null;
  }

  // The handler limits these keys to a tagIds- or addTagIds-only body; every other course field still needs public_api:*.
  if (COURSE_ITEM_PATH.test(path) && method === 'PUT') {
    return 'course:tag:write';
  }

  if (COURSE_RELATED_PATH.test(path) || COURSE_ITEM_PATH.test(path)) {
    return isRead ? 'course:read' : null;
  }

  if (MEDIA_PATH.test(path)) {
    return 'media:write';
  }

  if (COURSE_EXERCISE_PATH.test(path)) {
    return method === 'GET' || method === 'HEAD' ? 'course:exercise:read' : 'course:exercise:write';
  }

  if (COURSE_SUBMISSION_PATH.test(path)) {
    return method === 'GET' || method === 'HEAD' ? 'course:submission:read' : 'course:submission:write';
  }

  if (TAG_PATH.test(path)) {
    return isRead ? 'course:read' : 'course:tag:write';
  }

  // Ask posts a question but only reads pages, so it stays a read like search.
  if (KB_ASK_PATH.test(path) && method === 'POST') {
    return 'kb:read';
  }

  if (KB_PATH.test(path)) {
    return isRead ? 'kb:read' : 'kb:write';
  }

  if (WEBHOOK_DELIVERY_PATH.test(path)) {
    return isRead ? 'organization:read' : 'organization:write';
  }

  if (WEBHOOK_SUBSCRIPTION_PATH.test(path)) {
    return isRead ? 'webhook:subscription:read' : 'webhook:subscription:write';
  }

  return null;
}

// public_api:* opens every route; a route-level scope opens only the routes mapped above.
export const publicApiScopesMiddleware = async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
  const automationKey = c.get('automationKey');

  if (!automationKey) {
    return c.json({ success: false, error: 'Unauthorized', code: ErrorCodes.UNAUTHORIZED }, 401);
  }

  const oauthClientId = c.get('oauthClientId');
  const isZapierConnection = oauthClientId !== undefined && getConnectedAppKind(oauthClientId) === 'zapier';

  if (isZapierConnection && !isZapierPublicApiRoute(c.req.method, c.req.path)) {
    return c.json(
      {
        success: false,
        error: 'Zapier connections can only call the routes the ClassroomIO Zapier app uses',
        code: ErrorCodes.FORBIDDEN
      },
      403
    );
  }

  if (isPublicApiIdentityPath(c.req.path)) return next();

  const keyScopes = automationKey.scopes ?? [];
  const routeScope = getPublicApiRouteScope(c.req.method, c.req.path);
  const allowed =
    organizationApiKeyHasScopes(keyScopes, ['public_api:*']) ||
    (routeScope !== null && organizationApiKeyHasScopes(keyScopes, [routeScope]));

  if (!allowed) {
    const isOAuthConnection = Boolean(automationKey.oauthConsentId);
    const error = isOAuthConnection
      ? `This connection was not granted the ${routeScope ?? 'required'} permission`
      : 'Automation key is missing required scopes';
    const code = isOAuthConnection ? ErrorCodes.INSUFFICIENT_SCOPE : ErrorCodes.FORBIDDEN;

    return c.json({ success: false, error, code, requiredScope: routeScope }, 403);
  }

  return next();
};

/**
 * For a route that also reaches another scope family than its path maps to, such as a Knowledge Base route that
 * creates a course lesson: the key must hold these scopes too, or `public_api:*`.
 */
export const requirePublicApiScopes =
  (requiredScopes: readonly TOrganizationApiKeyScope[]) =>
  async (c: Context, next: Next): Promise<void | ApiErrorResponse> => {
    const automationKey = c.get('automationKey');
    const keyScopes = automationKey?.scopes ?? [];
    const allowed =
      organizationApiKeyHasScopes(keyScopes, ['public_api:*']) ||
      organizationApiKeyHasScopes(keyScopes, requiredScopes);

    if (!allowed) {
      const missingScope = requiredScopes.find((scope) => !keyScopes.includes(scope)) ?? requiredScopes[0];
      const code = automationKey?.oauthConsentId ? ErrorCodes.INSUFFICIENT_SCOPE : ErrorCodes.FORBIDDEN;

      return c.json(
        { success: false, error: `This key needs the ${missingScope} scope too`, code, requiredScope: missingScope },
        403
      );
    }

    return next();
  };
