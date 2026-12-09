ALTER TABLE "learning_path" ADD COLUMN IF NOT EXISTS "is_private" boolean DEFAULT false NOT NULL;
