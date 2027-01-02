import {
  bigint,
  boolean,
  check,
  date,
  doublePrecision,
  foreignKey,
  index,
  integer,
  json,
  jsonb,
  numeric,
  pgEnum,
  pgTable,
  pgView,
  primaryKey,
  serial,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
  varchar,
  type AnyPgColumn
} from 'drizzle-orm/pg-core';

import type { AnswerData } from '@cio/question-types';
import type { CertificateTemplateId } from '@cio/certificates';
import type { THeroVideo } from '@cio/utils/validation/media';
import { COURSE_FORMAT_VALUES } from '@cio/utils/constants/course-format';
import { COURSE_TYPE_VALUES } from '@cio/utils/constants/course-type';
import type { TAutomationChannel, TCreatedVia } from '@cio/utils/constants/created-via';
import {
  ACTIVITY_KINDS,
  CONTENT_PACKAGE_FORMATS,
  CONTENT_PACKAGE_STATUSES,
  CONTENT_PACKAGE_UNIT_TYPES,
  SCORM_ATTEMPT_CLOSE_REASONS,
  SCORM_COMPLETION_MODULES,
  SCORM_COMPLETION_RULES,
  SCORM_MODULE_ORDERS,
  SCORM_SCO_ATTEMPT_STATUSES,
  SCORM_SESSION_EVENT_KINDS
} from '@cio/utils/constants/activity';
import type { CourseProgressionMode } from '@cio/utils/functions/course-progression';
import { EMAIL_LOCALES } from '@cio/utils/email';
import { LESSON_VERSION_KIND_VALUES, type TBlockChangeSource } from '@cio/utils/constants/lesson-version';
import {
  LIVE_SESSION_REMINDER_STATUS_VALUES,
  type TLiveSessionReminderSkipReason
} from '@cio/utils/constants/live-session-reminder';
import { sql } from 'drizzle-orm';

type TCertificateVerifyAnchor = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right';

export const courseType = pgEnum('COURSE_TYPE', [...COURSE_TYPE_VALUES]);
export const courseFormat = pgEnum('COURSE_FORMAT', [...COURSE_FORMAT_VALUES]);
export const activityKind = pgEnum('ACTIVITY_KIND', [...ACTIVITY_KINDS]);
export const contentPackageStatus = pgEnum('CONTENT_PACKAGE_STATUS', [...CONTENT_PACKAGE_STATUSES]);
export const contentPackageFormat = pgEnum('CONTENT_PACKAGE_FORMAT', [...CONTENT_PACKAGE_FORMATS]);
export const contentPackageUnitType = pgEnum('CONTENT_PACKAGE_UNIT_TYPE', [...CONTENT_PACKAGE_UNIT_TYPES]);
export const scormCompletionRule = pgEnum('SCORM_COMPLETION_RULE', [...SCORM_COMPLETION_RULES]);
export const scormCompletionModules = pgEnum('SCORM_COMPLETION_MODULES', [...SCORM_COMPLETION_MODULES]);
export const scormModuleOrder = pgEnum('SCORM_MODULE_ORDER', [...SCORM_MODULE_ORDERS]);
export const scormAttemptCloseReason = pgEnum('SCORM_ATTEMPT_CLOSE_REASON', [...SCORM_ATTEMPT_CLOSE_REASONS]);
export const scormScoAttemptStatus = pgEnum('SCORM_SCO_ATTEMPT_STATUS', [...SCORM_SCO_ATTEMPT_STATUSES]);
export const scormSessionEventKind = pgEnum('SCORM_SESSION_EVENT_KIND', [...SCORM_SESSION_EVENT_KINDS]);
export const locale = pgEnum('LOCALE', [...EMAIL_LOCALES]);
export const lessonVersionKind = pgEnum('LESSON_VERSION_KIND', [...LESSON_VERSION_KIND_VALUES]);
export const plan = pgEnum('PLAN', ['EARLY_ADOPTER', 'ENTERPRISE', 'BASIC', 'STARTER', 'GROWTH', 'SCALE']);
export const earlyAdopterClaimStatus = pgEnum('EARLY_ADOPTER_CLAIM_STATUS', ['pending', 'claimed', 'canceled']);
export const courseImportSourceType = pgEnum('COURSE_IMPORT_SOURCE_TYPE', ['prompt', 'pdf', 'course']);
export const courseImportDraftStatus = pgEnum('COURSE_IMPORT_DRAFT_STATUS', ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const organizationApiKeyType = pgEnum('ORGANIZATION_API_KEY_TYPE', ['mcp', 'api', 'zapier']);
export const templateShareScope = pgEnum('TEMPLATE_SHARE_SCOPE', ['ORGANIZATION', 'ACCOUNT']);
export const automationUsageCategory = pgEnum('AUTOMATION_USAGE_CATEGORY', ['read', 'write', 'publish']);
export const aiAgentRunStatus = pgEnum('AI_AGENT_RUN_STATUS', [
  'queued',
  'running',
  'waiting_for_input',
  'paused',
  'completed',
  'failed',
  'canceled'
]);
export const widgetStatus = pgEnum('WIDGET_STATUS', ['DRAFT', 'PUBLISHED', 'ARCHIVED']);
export const widgetLayoutType = pgEnum('WIDGET_LAYOUT_TYPE', [
  'card_grid',
  'tag_filter',
  'carousel',
  'primary_course',
  'compact_list',
  'editorial_spotlight',
  'category_shelf'
]);
export const widgetSelectionMode = pgEnum('WIDGET_SELECTION_MODE', ['manual', 'published']);
export const courseInviteEventType = pgEnum('COURSE_INVITE_EVENT_TYPE', [
  'CREATED',
  'REVOKED',
  'PREVIEWED',
  'ACCEPTED',
  'EMAIL_SENT',
  'EMAIL_FAILED',
  'ABUSE_BLOCKED'
]);
export const organizationInviteEventType = pgEnum('ORGANIZATION_INVITE_EVENT_TYPE', [
  'CREATED',
  'REVOKED',
  'PREVIEWED',
  'ACCEPTED',
  'EMAIL_SENT',
  'EMAIL_FAILED',
  'ABUSE_BLOCKED'
]);
export const organizationInviteType = pgEnum('ORGANIZATION_INVITE_TYPE', ['EMAIL', 'LINK']);

/**
 * Lifecycle state of an organization membership. Orthogonal to `verified`,
 * which records whether the invite was accepted rather than whether the member
 * is allowed in.
 *
 * - `ACTIVE` — normal member.
 * - `ARCHIVED` — access suspended, reversible, and releases the plan seat
 *   (see `countActiveStudents`). The intended answer to "remove them".
 * - `DEACTIVATED` — retired and never assigned. Postgres cannot drop an enum
 *   value, so it stays in the type.
 */
export const organizationMemberStatus = pgEnum('ORGANIZATION_MEMBER_STATUS', ['ACTIVE', 'DEACTIVATED', 'ARCHIVED']);

export const organizationMemberEventType = pgEnum('ORGANIZATION_MEMBER_EVENT_TYPE', [
  'DEACTIVATED',
  'REACTIVATED',
  'ARCHIVED',
  'UNARCHIVED',
  'REMOVED'
]);

export const user = pgTable('user', {
  id: uuid()
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  name: text('name').notNull(),
  email: text('email').notNull().unique(),
  emailVerified: boolean('email_verified').default(false).notNull(),
  image: text('image'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  role: text('role'),
  banned: boolean('banned').default(false),
  banReason: text('ban_reason'),
  banExpires: timestamp('ban_expires'),
  isAnonymous: boolean('is_anonymous')
});

export const ssoProvider = pgTable('sso_provider', {
  id: uuid()
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  issuer: text('issuer').notNull(),
  oidcConfig: text('oidc_config'),
  samlConfig: text('saml_config'),
  userId: uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  providerId: text('provider_id').notNull().unique(),
  organizationId: text('organization_id'),
  domain: text('domain').notNull()
});

export const session = pgTable('session', {
  id: uuid()
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  token: text('token').notNull().unique(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull(),
  ipAddress: text('ip_address'),
  userAgent: text('user_agent'),
  userId: uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  impersonatedBy: text('impersonated_by')
});

export const account = pgTable('account', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  accountId: text('account_id').notNull(),
  providerId: text('provider_id').notNull(),
  userId: uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  accessToken: text('access_token'),
  refreshToken: text('refresh_token'),
  idToken: text('id_token'),
  accessTokenExpiresAt: timestamp('access_token_expires_at'),
  refreshTokenExpiresAt: timestamp('refresh_token_expires_at'),
  scope: text('scope'),
  password: text('password'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull()
});

export const verification = pgTable('verification', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  identifier: text('identifier').notNull(),
  value: text('value').notNull(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date())
    .notNull()
});

export const jwks = pgTable('jwks', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  publicKey: text('public_key').notNull(),
  privateKey: text('private_key').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  expiresAt: timestamp('expires_at'),
  alg: text('alg'),
  crv: text('crv')
});

export const oauthClient = pgTable('oauth_client', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  clientId: text('client_id').notNull().unique(),
  clientSecret: text('client_secret'),
  clientDiscoveryId: text('client_discovery_id'),
  disabled: boolean('disabled').default(false),
  skipConsent: boolean('skip_consent'),
  enableEndSession: boolean('enable_end_session'),
  subjectType: text('subject_type'),
  scopes: text('scopes').array(),
  clientCredentialsScopes: text('client_credentials_scopes').array(),
  userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date()),
  name: text('name'),
  uri: text('uri'),
  icon: text('icon'),
  contacts: text('contacts').array(),
  tos: text('tos'),
  policy: text('policy'),
  softwareId: text('software_id'),
  softwareVersion: text('software_version'),
  softwareStatement: text('software_statement'),
  redirectUris: text('redirect_uris').array().notNull(),
  postLogoutRedirectUris: text('post_logout_redirect_uris').array(),
  backchannelLogoutUri: text('backchannel_logout_uri'),
  backchannelLogoutSessionRequired: boolean('backchannel_logout_session_required'),
  tokenEndpointAuthMethod: text('token_endpoint_auth_method'),
  applicationType: text('application_type'),
  jwks: text('jwks'),
  jwksUri: text('jwks_uri'),
  grantTypes: text('grant_types').array(),
  responseTypes: text('response_types').array(),
  requirePKCE: boolean('require_pkce'),
  dpopBoundAccessTokens: boolean('dpop_bound_access_tokens'),
  referenceId: text('reference_id'),
  metadata: jsonb('metadata')
});

export const oauthResource = pgTable('oauth_resource', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  identifier: text('identifier').notNull().unique(),
  name: text('name').notNull(),
  accessTokenTtl: integer('access_token_ttl'),
  refreshTokenTtl: integer('refresh_token_ttl'),
  signingAlgorithm: text('signing_algorithm'),
  signingKeyId: text('signing_key_id'),
  allowedScopes: text('allowed_scopes').array(),
  customClaims: jsonb('custom_claims'),
  dpopBoundAccessTokensRequired: boolean('dpop_bound_access_tokens_required'),
  disabled: boolean('disabled').default(false),
  createdAt: timestamp('created_at').defaultNow(),
  updatedAt: timestamp('updated_at')
    .defaultNow()
    .$onUpdate(() => /* @__PURE__ */ new Date()),
  policyVersion: integer('policy_version'),
  metadata: jsonb('metadata')
});

export const oauthClientResource = pgTable('oauth_client_resource', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  clientId: text('client_id')
    .notNull()
    .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
  resourceId: text('resource_id')
    .notNull()
    .references(() => oauthResource.identifier, { onDelete: 'cascade' }),
  metadata: jsonb('metadata'),
  createdAt: timestamp('created_at').defaultNow()
});

export const oauthRefreshToken = pgTable('oauth_refresh_token', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  token: text('token').notNull().unique(),
  clientId: text('client_id')
    .notNull()
    .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').references(() => session.id, { onDelete: 'set null' }),
  userId: uuid('user_id')
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' }),
  referenceId: text('reference_id'),
  authorizationCodeId: text('authorization_code_id'),
  resources: text('resources').array(),
  requestedUserInfoClaims: text('requested_user_info_claims').array(),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  revoked: timestamp('revoked'),
  rotatedAt: timestamp('rotated_at'),
  rotationReplayResponse: text('rotation_replay_response'),
  rotationReplayExpiresAt: timestamp('rotation_replay_expires_at'),
  authTime: timestamp('auth_time'),
  confirmation: jsonb('confirmation'),
  scopes: text('scopes').array().notNull()
});

export const oauthAccessToken = pgTable('oauth_access_token', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  token: text('token').unique(),
  clientId: text('client_id')
    .notNull()
    .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
  sessionId: uuid('session_id').references(() => session.id, { onDelete: 'set null' }),
  userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
  referenceId: text('reference_id'),
  authorizationCodeId: text('authorization_code_id'),
  resources: text('resources').array(),
  requestedUserInfoClaims: text('requested_user_info_claims').array(),
  refreshId: uuid('refresh_id').references(() => oauthRefreshToken.id, { onDelete: 'cascade' }),
  expiresAt: timestamp('expires_at').notNull(),
  createdAt: timestamp('created_at').defaultNow().notNull(),
  revoked: timestamp('revoked'),
  confirmation: jsonb('confirmation'),
  scopes: text('scopes').array().notNull()
});

export const oauthConsent = pgTable(
  'oauth_consent',
  {
    id: uuid('id')
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    clientId: text('client_id')
      .notNull()
      .references(() => oauthClient.clientId, { onDelete: 'cascade' }),
    userId: uuid('user_id').references(() => user.id, { onDelete: 'cascade' }),
    referenceId: text('reference_id'),
    resources: text('resources').array(),
    requestedUserInfoClaims: text('requested_user_info_claims').array(),
    scopes: text('scopes').array().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at')
      .defaultNow()
      .$onUpdate(() => /* @__PURE__ */ new Date())
      .notNull()
  },
  (table) => [index('oauth_consent_reference_id_idx').on(table.referenceId)]
);

export const oauthClientAssertion = pgTable('oauth_client_assertion', {
  id: uuid('id')
    .default(sql`gen_random_uuid()`)
    .primaryKey()
    .notNull(),
  expiresAt: timestamp('expires_at').notNull()
});

export const analyticsLoginEvents = pgTable(
  'analytics_login_events',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    userId: uuid('user_id').notNull(),
    organizationId: uuid('organization_id'),
    loggedInAt: timestamp('logged_in_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    loggedInDate: date('logged_in_date')
      .default(sql`CURRENT_DATE`)
      .notNull()
  },
  (table) => [
    index('idx_analytics_login_events_logged_in_at').using(
      'btree',
      table.loggedInAt.asc().nullsLast().op('timestamptz_ops')
    ),
    index('idx_analytics_login_events_logged_in_date').using(
      'btree',
      table.loggedInDate.asc().nullsLast().op('date_ops')
    ),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [user.id],
      name: 'analytics_login_events_user_id_fkey'
    }),
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'analytics_login_events_organization_id_fkey'
    }).onDelete('cascade'),
    index('idx_analytics_login_events_org_user_date').on(table.organizationId, table.userId, table.loggedInDate),
    unique('analytics_login_events_user_org_date_unique')
      .on(table.userId, table.organizationId, table.loggedInDate)
      .nullsNotDistinct()
  ]
);

export const analyticsPageEvent = pgTable(
  'analytics_page_event',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    orgId: uuid('org_id'),
    sessionId: text('session_id').notNull(),
    userId: uuid('user_id'),
    eventType: text('event_type').notNull(),
    courseId: uuid('course_id'),
    kbPageId: uuid('kb_page_id'),
    path: text('path'),
    referrerHost: text('referrer_host'),
    utmSource: text('utm_source'),
    utmMedium: text('utm_medium'),
    utmCampaign: text('utm_campaign'),
    country: varchar('country', { length: 2 }),
    deviceType: varchar('device_type', { length: 16 }),
    locale: varchar('locale', { length: 8 }),
    props: jsonb().default({}).notNull()
  },
  (table) => [
    index('idx_ape_org_occurred').on(table.orgId, table.occurredAt),
    index('idx_ape_course_occurred').on(table.courseId, table.occurredAt),
    index('idx_ape_kb_page_occurred').on(table.kbPageId, table.occurredAt),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'analytics_page_event_kb_page_id_fkey'
    }).onDelete('set null'),
    index('idx_ape_session').on(table.sessionId),
    index('idx_ape_event_type').on(table.eventType),
    index('idx_ape_user').on(table.userId)
  ]
);

export const analyticsOrgDaily = pgTable(
  'analytics_org_daily',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    orgId: uuid('org_id').notNull(),
    date: date('date').notNull(),
    landingViews: integer('landing_views').default(0).notNull(),
    uniqueVisitors: integer('unique_visitors').default(0).notNull(),
    coursePageViews: integer('course_page_views').default(0).notNull(),
    kbPageViews: integer('kb_page_views').default(0).notNull(),
    enrollments: integer('enrollments').default(0).notNull(),
    completions: integer('completions').default(0).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    unique('analytics_org_daily_org_date_unique').on(table.orgId, table.date),
    index('idx_aod_org_date').on(table.orgId, table.date)
  ]
);

export const analyticsCourseDaily = pgTable(
  'analytics_course_daily',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    courseId: uuid('course_id').notNull(),
    orgId: uuid('org_id').notNull(),
    date: date('date').notNull(),
    views: integer('views').default(0).notNull(),
    uniqueVisitors: integer('unique_visitors').default(0).notNull(),
    enrollments: integer('enrollments').default(0).notNull(),
    completions: integer('completions').default(0).notNull(),
    avgTimeToEnrollSeconds: integer('avg_time_to_enroll_seconds'),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    unique('analytics_course_daily_course_date_unique').on(table.courseId, table.date),
    index('idx_acd_org_date').on(table.orgId, table.date),
    index('idx_acd_course_date').on(table.courseId, table.date)
  ]
);

export const analyticsKbPageDaily = pgTable(
  'analytics_kb_page_daily',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    orgId: uuid('org_id').notNull(),
    date: date('date').notNull(),
    views: integer('views').default(0).notNull(),
    uniqueVisitors: integer('unique_visitors').default(0).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'analytics_kb_page_daily_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'analytics_kb_page_daily_org_id_fkey'
    }).onDelete('cascade'),
    unique('analytics_kb_page_daily_kb_page_date_unique').on(table.kbPageId, table.date),
    index('idx_and_org_date').on(table.orgId, table.date),
    index('idx_and_kb_page_date').on(table.kbPageId, table.date)
  ]
);

export const analyticsCountryDaily = pgTable(
  'analytics_country_daily',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    orgId: uuid('org_id').notNull(),
    date: date('date').notNull(),
    country: varchar('country', { length: 2 }).notNull(),
    views: integer('views').default(0).notNull(),
    enrollments: integer('enrollments').default(0).notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    unique('analytics_country_daily_org_date_country_unique').on(table.orgId, table.date, table.country),
    index('idx_acntd_org_date').on(table.orgId, table.date)
  ]
);

export const courseSection = pgTable(
  'course_section',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    title: varchar(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    order: bigint({ mode: 'number' }).notNull(),
    courseId: uuid('course_id').references(() => course.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade'
    }),
    sourceId: uuid('source_id').references((): AnyPgColumn => courseSection.id, { onDelete: 'set null' }),
    sourceSyncedAt: timestamp('source_synced_at', { withTimezone: true, mode: 'string' }),
    createdVia: varchar('created_via').$type<TCreatedVia>()
  },
  (table) => [
    index('course_section_source_id_idx')
      .on(table.sourceId)
      .where(sql`${table.sourceId} is not null`),
    index('idx_course_section_course_id').on(table.courseId)
  ]
);

export const group = pgTable(
  'group',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    name: varchar().notNull(),
    description: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    organizationId: uuid('organization_id')
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'group_organization_id_fkey'
    }),
    index('idx_group_organization_id').on(table.organizationId)
  ]
);

export const groupAttendance = pgTable(
  'group_attendance',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'group_attendance_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    courseId: uuid('course_id'),
    studentId: uuid('student_id'),
    isPresent: boolean('is_present').default(false),
    lessonId: uuid('lesson_id').notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'group_attendance_course_id_fkey'
    }),
    foreignKey({
      columns: [table.studentId],
      foreignColumns: [groupmember.id],
      name: 'group_attendance_student_id_fkey'
    }).onDelete('cascade'),
    index('idx_group_attendance_course_id_lesson_id').on(table.courseId, table.lessonId),
    index('idx_group_attendance_student_id').on(table.studentId)
  ]
);

export const currency = pgTable('currency', {
  // You can use { mode: "bigint" } if numbers are exceeding js number limitations
  id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
    name: 'currency_id_seq',
    startWith: 1,
    increment: 1,
    minValue: 1,
    cache: 1
  }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
  name: varchar()
});

export const profile = pgTable(
  'profile',
  {
    id: uuid().primaryKey().notNull(),
    fullname: text().notNull(),
    username: text().notNull(),
    avatarUrl: text('avatar_url'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    email: varchar(),
    canAddCourse: boolean('can_add_course').default(true),
    role: varchar(),
    goal: varchar(),
    useCases: jsonb('use_cases').default([]).notNull().$type<string[]>(),
    useCaseOther: text('use_case_other'),
    learningMethod: varchar('learning_method'),
    learningMethodOther: text('learning_method_other'),
    companySize: varchar('company_size'),
    jobRole: varchar('job_role'),
    jobRoleOther: text('job_role_other'),
    source: varchar(),
    sourceOther: text('source_other'),
    aiProvider: varchar('ai_provider'),
    aiProviderOther: text('ai_provider_other'),
    metadata: json(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    telegramChatId: bigint('telegram_chat_id', { mode: 'number' }),
    isEmailVerified: boolean('is_email_verified').default(false),
    verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'string' }),
    welcomeEmailPending: boolean('welcome_email_pending').default(false).notNull(),
    welcomeEmailSentAt: timestamp('welcome_email_sent_at', { withTimezone: true, mode: 'string' }),
    locale: locale().default('en'),
    isRestricted: boolean('is_restricted').default(false).notNull(),
    settings: jsonb().default({}).$type<Record<string, unknown>>()
  },
  (table) => [
    foreignKey({
      columns: [table.id],
      foreignColumns: [user.id],
      name: 'profile_id_fkey'
    }),
    unique('profile_username_key').on(table.username),
    unique('profile_email_key').on(table.email),
    index('idx_profile_email').on(table.email)
  ]
);

export const option = pgTable(
  'option',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'option_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    label: varchar().notNull(),
    isCorrect: boolean('is_correct').default(false).notNull(),
    settings: jsonb().default({}),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    questionId: bigint('question_id', { mode: 'number' }).notNull(),
    value: uuid().default(sql`gen_random_uuid()`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  (table) => [
    foreignKey({
      columns: [table.questionId],
      foreignColumns: [question.id],
      name: 'option_question_id_fkey'
    }).onDelete('cascade'),
    index('idx_option_on_question_id').on(table.questionId)
  ]
);

export const quizPlay = pgTable(
  'quiz_play',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'play_quiz_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    quizId: uuid('quiz_id'),
    players: json().default([]),
    started: boolean().default(false),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    currentQuestionId: bigint({ mode: 'number' }).default(sql`'0'`),
    showCurrentQuestionAnswer: boolean().default(false),
    isLastQuestion: boolean(),
    step: text().default('CONNECT_TO_PLAY'),
    studentStep: text().default('PIN_SETUP'),
    pin: text()
  },
  (table) => [
    foreignKey({
      columns: [table.quizId],
      foreignColumns: [quiz.id],
      name: 'quiz_play_quiz_id_fkey'
    }),
    unique('quiz_play_pin_key').on(table.pin)
  ]
);

