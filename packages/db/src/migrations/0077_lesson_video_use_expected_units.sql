ALTER TABLE "lesson_video_use" ADD COLUMN IF NOT EXISTS "expected_units" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "lesson_video_voice_claim" ADD COLUMN IF NOT EXISTS "expected_units" integer DEFAULT 0 NOT NULL;
