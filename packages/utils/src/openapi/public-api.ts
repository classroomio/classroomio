import * as z from 'zod';

import { ORG_ANALYTICS_PAGE } from '../constants/analytics-pages';
import { BLOCK_TYPES } from '../validation/block';
import { lessonBlockResponseData } from '../validation/public-api/course-lesson-block';
import { ZOrganizationApiKeyScope, type TOrganizationApiKeyScope } from '../validation/organization';

export const PUBLIC_API_BASE_URL = 'https://api.classroomio.com/public-api/v1';
export const PUBLIC_API_OPENAPI_URL = 'https://api.cdn.clsrio.com/openapi/public-api/openapi-latest.json';
export const PUBLIC_API_BEARER_SCHEME = 'bearerAuth';
export const PUBLIC_API_OAUTH_SCHEME = 'oauth2';

export const OAUTH_API_SCOPES = ZOrganizationApiKeyScope.options.filter(
  (scope): scope is Exclude<TOrganizationApiKeyScope, 'public_api:*'> => scope !== 'public_api:*'
);

const OAUTH_API_SCOPE_DESCRIPTIONS: Record<Exclude<TOrganizationApiKeyScope, 'public_api:*'>, string> = {
  'course:read':
    "Read course details and structure, and the connecting user's own unfinished courses and learning paths",
  'course:write': 'Create, clone, edit, publish and unpublish courses and their content',
  'course:tag:write': 'Manage course tags',
  'course:exercise:read': 'Read course exercises and questions',
  'course:exercise:write': 'Create and update course exercises and questions',
  'cohort:read': 'Read cohort details and members',
  'cohort:write': 'Create and manage cohorts',
  'learning_path:read': 'Read learning paths, their courses, members, join link and issued certificates',
  'learning_path:write': 'Create and manage learning paths, their courses, members and join link',
  'course:member:read': 'Read course members and progress',
  'course:member:write': 'Manage course members and send course invites by email',
  'course:certificate:read': 'Read course certificates and settings',
  'course:certificate:write': 'Issue and update course certificates',
  'analytics:read': 'Read organization and course analytics',
  'media:write': 'Upload and manage media assets',
  'course:submission:read': 'Read exercise submissions and grades',
  'course:submission:write': 'Submit exercises and grade submissions',
  'course:student:write': 'Update student progress and completion',
  'audience:read': 'Read organization audience members',
  'audience:write': 'Manage organization audience members',
  'team:read': 'Read organization team members',
  'team:write': 'Manage organization team members',
  'organization:read': 'Read organization details',
  'organization:write': 'Update organization settings',
  'organization:domain:write': 'Manage the organization custom domain',
  'webhook:subscription:read': 'Read webhook subscriptions and sample events',
  'webhook:subscription:write': 'Create and delete webhook subscriptions',
  'kb:read':
    'Read Knowledge Base spaces, pages, search results, help center settings, sources and citing lessons, and ask questions answered from those pages',
  'kb:write':
    "Create and edit Knowledge Base spaces and pages, publish and verify pages, update help center settings, sync or disconnect sources, detach synced pages, create a lesson from a page (with course:write) and mark a page's lessons as still right"
};

const HTTP_METHODS = ['get', 'post', 'put', 'patch', 'delete', 'options', 'head'] as const;

export const PUBLIC_API_OPENAPI_DESCRIPTION = `Every endpoint in the ClassroomIO public API, grouped by resource.

New to the API? Start with the [introduction](https://classroomio.com/docs/api), then read [Authentication](https://classroomio.com/docs/api/authentication), [Rate limits](https://classroomio.com/docs/api/rate-limits), [Errors](https://classroomio.com/docs/api/errors), and [Pagination](https://classroomio.com/docs/api/pagination).
`;

type OpenApiDocument = Record<string, unknown>;

function applySecurityToOperations(paths: Record<string, unknown>) {
  for (const pathItem of Object.values(paths)) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue;
    }

    for (const method of HTTP_METHODS) {
      const operation = (pathItem as Record<string, unknown>)[method];

      if (!operation || typeof operation !== 'object') {
        continue;
      }

      // Routes that declare their own security (for example bearer-only
      // operations no OAuth scope can reach) keep it; everything else accepts
      // either an API key or an OAuth token.
      if ((operation as Record<string, unknown>).security !== undefined) {
        continue;
      }

      (operation as Record<string, unknown>).security = [
        { [PUBLIC_API_BEARER_SCHEME]: [] },
        { [PUBLIC_API_OAUTH_SCHEME]: [] }
      ];
    }
  }
}

type JsonSchemaNode = Record<string, unknown>;

const isNullSchema = (schema: unknown): boolean =>
  !!schema &&
  typeof schema === 'object' &&
  (schema as JsonSchemaNode).type === 'null' &&
  Object.keys(schema).length === 1;

const isConstSchema = (schema: unknown): schema is JsonSchemaNode =>
  !!schema &&
  typeof schema === 'object' &&
  'const' in schema &&
  Object.keys(schema).every((key) => key === 'const' || key === 'type');

// Zod writes a nullable field as `anyOf: [X, { type: 'null' }]` and a union of literals as `anyOf` of
// `const` branches; the API reference renders both as "Any of" blocks. OpenAPI 3.1 allows
// `type: [X, 'null']` and `enum` instead, which render as "X | null" and a list of allowed values.
function collapseNullableUnions(value: unknown): void {
  if (!value || typeof value !== 'object') return;

  if (Array.isArray(value)) {
    value.forEach(collapseNullableUnions);
    return;
  }

  const node = value as JsonSchemaNode;
  Object.values(node).forEach(collapseNullableUnions);

  const branches = node.anyOf;
  if (!Array.isArray(branches)) return;

  const literalTypes = new Set(branches.map((branch) => (isConstSchema(branch) ? branch.type : undefined)));
  const [literalType] = literalTypes;
  if (branches.every(isConstSchema) && literalTypes.size === 1 && typeof literalType === 'string') {
    delete node.anyOf;
    Object.assign(node, { type: literalType, enum: branches.map((branch) => (branch as JsonSchemaNode).const) });
    return;
  }

  if (branches.length !== 2 || !branches.some(isNullSchema)) return;

  const valueBranch = branches.find((branch) => !isNullSchema(branch)) as JsonSchemaNode | undefined;
  if (!valueBranch || typeof valueBranch.type !== 'string') return;

  delete node.anyOf;
  const merged: JsonSchemaNode = { ...valueBranch, ...node, type: [valueBranch.type, 'null'] };
  if (Array.isArray(valueBranch.enum)) merged.enum = [...valueBranch.enum, null];

  Object.assign(node, merged);
}

