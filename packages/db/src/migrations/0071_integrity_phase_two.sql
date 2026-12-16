ALTER TABLE "integrity_org_settings" ADD COLUMN IF NOT EXISTS "paraphrase_enabled" boolean DEFAULT true NOT NULL;--> statement-breakpoint
ALTER TABLE "integrity_exercise_settings" ADD COLUMN IF NOT EXISTS "web_sources_enabled" boolean;--> statement-breakpoint
ALTER TABLE "integrity_exercise_settings" ADD COLUMN IF NOT EXISTS "process_evidence_enabled" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD COLUMN IF NOT EXISTS "web_status" varchar(30);--> statement-breakpoint
ALTER TABLE "integrity_check" ADD COLUMN IF NOT EXISTS "web_max_queries" integer;--> statement-breakpoint
ALTER TABLE "integrity_check" ADD COLUMN IF NOT EXISTS "web_queries" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "integrity_match" ADD COLUMN IF NOT EXISTS "cross_language" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "integrity_match" ADD COLUMN IF NOT EXISTS "source_language" varchar(16);--> statement-breakpoint
CREATE TABLE IF NOT EXISTS "integrity_writing_trace" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"org_id" uuid NOT NULL,
	"submission_id" uuid NOT NULL,
	"question_answer_id" bigint NOT NULL,
	"question_id" bigint NOT NULL,
	"summary" jsonb NOT NULL,
	"paste_spans" jsonb NOT NULL,
	"timeline" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "integrity_writing_trace_question_answer_id_key" UNIQUE("question_answer_id")
);
--> statement-breakpoint
ALTER TABLE "integrity_writing_trace" ADD CONSTRAINT "integrity_writing_trace_org_id_fkey" FOREIGN KEY ("org_id") REFERENCES "public"."organization"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_writing_trace" ADD CONSTRAINT "integrity_writing_trace_submission_id_fkey" FOREIGN KEY ("submission_id") REFERENCES "public"."submission"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_writing_trace" ADD CONSTRAINT "integrity_writing_trace_question_answer_id_fkey" FOREIGN KEY ("question_answer_id") REFERENCES "public"."question_answer"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "integrity_writing_trace" ADD CONSTRAINT "integrity_writing_trace_question_id_fkey" FOREIGN KEY ("question_id") REFERENCES "public"."question"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_writing_trace_submission_id" ON "integrity_writing_trace" USING btree ("submission_id");--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "idx_integrity_writing_trace_org_created" ON "integrity_writing_trace" USING btree ("org_id","created_at");