export const organizationContacts = pgTable(
  'organization_contacts',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'organization_contacts_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    email: text(),
    phone: text(),
    name: text(),
    message: text(),
    organizationId: uuid('organization_id')
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organization_contacts_organization_id_fkey'
    })
  ]
);

export const lessonComment = pgTable(
  'lesson_comment',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'lesson_comment_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    lessonId: uuid('lesson_id'),
    groupmemberId: uuid('groupmember_id'),
    comment: text()
  },
  (table) => [
    foreignKey({
      columns: [table.groupmemberId],
      foreignColumns: [groupmember.id],
      name: 'lesson_comment_groupmember_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'lesson_comment_lesson_id_fkey'
    }).onDelete('cascade')
  ]
);

export const quiz = pgTable(
  'quiz',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    title: text(),
    questions: json(),
    timelimit: varchar().default('10s'),
    theme: varchar().default('standard'),
    organizationId: uuid('organization_id').notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'quiz_organization_id_fkey'
    })
  ]
);

export const submission = pgTable(
  'submission',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    reviewerId: bigint('reviewer_id', { mode: 'number' }),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    statusId: bigint('status_id', { mode: 'number' }).default(sql`'1'`),
    gradingState: varchar('grading_state').default('queued').notNull(),
    overallStatus: varchar('overall_status').default('manual_required').notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    total: bigint({ mode: 'number' }).default(sql`'0'`),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    exerciseId: uuid('exercise_id').notNull(),
    submittedBy: uuid('submitted_by'),
    gradedBy: uuid('graded_by'),
    courseId: uuid('course_id'),
    feedback: text()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'submission_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.exerciseId],
      foreignColumns: [exercise.id],
      name: 'submission_exercise_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.statusId],
      foreignColumns: [submissionstatus.id],
      name: 'submission_status_id_fkey'
    }),
    foreignKey({
      columns: [table.submittedBy],
      foreignColumns: [groupmember.id],
      name: 'submission_submitted_by_fkey'
    }).onDelete('set null'),
    index('idx_submission_submitted_by_exercise_id').on(table.submittedBy, table.exerciseId),
    index('idx_submission_exercise_id_submitted_by').on(table.exerciseId, table.submittedBy)
  ]
);

export const submissionstatus = pgTable(
  'submissionstatus',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'submission_status_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    label: varchar().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  () => []
);

export const course = pgTable(
  'course',
  {
    title: varchar().notNull(),
    description: varchar().notNull(),
    overview: varchar().default('Welcome to this amazing course 🚀 '),
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    groupId: uuid('group_id'),
    isTemplate: boolean('is_template').default(false).notNull(),
    templateId: uuid('template_id').references((): AnyPgColumn => course.id, { onDelete: 'set null' }),
    publicForAll: boolean('public_for_all').default(false).notNull(),
    templateShareScope: templateShareScope('template_share_scope').default('ORGANIZATION').notNull(),
    seedKey: varchar('seed_key'),
    createdVia: varchar('created_via').$type<TCreatedVia>(),
    logo: text().default('').notNull(),
    slug: varchar(),
    metadata: jsonb().default({ goals: '', description: '', requirements: '' }).notNull().$type<{
      requirements?: string;
      description?: string;
      goals?: string;
      videoUrl?: string;
      heroVideo?: THeroVideo | null;
      showDiscount?: boolean;
      discount?: number;
      paymentEnabled?: boolean;
      paymentLink?: string;
      reward?: {
        show: boolean;
        description?: string;
      };
      instructor?: {
        name: string;
        role: string;
        coursesNo?: number;
        description: string;
        imgUrl: string;
      };
      certificate?: {
        templateUrl: string;
      };
      reviews?: {
        id: number;
        hide: boolean;
        name: string;
        avatar_url: string;
        rating: number;
        created_at: number;
        description: string;
      }[];
      skills?: string[];
      tools?: string[];
      lessonTabsOrder?: {
        id: 1 | 2 | 3 | 4;
        name: string;
      }[];
      grading?: boolean;
      lessonDownload?: boolean;
      allowSelfEnrollment?: boolean;
      /** @deprecated Read-only legacy key; use `allowSelfEnrollment`. Kept because there is no backfill. */
      allowNewStudent?: boolean;
      /** When true, public lesson pages expose a Copy Page / Markdown export surface. Off by default. */
      allowMarkdownExport?: boolean;
      /** Teacher-authored HTML sent in the welcome email after a student enrolls. */
      welcomeEmailMessage?: string | null;
      /** IANA timezone for this course's live sessions (display + scheduling). */
      sessionTimezone?: string | null;
      /** Minutes before each live session that students get an email reminder. Missing = platform default. */
      liveSessionReminderOffsetsMinutes?: number[];
      sectionDisplay?: Record<string, boolean>;
      isContentGroupingEnabled?: boolean;
      /** `free` = all unlocked content is accessible; `sequential` = prior items must be complete. */
      progressionMode?: CourseProgressionMode;
      /** Course-wide switch for lesson comments. Missing legacy values are treated as enabled. */
      commentsEnabled?: boolean;
      /** Per-course AI tutor override; missing fields inherit from org defaults. */
      aiTutor?: {
        inheritFromOrg?: boolean;
        enabled?: boolean;
        persona?: 'friendly' | 'formal' | 'encouraging' | 'socratic' | 'custom';
        customPersona?: string;
        responseLength?: 'short' | 'medium' | 'long';
        welcomeMessage?: string;
        disclaimerFooter?: string;
        thingsToSay?: string;
        thingsNotToSay?: string;
        forbiddenTopics?: string[];
        groundingScope?: 'lesson' | 'course' | 'organization';
        requireCitations?: boolean;
        assessmentMode?: 'direct_answer' | 'hint_only' | 'block_during_exercise';
        revealSolutionsAfterAttempts?: number;
        codePolicy?: 'allowed' | 'hints_only' | 'forbidden';
        blockOffTopic?: boolean;
        profanityFilter?: boolean;
        escalation?: { enabled?: boolean; email?: string };
      };
    }>(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    cost: bigint({ mode: 'number' }).default(sql`'0'`),
    currency: varchar().default('USD').notNull(),
    bannerImage: text('banner_image'),
    isPublished: boolean('is_published').default(false),
    /** Independent enroll blocked. Do not revoke grants that already exist. */
    enrollOnlyInLearningPath: boolean('enroll_only_in_learning_path').default(false).notNull(),
    isPrivate: boolean('is_private').default(false).notNull(),
    /** Manual display position on public surfaces; NULL = not curated (sorts by createdAt DESC). */
    displayOrder: integer('display_order'),
    certificate: jsonb().default({}).$type<{
      isDownloadable?: boolean;
      /** @deprecated Use `design.templateId`. Legacy 6-theme id; mapped on read via LEGACY_THEME_MAP. */
      theme?: string;
      /** Atelier-era certificate design. Source of truth for new courses. */
      design?: {
        templateId: CertificateTemplateId;
        accentColor: string;
        subtitle?: string;
        descriptionOverride?: string;
        signatories?: [
          { name: string; role: string; enabled?: boolean; signatureUrl?: string },
          { name: string; role: string; enabled?: boolean; signatureUrl?: string }
        ];
        idFormat?: string;
        verifyPosition?: TCertificateVerifyAnchor;
        verifyPlacements?: Partial<
          Record<'classique' | 'brutalist' | 'noir' | 'poster' | 'minimal', { anchor: TCertificateVerifyAnchor }>
        >;
      };
      deadline?: string | null;
      emailMessage?: string | null;
      expiresAfterMonths?: number | null;
    }>(),
    compliance: jsonb().$type<{
      retakeIntervalMonths: number;
      gracePeriodDays?: number;
      reminderDaysBefore?: number[];
      isMandatory?: boolean;
      framework?: 'HIPAA' | 'OSHA' | 'SOX' | 'GDPR' | 'PCI_DSS' | 'FERPA' | 'ISO' | 'CUSTOM' | null;
      maxRetakeAttempts?: number | null;
    }>(),
    status: text().default('ACTIVE').notNull(),
    type: courseType().default('SELF_PACED'),
    format: courseFormat().default('standard').notNull(),
    callout: jsonb().$type<{
      title: string;
      description: string;
      buttonLabel: string;
      buttonUrl: string;
      animation?: 'waves' | 'dotted' | 'none';
    } | null>()
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [group.id],
      name: 'course_group_id_fkey'
    }),
    unique('course_slug_key').on(table.slug),
    index('idx_course_group_id').on(table.groupId),
    index('course_template_id_idx')
      .on(table.templateId)
      .where(sql`${table.templateId} is not null`),
    uniqueIndex('course_seed_key_unique')
      .on(table.seedKey)
      .where(sql`${table.seedKey} is not null`),
    check('course_format_type_check', sql`${table.format} = 'standard' OR ${table.type} = 'SELF_PACED'`)
  ]
);

export const templateHighlight = pgTable(
  'template_highlight',
  {
    id: uuid().defaultRandom().primaryKey(),
    courseId: uuid('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'cascade' }),
    position: integer().notNull(),
    title: varchar({ length: 80 }).notNull(),
    description: varchar({ length: 200 })
  },
  (table) => [index('template_highlight_course_id_idx').on(table.courseId)]
);

export const courseTemplateSettingSync = pgTable(
  'course_template_setting_sync',
  {
    courseId: uuid('course_id')
      .notNull()
      .references(() => course.id, { onDelete: 'cascade' }),
    settingKey: varchar('setting_key').notNull(),
    syncedAt: timestamp('synced_at', { withTimezone: true, mode: 'string' }).notNull(),
    syncedValue: jsonb('synced_value').$type<{ value: unknown }>()
  },
  (table) => [primaryKey({ columns: [table.courseId, table.settingKey] })]
);

export const courseCompletionRecord = pgTable(
  'course_completion_record',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    courseId: uuid('course_id').notNull(),
    groupMemberId: uuid('group_member_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    cycleNumber: integer('cycle_number').default(1).notNull(),
    status: varchar().default('not_started').notNull(),
    dueDate: timestamp('due_date', { withTimezone: true, mode: 'string' }).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    validUntil: timestamp('valid_until', { withTimezone: true, mode: 'string' }),
    expiredAt: timestamp('expired_at', { withTimezone: true, mode: 'string' }),
    score: integer(),
    attempts: integer().default(0),
    timeSpentMinutes: integer('time_spent_minutes').default(0),
    waivedBy: uuid('waived_by'),
    waiverReason: text('waiver_reason'),
    waiverExpiresAt: timestamp('waiver_expires_at', { withTimezone: true, mode: 'string' }),
    waivedAt: timestamp('waived_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_completion_record_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.groupMemberId],
      foreignColumns: [groupmember.id],
      name: 'course_completion_record_group_member_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'course_completion_record_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.waivedBy],
      foreignColumns: [profile.id],
      name: 'course_completion_record_waived_by_fkey'
    }).onDelete('set null'),
    unique('course_completion_record_course_profile_cycle_key').on(table.courseId, table.profileId, table.cycleNumber),
    index('idx_course_completion_record_course_id').on(table.courseId),
    index('idx_course_completion_record_profile_id').on(table.profileId),
    index('idx_course_completion_record_status').on(table.status),
    index('idx_course_completion_record_due_date').on(table.dueDate),
    index('idx_course_completion_record_valid_until').on(table.validUntil)
  ]
);

export const courseCompletionNotificationEvent = pgTable(
  'course_completion_notification_event',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    courseCompletionRecordId: uuid('course_completion_record_id').notNull(),
    channel: varchar().notNull(),
    eventType: varchar('event_type').notNull(),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.courseCompletionRecordId],
      foreignColumns: [courseCompletionRecord.id],
      name: 'course_completion_notification_event_record_id_fkey'
    }).onDelete('cascade'),
    unique('course_completion_notification_event_record_channel_type_key').on(
      table.courseCompletionRecordId,
      table.channel,
      table.eventType
    )
  ]
);

export const courseCertificateIssue = pgTable(
  'course_certificate_issue',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    courseId: uuid('course_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    courseCompletionRecordId: uuid('course_completion_record_id'),
    cycleNumber: integer('cycle_number').notNull(),
    issuedAt: timestamp('issued_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }),
    status: varchar().default('valid').notNull(),
    fileUrl: text('file_url'),
    verifyCode: varchar('verify_code', { length: 8 }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' }),
    revokedBy: uuid('revoked_by'),
    revokeReason: text('revoke_reason'),
    metadata: jsonb('metadata').default({}).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_certificate_issue_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'course_certificate_issue_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseCompletionRecordId],
      foreignColumns: [courseCompletionRecord.id],
      name: 'course_certificate_issue_record_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.revokedBy],
      foreignColumns: [profile.id],
      name: 'course_certificate_issue_revoked_by_fkey'
    }).onDelete('set null'),
    unique('course_certificate_issue_record_id_key').on(table.courseCompletionRecordId),
    unique('course_certificate_issue_verify_code_key').on(table.verifyCode),
    unique('course_certificate_issue_course_profile_cycle_key').on(table.courseId, table.profileId, table.cycleNumber),
    index('idx_course_certificate_issue_course_id').on(table.courseId),
    index('idx_course_certificate_issue_profile_id').on(table.profileId),
    index('idx_course_certificate_issue_status').on(table.status)
  ]
);

export const courseCertificateIssueEvent = pgTable(
  'course_certificate_issue_event',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    certificateIssueId: uuid('certificate_issue_id').notNull(),
    action: varchar({ length: 20 }).notNull(),
    actorId: uuid('actor_id'),
    reason: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.certificateIssueId],
      foreignColumns: [courseCertificateIssue.id],
      name: 'course_certificate_issue_event_issue_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.actorId],
      foreignColumns: [profile.id],
      name: 'course_certificate_issue_event_actor_id_fkey'
    }).onDelete('set null'),
    index('idx_course_certificate_issue_event_issue_id').on(table.certificateIssueId)
  ]
);

export const courseCertificateRequest = pgTable(
  'course_certificate_request',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    courseId: uuid('course_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    reason: varchar({ length: 20 }).notNull(),
    requestedAt: timestamp('requested_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    notifiedAt: timestamp('notified_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_certificate_request_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'course_certificate_request_profile_id_fkey'
    }).onDelete('cascade'),
    unique('course_certificate_request_course_profile_key').on(table.courseId, table.profileId)
  ]
);

export const videoTranscripts = pgTable('video_transcripts', {
  // You can use { mode: "bigint" } if numbers are exceeding js number limitations
  id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
    name: 'video_transcripts_id_seq',
    startWith: 1,
    increment: 1,
    minValue: 1,
    cache: 1
  }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  museSvid: text('muse_svid'),
  transcript: text(),
  downloaded: boolean().default(false),
  link: text()
});

export const organizationEmaillist = pgTable(
  'organization_emaillist',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'organization_emaillist_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    email: text(),
    organizationId: uuid('organization_id')
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organization_emaillist_organization_id_fkey'
    })
  ]
);

export const lesson = pgTable(
  'lesson',
  {
    /** @deprecated Content lives in `block` rows placed through `block_placement`. */
    note: varchar(),
    /** @deprecated Content lives in `block` rows placed through `block_placement`. */
    videoUrl: varchar('video_url'),
    /** @deprecated Content lives in `block` rows placed through `block_placement`. */
    slideUrl: varchar('slide_url'),
    /** @deprecated Content lives in `block` rows placed through `block_placement`. */
    slides: jsonb().default([]).$type<
      {
        id: string;
        src: string;
        platform:
          | 'google-slides'
          | 'canva'
          | 'powerpoint'
          | 'keynote'
          | 'figma'
          | 'prezi'
          | 'pitch'
          | 'gamma'
          | 'slideshare'
          | 'beautiful';
      }[]
    >(),
    courseId: uuid('course_id').notNull(),
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    title: varchar().notNull(),
    public: boolean().default(false),
    lessonAt: timestamp('lesson_at', { withTimezone: true, mode: 'string' }),
    teacherId: uuid('teacher_id'),
    isComplete: boolean('is_complete').default(false),
    callUrl: text('call_url'),
    sessionDurationMinutes: integer('session_duration_minutes'),
    recordingUrl: text('recording_url'),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    order: bigint({ mode: 'number' }).notNull(),
    isUnlocked: boolean('is_unlocked').default(true),
    completionPolicy: varchar('completion_policy').default('manual').notNull(),
    videoWatchThreshold: integer('video_watch_threshold').default(95),
    commentsEnabled: boolean('comments_enabled').default(true).notNull(),
    readingDensity: varchar('reading_density')
      .$type<'compact' | 'comfortable' | 'spacious'>()
      .default('compact')
      .notNull(),
    /** @deprecated Content lives in `block` rows placed through `block_placement`. */
    videos: jsonb().default([]).$type<
      {
        type: 'youtube' | 'vimeo' | 'generic' | 'upload' | 'google_drive';
        link: string;
        key?: string;
        assetId?: string;
        watchEnforced?: boolean;
        /** Display name; stored on add/upload. Fallback: derive from key or type. */
        fileName?: string;
        metadata?: {
          svid?: string;
          title?: string;
          description?: string;
          thumbnailUrl?: string;
          duration?: number;
          aspectRatio?: string;
          createdAt?: string;
          videoId?: string;
          hash?: string;
        };
      }[]
    >(),
    /** @deprecated Content lives in `block` rows placed through `block_placement`. */
    documents: jsonb().default([]).$type<
      {
        type: string;
        name: string;
        link: string;
        size?: number;
        key: string;
        assetId?: string;
      }[]
    >(),
    sectionId: uuid('section_id').references(() => courseSection.id, {
      onDelete: 'cascade',
      onUpdate: 'cascade'
    }),
    slug: varchar().notNull(),
    sourceId: uuid('source_id').references((): AnyPgColumn => lesson.id, { onDelete: 'set null' }),
    sourceSyncedAt: timestamp('source_synced_at', { withTimezone: true, mode: 'string' }),
    createdVia: varchar('created_via').$type<TCreatedVia>()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'lesson_course_id_fkey'
    }),
    foreignKey({
      columns: [table.teacherId],
      foreignColumns: [profile.id],
      name: 'lesson_teacher_id_fkey'
    }),
    index('idx_lesson_course_slug').on(table.courseId, table.slug),
    index('idx_lesson_section_id').on(table.sectionId),
    index('lesson_source_id_idx')
      .on(table.sourceId)
      .where(sql`${table.sourceId} is not null`)
  ]
);

export const asset = pgTable(
  'assets',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    kind: varchar().default('video').notNull(),
    provider: varchar().default('upload').notNull(),
    storageProvider: varchar('storage_provider').default('s3').notNull(),
    storageKey: text('storage_key'),
    hlsManifestKey: text('hls_manifest_key'),
    hlsAudioKey: text('hls_audio_key'),
    sourceUrl: text('source_url'),
    mimeType: text('mime_type'),
    byteSize: bigint('byte_size', { mode: 'number' }),
    checksum: text(),
    title: text(),
    description: text(),
    thumbnailUrl: text('thumbnail_url'),
    thumbnailCandidates: text('thumbnail_candidates')
      .array()
      .default(sql`'{}'::text[]`)
      .notNull(),
    durationSeconds: integer('duration_seconds'),
    aspectRatio: text('aspect_ratio'),
    isExternal: boolean('is_external').default(false).notNull(),
    status: varchar().default('active').notNull(),
    hlsStatus: varchar('hls_status').default('none').notNull(),
    hlsAttempt: integer('hls_attempt').default(0).notNull(),
    metadata: jsonb().default({}),
    createdByProfileId: uuid('created_by_profile_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'assets_organization_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'assets_created_by_profile_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    index('idx_assets_organization_status').on(table.organizationId, table.status),
    index('idx_assets_organization_kind_status').on(table.organizationId, table.kind, table.status),
    index('idx_assets_organization_created_at').on(table.organizationId, table.createdAt),
    index('idx_assets_organization_byte_size').on(table.organizationId, table.byteSize),
    unique('assets_org_provider_storage_key_unique').on(table.organizationId, table.provider, table.storageKey)
  ]
);

export const assetUsage = pgTable(
  'asset_usages',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    assetId: uuid('asset_id').notNull(),
    targetType: varchar('target_type').notNull(),
    targetId: text('target_id').notNull(),
    slotType: varchar('slot_type').default('lesson_video').notNull(),
    slotKey: text('slot_key'),
    position: integer(),
    createdByProfileId: uuid('created_by_profile_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'asset_usages_organization_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.assetId],
      foreignColumns: [asset.id],
      name: 'asset_usages_asset_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'asset_usages_created_by_profile_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    index('idx_asset_usages_org_id').on(table.organizationId),
    index('idx_asset_usages_asset_id').on(table.assetId),
    index('idx_asset_usages_target').on(table.targetType, table.targetId),
    unique('asset_usages_asset_target_slot_unique').on(
      table.assetId,
      table.targetType,
      table.targetId,
      table.slotType,
      table.slotKey
    )
  ]
);

export const exercise = pgTable(
  'exercise',
  {
    title: varchar().notNull(),
    description: varchar(),
    // @deprecated - we no longer support exercises belonging to a lesson
    lessonId: uuid('lesson_id'),
    courseId: uuid('course_id'),
    sectionId: uuid('section_id'),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    order: bigint({ mode: 'number' }).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    isUnlocked: boolean('is_unlocked').default(true),
    dueBy: timestamp('due_by', { mode: 'string' }),
    allowMultipleAttempts: boolean('allow_multiple_attempts').default(false).notNull(),
    sectionDisplayMode: varchar('section_display_mode').default('one_question'),
    completionPolicy: varchar('completion_policy').default('submitted').notNull(),
    passThreshold: integer('pass_threshold'),
    slug: varchar().notNull(),
    sourceId: uuid('source_id').references((): AnyPgColumn => exercise.id, { onDelete: 'set null' }),
    sourceSyncedAt: timestamp('source_synced_at', { withTimezone: true, mode: 'string' }),
    createdVia: varchar('created_via').$type<TCreatedVia>()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'exercise_lesson_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'exercise_course_id_fkey'
    }),
    foreignKey({
      columns: [table.sectionId],
      foreignColumns: [courseSection.id],
      name: 'exercise_section_id_fkey'
    }),
    index('idx_exercise_course_slug').on(table.courseId, table.slug),
    index('idx_exercise_section_id').on(table.sectionId),
    index('exercise_source_id_idx')
      .on(table.sourceId)
      .where(sql`${table.sourceId} is not null`),
    index('idx_exercise_lesson_id').on(table.lessonId)
  ]
);