function toJsonSchema(schema: z.ZodType): JsonSchemaNode {
  const { $schema: _dialect, ...jsonSchema } = z.toJSONSchema(schema, { io: 'output', unrepresentable: 'any' });

  return jsonSchema;
}

function canonicalJson(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonicalJson).join(',')}]`;
  if (!value || typeof value !== 'object') return JSON.stringify(value) ?? 'null';

  const entries = Object.entries(value as JsonSchemaNode).sort(([left], [right]) => left.localeCompare(right));

  return `{${entries.map(([key, child]) => `${JSON.stringify(key)}:${canonicalJson(child)}`).join(',')}}`;
}

function blockDataComponentName(type: string): string {
  return type
    .split('_')
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
}

const LESSON_BLOCK_DATA_COMPONENTS: Record<string, JsonSchemaNode> = Object.fromEntries(
  BLOCK_TYPES.map((type) => [
    `LessonBlock${blockDataComponentName(type)}Data`,
    toJsonSchema(lessonBlockResponseData[type])
  ])
);

// A block's `data` holds the content of its type, so every block in a response would otherwise repeat its own fields.
// Each type's data schema moves to components once and the block points at it, which the reference renders as a
// named variant per type instead of eleven anonymous object branches.
function hoistLessonBlockDataSchemas(value: unknown, refsByShape: Map<string, string>): unknown {
  if (Array.isArray(value)) return value.map((child) => hoistLessonBlockDataSchemas(child, refsByShape));
  if (!value || typeof value !== 'object') return value;

  const name = refsByShape.get(canonicalJson(value));
  if (name) return { $ref: `#/components/schemas/${name}` };

  const node = Object.fromEntries(
    Object.entries(value as JsonSchemaNode).map(([key, child]) => [
      key,
      hoistLessonBlockDataSchemas(child, refsByShape)
    ])
  ) as JsonSchemaNode;

  if (Array.isArray(node.anyOf) && node.anyOf.every((branch) => typeof (branch as JsonSchemaNode).$ref === 'string')) {
    node.oneOf = node.anyOf;
    delete node.anyOf;
  }

  return node;
}

function lessonBlockDataRefs(): Map<string, string> {
  return new Map(Object.entries(LESSON_BLOCK_DATA_COMPONENTS).map(([name, schema]) => [canonicalJson(schema), name]));
}

