ALTER TYPE "COURSE_ENROLLMENT_SOURCE" ADD VALUE IF NOT EXISTS 'MIGRATION';--> statement-breakpoint
ALTER TABLE "course_import_draft" ADD COLUMN IF NOT EXISTS "request_hash" text;--> statement-breakpoint
CREATE TYPE "public"."MIGRATION_CHANNEL" AS ENUM('dashboard', 'public_api', 'mcp');--> statement-breakpoint
CREATE TYPE "public"."MIGRATION_INPUT_KIND" AS ENUM('package_json', 'package_file', 'moodle', 'common_cartridge');--> statement-breakpoint
CREATE TYPE "public"."MIGRATION_RUN_STATUS" AS ENUM('ANALYZING', 'ANALYZED', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED', 'CANCELLED');--> statement-breakpoint
CREATE TYPE "public"."MIGRATION_UPLOAD_STATUS" AS ENUM('RESERVED', 'PENDING', 'ANALYZED', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."MIGRATION_LAUNCH_STATUS" AS ENUM('NOT_LAUNCHED', 'QUEUED', 'RUNNING', 'SUCCEEDED', 'PARTIAL', 'FAILED');--> statement-breakpoint
CREATE TYPE "public"."MIGRATION_SOURCE_KIND" AS ENUM('course', 'section', 'lesson', 'block', 'exercise', 'question', 'student', 'media');--> statement-breakpoint
CREATE TABLE "migration_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"created_by_profile_id" uuid,
	"channel" "MIGRATION_CHANNEL" NOT NULL,
	"source_system" varchar(64) NOT NULL,
	"input_kind" "MIGRATION_INPUT_KIND" NOT NULL,
	"status" "MIGRATION_RUN_STATUS" DEFAULT 'ANALYZING' NOT NULL,
	"launch_status" "MIGRATION_LAUNCH_STATUS" DEFAULT 'NOT_LAUNCHED' NOT NULL,
	"launch_options" jsonb,
	"idempotency_key" varchar,
	"package_hash" text,
	"package_storage_key" text,
	"plan" jsonb,
	"options" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"counts" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"report" jsonb,
	"error" jsonb,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone,
	"launched_at" timestamp with time zone,
	"cancel_requested_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "migration_upload" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"run_id" uuid,
	"position" integer,
	"file_name" varchar(255) NOT NULL,
	"byte_size" bigint NOT NULL,
	"status" "MIGRATION_UPLOAD_STATUS" DEFAULT 'RESERVED' NOT NULL,
	"format" varchar(16),
	"storage_key" text,
	"sha256" text,
	"source_system" varchar(64),
	"course_count" integer,
	"error" jsonb,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "migration_source_map" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"source_system" varchar(64) NOT NULL,
	"source_kind" "MIGRATION_SOURCE_KIND" NOT NULL,
	"source_id" text NOT NULL,
	"target_kind" varchar(32) NOT NULL,
	"target_id" text NOT NULL,
	"content_hash" text,
	"last_run_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "migration_source_map_target_kind_check" CHECK ("migration_source_map"."target_kind" IN ('course', 'course_section', 'lesson', 'block', 'exercise', 'question', 'organizationmember', 'asset'))
);
--> statement-breakpoint
ALTER TABLE "migration_run" ADD CONSTRAINT "migration_run_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_run" ADD CONSTRAINT "migration_run_created_by_profile_id_profile_id_fk" FOREIGN KEY ("created_by_profile_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_upload" ADD CONSTRAINT "migration_upload_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_upload" ADD CONSTRAINT "migration_upload_run_id_migration_run_id_fk" FOREIGN KEY ("run_id") REFERENCES "public"."migration_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_source_map" ADD CONSTRAINT "migration_source_map_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "migration_source_map" ADD CONSTRAINT "migration_source_map_last_run_id_migration_run_id_fk" FOREIGN KEY ("last_run_id") REFERENCES "public"."migration_run"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_migration_run_org_created_at" ON "migration_run" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "migration_run_org_idempotency_key" ON "migration_run" USING btree ("organization_id","idempotency_key") WHERE "migration_run"."idempotency_key" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "migration_run_org_source_active" ON "migration_run" USING btree ("organization_id","source_system") WHERE "migration_run"."status" IN ('ANALYZING', 'QUEUED', 'RUNNING');--> statement-breakpoint
CREATE INDEX "idx_migration_upload_org" ON "migration_upload" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "migration_upload_run_position" ON "migration_upload" USING btree ("run_id","position") WHERE "migration_upload"."run_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "migration_source_map_source_key" ON "migration_source_map" USING btree ("organization_id","source_system","source_kind","source_id");--> statement-breakpoint
CREATE INDEX "idx_migration_source_map_target" ON "migration_source_map" USING btree ("organization_id","target_kind","target_id");--> statement-breakpoint
--> Give existing MCP keys and OAuth connections the migration scopes, following 0065.
-->   - MCP keys holding the full current default gain migration:read and migration:write.
-->   - OAuth connections approved with full access gain both; read-only connections gain migration:read.
-->   - Keys and connections on a narrower custom list, or already holding either migration scope, are left alone.
--> Dynamically registered OAuth clients are raised to today's catalogue plus the migration scopes, so the ceiling
--> never blocks a refresh. The migration scopes stay out of the OAuth scope list until the MCP tools ship, so an
--> OAuth token carries them unused until then. Statements run client, then consent, then refresh token.
UPDATE "organization_api_key"
SET "scopes" = "scopes" || COALESCE((
  SELECT jsonb_agg(scope)
  FROM jsonb_array_elements_text('["migration:read", "migration:write"]'::jsonb) AS scope
  WHERE NOT "organization_api_key"."scopes" ? scope
), '[]'::jsonb)
WHERE "type" = 'mcp'
  AND "scopes" @> '["course:read", "course:write", "course:tag:write", "course:exercise:read", "course:exercise:write", "cohort:read", "cohort:write", "course:member:read", "course:member:write", "course:certificate:read", "course:certificate:write", "analytics:read", "media:write", "course:submission:read", "course:submission:write", "course:student:write", "audience:read", "audience:write", "team:read", "team:write", "organization:read", "organization:write", "organization:domain:write", "learning_path:read", "learning_path:write"]'::jsonb
  AND NOT "scopes" @> '["migration:read", "migration:write"]'::jsonb
  AND NOT "scopes" ?| ARRAY['migration:read', 'migration:write']::text[];--> statement-breakpoint
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'migration:read', 'migration:write', 'offline_access']::text[]) AS scope
  WHERE NOT scope = ANY("oauth_client"."scopes")
)
WHERE "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'migration:read', 'migration:write', 'offline_access']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['migration:read', 'migration:write']::text[]) AS scope
  WHERE NOT scope = ANY(consent."scopes")
)
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR client."scopes" @> ARRAY['migration:read', 'migration:write']::text[])
  AND consent."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'learning_path:read', 'learning_path:write']::text[]
  AND NOT consent."scopes" @> ARRAY['migration:read', 'migration:write']::text[]
  AND NOT consent."scopes" && ARRAY['migration:read', 'migration:write']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY['migration:read']::text[]
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR 'migration:read' = ANY(client."scopes"))
  AND consent."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read', 'learning_path:read']::text[]
  AND NOT consent."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'migration:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'migration:read' = ANY(consent."scopes");--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['migration:read', 'migration:write']::text[]) AS scope
  WHERE NOT scope = ANY(token."scopes")
)
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND consent."scopes" @> ARRAY['migration:read', 'migration:write']::text[]
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'learning_path:read', 'learning_path:write']::text[]
  AND NOT token."scopes" @> ARRAY['migration:read', 'migration:write']::text[]
  AND NOT token."scopes" && ARRAY['migration:read', 'migration:write']::text[];--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY['migration:read']::text[]
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND 'migration:read' = ANY(consent."scopes")
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read', 'learning_path:read']::text[]
  AND NOT token."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'migration:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'migration:read' = ANY(token."scopes");