export const exerciseSection = pgTable(
  'exercise_section',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    exerciseId: uuid('exercise_id').notNull(),
    title: varchar().notNull().default('Untitled Section'),
    description: text(),
    order: bigint({ mode: 'number' }).notNull().default(0),
    colorTheme: varchar('color_theme').notNull().default('blue'),
    afterBehavior: jsonb('after_behavior').notNull().default({ action: 'continue' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    createdVia: varchar('created_via').$type<TCreatedVia>()
  },
  (table) => [
    foreignKey({
      columns: [table.exerciseId],
      foreignColumns: [exercise.id],
      name: 'exercise_section_exercise_id_fkey'
    }).onDelete('cascade'),
    index('idx_exercise_section_exercise_id').on(table.exerciseId)
  ]
);

export const groupmember = pgTable(
  'groupmember',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    groupId: uuid('group_id').notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    roleId: bigint('role_id', { mode: 'number' }).notNull(),
    profileId: uuid('profile_id'),
    email: varchar(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    assignedStudentId: varchar('assigned_student_id'),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    certificateEarnedAt: timestamp('certificate_earned_at', { withTimezone: true, mode: 'string' }),
    certificationEmailSentAt: timestamp('certification_email_sent_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [group.id],
      name: 'groupmember_group_id_fkey'
    }),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'groupmember_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'groupmember_role_id_fkey'
    }),
    unique('unique_entries').on(table.groupId, table.profileId, table.email),
    unique('unique_group_email').on(table.groupId, table.email),
    unique('unique_group_profile').on(table.groupId, table.profileId),
    index('idx_groupmember_profile_id').on(table.profileId)
  ]
);

export const courseInvite = pgTable(
  'course_invite',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    courseId: uuid('course_id').notNull(),
    // Reserved for future invite-role expansion (defaults to student invites)
    roleId: bigint('role_id', { mode: 'number' })
      .default(sql`'3'`)
      .notNull(),
    tokenHash: text('token_hash').notNull(),
    createdByProfileId: uuid('created_by_profile_id').notNull(),
    revokedByProfileId: uuid('revoked_by_profile_id'),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }).notNull(),
    maxUses: integer('max_uses').default(1).notNull(),
    usedCount: integer('used_count').default(0).notNull(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    allowedEmails: text('allowed_emails').array(),
    allowedDomains: text('allowed_domains').array(),
    metadata: jsonb().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_invite_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'course_invite_created_by_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.revokedByProfileId],
      foreignColumns: [profile.id],
      name: 'course_invite_revoked_by_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'course_invite_role_id_fkey'
    }),
    unique('course_invite_token_hash_key').on(table.tokenHash),
    index('idx_course_invite_course_id').on(table.courseId),
    index('idx_course_invite_expires_at').on(table.expiresAt),
    index('idx_course_invite_created_by').on(table.createdByProfileId),
    index('idx_course_invite_revoked_by').on(table.revokedByProfileId)
  ]
);

export const courseInviteAudit = pgTable(
  'course_invite_audit',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    inviteId: uuid('invite_id').notNull(),
    courseId: uuid('course_id').notNull(),
    eventType: courseInviteEventType('event_type').notNull(),
    actorProfileId: uuid('actor_profile_id'),
    targetEmail: varchar('target_email'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    metadata: jsonb().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.inviteId],
      foreignColumns: [courseInvite.id],
      name: 'course_invite_audit_invite_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_invite_audit_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.actorProfileId],
      foreignColumns: [profile.id],
      name: 'course_invite_audit_actor_profile_id_fkey'
    }),
    index('idx_course_invite_audit_invite_id').on(table.inviteId),
    index('idx_course_invite_audit_course_id').on(table.courseId),
    index('idx_course_invite_audit_event_type').on(table.eventType),
    index('idx_course_invite_audit_created_at').on(table.createdAt)
  ]
);

export const organizationInvite = pgTable(
  'organization_invite',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    // Role assigned when invite is accepted (e.g ADMIN, TUTOR)
    roleId: bigint('role_id', { mode: 'number' }).notNull(),
    type: organizationInviteType('type').default('EMAIL').notNull(),
    email: text(),
    tokenHash: text('token_hash').notNull(),
    createdByProfileId: uuid('created_by_profile_id').notNull(),
    acceptedByProfileId: uuid('accepted_by_profile_id'),
    acceptedAt: timestamp('accepted_at', { withTimezone: true, mode: 'string' }),
    revokedByProfileId: uuid('revoked_by_profile_id'),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }).notNull(),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    metadata: jsonb().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organization_invite_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'organization_invite_role_id_fkey'
    }),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'organization_invite_created_by_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.acceptedByProfileId],
      foreignColumns: [profile.id],
      name: 'organization_invite_accepted_by_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.revokedByProfileId],
      foreignColumns: [profile.id],
      name: 'organization_invite_revoked_by_profile_id_fkey'
    }),
    unique('organization_invite_token_hash_key').on(table.tokenHash),
    index('idx_organization_invite_organization_id').on(table.organizationId),
    index('idx_organization_invite_email_org').on(table.email, table.organizationId),
    index('idx_organization_invite_org_lower_email_created_at').using(
      'btree',
      table.organizationId.asc(),
      sql`lower(${table.email})`,
      table.createdAt.desc().nullsFirst()
    ),
    index('idx_organization_invite_expires_at').on(table.expiresAt),
    index('idx_organization_invite_created_by').on(table.createdByProfileId),
    index('idx_organization_invite_accepted_by').on(table.acceptedByProfileId),
    index('idx_organization_invite_revoked_by').on(table.revokedByProfileId)
  ]
);

export const organizationInviteAudit = pgTable(
  'organization_invite_audit',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    inviteId: uuid('invite_id').notNull(),
    organizationId: uuid('organization_id').notNull(),
    eventType: organizationInviteEventType('event_type').notNull(),
    actorProfileId: uuid('actor_profile_id'),
    targetEmail: varchar('target_email'),
    ipAddress: text('ip_address'),
    userAgent: text('user_agent'),
    metadata: jsonb().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.inviteId],
      foreignColumns: [organizationInvite.id],
      name: 'organization_invite_audit_invite_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organization_invite_audit_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.actorProfileId],
      foreignColumns: [profile.id],
      name: 'organization_invite_audit_actor_profile_id_fkey'
    }),
    index('idx_organization_invite_audit_invite_id').on(table.inviteId),
    index('idx_organization_invite_audit_org_id').on(table.organizationId),
    index('idx_organization_invite_audit_event_type').on(table.eventType),
    index('idx_organization_invite_audit_created_at').on(table.createdAt)
  ]
);

/**
 * Lifecycle history for organization memberships — who deactivated, archived or
 * removed whom, when, and off the back of which filter.
 *
 * `memberId` and `profileId` are recorded values, not live references, and
 * carry no foreign key on purpose: the rows that matter most describe members
 * that no longer exist, and a cascade would delete exactly the evidence this
 * table is for. `targetEmail` is the durable identity for those rows.
 */
export const organizationMemberAudit = pgTable(
  'organization_member_audit',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    memberId: bigint('member_id', { mode: 'number' }),
    profileId: uuid('profile_id'),
    targetEmail: varchar('target_email'),
    eventType: organizationMemberEventType('event_type').notNull(),
    actorProfileId: uuid('actor_profile_id'),
    reason: text(),
    /** The filter a bulk action was launched from, so it stays replayable. Empty for per-row actions. */
    filterSnapshot: jsonb('filter_snapshot').default({}).notNull(),
    metadata: jsonb().default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organization_member_audit_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.actorProfileId],
      foreignColumns: [profile.id],
      name: 'organization_member_audit_actor_profile_id_fkey'
    }).onDelete('set null'),
    index('idx_organization_member_audit_org_id').on(table.organizationId),
    index('idx_organization_member_audit_member_id').on(table.memberId),
    index('idx_organization_member_audit_profile_id').on(table.profileId),
    index('idx_organization_member_audit_event_type').on(table.eventType),
    index('idx_organization_member_audit_created_at').on(table.createdAt)
  ]
);

export const lessonVideoProgress = pgTable(
  'lesson_video_progress',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    lessonId: uuid('lesson_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    assetId: text('asset_id').notNull(),
    durationSeconds: integer('duration_seconds'),
    watchedSeconds: integer('watched_seconds').default(0).notNull(),
    furthestSeconds: integer('furthest_seconds').default(0).notNull(),
    lastPositionSeconds: integer('last_position_seconds').default(0).notNull(),
    isComplete: boolean('is_complete').default(false).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'lesson_video_progress_lesson_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'lesson_video_progress_profile_id_fkey'
    }),
    unique('lesson_video_progress_lesson_profile_asset_unique').on(table.lessonId, table.profileId, table.assetId)
  ]
);

export const lessonCompletion = pgTable(
  'lesson_completion',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'lesson_completion_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    lessonId: uuid('lesson_id'),
    profileId: uuid('profile_id'),
    isComplete: boolean('is_complete').default(false),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'lesson_completion_lesson_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'lesson_completion_profile_id_fkey'
    }),
    unique('unique_lesson_profile').on(table.lessonId, table.profileId),
    index('idx_lesson_completion_profile_id_lesson_id').on(table.profileId, table.lessonId)
  ]
);

export const courseActivity = pgTable(
  'course_activity',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    courseId: uuid('course_id').notNull(),
    sectionId: uuid('section_id'),
    kind: activityKind().notNull(),
    title: varchar().notNull(),
    instructions: text(),
    slug: varchar().notNull(),
    order: bigint({ mode: 'number' }).notNull(),
    isUnlocked: boolean('is_unlocked').default(true).notNull(),
    sourceId: uuid('source_id'),
    sourceSyncedAt: timestamp('source_synced_at', { withTimezone: true, mode: 'string' }),
    createdByProfileId: uuid('created_by_profile_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_activity_course_id_fkey'
    }),
    foreignKey({
      columns: [table.sectionId],
      foreignColumns: [courseSection.id],
      name: 'course_activity_section_id_fkey'
    }).onDelete('restrict'),
    foreignKey({
      columns: [table.sourceId],
      foreignColumns: [table.id],
      name: 'course_activity_source_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'course_activity_created_by_profile_id_fkey'
    }).onDelete('set null'),
    index('idx_course_activity_course_id').on(table.courseId),
    index('idx_course_activity_course_slug').on(table.courseId, table.slug),
    index('course_activity_section_id_idx').on(table.sectionId),
    index('course_activity_source_id_idx')
      .on(table.sourceId)
      .where(sql`${table.sourceId} is not null`)
  ]
);

export const activityCompletion = pgTable(
  'activity_completion',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    activityId: uuid('activity_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    isComplete: boolean('is_complete').default(false).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.activityId],
      foreignColumns: [courseActivity.id],
      name: 'activity_completion_activity_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'activity_completion_profile_id_fkey'
    }).onDelete('cascade'),
    unique('activity_completion_activity_profile_key').on(table.activityId, table.profileId),
    index('activity_completion_profile_id_idx').on(table.profileId),
    check('activity_completion_complete_check', sql`${table.isComplete} = (${table.completedAt} IS NOT NULL)`)
  ]
);

export const activityCompletionSideEffect = pgTable(
  'activity_completion_side_effect',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    activityId: uuid('activity_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    certificationPending: boolean('certification_pending').default(true).notNull(),
    compliancePending: boolean('compliance_pending').default(true).notNull(),
    generation: integer().default(0).notNull(),
    attempts: integer().default(0).notNull(),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    lastError: text('last_error'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.activityId],
      foreignColumns: [courseActivity.id],
      name: 'activity_completion_side_effect_activity_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'activity_completion_side_effect_profile_id_fkey'
    }).onDelete('cascade'),
    unique('activity_completion_side_effect_activity_profile_key').on(table.activityId, table.profileId),
    index('activity_completion_side_effect_next_attempt_at_idx').on(table.nextAttemptAt)
  ]
);

export const communityAnswer = pgTable(
  'community_answer',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    questionId: bigint('question_id', { mode: 'number' }),
    body: varchar(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    authorId: bigint('author_id', { mode: 'number' }),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    votes: bigint({ mode: 'number' }),
    authorProfileId: uuid('author_profile_id')
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [organizationmember.id],
      name: 'community_answer_author_id_fkey'
    }),
    foreignKey({
      columns: [table.authorProfileId],
      foreignColumns: [profile.id],
      name: 'community_answer_author_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.questionId],
      foreignColumns: [communityQuestion.id],
      name: 'community_answer_question_id_fkey'
    })
  ]
);

export const communityQuestion = pgTable(
  'community_question',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'community_question_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    title: varchar(),
    body: text(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    authorId: bigint('author_id', { mode: 'number' }),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    votes: bigint({ mode: 'number' }).default(sql`'0'`),
    organizationId: uuid('organization_id'),
    slug: text(),
    authorProfileId: uuid('author_profile_id'),
    courseId: uuid('course_id').notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [organizationmember.id],
      name: 'community_question_author_id_fkey'
    }),
    foreignKey({
      columns: [table.authorProfileId],
      foreignColumns: [profile.id],
      name: 'community_question_author_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'community_question_course_id_fkey'
    }),
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'community_question_organization_id_fkey'
    })
  ]
);

export const courseNewsfeed = pgTable(
  'course_newsfeed',
  {
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    authorId: uuid('author_id'),
    content: text(),
    id: uuid().defaultRandom().primaryKey().notNull(),
    courseId: uuid('course_id'),
    reaction: jsonb()
      .default({ clap: [], smile: [], thumbsup: [], thumbsdown: [] })
      .$type<{ clap: string[]; smile: string[]; thumbsup: string[]; thumbsdown: string[] }>(),
    isPinned: boolean('is_pinned').default(false).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [groupmember.id],
      name: 'course_newsfeed_author_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_newsfeed_course_id_fkey'
    })
  ]
);

export const courseNewsfeedComment = pgTable(
  'course_newsfeed_comment',
  {
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    authorId: uuid('author_id'),
    content: text(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'course_newsfeed_comment_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    courseNewsfeedId: uuid('course_newsfeed_id'),
    parentId: bigint('parent_id', { mode: 'number' }),
    replyToCommentId: bigint('reply_to_comment_id', { mode: 'number' })
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [groupmember.id],
      name: 'course_newsfeed_comment_author_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.courseNewsfeedId],
      foreignColumns: [courseNewsfeed.id],
      name: 'course_newsfeed_comment_course_newsfeed_id_fkey'
    }),
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: 'course_newsfeed_comment_parent_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.replyToCommentId],
      foreignColumns: [table.id],
      name: 'course_newsfeed_comment_reply_to_comment_id_fkey'
    }).onDelete('set null'),
    index('course_newsfeed_comment_parent_id_idx').on(table.parentId),
    index('course_newsfeed_comment_course_newsfeed_id_idx').on(table.courseNewsfeedId)
  ]
);

export const testTenant = pgTable('test_tenant', {
  id: serial().primaryKey().notNull(),
  details: text()
});

export const organizationPlan = pgTable(
  'organization_plan',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'organization_plan_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    activatedAt: timestamp('activated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    orgId: uuid('org_id'),
    planName: plan('plan_name'),
    isActive: boolean('is_active'),
    deactivatedAt: timestamp('deactivated_at', { withTimezone: true, mode: 'string' }),
    paymentFailedAt: timestamp('payment_failed_at', { withTimezone: true, mode: 'string' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    payload: jsonb(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    triggeredBy: bigint('triggered_by', { mode: 'number' }),
    provider: text().default('lmz'),
    subscriptionId: text('subscription_id')
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'organization_plan_org_id_fkey'
    }),
    foreignKey({
      columns: [table.triggeredBy],
      foreignColumns: [organizationmember.id],
      name: 'organization_plan_triggered_by_fkey'
    }),
    unique('organization_plan_subscription_id_key').on(table.subscriptionId),
    index('idx_organization_plan_org_id').on(table.orgId)
  ]
);

export const organizationAddon = pgTable(
  'organization_addon',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'organization_addon_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    subscriptionId: text('subscription_id').notNull(),
    productId: text('product_id').notNull(),
    limitKey: text('limit_key').notNull(),
    amountPerUnit: bigint('amount_per_unit', { mode: 'number' }).notNull(),
    quantity: integer().default(1).notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    currentPeriodEnd: timestamp('current_period_end', { withTimezone: true, mode: 'string' }),
    payload: jsonb(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'organization_addon_org_id_fkey'
    }).onDelete('cascade'),
    unique('organization_addon_subscription_id_key').on(table.subscriptionId),
    index('idx_organization_addon_org_id').on(table.orgId),
    check('organization_addon_quantity_positive', sql`${table.quantity} > 0`),
    check('organization_addon_amount_positive', sql`${table.amountPerUnit} > 0`)
  ]
);

export const orgEntitlementOverride = pgTable(
  'org_entitlement_override',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'org_entitlement_override_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    limitKey: text('limit_key').notNull(),
    amount: bigint({ mode: 'number' }).notNull(),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }),
    note: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'org_entitlement_override_org_id_fkey'
    }).onDelete('cascade'),
    index('idx_org_entitlement_override_org_id').on(table.orgId),
    check('org_entitlement_override_amount_positive', sql`${table.amount} > 0`)
  ]
);

/** Bought transcription minutes, held on the account root and shared by every organization in the account. */
export const transcriptionMinuteBalance = pgTable(
  'transcription_minute_balance',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'transcription_minute_balance_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    purchasedMinutes: integer('purchased_minutes').notNull().default(0),
    welcomeGrantedAt: timestamp('welcome_granted_at', { withTimezone: true, mode: 'string' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'transcription_minute_balance_org_id_fkey'
    }).onDelete('cascade'),
    unique('transcription_minute_balance_org_id_key').on(table.orgId),
    check('transcription_minute_balance_purchased_non_negative', sql`${table.purchasedMinutes} >= 0`)
  ]
);

export const transcriptionMinutePurchase = pgTable(
  'transcription_minute_purchase',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'transcription_minute_purchase_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    triggeredBy: uuid('triggered_by'),
    provider: text().notNull().default('polar'),
    providerOrderId: text('provider_order_id').notNull(),
    productId: text('product_id').notNull(),
    minutes: integer().notNull(),
    amountCents: integer('amount_cents').notNull().default(0),
    currency: text().notNull().default('USD'),
    payload: jsonb(),
    refundedAt: timestamp('refunded_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'transcription_minute_purchase_org_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.triggeredBy],
      foreignColumns: [profile.id],
      name: 'transcription_minute_purchase_triggered_by_fkey'
    }).onDelete('set null'),
    unique('transcription_minute_purchase_provider_order_id_key').on(table.providerOrderId),
    index('idx_transcription_minute_purchase_org_created').on(table.orgId, table.createdAt),
    check('transcription_minute_purchase_minutes_positive', sql`${table.minutes} > 0`)
  ]
);

/**
 * One row per transcription run that reached the provider, charged once from the month's included minutes and then
 * from bought minutes. `unpaidMinutes` is what neither covered when the run finished.
 */
export const transcriptionUsage = pgTable(
  'transcription_usage',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'transcription_usage_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id'),
    accountOrgId: uuid('account_org_id').notNull(),
    mediaJobId: uuid('media_job_id').notNull(),
    assetId: uuid('asset_id'),
    triggeredBy: uuid('triggered_by'),
    durationSeconds: integer('duration_seconds').notNull(),
    minutes: integer().notNull(),
    allowanceMinutes: integer('allowance_minutes').notNull().default(0),
    purchasedMinutes: integer('purchased_minutes').notNull().default(0),
    unpaidMinutes: integer('unpaid_minutes').notNull().default(0),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'transcription_usage_org_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.accountOrgId],
      foreignColumns: [organization.id],
      name: 'transcription_usage_account_org_id_fkey'
    }).onDelete('cascade'),
    unique('transcription_usage_media_job_id_key').on(table.mediaJobId),
    index('idx_transcription_usage_account_created').on(table.accountOrgId, table.createdAt)
  ]
);

export const earlyAdopterClaim = pgTable(
  'early_adopter_claim',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'early_adopter_claim_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    tokenHash: text('token_hash').notNull(),
    polarSubscriptionId: text('polar_subscription_id').notNull(),
    polarCustomerId: text('polar_customer_id'),
    polarCheckoutId: text('polar_checkout_id'),
    email: text().notNull(),
    status: earlyAdopterClaimStatus().default('pending').notNull(),
    claimedOrgId: uuid('claimed_org_id'),
    claimedByProfileId: uuid('claimed_by_profile_id'),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }).notNull(),
    reminderSentAt: timestamp('reminder_sent_at', { withTimezone: true, mode: 'string' }),
    payload: jsonb(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    claimedAt: timestamp('claimed_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.claimedOrgId],
      foreignColumns: [organization.id],
      name: 'early_adopter_claim_claimed_org_id_fkey'
    }),
    foreignKey({
      columns: [table.claimedByProfileId],
      foreignColumns: [profile.id],
      name: 'early_adopter_claim_claimed_by_profile_id_fkey'
    }),
    unique('early_adopter_claim_token_hash_key').on(table.tokenHash),
    unique('early_adopter_claim_polar_subscription_id_key').on(table.polarSubscriptionId),
    index('idx_early_adopter_claim_status_created_at').on(table.status, table.createdAt)
  ]
);

/**
 * Single row holding this install's anonymous ID, reported in self-hosted usage pings.
 */
export const instance = pgTable(
  'instance',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    singleton: boolean().default(true).notNull(),
    firstReportedAt: timestamp('first_reported_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    unique('instance_singleton_key').on(table.singleton),
    check('instance_singleton_check', sql`${table.singleton}`)
  ]
);

/** @deprecated Localized note content lives in `block_locale`. */
export const lessonLanguage = pgTable(
  'lesson_language',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'lesson_language_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    content: text(),
    lessonId: uuid('lesson_id').defaultRandom(),
    locale: locale().default('en'),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'public_lesson_language_lesson_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    index('idx_lesson_language_on_lesson_id_locale').on(table.lessonId, table.locale)
  ]
);

/**
 * One row per *editing session*, not per save. Autosave coalesces consecutive
 * edits by the same author into the newest unsealed row (see
 * `recordLessonLanguageVersion` in `@cio/core/services/lesson-version`), so a
 * long writing session produces one entry instead of one per keystroke pause.
 *
 * `old_content` is deliberately absent: the previous row's `new_content` is the
 * old content, so storing both would persist every document twice. The
 * `lesson_versions` view derives it with a window function.
 */