// hono-openapi sets `description` per operation but never `summary`. Scalar's
// endpoint list prefers `summary` and falls back to the raw path when it's
// missing — since every path here starts with `/public-api/v1/...`, every
// entry in the reference's sidebar rendered as a near-duplicate route string.
// Keyed by "METHOD /path" (the exact template, including `{param}` braces).
export const OPERATION_SUMMARIES: Record<string, string> = {
  'POST /public-api/v1/courses/{courseId}/activities': 'Add a SCORM activity',
  'GET /public-api/v1/courses/{courseId}/activities/{activityId}': 'Get an activity',
  'PUT /public-api/v1/courses/{courseId}/activities/{activityId}': 'Update an activity',
  'DELETE /public-api/v1/courses/{courseId}/activities/{activityId}': 'Delete an activity',
  'PUT /public-api/v1/courses/{courseId}/activities/{activityId}/settings': 'Update activity settings',
  'PUT /public-api/v1/courses/{courseId}/activities/{activityId}/package': 'Attach a package to an activity',
  'DELETE /public-api/v1/courses/{courseId}/activities/{activityId}/package': "Detach an activity's package",
  'GET /public-api/v1/courses/{courseId}/activities/{activityId}/results': 'List activity results',
  'GET /public-api/v1/courses/{courseId}/activities/{activityId}/results/export': 'Export activity results as CSV',
  'GET /public-api/v1/courses/{courseId}/activities/{activityId}/results/{profileId}': "Get a student's attempts",
  'POST /public-api/v1/courses/{courseId}/activities/{activityId}/results/{profileId}/reset':
    "Reset a student's activity progress",
  'POST /public-api/v1/courses/{courseId}/convert-to-standard': 'Convert a course to standard',
  'GET /public-api/v1/scorm-packages': 'List SCORM packages',
  'POST /public-api/v1/scorm-packages': 'Upload a SCORM package',
  'POST /public-api/v1/scorm-packages/courses': 'Create courses from packages',
  'POST /public-api/v1/scorm-packages/{assetId}/versions': 'Upload a new package version',
  'POST /public-api/v1/scorm-packages/{assetId}/versions/{versionId}/process': 'Process a package version',
  'POST /public-api/v1/scorm-packages/{assetId}/versions/{versionId}/current': 'Make a package version current',
  'GET /public-api/v1/scorm-packages/{assetId}/download': 'Get a package download link',
  'GET /public-api/v1/scorm-packages/{assetId}': 'Get a SCORM package',
  'GET /public-api/v1/me': 'Get the current connection',
  'POST /public-api/v1/webhooks/subscriptions': 'Create a webhook subscription',
  'DELETE /public-api/v1/webhooks/subscriptions/{subscriptionId}': 'Delete a webhook subscription',
  'GET /public-api/v1/webhooks/samples': 'List sample events',
  'GET /public-api/v1/webhooks/deliveries': 'List webhook deliveries',
  'GET /public-api/v1/webhooks/deliveries/{deliveryId}': 'Get a webhook delivery',
  'POST /public-api/v1/webhooks/deliveries/{deliveryId}/redeliver': 'Redeliver a webhook event',
  'POST /public-api/v1/courses/{courseId}/enrollments': 'Enroll a student by email',
  'GET /public-api/v1/audience': 'List audience members',
  'POST /public-api/v1/audience': 'Invite audience members',
  'POST /public-api/v1/audience/assign-courses': 'Assign members to courses',
  'POST /public-api/v1/audience/bulk-status': 'Change student status in bulk',
  'GET /public-api/v1/audience/{memberId}': 'Get an audience member',
  'PUT /public-api/v1/audience/{memberId}': 'Update an audience member',
  'DELETE /public-api/v1/audience/{memberId}': 'Remove an audience member',
  'GET /public-api/v1/team': 'List team members',
  'GET /public-api/v1/team/{memberId}': 'Get a team member',
  'PUT /public-api/v1/team/{memberId}': 'Update a team member',
  'DELETE /public-api/v1/team/{memberId}': 'Remove a team member',
  'POST /public-api/v1/team/invites': 'Invite team members',
  'GET /public-api/v1/team/invite-link': 'Get the team invite link',
  'POST /public-api/v1/team/invite-link': 'Create the team invite link',
  'PATCH /public-api/v1/team/invite-link': 'Turn the team invite link off or on',
  'GET /public-api/v1/organization': 'Get the organization',
  'PATCH /public-api/v1/organization': 'Update the organization',
  'GET /public-api/v1/organization/customization': 'Get the LMS customization',
  'PATCH /public-api/v1/organization/customization': 'Update the LMS customization',
  'GET /public-api/v1/organization/email-notifications': 'Get email notification preferences',
  'PATCH /public-api/v1/organization/email-notifications': 'Update email notification preferences',
  'GET /public-api/v1/organization/transcription': 'Get transcription settings and minutes',
  'PATCH /public-api/v1/organization/transcription': 'Turn transcription on or off',
  'GET /public-api/v1/organization/email-templates': 'List student email templates',
  'GET /public-api/v1/organization/email-templates/{emailId}/{locale}': 'Get a student email template',
  'PUT /public-api/v1/organization/email-templates/{emailId}/{locale}': 'Save a student email template',
  'DELETE /public-api/v1/organization/email-templates/{emailId}/{locale}': 'Reset a student email template',
  'POST /public-api/v1/organization/email-templates/{emailId}/{locale}/test': 'Send a test student email',
  'PUT /public-api/v1/organization/landing-page/featured-courses': 'Set featured courses',
  'PUT /public-api/v1/organization/landing-page/featured-learning-paths': 'Set featured learning paths',
  'PUT /public-api/v1/organization/landing-page/hero-video': 'Set landing page hero video',
  'PUT /public-api/v1/organization/landing-page/help-site-link': 'Set landing page help site link',
  'GET /public-api/v1/organization/domain': 'Get domain settings',
  'PATCH /public-api/v1/organization/domain': 'Update subdomain or favicon',
  'PUT /public-api/v1/organization/domain/custom': 'Connect a custom domain',
  'POST /public-api/v1/organization/domain/custom/refresh': 'Refresh custom domain status',
  'DELETE /public-api/v1/organization/domain/custom': 'Remove the custom domain',
  'GET /public-api/v1/organization/academies': 'List organizations in the account',
  'POST /public-api/v1/organization/academies': 'Create an organization',
  'DELETE /public-api/v1/organization/academies/{academyId}': 'Delete an organization',
  'GET /public-api/v1/courses': 'List courses',
  'POST /public-api/v1/courses': 'Create a course',
  'GET /public-api/v1/courses/{courseId}': 'Get a course',
  'PUT /public-api/v1/courses/{courseId}': 'Update a course',
  'DELETE /public-api/v1/courses/{courseId}': 'Delete a course',
  'POST /public-api/v1/courses/{courseId}/publish': 'Publish a course',
  'POST /public-api/v1/courses/{courseId}/unpublish': 'Unpublish a course',
  'POST /public-api/v1/courses/{courseId}/clone': 'Clone a course',
  'GET /public-api/v1/courses/{courseId}/related': 'List related courses',
  'GET /public-api/v1/courses/{courseId}/students': 'List course students',
  'GET /public-api/v1/courses/{courseId}/export': 'Export course structure',
  'GET /public-api/v1/courses/{courseId}/settings': 'Get course settings',
  'PATCH /public-api/v1/courses/{courseId}/settings': 'Update course settings',
  'GET /public-api/v1/courses/{courseId}/structure': 'Get course structure',
  'PUT /public-api/v1/courses/{courseId}/structure': 'Sync course structure',
  'GET /public-api/v1/courses/{courseId}/certificate': 'Get course certificate settings',
  'PATCH /public-api/v1/courses/{courseId}/certificate': 'Update course certificate settings',
  'GET /public-api/v1/courses/{courseId}/certificates': 'List issued course certificates',
  'GET /public-api/v1/courses/{courseId}/certificate-requests': 'List course certificate requests',
  'GET /public-api/v1/courses/{courseId}/certificates/{memberId}/download': 'Download an issued course certificate',
  'GET /public-api/v1/courses/{courseId}/certificates/{certificateId}': 'Get certificate details',
  'POST /public-api/v1/courses/{courseId}/certificates/{certificateId}/revoke': 'Revoke a certificate',
  'POST /public-api/v1/courses/{courseId}/certificates/{certificateId}/reinstate': 'Reinstate a certificate',
  'PUT /public-api/v1/courses/{courseId}/certificates/{certificateId}/metadata': 'Update certificate metadata',
  'GET /public-api/v1/certificates/verify/{code}': 'Verify a certificate by code',
  'GET /public-api/v1/courses/{courseId}/sections': 'List course sections',
  'POST /public-api/v1/courses/{courseId}/sections': 'Create a course section',
  'PUT /public-api/v1/courses/{courseId}/sections/{sectionId}': 'Update a course section',
  'DELETE /public-api/v1/courses/{courseId}/sections/{sectionId}': 'Delete a course section',
  'GET /public-api/v1/courses/{courseId}/lessons': 'List course lessons',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}': 'Get a course lesson',
  'DELETE /public-api/v1/courses/{courseId}/lessons/{lessonId}': 'Delete a course lesson',
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/notify-session-update':
    'Notify students of a session update',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks': 'List lesson blocks',
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks': 'Add a lesson block',
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/attach': 'Reuse a lesson block',
  'PATCH /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/placements/{placementId}':
    'Update a lesson block placement',
  'PUT /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/placements/{placementId}/move':
    'Move a lesson block',
  'DELETE /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/placements/{placementId}':
    'Remove a lesson block from a lesson',
  'PATCH /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/{blockId}': 'Update a lesson block',
  'PUT /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/{blockId}/locale/{locale}':
    'Save a lesson block translation',
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/{blockId}/duplicate': 'Duplicate a lesson block',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}/blocks/{blockId}/html': 'Get an HTML block page',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}/translations': 'List lesson translations',
  'PUT /public-api/v1/courses/{courseId}/lessons/{lessonId}/translations/{locale}': 'Save a lesson translation',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}/history': 'List lesson version history',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}/comments': 'List lesson comments',
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/comments': 'Post a lesson comment',
  'PUT /public-api/v1/courses/{courseId}/lessons/{lessonId}/comments/{commentId}': 'Edit a lesson comment',
  'DELETE /public-api/v1/courses/{courseId}/lessons/{lessonId}/comments/{commentId}': 'Delete a lesson comment',
  'PUT /public-api/v1/courses/{courseId}/content/reorder': 'Reorder course content',
  'PATCH /public-api/v1/courses/{courseId}/content': 'Release or hold back course content',
  'DELETE /public-api/v1/courses/{courseId}/content': 'Delete course content',
  'GET /public-api/v1/courses/{courseId}/exercises': 'List course exercises',
  'POST /public-api/v1/courses/{courseId}/exercises': 'Create a course exercise',
  'GET /public-api/v1/courses/{courseId}/exercises/{exerciseId}': 'Get a course exercise',
  'PUT /public-api/v1/courses/{courseId}/exercises/{exerciseId}': 'Update a course exercise',
  'DELETE /public-api/v1/courses/{courseId}/exercises/{exerciseId}': 'Delete a course exercise',
  'POST /public-api/v1/courses/{courseId}/exercises/{exerciseId}/questions': 'Add an exercise question',
  'PATCH /public-api/v1/courses/{courseId}/exercises/{exerciseId}/questions/{questionId}':
    'Update an exercise question',
  'DELETE /public-api/v1/courses/{courseId}/exercises/{exerciseId}/questions/{questionId}':
    'Delete an exercise question',
  'POST /public-api/v1/courses/{courseId}/exercises/{exerciseId}/sections': 'Add an exercise section',
  'PATCH /public-api/v1/courses/{courseId}/exercises/{exerciseId}/sections/{sectionId}': 'Update an exercise section',
  'DELETE /public-api/v1/courses/{courseId}/exercises/{exerciseId}/sections/{sectionId}': 'Delete an exercise section',
  'POST /public-api/v1/courses/{courseId}/exercises/{exerciseId}/notify': 'Notify course members about an exercise',
  'GET /public-api/v1/courses/{courseId}/exercises/{exerciseId}/notify/{jobId}': 'Get an exercise notification status',
  'GET /public-api/v1/exercise-templates': 'List exercise templates',
  'GET /public-api/v1/exercise-templates/{templateId}': 'Get an exercise template',
  'GET /public-api/v1/course-templates': 'List course templates',
  'GET /public-api/v1/course-templates/{templateId}': 'Get a course template',
  'POST /public-api/v1/course-templates/{templateId}/courses': 'Create a course from a template',
  'PUT /public-api/v1/course-templates/{templateId}/sharing': 'Share a template with the account',
  'POST /public-api/v1/course-templates/{templateId}/push-updates': 'Push template updates to its copies',
  'POST /public-api/v1/courses/{courseId}/template': 'Save a course as a template',
  'GET /public-api/v1/courses/{courseId}/submissions': 'List course submissions',
  'GET /public-api/v1/courses/{courseId}/submissions/{submissionId}': 'Get a submission',
  'PUT /public-api/v1/courses/{courseId}/submissions/{submissionId}/grades': 'Grade a submission',
  'PATCH /public-api/v1/courses/{courseId}/submissions/{submissionId}': 'Update a submission',
  'DELETE /public-api/v1/courses/{courseId}/submissions/{submissionId}': 'Delete a submission',
  'PUT /public-api/v1/courses/{courseId}/members/{memberId}/lessons/{lessonId}/completion':
    'Set lesson completion for a student',
  'POST /public-api/v1/courses/{courseId}/members/{memberId}/exercises/{exerciseId}/submissions':
    'Submit an exercise for a student',
  'GET /public-api/v1/courses/{courseId}/marks': 'Get course marks',
  'GET /public-api/v1/courses/{courseId}/members': 'List course members',
  'POST /public-api/v1/courses/{courseId}/members': 'Add a course member',
  'GET /public-api/v1/courses/{courseId}/members/{memberId}': 'Get a course member',
  'PUT /public-api/v1/courses/{courseId}/members/{memberId}': 'Update a course member',
  'DELETE /public-api/v1/courses/{courseId}/members/{memberId}': 'Remove a course member',
  'POST /public-api/v1/courses/{courseId}/members/{memberId}/reset-progress': 'Reset member progress',
  'GET /public-api/v1/courses/{courseId}/members/{memberId}/analytics': 'Get member analytics',
  'GET /public-api/v1/courses/{courseId}/invites': 'List invites',
  'POST /public-api/v1/courses/{courseId}/invites': 'Create an invite',
  'POST /public-api/v1/courses/{courseId}/invites/{inviteId}/revoke': 'Revoke an invite',
  'POST /public-api/v1/courses/{courseId}/lessons': 'Create a course lesson',
  'PUT /public-api/v1/courses/{courseId}/lessons/{lessonId}': 'Update a course lesson',
  'GET /public-api/v1/assets': 'List library assets',
  'POST /public-api/v1/assets': 'Reserve an asset upload',
  'GET /public-api/v1/assets/{assetId}': 'Get a library asset',
  'PATCH /public-api/v1/assets/{assetId}': 'Update a library asset',
  'DELETE /public-api/v1/assets/{assetId}': 'Delete a library asset',
  'POST /public-api/v1/assets/{assetId}/complete': 'Complete a video upload',
  'POST /public-api/v1/assets/import': 'Import a video from a link',
  'POST /public-api/v1/assets/images': 'Reserve an image upload',
  'POST /public-api/v1/assets/documents': 'Reserve a document upload',
  'GET /public-api/v1/assets/{assetId}/thumbnails': 'Get video thumbnails',
  'POST /public-api/v1/assets/{assetId}/thumbnails/regenerate': 'Regenerate video thumbnails',
  'POST /public-api/v1/assets/{assetId}/transcribe': 'Transcribe a video',
  'PUT /public-api/v1/assets/{assetId}/thumbnail': 'Set the video thumbnail',
  'GET /public-api/v1/cohorts': 'List cohorts',
  'POST /public-api/v1/cohorts': 'Create a cohort',
  'GET /public-api/v1/cohorts/{cohortId}': 'Get a cohort',
  'PUT /public-api/v1/cohorts/{cohortId}': 'Update a cohort',
  'DELETE /public-api/v1/cohorts/{cohortId}': 'Delete a cohort',
  'GET /public-api/v1/cohorts/{cohortId}/members': 'List cohort members',
  'POST /public-api/v1/cohorts/{cohortId}/members': 'Add cohort members',
  'PUT /public-api/v1/cohorts/{cohortId}/members/{memberId}': 'Update a cohort member',
  'DELETE /public-api/v1/cohorts/{cohortId}/members/{memberId}': 'Remove a cohort member',
  'GET /public-api/v1/cohorts/{cohortId}/courses': 'List cohort courses',
  'POST /public-api/v1/cohorts/{cohortId}/courses': 'Add a course to a cohort',
  'DELETE /public-api/v1/cohorts/{cohortId}/courses/{courseId}': 'Remove a course from a cohort',
  'GET /public-api/v1/cohorts/{cohortId}/newsfeed': 'List cohort newsfeed',
  'POST /public-api/v1/cohorts/{cohortId}/newsfeed': 'Create a cohort newsfeed post',
  'PUT /public-api/v1/cohorts/{cohortId}/newsfeed/{feedId}': 'Update a cohort newsfeed post',
  'PUT /public-api/v1/cohorts/{cohortId}/newsfeed/{feedId}/react': 'Set your reaction on a cohort newsfeed post',
  'DELETE /public-api/v1/cohorts/{cohortId}/newsfeed/{feedId}': 'Delete a cohort newsfeed post',
  'GET /public-api/v1/cohorts/{cohortId}/newsfeed/{feedId}/comments': 'List comments on a cohort newsfeed post',
  'POST /public-api/v1/cohorts/{cohortId}/newsfeed/{feedId}/comment': 'Add a comment to a cohort newsfeed post',
  'DELETE /public-api/v1/cohorts/{cohortId}/newsfeed/{feedId}/comment/{commentId}':
    'Delete a comment from a cohort newsfeed post',
  'GET /public-api/v1/cohorts/{cohortId}/goals': 'List cohort goals',
  'POST /public-api/v1/cohorts/{cohortId}/goals': 'Create a cohort goal',
  'GET /public-api/v1/cohorts/{cohortId}/goals/{goalId}': 'Get a cohort goal',
  'PUT /public-api/v1/cohorts/{cohortId}/goals/{goalId}': 'Update a cohort goal',
  'DELETE /public-api/v1/cohorts/{cohortId}/goals/{goalId}': 'Delete a cohort goal',
  'POST /public-api/v1/cohorts/{cohortId}/goals/{goalId}/archive': 'Archive a cohort goal',
  'POST /public-api/v1/cohorts/{cohortId}/goals/{goalId}/evaluate': 'Re-evaluate a cohort goal',
  'POST /public-api/v1/cohorts/{cohortId}/goals/evaluate-all': 'Re-evaluate all cohort goals',
  'POST /public-api/v1/cohorts/{cohortId}/goals/remind-overdue': 'Send overdue goal reminders now',
  'GET /public-api/v1/cohorts/goals/overview': 'Get the organization goals overview',
  'GET /public-api/v1/cohorts/my/goals': 'List your cohort goal assignments',
  'GET /public-api/v1/cohorts/enrolled': 'List cohorts you are enrolled in',
  'POST /public-api/v1/cohorts/{cohortId}/invite': 'Invite students to a cohort by email',
  'POST /public-api/v1/cohorts/{cohortId}/invite/revoke': 'Remove a cohort from a pending invitation',
  'POST /public-api/v1/cohorts/{cohortId}/invite/assign': 'Assign existing students to a cohort',
  'GET /public-api/v1/cohorts/{cohortId}/invite-link': 'Get the cohort join link',
  'POST /public-api/v1/cohorts/{cohortId}/invite-link': 'Create the cohort join link',
  'PATCH /public-api/v1/cohorts/{cohortId}/invite-link': 'Disable or re-enable the cohort join link',
  [`GET /public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}`]: `Get the ${ORG_ANALYTICS_PAGE.label} dashboard for the organization`,
  [`GET /public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/students`]: `List students on the ${ORG_ANALYTICS_PAGE.label} page`,
  [`GET /public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/catalog`]: `List ${ORG_ANALYTICS_PAGE.label} sources, metrics and filters`,
  [`POST /public-api/v1/analytics/${ORG_ANALYTICS_PAGE.slug}/query`]: `Query ${ORG_ANALYTICS_PAGE.label} analytics`,
  'GET /public-api/v1/courses/{courseId}/analytics': "Get a course's analytics",
  'GET /public-api/v1/courses/{courseId}/analytics/students': "List a course's students with analytics",
  'GET /public-api/v1/cohorts/{cohortId}/analytics': "Get a cohort's analytics",
  'GET /public-api/v1/cohorts/{cohortId}/analytics/students': "List a cohort's students with analytics",
  'GET /public-api/v1/analytics/marketing': 'Get marketing analytics',
  'GET /public-api/v1/analytics/marketing/courses/{courseId}': "Get a course's marketing funnel",
  'GET /public-api/v1/analytics/compliance': 'Get compliance analytics',
  'GET /public-api/v1/analytics/compliance/students': 'List compliance status per student',
  'GET /public-api/v1/organization/overview': 'Get the organization overview',
  'GET /public-api/v1/audience/{profileId}/analytics': "Get a student's analytics",
  'GET /public-api/v1/tags': 'List tag groups and tags',
  'POST /public-api/v1/tags': 'Create a tag',
  'PUT /public-api/v1/tags/{tagId}': 'Update a tag',
  'POST /public-api/v1/tags/groups': 'Create a tag group',
  'PUT /public-api/v1/tags/groups/{groupId}': 'Update a tag group',
  'GET /public-api/v1/learning-paths': 'List learning paths',
  'POST /public-api/v1/learning-paths': 'Create a learning path',
  'GET /public-api/v1/learning-paths/{pathId}': 'Get a learning path',
  'PATCH /public-api/v1/learning-paths/{pathId}': 'Update a learning path',
  'DELETE /public-api/v1/learning-paths/{pathId}': 'Delete a learning path',
  'POST /public-api/v1/learning-paths/{pathId}/courses': 'Add courses to a learning path',
  'PUT /public-api/v1/learning-paths/{pathId}/courses/order': 'Reorder learning path courses',
  'DELETE /public-api/v1/learning-paths/{pathId}/courses/{courseId}': 'Remove a course from a learning path',
  'GET /public-api/v1/learning-paths/{pathId}/available-courses': 'List courses available to a learning path',
  'GET /public-api/v1/learning-paths/{pathId}/members': 'List learning path members',
  'POST /public-api/v1/learning-paths/{pathId}/members': 'Add learning path members',
  'GET /public-api/v1/learning-paths/{pathId}/bulk-enrollment/{jobId}': 'Get a queued member add status',
  'GET /public-api/v1/learning-paths/{pathId}/members/{memberId}': 'Get a learning path member',
  'PATCH /public-api/v1/learning-paths/{pathId}/members/{memberId}': "Change a learning path member's role",
  'DELETE /public-api/v1/learning-paths/{pathId}/members/{memberId}': 'Remove a learning path member',
  'GET /public-api/v1/learning-paths/{pathId}/invite-link': 'Get the learning path join link',
  'POST /public-api/v1/learning-paths/{pathId}/invite-link': 'Create the learning path join link',
  'PATCH /public-api/v1/learning-paths/{pathId}/invite-link': 'Disable or re-enable the learning path join link',
  'GET /public-api/v1/learning-paths/{pathId}/analytics': "Get a learning path's analytics",
  'GET /public-api/v1/learning-paths/{pathId}/certificates': 'List issued learning path certificates',
  'GET /public-api/v1/learning-paths/{pathId}/certificates/{memberId}/download': "Download a member's path certificate",
  'GET /public-api/v1/enrolled': "List the key creator's unfinished courses and learning paths",
  'GET /public-api/v1/kb/spaces': 'List Knowledge Base spaces',
  'POST /public-api/v1/kb/spaces': 'Create a space',
  'PUT /public-api/v1/kb/spaces/order': 'Reorder spaces',
  'GET /public-api/v1/kb/spaces/{spaceId}': 'Get a space',
  'PATCH /public-api/v1/kb/spaces/{spaceId}': 'Update a space',
  'GET /public-api/v1/kb/pages': 'List Knowledge Base pages',
  'POST /public-api/v1/kb/pages': 'Create a page',
  'GET /public-api/v1/kb/pages/{pageId}': 'Get a page with its blocks',
  'PATCH /public-api/v1/kb/pages/{pageId}': 'Update a page',
  'DELETE /public-api/v1/kb/pages/{pageId}': 'Move a page to the trash',
  'POST /public-api/v1/kb/pages/{pageId}/restore': 'Restore a page from the trash',
  'POST /public-api/v1/kb/pages/{pageId}/publish': 'Publish a page',
  'POST /public-api/v1/kb/pages/{pageId}/unpublish': 'Move a page back to draft',
  'PUT /public-api/v1/kb/pages/{pageId}/verification': 'Verify a page',
  'DELETE /public-api/v1/kb/pages/{pageId}/verification': "Remove a page's verification",
  'PUT /public-api/v1/kb/pages/{pageId}/owner': "Change a page's owner",
  'GET /public-api/v1/kb/search': 'Search Knowledge Base pages',
  'POST /public-api/v1/kb/ask': 'Ask the Knowledge Base',
  'GET /public-api/v1/kb/site-settings': 'Get help center settings',
  'PATCH /public-api/v1/kb/site-settings': 'Update help center settings',
  'DELETE /public-api/v1/kb/pages/{pageId}/source': 'Detach a page from its source',
  'GET /public-api/v1/kb/sources': 'List Knowledge Base sources',
  'GET /public-api/v1/kb/sources/{sourceId}': 'Get a Knowledge Base source',
  'POST /public-api/v1/kb/sources/{sourceId}/sync': 'Sync a source now',
  'DELETE /public-api/v1/kb/sources/{sourceId}': 'Disconnect a source',
  'GET /public-api/v1/kb/pages/{pageId}/lessons': 'List lessons that cite a page',
  'POST /public-api/v1/kb/pages/{pageId}/lessons': 'Create a lesson from a page',
  'POST /public-api/v1/kb/pages/{pageId}/lessons/confirm': 'Mark lessons as still right',
  'GET /public-api/v1/courses/{courseId}/lessons/{lessonId}/kb-citations': "List a lesson's cited pages",
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/kb-citations': 'Cite a page in a lesson',
  'PATCH /public-api/v1/courses/{courseId}/lessons/{lessonId}/kb-citations/{citationId}': 'Update a citation',
  'DELETE /public-api/v1/courses/{courseId}/lessons/{lessonId}/kb-citations/{citationId}': 'Remove a citation',
  'POST /public-api/v1/courses/{courseId}/lessons/{lessonId}/kb-citations/{citationId}/reviewed':
    'Mark a cited lesson as reviewed'
};

