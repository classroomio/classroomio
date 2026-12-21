--> Give existing Zapier connections the scopes of the 1.1.0 lesson actions: course:write and media:write.
--> Scope lists are copied onto every grant when it is created, so new scopes reach no existing connection on its own.
-->   - The Zapier OAuth client stores the scopes it may request as a ceiling that better-auth enforces on authorize
-->     and refresh. It is raised so connecting and reconnecting with the new scope list can't fail with invalid_scope.
-->     A ceiling grants nothing itself.
-->   - Connections approved with full access, which hold every 1.0.0 Zapier scope, gain both scopes on their consent
-->     and on live refresh tokens, so their next refresh issues access tokens that carry them.
-->   - Read-only connections gain nothing: both scopes change workspace data. They reconnect with changes allowed.
-->   - A grant that already holds either scope is never widened.
--> The Zapier app only calls the routes in ZAPIER_PUBLIC_API_ROUTES; the API refuses a Zapier token on any other
--> route, so course:write reaches lesson creation and lesson blocks only.
--> The client is selected by the deployment's configured ZAPIER_OAUTH_CLIENT_ID, which
--> src/utils/zapier-client-setting.ts passes (via drizzle.config.ts) as the
--> app.zapier_oauth_client_id startup setting, never by display name: any other client can register with the
--> name "Zapier". When the setting is absent every statement is a no-op.
--> Rollout order: deploy the API with the Zapier route restriction before this migration runs, and do not roll the
--> API back below that gate while these scopes remain on Zapier grants or tokens; the database keeps the widened
--> authority through an API-only rollback.
--> Statements run client, then consent, then refresh token, keeping refresh token ⊆ consent ⊆ client true after every
--> step. oauth_consent.created_at is never written: tokens issued before it are rejected. Every statement is a no-op on
--> a second run.
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY['course:write', 'media:write']::text[]
WHERE "client_id" = current_setting('app.zapier_oauth_client_id', true)
  AND "scopes" @> ARRAY['offline_access', 'audience:read', 'audience:write', 'course:read', 'course:member:read', 'course:member:write', 'course:student:write', 'course:certificate:read', 'cohort:read', 'cohort:write', 'webhook:subscription:read', 'webhook:subscription:write']::text[]
  AND NOT "scopes" && ARRAY['course:write', 'media:write']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY['course:write', 'media:write']::text[]
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND client."client_id" = current_setting('app.zapier_oauth_client_id', true)
  AND client."scopes" @> ARRAY['course:write', 'media:write']::text[]
  AND consent."scopes" @> ARRAY['offline_access', 'audience:read', 'audience:write', 'course:read', 'course:member:read', 'course:member:write', 'course:student:write', 'course:certificate:read', 'cohort:read', 'cohort:write', 'webhook:subscription:read', 'webhook:subscription:write']::text[]
  AND NOT consent."scopes" && ARRAY['course:write', 'media:write']::text[];--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY['course:write', 'media:write']::text[]
FROM "oauth_consent" AS consent
JOIN "oauth_client" AS client ON client."client_id" = consent."client_id"
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND client."client_id" = current_setting('app.zapier_oauth_client_id', true)
  AND consent."scopes" @> ARRAY['course:write', 'media:write']::text[]
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['offline_access', 'audience:read', 'audience:write', 'course:read', 'course:member:read', 'course:member:write', 'course:student:write', 'course:certificate:read', 'cohort:read', 'cohort:write', 'webhook:subscription:read', 'webhook:subscription:write']::text[]
  AND NOT token."scopes" && ARRAY['course:write', 'media:write']::text[];