export const lessonLanguageHistory = pgTable(
  'lesson_language_history',
  {
    id: serial().primaryKey().notNull(),
    lessonLanguageId: integer('lesson_language_id'),
    newContent: text('new_content'),
    /** `auto` rows are prunable by retention; `manual` and `publish` are kept forever. */
    kind: lessonVersionKind().default('auto').notNull(),
    /** Optional author-supplied name for a milestone version. */
    label: text(),
    authorId: uuid('author_id'),
    /** First edit in the session this row represents. */
    sessionStartedAt: timestamp('session_started_at', { mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    /** Last edit in the session; the row's user-visible time. */
    timestamp: timestamp({ mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    /** How many saves were coalesced into this session. */
    editCount: integer('edit_count').default(1).notNull(),
    /** Sealed rows are never extended. Set by an explicit save and by publishing. */
    isSealed: boolean('is_sealed').default(false).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonLanguageId],
      foreignColumns: [lessonLanguage.id],
      name: 'public_lesson_language_history_lesson_language_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [profile.id],
      name: 'lesson_language_history_author_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    index('lesson_language_history_language_timestamp_idx').using(
      'btree',
      table.lessonLanguageId.asc(),
      table.timestamp.desc()
    )
  ]
);

export const block = pgTable(
  'block',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    type: varchar().notNull(),
    schemaVersion: integer('schema_version').default(1).notNull(),
    data: jsonb().default({}).notNull().$type<Record<string, unknown>>(),
    version: integer().default(1).notNull(),
    createdBy: uuid('created_by'),
    sourceId: uuid('source_id').references((): AnyPgColumn => block.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    /** Set when the block left its last lesson; the maintenance job purges it after the retention window. */
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'block_organization_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.createdBy],
      foreignColumns: [profile.id],
      name: 'block_created_by_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    index('block_organization_type_idx').on(table.organizationId, table.type),
    index('block_source_id_idx')
      .on(table.sourceId)
      .where(sql`${table.sourceId} is not null`),
    index('block_deleted_at_idx')
      .on(table.deletedAt)
      .where(sql`${table.deletedAt} is not null`)
  ]
);

export const blockPlacement = pgTable(
  'block_placement',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    lessonId: uuid('lesson_id'),
    kbPageId: uuid('kb_page_id'),
    blockId: uuid('block_id').notNull(),
    position: text().notNull(),
    required: boolean().default(false).notNull(),
    watchThreshold: integer('watch_threshold'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'block_placement_lesson_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.blockId],
      foreignColumns: [block.id],
      name: 'block_placement_block_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'block_placement_kb_page_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    unique('block_placement_lesson_position_unique').on(table.lessonId, table.position),
    unique('block_placement_lesson_block_unique').on(table.lessonId, table.blockId),
    unique('block_placement_kb_page_position_unique').on(table.kbPageId, table.position),
    unique('block_placement_kb_page_block_unique').on(table.kbPageId, table.blockId),
    index('block_placement_block_id_idx').on(table.blockId),
    check('block_placement_one_owner_check', sql`num_nonnulls(${table.lessonId}, ${table.kbPageId}) = 1`)
  ]
);

export const blockLocale = pgTable(
  'block_locale',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'block_locale_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    blockId: uuid('block_id').notNull(),
    locale: locale().default('en').notNull(),
    content: text(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.blockId],
      foreignColumns: [block.id],
      name: 'block_locale_block_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    unique('block_locale_block_locale_unique').on(table.blockId, table.locale)
  ]
);

/**
 * One row per editing session of a block's localized content, with the same
 * coalescing rules `lesson_language_history` used. `old_content` is derived by
 * the `block_versions` view from the previous row.
 */
export const blockLocaleHistory = pgTable(
  'block_locale_history',
  {
    id: serial().primaryKey().notNull(),
    blockLocaleId: bigint('block_locale_id', { mode: 'number' }).notNull(),
    newContent: text('new_content'),
    kind: lessonVersionKind().default('auto').notNull(),
    label: text(),
    authorId: uuid('author_id'),
    sessionStartedAt: timestamp('session_started_at', { mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    timestamp: timestamp({ mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    editCount: integer('edit_count').default(1).notNull(),
    isSealed: boolean('is_sealed').default(false).notNull(),
    source: varchar().default('editor').notNull().$type<TBlockChangeSource>(),
    clientName: varchar('client_name', { length: 120 }),
    changeSetId: uuid('change_set_id')
  },
  (table) => [
    foreignKey({
      columns: [table.blockLocaleId],
      foreignColumns: [blockLocale.id],
      name: 'block_locale_history_block_locale_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [profile.id],
      name: 'block_locale_history_author_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    index('block_locale_history_locale_timestamp_idx').using(
      'btree',
      table.blockLocaleId.asc(),
      table.timestamp.desc()
    ),
    index('block_locale_history_change_set_idx')
      .on(table.changeSetId)
      .where(sql`${table.changeSetId} is not null`)
  ]
);

/** One placed block as recorded in a lesson revision. */
export interface TLessonRevisionPlacement {
  placementId: string;
  blockId: string;
  type: string;
  position: string;
  required: boolean;
  watchThreshold: number | null;
  data: Record<string, unknown>;
}

/**
 * The ordered block list of a lesson after a structural change (a block added, removed, moved,
 * detached, or its data or placement settings changed). Text lives in `block_locale_history`;
 * together they rebuild the lesson as it was at any moment.
 */
export const lessonRevision = pgTable(
  'lesson_revision',
  {
    id: serial().primaryKey().notNull(),
    lessonId: uuid('lesson_id').notNull(),
    placements: jsonb().notNull().$type<TLessonRevisionPlacement[]>(),
    authorId: uuid('author_id'),
    source: varchar().default('editor').notNull().$type<TBlockChangeSource>(),
    clientName: varchar('client_name', { length: 120 }),
    changeSetId: uuid('change_set_id'),
    sessionStartedAt: timestamp('session_started_at', { mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    timestamp: timestamp({ mode: 'string' })
      .default(sql`CURRENT_TIMESTAMP`)
      .notNull(),
    editCount: integer('edit_count').default(1).notNull(),
    isSealed: boolean('is_sealed').default(false).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'lesson_revision_lesson_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [profile.id],
      name: 'lesson_revision_author_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    index('lesson_revision_lesson_timestamp_idx').using('btree', table.lessonId.asc(), table.timestamp.desc()),
    index('lesson_revision_change_set_idx')
      .on(table.changeSetId)
      .where(sql`${table.changeSetId} is not null`)
  ]
);

export const organizationmember = pgTable(
  'organizationmember',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'organizationmember_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    organizationId: uuid('organization_id').notNull(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    roleId: bigint('role_id', { mode: 'number' }).notNull(),
    profileId: uuid('profile_id'),
    email: text(),
    verified: boolean().default(false),
    status: organizationMemberStatus().default('ACTIVE').notNull(),
    statusChangedAt: timestamp('status_changed_at', { withTimezone: true, mode: 'string' }),
    statusChangedBy: uuid('status_changed_by'),
    /**
     * Denormalized "last did anything in this org" timestamp. Maintained on
     * page-event ingest and reconciled nightly from `analytics_page_event`,
     * `lesson_completion` and `activity_completion`. Filtering 20k-row rosters
     * against the raw event table does not hold up, which is why this column
     * exists at all.
     */
    lastActiveAt: timestamp('last_active_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organizationmember_organization_id_fkey'
    }),
    foreignKey({
      columns: [table.statusChangedBy],
      foreignColumns: [profile.id],
      name: 'organizationmember_status_changed_by_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'organizationmember_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'organizationmember_role_id_fkey'
    }),
    index('idx_organizationmember_profile_org').on(table.profileId, table.organizationId),
    index('idx_orgmember_org_role_status').on(table.organizationId, table.roleId, table.status),
    index('idx_orgmember_org_last_active').on(table.organizationId, table.lastActiveAt),
    uniqueIndex('organizationmember_org_profile_unique')
      .on(table.organizationId, table.profileId)
      .where(sql`${table.profileId} IS NOT NULL`),
    uniqueIndex('organizationmember_org_email_unique')
      .on(table.organizationId, table.email)
      .where(sql`${table.email} IS NOT NULL`)
  ]
);

export const organizationmemberEmailNotifications = pgTable(
  'organizationmember_email_notifications',
  {
    organizationMemberId: bigint('organization_member_id', { mode: 'number' }).primaryKey().notNull(),
    newStudent: boolean('new_student').default(true).notNull(),
    newSubmission: boolean('new_submission').default(true).notNull(),
    gradingResult: boolean('grading_result').default(true).notNull(),
    newsfeed: boolean('newsfeed').default(true).notNull(),
    quizAssigned: boolean('quiz_assigned').default(true).notNull(),
    cohortReminder: boolean('cohort_reminder').default(true).notNull(),
    session: boolean('session').default(true).notNull(),
    courseCompletion: boolean('course_completion').default(true).notNull(),
    templateShared: boolean('template_shared').default(true).notNull(),
    kbComments: boolean('kb_comments').default(true).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationMemberId],
      foreignColumns: [organizationmember.id],
      name: 'organizationmember_email_notifications_organization_member_id_fkey'
    }).onDelete('cascade')
  ]
);

export const question = pgTable(
  'question',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'question_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    questionTypeId: bigint('question_type_id', { mode: 'number' }).notNull(),
    title: varchar().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    exerciseId: uuid('exercise_id').notNull(),
    exerciseSectionId: uuid('exercise_section_id'),
    name: uuid().default(sql`gen_random_uuid()`),
    points: doublePrecision(),
    settings: jsonb().default({}),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    order: bigint({ mode: 'number' })
  },
  (table) => [
    foreignKey({
      columns: [table.exerciseId],
      foreignColumns: [exercise.id],
      name: 'question_exercise_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.exerciseSectionId],
      foreignColumns: [exerciseSection.id],
      name: 'question_exercise_section_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.questionTypeId],
      foreignColumns: [questionType.id],
      name: 'question_question_type_id_fkey'
    }),
    index('idx_question_exercise_id').on(table.exerciseId)
  ]
);

export const questionAnswer = pgTable(
  'question_answer',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'question_answer_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    answerData: jsonb('answer_data').$type<AnswerData | null>(),
    /** @deprecated Use answer_data instead. Kept for backwards compatibility. */
    answers: varchar().array(),
    /** @deprecated Use answer_data instead. Kept for backwards compatibility. */
    openAnswer: text('open_answer'),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    questionId: bigint('question_id', { mode: 'number' }).notNull(),
    groupMemberId: uuid('group_member_id'),
    submissionId: uuid('submission_id'),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    point: bigint({ mode: 'number' }).default(sql`'0'`)
  },
  (table) => [
    foreignKey({
      columns: [table.groupMemberId],
      foreignColumns: [groupmember.id],
      name: 'question_answer_group_member_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.questionId],
      foreignColumns: [question.id],
      name: 'question_answer_question_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.submissionId],
      foreignColumns: [submission.id],
      name: 'question_answer_submission_id_fkey'
    }).onDelete('cascade'),
    index('idx_question_answer_submission_id').on(table.submissionId)
  ]
);

/**
 * Exercise question kinds (`typename` matches `@cio/question-types` keys). Expected ids:
 * 1 RADIO, 2 CHECKBOX, 3 TEXTAREA, 4 TRUE_FALSE, 5 SHORT_ANSWER, 6 NUMERIC, 7 FILL_BLANK,
 * 8 FILE_UPLOAD, 9 ORDERING, 10 LINK, 11 WORD_BANK, 12 STAR, 13 VIDEO_RECORDING, 14 THUMBS.
 * Disabled (no DB row): 15 MATCHING, 16 HOTSPOT.
 */
export const questionType = pgTable(
  'question_type',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'question_type_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    label: varchar().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    typename: varchar()
  },
  () => []
);

export const role = pgTable(
  'role',
  {
    type: varchar().notNull(),
    description: varchar(),
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'role_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  () => []
);

export const waitinglist = pgTable(
  'waitinglist',
  {
    // You can use { mode: "bigint" } if numbers are exceeding js number limitations
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'waitinglist_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    email: varchar().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  (table) => [unique('constraint_name').on(table.email)]
);

export const organization = pgTable(
  'organization',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    name: varchar().notNull(),
    siteName: text(),
    avatarUrl: text('avatar_url'),
    settings: jsonb().default({}).$type<{
      signup?: {
        inviteOnly?: boolean;
      };
      internalEnrollmentOnly?: boolean;
      language?: {
        locale?: (typeof locale.enumValues)[number];
        enforced?: boolean;
      };
      studentLimitNotified?: {
        half?: boolean;
        reached?: boolean;
      };
      emailNotifications?: {
        newStudent?: boolean;
        newSubmission?: boolean;
        gradingResult?: boolean;
        newsfeed?: boolean;
        quizAssigned?: boolean;
        cohortReminder?: boolean;
        session?: boolean;
        enrollmentWelcome?: boolean;
        courseCompletion?: boolean;
        templateShared?: boolean;
        kbComments?: boolean;
      };
      kb?: {
        defaultVisibility?: 'private' | 'team';
        welcomePage?: 'created' | 'skipped';
        welcomePageId?: string;
        site?: {
          layout?: string;
          theme?: string | null;
          accent?: string | null;
          breadcrumbs?: string;
        };
      };
      analytics?: {
        studentTarget?: number | null;
      };
    }>(),
    landingpage: jsonb().default({}).$type<{
      header?: {
        title: string;
        titleHighlight: string;
        subtitle: string;
        action: {
          label: string;
          link: string;
          redirect: boolean;
        };
        banner: {
          video: string;
          image: string;
          type: string;
          show: boolean;
        };
        background: {
          image: string;
          show: boolean;
        };
        show: boolean;
      };
      aboutUs?: {
        title: string;
        content: string;
        imageUrl: string;
        show: boolean;
      };
      courses?: {
        title: string;
        titleHighlight: string;
        subtitle: string;
        show: boolean;
      };
      faq?: {
        title: string;
        questions: Array<{
          id: number;
          title: string;
          content: string;
        }>;
        show: boolean;
      };
      contact?: {
        title: string;
        titleHighlight: string;
        subtitle: string;
        address: string;
        phone: string;
        email: string;
        show: boolean;
      };
      mailinglist?: {
        title: string;
        subtitle: string;
        buttonLabel: string;
        show: boolean;
      };
      customLinks?: {
        show: boolean;
        links: Array<{
          id: number;
          label: string;
          url: string;
          openInNewTab: boolean;
        }>;
      };
      /** Legacy social URLs-only footer block */
      footer?:
        | {
            facebook?: string;
            instagram?: string;
            twitter?: string;
            linkedin?: string;
            show?: boolean;
          }
        | {
            brand: {
              tagline?: string;
              copyright?: string;
              socials: Array<{ platform: string; href: string }>;
            };
            columns: Array<{
              id: string;
              heading: string;
              links: Array<{ label: string; href: string }>;
              cta?: { label: string; href: string };
            }>;
            bottom?: {
              text?: string;
              links: Array<{ label: string; href: string }>;
            };
          };
      /** Current landing JSON shape (stored alongside legacy keys above) */
      theme?: string;
      hero?: Record<string, unknown>;
      navItems?: Array<{ label: string; href: string }>;
      footerLinks?: Array<{ label: string; href: string }>;
      footerText?: string;
      embed?: Record<string, unknown>;
      callout?: Record<string, unknown>;
      links?: Record<string, unknown>;
      helpSiteLink?: { enabled: boolean; label: string };
    }>(),
    theme: text().default('blue'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    customization: json()
      .default({
        apps: { comments: true },
        course: { grading: true, newsfeed: true },
        dashboard: { exercise: true, community: true, bannerText: '', bannerImage: '' }
      })
      .$type<{
        dashboard: {
          community: boolean;
          exercise: boolean;
          bannerImage: string;
          bannerText: string;
        };
        course: {
          newsfeed: boolean;
          grading: boolean;
        };
        apps: {
          comments: boolean;
        };
        auth?: {
          backgroundImage: string;
        };
        catalog?: {
          hideFreePrice: boolean;
        };
      }>()
      .notNull(),
    isRestricted: boolean('is_restricted').default(false).notNull(),
    customCode: text(),
    customDomain: text(),
    favicon: text(),
    isCustomDomainVerified: boolean().default(false),
    disableSignup: boolean('disable_signup').default(false),
    disableSignupMessage: text('disable_signup_message'),
    disableEmailPassword: boolean('disable_email_password').default(false),
    disableGoogleAuth: boolean('disable_google_auth').default(false),
    parentOrganizationId: uuid('parent_organization_id'),
    readOnlyUntil: timestamp('read_only_until', { withTimezone: true, mode: 'string' }),
    studentLockAt: timestamp('student_lock_at', { withTimezone: true, mode: 'string' }),
    studentHomePath: text('student_home_path'),
    transcriptionEnabled: boolean('transcription_enabled').default(false).notNull(),
    studentHomeCourseId: uuid('student_home_course_id').references((): AnyPgColumn => course.id, {
      onDelete: 'set null'
    }),
    aiTutorSettings: jsonb('ai_tutor_settings')
      .default({
        enabled: true,
        persona: 'encouraging',
        customPersona: '',
        responseLength: 'medium',
        welcomeMessage: '',
        disclaimerFooter: 'I am an AI tutor, not your instructor.',
        thingsToSay: '',
        thingsNotToSay: '',
        forbiddenTopics: [],
        groundingScope: 'course',
        requireCitations: true,
        assessmentMode: 'hint_only',
        revealSolutionsAfterAttempts: 3,
        codePolicy: 'hints_only',
        blockOffTopic: true,
        profanityFilter: true,
        escalation: { enabled: false, email: '' }
      })
      .$type<{
        enabled: boolean;
        persona: 'friendly' | 'formal' | 'encouraging' | 'socratic' | 'custom';
        customPersona: string;
        responseLength: 'short' | 'medium' | 'long';
        welcomeMessage: string;
        disclaimerFooter: string;
        thingsToSay: string;
        thingsNotToSay: string;
        forbiddenTopics: string[];
        groundingScope: 'lesson' | 'course' | 'organization';
        requireCitations: boolean;
        assessmentMode: 'direct_answer' | 'hint_only' | 'block_during_exercise';
        revealSolutionsAfterAttempts: number;
        codePolicy: 'allowed' | 'hints_only' | 'forbidden';
        blockOffTopic: boolean;
        profanityFilter: boolean;
        escalation: { enabled: boolean; email: string };
      }>()
      .notNull()
  },
  (table) => [
    unique('organization_siteName_key').on(table.siteName),
    unique('organization_customDomain_key').on(table.customDomain),
    foreignKey({
      columns: [table.parentOrganizationId],
      foreignColumns: [table.id],
      name: 'organization_parent_organization_id_fkey'
    }).onDelete('set null'),
    check(
      'organization_student_home_single_destination',
      sql`${table.studentHomePath} IS NULL OR ${table.studentHomeCourseId} IS NULL`
    ),
    index('idx_organization_parent_id').on(table.parentOrganizationId)
  ]
);

export const organizationStudentEmailTemplate = pgTable(
  'organization_student_email_template',
  {
    organizationId: uuid('organization_id').notNull(),
    emailId: varchar('email_id').notNull(),
    subject: text(),
    locale: locale().notNull(),
    content: text().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    primaryKey({ columns: [table.organizationId, table.emailId, table.locale] }),
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'organization_student_email_template_organization_id_fkey'
    }).onDelete('cascade')
  ]
);

export const tagGroup = pgTable(
  'tag_group',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar().notNull(),
    slug: text().notNull(),
    description: text(),
    order: integer().default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'tag_group_organization_id_fkey'
    }).onDelete('cascade'),
    index('idx_tag_group_organization_id').on(table.organizationId),
    unique('tag_group_org_slug_key').on(table.organizationId, table.slug)
  ]
);

export const tag = pgTable(
  'tag',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    groupId: uuid('group_id').notNull(),
    name: varchar().notNull(),
    slug: text().notNull(),
    description: text(),
    color: varchar().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'tag_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.groupId],
      foreignColumns: [tagGroup.id],
      name: 'tag_group_id_fkey'
    }).onDelete('cascade'),
    index('idx_tag_organization_id').on(table.organizationId),
    index('idx_tag_group_id').on(table.groupId),
    unique('tag_org_slug_key').on(table.organizationId, table.slug)
  ]
);

export const tagAssignment = pgTable(
  'tag_assignment',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    tagId: uuid('tag_id').notNull(),
    courseId: uuid('course_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.tagId],
      foreignColumns: [tag.id],
      name: 'tag_assignment_tag_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'tag_assignment_course_id_fkey'
    }).onDelete('cascade'),
    index('idx_tag_assignment_tag_id').on(table.tagId),
    index('idx_tag_assignment_course_id').on(table.courseId),
    unique('tag_assignment_tag_course_key').on(table.tagId, table.courseId)
  ]
);

export const widget = pgTable(
  'widget',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar({ length: 120 }).notNull(),
    status: widgetStatus('status').default('DRAFT').notNull(),
    layoutType: widgetLayoutType('layout_type').default('card_grid').notNull(),
    selectionMode: widgetSelectionMode('selection_mode').default('manual').notNull(),
    publicKey: varchar('public_key', { length: 64 }).notNull(),
    config: jsonb('config')
      .default(sql`'{}'::jsonb`)
      .notNull(),
    hasUnpublishedChanges: boolean('has_unpublished_changes').default(false).notNull(),
    latestPublishedVersionId: uuid('latest_published_version_id'),
    createdByUserId: uuid('created_by_user_id').notNull(),
    updatedByUserId: uuid('updated_by_user_id'),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'widget_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByUserId],
      foreignColumns: [user.id],
      name: 'widget_created_by_user_id_fkey'
    }).onDelete('restrict'),
    foreignKey({
      columns: [table.updatedByUserId],
      foreignColumns: [user.id],
      name: 'widget_updated_by_user_id_fkey'
    }).onDelete('set null'),
    index('idx_widget_organization_id').on(table.organizationId),
    index('idx_widget_status').on(table.status),
    unique('widget_public_key_key').on(table.publicKey)
  ]
);

export const widgetCourse = pgTable(
  'widget_course',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    widgetId: uuid('widget_id').notNull(),
    courseId: uuid('course_id').notNull(),
    order: integer().default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.widgetId],
      foreignColumns: [widget.id],
      name: 'widget_course_widget_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'widget_course_course_id_fkey'
    }).onDelete('cascade'),
    index('idx_widget_course_widget_id').on(table.widgetId),
    index('idx_widget_course_course_id').on(table.courseId),
    unique('widget_course_widget_course_key').on(table.widgetId, table.courseId)
  ]
);

export const widgetVersion = pgTable(
  'widget_version',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    widgetId: uuid('widget_id').notNull(),
    version: integer().notNull(),
    configSnapshot: jsonb('config_snapshot')
      .default(sql`'{}'::jsonb`)
      .notNull(),
    payloadSnapshot: jsonb('payload_snapshot')
      .default(sql`'{}'::jsonb`)
      .notNull(),
    runtimeManifest: jsonb('runtime_manifest')
      .default(sql`'{}'::jsonb`)
      .notNull(),
    rolledBackFromVersionId: uuid('rolled_back_from_version_id'),
    publishedByUserId: uuid('published_by_user_id').notNull(),
    publishedAt: timestamp('published_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.widgetId],
      foreignColumns: [widget.id],
      name: 'widget_version_widget_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.publishedByUserId],
      foreignColumns: [user.id],
      name: 'widget_version_published_by_user_id_fkey'
    }).onDelete('restrict'),
    foreignKey({
      columns: [table.rolledBackFromVersionId],
      foreignColumns: [table.id],
      name: 'widget_version_rolled_back_from_version_id_fkey'
    }).onDelete('set null'),
    index('idx_widget_version_widget_id').on(table.widgetId),
    unique('widget_version_widget_version_key').on(table.widgetId, table.version)
  ]
);