const OPERATION_TAGS = [
  { name: 'Organization', description: "Read and update your organization's name, logo and theme." },
  { name: 'Connection', description: 'Check which organization, connection and admin a credential acts for.' },
  {
    name: 'Webhook Subscriptions',
    description: 'Let a connected app subscribe to events and receive them as they happen.'
  },
  {
    name: 'Webhook Deliveries',
    description: "Inspect the delivery log of your organization's webhook endpoints and redeliver events."
  },
  { name: 'Audience', description: 'Manage people in your organization.' },
  { name: 'Team', description: 'Manage the admins and tutors of your organization.' },
  {
    name: 'Organization Email Templates',
    description: 'Read, customize, translate and reset the emails your organization sends to students.'
  },
  { name: 'Organization Landing Page', description: "Manage your organization's public landing page." },
  {
    name: 'Tags',
    description: 'Create tag groups and tags. Set them on a course with tagIds or addTagIds on the course update.'
  },
  {
    name: 'Organization Academies',
    description:
      "List, create and delete the organizations of the account. Only the primary organization's key may call these, and the key creator must be an admin of it."
  },
  {
    name: 'Organization Domain',
    description: 'Manage where your site is served: its subdomain, favicon and custom domain.'
  },
  {
    name: 'Organization Customization',
    description: 'Turn LMS features on or off for students, and set the dashboard banner and login background.'
  },
  {
    name: 'Organization Email Notifications',
    description:
      'Turn notification emails on or off for the API key creator, and the organization defaults that apply to everyone.'
  },
  {
    name: 'Organization Transcription',
    description: 'Turn video transcription on or off, and read the transcription minutes the account has left.'
  },
  { name: 'Courses', description: 'Create, update, delete, and clone courses.' },
  { name: 'Course Structure', description: 'Export, read, and sync a course structure snapshot.' },
  {
    name: 'Course Settings',
    description: 'Read and change how students move through a course, enroll, export lessons and comment.'
  },
  { name: 'Course Members', description: 'Manage the people in a course and their progress.' },
  { name: 'Course Invites', description: 'Invite people to a course.' },
  { name: 'Course Sections', description: 'Add, rename, move and delete course sections.' },
  {
    name: 'Course Lessons',
    description:
      'List, create, read, update and delete lessons. The note, videos, slides and documents fields are deprecated: use Lesson Blocks. Block data is documented in [Lesson block types](https://classroomio.com/docs/api/block-types).'
  },
  {
    name: 'Course Activities',
    description:
      'Add SCORM activities to a course, attach packages, set completion rules, and read or reset learner results. The learner player is interactive and stays in the app.'
  },
  {
    name: 'Lesson Blocks',
    description:
      "Read and edit a lesson's content blocks of every type: add, reorder, reuse, copy and remove them. See [Lesson block types](https://classroomio.com/docs/api/block-types) for the `data` each type holds."
  },
  {
    name: 'Lesson Translations',
    description: "Read and save a lesson's content per language, and its version history."
  },
  { name: 'Lesson Comments', description: 'Read, post, edit and delete comments on a lesson.' },
  { name: 'Course Content', description: 'Reorder, release and delete lessons and exercises in bulk.' },
  { name: 'Course Exercises', description: 'Create and manage course exercises.' },
  { name: 'Exercise Questions', description: 'Manage the questions of a course exercise.' },
  { name: 'Exercise Sections', description: 'Manage the sections of a course exercise.' },
  { name: 'Exercise Templates', description: 'Browse built-in exercise templates.' },
  { name: 'Course Submissions', description: 'Review and grade exercise submissions and read the course gradebook.' },
  {
    name: 'Course Certificates',
    description: 'Configure course certificates, list who earned them and who asked for one.'
  },
  {
    name: 'Course Templates',
    description:
      'Browse course templates, create courses from them, and save courses as templates. Converting a course into a template in place and pulling template updates are dashboard-only for now.'
  },
  {
    name: 'SCORM Packages',
    description:
      'Upload SCORM ZIPs to the library, process and version them, restore an older version, and create single-activity courses from packages.'
  },
  {
    name: 'Public API Assets',
    description: 'Reserve uploads for videos and images used in lessons, exercises, courses and the organization.'
  },
  { name: 'Cohorts', description: 'Create and manage cohorts.' },
  { name: 'Cohort Members', description: 'Manage the people in a cohort.' },
  { name: 'Cohort Courses', description: 'Link and unlink courses on a cohort.' },
  { name: 'Cohort Invites', description: 'Invite people to a cohort.' },
  { name: 'Cohort Newsfeed', description: 'Post, react, and moderate a cohort newsfeed.' },
  { name: 'Cohort Newsfeed Comments', description: 'Manage comments on cohort newsfeed posts.' },
  { name: 'Cohort Goals', description: 'Create and manage cohort goals.' },
  {
    name: ORG_ANALYTICS_PAGE.label,
    description: `The numbers on the organization's ${ORG_ANALYTICS_PAGE.label} page and on each course's, cohort's and learning path's Analytics page.`
  },
  {
    name: 'Marketing',
    description:
      "The numbers on the organization's Marketing page: traffic, countries, funnel, course types and top courses."
  },
  { name: 'Compliance', description: "The numbers on the organization's Compliance page." },
  {
    name: 'Learning Paths',
    description:
      "Create, update, publish and delete learning paths. Certificate previews, self-enrollment and a learner's own certificate download stay in the app."
  },
  { name: 'Learning Path Courses', description: 'Add, reorder and remove the courses in a learning path.' },
  {
    name: 'Learning Path Members',
    description:
      'Enroll or invite students, enroll tutors by profile id, inspect, re-role and remove the members of a learning path.'
  },
  { name: 'Learning Path Invites', description: "Manage a learning path's shareable student join link." },
  {
    name: 'Learning Path Certificates',
    description: 'List the certificates a learning path issued and download them for a member.'
  },
  {
    name: 'Knowledge Base Pages',
    description:
      'List, read, create, edit, publish, verify, hand over, trash, restore and detach Knowledge Base pages. Editing single blocks, comments, tags, sharing, templates and version history stay in the app.'
  },
  {
    name: 'Knowledge Base Spaces',
    description: 'List, create, rename and reorder Knowledge Base spaces, and choose who can read each one.'
  },
  {
    name: 'Knowledge Base Search',
    description:
      'Full-text search over the Knowledge Base pages the caller can read, and Ask: an AI answer from those pages with citations.'
  },
  { name: 'Knowledge Base Help Center', description: 'Read and change how the public help center looks.' },
  {
    name: 'Knowledge Base Sources',
    description:
      'List the Notion and Confluence connections that sync pages into the Knowledge Base, sync one now or disconnect it. Connecting an account and choosing what to import stay in the app.'
  },
  {
    name: 'Knowledge Base Citations',
    description:
      'Lessons written from Knowledge Base pages: list the lessons a page is used in, create a lesson from a page, cite or uncite a page in a lesson, and clear drift after a page changes.'
  },
  {
    name: 'Enrolled',
    description:
      "Read the API key creator's own unfinished courses and learning paths, the list on their My Learning page."
  }
];

