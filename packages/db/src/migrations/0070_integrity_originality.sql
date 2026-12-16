CREATE TABLE IF NOT EXISTS "integrity_org_settings" (
	"org_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean DEFAULT false NOT NULL,
	"default_on" boolean DEFAULT true NOT NULL,
	"student_visibility" varchar(20) DEFAULT 'hidden' NOT NULL,
	"corpus_scope" varchar(20) DEFAULT 'exercise_lineage' NOT NULL,
	"index_submissions" boolean DEFAULT true NOT NULL,
	"retention_months" integer DEFAULT 36 NOT NULL,
	"min_match_words" integer DEFAULT 8 NOT NULL,
	"exclude_quotes" boolean DEFAULT true NOT NULL,
	"exclude_bibliography" boolean DEFAULT true NOT NULL,
	"web_sources_enabled" boolean DEFAULT false NOT NULL,
	"ai_indicator_enabled" boolean DEFAULT false NOT NULL,
	"process_evidence_enabled" boolean DEFAULT false NOT NULL,
	"updated_by" uuid,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_exercise_settings" (
	"exercise_id" uuid PRIMARY KEY NOT NULL,
	"enabled" boolean,
	"student_visibility" varchar(20),
	"index_submissions" boolean,
	"reference_text" text,
	"draft_checks_enabled" boolean DEFAULT false NOT NULL,
	"last_recheck_at" timestamp with time zone,
	"due_rechecked_for" timestamp,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_exercise_lineage" (
	"exercise_id" uuid PRIMARY KEY NOT NULL,
	"root_exercise_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_document" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"question_id" bigint NOT NULL,
	"source_kind" varchar(10) NOT NULL,
	"text" text NOT NULL,
	"word_count" integer NOT NULL,
	"language" varchar(16),
	"content_hash" varchar(64) NOT NULL,
	"indexed" boolean DEFAULT true NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrity_document_submission_question_kind_key" UNIQUE("submission_id","question_id","source_kind")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_check" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"course_id" uuid NOT NULL,
	"exercise_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"status" varchar(20) DEFAULT 'queued' NOT NULL,
	"trigger" varchar(20) DEFAULT 'submission' NOT NULL,
	"run_id" uuid,
	"skip_reason" varchar(40),
	"error_code" varchar(64),
	"similarity_percent" double precision,
	"paraphrase_percent" double precision,
	"ai_indicator" jsonb,
	"flags" jsonb,
	"document_results" jsonb,
	"engine_version" varchar(64),
	"cost_units" integer DEFAULT 0 NOT NULL,
	"requested_by" uuid,
	"review_status" varchar(20) DEFAULT 'unreviewed' NOT NULL,
	"review_note" text,
	"reviewed_by" uuid,
	"reviewed_at" timestamp with time zone,
	"queued_at" timestamp with time zone DEFAULT now() NOT NULL,
	"started_at" timestamp with time zone,
	"completed_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrity_check_submission_id_key" UNIQUE("submission_id")
);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_match" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"check_id" uuid NOT NULL,
	"org_id" uuid NOT NULL,
	"document_id" uuid NOT NULL,
	"source_kind" varchar(20) NOT NULL,
	"source_document_id" uuid,
	"source_url" text,
	"source_title" text,
	"match_type" varchar(20) NOT NULL,
	"matched_words" integer NOT NULL,
	"spans" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "integrity_org_settings" ADD CONSTRAINT "integrity_org_settings_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_org_settings" ADD CONSTRAINT "integrity_org_settings_updated_by_fkey" FOREIGN KEY ("updated_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_exercise_settings" ADD CONSTRAINT "integrity_exercise_settings_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_exercise_lineage" ADD CONSTRAINT "integrity_exercise_lineage_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_document" ADD CONSTRAINT "integrity_document_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_document" ADD CONSTRAINT "integrity_document_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "public"."submission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_document" ADD CONSTRAINT "integrity_document_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD CONSTRAINT "integrity_check_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD CONSTRAINT "integrity_check_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "public"."course"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD CONSTRAINT "integrity_check_exercise_id_fkey" FOREIGN KEY ("exercise_id") REFERENCES "public"."exercise"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD CONSTRAINT "integrity_check_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "public"."submission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD CONSTRAINT "integrity_check_requested_by_fkey" FOREIGN KEY ("requested_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD CONSTRAINT "integrity_check_reviewed_by_fkey" FOREIGN KEY ("reviewed_by") REFERENCES "public"."profile"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_match" ADD CONSTRAINT "integrity_match_check_id_fkey" FOREIGN KEY ("check_id") REFERENCES "public"."integrity_check"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_match" ADD CONSTRAINT "integrity_match_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_match" ADD CONSTRAINT "integrity_match_document_id_fkey" FOREIGN KEY ("document_id") REFERENCES "public"."integrity_document"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_match" ADD CONSTRAINT "integrity_match_source_document_id_fkey" FOREIGN KEY ("source_document_id") REFERENCES "public"."integrity_document"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_document_org_created" ON "integrity_document" USING btree ("org_id","created_at");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_check_exercise_id" ON "integrity_check" USING btree ("exercise_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_check_org_status" ON "integrity_check" USING btree ("org_id","status");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_match_check_id" ON "integrity_match" USING btree ("check_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_match_source_document_id" ON "integrity_match" USING btree ("source_document_id");--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_engine_removal" (
	"document_id" uuid PRIMARY KEY NOT NULL,
	"org_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE OR REPLACE FUNCTION "integrity_document_record_engine_removal"() RETURNS trigger AS $$
BEGIN
  INSERT INTO "integrity_engine_removal" ("document_id", "org_id") VALUES (OLD."id", OLD."org_id") ON CONFLICT DO NOTHING;
  RETURN OLD;
END;
$$ LANGUAGE plpgsql;
--> statement-breakpoint
CREATE TRIGGER "integrity_document_record_engine_removal" AFTER DELETE ON "integrity_document" FOR EACH ROW EXECUTE FUNCTION "integrity_document_record_engine_removal"();
--> statement-breakpoint
WITH RECURSIVE "chain" AS (
  SELECT "id" AS "exercise_id", "source_id" AS "ancestor_id", 1 AS "depth" FROM "exercise" WHERE "source_id" IS NOT NULL
  UNION ALL
  SELECT "chain"."exercise_id", "exercise"."source_id", "chain"."depth" + 1
  FROM "chain"
  JOIN "exercise" ON "exercise"."id" = "chain"."ancestor_id"
  WHERE "exercise"."source_id" IS NOT NULL AND "chain"."depth" < 50
)
INSERT INTO "integrity_exercise_lineage" ("exercise_id", "root_exercise_id")
SELECT DISTINCT ON ("exercise_id") "exercise_id", "ancestor_id" FROM "chain" ORDER BY "exercise_id", "depth" DESC
ON CONFLICT DO NOTHING;