export const dashOrgStats = pgView('dash_org_stats', {
  orgId: uuid('org_id'),
  // You can use { mode: "bigint" } if numbers are exceeding js number limitations
  noOfCourses: bigint('no_of_courses', { mode: 'number' }),
  // You can use { mode: "bigint" } if numbers are exceeding js number limitations
  enrolledStudents: bigint('enrolled_students', { mode: 'number' })
}).as(
  sql`SELECT gp.organization_id AS org_id, count(DISTINCT course.id) AS no_of_courses, count(DISTINCT gm.profile_id) AS enrolled_students FROM course JOIN "group" gp ON gp.id = course.group_id LEFT JOIN groupmember gm ON gm.group_id = gp.id AND gm.role_id = 3 WHERE course.status = 'ACTIVE'::text GROUP BY gp.organization_id`
);

/**
 * Reader-facing shape of lesson version history. `old_content` is derived from
 * the previous snapshot of the same lesson language rather than stored, and the
 * author is joined in so the history panel doesn't need a second round trip.
 */
export const lessonVersions = pgView('lesson_versions', {
  id: integer(),
  oldContent: text('old_content'),
  newContent: text('new_content'),
  kind: lessonVersionKind(),
  label: text(),
  sessionStartedAt: timestamp('session_started_at', { mode: 'string' }),
  timestamp: timestamp({ mode: 'string' }),
  editCount: integer('edit_count'),
  isSealed: boolean('is_sealed'),
  authorId: uuid('author_id'),
  authorName: text('author_name'),
  authorAvatarUrl: text('author_avatar_url'),
  locale: locale(),
  lessonId: uuid('lesson_id')
}).as(
  sql`SELECT llh.id, lag(llh.new_content) OVER (PARTITION BY llh.lesson_language_id ORDER BY llh."timestamp", llh.id) AS old_content, llh.new_content, llh.kind, llh.label, llh.session_started_at, llh."timestamp", llh.edit_count, llh.is_sealed, llh.author_id, p.fullname AS author_name, p.avatar_url AS author_avatar_url, ll.locale, ll.lesson_id FROM lesson_language_history llh JOIN lesson_language ll ON ll.id = llh.lesson_language_id LEFT JOIN profile p ON p.id = llh.author_id`
);

export const blockVersions = pgView('block_versions', {
  id: integer(),
  oldContent: text('old_content'),
  newContent: text('new_content'),
  kind: lessonVersionKind(),
  label: text(),
  sessionStartedAt: timestamp('session_started_at', { mode: 'string' }),
  timestamp: timestamp({ mode: 'string' }),
  editCount: integer('edit_count'),
  isSealed: boolean('is_sealed'),
  authorId: uuid('author_id'),
  authorName: text('author_name'),
  authorAvatarUrl: text('author_avatar_url'),
  locale: locale(),
  blockId: uuid('block_id'),
  source: varchar().$type<TBlockChangeSource>(),
  clientName: varchar('client_name', { length: 120 }),
  changeSetId: uuid('change_set_id')
}).as(
  sql`SELECT bh.id, lag(bh.new_content) OVER (PARTITION BY bh.block_locale_id ORDER BY bh."timestamp", bh.id) AS old_content, bh.new_content, bh.kind, bh.label, bh.session_started_at, bh."timestamp", bh.edit_count, bh.is_sealed, bh.author_id, p.fullname AS author_name, p.avatar_url AS author_avatar_url, bl.locale, bl.block_id, bh.source, bh.client_name, bh.change_set_id FROM block_locale_history bh JOIN block_locale bl ON bl.id = bh.block_locale_id LEFT JOIN profile p ON p.id = bh.author_id`
);

export const exerciseTemplate = pgTable('exercise_template', {
  id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
    name: 'exercise_template_id_seq',
    startWith: 1,
    increment: 1,
    minValue: 1,
    cache: 1
  }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  title: text(),
  description: text(),
  tag: text(),
  questionnaire: jsonb().default({}).$type<{
    questions: [
      {
        title: string;
        name: string;
        points: number;
        order: number;
        question_type: {
          id: number;
          label: string;
        };
        options: [
          {
            label: string;
            is_correct: boolean;
          },
          {
            label: string;
            is_correct: boolean;
          },
          {
            label: string;
            is_correct: boolean;
          }
        ];
      }
    ];
  }>()
});

// Organization SSO provider type (our app enum for display/categorization)
export const organizationSsoProviderType = pgEnum('SSO_PROVIDER', ['OKTA', 'GOOGLE_WORKSPACE', 'AUTH0']);

// Organization Auth Policy - stores SSO policies per org
export const organizationAuthPolicy = pgTable(
  'organization_auth_policy',
  {
    organizationId: uuid('organization_id')
      .notNull()
      .primaryKey()
      .references(() => organization.id, { onDelete: 'cascade' }),
    forceSso: boolean('force_sso').default(false).notNull(),
    autoJoinSsoDomains: boolean('auto_join_sso_domains').default(false).notNull(),
    breakGlassEnabled: boolean('break_glass_enabled').default(true).notNull(),
    defaultRoleId: bigint('default_role_id', { mode: 'number' })
      .default(sql`'3'`)
      .notNull(),
    roleMapping: jsonb('role_mapping').default({}).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.defaultRoleId],
      foreignColumns: [role.id],
      name: 'organization_auth_policy_default_role_id_fkey'
    })
  ]
);

// Organization SSO Config - metadata for SSO connections (Better Auth stores the actual config)
export const organizationSsoConfig = pgTable(
  'organization_sso_config',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .unique()
      .references(() => organization.id, { onDelete: 'cascade' }),
    betterAuthProviderId: text('better_auth_provider_id').notNull(),
    provider: organizationSsoProviderType().notNull(),
    displayName: text('display_name').notNull(),
    domain: text().notNull(),
    isActive: boolean('is_active').default(false).notNull(),
    createdByProfileId: uuid('created_by_profile_id')
      .notNull()
      .references(() => profile.id),
    updatedByProfileId: uuid('updated_by_profile_id').references(() => profile.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    index('idx_organization_sso_config_org_id').on(table.organizationId),
    index('idx_organization_sso_config_domain').on(table.domain),
    index('idx_organization_sso_config_provider_id').on(table.betterAuthProviderId)
  ]
);

export const organizationTokenAuth = pgTable(
  'organization_token_auth',
  {
    id: uuid('id')
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .unique()
      .references(() => organization.id, { onDelete: 'cascade' }),
    signingSecret: text('signing_secret').notNull(),
    isActive: boolean('is_active').default(false).notNull(),
    createdByProfileId: uuid('created_by_profile_id')
      .notNull()
      .references(() => profile.id),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [index('idx_organization_token_auth_org_id').on(table.organizationId)]
);

/**
 * Binds an external app's stable user id (`sub`) to a ClassroomIO user, per org.
 * Token exchange keys off this, not the email, so one org's secret can never sign
 * in a user it has not provisioned.
 */
export const organizationTokenAuthIdentity = pgTable(
  'organization_token_auth_identity',
  {
    id: uuid('id')
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    externalSubject: text('external_subject').notNull(),
    userId: uuid('user_id')
      .notNull()
      .references(() => user.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    uniqueIndex('organization_token_auth_identity_org_subject_unique').on(table.organizationId, table.externalSubject),
    index('idx_organization_token_auth_identity_user_id').on(table.userId)
  ]
);

export const organizationApiKey = pgTable(
  'organization_api_key',
  {
    id: uuid('id')
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    createdByProfileId: uuid('created_by_profile_id')
      .notNull()
      .references(() => profile.id),
    type: organizationApiKeyType('type').notNull(),
    label: varchar('label', { length: 120 }).notNull(),
    secretPrefix: varchar('secret_prefix', { length: 32 }).notNull(),
    secretHash: text('secret_hash').notNull(),
    scopes: jsonb('scopes').default([]).notNull().$type<string[]>(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'string' }),
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' }),
    oauthConsentId: uuid('oauth_consent_id').references(() => oauthConsent.id, { onDelete: 'cascade' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    uniqueIndex('uq_org_api_key_oauth_consent_type')
      .on(table.oauthConsentId, table.type)
      .where(sql`${table.oauthConsentId} IS NOT NULL`),
    index('idx_organization_api_key_org_id').on(table.organizationId),
    index('idx_organization_api_key_type').on(table.type),
    uniqueIndex('organization_api_key_secret_hash_unique').on(table.secretHash)
  ]
);

export const organizationAutomationUsage = pgTable(
  'organization_automation_usage',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id),
    organizationApiKeyId: uuid('organization_api_key_id').references(() => organizationApiKey.id, {
      onDelete: 'set null'
    }),
    type: organizationApiKeyType('type').notNull(),
    action: varchar('action', { length: 120 }).notNull(),
    category: automationUsageCategory('category').notNull(),
    creditsConsumed: integer('credits_consumed').default(0).notNull(),
    metadata: jsonb('metadata').default({}).$type<Record<string, unknown>>().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    index('idx_org_automation_usage_org_created_at').on(table.organizationId, table.createdAt),
    index('idx_org_automation_usage_key_created_at').on(table.organizationApiKeyId, table.createdAt),
    index('idx_org_automation_usage_type_created_at').on(table.type, table.createdAt)
  ]
);

export const automationChangeLog = pgTable(
  'automation_change_log',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    organizationApiKeyId: uuid('organization_api_key_id').references(() => organizationApiKey.id, {
      onDelete: 'set null'
    }),
    oauthClientId: text('oauth_client_id'),
    keyType: organizationApiKeyType('key_type').notNull(),
    channel: varchar('channel', { length: 20 }).notNull().$type<TAutomationChannel>(),
    clientName: varchar('client_name', { length: 120 }),
    actorProfileId: uuid('actor_profile_id').references(() => profile.id, { onDelete: 'set null' }),
    method: varchar('method', { length: 10 }).notNull(),
    route: varchar('route', { length: 255 }).notNull(),
    action: varchar('action', { length: 160 }).notNull(),
    resourceIds: jsonb('resource_ids').default({}).$type<Record<string, string>>().notNull(),
    statusCode: integer('status_code').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    index('idx_automation_change_log_org_created_at').on(table.organizationId, table.createdAt),
    index('idx_automation_change_log_channel_created_at').on(table.channel, table.createdAt),
    index('idx_automation_change_log_action').on(table.action)
  ]
);

export const courseImportDraft = pgTable(
  'course_import_draft',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    createdByProfileId: uuid('created_by_profile_id')
      .notNull()
      .references(() => profile.id),
    sourceType: courseImportSourceType('source_type').notNull(),
    status: courseImportDraftStatus('status').default('DRAFT').notNull(),
    title: varchar().notNull(),
    locale: locale().default('en').notNull(),
    idempotencyKey: varchar('idempotency_key'),
    summary: jsonb().default({}).notNull().$type<Record<string, unknown>>(),
    draft: jsonb().notNull().$type<Record<string, unknown>>(),
    warnings: jsonb().default([]).notNull().$type<Array<Record<string, unknown>>>(),
    sourceArtifacts: jsonb().default([]).notNull().$type<Array<Record<string, unknown>>>(),
    publishedCourseId: uuid('published_course_id').references(() => course.id, { onDelete: 'set null' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    index('idx_course_import_draft_org_id').on(table.organizationId),
    index('idx_course_import_draft_status').on(table.status),
    uniqueIndex('course_import_draft_org_idempotency_key')
      .on(table.organizationId, table.idempotencyKey)
      .where(sql`${table.idempotencyKey} IS NOT NULL`)
  ]
);

// ─── Programs ────────────────────────────────────────────────────────────────

export const programStatus = pgEnum('PROGRAM_STATUS', ['ACTIVE', 'INACTIVE', 'ARCHIVED']);

export const program = pgTable(
  'program',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar().notNull(),
    description: text(),
    coverImage: text('cover_image'),
    status: programStatus().default('ACTIVE').notNull(),
    createdByProfileId: uuid('created_by_profile_id')
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'program_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'program_created_by_profile_id_fkey'
    }),
    index('idx_program_organization_id').on(table.organizationId)
  ]
);

export const programCourse = pgTable(
  'program_course',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    programId: uuid('program_id').notNull(),
    courseId: uuid('course_id').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.programId],
      foreignColumns: [program.id],
      name: 'program_course_program_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'program_course_course_id_fkey'
    }).onDelete('cascade'),
    unique('program_course_program_id_course_id_unique').on(table.programId, table.courseId),
    index('idx_program_course_program_id').on(table.programId)
  ]
);

export const programMember = pgTable(
  'program_member',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    programId: uuid('program_id').notNull(),
    profileId: uuid('profile_id'),
    roleId: integer('role_id').notNull(),
    email: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.programId],
      foreignColumns: [program.id],
      name: 'program_member_program_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'program_member_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'program_member_role_id_fkey'
    }),
    unique('program_member_program_id_profile_id_unique').on(table.programId, table.profileId),
    index('idx_program_member_program_id').on(table.programId),
    index('idx_program_member_profile_id').on(table.profileId)
  ]
);

export const programNewsfeed = pgTable(
  'program_newsfeed',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    authorId: uuid('author_id'),
    programId: uuid('program_id'),
    content: text(),
    reaction: jsonb()
      .default({ clap: [], smile: [], thumbsup: [], thumbsdown: [] })
      .$type<{ clap: string[]; smile: string[]; thumbsup: string[]; thumbsdown: string[] }>(),
    isPinned: boolean('is_pinned').default(false).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [programMember.id],
      name: 'program_newsfeed_author_id_fkey'
    }),
    foreignKey({
      columns: [table.programId],
      foreignColumns: [program.id],
      name: 'program_newsfeed_program_id_fkey'
    }).onDelete('cascade'),
    index('idx_program_newsfeed_program_id').on(table.programId)
  ]
);

export const programNewsfeedComment = pgTable(
  'program_newsfeed_comment',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'program_newsfeed_comment_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    authorId: uuid('author_id'),
    content: text(),
    programNewsfeedId: uuid('program_newsfeed_id')
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [programMember.id],
      name: 'program_newsfeed_comment_author_id_fkey'
    }),
    foreignKey({
      columns: [table.programNewsfeedId],
      foreignColumns: [programNewsfeed.id],
      name: 'program_newsfeed_comment_program_newsfeed_id_fkey'
    }).onDelete('cascade')
  ]
);

// ─── Program Goals ────────────────────────────────────────────────────────────
//
// A team-level "is the team done" target. A small generalisation of the
// per-course `course.compliance` field: applies across multiple courses, scoped
// to a program's members, and aggregated for owner roll-ups. Per-learner status
// is materialised in `programGoalAssignment` so dashboards stay cheap.

export const programGoalType = pgEnum('PROGRAM_GOAL_TYPE', [
  'complete_all',
  'n_of_m',
  'score',
  'pass_rate',
  'readiness'
]);

export const programGoalDeadlineKind = pgEnum('PROGRAM_GOAL_DEADLINE_KIND', [
  'absolute',
  'relative_to_join',
  'recurring',
  'none'
]);

export const programGoalStatus = pgEnum('PROGRAM_GOAL_STATUS', ['active', 'archived']);

export const programGoalAssignmentStatus = pgEnum('PROGRAM_GOAL_ASSIGNMENT_STATUS', [
  'not_started',
  'in_progress',
  'completed',
  'at_risk',
  'overdue',
  'waived'
]);

export const programGoal = pgTable(
  'program_goal',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    programId: uuid('program_id').notNull(),
    title: varchar({ length: 255 }).notNull(),
    description: text(),
    type: programGoalType().notNull(),
    /** Course IDs the goal targets. JSONB so we can attach per-course config later if needed. */
    courseIds: jsonb('course_ids').$type<string[]>().default([]).notNull(),
    /** Required only for n_of_m. */
    requiredCount: integer('required_count'),
    /** Per-learner score threshold (0–100). Required for `score` and `pass_rate`. */
    scoreThreshold: integer('score_threshold'),
    /** Team-wide pass-rate threshold (0–100). Required for `pass_rate`. */
    teamPassRateThreshold: integer('team_pass_rate_threshold'),
    deadlineKind: programGoalDeadlineKind('deadline_kind').default('none').notNull(),
    /** Used when deadlineKind = 'absolute'. */
    deadlineDate: timestamp('deadline_date', { withTimezone: true, mode: 'string' }),
    /** Used when deadlineKind = 'relative_to_join'. */
    relativeDays: integer('relative_days'),
    /** Used when deadlineKind = 'recurring'. */
    recurringMonths: integer('recurring_months'),
    /** Reminder cadence (days before due). Mirrors `course.compliance.reminderDaysBefore`. */
    reminderDaysBefore: jsonb('reminder_days_before').$type<number[]>().default([7, 1]).notNull(),
    status: programGoalStatus().default('active').notNull(),
    createdByProfileId: uuid('created_by_profile_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.programId],
      foreignColumns: [program.id],
      name: 'program_goal_program_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'program_goal_created_by_profile_id_fkey'
    }).onDelete('set null'),
    index('idx_program_goal_program_id').on(table.programId),
    index('idx_program_goal_status').on(table.status)
  ]
);

export const programGoalAssignment = pgTable(
  'program_goal_assignment',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    goalId: uuid('goal_id').notNull(),
    programMemberId: uuid('program_member_id').notNull(),
    /** Resolved due date for this learner (null when goal has no deadline). */
    dueDate: timestamp('due_date', { withTimezone: true, mode: 'string' }),
    status: programGoalAssignmentStatus().default('not_started').notNull(),
    /** Cached count of completed required courses (for n_of_m / complete_all dashboards). */
    completedCount: integer('completed_count').default(0).notNull(),
    /** Cached numerator for the requirement (e.g. courses required to complete). */
    requiredCount: integer('required_count').default(0).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    lastEvaluatedAt: timestamp('last_evaluated_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.goalId],
      foreignColumns: [programGoal.id],
      name: 'program_goal_assignment_goal_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.programMemberId],
      foreignColumns: [programMember.id],
      name: 'program_goal_assignment_program_member_id_fkey'
    }).onDelete('cascade'),
    unique('program_goal_assignment_goal_id_program_member_id_unique').on(table.goalId, table.programMemberId),
    index('idx_program_goal_assignment_goal_id').on(table.goalId),
    index('idx_program_goal_assignment_program_member_id').on(table.programMemberId),
    index('idx_program_goal_assignment_due_date').on(table.dueDate)
  ]
);

// ─── Cohorts (successor to Programs; program tables retained for migration) ──

export const cohortStatus = pgEnum('COHORT_STATUS', ['ACTIVE', 'INACTIVE', 'ARCHIVED']);

export const cohort = pgTable(
  'cohort',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar().notNull(),
    description: text(),
    coverImage: text('cover_image'),
    status: cohortStatus().default('ACTIVE').notNull(),
    createdByProfileId: uuid('created_by_profile_id')
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'cohort_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'cohort_created_by_profile_id_fkey'
    }),
    index('idx_cohort_organization_id').on(table.organizationId)
  ]
);

export const cohortCourse = pgTable(
  'cohort_course',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    cohortId: uuid('cohort_id').notNull(),
    courseId: uuid('course_id').notNull(),
    addedAt: timestamp('added_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.cohortId],
      foreignColumns: [cohort.id],
      name: 'cohort_course_cohort_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'cohort_course_course_id_fkey'
    }).onDelete('cascade'),
    unique('cohort_course_cohort_id_course_id_unique').on(table.cohortId, table.courseId),
    index('idx_cohort_course_cohort_id').on(table.cohortId),
    index('idx_cohort_course_course_id').on(table.courseId)
  ]
);

export const cohortMember = pgTable(
  'cohort_member',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    cohortId: uuid('cohort_id').notNull(),
    profileId: uuid('profile_id'),
    roleId: integer('role_id').notNull(),
    email: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.cohortId],
      foreignColumns: [cohort.id],
      name: 'cohort_member_cohort_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'cohort_member_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'cohort_member_role_id_fkey'
    }),
    unique('cohort_member_cohort_id_profile_id_unique').on(table.cohortId, table.profileId),
    index('idx_cohort_member_cohort_id').on(table.cohortId),
    index('idx_cohort_member_profile_id').on(table.profileId)
  ]
);

export const inviteLinkResourceType = pgEnum('INVITE_LINK_RESOURCE_TYPE', ['COURSE', 'COHORT', 'LEARNING_PATH']);

/**
 * Permanent, revocable share links for resource invites (course, cohort, ...).
 * Separate from `organization_invite`, which owns platform invites.
 */
export const inviteLink = pgTable(
  'invite_link',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    resourceType: inviteLinkResourceType('resource_type').notNull(),
    courseId: uuid('course_id'),
    cohortId: uuid('cohort_id'),
    learningPathId: uuid('learning_path_id'),
    roleId: bigint('role_id', { mode: 'number' }).notNull(),
    /** Raw token, kept so staff can re-copy the link. */
    token: text().notNull(),
    tokenHash: text('token_hash').notNull(),
    createdByProfileId: uuid('created_by_profile_id').notNull(),
    revokedByProfileId: uuid('revoked_by_profile_id'),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' }),
    isRevoked: boolean('is_revoked').default(false).notNull(),
    joinCount: integer('join_count').default(0).notNull(),
    lastUsedAt: timestamp('last_used_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'invite_link_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'invite_link_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.cohortId],
      foreignColumns: [cohort.id],
      name: 'invite_link_cohort_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.learningPathId],
      foreignColumns: [learningPath.id],
      name: 'invite_link_learning_path_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'invite_link_role_id_fkey'
    }),
    unique('invite_link_token_hash_key').on(table.tokenHash),
    // One link per (resource, role); NULLs are distinct so the two never collide.
    unique('invite_link_course_id_role_id_unique').on(table.courseId, table.roleId),
    unique('invite_link_cohort_id_role_id_unique').on(table.cohortId, table.roleId),
    unique('invite_link_learning_path_id_role_id_unique').on(table.learningPathId, table.roleId),
    check(
      'invite_link_resource_target_check',
      sql`(
        (${table.resourceType}::text = 'COURSE' AND ${table.courseId} IS NOT NULL AND ${table.cohortId} IS NULL AND ${table.learningPathId} IS NULL)
        OR (${table.resourceType}::text = 'COHORT' AND ${table.cohortId} IS NOT NULL AND ${table.courseId} IS NULL AND ${table.learningPathId} IS NULL)
        OR (${table.resourceType}::text = 'LEARNING_PATH' AND ${table.learningPathId} IS NOT NULL AND ${table.courseId} IS NULL AND ${table.cohortId} IS NULL)
      )`
    ),
    index('idx_invite_link_organization_id').on(table.organizationId)
  ]
);

