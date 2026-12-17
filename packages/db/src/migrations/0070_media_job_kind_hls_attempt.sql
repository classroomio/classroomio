ALTER TABLE "media_job" ADD COLUMN IF NOT EXISTS "kind" varchar(32) DEFAULT 'pipeline' NOT NULL;--> statement-breakpoint
ALTER TABLE "assets" ADD COLUMN IF NOT EXISTS "hls_attempt" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
UPDATE "media_job" SET "kind" = 'thumbnail' WHERE "job_ids" ? 'generate-thumbnail' AND NOT ("job_ids" ? 'probe-metadata') AND NOT ("job_ids" ? 'extract-audio');--> statement-breakpoint
UPDATE "media_job" SET "kind" = 'transcription' WHERE "kind" = 'pipeline' AND NOT ("job_ids" ? 'probe-metadata') AND ("job_ids" ? 'transcribe-audio' OR "status" IN ('failed', 'canceled'));
