--> Per-student shuffling: two exercise switches, and the order each submission was shown in (null when nothing was shuffled).
ALTER TABLE "exercise" ADD COLUMN IF NOT EXISTS "randomize_question_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "exercise" ADD COLUMN IF NOT EXISTS "randomize_option_order" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "submission" ADD COLUMN IF NOT EXISTS "presented_order" jsonb;