export const cohortNewsfeed = pgTable(
  'cohort_newsfeed',
  {
    id: uuid().defaultRandom().primaryKey().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    authorId: uuid('author_id'),
    cohortId: uuid('cohort_id'),
    content: text(),
    reaction: jsonb()
      .default({ clap: [], smile: [], thumbsup: [], thumbsdown: [] })
      .$type<{ clap: string[]; smile: string[]; thumbsup: string[]; thumbsdown: string[] }>(),
    isPinned: boolean('is_pinned').default(false).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [cohortMember.id],
      name: 'cohort_newsfeed_author_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.cohortId],
      foreignColumns: [cohort.id],
      name: 'cohort_newsfeed_cohort_id_fkey'
    }).onDelete('cascade'),
    index('idx_cohort_newsfeed_cohort_id').on(table.cohortId),
    index('idx_cohort_newsfeed_author_id').on(table.authorId)
  ]
);

export const cohortNewsfeedComment = pgTable(
  'cohort_newsfeed_comment',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'cohort_newsfeed_comment_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    authorId: uuid('author_id'),
    content: text(),
    cohortNewsfeedId: uuid('cohort_newsfeed_id')
  },
  (table) => [
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [cohortMember.id],
      name: 'cohort_newsfeed_comment_author_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.cohortNewsfeedId],
      foreignColumns: [cohortNewsfeed.id],
      name: 'cohort_newsfeed_comment_cohort_newsfeed_id_fkey'
    }).onDelete('cascade'),
    index('idx_cohort_newsfeed_comment_author_id').on(table.authorId)
  ]
);

export const cohortGoalType = pgEnum('COHORT_GOAL_TYPE', ['complete_all', 'n_of_m', 'score', 'pass_rate', 'readiness']);

export const cohortGoalDeadlineKind = pgEnum('COHORT_GOAL_DEADLINE_KIND', [
  'absolute',
  'relative_to_join',
  'recurring',
  'none'
]);

export const cohortGoalStatus = pgEnum('COHORT_GOAL_STATUS', ['active', 'archived']);

export const cohortGoalAssignmentStatus = pgEnum('COHORT_GOAL_ASSIGNMENT_STATUS', [
  'not_started',
  'in_progress',
  'completed',
  'at_risk',
  'overdue',
  'waived'
]);

export const cohortGoal = pgTable(
  'cohort_goal',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    cohortId: uuid('cohort_id').notNull(),
    title: varchar({ length: 255 }).notNull(),
    description: text(),
    type: cohortGoalType().notNull(),
    courseIds: jsonb('course_ids').$type<string[]>().default([]).notNull(),
    requiredCount: integer('required_count'),
    scoreThreshold: integer('score_threshold'),
    teamPassRateThreshold: integer('team_pass_rate_threshold'),
    deadlineKind: cohortGoalDeadlineKind('deadline_kind').default('none').notNull(),
    deadlineDate: timestamp('deadline_date', { withTimezone: true, mode: 'string' }),
    relativeDays: integer('relative_days'),
    recurringMonths: integer('recurring_months'),
    reminderDaysBefore: jsonb('reminder_days_before').$type<number[]>().default([7, 1]).notNull(),
    status: cohortGoalStatus().default('active').notNull(),
    createdByProfileId: uuid('created_by_profile_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.cohortId],
      foreignColumns: [cohort.id],
      name: 'cohort_goal_cohort_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'cohort_goal_created_by_profile_id_fkey'
    }).onDelete('set null'),
    index('idx_cohort_goal_cohort_id').on(table.cohortId),
    index('idx_cohort_goal_status').on(table.status)
  ]
);

export const cohortGoalAssignment = pgTable(
  'cohort_goal_assignment',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    goalId: uuid('goal_id').notNull(),
    cohortMemberId: uuid('cohort_member_id').notNull(),
    dueDate: timestamp('due_date', { withTimezone: true, mode: 'string' }),
    status: cohortGoalAssignmentStatus().default('not_started').notNull(),
    completedCount: integer('completed_count').default(0).notNull(),
    requiredCount: integer('required_count').default(0).notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    lastEvaluatedAt: timestamp('last_evaluated_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.goalId],
      foreignColumns: [cohortGoal.id],
      name: 'cohort_goal_assignment_goal_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.cohortMemberId],
      foreignColumns: [cohortMember.id],
      name: 'cohort_goal_assignment_cohort_member_id_fkey'
    }).onDelete('cascade'),
    unique('cohort_goal_assignment_goal_id_cohort_member_id_unique').on(table.goalId, table.cohortMemberId),
    index('idx_cohort_goal_assignment_goal_id').on(table.goalId),
    index('idx_cohort_goal_assignment_cohort_member_id').on(table.cohortMemberId),
    index('idx_cohort_goal_assignment_due_date').on(table.dueDate)
  ]
);

// ─── Learning Paths ──────────────────────────────────────────────────────────

export const learningPathMemberStatus = pgEnum('LEARNING_PATH_MEMBER_STATUS', [
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED'
]);

export const learningPathCourseStatus = pgEnum('LEARNING_PATH_COURSE_STATUS', [
  'LOCKED',
  'NOT_STARTED',
  'IN_PROGRESS',
  'COMPLETED'
]);

export const learningPathCertificateStatus = pgEnum('LEARNING_PATH_CERTIFICATE_STATUS', ['valid', 'revoked']);

export const learningPath = pgTable(
  'learning_path',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    /** URL segment for `/paths/{publicId}`. Not the PK. 8 mixed-case `[0-9A-Za-z]`, generated at insert. */
    publicId: varchar('public_id', { length: 8 }).notNull(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar().notNull(),
    slug: varchar(),
    status: text().default('ACTIVE').notNull(),
    description: text().notNull(),
    coverImage: text('cover_image'),
    isPublished: boolean('is_published').default(false).notNull(),
    isPrivate: boolean('is_private').default(false).notNull(),
    /** Manual display position on public surfaces; NULL = not curated (sorts by createdAt DESC). */
    displayOrder: integer('display_order'),
    cost: bigint({ mode: 'number' })
      .default(sql`'0'`)
      .notNull(),
    currency: varchar().default('USD').notNull(),
    sequentialUnlock: boolean('sequential_unlock').default(true).notNull(),
    selfEnrollment: boolean('self_enrollment').default(true).notNull(),
    certificate: jsonb().default({}).$type<{
      isDownloadable?: boolean;
      theme?: string;
      design?: {
        templateId?: CertificateTemplateId;
        accentColor?: string;
        subtitle?: string;
        descriptionOverride?: string;
        signatories?: { name: string; role: string; enabled?: boolean; signatureUrl?: string }[];
        /** `{seq}` / `{year}` / `{month}`; defaults to `N° {seq}`. */
        idFormat?: string;
      };
      emailMessage?: string | null;
    }>(),
    welcomeEmailMessage: text('welcome_email_message'),
    /** Copy only. FAQ `id` keys are list keys, not FKs. */
    landingPage: jsonb('landing_page').default({}).$type<{
      title?: string;
      description?: string;
      requirements?: string;
      showRequirements?: boolean;
      showDescription?: boolean;
      heroVideo?: THeroVideo | null;
      visitorAccess?: 'teaser' | 'syllabus' | 'preview';
      goals?: string;
      showGoals?: boolean;
      skills?: string[];
      instructors?: Array<{
        id?: string | number;
        name: string;
        role?: string;
        avatarUrl?: string;
        imgUrl?: string;
        description?: string;
        bio?: string;
        coursesNo?: string | number;
        courseNo?: string | number;
      }>;
      reviews?: Array<{
        id: number;
        hide: boolean;
        name: string;
        avatar_url: string;
        rating: number | null;
        created_at: number;
        description: string;
      }>;
      showCertificate?: boolean;
      certificateTemplateUrl?: string;
      paymentEnabled?: boolean;
      paymentLink?: string;
      showDiscount?: boolean;
      discount?: number;
      reward?: {
        show: boolean;
        description?: string;
      };
      showFaqs?: boolean;
      faqs?: { id: string; question: string; answer: string }[];
      showRating?: boolean;
      rating?: { average: number; count: number } | null;
    }>(),
    /** Set when the teacher first confirms course order; not derivable from other columns. */
    courseOrderSetAt: timestamp('course_order_set_at', { withTimezone: true, mode: 'string' }),
    createdByProfileId: uuid('created_by_profile_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'learning_path_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'learning_path_created_by_profile_id_fkey'
    }),
    unique('learning_path_public_id_unique').on(table.publicId),
    unique('learning_path_slug_key').on(table.slug),
    index('idx_learning_path_organization_id').on(table.organizationId),
    index('idx_learning_path_organization_id_is_published').on(table.organizationId, table.isPublished)
  ]
);

export const learningPathCourse = pgTable(
  'learning_path_course',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    learningPathId: uuid('learning_path_id').notNull(),
    courseId: uuid('course_id').notNull(),
    /** Not unique: reorder rewrites every row in one transaction. */
    order: integer().notNull(),
    addedAt: timestamp('added_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    /** Soft-remove so member progress cache survives course removal. */
    removedAt: timestamp('removed_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.learningPathId],
      foreignColumns: [learningPath.id],
      name: 'learning_path_course_learning_path_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'learning_path_course_course_id_fkey'
    }).onDelete('cascade'),
    unique('learning_path_course_path_id_course_id_unique').on(table.learningPathId, table.courseId),
    index('idx_learning_path_course_path_id_order').on(table.learningPathId, table.order),
    index('idx_learning_path_course_course_id').on(table.courseId)
  ]
);

export const learningPathMember = pgTable(
  'learning_path_member',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    learningPathId: uuid('learning_path_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    email: text(),
    roleId: bigint('role_id', { mode: 'number' }).notNull(),
    enrolledAt: timestamp('enrolled_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    /** Soft-remove so per-course cache and issued certificates are not cascaded. */
    removedAt: timestamp('removed_at', { withTimezone: true, mode: 'string' }),
    status: learningPathMemberStatus().default('NOT_STARTED').notNull(),
    progressPercent: integer('progress_percent').default(0).notNull(),
    completedCourseCount: integer('completed_course_count').default(0).notNull(),
    currentCourseId: uuid('current_course_id'),
    lastActivityAt: timestamp('last_activity_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.learningPathId],
      foreignColumns: [learningPath.id],
      name: 'learning_path_member_learning_path_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'learning_path_member_profile_id_fkey'
    }),
    foreignKey({
      columns: [table.roleId],
      foreignColumns: [role.id],
      name: 'learning_path_member_role_id_fkey'
    }),
    foreignKey({
      columns: [table.currentCourseId],
      foreignColumns: [course.id],
      name: 'learning_path_member_current_course_id_fkey'
    }).onDelete('set null'),
    unique('learning_path_member_path_id_profile_id_unique').on(table.learningPathId, table.profileId),
    // Partial (not a plain unique constraint) so soft-deleted members can
    // re-enroll or be re-invited without colliding on email.
    uniqueIndex('idx_learning_path_member_path_email_active')
      .on(table.learningPathId, table.email)
      .where(sql`${table.removedAt} IS NULL`),
    index('idx_learning_path_member_learning_path_id').on(table.learningPathId),
    index('idx_learning_path_member_profile_id').on(table.profileId),
    index('idx_learning_path_member_path_role_status')
      .on(table.learningPathId, table.roleId, table.status)
      .where(sql`${table.removedAt} IS NULL`)
  ]
);

/** Progress cache. Truth is `lesson_completion` / `submission`. */
export const learningPathMemberCourse = pgTable(
  'learning_path_member_course',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    learningPathMemberId: uuid('learning_path_member_id').notNull(),
    learningPathCourseId: uuid('learning_path_course_id').notNull(),
    status: learningPathCourseStatus().default('LOCKED').notNull(),
    progressPercent: integer('progress_percent').default(0).notNull(),
    lessonsCompleted: integer('lessons_completed').default(0).notNull(),
    lessonsTotal: integer('lessons_total').default(0).notNull(),
    exercisesCompleted: integer('exercises_completed').default(0).notNull(),
    exercisesTotal: integer('exercises_total').default(0).notNull(),
    unlockedAt: timestamp('unlocked_at', { withTimezone: true, mode: 'string' }),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow()
  },
  (table) => [
    foreignKey({
      columns: [table.learningPathMemberId],
      foreignColumns: [learningPathMember.id],
      name: 'learning_path_member_course_member_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.learningPathCourseId],
      foreignColumns: [learningPathCourse.id],
      name: 'learning_path_member_course_path_course_id_fkey'
    }).onDelete('cascade'),
    unique('learning_path_member_course_member_id_path_course_id_unique').on(
      table.learningPathMemberId,
      table.learningPathCourseId
    ),
    index('idx_learning_path_member_course_member_id').on(table.learningPathMemberId),
    index('idx_learning_path_member_course_path_course_id').on(table.learningPathCourseId)
  ]
);

export const learningPathCertificateIssue = pgTable(
  'learning_path_certificate_issue',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    learningPathId: uuid('learning_path_id').notNull(),
    learningPathMemberId: uuid('learning_path_member_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    certificateId: varchar('certificate_id').notNull(),
    title: text().notNull(),
    issuer: text(),
    issuedAt: timestamp('issued_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    status: learningPathCertificateStatus().default('valid').notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' }),
    fileUrl: text('file_url')
  },
  (table) => [
    foreignKey({
      columns: [table.learningPathId],
      foreignColumns: [learningPath.id],
      name: 'learning_path_certificate_issue_learning_path_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.learningPathMemberId],
      foreignColumns: [learningPathMember.id],
      name: 'learning_path_certificate_issue_member_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'learning_path_certificate_issue_profile_id_fkey'
    }),
    unique('learning_path_certificate_issue_certificate_id_key').on(table.certificateId),
    unique('learning_path_certificate_issue_member_id_key').on(table.learningPathMemberId),
    index('idx_learning_path_certificate_issue_profile_id').on(table.profileId),
    index('idx_learning_path_certificate_issue_learning_path_id').on(table.learningPathId)
  ]
);

// ─── Course Enrollment Provenance ────────────────────────────────────────────

export const courseEnrollmentSource = pgEnum('COURSE_ENROLLMENT_SOURCE', [
  'SELF_ENROLL',
  'INVITE',
  'ADMIN_ADD',
  'ORG_AUDIENCE',
  'COHORT',
  'LEARNING_PATH',
  'PROGRAM',
  'IMPORT'
]);

export const courseEnrollmentGrant = pgTable(
  'course_enrollment_grant',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    groupmemberId: uuid('groupmember_id').notNull(),
    courseId: uuid('course_id').notNull(),
    profileId: uuid('profile_id'),
    source: courseEnrollmentSource().notNull(),
    cohortId: uuid('cohort_id'),
    learningPathId: uuid('learning_path_id'),
    grantedByProfileId: uuid('granted_by_profile_id'),
    grantedAt: timestamp('granted_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    revokedAt: timestamp('revoked_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.groupmemberId],
      foreignColumns: [groupmember.id],
      name: 'course_enrollment_grant_groupmember_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'course_enrollment_grant_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'course_enrollment_grant_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.cohortId],
      foreignColumns: [cohort.id],
      name: 'course_enrollment_grant_cohort_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.learningPathId],
      foreignColumns: [learningPath.id],
      name: 'course_enrollment_grant_learning_path_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.grantedByProfileId],
      foreignColumns: [profile.id],
      name: 'course_enrollment_grant_granted_by_profile_id_fkey'
    }).onDelete('set null'),
    // NULLS NOT DISTINCT: two SELF_ENROLL grants (NULL cohort/path) must collide.
    unique('course_enrollment_grant_source_unique')
      .on(table.groupmemberId, table.courseId, table.source, table.cohortId, table.learningPathId)
      .nullsNotDistinct(),
    index('idx_course_enrollment_grant_course_id_source').on(table.courseId, table.source),
    index('idx_course_enrollment_grant_groupmember_id').on(table.groupmemberId),
    index('idx_course_enrollment_grant_cohort_id_course_id').on(table.cohortId, table.courseId),
    index('idx_course_enrollment_grant_learning_path_id_course_id').on(table.learningPathId, table.courseId),
    index('idx_course_enrollment_grant_profile_id').on(table.profileId),
    index('idx_course_enrollment_grant_lp_profile_revoked')
      .on(table.learningPathId, table.profileId)
      .where(sql`${table.revokedAt} IS NULL`)
  ]
);

// ─── AI Token Usage ──────────────────────────────────────────────────────────

export const aiUsageSource = pgEnum('ai_usage_source', ['course_ai', 'kb_ask_team', 'kb_ask_public']);

export const aiTokenUsage = pgTable(
  'ai_token_usage',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'ai_token_usage_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    userId: uuid('user_id'),
    courseId: uuid('course_id'),
    source: aiUsageSource('source').notNull(),
    promptTokens: integer('prompt_tokens').notNull(),
    completionTokens: integer('completion_tokens').notNull(),
    costUnits: integer('cost_units'),
    model: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'ai_token_usage_org_id_fkey'
    }),
    index('idx_ai_token_usage_org_month').on(table.orgId, table.createdAt)
  ]
);

// ─── AI Credit Balance ───────────────────────────────────────────────────────

export const aiCreditBalance = pgTable(
  'ai_credit_balance',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'ai_credit_balance_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    balance: integer().notNull().default(0),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'ai_credit_balance_org_id_fkey'
    }),
    unique('ai_credit_balance_org_id_key').on(table.orgId)
  ]
);

export const aiCreditPurchase = pgTable(
  'ai_credit_purchase',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'ai_credit_purchase_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    triggeredBy: uuid('triggered_by'),
    provider: text().notNull().default('polar'),
    providerOrderId: text('provider_order_id').notNull(),
    tokens: integer().notNull(),
    quantity: integer().notNull().default(1),
    unitPriceCents: integer('unit_price_cents').notNull().default(0),
    currency: text().notNull().default('USD'),
    payload: jsonb(),
    refundedAt: timestamp('refunded_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'ai_credit_purchase_org_id_fkey'
    }),
    foreignKey({
      columns: [table.triggeredBy],
      foreignColumns: [profile.id],
      name: 'ai_credit_purchase_triggered_by_fkey'
    }),
    unique('ai_credit_purchase_provider_order_id_key').on(table.providerOrderId),
    index('idx_ai_credit_purchase_org_created').on(table.orgId, table.createdAt)
  ]
);

// ─── AI Tutor Fair-Use ───────────────────────────────────────────────────────

export const aiTutorMessageCount = pgTable(
  'ai_tutor_message_count',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'ai_tutor_message_count_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    userId: uuid('user_id').notNull(),
    /** First day of the calendar month this counter covers. */
    periodStart: date('period_start').notNull(),
    messageCount: integer('message_count').notNull().default(0),
    lastMessageAt: timestamp('last_message_at', { withTimezone: true, mode: 'string' }),
    capHitAt: timestamp('cap_hit_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'ai_tutor_message_count_org_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [profile.id],
      name: 'ai_tutor_message_count_user_id_fkey'
    }).onDelete('cascade'),
    unique('ai_tutor_message_count_org_user_period_key').on(table.orgId, table.userId, table.periodStart),
    index('idx_ai_tutor_message_count_org_period').on(table.orgId, table.periodStart),
    index('idx_ai_tutor_message_count_user').on(table.userId, table.periodStart)
  ]
);

export const aiTutorCapEvent = pgTable(
  'ai_tutor_cap_event',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'ai_tutor_cap_event_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    orgId: uuid('org_id').notNull(),
    userId: uuid('user_id').notNull(),
    courseId: uuid('course_id'),
    /** 'cap_reached' | 'pool_exhausted' | 'tutor_disabled' */
    eventType: text('event_type').notNull(),
    occurredAt: timestamp('occurred_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'ai_tutor_cap_event_org_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [profile.id],
      name: 'ai_tutor_cap_event_user_id_fkey'
    }).onDelete('cascade'),
    index('idx_ai_tutor_cap_event_org_occurred').on(table.orgId, table.occurredAt),
    index('idx_ai_tutor_cap_event_user').on(table.userId, table.occurredAt)
  ]
);

export const aiChatConversation = pgTable(
  'ai_chat_conversation',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey(),
    courseId: uuid('course_id').notNull(),
    userId: uuid('user_id').notNull(),
    title: text().default('New conversation'),
    messages: jsonb().notNull().default([]),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'ai_chat_conversation_course_id_fkey'
    }),
    index('idx_ai_chat_conversation_course_user').on(table.courseId, table.userId)
  ]
);

export const aiChatModelContext = pgTable(
  'ai_chat_model_context',
  {
    conversationId: uuid('conversation_id').primaryKey(),
    courseId: uuid('course_id').notNull(),
    userId: uuid('user_id').notNull(),
    modelSummary: text('model_summary').notNull().default(''),
    compactedThroughMessageId: text('compacted_through_message_id'),
    sourceIds: jsonb('source_ids').default([]).notNull().$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.conversationId],
      foreignColumns: [aiChatConversation.id],
      name: 'ai_chat_model_context_conversation_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'ai_chat_model_context_course_id_fkey'
    }),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [profile.id],
      name: 'ai_chat_model_context_user_id_fkey'
    }).onDelete('cascade'),
    index('idx_ai_chat_model_context_course_user').on(table.courseId, table.userId)
  ]
);

export const aiChatDocument = pgTable(
  'ai_chat_document',
  {
    id: text().primaryKey(),
    conversationId: uuid('conversation_id').notNull(),
    courseId: uuid('course_id').notNull(),
    userId: uuid('user_id').notNull(),
    assetId: uuid('asset_id'),
    fileName: text('file_name').notNull(),
    mimeType: text('mime_type').notNull(),
    text: text().notNull(),
    wordCount: integer('word_count').notNull().default(0),
    pageCount: integer('page_count'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.conversationId],
      foreignColumns: [aiChatConversation.id],
      name: 'ai_chat_document_conversation_id_fkey'
    }).onDelete('cascade'),
    index('idx_ai_chat_document_conversation').on(table.conversationId)
  ]
);

export const aiAgentRun = pgTable(
  'ai_agent_run',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    orgId: uuid('org_id').notNull(),
    courseId: uuid('course_id').notNull(),
    conversationId: uuid('conversation_id'),
    userId: uuid('user_id').notNull(),
    status: aiAgentRunStatus('status').default('queued').notNull(),
    phase: varchar({ length: 64 }).default('planning').notNull(),
    progressPercent: integer('progress_percent').default(0).notNull(),
    currentStepKey: varchar('current_step_key', { length: 128 }),
    approvedPlan: jsonb('approved_plan').$type<Record<string, unknown> | null>(),
    executionCursor: jsonb('execution_cursor').default({}).notNull().$type<Record<string, unknown>>(),
    sourceIds: jsonb('source_ids').default([]).notNull().$type<string[]>(),
    modelSummary: text('model_summary').notNull().default(''),
    queuedInstructions: jsonb('queued_instructions')
      .default([])
      .notNull()
      .$type<Array<{ id: string; text: string; createdBy: string; createdAt: string }>>(),
    lastError: jsonb('last_error').$type<{ code: string; message: string; details?: unknown } | null>(),
    attempt: integer().default(0).notNull(),
    maxAttempts: integer('max_attempts').default(3).notNull(),
    workerId: text('worker_id'),
    lockedAt: timestamp('locked_at', { withTimezone: true, mode: 'string' }),
    cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true, mode: 'string' }),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.orgId],
      foreignColumns: [organization.id],
      name: 'ai_agent_run_org_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'ai_agent_run_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.conversationId],
      foreignColumns: [aiChatConversation.id],
      name: 'ai_agent_run_conversation_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.userId],
      foreignColumns: [profile.id],
      name: 'ai_agent_run_user_id_fkey'
    }).onDelete('cascade'),
    index('idx_ai_agent_run_course_user').on(table.courseId, table.userId),
    index('idx_ai_agent_run_org_status').on(table.orgId, table.status),
    index('idx_ai_agent_run_conversation').on(table.conversationId),
    index('idx_ai_agent_run_updated_at').on(table.updatedAt)
  ]
);

