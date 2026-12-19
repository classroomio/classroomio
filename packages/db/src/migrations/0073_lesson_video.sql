--> Cached "explain as video" scene scripts and the narration clips that go with them.
--> A script is keyed by (organization, hash of the lesson text, language, script version), so replaying a lesson
--> costs nothing and editing the lesson misses the cache instead of serving a stale script.
CREATE TABLE IF NOT EXISTS "lesson_video" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "organization_id" uuid NOT NULL,
  "course_id" uuid NOT NULL,
  "lesson_id" uuid NOT NULL,
  "content_hash" varchar(64) NOT NULL,
  "language" varchar(16) NOT NULL,
  "script_version" varchar(16) NOT NULL,
  "status" varchar(16) DEFAULT 'ready' NOT NULL,
  "title" text,
  "script" jsonb NOT NULL,
  "llm_provider" varchar(32),
  "llm_model" varchar(64),
  "tts_provider" varchar(32),
  "tts_model" varchar(64),
  "narration_characters" integer DEFAULT 0 NOT NULL,
  "cost_units" integer DEFAULT 0 NOT NULL,
  "created_by" uuid,
  "error" text,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL,
  "updated_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_video_content_language_version_unique" ON "lesson_video" ("organization_id", "content_hash", "language", "script_version");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lesson_video_lesson" ON "lesson_video" ("lesson_id", "status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_lesson_video_org_created" ON "lesson_video" ("organization_id", "created_at");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "lesson_video_clip" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "lesson_video_id" uuid NOT NULL,
  "segment_index" integer NOT NULL,
  "text" text NOT NULL,
  "mime_type" varchar(32) DEFAULT 'audio/mpeg' NOT NULL,
  "audio_base64" text NOT NULL,
  "words" jsonb NOT NULL,
  "duration_ms" integer NOT NULL,
  "created_at" timestamp with time zone DEFAULT now() NOT NULL
);--> statement-breakpoint
ALTER TABLE "lesson_video_clip" ADD CONSTRAINT "lesson_video_clip_lesson_video_id_fkey" FOREIGN KEY ("lesson_video_id") REFERENCES "lesson_video"("id") ON DELETE CASCADE;--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS "lesson_video_clip_segment_unique" ON "lesson_video_clip" ("lesson_video_id", "segment_index");
