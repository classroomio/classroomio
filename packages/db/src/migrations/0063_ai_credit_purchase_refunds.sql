--> A refunded token pack takes its credits back once. refunded_at marks the purchase so a retried refund webhook cannot deduct twice.
ALTER TABLE "ai_credit_purchase" ADD COLUMN IF NOT EXISTS "refunded_at" timestamp with time zone;