export const aiAgentRunStep = pgTable(
  'ai_agent_run_step',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    runId: uuid('run_id').notNull(),
    stepKey: varchar('step_key', { length: 128 }).notNull(),
    stepType: varchar('step_type', { length: 64 }).notNull(),
    status: aiAgentRunStatus('status').default('queued').notNull(),
    inputHash: text('input_hash'),
    input: jsonb().$type<Record<string, unknown> | null>(),
    output: jsonb().$type<Record<string, unknown> | null>(),
    outputIds: jsonb('output_ids').default([]).notNull().$type<string[]>(),
    idempotencyKey: text('idempotency_key'),
    error: jsonb().$type<{ code: string; message: string; details?: unknown } | null>(),
    attempt: integer().default(0).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.runId],
      foreignColumns: [aiAgentRun.id],
      name: 'ai_agent_run_step_run_id_fkey'
    }).onDelete('cascade'),
    unique('ai_agent_run_step_run_step_unique').on(table.runId, table.stepKey),
    index('idx_ai_agent_run_step_run_status').on(table.runId, table.status)
  ]
);

export const aiAgentRunEvent = pgTable(
  'ai_agent_run_event',
  {
    id: bigint({ mode: 'number' }).primaryKey().generatedByDefaultAsIdentity({
      name: 'ai_agent_run_event_id_seq',
      startWith: 1,
      increment: 1,
      minValue: 1,
      cache: 1
    }),
    runId: uuid('run_id').notNull(),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    message: text(),
    payload: jsonb().$type<Record<string, unknown> | null>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.runId],
      foreignColumns: [aiAgentRun.id],
      name: 'ai_agent_run_event_run_id_fkey'
    }).onDelete('cascade'),
    index('idx_ai_agent_run_event_run_created').on(table.runId, table.createdAt)
  ]
);

// ─── BullMQ Job State (Postgres source of truth) ─────────────────────────────
// User-visible status for queued/long-running domain runs. BullMQ holds the
// operational job; these tables hold the entity the dashboard polls and
// resumes against. See prd/notification-system and the bullmq plan.

export const jobStatus = pgEnum('JOB_STATUS', ['queued', 'running', 'completed', 'failed', 'canceled']);

/**
 * `media_job` — one user-facing media post-processing run (per uploaded asset).
 * The BullMQ FlowProducer orchestrates one or more attempts; this row stores
 * the latest status the dashboard polls.
 */
export const mediaJob = pgTable(
  'media_job',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    assetId: uuid('asset_id').notNull(),
    /** Snapshot of who started this run; never re-derived inside the worker. */
    triggeredByProfileId: uuid('triggered_by_profile_id'),
    status: jobStatus().default('queued').notNull(),
    kind: varchar({ length: 32 })
      .$type<'pipeline' | 'thumbnail' | 'transcription' | 'captions'>()
      .default('pipeline')
      .notNull(),
    stage: varchar({ length: 64 }),
    progressPercent: integer('progress_percent').default(0),
    /** Latest BullMQ root job id from the FlowProducer tree. Operational only. */
    rootJobId: text('root_job_id'),
    /** BullMQ job ids keyed by job name; a planned step has an empty id until enqueued. */
    jobIds: jsonb('job_ids').default({}).$type<Record<string, string>>(),
    attempt: integer().default(0).notNull(),
    maxAttempts: integer('max_attempts').default(3).notNull(),
    cancelRequestedAt: timestamp('cancel_requested_at', { withTimezone: true, mode: 'string' }),
    /** Provider/cost data once we wire transcription billing. */
    costCents: integer('cost_cents').default(0),
    result: jsonb().$type<Record<string, unknown> | null>(),
    error: jsonb().$type<{ code: string; message: string; details?: unknown } | null>(),
    warnings: jsonb().default([]).$type<string[]>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'media_job_organization_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.assetId],
      foreignColumns: [asset.id],
      name: 'media_job_asset_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.triggeredByProfileId],
      foreignColumns: [profile.id],
      name: 'media_job_triggered_by_profile_id_fkey'
    }).onDelete('set null'),
    index('idx_media_job_asset_id').on(table.assetId),
    index('idx_media_job_org_status').on(table.organizationId, table.status),
    index('idx_media_job_updated_at').on(table.updatedAt)
  ]
);

/**
 * `job_step` — generic checkpoint ledger for any queued domain run. Workers
 * look up `(runId, stepKey)` first and short-circuit if the step has a result,
 * which makes BullMQ retries safe against partial completion.
 */
export const jobStep = pgTable(
  'job_step',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    /** The owning domain (e.g. `media`, `course-import`, `onboarding-bootstrap`). */
    domain: varchar({ length: 64 }).notNull(),
    /** Domain run id (e.g. `media_job.id`). */
    runId: uuid('run_id').notNull(),
    /** Stable key for this step (e.g. `probe-metadata`). */
    stepKey: varchar('step_key', { length: 96 }).notNull(),
    status: jobStatus().default('queued').notNull(),
    /** Hash of inputs to detect changed inputs across retries. */
    inputHash: text('input_hash'),
    /** Provider id (whisper job id, ffmpeg run id, etc.) for de-dup. */
    providerId: text('provider_id'),
    result: jsonb().$type<Record<string, unknown> | null>(),
    error: jsonb().$type<{ code: string; message: string; details?: unknown } | null>(),
    attempt: integer().default(0).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    unique('job_step_run_step_unique').on(table.domain, table.runId, table.stepKey),
    index('idx_job_step_run').on(table.domain, table.runId)
  ]
);

/**
 * Provider-derived transcript + captions artifact for an uploaded video asset.
 * One row per asset (re-transcribe replaces via upsert on asset_id).
 */
export const mediaTranscript = pgTable(
  'media_transcript',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    assetId: uuid('asset_id').notNull(),
    mediaJobId: uuid('media_job_id'),
    language: varchar({ length: 8 }).notNull(),
    provider: varchar({ length: 32 }).default('openai').notNull(),
    model: varchar({ length: 64 }).default('whisper-1').notNull(),
    text: text().notNull(),
    segments: jsonb().$type<{ start: number; end: number; text: string }[]>().notNull(),
    vttStorageKey: text('vtt_storage_key').notNull(),
    vttBucket: text('vtt_bucket').notNull(),
    durationSeconds: integer('duration_seconds'),
    costCents: integer('cost_cents').default(0).notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'media_transcript_organization_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.assetId],
      foreignColumns: [asset.id],
      name: 'media_transcript_asset_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('cascade'),
    foreignKey({
      columns: [table.mediaJobId],
      foreignColumns: [mediaJob.id],
      name: 'media_transcript_media_job_id_fkey'
    })
      .onUpdate('cascade')
      .onDelete('set null'),
    unique('media_transcript_asset_id_unique').on(table.assetId),
    index('idx_media_transcript_asset').on(table.assetId)
  ]
);

/**
 * `youtube_caption` — platform-wide caption store for YouTube videos.
 * One row per video + language. Shared across orgs so the provider is only
 * hit once per unique YouTube video. Unavailable rows (`status: 'unavailable'`)
 * with an `expiresAt` TTL prevent hammering the provider for videos without captions.
 */
export const youtubeCaption = pgTable(
  'youtube_caption',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    youtubeVideoId: varchar('youtube_video_id', { length: 11 }).notNull(),
    language: varchar({ length: 8 }).notNull(),
    /** `ready` = captions stored, `unavailable` = no captions / private / disabled, `failed` = provider error */
    status: varchar({ length: 16 }).notNull().default('ready'),
    unavailableReason: varchar('unavailable_reason', { length: 32 }),
    /** YouTube ASR (auto-generated) vs creator-uploaded captions */
    isGenerated: boolean('is_generated').default(false).notNull(),
    text: text(),
    segments: jsonb().$type<{ start: number; end: number; text: string }[]>(),
    provider: varchar({ length: 32 }).notNull().default('supadata'),
    /** Hash of provider payload for change detection */
    sourceHash: text('source_hash'),
    costCents: integer('cost_cents').default(0).notNull(),
    fetchedAt: timestamp('fetched_at', { withTimezone: true, mode: 'string' }).notNull(),
    /** Optional TTL — null for `ready` rows (keep indefinitely), set for unavailable entries (~24h) */
    expiresAt: timestamp('expires_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    unique('youtube_caption_video_lang_unique').on(table.youtubeVideoId, table.language),
    index('idx_youtube_caption_video_id').on(table.youtubeVideoId)
  ]
);

/**
 * `dead_letter_job` — terminal failure record after BullMQ exhausts attempts
 * or a domain explicitly dead-letters a run. Drives the admin retry/replay UI
 * and Tinybird/Slack alerting.
 */
export type KbPageVideoAnchor = {
  assetId: string;
  startSeconds: number;
  endSeconds?: number;
  label?: string;
};

export type KbPageCommentAnchor = {
  version: 1;
  threadId: string;
  quotedText: string;
  prefix?: string;
  suffix?: string;
};

export const kbPageCommentThreadStatus = pgEnum('kb_page_comment_thread_status', ['open', 'resolved']);

export const kbPageCommentAuthorType = pgEnum('kb_page_comment_author_type', ['user', 'ai']);

export const kbPageOrigin = pgEnum('kb_page_origin', ['organization', 'lesson_capture']);

export const kbPageVisibility = pgEnum('kb_page_visibility', ['private', 'team', 'public']);

export const kbPageSharePermission = pgEnum('kb_page_share_permission', ['read', 'write']);

export const kbSpaceVisibility = pgEnum('kb_space_visibility', ['team', 'members', 'anyone']);

export const kbPageStatus = pgEnum('kb_page_status', ['draft', 'published']);

export const kbReaderScope = pgEnum('kb_reader_scope', ['anonymous', 'member', 'team']);

export const kbSpace = pgTable(
  'kb_space',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    name: varchar().notNull(),
    slug: varchar().notNull(),
    icon: varchar(),
    visibility: kbSpaceVisibility().notNull().default('team'),
    sortOrder: integer('sort_order').notNull().default(0),
    createdBy: uuid('created_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'kb_space_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdBy],
      foreignColumns: [profile.id],
      name: 'kb_space_created_by_fkey'
    }).onDelete('set null'),
    index('idx_kb_space_org_sort').on(table.organizationId, table.sortOrder),
    uniqueIndex('kb_space_org_slug_key').on(table.organizationId, table.slug)
  ]
);

export const kbPage = pgTable(
  'kb_page',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    ownerId: uuid('owner_id').notNull(),
    title: varchar().notNull(),
    content: text().notNull().default(''),
    plainText: text('plain_text').notNull().default(''),
    origin: kbPageOrigin().notNull().default('organization'),
    visibility: kbPageVisibility().notNull().default('private'),
    slug: varchar(),
    isPinned: boolean('is_pinned').notNull().default(false),
    isTemplate: boolean('is_template').notNull().default(false),
    courseId: uuid('course_id'),
    lessonId: uuid('lesson_id'),
    videoAnchors: jsonb('video_anchors').$type<KbPageVideoAnchor[]>().default([]).notNull(),
    convertedCourseId: uuid('converted_course_id'),
    parentId: uuid('parent_id'),
    sortOrder: integer('sort_order').notNull().default(0),
    coverImageUrl: varchar('cover_image_url'),
    icon: varchar('icon'),
    spaceId: uuid('space_id'),
    status: kbPageStatus().notNull().default('draft'),
    verifiedUntil: timestamp('verified_until', { withTimezone: true, mode: 'string' }),
    verifiedAt: timestamp('verified_at', { withTimezone: true, mode: 'string' }),
    verifiedBy: uuid('verified_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedBy: uuid('updated_by'),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'kb_page_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.ownerId],
      foreignColumns: [profile.id],
      name: 'kb_page_owner_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.updatedBy],
      foreignColumns: [profile.id],
      name: 'kb_page_updated_by_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'kb_page_course_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'kb_page_lesson_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.convertedCourseId],
      foreignColumns: [course.id],
      name: 'kb_page_converted_course_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.parentId],
      foreignColumns: [table.id],
      name: 'kb_page_parent_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.spaceId],
      foreignColumns: [kbSpace.id],
      name: 'kb_page_space_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.verifiedBy],
      foreignColumns: [profile.id],
      name: 'kb_page_verified_by_fkey'
    }).onDelete('set null'),
    index('idx_kb_page_space_parent_sort').on(table.spaceId, table.parentId, table.sortOrder),
    index('idx_kb_page_org_verified_until')
      .on(table.organizationId, table.verifiedUntil)
      .where(sql`${table.verifiedUntil} IS NOT NULL AND ${table.deletedAt} IS NULL`),
    index('idx_kb_page_organization_owner_updated').on(table.organizationId, table.ownerId, table.updatedAt),
    index('idx_kb_page_parent_sort').on(table.parentId, table.sortOrder),
    index('idx_kb_page_org_parent').on(table.organizationId, table.parentId),
    index('idx_kb_page_lesson_id').on(table.lessonId),
    index('idx_kb_page_origin').on(table.origin),
    index('idx_kb_page_visibility').on(table.organizationId, table.visibility),
    index('idx_kb_page_is_template').on(table.organizationId, table.isTemplate),
    index('idx_kb_page_public_search')
      .using(
        'gin',
        sql`(setweight(to_tsvector('english', coalesce(${table.title}, '')), 'A') || setweight(to_tsvector('english', coalesce(${table.plainText}, '')), 'B'))`
      )
      .where(sql`${table.status} = 'published' AND ${table.spaceId} IS NOT NULL AND ${table.deletedAt} IS NULL`),
    uniqueIndex('kb_page_owner_lesson_capture_key')
      .on(table.ownerId, table.lessonId)
      .where(sql`${table.origin} = 'lesson_capture' AND ${table.deletedAt} IS NULL`),
    uniqueIndex('kb_page_org_slug_key')
      .on(table.organizationId, table.slug)
      .where(sql`${table.deletedAt} IS NULL AND ${table.slug} IS NOT NULL`)
  ]
);

export const kbPageVersion = pgTable(
  'kb_page_version',
  {
    id: serial().primaryKey().notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    oldContent: text('old_content'),
    newContent: text('new_content').notNull(),
    changedBy: uuid('changed_by').notNull(),
    changeSource: varchar('change_source').notNull().default('manual'),
    timestamp: timestamp({ withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_version_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.changedBy],
      foreignColumns: [profile.id],
      name: 'kb_page_version_changed_by_fkey'
    }).onDelete('cascade'),
    index('idx_kb_page_version_kb_page_id_timestamp').on(table.kbPageId, table.timestamp)
  ]
);

export const kbPageCommentThread = pgTable(
  'kb_page_comment_thread',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    status: kbPageCommentThreadStatus().notNull().default('open'),
    anchor: jsonb('anchor').$type<KbPageCommentAnchor>().notNull(),
    createdBy: uuid('created_by'),
    authorType: kbPageCommentAuthorType('author_type').notNull().default('user'),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'string' }),
    resolvedBy: uuid('resolved_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_comment_thread_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdBy],
      foreignColumns: [profile.id],
      name: 'kb_page_comment_thread_created_by_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.resolvedBy],
      foreignColumns: [profile.id],
      name: 'kb_page_comment_thread_resolved_by_fkey'
    }).onDelete('set null'),
    index('idx_kb_page_comment_thread_kb_page_id_status').on(table.kbPageId, table.status),
    index('idx_kb_page_comment_thread_kb_page_id_created').on(table.kbPageId, table.createdAt)
  ]
);

export const kbPageComment = pgTable(
  'kb_page_comment',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    threadId: uuid('thread_id').notNull(),
    authorId: uuid('author_id'),
    authorType: kbPageCommentAuthorType('author_type').notNull().default('user'),
    body: text().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    deletedAt: timestamp('deleted_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.threadId],
      foreignColumns: [kbPageCommentThread.id],
      name: 'kb_page_comment_thread_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.authorId],
      foreignColumns: [profile.id],
      name: 'kb_page_comment_author_id_fkey'
    }).onDelete('set null'),
    index('idx_kb_page_comment_thread_id_created').on(table.threadId, table.createdAt)
  ]
);

export const kbPageCommentMention = pgTable(
  'kb_page_comment_mention',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    commentId: uuid('comment_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.commentId],
      foreignColumns: [kbPageComment.id],
      name: 'kb_page_comment_mention_comment_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'kb_page_comment_mention_profile_id_fkey'
    }).onDelete('cascade'),
    index('idx_kb_page_comment_mention_comment_id').on(table.commentId),
    uniqueIndex('idx_kb_page_comment_mention_unique').on(table.commentId, table.profileId)
  ]
);

export const kbPageFavorite = pgTable(
  'kb_page_favorite',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    profileId: uuid('profile_id').notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'kb_page_favorite_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_favorite_kb_page_id_fkey'
    }).onDelete('cascade'),
    index('idx_kb_page_favorite_profile').on(table.profileId),
    unique('kb_page_favorite_profile_kb_page_key').on(table.profileId, table.kbPageId)
  ]
);

/** One reader's answer to "Did this answer your question?" on a public page, keyed by an anonymous visitor id. */
export const kbPageFeedback = pgTable(
  'kb_page_feedback',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    visitorKey: uuid('visitor_key').notNull(),
    helpful: boolean().notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_feedback_kb_page_id_fkey'
    }).onDelete('cascade'),
    unique('kb_page_feedback_kb_page_visitor_key').on(table.kbPageId, table.visitorKey)
  ]
);

/**
 * A lesson written from a kb page. The block hashes record the page as it was when the lesson cited it, so a later
 * edit or sync shows which blocks changed and puts the lesson up for review.
 */
export const kbPageCitation = pgTable(
  'kb_page_citation',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    lessonId: uuid('lesson_id').notNull(),
    citedContentHash: varchar('cited_content_hash').notNull(),
    citedBlockHashes: jsonb('cited_block_hashes').$type<Record<string, string>>().default({}).notNull(),
    citedSourceHash: varchar('cited_source_hash'),
    isRequired: boolean('is_required').default(false).notNull(),
    anchorBlockId: varchar('anchor_block_id'),
    sortOrder: integer('sort_order').default(0).notNull(),
    note: varchar('note', { length: 280 }),
    citedBy: uuid('cited_by'),
    citedAt: timestamp('cited_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'kb_page_citation_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_citation_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'kb_page_citation_lesson_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.citedBy],
      foreignColumns: [profile.id],
      name: 'kb_page_citation_cited_by_fkey'
    }).onDelete('set null'),
    unique('kb_page_citation_lesson_kb_page_key').on(table.lessonId, table.kbPageId),
    index('idx_kb_page_citation_kb_page').on(table.kbPageId),
    index('idx_kb_page_citation_org').on(table.organizationId)
  ]
);

export const kbPageRead = pgTable(
  'kb_page_read',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    lessonId: uuid('lesson_id'),
    maxProgress: smallint('max_progress').default(0).notNull(),
    readContentHash: varchar('read_content_hash'),
    openedAt: timestamp('opened_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'kb_page_read_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_read_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'kb_page_read_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'kb_page_read_lesson_id_fkey'
    }).onDelete('set null'),
    unique('kb_page_read_kb_page_profile_key').on(table.kbPageId, table.profileId),
    index('idx_kb_page_read_profile').on(table.profileId)
  ]
);

export const kbPageShare = pgTable(
  'kb_page_share',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    sharedBy: uuid('shared_by').notNull(),
    permission: kbPageSharePermission().notNull().default('read'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_share_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'kb_page_share_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.sharedBy],
      foreignColumns: [profile.id],
      name: 'kb_page_share_shared_by_fkey'
    }).onDelete('cascade'),
    index('idx_kb_page_share_profile').on(table.profileId),
    index('idx_kb_page_share_kb_page').on(table.kbPageId),
    unique('kb_page_share_kb_page_profile_key').on(table.kbPageId, table.profileId)
  ]
);

export const kbSourceProvider = pgEnum('kb_source_provider', ['notion', 'confluence']);

export const kbSourceStatus = pgEnum('kb_source_status', ['connected', 'importing', 'syncing', 'synced', 'error']);

export const kbSourceSchedule = pgEnum('kb_source_schedule', ['hourly', 'daily', 'manual']);

export const kbSourceRunKind = pgEnum('kb_source_run_kind', ['import', 'sync']);

export const kbSourceRunTrigger = pgEnum('kb_source_run_trigger', ['initial', 'manual', 'schedule']);

export const kbSourceRunStatus = pgEnum('kb_source_run_status', ['queued', 'running', 'succeeded', 'failed']);

export const kbSourceRunItemAction = pgEnum('kb_source_run_item_action', [
  'created',
  'updated',
  'moved',
  'removed',
  'skipped',
  'failed'
]);

export const kbSource = pgTable(
  'kb_source',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    provider: kbSourceProvider().notNull(),
    accountName: varchar('account_name').notNull(),
    accountUrl: varchar('account_url'),
    externalAccountId: varchar('external_account_id').notNull(),
    accessTokenEncrypted: text('access_token_encrypted').notNull(),
    refreshTokenEncrypted: text('refresh_token_encrypted'),
    tokenExpiresAt: timestamp('token_expires_at', { withTimezone: true, mode: 'string' }),
    status: kbSourceStatus().notNull().default('connected'),
    schedule: kbSourceSchedule().notNull().default('daily'),
    skipRestricted: boolean('skip_restricted').notNull().default(true),
    flagLessons: boolean('flag_lessons').notNull().default(true),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true, mode: 'string' }),
    nextSyncAt: timestamp('next_sync_at', { withTimezone: true, mode: 'string' }),
    lastError: text('last_error'),
    createdBy: uuid('created_by').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'kb_source_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.createdBy],
      foreignColumns: [profile.id],
      name: 'kb_source_created_by_fkey'
    }).onDelete('cascade'),
    index('idx_kb_source_organization').on(table.organizationId),
    index('idx_kb_source_next_sync').on(table.nextSyncAt)
  ]
);

export const kbSourceContainer = pgTable(
  'kb_source_container',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    sourceId: uuid('source_id').notNull(),
    externalId: varchar('external_id').notNull(),
    name: varchar().notNull(),
    externalUrl: varchar('external_url'),
    pageCount: integer('page_count').notNull().default(0),
    isSynced: boolean('is_synced').notNull().default(false),
    targetSpaceId: uuid('target_space_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.sourceId],
      foreignColumns: [kbSource.id],
      name: 'kb_source_container_source_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.targetSpaceId],
      foreignColumns: [kbSpace.id],
      name: 'kb_source_container_target_space_id_fkey'
    }).onDelete('set null'),
    unique('kb_source_container_source_external_key').on(table.sourceId, table.externalId)
  ]
);

