# @cio/db

This package handles everything related to the database, schema, migrations and connection.

## Stack

1. Postgres - We use postgres for the database
2. Drizzle ORM - For managing and querying the database
3. Better Auth - For managing the auth tables (users, account, session).

## Workflow

We used Supabase in the past for managing the supabase but have now moved on to use postgres directly and auth managed by our backend. This means the workflow is a mix of the Database First approach (Option 1) and the Codebase First approach (Option 2). Learn more about each approach [from the drizzle migration docs](https://orm.drizzle.team/docs/migrations).

Here is how I do it:

### 1. Local DB to Drizzle Schema TS file

I have a postgres tool where I can make changes to the db as I want. I am not so familiar with drizzle that much so I am sticking with this for now.

    ```bash
    pnpm db pull # this does sql -> drizzle ts code
    ```

### 2. Drizzle Schema file to Prod SQL

Now when I am ready to deploy the feature, I can use [option 2](https://orm.drizzle.team/docs/migrations) which is makes the typescript schema the source of truth. This command will only run on CI on every merge on a condition that there was a change to the schema file `packages/db/src/schema.ts`

    ```bash
    pnpm db push # this does drizzle ts code to prod db
    ```

## OR

I can make changes directly to the schema file and run `pnpm db push` to push the changes to the source db.

## Setting up a new DB on Railway

Once you setup a Postgres DB on Railway, you should copyt the `DATABASE_PUBLIC_URL` and paste into your `.env`. In the `.env` we expect `DATABASE_URL`:

    ```.env
    DATABASE_URL=what-you-copied-from-railway
    ```

### Commands

#### db:setup

Prepares the database so the application can run. Run this for new databases or after provisioning Postgres.

```
pnpm db:setup
```

It performs three steps in order:

1. **Schema sync** – Runs `drizzle-kit push` to apply the TypeScript schema to the database (creates/updates tables, enums, etc.).
2. **PostgreSQL roles** – Creates the `authenticated` and `anon` roles if missing (used by RLS policies).
3. **Essential seed data** – Inserts required reference data: roles (ADMIN, TUTOR, STUDENT), submission statuses, and question types.

**Optional:** Add `--seed` (or `-s`) to run the full seed, including demo users, organizations, courses, and other example data.

Requires `DATABASE_URL` or `PRIVATE_DATABASE_URL` in the environment. The scripts load `.env` from this package directory, so bootstrap it once from the template:

```bash
cp .env.example .env   # then set DATABASE_URL for your DB
```

#### db:backfill-profile-email-verification

Repairs stale `profile.is_email_verified` rows where the auth user is already verified (`user.email_verified = true`) or has a linked OAuth/SSO account, but the profile flag was never synced. Use after the auth/profile verification mismatch fix, or when users are blocked by the verify-email modal while `send-verification-email` returns `EMAIL_IS_ALREADY_VERIFIED`.

Dry run (lists affected count and a sample; makes no changes):

```bash
pnpm db:backfill-profile-email-verification
# or from repo root:
pnpm --filter @cio/db db:backfill-profile-email-verification
```

Apply updates:

```bash
pnpm db:backfill-profile-email-verification -- --execute
```

The script prints how many profiles were updated and verifies zero mismatches remain.

#### db:create-org

Creates an organization, makes the given email its verified admin, and attaches an active plan that is never billed. A user and profile are created first when the email is new.

```bash
pnpm --filter @cio/db db:create-org "<Org Name>" <email> [PLAN] [site-name] [--dry-run]
```

`PLAN` is `BASIC` (default), `EARLY_ADOPTER`, `STARTER`, `GROWTH`, `SCALE` or `ENTERPRISE`. `site-name` defaults to a slug of the organization name. `--dry-run` prints what would be created and writes nothing.

Without a password the admin signs in by choosing **Forgot password** on the login page, which creates their password. To give the admin a password from the start, set `ADMIN_PASSWORD` (8–128 characters, but no more than 72 UTF-8 bytes) in the environment. It is read from the environment so it stays out of shell history and process listings, and it is refused if the user already has a password:

```bash
read -rs ADMIN_PASSWORD && export ADMIN_PASSWORD
pnpm --filter @cio/db db:create-org "Zapier Integration Testing" integration-testing@zapier.com ENTERPRISE zapier-integration-testing --dry-run
unset ADMIN_PASSWORD
```

#### oauth:register-client

Registers the ClassroomIO Zapier app as an OAuth client with the Zapier scopes and prints its `client_id` and `client_secret` once. Store both in the Zapier integration's environment (`CLIENT_ID`, `CLIENT_SECRET`) and add the `client_id` to `OAUTH_TRUSTED_CLIENT_IDS` and `ZAPIER_OAUTH_CLIENT_ID`. Set `ZAPIER_OAUTH_REDIRECT_URIS` to the redirect URI from the Zapier developer platform (comma-separated for more than one) before running it:

```bash
ZAPIER_OAUTH_REDIRECT_URIS="https://zapier.com/dashboard/auth/oauth/return/App123CLIAPI/" pnpm --filter @cio/db oauth:register-client
```

## Seeding

The seed script populates the database with demo data for local development. It is idempotent — running it multiple times is safe; existing records are skipped.

### Run all seeds

```bash
pnpm seed
# or explicitly
pnpm seed --all
```

### Seed one demo organization

Use the organization's `siteName` to insert only that organization's fixture users,
memberships, groups, courses, and related content. Required global reference data is
still inserted.

```bash
pnpm seed --organization udemy-test
pnpm seed --organization coursera-test
pnpm seed --organization skillshare-test
```

The same selector can be passed through database setup:

```bash
pnpm db:setup:seed -- --organization coursera-test
```

### Run individual seeds

Pass one or more flags to run only specific steps:

```bash
pnpm seed --users --profiles
pnpm seed --organizations --organization-members --organization-plan
```

| Flag                     | What it seeds                                          |
| ------------------------ | ------------------------------------------------------ |
| `--roles`                | ADMIN, TUTOR, STUDENT roles                            |
| `--submissions`          | Submission statuses                                    |
| `--question-types`       | Question types                                         |
| `--users`                | Auth users (from `users.json`)                         |
| `--profiles`             | User profiles                                          |
| `--accounts`             | User accounts                                          |
| `--organizations`        | Demo organizations                                     |
| `--organization-members` | Org membership records                                 |
| `--organization-plan`    | Organization plan records (Enterprise and Early Adopter; Starter, Growth and Scale on a full seed) |
| `--groups`               | Course groups                                          |
| `--group-members`        | Group membership records                               |
| `--courses`              | Demo courses                                           |
| `--sections`             | Course sections                                        |
| `--lessons`              | Lessons                                                |
| `--exercises`            | Exercises                                              |
| `--questions`            | Questions                                              |
| `--templates`            | Exercise templates                                     |
| `--compliance`           | Compliance demo data (coursera-test org)               |
| `--newsfeed-threads`     | Nested newsfeed comment threads (coursera-test org)    |
| `--react-people-progress`| React course students with varied progress (udemy-test)|
| `--learner-lifecycle`    | Learner lifecycle roster (udemy-test)                  |
| `--learning-paths`       | Learning paths, members, progress caches and grants    |

### Analytics states seed

`db:seed:analytics-states` creates a dedicated `analytics-states` organization with one of every analytics state: active, empty and archived cohorts, including an empty cohort with a course and one without; a cohort linked to 11 courses to test horizontal chart scrolling and searchable course selection; a shared course linked across 13 cohorts to test cohort table pagination; pending invites; learners who are completed, on track, lagging or at risk; recent, inactive and never-used logins; graded, awaiting-grade, still-to-pass and passed-after-retry attempts; overdue goals, compliance records and exercises; certificates; grouped and ungrouped courses; a course without a pass mark; an empty course; and an archived course. It deletes and recreates that organization on each run, so it is deterministic and safe to repeat. The reset also removes an organization left by the older `insights-states` version of this seed, which used the same ids, and the seed people's memberships, posts and comments in other organizations, so the seed can be rerun on a database that has been used.

```bash
pnpm --filter @cio/db db:seed:analytics-states
```

Sign in with `admin@analytics-states.demo`, `tutor@analytics-states.demo`, or a learner such as `priya@analytics-states.demo`. Every account uses `123456`.

### Analytics load seed

`db:seed:analytics-load` creates an `analytics-load` organization sized for performance checks: 5,000 students in 20 cohorts of 250, each cohort on 3 courses with lessons, exercises, attempts, attendance and logins. Sign in with `admin@analytics-load.demo` or `tutor@analytics-load.demo` (password `123456`).

```bash
pnpm --filter @cio/db db:seed:analytics-load
```

To time every preset widget against it, run `apps/api/scripts/measure-analytics.ts` with `tsx` from `apps/api`. `ANALYTICS_LOAD_ORG` picks another organization by site name, `ANALYTICS_BENCHMARK_RUNS` sets the runs per widget (default 5), and `ANALYTICS_EXPLAIN_WIDGET=<widget id>` prints that widget's query plan.

### Demo accounts

| Email                            | Password | Role    | Plan          |
| -------------------------------- | -------- | ------- | ------------- |
| `admin@test.com`                 | `123456` | Admin   | Basic (free)  |
| `student@test.com`               | `123456` | Student | Basic (free)  |
| `enterprise@test.com`            | `123456` | Admin   | Enterprise    |
| `enterprise-student@test.com`    | `123456` | Student | Enterprise    |
| `early-adopter@test.com`         | `123456` | Admin   | Early Adopter |
| `early-adopter-student@test.com` | `123456` | Student | Early Adopter |

A full seed (without `--organization`) also creates Starter Test (`starter-test`), Growth Test (`growth-test`) and Scale Test (`scale-test`) organizations to try each plan's limits. `admin@test.com` and `student@test.com` are also the admin and student of Starter Test, `enterprise@test.com` and `enterprise-student@test.com` of Growth Test, and `early-adopter@test.com` and `early-adopter-student@test.com` of Scale Test.

Mock user credentials are defined in `users.json`. The demo accounts above use the password `123456`.