function applySummariesToOperations(paths: Record<string, unknown>) {
  for (const [path, pathItem] of Object.entries(paths)) {
    if (!pathItem || typeof pathItem !== 'object') {
      continue;
    }

    for (const method of HTTP_METHODS) {
      const operation = (pathItem as Record<string, unknown>)[method];

      if (!operation || typeof operation !== 'object') {
        continue;
      }

      const summary = OPERATION_SUMMARIES[`${method.toUpperCase()} ${path}`];
      if (summary && !(operation as Record<string, unknown>).summary) {
        (operation as Record<string, unknown>).summary = summary;
      }
    }
  }
}

export function enrichPublicApiOpenApiSpec<T extends OpenApiDocument>(spec: T): T {
  const components = (spec.components ?? {}) as Record<string, unknown>;
  const securitySchemes = (components.securitySchemes ?? {}) as Record<string, unknown>;
  const paths = (spec.paths ?? {}) as Record<string, unknown>;
  const info = (spec.info ?? {}) as Record<string, unknown>;
  const tags = (spec.tags ?? []) as Array<{ name: string }>;
  const existingTagNames = new Set(tags.map((tag) => tag.name));

  applySecurityToOperations(paths);
  applySummariesToOperations(paths);
  const pathsWithLessonBlockData = hoistLessonBlockDataSchemas(paths, lessonBlockDataRefs()) as Record<string, unknown>;
  collapseNullableUnions(pathsWithLessonBlockData);
  collapseNullableUnions(components.schemas);

  return {
    ...spec,
    info: {
      ...info,
      title: typeof info.title === 'string' ? info.title : 'ClassroomIO Public API',
      version: typeof info.version === 'string' ? info.version : '1.0.0',
      description: PUBLIC_API_OPENAPI_DESCRIPTION
    },
    servers: [{ url: 'https://api.classroomio.com', description: 'Production environment' }],
    paths: pathsWithLessonBlockData,
    tags: [...tags, ...OPERATION_TAGS.filter((tag) => !existingTagNames.has(tag.name))],
    components: {
      ...components,
      schemas: { ...((components.schemas ?? {}) as Record<string, unknown>), ...LESSON_BLOCK_DATA_COMPONENTS },
      securitySchemes: {
        ...securitySchemes,
        [PUBLIC_API_BEARER_SCHEME]: {
          type: 'http',
          scheme: 'bearer',
          bearerFormat: 'API Key',
          description:
            'Organization API key from Automation → API in your org dashboard. Paste the full `cio_api_...` value as the Bearer token.'
        },
        [PUBLIC_API_OAUTH_SCHEME]: {
          type: 'oauth2',
          description:
            'ClassroomIO OAuth 2.0 with authorization code flow. Use this scheme to connect third-party platforms like Zapier.',
          flows: {
            authorizationCode: {
              authorizationUrl: 'https://app.classroomio.com/api/auth/oauth2/authorize',
              tokenUrl: 'https://app.classroomio.com/api/auth/oauth2/token',
              scopes: OAUTH_API_SCOPE_DESCRIPTIONS
            }
          }
        }
      }
    },
    security: [{ [PUBLIC_API_BEARER_SCHEME]: [] }, { [PUBLIC_API_OAUTH_SCHEME]: [] }]
  };
}
