--> Seconds a student spent on each question while it was on screen. NULL means no time was recorded, never 0.
--> NOT VALID so adding the constraint does not scan the whole table while holding a lock. The column is new and
--> every existing row is NULL, so there is nothing to validate; new writes are checked from here on.
ALTER TABLE "question_answer" ADD COLUMN IF NOT EXISTS "time_spent_seconds" integer;--> statement-breakpoint
DO $$ BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'question_answer_time_spent_seconds_check') THEN
    ALTER TABLE "question_answer"
      ADD CONSTRAINT "question_answer_time_spent_seconds_check"
      CHECK ("time_spent_seconds" IS NULL OR "time_spent_seconds" BETWEEN 1 AND 3600)
      NOT VALID;
  END IF;
END $$;
