CREATE TYPE "public"."kb_page_origin" AS ENUM('organization', 'lesson_capture');--> statement-breakpoint
CREATE TYPE "public"."kb_page_share_permission" AS ENUM('read', 'write');--> statement-breakpoint
CREATE TYPE "public"."kb_page_visibility" AS ENUM('private', 'team', 'public');--> statement-breakpoint
CREATE TYPE "public"."kb_page_comment_author_type" AS ENUM('user', 'ai');--> statement-breakpoint
CREATE TYPE "public"."kb_page_comment_thread_status" AS ENUM('open', 'resolved');--> statement-breakpoint
CREATE TABLE "analytics_kb_page_daily" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"date" date NOT NULL,
	"views" integer DEFAULT 0 NOT NULL,
	"unique_visitors" integer DEFAULT 0 NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "analytics_kb_page_daily_kb_page_date_unique" UNIQUE("kb_page_id","date")
);
--> statement-breakpoint
CREATE TABLE "kb_page_tag_assignment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"tag_id" uuid NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_page_tag_assignment_tag_kb_page_key" UNIQUE("tag_id","kb_page_id")
);
--> statement-breakpoint
CREATE TABLE "kb_page" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"owner_id" uuid NOT NULL,
	"title" varchar NOT NULL,
	"content" text DEFAULT '' NOT NULL,
	"plain_text" text DEFAULT '' NOT NULL,
	"origin" "kb_page_origin" DEFAULT 'organization' NOT NULL,
	"visibility" "kb_page_visibility" DEFAULT 'private' NOT NULL,
	"slug" varchar,
	"is_pinned" boolean DEFAULT false NOT NULL,
	"is_template" boolean DEFAULT false NOT NULL,
	"course_id" uuid,
	"lesson_id" uuid,
	"video_anchors" jsonb DEFAULT '[]'::jsonb NOT NULL,
	"converted_course_id" uuid,
	"parent_id" uuid,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"cover_image_url" varchar,
	"icon" varchar,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "kb_page_comment" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"thread_id" uuid NOT NULL,
	"author_id" uuid,
	"author_type" "kb_page_comment_author_type" DEFAULT 'user' NOT NULL,
	"body" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"deleted_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "kb_page_comment_mention" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"comment_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kb_page_comment_thread" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"status" "kb_page_comment_thread_status" DEFAULT 'open' NOT NULL,
	"anchor" jsonb NOT NULL,
	"created_by" uuid,
	"author_type" "kb_page_comment_author_type" DEFAULT 'user' NOT NULL,
	"resolved_at" timestamp with time zone,
	"resolved_by" uuid,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kb_page_favorite" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"profile_id" uuid NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_page_favorite_profile_kb_page_key" UNIQUE("profile_id","kb_page_id")
);
--> statement-breakpoint
CREATE TABLE "kb_page_share" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"shared_by" uuid NOT NULL,
	"permission" "kb_page_share_permission" DEFAULT 'read' NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_page_share_kb_page_profile_key" UNIQUE("kb_page_id","profile_id")
);
--> statement-breakpoint
CREATE TABLE "kb_page_version" (
	"id" serial PRIMARY KEY NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"old_content" text,
	"new_content" text NOT NULL,
	"changed_by" uuid NOT NULL,
	"change_source" varchar DEFAULT 'manual' NOT NULL,
	"timestamp" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "analytics_org_daily" ADD COLUMN "kb_page_views" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "analytics_page_event" ADD COLUMN "kb_page_id" uuid;--> statement-breakpoint
ALTER TABLE "analytics_kb_page_daily" ADD CONSTRAINT "analytics_kb_page_daily_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "analytics_kb_page_daily" ADD CONSTRAINT "analytics_kb_page_daily_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_tag_assignment" ADD CONSTRAINT "kb_page_tag_assignment_tag_id_fkey" FOREIGN KEY ("tag_id") REFERENCES "public"."tag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_tag_assignment" ADD CONSTRAINT "kb_page_tag_assignment_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "public"."lesson"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_converted_course_id_fkey" FOREIGN KEY ("converted_course_id") REFERENCES "public"."course"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_parent_id_fkey" FOREIGN KEY ("parent_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment" ADD CONSTRAINT "kb_page_comment_thread_id_fkey" FOREIGN KEY ("thread_id") REFERENCES "public"."kb_page_comment_thread"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment" ADD CONSTRAINT "kb_page_comment_author_id_fkey" FOREIGN KEY ("author_id") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment_mention" ADD CONSTRAINT "kb_page_comment_mention_comment_id_fkey" FOREIGN KEY ("comment_id") REFERENCES "public"."kb_page_comment"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment_mention" ADD CONSTRAINT "kb_page_comment_mention_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment_thread" ADD CONSTRAINT "kb_page_comment_thread_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment_thread" ADD CONSTRAINT "kb_page_comment_thread_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_comment_thread" ADD CONSTRAINT "kb_page_comment_thread_resolved_by_fkey" FOREIGN KEY ("resolved_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_favorite" ADD CONSTRAINT "kb_page_favorite_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_favorite" ADD CONSTRAINT "kb_page_favorite_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_share" ADD CONSTRAINT "kb_page_share_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_share" ADD CONSTRAINT "kb_page_share_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_share" ADD CONSTRAINT "kb_page_share_shared_by_fkey" FOREIGN KEY ("shared_by") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_version" ADD CONSTRAINT "kb_page_version_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_version" ADD CONSTRAINT "kb_page_version_changed_by_fkey" FOREIGN KEY ("changed_by") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_and_org_date" ON "analytics_kb_page_daily" USING btree ("org_id","date");--> statement-breakpoint
CREATE INDEX "idx_and_kb_page_date" ON "analytics_kb_page_daily" USING btree ("kb_page_id","date");--> statement-breakpoint
CREATE INDEX "idx_kb_page_tag_assignment_tag_id" ON "kb_page_tag_assignment" USING btree ("tag_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_tag_assignment_kb_page_id" ON "kb_page_tag_assignment" USING btree ("kb_page_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_organization_owner_updated" ON "kb_page" USING btree ("organization_id","owner_id","updated_at");--> statement-breakpoint
CREATE INDEX "idx_kb_page_parent_sort" ON "kb_page" USING btree ("parent_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_kb_page_org_parent" ON "kb_page" USING btree ("organization_id","parent_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_lesson_id" ON "kb_page" USING btree ("lesson_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_origin" ON "kb_page" USING btree ("origin");--> statement-breakpoint
CREATE INDEX "idx_kb_page_visibility" ON "kb_page" USING btree ("organization_id","visibility");--> statement-breakpoint
CREATE INDEX "idx_kb_page_is_template" ON "kb_page" USING btree ("organization_id","is_template");--> statement-breakpoint
CREATE INDEX "idx_kb_page_public_search" ON "kb_page" USING gin ((setweight(to_tsvector('english', coalesce("title", '')), 'A') || setweight(to_tsvector('english', coalesce("plain_text", '')), 'B'))) WHERE "kb_page"."visibility" = 'public' AND "kb_page"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "kb_page_owner_lesson_capture_key" ON "kb_page" USING btree ("owner_id","lesson_id") WHERE "kb_page"."origin" = 'lesson_capture' AND "kb_page"."deleted_at" IS NULL;--> statement-breakpoint
CREATE UNIQUE INDEX "kb_page_org_slug_key" ON "kb_page" USING btree ("organization_id","slug") WHERE "kb_page"."deleted_at" IS NULL AND "kb_page"."slug" IS NOT NULL;--> statement-breakpoint
CREATE INDEX "idx_kb_page_comment_thread_id_created" ON "kb_page_comment" USING btree ("thread_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_kb_page_comment_mention_comment_id" ON "kb_page_comment_mention" USING btree ("comment_id");--> statement-breakpoint
CREATE UNIQUE INDEX "idx_kb_page_comment_mention_unique" ON "kb_page_comment_mention" USING btree ("comment_id","profile_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_comment_thread_kb_page_id_status" ON "kb_page_comment_thread" USING btree ("kb_page_id","status");--> statement-breakpoint
CREATE INDEX "idx_kb_page_comment_thread_kb_page_id_created" ON "kb_page_comment_thread" USING btree ("kb_page_id","created_at");--> statement-breakpoint
CREATE INDEX "idx_kb_page_favorite_profile" ON "kb_page_favorite" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_share_profile" ON "kb_page_share" USING btree ("profile_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_share_kb_page" ON "kb_page_share" USING btree ("kb_page_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_version_kb_page_id_timestamp" ON "kb_page_version" USING btree ("kb_page_id","timestamp");--> statement-breakpoint
ALTER TABLE "analytics_page_event" ADD CONSTRAINT "analytics_page_event_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_ape_kb_page_occurred" ON "analytics_page_event" USING btree ("kb_page_id","occurred_at");
--> statement-breakpoint
ALTER TABLE "block_placement" ALTER COLUMN "lesson_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "block_placement" ADD COLUMN "kb_page_id" uuid;--> statement-breakpoint
ALTER TABLE "block_placement" ADD CONSTRAINT "block_placement_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE cascade;--> statement-breakpoint
ALTER TABLE "block_placement" ADD CONSTRAINT "block_placement_kb_page_position_unique" UNIQUE("kb_page_id","position");--> statement-breakpoint
ALTER TABLE "block_placement" ADD CONSTRAINT "block_placement_kb_page_block_unique" UNIQUE("kb_page_id","block_id");--> statement-breakpoint
ALTER TABLE "block_placement" ADD CONSTRAINT "block_placement_one_owner_check" CHECK (num_nonnulls("block_placement"."lesson_id", "block_placement"."kb_page_id") = 1);
--> statement-breakpoint
CREATE TYPE "public"."kb_space_visibility" AS ENUM('team', 'members', 'anyone');--> statement-breakpoint
CREATE TYPE "public"."kb_page_status" AS ENUM('draft', 'published');--> statement-breakpoint
CREATE TABLE "kb_space" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"name" varchar NOT NULL,
	"icon" varchar,
	"visibility" "kb_space_visibility" DEFAULT 'team' NOT NULL,
	"sort_order" integer DEFAULT 0 NOT NULL,
	"created_by" uuid,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kb_space" ADD CONSTRAINT "kb_space_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_space" ADD CONSTRAINT "kb_space_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_kb_space_org_sort" ON "kb_space" USING btree ("organization_id","sort_order");--> statement-breakpoint
ALTER TABLE "kb_page" ADD COLUMN "space_id" uuid;--> statement-breakpoint
ALTER TABLE "kb_page" ADD COLUMN "status" "kb_page_status" DEFAULT 'draft' NOT NULL;--> statement-breakpoint
ALTER TABLE "kb_page" ADD COLUMN "verified_until" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kb_page" ADD COLUMN "verified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "kb_page" ADD COLUMN "verified_by" uuid;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_space_id_fkey" FOREIGN KEY ("space_id") REFERENCES "public"."kb_space"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_verified_by_fkey" FOREIGN KEY ("verified_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_kb_page_space_parent_sort" ON "kb_page" USING btree ("space_id","parent_id","sort_order");--> statement-breakpoint
CREATE INDEX "idx_kb_page_org_verified_until" ON "kb_page" USING btree ("organization_id","verified_until") WHERE "kb_page"."verified_until" IS NOT NULL AND "kb_page"."deleted_at" IS NULL;--> statement-breakpoint
UPDATE "kb_page" SET "status" = 'published';--> statement-breakpoint
INSERT INTO "kb_space" ("organization_id", "name", "icon", "visibility", "sort_order")
SELECT DISTINCT "organization_id", 'Team', '👥', 'team'::"kb_space_visibility", 0
FROM "kb_page"
WHERE "origin" = 'organization' AND "visibility" = 'team' AND "is_template" = false;--> statement-breakpoint
INSERT INTO "kb_space" ("organization_id", "name", "icon", "visibility", "sort_order")
SELECT DISTINCT "organization_id", 'Help center', '🌐', 'anyone'::"kb_space_visibility", 1
FROM "kb_page"
WHERE "origin" = 'organization' AND "visibility" = 'public' AND "is_template" = false;--> statement-breakpoint
UPDATE "kb_page" SET "space_id" = "kb_space"."id"
FROM "kb_space"
WHERE "kb_space"."organization_id" = "kb_page"."organization_id"
	AND "kb_page"."origin" = 'organization'
	AND "kb_page"."is_template" = false
	AND (
		("kb_page"."visibility" = 'team' AND "kb_space"."visibility" = 'team')
		OR ("kb_page"."visibility" = 'public' AND "kb_space"."visibility" = 'anyone')
	);--> statement-breakpoint
UPDATE "kb_page" SET "visibility" = 'team' WHERE "visibility" = 'public';--> statement-breakpoint
DROP INDEX "idx_kb_page_public_search";--> statement-breakpoint
CREATE INDEX "idx_kb_page_public_search" ON "kb_page" USING gin ((setweight(to_tsvector('english', coalesce("title", '')), 'A') || setweight(to_tsvector('english', coalesce("plain_text", '')), 'B'))) WHERE "kb_page"."status" = 'published' AND "kb_page"."space_id" IS NOT NULL AND "kb_page"."deleted_at" IS NULL;
--> statement-breakpoint
ALTER TABLE "kb_page" ADD COLUMN "updated_by" uuid;--> statement-breakpoint
ALTER TABLE "kb_page" ADD CONSTRAINT "kb_page_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE TABLE "kb_page_feedback" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"visitor_key" uuid NOT NULL,
	"helpful" boolean NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_page_feedback_kb_page_visitor_key" UNIQUE("kb_page_id","visitor_key")
);
--> statement-breakpoint
ALTER TABLE "kb_page_feedback" ADD CONSTRAINT "kb_page_feedback_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE TYPE "public"."kb_source_provider" AS ENUM('notion', 'confluence');--> statement-breakpoint
CREATE TYPE "public"."kb_source_status" AS ENUM('connected', 'importing', 'syncing', 'synced', 'error');--> statement-breakpoint
CREATE TYPE "public"."kb_source_schedule" AS ENUM('hourly', 'daily', 'manual');--> statement-breakpoint
CREATE TYPE "public"."kb_source_run_kind" AS ENUM('import', 'sync');--> statement-breakpoint
CREATE TYPE "public"."kb_source_run_trigger" AS ENUM('initial', 'manual', 'schedule');--> statement-breakpoint
CREATE TYPE "public"."kb_source_run_status" AS ENUM('queued', 'running', 'succeeded', 'failed');--> statement-breakpoint
CREATE TYPE "public"."kb_source_run_item_action" AS ENUM('created', 'updated', 'moved', 'removed', 'skipped', 'failed');--> statement-breakpoint
CREATE TABLE "kb_source" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"provider" "kb_source_provider" NOT NULL,
	"account_name" varchar NOT NULL,
	"account_url" varchar,
	"external_account_id" varchar NOT NULL,
	"access_token_encrypted" text NOT NULL,
	"refresh_token_encrypted" text,
	"token_expires_at" timestamp with time zone,
	"status" "kb_source_status" DEFAULT 'connected' NOT NULL,
	"schedule" "kb_source_schedule" DEFAULT 'daily' NOT NULL,
	"skip_restricted" boolean DEFAULT true NOT NULL,
	"flag_lessons" boolean DEFAULT true NOT NULL,
	"last_synced_at" timestamp with time zone,
	"next_sync_at" timestamp with time zone,
	"last_error" text,
	"created_by" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
CREATE TABLE "kb_source_container" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"external_id" varchar NOT NULL,
	"name" varchar NOT NULL,
	"external_url" varchar,
	"page_count" integer DEFAULT 0 NOT NULL,
	"is_synced" boolean DEFAULT false NOT NULL,
	"target_space_id" uuid,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_source_container_source_external_key" UNIQUE("source_id","external_id")
);
--> statement-breakpoint
CREATE TABLE "kb_page_source" (
	"kb_page_id" uuid PRIMARY KEY NOT NULL,
	"source_id" uuid NOT NULL,
	"container_id" uuid,
	"external_id" varchar NOT NULL,
	"external_parent_id" varchar,
	"external_url" varchar,
	"external_path" varchar DEFAULT '' NOT NULL,
	"external_version" varchar,
	"content_hash" varchar,
	"last_synced_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"detached_at" timestamp with time zone,
	CONSTRAINT "kb_page_source_source_external_key" UNIQUE("source_id","external_id")
);
--> statement-breakpoint
CREATE TABLE "kb_source_run" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"source_id" uuid NOT NULL,
	"kind" "kb_source_run_kind" NOT NULL,
	"trigger" "kb_source_run_trigger" NOT NULL,
	"status" "kb_source_run_status" DEFAULT 'queued' NOT NULL,
	"pages_total" integer DEFAULT 0 NOT NULL,
	"pages_done" integer DEFAULT 0 NOT NULL,
	"created_count" integer DEFAULT 0 NOT NULL,
	"updated_count" integer DEFAULT 0 NOT NULL,
	"removed_count" integer DEFAULT 0 NOT NULL,
	"skipped_count" integer DEFAULT 0 NOT NULL,
	"failed_count" integer DEFAULT 0 NOT NULL,
	"error" text,
	"triggered_by" uuid,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"started_at" timestamp with time zone,
	"finished_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "kb_source_run_item" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"run_id" uuid NOT NULL,
	"kb_page_id" uuid,
	"external_id" varchar NOT NULL,
	"title" varchar NOT NULL,
	"action" "kb_source_run_item_action" NOT NULL,
	"detail" text,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kb_source" ADD CONSTRAINT "kb_source_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source" ADD CONSTRAINT "kb_source_created_by_fkey" FOREIGN KEY ("created_by") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source_container" ADD CONSTRAINT "kb_source_container_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "public"."kb_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source_container" ADD CONSTRAINT "kb_source_container_target_space_id_fkey" FOREIGN KEY ("target_space_id") REFERENCES "public"."kb_space"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_source" ADD CONSTRAINT "kb_page_source_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_source" ADD CONSTRAINT "kb_page_source_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "public"."kb_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_source" ADD CONSTRAINT "kb_page_source_container_id_fkey" FOREIGN KEY ("container_id") REFERENCES "public"."kb_source_container"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source_run" ADD CONSTRAINT "kb_source_run_source_id_fkey" FOREIGN KEY ("source_id") REFERENCES "public"."kb_source"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source_run" ADD CONSTRAINT "kb_source_run_triggered_by_fkey" FOREIGN KEY ("triggered_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source_run_item" ADD CONSTRAINT "kb_source_run_item_run_id_fkey" FOREIGN KEY ("run_id") REFERENCES "public"."kb_source_run"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_source_run_item" ADD CONSTRAINT "kb_source_run_item_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_kb_source_organization" ON "kb_source" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "idx_kb_source_next_sync" ON "kb_source" USING btree ("next_sync_at");--> statement-breakpoint
CREATE INDEX "idx_kb_source_run_source_created" ON "kb_source_run" USING btree ("source_id","created_at");--> statement-breakpoint
CREATE UNIQUE INDEX "kb_source_run_one_active_key" ON "kb_source_run" USING btree ("source_id") WHERE "kb_source_run"."status" IN ('queued', 'running');--> statement-breakpoint
CREATE INDEX "idx_kb_source_run_item_run" ON "kb_source_run_item" USING btree ("run_id");--> statement-breakpoint
--> Give existing MCP keys and OAuth connections the Knowledge Base scopes, the same way 0065 did for learning
--> paths: MCP keys holding the current pre-kb default gain kb:read and kb:write; OAuth connections approved with full
--> access gain both, read-only ones gain kb:read only. Grants with a narrower custom list, or already holding either kb
--> scope, are left alone. Dynamically registered OAuth clients are raised to today's scope list. Statements run client,
--> then consent, then refresh token, and each is a no-op on a second run.
UPDATE "organization_api_key"
SET "scopes" = "scopes" || COALESCE((
  SELECT jsonb_agg(scope)
  FROM jsonb_array_elements_text('["kb:read", "kb:write"]'::jsonb) AS scope
  WHERE NOT "organization_api_key"."scopes" ? scope
), '[]'::jsonb)
WHERE "type" = 'mcp'
  AND "scopes" @> '["course:read", "course:write", "course:tag:write", "course:exercise:read", "course:exercise:write", "cohort:read", "cohort:write", "course:member:read", "course:member:write", "course:certificate:read", "course:certificate:write", "analytics:read", "media:write", "course:submission:read", "course:submission:write", "course:student:write", "audience:read", "audience:write", "team:read", "team:write", "organization:read", "organization:write", "organization:domain:write", "learning_path:read", "learning_path:write"]'::jsonb
  AND NOT "scopes" @> '["kb:read", "kb:write"]'::jsonb
  AND NOT "scopes" ?| ARRAY['kb:read', 'kb:write']::text[];--> statement-breakpoint
UPDATE "oauth_client"
SET "scopes" = "scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'kb:read', 'kb:write', 'offline_access']::text[]) AS scope
  WHERE NOT scope = ANY("oauth_client"."scopes")
)
WHERE "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT "scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write', 'organization:domain:write', 'learning_path:read', 'learning_path:write', 'webhook:subscription:read', 'webhook:subscription:write', 'kb:read', 'kb:write', 'offline_access']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['kb:read', 'kb:write']::text[]) AS scope
  WHERE NOT scope = ANY(consent."scopes")
)
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR client."scopes" @> ARRAY['kb:read', 'kb:write']::text[])
  AND consent."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT consent."scopes" @> ARRAY['kb:read', 'kb:write']::text[]
  AND NOT consent."scopes" && ARRAY['kb:read', 'kb:write']::text[];--> statement-breakpoint
UPDATE "oauth_consent" AS consent
SET "scopes" = consent."scopes" || ARRAY['kb:read']::text[]
FROM "oauth_client" AS client
WHERE client."client_id" = consent."client_id"
  AND (client."scopes" IS NULL OR 'kb:read' = ANY(client."scopes"))
  AND consent."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read']::text[]
  AND NOT consent."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'kb:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'kb:read' = ANY(consent."scopes");--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY(
  SELECT scope FROM unnest(ARRAY['kb:read', 'kb:write']::text[]) AS scope
  WHERE NOT scope = ANY(token."scopes")
)
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND consent."scopes" @> ARRAY['kb:read', 'kb:write']::text[]
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:write', 'course:tag:write', 'course:exercise:read', 'course:exercise:write', 'cohort:read', 'cohort:write', 'course:member:read', 'course:member:write', 'course:certificate:read', 'course:certificate:write', 'analytics:read', 'media:write', 'course:submission:read', 'course:submission:write', 'course:student:write', 'audience:read', 'audience:write', 'team:read', 'team:write', 'organization:read', 'organization:write']::text[]
  AND NOT token."scopes" @> ARRAY['kb:read', 'kb:write']::text[]
  AND NOT token."scopes" && ARRAY['kb:read', 'kb:write']::text[];--> statement-breakpoint
UPDATE "oauth_refresh_token" AS token
SET "scopes" = token."scopes" || ARRAY['kb:read']::text[]
FROM "oauth_consent" AS consent
WHERE consent."user_id" = token."user_id"
  AND consent."client_id" = token."client_id"
  AND consent."reference_id" = token."reference_id"
  AND 'kb:read' = ANY(consent."scopes")
  AND token."revoked" IS NULL
  AND token."expires_at" > now()
  AND token."scopes" @> ARRAY['course:read', 'course:exercise:read', 'cohort:read', 'course:member:read', 'course:certificate:read', 'analytics:read', 'course:submission:read', 'audience:read', 'team:read', 'organization:read']::text[]
  AND NOT token."scopes" && ARRAY['course:write', 'course:tag:write', 'course:exercise:write', 'cohort:write', 'course:member:write', 'course:certificate:write', 'media:write', 'course:submission:write', 'course:student:write', 'audience:write', 'team:write', 'organization:write', 'organization:domain:write', 'learning_path:write', 'kb:write', 'course_import:draft:create', 'course_import:draft:update', 'course_import:draft:publish']::text[]
  AND NOT 'kb:read' = ANY(token."scopes");--> statement-breakpoint
CREATE TABLE "kb_page_citation" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"lesson_id" uuid NOT NULL,
	"cited_content_hash" varchar NOT NULL,
	"cited_block_hashes" jsonb DEFAULT '{}'::jsonb NOT NULL,
	"cited_source_hash" varchar,
	"cited_by" uuid,
	"cited_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_page_citation_lesson_kb_page_key" UNIQUE("lesson_id","kb_page_id")
);
--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD CONSTRAINT "kb_page_citation_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD CONSTRAINT "kb_page_citation_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD CONSTRAINT "kb_page_citation_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "public"."lesson"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD CONSTRAINT "kb_page_citation_cited_by_fkey" FOREIGN KEY ("cited_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_kb_page_citation_kb_page" ON "kb_page_citation" USING btree ("kb_page_id");--> statement-breakpoint
CREATE INDEX "idx_kb_page_citation_org" ON "kb_page_citation" USING btree ("organization_id");--> statement-breakpoint
CREATE TYPE "public"."kb_reader_scope" AS ENUM('anonymous', 'member', 'team');--> statement-breakpoint
CREATE TABLE "kb_unanswered_question" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"question" text NOT NULL,
	"reader_scope" "kb_reader_scope" NOT NULL,
	"asked_by" uuid,
	"created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL
);
--> statement-breakpoint
ALTER TABLE "kb_unanswered_question" ADD CONSTRAINT "kb_unanswered_question_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "kb_unanswered_question" ADD CONSTRAINT "kb_unanswered_question_asked_by_fkey" FOREIGN KEY ("asked_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "idx_kb_unanswered_question_org_created" ON "kb_unanswered_question" USING btree ("organization_id","created_at");--> statement-breakpoint
CREATE TYPE "public"."ai_usage_source" AS ENUM('course_ai', 'kb_ask_team', 'kb_ask_public');--> statement-breakpoint
ALTER TABLE "ai_token_usage" ALTER COLUMN "user_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_token_usage" ALTER COLUMN "course_id" DROP NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_token_usage" ADD COLUMN "source" "ai_usage_source" DEFAULT 'course_ai' NOT NULL;--> statement-breakpoint
ALTER TABLE "ai_token_usage" ALTER COLUMN "source" DROP DEFAULT;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD COLUMN IF NOT EXISTS "is_required" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD COLUMN IF NOT EXISTS "anchor_block_id" varchar;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD COLUMN IF NOT EXISTS "sort_order" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "kb_page_citation" ADD COLUMN IF NOT EXISTS "note" varchar(280);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "kb_page_read" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kb_page_id" uuid NOT NULL,
	"profile_id" uuid NOT NULL,
	"lesson_id" uuid,
	"max_progress" smallint DEFAULT 0 NOT NULL,
	"read_content_hash" varchar,
	"opened_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	"completed_at" timestamp with time zone,
	"updated_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
	CONSTRAINT "kb_page_read_kb_page_profile_key" UNIQUE("kb_page_id","profile_id"),
	CONSTRAINT "kb_page_read_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "kb_page_read_kb_page_id_fkey" FOREIGN KEY ("kb_page_id") REFERENCES "public"."kb_page"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "kb_page_read_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE cascade ON UPDATE no action,
	CONSTRAINT "kb_page_read_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "public"."lesson"("id") ON DELETE set null ON UPDATE no action
);
--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_kb_page_read_profile" ON "kb_page_read" USING btree ("profile_id");--> statement-breakpoint
ALTER TABLE "organizationmember_email_notifications" ADD COLUMN IF NOT EXISTS "kb_comments" boolean DEFAULT true NOT NULL;
--> statement-breakpoint
ALTER TABLE "kb_space" ADD COLUMN IF NOT EXISTS "slug" varchar;--> statement-breakpoint
DO $$
DECLARE
	space_row record;
	base_slug varchar;
	candidate varchar;
	suffix varchar;
	counter integer;
BEGIN
	FOR space_row IN
		SELECT "id", "organization_id", "name" FROM "kb_space" WHERE "slug" IS NULL
		ORDER BY "organization_id", "sort_order", "created_at", "id"
	LOOP
		base_slug := rtrim(left(trim(both '-' from regexp_replace(lower(space_row."name"), '[^a-z0-9]+', '-', 'g')), 80), '-');
		IF base_slug = '' THEN
			base_slug := 'untitled';
		END IF;
		candidate := base_slug;
		counter := 2;
		WHILE EXISTS (
			SELECT 1 FROM "kb_space" WHERE "organization_id" = space_row."organization_id" AND "slug" = candidate
		) LOOP
			suffix := '-' || counter;
			candidate := rtrim(left(base_slug, 80 - length(suffix)), '-') || suffix;
			counter := counter + 1;
		END LOOP;
		UPDATE "kb_space" SET "slug" = candidate WHERE "id" = space_row."id";
	END LOOP;
END $$;--> statement-breakpoint
ALTER TABLE "kb_space" ALTER COLUMN "slug" SET NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "kb_space_org_slug_key" ON "kb_space" USING btree ("organization_id","slug");
