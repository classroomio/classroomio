--> Every statement can run again, for databases that ran an earlier version of this migration.
CREATE TABLE IF NOT EXISTS "lesson_video_question_setting" (
  "course_id" uuid PRIMARY KEY NOT NULL,
  "enabled" boolean DEFAULT false NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lesson_video_follow_up" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "course_id" uuid NOT NULL,
  "lesson_id" uuid NOT NULL,
  "service_video_id" text NOT NULL,
  "language" varchar(16) NOT NULL,
  "duration_ms" integer NOT NULL,
  "title" text,
  "added_at" timestamp with time zone,
  "added_by_profile_id" uuid,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lesson_video_question" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "course_id" uuid NOT NULL,
  "lesson_id" uuid NOT NULL,
  "profile_id" uuid NOT NULL,
  "service_video_id" text NOT NULL,
  "language" varchar(16) NOT NULL,
  "question" text NOT NULL,
  "question_key" text NOT NULL,
  "outcome" varchar(16) NOT NULL,
  "answer_id" text NOT NULL,
  "answer" text,
  "is_partial" boolean DEFAULT false NOT NULL,
  "can_explain" boolean DEFAULT false NOT NULL,
  "quote" text,
  "scene_index" integer NOT NULL,
  "position_ms" integer NOT NULL,
  "follow_up_id" uuid,
  "follow_up_started_at" timestamp with time zone,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lesson_video_question_usage" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "profile_id" uuid,
  "period_start" date NOT NULL,
  "answers" integer DEFAULT 0 NOT NULL,
  "unanswered" integer DEFAULT 0 NOT NULL,
  "videos" integer DEFAULT 0 NOT NULL
);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lesson_video_question_claim" (
  "profile_id" uuid NOT NULL,
  "lesson_id" uuid NOT NULL,
  "service_video_id" text NOT NULL,
  "question_key" text NOT NULL,
  "started_at" timestamp with time zone NOT NULL,
  CONSTRAINT "lesson_video_question_claim_pkey" PRIMARY KEY ("profile_id", "lesson_id", "service_video_id", "question_key")
);--> statement-breakpoint
ALTER TABLE "lesson_video_question_setting" DROP CONSTRAINT IF EXISTS "lesson_video_question_setting_course_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question_setting" ADD CONSTRAINT "lesson_video_question_setting_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "course"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" DROP CONSTRAINT IF EXISTS "lesson_video_follow_up_organization_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" ADD CONSTRAINT "lesson_video_follow_up_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" DROP CONSTRAINT IF EXISTS "lesson_video_follow_up_course_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" ADD CONSTRAINT "lesson_video_follow_up_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "course"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" DROP CONSTRAINT IF EXISTS "lesson_video_follow_up_lesson_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" ADD CONSTRAINT "lesson_video_follow_up_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lesson"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" DROP CONSTRAINT IF EXISTS "lesson_video_follow_up_added_by_profile_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_follow_up" ADD CONSTRAINT "lesson_video_follow_up_added_by_profile_id_fkey" FOREIGN KEY ("added_by_profile_id") REFERENCES "profile"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_question" DROP CONSTRAINT IF EXISTS "lesson_video_question_organization_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD CONSTRAINT "lesson_video_question_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question" DROP CONSTRAINT IF EXISTS "lesson_video_question_course_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD CONSTRAINT "lesson_video_question_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "course"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question" DROP CONSTRAINT IF EXISTS "lesson_video_question_lesson_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD CONSTRAINT "lesson_video_question_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lesson"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question" DROP CONSTRAINT IF EXISTS "lesson_video_question_profile_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD CONSTRAINT "lesson_video_question_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profile"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question" DROP CONSTRAINT IF EXISTS "lesson_video_question_follow_up_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question" ADD CONSTRAINT "lesson_video_question_follow_up_id_fkey" FOREIGN KEY ("follow_up_id") REFERENCES "lesson_video_follow_up"("id") ON DELETE SET NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_question_usage" DROP CONSTRAINT IF EXISTS "lesson_video_question_usage_organization_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question_usage" ADD CONSTRAINT "lesson_video_question_usage_organization_id_fkey" FOREIGN KEY ("organization_id") REFERENCES "organization"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question_usage" DROP CONSTRAINT IF EXISTS "lesson_video_question_usage_profile_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question_usage" ADD CONSTRAINT "lesson_video_question_usage_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profile"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question_claim" DROP CONSTRAINT IF EXISTS "lesson_video_question_claim_profile_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question_claim" ADD CONSTRAINT "lesson_video_question_claim_profile_id_fkey" FOREIGN KEY ("profile_id") REFERENCES "profile"("id") ON DELETE CASCADE;--> statement-breakpoint
ALTER TABLE "lesson_video_question_claim" DROP CONSTRAINT IF EXISTS "lesson_video_question_claim_lesson_id_fkey";--> statement-breakpoint
ALTER TABLE "lesson_video_question_claim" ADD CONSTRAINT "lesson_video_question_claim_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lesson"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_video_follow_up_lesson_video_unique" ON "lesson_video_follow_up" ("lesson_id", "service_video_id");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_video_question_profile_video_key_unique" ON "lesson_video_question" ("profile_id", "lesson_id", "service_video_id", "question_key");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lesson_video_question_course" ON "lesson_video_question" ("course_id", "outcome");--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_video_question_usage_student_unique" ON "lesson_video_question_usage" ("organization_id", "profile_id", "period_start") WHERE "profile_id" IS NOT NULL;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_video_question_usage_organization_unique" ON "lesson_video_question_usage" ("organization_id", "period_start") WHERE "profile_id" IS NULL;