export const kbPageSource = pgTable(
  'kb_page_source',
  {
    kbPageId: uuid('kb_page_id').primaryKey().notNull(),
    sourceId: uuid('source_id').notNull(),
    containerId: uuid('container_id'),
    externalId: varchar('external_id').notNull(),
    externalParentId: varchar('external_parent_id'),
    externalUrl: varchar('external_url'),
    externalPath: varchar('external_path').notNull().default(''),
    externalVersion: varchar('external_version'),
    contentHash: varchar('content_hash'),
    lastSyncedAt: timestamp('last_synced_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    detachedAt: timestamp('detached_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_source_kb_page_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.sourceId],
      foreignColumns: [kbSource.id],
      name: 'kb_page_source_source_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.containerId],
      foreignColumns: [kbSourceContainer.id],
      name: 'kb_page_source_container_id_fkey'
    }).onDelete('set null'),
    unique('kb_page_source_source_external_key').on(table.sourceId, table.externalId)
  ]
);

export const kbSourceRun = pgTable(
  'kb_source_run',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    sourceId: uuid('source_id').notNull(),
    kind: kbSourceRunKind().notNull(),
    trigger: kbSourceRunTrigger().notNull(),
    status: kbSourceRunStatus().notNull().default('queued'),
    pagesTotal: integer('pages_total').notNull().default(0),
    pagesDone: integer('pages_done').notNull().default(0),
    createdCount: integer('created_count').notNull().default(0),
    updatedCount: integer('updated_count').notNull().default(0),
    removedCount: integer('removed_count').notNull().default(0),
    skippedCount: integer('skipped_count').notNull().default(0),
    failedCount: integer('failed_count').notNull().default(0),
    error: text(),
    triggeredBy: uuid('triggered_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.sourceId],
      foreignColumns: [kbSource.id],
      name: 'kb_source_run_source_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.triggeredBy],
      foreignColumns: [profile.id],
      name: 'kb_source_run_triggered_by_fkey'
    }).onDelete('set null'),
    index('idx_kb_source_run_source_created').on(table.sourceId, table.createdAt),
    uniqueIndex('kb_source_run_one_active_key')
      .on(table.sourceId)
      .where(sql`${table.status} IN ('queued', 'running')`)
  ]
);

export const kbSourceRunItem = pgTable(
  'kb_source_run_item',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    runId: uuid('run_id').notNull(),
    kbPageId: uuid('kb_page_id'),
    externalId: varchar('external_id').notNull(),
    title: varchar().notNull(),
    action: kbSourceRunItemAction().notNull(),
    detail: text(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.runId],
      foreignColumns: [kbSourceRun.id],
      name: 'kb_source_run_item_run_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_source_run_item_kb_page_id_fkey'
    }).onDelete('set null'),
    index('idx_kb_source_run_item_run').on(table.runId)
  ]
);

export const kbPageTagAssignment = pgTable(
  'kb_page_tag_assignment',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    tagId: uuid('tag_id').notNull(),
    kbPageId: uuid('kb_page_id').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.tagId],
      foreignColumns: [tag.id],
      name: 'kb_page_tag_assignment_tag_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.kbPageId],
      foreignColumns: [kbPage.id],
      name: 'kb_page_tag_assignment_kb_page_id_fkey'
    }).onDelete('cascade'),
    index('idx_kb_page_tag_assignment_tag_id').on(table.tagId),
    index('idx_kb_page_tag_assignment_kb_page_id').on(table.kbPageId),
    unique('kb_page_tag_assignment_tag_kb_page_key').on(table.tagId, table.kbPageId)
  ]
);

export const kbUnansweredQuestion = pgTable(
  'kb_unanswered_question',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    question: text().notNull(),
    readerScope: kbReaderScope('reader_scope').notNull(),
    askedBy: uuid('asked_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' })
      .default(sql`timezone('utc'::text, now())`)
      .notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'kb_unanswered_question_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.askedBy],
      foreignColumns: [profile.id],
      name: 'kb_unanswered_question_asked_by_fkey'
    }).onDelete('set null'),
    index('idx_kb_unanswered_question_org_created').on(table.organizationId, table.createdAt)
  ]
);

export const deadLetterJob = pgTable(
  'dead_letter_job',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id'),
    domain: varchar({ length: 64 }).notNull(),
    runId: uuid('run_id'),
    queueName: varchar('queue_name', { length: 64 }).notNull(),
    jobName: varchar('job_name', { length: 96 }).notNull(),
    /** Original BullMQ job id. */
    bullmqJobId: text('bullmq_job_id'),
    payload: jsonb().$type<Record<string, unknown>>(),
    error: jsonb().$type<{ code: string; message: string; stack?: string }>(),
    attempts: integer().default(0).notNull(),
    /** Optional pointer to a replay job once an operator retries. */
    replayedAt: timestamp('replayed_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    index('idx_dead_letter_job_domain_created').on(table.domain, table.createdAt),
    index('idx_dead_letter_job_org_created').on(table.organizationId, table.createdAt)
  ]
);

export const contentReportTargetType = pgEnum('CONTENT_REPORT_TARGET_TYPE', [
  'course_newsfeed_post',
  'course_newsfeed_comment',
  'cohort_newsfeed_post',
  'cohort_newsfeed_comment',
  'community_question',
  'community_answer',
  'lesson_comment',
  'profile'
]);

export const contentReportReason = pgEnum('CONTENT_REPORT_REASON', [
  'spam',
  'harassment',
  'hate_speech',
  'sexual_content',
  'violence',
  'misinformation',
  'privacy',
  'other'
]);

export const contentReportStatus = pgEnum('CONTENT_REPORT_STATUS', ['open', 'in_review', 'actioned', 'dismissed']);

export const contentReportResolutionCode = pgEnum('CONTENT_REPORT_RESOLUTION_CODE', [
  'removed',
  'warned',
  'restricted',
  'no_action',
  'duplicate'
]);

/**
 * `content_report` — user-submitted flags of UGC for platform review.
 * Email alerts notify ops; this row is the source of truth, including a
 * snapshot of the reported content so evidence survives hard-deletes.
 */
export const contentReport = pgTable(
  'content_report',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    reporterId: uuid('reporter_id'),
    targetType: contentReportTargetType('target_type').notNull(),
    targetId: text('target_id').notNull(),
    targetAuthorId: uuid('target_author_id'),
    reason: contentReportReason().notNull(),
    details: text(),
    status: contentReportStatus().default('open').notNull(),
    priority: integer().default(2).notNull(),
    contentSnapshot: jsonb('content_snapshot')
      .$type<{
        text: string;
        title?: string | null;
        authorId: string | null;
        authorName: string | null;
        surface: string;
        url?: string | null;
        capturedAt: string;
      }>()
      .notNull(),
    assignedTo: uuid('assigned_to'),
    resolutionCode: contentReportResolutionCode('resolution_code'),
    resolutionNote: text('resolution_note'),
    reviewedBy: uuid('reviewed_by'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true, mode: 'string' })
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'content_report_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.reporterId],
      foreignColumns: [profile.id],
      name: 'content_report_reporter_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.targetAuthorId],
      foreignColumns: [profile.id],
      name: 'content_report_target_author_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.assignedTo],
      foreignColumns: [profile.id],
      name: 'content_report_assigned_to_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.reviewedBy],
      foreignColumns: [profile.id],
      name: 'content_report_reviewed_by_fkey'
    }).onDelete('set null'),
    index('idx_content_report_status_priority_created').on(table.status, table.priority, table.createdAt),
    index('idx_content_report_org_created').on(table.organizationId, table.createdAt),
    index('idx_content_report_target').on(table.targetType, table.targetId),
    uniqueIndex('content_report_reporter_target_open_unique')
      .on(table.organizationId, table.reporterId, table.targetType, table.targetId)
      .where(sql`${table.reporterId} IS NOT NULL AND ${table.status} IN ('open', 'in_review')`)
  ]
);

export const liveSessionReminderStatus = pgEnum('LIVE_SESSION_REMINDER_STATUS', [
  ...LIVE_SESSION_REMINDER_STATUS_VALUES
]);

/**
 * `live_session_reminder_delivery` — one reminder email per (live lesson × student × offset). The reminder scan
 * owns pending/skipped transitions; the email worker owns sent/failed.
 */
export const liveSessionReminderDelivery = pgTable(
  'live_session_reminder_delivery',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id').notNull(),
    courseId: uuid('course_id').notNull(),
    lessonId: uuid('lesson_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    offsetMinutes: integer('offset_minutes').notNull(),
    lessonAt: timestamp('lesson_at', { withTimezone: true, mode: 'string' }).notNull(),
    status: liveSessionReminderStatus().default('pending').notNull(),
    skipReason: varchar('skip_reason', { length: 64 }).$type<TLiveSessionReminderSkipReason>(),
    bullmqJobId: text('bullmq_job_id'),
    providerId: text('provider_id'),
    lastError: text('last_error'),
    attemptCount: integer('attempt_count').default(0).notNull(),
    queuedAt: timestamp('queued_at', { withTimezone: true, mode: 'string' }),
    sentAt: timestamp('sent_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.organizationId],
      foreignColumns: [organization.id],
      name: 'live_session_reminder_delivery_organization_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.courseId],
      foreignColumns: [course.id],
      name: 'live_session_reminder_delivery_course_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.lessonId],
      foreignColumns: [lesson.id],
      name: 'live_session_reminder_delivery_lesson_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'live_session_reminder_delivery_profile_id_fkey'
    }).onDelete('cascade'),
    uniqueIndex('live_session_reminder_delivery_lesson_profile_offset_unique').on(
      table.lessonId,
      table.profileId,
      table.offsetMinutes
    ),
    index('idx_live_session_reminder_delivery_organization_id').on(table.organizationId),
    index('idx_live_session_reminder_delivery_course_lesson_at').on(table.courseId, table.lessonAt),
    index('idx_live_session_reminder_delivery_profile_id').on(table.profileId),
    index('idx_live_session_reminder_delivery_status_lesson_at').on(table.status, table.lessonAt)
  ]
);

export const webhookDeliveryStatus = pgEnum('WEBHOOK_DELIVERY_STATUS', ['PENDING', 'SUCCESS', 'FAILED', 'GAVE_UP']);

export const webhookEndpoint = pgTable(
  'webhook_endpoint',
  {
    id: uuid('id')
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    name: varchar('name', { length: 120 }).notNull(),
    payloadUrl: text('payload_url').notNull(),
    secretCiphertext: text('secret_ciphertext'),
    secretLast4: varchar('secret_last4', { length: 4 }),
    verifySsl: boolean('verify_ssl').default(true).notNull(),
    eventMode: varchar('event_mode', { length: 16 }).default('selected').notNull(),
    isActive: boolean('is_active').default(true).notNull(),
    consecutiveFailures: integer('consecutive_failures').default(0).notNull(),
    autoDisabledAt: timestamp('auto_disabled_at', { withTimezone: true, mode: 'string' }),
    lastDeliveryStatus: webhookDeliveryStatus('last_delivery_status'),
    lastDeliveryAt: timestamp('last_delivery_at', { withTimezone: true, mode: 'string' }),
    createdByProfileId: uuid('created_by_profile_id').references(() => profile.id, { onDelete: 'set null' }),
    updatedByProfileId: uuid('updated_by_profile_id').references(() => profile.id, { onDelete: 'set null' }),
    oauthConsentId: uuid('oauth_consent_id').references(() => oauthConsent.id, { onDelete: 'cascade' }),
    filterCourseId: uuid('filter_course_id'),
    filterCohortId: uuid('filter_cohort_id'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    index('idx_webhook_endpoint_org_id').on(table.organizationId),
    index('idx_webhook_endpoint_oauth_consent_id').on(table.oauthConsentId),
    uniqueIndex('uq_webhook_endpoint_consent_target')
      .on(table.oauthConsentId, table.payloadUrl)
      .where(sql`${table.oauthConsentId} IS NOT NULL`)
  ]
);

export const webhookSubscription = pgTable(
  'webhook_subscription',
  {
    id: uuid('id')
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    webhookId: uuid('webhook_id')
      .notNull()
      .references(() => webhookEndpoint.id, { onDelete: 'cascade' }),
    eventType: varchar('event_type', { length: 64 }).notNull()
  },
  (table) => [
    unique('webhook_subscription_webhook_event_key').on(table.webhookId, table.eventType),
    index('idx_webhook_subscription_event_type').on(table.eventType)
  ]
);

export const webhookEvent = pgTable(
  'webhook_event',
  {
    id: text('id').primaryKey().notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    eventType: varchar('event_type', { length: 64 }).notNull(),
    payload: jsonb('payload').notNull().$type<Record<string, unknown>>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    index('idx_webhook_event_created_at').on(table.createdAt),
    index('idx_webhook_event_org_created_at').on(table.organizationId, table.createdAt),
    index('idx_webhook_event_org_type_created_at').on(table.organizationId, table.eventType, table.createdAt.desc())
  ]
);

export const webhookDelivery = pgTable(
  'webhook_delivery',
  {
    id: text('id').primaryKey().notNull(),
    webhookId: uuid('webhook_id')
      .notNull()
      .references(() => webhookEndpoint.id, { onDelete: 'cascade' }),
    eventId: text('event_id')
      .notNull()
      .references(() => webhookEvent.id, { onDelete: 'cascade' }),
    attempt: integer('attempt').default(0).notNull(),
    status: webhookDeliveryStatus('status').default('PENDING').notNull(),
    isTest: boolean('is_test').default(false).notNull(),
    nextAttemptAt: timestamp('next_attempt_at', { withTimezone: true, mode: 'string' }),
    requestHeaders: jsonb('request_headers').$type<Record<string, string>>(),
    responseStatus: integer('response_status'),
    responseBody: text('response_body'),
    errorMessage: text('error_message'),
    durationMs: integer('duration_ms'),
    deliveredAt: timestamp('delivered_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    index('idx_webhook_delivery_webhook_created_at').on(table.webhookId, table.createdAt),
    index('idx_webhook_delivery_status_next_attempt').on(table.status, table.nextAttemptAt),
    index('idx_webhook_delivery_event_id').on(table.eventId)
  ]
);

export type PackageManifestTree = Record<string, unknown>;

export type PackageWarningCode = string;

export type PackageUnitFormatDetails =
  | { format: 'scorm2004'; maxTimeAllowed: string | null; timeLimitAction: string | null }
  | { format: 'scorm12'; maxTimeAllowed?: string | null; timeLimitAction?: string | null };

export type ScormCmiState = Record<string, unknown>;

export const contentPackageVersion = pgTable(
  'content_package_version',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    assetId: uuid('asset_id').notNull(),
    versionNumber: integer('version_number').notNull(),
    isCurrent: boolean('is_current').default(false).notNull(),
    status: contentPackageStatus().default('uploading').notNull(),
    format: contentPackageFormat(),
    manifestIdentifier: text('manifest_identifier'),
    title: text(),
    manifest: jsonb().$type<PackageManifestTree>(),
    warnings: jsonb().default([]).$type<PackageWarningCode[]>().notNull(),
    error: jsonb().$type<{ code: string; message: string } | null>(),
    uploadKey: text('upload_key').notNull(),
    contentPrefix: text('content_prefix').notNull(),
    zipBytes: bigint('zip_bytes', { mode: 'number' }),
    contentSha256: text('content_sha256'),
    extractedBytes: bigint('extracted_bytes', { mode: 'number' }),
    fileCount: integer('file_count'),
    processingJobId: uuid('processing_job_id'),
    createdByProfileId: uuid('created_by_profile_id'),
    processedAt: timestamp('processed_at', { withTimezone: true, mode: 'string' }),
    replacedAt: timestamp('replaced_at', { withTimezone: true, mode: 'string' }),
    archivedAt: timestamp('archived_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.assetId],
      foreignColumns: [asset.id],
      name: 'content_package_version_asset_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.processingJobId],
      foreignColumns: [mediaJob.id],
      name: 'content_package_version_processing_job_id_fkey'
    }).onDelete('set null'),
    foreignKey({
      columns: [table.createdByProfileId],
      foreignColumns: [profile.id],
      name: 'content_package_version_created_by_profile_id_fkey'
    }).onDelete('set null'),
    unique('content_package_version_asset_number_key').on(table.assetId, table.versionNumber),
    uniqueIndex('content_package_version_current_key')
      .on(table.assetId)
      .where(sql`${table.isCurrent}`),
    index('idx_content_package_version_replaced')
      .on(table.replacedAt)
      .where(sql`${table.isCurrent} = false`),
    check(
      'content_package_version_current_not_replaced_check',
      sql`NOT (${table.isCurrent} AND ${table.replacedAt} IS NOT NULL)`
    )
  ]
);

export const contentPackageUnit = pgTable(
  'content_package_unit',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    packageVersionId: uuid('package_version_id').notNull(),
    identifier: text().notNull(),
    parentIdentifier: text('parent_identifier'),
    title: text().notNull(),
    position: integer().notNull(),
    unitType: contentPackageUnitType('unit_type').notNull(),
    href: text().notNull(),
    parameters: text(),
    masteryScoreRaw: numeric('mastery_score_raw'),
    passingScoreScaled: numeric('passing_score_scaled'),
    completionThreshold: numeric('completion_threshold'),
    launchData: text('launch_data'),
    formatDetails: jsonb('format_details').default({}).$type<PackageUnitFormatDetails>().notNull(),
    isVisible: boolean('is_visible').default(true).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.packageVersionId],
      foreignColumns: [contentPackageVersion.id],
      name: 'content_package_unit_package_version_id_fkey'
    }).onDelete('cascade'),
    unique('content_package_unit_version_identifier_key').on(table.packageVersionId, table.identifier),
    check(
      'content_package_unit_mastery_score_raw_check',
      sql`${table.masteryScoreRaw} IS NULL OR ${table.masteryScoreRaw} BETWEEN 0 AND 100`
    ),
    check(
      'content_package_unit_passing_score_scaled_check',
      sql`${table.passingScoreScaled} IS NULL OR ${table.passingScoreScaled} BETWEEN -1 AND 1`
    ),
    check(
      'content_package_unit_completion_threshold_check',
      sql`${table.completionThreshold} IS NULL OR ${table.completionThreshold} BETWEEN 0 AND 1`
    )
  ]
);

export const activityScorm = pgTable(
  'activity_scorm',
  {
    activityId: uuid('activity_id').primaryKey().notNull(),
    assetId: uuid('asset_id'),
    completionRule: scormCompletionRule('completion_rule').default('auto').notNull(),
    minScorePercent: integer('min_score_percent'),
    allowRetakes: boolean('allow_retakes').default(false).notNull(),
    moduleOrder: scormModuleOrder('module_order').default('free').notNull(),
    completionModules: scormCompletionModules('completion_modules').default('all').notNull(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.activityId],
      foreignColumns: [courseActivity.id],
      name: 'activity_scorm_activity_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.assetId],
      foreignColumns: [asset.id],
      name: 'activity_scorm_asset_id_fkey'
    }).onDelete('restrict'),
    index('idx_activity_scorm_asset_id').on(table.assetId),
    check(
      'activity_scorm_min_score_check',
      sql`${table.minScorePercent} IS NULL OR ${table.minScorePercent} BETWEEN 0 AND 100`
    )
  ]
);

export const scormAttempt = pgTable(
  'scorm_attempt',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    activityId: uuid('activity_id').notNull(),
    profileId: uuid('profile_id').notNull(),
    packageVersionId: uuid('package_version_id').notNull(),
    attemptNumber: integer('attempt_number').notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    closedAt: timestamp('closed_at', { withTimezone: true, mode: 'string' }),
    closeReason: scormAttemptCloseReason('close_reason')
  },
  (table) => [
    foreignKey({
      columns: [table.activityId],
      foreignColumns: [courseActivity.id],
      name: 'scorm_attempt_activity_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.profileId],
      foreignColumns: [profile.id],
      name: 'scorm_attempt_profile_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.packageVersionId],
      foreignColumns: [contentPackageVersion.id],
      name: 'scorm_attempt_package_version_id_fkey'
    }).onDelete('restrict'),
    unique('scorm_attempt_activity_profile_number_key').on(table.activityId, table.profileId, table.attemptNumber),
    uniqueIndex('scorm_attempt_open_key')
      .on(table.activityId, table.profileId)
      .where(sql`${table.closedAt} is null`),
    index('idx_scorm_attempt_activity_id').on(table.activityId),
    index('idx_scorm_attempt_package_version_id').on(table.packageVersionId),
    index('scorm_attempt_profile_id_idx').on(table.profileId),
    check('scorm_attempt_close_reason_check', sql`(${table.closedAt} IS NULL) = (${table.closeReason} IS NULL)`)
  ]
);

export const scormScoAttempt = pgTable(
  'scorm_sco_attempt',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    attemptId: uuid('attempt_id').notNull(),
    unitId: uuid('unit_id').notNull(),
    status: scormScoAttemptStatus().default('active').notNull(),
    cmi: jsonb().default({}).$type<ScormCmiState>().notNull(),
    commitSeq: integer('commit_seq').default(0).notNull(),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    lastCommitAt: timestamp('last_commit_at', { withTimezone: true, mode: 'string' }),
    terminatedAt: timestamp('terminated_at', { withTimezone: true, mode: 'string' }),
    timeSpentSeconds: integer('time_spent_seconds').default(0).notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.attemptId],
      foreignColumns: [scormAttempt.id],
      name: 'scorm_sco_attempt_attempt_id_fkey'
    }).onDelete('cascade'),
    foreignKey({
      columns: [table.unitId],
      foreignColumns: [contentPackageUnit.id],
      name: 'scorm_sco_attempt_unit_id_fkey'
    }).onDelete('cascade'),
    uniqueIndex('scorm_sco_attempt_open_key')
      .on(table.attemptId, table.unitId)
      .where(sql`${table.status} in ('active', 'suspended')`),
    index('idx_scorm_sco_attempt_attempt_id').on(table.attemptId, table.unitId, table.startedAt),
    index('idx_scorm_sco_attempt_unit_id').on(table.unitId)
  ]
);

export const scormSessionEvent = pgTable(
  'scorm_session_event',
  {
    id: uuid()
      .default(sql`gen_random_uuid()`)
      .primaryKey()
      .notNull(),
    scoAttemptId: uuid('sco_attempt_id').notNull(),
    kind: scormSessionEventKind().notNull(),
    detail: jsonb().default({}).$type<Record<string, unknown>>().notNull(),
    userAgent: text('user_agent'),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    foreignKey({
      columns: [table.scoAttemptId],
      foreignColumns: [scormScoAttempt.id],
      name: 'scorm_session_event_sco_attempt_id_fkey'
    }).onDelete('cascade'),
    index('idx_scorm_session_event_sco_attempt_created').on(table.scoAttemptId, table.createdAt),
    index('idx_scorm_session_event_created_at').on(table.createdAt)
  ]
);
