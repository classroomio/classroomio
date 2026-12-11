CREATE TYPE "public"."SITE_PAGE_KIND" AS ENUM('HOME', 'CUSTOM', 'COURSE_TEMPLATE', 'CATALOG', 'NOT_FOUND', 'POST_TEMPLATE');--> statement-breakpoint
CREATE TYPE "public"."SITE_PAGE_STATUS" AS ENUM('DRAFT', 'PUBLISHED');--> statement-breakpoint
CREATE TABLE "site" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"theme" jsonb NOT NULL,
	"draft_chrome" jsonb NOT NULL,
	"custom_css" text,
	"published_snapshot" jsonb,
	"published_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_organization_id_unique" UNIQUE("organization_id")
);
--> statement-breakpoint
CREATE TABLE "site_block_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"page_id" uuid NOT NULL,
	"block_id" text NOT NULL,
	"course_id" uuid,
	"post_id" uuid,
	"position" integer NOT NULL,
	CONSTRAINT "site_block_item_one_target" CHECK (num_nonnulls("site_block_item"."course_id", "site_block_item"."post_id") = 1)
);
--> statement-breakpoint
CREATE TABLE "site_form_submission" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"page_id" uuid,
	"block_id" text NOT NULL,
	"fields" jsonb NOT NULL,
	"contact_id" bigint,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"kind" "SITE_PAGE_KIND" NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"seo" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"show_in_nav" boolean DEFAULT false NOT NULL,
	"access" text DEFAULT 'public' NOT NULL,
	"draft_document" jsonb NOT NULL,
	"published_document" jsonb,
	"status" "SITE_PAGE_STATUS" DEFAULT 'DRAFT' NOT NULL,
	"draft_version" integer DEFAULT 1 NOT NULL,
	"position" integer DEFAULT 0 NOT NULL,
	"updated_by_profile_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_post" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"slug" text NOT NULL,
	"title" text NOT NULL,
	"excerpt" text,
	"cover_image" jsonb,
	"body" text DEFAULT '' NOT NULL,
	"seo" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"status" text DEFAULT 'draft' NOT NULL,
	"publish_at" timestamp with time zone,
	"author_profile_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "site_post_status_check" CHECK ("site_post"."status" in ('draft', 'published', 'scheduled'))
);
--> statement-breakpoint
CREATE TABLE "site_post_tag" (
	"post_id" uuid NOT NULL,
	"tag_id" uuid NOT NULL,
	CONSTRAINT "site_post_tag_post_id_tag_id_pk" PRIMARY KEY("post_id","tag_id")
);
--> statement-breakpoint
CREATE TABLE "site_redirect" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"from_path" text NOT NULL,
	"to_path" text NOT NULL,
	"permanent" boolean DEFAULT true NOT NULL
);
--> statement-breakpoint
CREATE TABLE "site_revision" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"site_id" uuid NOT NULL,
	"label" text,
	"snapshot" jsonb NOT NULL,
	"published_by_profile_id" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "site" ADD CONSTRAINT "site_organization_id_organization_id_fk" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_block_item" ADD CONSTRAINT "site_block_item_page_id_site_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."site_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_block_item" ADD CONSTRAINT "site_block_item_course_id_course_id_fk" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_block_item" ADD CONSTRAINT "site_block_item_post_id_site_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."site_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_form_submission" ADD CONSTRAINT "site_form_submission_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_form_submission" ADD CONSTRAINT "site_form_submission_page_id_site_page_id_fk" FOREIGN KEY ("page_id") REFERENCES "public"."site_page"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_form_submission" ADD CONSTRAINT "site_form_submission_contact_id_organization_contacts_id_fk" FOREIGN KEY ("contact_id") REFERENCES "public"."organization_contacts"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_page" ADD CONSTRAINT "site_page_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_page" ADD CONSTRAINT "site_page_updated_by_profile_id_profile_id_fk" FOREIGN KEY ("updated_by_profile_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_post" ADD CONSTRAINT "site_post_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_post" ADD CONSTRAINT "site_post_author_profile_id_profile_id_fk" FOREIGN KEY ("author_profile_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_post_tag" ADD CONSTRAINT "site_post_tag_post_id_site_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."site_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_post_tag" ADD CONSTRAINT "site_post_tag_tag_id_tag_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_redirect" ADD CONSTRAINT "site_redirect_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_revision" ADD CONSTRAINT "site_revision_site_id_site_id_fk" FOREIGN KEY ("site_id") REFERENCES "public"."site"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "site_revision" ADD CONSTRAINT "site_revision_published_by_profile_id_profile_id_fk" FOREIGN KEY ("published_by_profile_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "site_block_item_page_block_idx" ON "site_block_item" USING btree ("page_id","block_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_block_item_page_block_course_uq" ON "site_block_item" USING btree ("page_id","block_id","course_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_block_item_page_block_post_uq" ON "site_block_item" USING btree ("page_id","block_id","post_id");--> statement-breakpoint
CREATE INDEX "site_form_submission_site_created_idx" ON "site_form_submission" USING btree ("site_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "site_page_site_slug_uq" ON "site_page" USING btree ("site_id","slug");--> statement-breakpoint
CREATE UNIQUE INDEX "site_post_site_slug_uq" ON "site_post" USING btree ("site_id","slug");--> statement-breakpoint
CREATE INDEX "site_post_site_status_publish_idx" ON "site_post" USING btree ("site_id","status","publish_at");--> statement-breakpoint
CREATE INDEX "site_post_tag_tag_idx" ON "site_post_tag" USING btree ("tag_id");--> statement-breakpoint
CREATE UNIQUE INDEX "site_redirect_from_uq" ON "site_redirect" USING btree ("site_id","from_path");--> statement-breakpoint
CREATE INDEX "site_revision_site_created_idx" ON "site_revision" USING btree ("site_id","created_at");
--> statement-breakpoint
--> Give existing MCP keys and OAuth connections the site scopes, the same way
--> 0065_learning_path_scope_access gave them the learning path scopes:
-->   - MCP keys holding the current pre-site default gain site:read and site:write.
-->   - OAuth connections approved with full access gain both site scopes; connections
-->     approved read-only gain site:read only.
-->   - Keys and connections approved for a narrower custom list are left alone, and a grant
-->     that already holds either site scope is never widened.
--> Dynamically registered OAuth clients are raised to today's scope list so reconnecting
--> can't fail with invalid_scope. Statements run client, then consent, then refresh token,
--> keeping refresh token ⊆ consent ⊆ client true after every step. oauth_consent.created_at
--> is never written. Every statement is a no-op on a second run.
UPDATE "organization_api_key"
SET "scopes" = "scopes" || COALESCE((
  SELECT jsonb_agg(scope)
  FROM jsonb_array_elements_text('["site:read", "site:write"]'::jsonb) AS scope
  WHERE NOT "organization_api_key"."scopes" ? scope
), '[]'::jsonb)
WHERE "type" = 'mcp'
  AND "scopes" @> '["course:read", "course:write", "course:tag:write", "course:exercise:read", "course:exercise:write", "cohort:read", "cohort:write", "course:member:read", "course:member:write", "course:certificate:read", "course:certificate:write", "analytics:read", "media:write", "course:submission:read", "course:submission:write", "course:student:write", "audience:read", "audience:write", "team:read", "team:write", "organization:read", "organization:write", "organization:domain:write", "learning_path:read", "learning_path:write"]'::jsonb
  AND NOT "scopes" @> '["site:read", "site:write"]'::jsonb
  AND NOT "scopes" ?| ARRAY['site:read', 'site:write']::text[];--> statement-breakpoint
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'site:read', 'site:write', 'offline_access']::text[]) AS scope
  WHERE NOT scope = ANY("oauth_client"."scopes")
)
WHERE "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'site:read', 'site:write', 'offline_access']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['site:read', 'site:write']::text[]) AS scope
  WHERE NOT scope = ANY(consent."scopes")
)
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR client."scopes" @> ARRAY['site:read', 'site:write']::text[])
  AND consent."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT consent."scopes" @> ARRAY['site:read', 'site:write']::text[]
  AND NOT consent."scopes" && ARRAY['site:read', 'site:write']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY['site:read']::text[]
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR 'site:read' = ANY(client."scopes"))
  AND consent."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read']::text[]
  AND NOT consent."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'site:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'site:read' = ANY(consent."scopes");--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['site:read', 'site:write']::text[]) AS scope
  WHERE NOT scope = ANY(token."scopes")
)
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND consent."scopes" @> ARRAY['site:read', 'site:write']::text[]
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT token."scopes" @> ARRAY['site:read', 'site:write']::text[]
  AND NOT token."scopes" && ARRAY['site:read', 'site:write']::text[];--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY['site:read']::text[]
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND 'site:read' = ANY(consent."scopes")
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read']::text[]
  AND NOT token."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'site:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'site:read' = ANY(token."scopes");
