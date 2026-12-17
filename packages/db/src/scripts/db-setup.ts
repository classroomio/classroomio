import 'dotenv/config';

import { spawn } from 'node:child_process';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import postgres from 'postgres';

import { db } from '../drizzle';
import { copyEarnedCertificatesToCompletion } from '../queries/course/people';
import { baselineMigrationsIfNeeded } from './baseline';

const connectionString = process.env.DATABASE_URL ?? process.env.PRIVATE_DATABASE_URL ?? '';
const shouldSeed = process.argv.includes('--seed') || process.argv.includes('-s');
const shouldSyncSchema = !process.argv.includes('--skip-schema-sync');
const scriptPath = fileURLToPath(import.meta.url);
const packageRoot = resolve(dirname(scriptPath), '../..');
const pnpmBinary = process.platform === 'win32' ? 'pnpm.cmd' : 'pnpm';

function getArgumentValue(argumentName: string): string | undefined {
  const inlineArgument = process.argv.find((argument) => argument.startsWith(`${argumentName}=`));
  if (inlineArgument) {
    return inlineArgument.slice(`${argumentName}=`.length);
  }

  const argumentIndex = process.argv.indexOf(argumentName);
  if (argumentIndex === -1) {
    return undefined;
  }

  return process.argv[argumentIndex + 1];
}

const seedOrganization = getArgumentValue('--organization');

if (!connectionString) {
  console.error('DATABASE_URL or PRIVATE_DATABASE_URL environment variable is required');
  process.exit(1);
}

async function runPnpmCommand(commandLabel: string, args: string[]) {
  await new Promise<void>((resolvePromise, rejectPromise) => {
    const child = spawn(pnpmBinary, args, {
      cwd: packageRoot,
      env: process.env,
      stdio: 'inherit',
      // On Windows, spawning the pnpm.cmd shim requires a shell since Node's
      // CVE-2024-27980 fix (spawning .cmd/.bat without shell throws EINVAL).
      shell: process.platform === 'win32'
    });

    child.on('error', (error) => {
      rejectPromise(error);
    });

    child.on('exit', (code) => {
      if (code === 0) {
        resolvePromise();
        return;
      }

      rejectPromise(new Error(`${commandLabel} command failed with exit code ${code ?? 'unknown'}`));
    });
  });
}

async function runMigrations() {
  console.log('Applying database migrations with drizzle-kit migrate...');
  await runPnpmCommand('Migrate', ['db:migrate']);
}

/**
 * Idempotent data backfills that must follow the migrations on every
 * install, self-hosted included, where nobody runs scripts by hand. Each
 * changes no rows once applied.
 */
/**
 * Creates the per-question time column when baselining marked migration 0072 as applied without running it, which
 * happens on databases created by the old schema-push workflow before they had migration history.
 */
async function ensureQuestionTimeSpentColumn(sql: ReturnType<typeof postgres>) {
  await sql`ALTER TABLE "question_answer" ADD COLUMN IF NOT EXISTS "time_spent_seconds" integer`;
  await sql`
    DO $$ BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'question_answer_time_spent_seconds_check') THEN
        ALTER TABLE "question_answer"
          ADD CONSTRAINT "question_answer_time_spent_seconds_check"
          CHECK ("time_spent_seconds" IS NULL OR "time_spent_seconds" BETWEEN 1 AND 3600)
          NOT VALID;
      END IF;
    END $$`;
}

async function runPostMigrationBackfills() {
  const copiedCount = await copyEarnedCertificatesToCompletion();
  console.log(`✓ Copied ${copiedCount} earned certificate(s) into groupmember.completed_at`);
}

async function runSeedEssential() {
  console.log('Seeding essential reference data (roles, submissions, question-types)...');
  await runPnpmCommand('Essential seed', ['seed', '--roles', '--submissions', '--question-types']);
}

async function runSeed() {
  console.log('Seeding database...');
  const seedArgs = ['seed'];
  if (seedOrganization) {
    seedArgs.push('--organization', seedOrganization);
  }

  await runPnpmCommand('Seed', seedArgs);
}

async function dbSetup() {
  const sql = postgres(connectionString);

  try {
    console.log('Setting up database roles...');
    // Create authenticated role if it doesn't exist (used in RLS policies)
    const authenticatedRoleExists = await sql`
      SELECT 1 FROM pg_roles WHERE rolname = 'authenticated'
    `;
    if (authenticatedRoleExists.length === 0) {
      await sql`CREATE ROLE authenticated`;
      console.log('✓ authenticated role created');
    } else {
      console.log('✓ authenticated role already exists');
    }

    // Create anon role if it doesn't exist (used in RLS policies)
    const anonRoleExists = await sql`
      SELECT 1 FROM pg_roles WHERE rolname = 'anon'
    `;
    if (anonRoleExists.length === 0) {
      await sql`CREATE ROLE anon`;
      console.log('✓ anon role created');
    } else {
      console.log('✓ anon role already exists');
    }

    // Note: 'public' role exists by default in PostgreSQL

    if (shouldSyncSchema) {
      // Advisory lock so concurrent startups can't both pass the baseline check and double-insert.
      // Session-scoped, so held on a dedicated connection across baseline+migrate.
      const DB_SETUP_LOCK_KEY = 4242424242;
      const lock = postgres(connectionString, { max: 1 });
      await lock`SELECT pg_advisory_lock(${DB_SETUP_LOCK_KEY}::bigint)`;
      try {
        await baselineMigrationsIfNeeded(sql);
        await runMigrations();
        await ensureQuestionTimeSpentColumn(sql);
        await runPostMigrationBackfills();
      } finally {
        await lock`SELECT pg_advisory_unlock(${DB_SETUP_LOCK_KEY}::bigint)`;
        await lock.end();
      }
    }

    await runSeedEssential();

    if (shouldSeed) {
      await runSeed();
    }
  } catch (error) {
    console.error('Failed to setup database:', error);
    process.exit(1);
  } finally {
    await sql.end();
    await db.$client.end();
  }
}

dbSetup();
