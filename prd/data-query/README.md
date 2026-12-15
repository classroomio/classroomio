# Data Query PRD

## Status

Draft. Not yet scheduled. Security design is the main thing this PRD needs reviewed before any build starts.

## Prototypes — the UX source of truth

The dashboard playground is prototyped. Where prose and a prototype disagree on a UI detail, the prototype wins.

~~~text
prototypes/data-query/index.html
~~~

| Surface | Persona | File |
| --- | --- | --- |
| Automation → Data playground: schema browser, editor, results, error states | Org admin | `prototypes/data-query/query-editor.html` |
| API key dialog with the new `data:*` scopes | Org admin | `prototypes/data-query/api-key-scopes.html` |

The public API and MCP surfaces have no UI. They are specified in [Public API](#public-api) and [MCP](#mcp).

## Purpose

Give the public API a **query endpoint**: one read interface over an organization's entire ClassroomIO data, written in a small SQL-like language, **CIOQL**. Today the public API is resource by resource. Data Query sits beside those endpoints and lets an integrator ask for exactly the rows and aggregates they need in one call. The reference experience is PostHog's HogQL / `execute-sql` MCP tool: a familiar `SELECT … FROM … WHERE … GROUP BY` shape over a curated schema.

This is a **platform capability, not an analytics feature**. Analytics is one use. Others are syncing data into a customer's BI tool or warehouse, reconciling enrollments and completions against an HRIS, compliance evidence, and letting an AI agent answer questions about the academy over MCP. The consumers are API keys, OAuth apps and MCP clients. The dashboard gets a playground under **Automation → Data**, next to MCP and API, where an admin explores the schema and tests queries before wiring up a key.

Because it is an API, the **dataset catalog is a public contract**, versioned and documented like the REST resources (see [Contract and Versioning](#contract-and-versioning)).

The difference from PostHog shapes this whole document. PostHog exposes one flat, per-project `events` table. ClassroomIO is a normalized, multi-tenant Postgres schema in which most learning data reaches its organization only through joins, people are shared across organizations, and three roles see different slices. **The language is the easy part. The product is the access model underneath it.**

## Problem Statement

- A customer asked to query their data without wiring up the API. Today they either export CSVs from several pages, call several public API endpoints and join the results themselves, or ask us.
- The public API is resource-oriented. An integrator who needs "completion by course for active learners" pages through several list endpoints and joins client-side, and every new read need becomes a request for a new endpoint or field.
- The analytics engine (`packages/db/src/queries/analytics/`) and `/public-api/v1/analytics/*` expose curated metrics designed for our dashboards. They answer our questions, not the customer's.
- LLM clients connected over MCP are good at writing SQL-like queries and bad at chaining fifteen narrow tools. A query tool is the highest-leverage MCP addition we can make.
- Raw SQL access is not an option: the database holds every tenant, auth sessions, OAuth tokens, API key hashes, SSO and webhook secrets.

## Confirmed Decisions

These are proposals from the design discussion. Items marked **(veto?)** were decided without an explicit answer and need a maintainer's sign-off.

1. **Data Query is part of the public API, not of Analytics.** It lives under `/public-api/v1/data`, is consumed by API keys, OAuth apps and MCP, is billed and rate-limited like other automation usage, and its dashboard surface is a playground under **Automation → Data**. It does not build on the analytics engine.
2. **No raw SQL, ever.** Customer text is parsed into an AST and compiled by us. Customer text never reaches Postgres as SQL; identifiers come only from our catalog, values are always bound parameters.
3. **Customers query virtual datasets, not tables.** The v1 catalog is listed in [Dataset Catalog](#dataset-catalog). Anything not in the catalog is unreachable by construction.
4. **Access is a set, not a predicate.** Each request resolves the caller into access sets before parsing; every dataset is an inner join against those sets in a platform-owned subquery; customer filters are applied outside it and can only narrow.
5. **The database enforces it a second time.** A dedicated `query_api` schema of views, a `cio_query` role with no base-table grants, a read-only transaction, and session settings carrying the organization.
6. **v1 principals are org admins only. (veto?)** A key or OAuth grant acts as the admin who created it, matching the rest of `/public-api/v1`: every request re-checks `assertOrgAdmin(orgId, actorId)`. Tutors and students get no access in v1. Tutor access (course-team scoping) is Phase 4.
7. **Two new scopes:** `data:read` (non-PII columns) and `data:read:pii` (names, emails and free text). `public_api:*` does not imply them. **(veto?)**
8. **Free-text content (`answers`, comments) is deferred to Phase 3** and, when shipped, is returned marked as untrusted over MCP.
9. **A parent organization does not see child organizations' data.** `organization.parent_organization_id` is used for plan inheritance and workspace grouping. It grants no cross-org data access.
10. **Login data is not exposed in v1.** Migration 0061 added `analytics_login_events.organization_id`. Since then the API records one row per organization, member and day when a member makes a request in that organization, but rows written at sign-in keep a `NULL` organization and logins from before 0061 only got one for users in a single organization, so a logins dataset would be incomplete for older dates. Org-local activity comes from `organizationmember.last_active_at` instead. A logins dataset is a possible later addition.
11. **Public API and MCP are the product; the dashboard playground ships with them.** The playground calls the same service as `/public-api/v1/data/query`, as the signed-in admin.
12. **Read-only.** CIOQL has no write statements. There is no plan to add any.
13. **The catalog is a versioned public contract.** Additive changes only within `v1`; removals and renames need a new version and a deprecation window.

## Current-State Audit

| Capability | Current state | Notes |
| --- | --- | --- |
| Tenancy columns | 48 of 134 tables carry an org column (36 `organization_id`, 12 `org_id`) | Mostly config, billing and infra. |
| Learning data tenancy | Derived through joins | `course`, `lesson`, `exercise`, `question_answer`, `submission`, `groupmember`, `lesson_completion`, `lesson_video_progress`, `group_attendance`, `course_certificate_issue` have no org column. Path is `… → course.group_id → group.organization_id`. |
| People | `profile` is global | One profile can belong to several organizations. It holds onboarding answers, `telegram_chat_id`, `ai_provider`, `settings`, `metadata`. Org-local identity is `organizationmember`. |
| Roles | `ROLE` = ADMIN 1, TUTOR 2, STUDENT 3 | Per org (`organizationmember.role_id`), per course (`groupmember.role_id`), per cohort (`cohort_member.role_id`), per path (`learning_path_member.role_id`). |
| Member status | `ORGANIZATION_MEMBER_STATUS`: ACTIVE, DEACTIVATED, ARCHIVED | Analytics excludes non-active members with `inactiveOrgMemberFilter`. |
| Course visibility | `course.is_private`, `course.is_template`, `course.status` | Analytics scopes to `status = 'ACTIVE' AND is_template = false`. |
| Course access check | `isCourseTeamMemberOrOrgAdmin` in `packages/db/src/queries/group/group.ts`, built on `packages/db/src/queries/group/course-team-access.ts` | ACTIVE org admin, or ADMIN/TUTOR `groupmember` of the course with ACTIVE org membership. Cohort tutors (ACTIVE org TUTOR and ADMIN/TUTOR of a same-org cohort with the course) are added separately via `isActiveOrgTutorOfCourseCohort`; `canAccessCourseSubmissions` combines both through `courseTeamAccessCondition`. |
| API keys | `organization_api_key`: types `mcp`, `api`, `zapier`; `scopes` jsonb string array | Created only by org admins (`orgAdminMiddleware` on `POST /organization/automation/keys`). `actorId` is the creator; most `/v1` services re-check the creator's current active role through the `assert*` helpers in `apps/api/src/services/v1/shared.ts`. |
| OAuth / MCP tokens | Resolve to an org key | `oauthTokenMiddleware` sets `orgId` from the key and `actorId` to the consenting user. On every request `authenticateOAuthAccessTokenService` requires that user to still be an active org admin, otherwise it revokes the grant and returns 401. |
| Scope enforcement | `automationKeyScopesMiddleware`, `publicApiScopesMiddleware` | Scopes are listed in `ZOrganizationApiKeyScope`. |
| Query engine | `packages/db/src/queries/analytics/` | Whitelisted spec compiler. Each source is hand-written SQL that scopes itself. No DB-level second layer. |
| Analytics public API | `/public-api/v1/analytics/*` | `analytics:read` scope, 60 queries/min per key, fail-closed Redis limiter. |
| Limits | `ANALYTICS_LIMITS` | `maxRows` 1000, `maxExportRows` 50,000, `maxMeasures` 16, `maxFilterValues` 100. |
| Statement timeout | `runAnalyticsQuery` only | `runAnalyticsQuery` sets a transaction-local 30 s `statement_timeout` (`ANALYTICS_LIMITS.statementTimeoutMs`). No other query path sets one. |
| Read replica | None | All reads hit the primary. |
| Row-level security | None | No `pgPolicy` or RLS in the schema. Isolation is application-level only. |
| Postgres | 16 (`docker-compose.yaml`) | Supports `security_barrier` views and `SET LOCAL` custom settings. |

## Product Goals

1. An integrator (script, BI tool, warehouse sync, AI agent) reads any v1 dataset with one query instead of paging and joining several endpoints.
2. An LLM over MCP can explore the schema and write correct queries with few retries, helped by actionable errors.
3. A bug in the parser, the compiler or the database grants cannot return another organization's data. A bug in a view's SQL is caught before merge by the sentinel isolation tests (Acceptance Criteria 2–5), because no runtime layer can check where every column value came from.
4. A heavy query from one organization cannot degrade the product for other organizations.

### Non-Goals (v1)

- Raw SQL, arbitrary joins, subqueries, CTEs, window functions, `UNION`.
- Writes of any kind.
- Tutor and student access.
- Free-text content (submission answers, comments, newsfeed posts).
- Cross-organization queries, including parent over children.
- Saved queries, scheduled queries, charts on query results. (Phase 5 candidates.)
- A separate analytics warehouse (ClickHouse, BigQuery).

## Contract and Versioning

- **Versioned path.** The catalog is `v1` and lives under `/public-api/v1/data`. JSON responses (`/schema`, `/query`) include a `catalogVersion` field. CSV exports return it in the `CIO-Catalog-Version` response header.
- **Additive within a version.** New datasets and new columns can ship at any time. Renaming, removing or changing the type or meaning of a column needs `v2`.
- **Deprecation.** A deprecated dataset or column stays for at least 6 months, is marked `deprecated: true` in `GET /data/schema`, and is listed in the API changelog.
- **Machine-readable schema.** `GET /data/schema` is the source of truth for clients and LLMs; the API reference is generated from the same catalog.
- **Semantics are documented per column**, including org-scoped meanings (e.g. `last_active_at` is activity in this organization).

## Relationship to Analytics

The analytics engine and `/public-api/v1/analytics/*` stay as they are: curated metrics and presets for our dashboards. Data Query does not reuse their sources or compiler. The only things they should share are the access rules, once tutor scoping lands (Phase 4, built on the shared rule from Phase 0, item 2), so both surfaces agree on who can see what.

## Threat Model

| # | Threat | Example | Primary control | Backstop |
| --- | --- | --- | --- | --- |
| T1 | Cross-tenant read | Filter `course_id = '<org B id>'` | Access sets in a platform subquery (§ Access Model) | `query_api` views filter on `cio.org_id` |
| T2 | Predicate escape | `WHERE x = 1 OR 1 = 1` added after an appended `AND org_id = …` | Customer filters wrap the scoped set; nothing is appended to customer WHERE | Same view backstop |
| T3 | Join leak | A join path that skips an org check (e.g. `question_answer → submission` without `course`) | Datasets declare a tenancy anchor; joins only between datasets that are each scoped | CI check that every view references `cio.org_id` |
| T4 | Global-entity leak | `profile` fields, or logins in another org | `people` exposes an allowlisted slice via `organizationmember`; no login dataset | `cio_query` has no grant on `profile` |
| T5 | Secret exposure | Query `organization_api_key`, `session`, `oauth_access_token` | Not in catalog | No grants on those tables |
| T6 | Identifier injection | A column name like `email; DROP …` | Parser accepts identifiers only from the catalog | Read-only transaction, no write grants |
| T7 | Existence probing | 403 on a foreign id vs 200 empty | Foreign ids return empty results, same timing path | — |
| T8 | Error leakage | Postgres error text naming tables or values | Typed errors only; raw errors logged server-side | — |
| T9 | Resource exhaustion / noisy neighbor | Group by `question` across 10 years | AST limits, row caps, `statement_timeout`, per-org concurrency, rate limits | Replica routing (Phase 2) |
| T10 | Over-privileged key | A `public_api:*` key gets PII | Dedicated `data:read` / `data:read:pii` scopes | Column classes checked at compile time |
| T11 | Prompt injection via data | Student types instructions into an answer that an admin's LLM reads | Content columns deferred; when shipped, returned in an untrusted envelope | MCP instructions tell the client to treat values as data |
| T12 | Stale principal | Key outlives its creator's admin role | `assertOrgAdmin(orgId, actorId)` on every data-query request (API keys); OAuth already revokes grants of non-admins | Key revocation |

## Access Model

This is the core of the feature. Every request goes through the same five steps.

~~~mermaid
flowchart LR
  A[Request + credential] --> B[Resolve principal]
  B --> C[Resolve access sets]
  C --> D[Parse + validate against catalog]
  D --> E[Compile: dataset subqueries joined to access sets]
  E --> F[Execute in query_api as cio_query, READ ONLY, SET LOCAL org + limits]
  F --> G[Shape: drop disallowed columns, tag untrusted text, typed errors]
~~~

### 1. Principal

A principal is resolved from the credential, never from the query.

| Credential | Principal | Org | Role used | Scopes |
| --- | --- | --- | --- | --- |
| Dashboard session | User | `currentOrg` from the request, verified by `orgAdminMiddleware` | ADMIN | Implicit `data:read` + `data:read:pii` |
| API key (`api`, `mcp`) | Key creator | `organization_api_key.organization_id` | Creator's current org role; must be an active ADMIN (`assertOrgAdmin`) | Key `scopes` |
| OAuth token | Consenting user | Same as above | Must be an active ADMIN (already enforced by `authenticateOAuthAccessTokenService`) | Granted scopes |
| Zapier key | Not allowed | — | — | — |

### 2. Access sets

Access sets are computed per request, inside the same transaction as the query, so they cannot drift from the data.

~~~sql
-- v1: org-wide principals
CREATE VIEW query_api.access_courses WITH (security_barrier = true) AS
  SELECT co.id
  FROM course co
  JOIN "group" g ON g.id = co.group_id
  WHERE g.organization_id = current_setting('cio.org_id')::uuid
    AND co.is_template = false;

CREATE VIEW query_api.access_members WITH (security_barrier = true) AS
  SELECT om.id, om.profile_id
  FROM organizationmember om
  WHERE om.organization_id = current_setting('cio.org_id')::uuid
    AND om.profile_id IS NOT NULL;

-- O anchors: cohorts and learning paths belong to the org directly.
CREATE VIEW query_api.access_cohorts WITH (security_barrier = true) AS
  SELECT ch.id FROM cohort ch WHERE ch.organization_id = current_setting('cio.org_id')::uuid;

CREATE VIEW query_api.access_paths WITH (security_barrier = true) AS
  SELECT lp.id FROM learning_path lp WHERE lp.organization_id = current_setting('cio.org_id')::uuid;
~~~

The O anchor is an access set too, so the compiler re-joins `cohort_id` and `path_id` the same way it re-joins `course_id` and `person_id`. All four use equality on the org, so a parent org sees nothing of its child orgs.

Private courses are included for org-wide principals, because this is an admin surface (see AGENTS.md, Private courses stay out of discovery). Courses whose `status` is not `ACTIVE` are included and carry their `status`, so history stays queryable.

**Phase 4 (tutors)** narrows both sets:

~~~sql
-- access_courses for a tutor = courses that pass courseTeamAccessCondition:
-- an ADMIN/TUTOR groupmember with ACTIVE org membership, or an ACTIVE org TUTOR
-- who is an ADMIN/TUTOR cohort_member of a same-org cohort that includes the course.
-- access_members for a tutor = members enrolled (STUDENT) in any access_course.
~~~

This must reuse the same rule as `isCourseTeamMemberOrOrgAdmin` and `isActiveOrgTutorOfCourseCohort`: `courseTeamAccessCondition` in `packages/db/src/queries/group/course-team-access.ts`, so the dashboard and the query surface cannot disagree. Learning-path team access is not in that rule yet; Phase 4 adds it to the rule, not only to the query surface.

Analytics' course scope (`assertCourseScope` in `apps/api/src/services/analytics/authorize.ts`) uses only `isCourseTeamMemberOrOrgAdmin`, so an org tutor who mentors a cohort with the course cannot open that course's analytics today, while `courseTeamAccessCondition` lets them in. Phase 4 either moves Analytics' course check to the shared rule or records that the two surfaces differ on purpose.

### 3. Dataset definition

Each dataset is a view in `query_api`. Every view must:

- start from, or inner join to, `access_courses` or `access_members` (its **tenancy anchor**);
- select only catalog columns, renamed to their public names;
- never reference `profile` except through `access_members` and the allowlisted `profile` columns;
- never reference a table in the **deny list**.

~~~sql
CREATE VIEW query_api.submissions WITH (security_barrier = true) AS
SELECT
  s.id            AS submission_id,
  s.course_id     AS course_id,
  s.exercise_id   AS exercise_id,
  gm.profile_id   AS person_id,
  ss.label        AS status,
  s.total         AS score,
  s.created_at    AS submitted_at,
  s.updated_at    AS updated_at
FROM submission s
JOIN query_api.access_courses ac ON ac.id = s.course_id
JOIN groupmember gm ON gm.id = s.submitted_by
JOIN query_api.access_members am ON am.profile_id = gm.profile_id
JOIN submissionstatus ss ON ss.id = s.status_id;
~~~

### 4. Compilation

The compiler never appends to customer predicates. Every dataset reference is first wrapped in an **anchor subquery** that the compiler builds from the catalog, independently of the view's own SQL. Every dataset exposes its anchor columns (`course_id`, `person_id`, `cohort_id`, `path_id`), so the compiler can re-join them to the access sets:

~~~sql
-- anchor subquery for a C ∧ M dataset, generated from the catalog entry
(SELECT v.*
 FROM query_api.submissions v
 JOIN query_api.access_courses ac ON ac.id = v.course_id
 JOIN query_api.access_members am ON am.profile_id = v.person_id) AS t
~~~

The customer's query then runs on top of the anchored relations:

~~~sql
SELECT <customer projections>
FROM <anchor subquery for dataset> AS t
[JOIN <anchor subquery for dataset2> AS u ON <catalog join keys>]
WHERE <customer predicates, parameterized>
GROUP BY … ORDER BY … LIMIT <min(customer, cap)>
~~~

Rows reach the customer only if both the view's SQL and the compiler's anchor join admit them, so the customer's WHERE, including any `OR`, can only remove rows. A catalog entry without an anchor column fails to load.

The compiler (`packages/db/src/queries/data-query/compile.ts`) writes only these into the SQL text: catalog view and column names, generated aliases (`t0`–`t2` for datasets, `c0`, `c1`, … for result columns, so no customer name can be cut short or collide), fixed keywords, and positions. Everything else is a bound parameter:

- **Casts.** Every literal is bound and cast to the type it stands for: strings to `text`, `uuid` or `timestamptz` (as the validator decided), intervals to `interval`, so Postgres never has to guess a parameter's type. A whole-number literal compared with a whole number (an `integer` column, `count(*)`) is bound as `bigint`, so an index on the column can be used; other numbers are bound as `numeric`, so `score > 2.5` keeps its meaning. Catalog column types are `uuid`, `text`, `integer`, `numeric`, `boolean` and `timestamp`, and the CI guard checks each against the view column's Postgres type.
- **Division** is decimal: both sides are cast to `numeric`, so `1 / 4` is `0.25`, not `0`.
- **GROUP BY / ORDER BY** a select alias compiles to the item's position (`GROUP BY 1`), so an expression with bound values is never written twice.
- **`date_trunc` units and `extract` fields** are bound (`extract` compiles to `date_part`).
- **LIKE / ILIKE.** `%` is a wildcard only at the ends of a CIOQL pattern (`'abc%'`, `'%abc%'`); every other character is literal, `_` and `\` included. The compiler escapes `%`, `_` and `\` in the bound pattern with `\` and emits `ESCAPE '\'`, so `'a_b%'` matches `a_b…` but not `aXb…`.
- **LIMIT** is the lower of the query's limit (or the request's, or the default of 100) and the surface's cap.

### 5. Database enforcement

~~~sql
CREATE ROLE cio_query NOLOGIN;
REVOKE ALL ON SCHEMA public FROM cio_query;
GRANT USAGE ON SCHEMA query_api TO cio_query;
GRANT SELECT ON ALL TABLES IN SCHEMA query_api TO cio_query;
-- views are owned by a separate role that has SELECT on exactly the base-table columns they read,
-- never on a whole table; the CI guard checks both directions.
~~~

Per request, on a dedicated pool connection:

~~~sql
BEGIN READ ONLY;
SET LOCAL ROLE cio_query;
SELECT set_config('cio.org_id', $1, true);
SET LOCAL statement_timeout = '5s';
SET LOCAL idle_in_transaction_session_timeout = '10s';
SET LOCAL work_mem = '32MB';
<compiled query>
COMMIT;
~~~

`SET` does not accept bound parameters, so the org is bound with `set_config(…, true)`, which is transaction-local like `SET LOCAL`. If `cio.org_id` is unset, `current_setting('cio.org_id')` raises and the query fails closed. Both scope everything to the transaction, so a pooled connection cannot carry one org's setting into another request.

### Why both layers

| Failure | Layer 1 (compiler) | Layer 2 (DB) | Outcome |
| --- | --- | --- | --- |
| Compiler forgets the anchor join | broken | holds (view filters on access sets) | No leak |
| A view's SQL joins foreign rows and they surface as extra rows | holds (anchor subquery re-joins the access sets on the view's own anchor columns) | broken | No leak |
| A view joins a foreign row onto a local one, so the anchors are local but a value column (e.g. `score`) is foreign | holds, but cannot see it: anchors only prove which row it is, not where each value came from | broken | **Possible leak.** Prevented by the view rules below and caught by the sentinel isolation tests |
| A view maps an anchor column to the wrong source (e.g. `course_id` from another table) | weakened | broken | Possible leak. Caught only by the two-org and sentinel isolation tests (Acceptance Criteria 2–5), which run per view and are required, not optional |
| Parser bug accepts an unknown identifier | broken | holds (no grant on base tables) | Query error, no leak |
| `cio.org_id` not set | holds | fails closed | Error |

The two runtime layers protect **row identity**. They do not prove where each column value came from, so a view's SQL is the one place a single bug can still leak. Two controls cover it:

- **Every base table in a view is anchored on its own.** Each table a view reads must be joined either to an access set or to an already-anchored table through its foreign key to that table's primary key (e.g. `submission.submitted_by = groupmember.id`). Joins on non-key columns are not allowed in views. The CI guard parses each view and enforces this.
- **Sentinel isolation tests.** The two-org fixture fills every column of org B's rows with unique sentinel values (strings such as `__ORG_B_<table>_<column>__`, and reserved numbers and timestamps). For every dataset, and for generated queries with joins, the test asserts that no sentinel appears in any column of org A's results. This catches foreign values even when the anchors are local.

## Column Classes and Scopes

| Class | Meaning | Examples | Required scope |
| --- | --- | --- | --- |
| `id` | Opaque identifiers | `course_id`, `person_id` | `data:read` |
| `basic` | Non-personal attributes and metrics | `title`, `status`, `score`, timestamps | `data:read` |
| `pii` | Personal data | `name`, `email`, `avatar_url` | `data:read:pii` |
| `content` | Free text written by learners (Phase 3) | `answer_text`, `comment_body` | `data:read:pii` |

A query that references a column its credential cannot read fails with `QUERY_COLUMN_FORBIDDEN` naming the column and the missing scope. It is not silently dropped, so results never quietly change shape.

## Dataset Catalog

Tenancy anchor: **C** = `access_courses`, **M** = `access_members`, **O** = table's own `organization_id` = `cio.org_id`, through `access_cohorts` or `access_paths`.

### v1

| Dataset | Source tables | Anchor | Columns (class) |
| --- | --- | --- | --- |
| `courses` | `course` | C | `course_id` (id), `title`, `slug`, `status`, `is_published`, `is_private`, `cost`, `currency`, `created_at` (basic) |
| `sections` | `course_section` | C | `section_id`, `course_id` (id), `title`, `position` (from `order`), `created_at` (basic) |
| `lessons` | `lesson` | C | `lesson_id`, `course_id`, `section_id` (id), `title`, `position` (from `order`), `lesson_at`, `created_at` (basic) |
| `exercises` | `exercise` | C | `exercise_id`, `course_id`, `section_id` (id), `title`, `due_by`, `pass_threshold`, `created_at` (basic). Only exercises with a `course_id`: old exercises tied to a lesson alone have none and are left out. |
| `people` | `organizationmember` ⨝ `profile` | M | `person_id` (id), `role`, `status`, `joined_at`, `last_active_at` (basic), `name`, `email`, `avatar_url` (pii) |
| `enrollments` | `course` ⨝ `group` ⨝ `groupmember`, `course_enrollment_grant` | C ∧ M | `course_id`, `person_id` (id), `role`, `enrolled_at`, `completed_at`, `certificate_earned_at`, `access_revoked_at` (basic). Revoked enrollments stay: `access_revoked_at` is NULL while the person can open the course; for a student with no live grant it is when their last grant was revoked. Tutors and admins have no grants, so theirs is always NULL. |
| `lesson_completions` | `lesson_completion` ⨝ `lesson` | C ∧ M | `lesson_id`, `course_id`, `person_id` (id), `is_complete`, `updated_at` (basic) |
| `video_progress` | `lesson_video_progress` ⨝ `lesson` | C ∧ M | `lesson_id`, `course_id`, `person_id` (id), `video_id` (the uploaded video's asset id, as text: one row per video in a lesson), `duration_seconds`, `watched_seconds`, `is_complete`, `completed_at` (basic) |
| `submissions` | `submission` ⨝ `groupmember` ⨝ `submissionstatus` | C ∧ M | `submission_id`, `course_id`, `exercise_id`, `person_id` (id), `status` (`submissionstatus.label`; whether to also expose `grading_state` / `overall_status` is decided in Phase 1), `score`, `submitted_at`, `updated_at` (basic) |
| `attendance` | `group_attendance` ⨝ `groupmember` | C ∧ M | `course_id`, `lesson_id`, `person_id` (id), `is_present`, `created_at` (basic) |
| `certificates` | `course_certificate_issue` | C ∧ M | `certificate_id`, `course_id`, `person_id` (id), `status`, `issued_at`, `expires_at`, `revoked_at` (basic) |
| `course_completions` | `course_completion_record` | C ∧ M | `course_id`, `person_id` (id), `cycle_number`, `status`, `due_date`, `started_at`, `completed_at`, `valid_until`, `score`, `attempts`, `time_spent_minutes` (basic) |
| `cohorts` | `cohort` | O | `cohort_id` (id), `name`, `status`, `created_at` (basic) |
| `cohort_courses` | `cohort_course` | O (via cohort) ∧ C | `cohort_id`, `course_id` (id), `added_at` (basic) |
| `cohort_members` | `cohort_member` | O (via cohort) ∧ M | `cohort_id`, `person_id` (id), `role`, `joined_at` (basic) |
| `learning_paths` | `learning_path` | O | `path_id` (id), `name`, `status`, `is_published`, `created_at` (basic) |
| `path_members` | `learning_path_member` | O (via path) ∧ M | `path_id`, `person_id` (id), `status`, `progress_percent`, `completed_course_count`, `enrolled_at`, `completed_at`, `removed_at` (basic) |

Rules that apply across the catalog:

- `person_id` is `organizationmember.profile_id`, but it only resolves to a person through `people`, which is anchored on the caller's org. Every dataset with a `person_id` joins `access_members` (∧ M), so a shared student's rows in another organization's courses never appear: they fail the course anchor, and their profile is reachable only through this org's membership.
- Deactivated and archived members are included and carry `people.status`, so historical reporting works. The dashboard's default saved examples filter `status = 'ACTIVE'`.
- Ids that only exist to join (`submission.submitted_by` and `group_attendance.student_id` → `groupmember.id`, `status_id`) are resolved inside the view and never exposed.

### Phase 3 (content, `data:read:pii`)

| Dataset | Source | Notes |
| --- | --- | --- |
| `answers` | `question_answer` ⨝ `submission` ⨝ `question` | `answer_text` (content), `points` (basic). Anchor C via `submission.course_id`, never via `question → exercise` alone. |
| `questions` | `question` ⨝ `exercise` | `title`, `points`, `question_type` (basic). |

### Deny list (never in the catalog, never granted to the view owner beyond what views read)

`user`, `session`, `account`, `verification`, `jwks`, all `oauth_*`, `organization_api_key`, `organization_sso_config`, `sso_provider`, `organization_token_auth*`, `organization_auth_policy`, `invite_link`, `course_invite`, `organization_invite`, `webhook_*`, `organization_plan`, all `ai_*`, `dead_letter_job`, `job_step`, `media_job`, `instance`, `test_tenant`, `early_adopter_claim`, `waitinglist`, `analytics_login_events`, audit tables, and every `profile` column outside `fullname`, `email`, `avatar_url`.

## CIOQL Language

A strict subset of SQL `SELECT`, close enough that people and LLMs write it from memory.

~~~sql
SELECT c.title, count(*) AS learners, avg(CASE WHEN e.completed_at IS NOT NULL THEN 1 ELSE 0 END) AS completion_rate
FROM enrollments e
JOIN courses c ON c.course_id = e.course_id
WHERE e.role = 'STUDENT' AND e.enrolled_at >= now() - INTERVAL '90 days'
GROUP BY c.title
ORDER BY learners DESC
LIMIT 50
~~~

### Grammar (v1)

| Clause | Allowed |
| --- | --- |
| `SELECT` | Catalog columns, `*` (expands to columns the credential can read), aliases, arithmetic, `CASE WHEN`, allowlisted functions |
| `FROM` | One dataset |
| `JOIN` | Up to 2, `INNER` or `LEFT` (`LEFT OUTER` is read as `LEFT`), only on catalog join keys (e.g. `course_id`, `person_id`, `lesson_id`, `exercise_id`, `cohort_id`, `path_id`) |
| `WHERE` / `HAVING` | `= != <> < <= > >=` (`<>` is read as `!=`), `IN (…)` (≤ 100 values), `BETWEEN`, `IS [NOT] NULL`, `LIKE` / `ILIKE` (prefix or contains), `AND OR NOT` |
| `GROUP BY` / `ORDER BY` | Columns or select aliases |
| `LIMIT` / `OFFSET` | `LIMIT` ≤ 1,000 (API, MCP) or 50,000 (export). Default 100. |
| Aggregates | `count`, `count(DISTINCT …)`, `sum`, `avg`, `min`, `max` |
| Functions | `date_trunc`, `now`, `coalesce`, `lower`, `upper`, `round`, `extract` |
| Literals | strings, numbers, booleans, `NULL`, `INTERVAL` |

Everything else is a parse error: subqueries, CTEs, `UNION`, window functions, casts to arbitrary types, any function not listed, comments, multiple statements, and quoted identifiers. One `;` may end the query; anything after it, even a second `;`, is a parse error. `ORDER BY 1` and `SELECT DISTINCT` are refused with a hint (name the column; use `GROUP BY`).

### Implementation

- Parser: a hand-written recursive-descent parser or a small grammar (e.g. Ohm or Chevrotain) in `packages/utils/src/query-language/`, producing a typed AST. We do not use a general SQL parser and then strip features: an allowlist grammar fails closed.
- Validator: resolves every identifier against the catalog, checks join keys, types, column classes against scopes, and limits.
- Compiler: AST → Drizzle `sql` template in `packages/db/src/queries/data-query/compile.ts`, emitting only `query_api.*` relations and bound parameters.

### Limits

| Limit | Value |
| --- | --- |
| Query text | 10,000 characters |
| AST nodes | 500 |
| Joins | 2 |
| Selected columns | 50 |
| `IN` list | 100 values |
| Rows returned | 1,000 (API, MCP), 50,000 (export) |
| `statement_timeout` | 5 s (interactive), 30 s (export) |
| Concurrent queries per org | 2 |
| Rate | 60 queries / minute per key, 20 / minute per dashboard user; exports 6 / minute per key or user |

### Errors

All errors are typed and never include Postgres text. Only `QUERY_UNAVAILABLE` is a server error; a timeout is the query's fault, so it is a 4xx and does not page anyone. It is 422, not 503 or 504, so clients do not retry an expensive query on their own.

Every error body has one shape: `{ success: false, error, code }`, plus whichever of `line`, `column`, `expected`, `suggestions`, `limit`, `requiredScope`, `allowedKeys` and `retryAfterSeconds` apply. `QUERY_BUSY` also sets the `Retry-After` header.

| Code | HTTP | When | Message includes |
| --- | --- | --- | --- |
| `QUERY_PARSE_ERROR` | 400 | Grammar violation | Line, column, expected tokens |
| `QUERY_INVALID` | 400 | The query parses but does not make sense: a type mismatch, a column outside GROUP BY or an aggregate, or two names that clash | Line, column, what to change |
| `QUERY_UNKNOWN_DATASET` | 400 | Not in catalog | Closest dataset names |
| `QUERY_UNKNOWN_COLUMN` | 400 | Not in dataset | Closest column names |
| `QUERY_INVALID_JOIN` | 400 | Join not on a catalog key | Allowed keys for the pair |
| `QUERY_COLUMN_FORBIDDEN` | 403 | Column class needs a missing scope | Column, required scope |
| `QUERY_LIMIT_EXCEEDED` | 400 | Any limit above | Which limit and its value |
| `QUERY_TIMEOUT` | 422 | `statement_timeout` hit | Suggestion: add a date filter or aggregate |
| `QUERY_BUSY` | 429 | Org concurrency cap | Retry-after |
| `QUERY_UNAVAILABLE` | 503 | `cio_query` has gained an attribute, a parent role or a privilege beyond the `query_api` views (checked on first use of the pool, then every 5 minutes) | Nothing about the cause; the server logs it |

"Closest name" suggestions come from the catalog only, never from data.

## Functional Requirements

### Dashboard (org admin) — `prototypes/data-query/query-editor.html`

- Location: **Automation → Data**, a tab next to MCP, API and Zapier, visible to org admins only. It is a playground for the API: the page links to the API reference and to creating a key with `data:*` scopes.
- Left: schema browser listing datasets, their columns, types and class badges (PII is marked). Clicking a column inserts it.
- Center: editor with syntax highlighting, autocomplete from the catalog, and `Cmd/Ctrl+Enter` to run.
- Bottom: results table with row count, duration and a "capped at 1,000 rows" notice when hit; **Export CSV** runs the same query with the export limits, the same as `POST /public-api/v1/data/export` and the `export_data` MCP tool.
- Examples menu with 6 starter queries (completion by course, overdue exercises, certificates expiring in 30 days, inactive learners, cohort progress, path completion).
- States: empty (no query yet, examples shown), running (cancel button: it stops waiting in the browser only; the server query ends at its 5 s timeout, 30 s for an export, and holds one org slot until then, because the dashboard runs on the SvelteKit Node adapter, which does not abort a proxied POST when the browser leaves. A server-side cancel endpoint is a possible follow-up and needs a shared store if the API scales out), error (code, message, caret at position, suggestions), timeout, row cap reached, no rows.
- All copy through translation keys.

### API key dialog — `prototypes/data-query/api-key-scopes.html`

- New scope group **Data query** with `data:read` and `data:read:pii`. Selecting `data:read:pii` selects `data:read`.
- Helper text explains that PII scope includes names and emails of every member in the organization.
- A **Full API access** checkbox (`public_api:*`), ticked by default, sits beside the group. Unticking it with a data scope ticked makes a data-only key, which gets 403 on every other public API route. A key needs at least one scope. The key list shows a badge for each kind of access.

### Public API

| Method | Path | Scope | Body / Response |
| --- | --- | --- | --- |
| `GET` | `/public-api/v1/data/schema` | `data:read` | `catalogVersion` and the catalog: datasets, columns, types, classes, join keys. Columns the key cannot read are listed with `readable: false`. |
| `POST` | `/public-api/v1/data/query` | `data:read` | `{ query: string, limit?: number }` → `{ columns: [{ name, type }], rows: unknown[][], rowCount, truncated, durationMs, catalogVersion }` |
| `POST` | `/public-api/v1/data/export` | `data:read` | `{ query: string }` → CSV (`text/csv`) with `CIO-Catalog-Version` and `CIO-Truncated` headers, up to 50,000 rows, 30 s timeout. Same parser, scopes and access sets as `/query`. |
| `POST` | `/public-api/v1/data/export/link` | `data:read` | `{ query: string }` → `{ url, expiresAt, catalogVersion }`. Validates the query now; the export runs when the link is opened. |
| `GET` | `/public-api/data-exports/:token` | none (the token) | The CSV for that link, once. |

CSV text that starts with `=`, `+`, `-`, `@`, a tab or a line break gets a tab in front of it so spreadsheets do not run it. `/query` JSON values are never altered.

**Export links** are a new class of public route: the download URL works without an API key. The token has 256 bits of randomness and only its SHA-256 is stored in Redis, for 10 minutes. A download takes the key's export rate limit, then consumes the token atomically (`GETDEL`, so two concurrent downloads cannot both succeed), then checks that the key is unrevoked, still has `data:read`, and that its creator is still an org admin, then runs the query with the key's scopes at that moment and writes the export log entry. Unknown, malformed, expired, used, revoked, demoted and descoped links all return the same 404. Responses send `Cache-Control: private, no-store`, `Referrer-Policy: no-referrer` and `Content-Disposition: attachment`. The download route has its own per-IP limit, and its path is redacted from request logs and Sentry events. It is the only `/data` route that skips key auth. A link is used up even when its export then fails (`QUERY_BUSY`, `QUERY_TIMEOUT`); the caller creates a new one.

Each route returns a single shape (AGENTS.md route rule). OpenAPI docs under `apps/docs/content/docs/api/`.

### MCP

| Tool | Maps to | Notes |
| --- | --- | --- |
| `get_data_schema` | `GET /public-api/v1/data/schema` | |
| `query_data` | `POST /public-api/v1/data/query` | Description includes the grammar summary and 3 examples. Output wraps rows in a block labelled as untrusted organization data, mirroring PostHog's taxonomy warning. |
| `export_data` | `POST /public-api/v1/data/export/link` | Returns a single-use download link to the CSV instead of inlining up to 50,000 rows into the model's context. |

All three are added to `MCP_V1_ROUTE_TOOL_MAP` in `apps/api/src/middlewares/v1-mcp-usage.ts` and counted as automation usage, at 0 credits until open question 3 is settled. Keys that only hold `public_api:*` do not see them.

## Technical Design

### Layering

1. **Validation** — `packages/utils/src/validation/data-query/`: `ZDataQueryRequest`, response schema, limit constants in `packages/utils/src/constants/data-query.ts`.
2. **Language** — `packages/utils/src/query-language/`: tokenizer, parser, AST types, catalog types, validator. Pure, no DB.
3. **Catalog** — `packages/db/src/queries/data-query/catalog.ts`: dataset definitions (public name, view name, columns with type and class, join keys, anchor). One source of truth for the parser, validator, schema endpoint and the CI check.
4. **Migration** — one migration adding the `query_api` schema, views, `cio_query` and the view-owner role and grants.
5. **Queries** — `packages/db/src/queries/data-query/run.ts`: opens the read-only transaction on a dedicated pool, sets session values, executes, maps errors.
6. **Service** — `apps/api/src/services/data-query/`: principal → scopes, concurrency guard (Redis semaphore keyed by org), calls run, shapes output.
7. **Routes** — dashboard: `/data-query` mounted in `app.ts` (auth + org admin): `GET /schema`, `POST /query` and `POST /export`, which returns the CSV directly. The signed-in admin gets both data scopes; the service checks the admin role in the database and that the plan includes the public API (403 `UPGRADE_REQUIRED` otherwise). 20 queries and 6 exports per minute per user; the 2-per-org running limit is shared with API traffic. Public: `/public-api/v1/data`, with `assertOrgAdmin(orgId, actorId)` in the service. `publicApiScopesMiddleware` currently lets `public_api:*` through every route, so it needs an explicit carve-out requiring `data:read` for `/v1/data/*`.
8. **MCP** — `packages/mcp/src/tools/data-query.ts`.
9. **Dashboard** — `apps/dashboard/src/lib/features/data-query/` with API class, `utils/types.ts` inferred from the RPC client, and the Data tab under Automation (`/automation/data`).

### Connection pool

A separate `postgres` client (`queryApiDb`) with `max` 10 connections, so data queries cannot exhaust the main pool. In Phase 2 it points at a replica via `QUERY_API_DATABASE_URL`, falling back to `DATABASE_URL`.

### CI guard

A test loads every `query_api` view definition from `pg_views` and fails if a view does not reference `access_courses`, `access_members` or `current_setting('cio.org_id')`, or references a deny-listed table. A second test asserts that the catalog datasets and the dataset views in `pg_views` match one-to-one, excluding the internal `access_courses` and `access_members` views. A third check parses each view's join graph and fails if any base table is joined other than to an access set or by foreign key to an anchored table's primary key (see [Why both layers](#why-both-layers)). These checks catch a missing or non-key join; a wrong foreign-key choice is caught by the sentinel isolation tests.

## Implementation Order

### Phase 0 — Shared prerequisites (separate PRs)

1. Add a transaction-local `statement_timeout` to `runAnalyticsQuery`. Done: 30 s (`ANALYTICS_LIMITS.statementTimeoutMs`).
2. Extract the course-team access rule used by `isCourseTeamMemberOrOrgAdmin` and `isActiveOrgTutorOfCourseCohort` into one SQL fragment. Done: `courseTeamAccessCondition` in `packages/db/src/queries/group/course-team-access.ts`.

### Phase 1 — Isolation spike (no language yet)

1. Migration: `query_api` schema, `access_courses`, `access_members`, three views (`courses`, `people`, `submissions`), roles and grants.
2. `run.ts` with the transaction wrapper.
3. Two-org and sentinel isolation test suite (see Acceptance Criteria 1–5) against these three views.
4. CI guard.

Ship nothing user-facing until this is green.

### Phase 2 — Language and v1 surfaces

1. Parser, validator, compiler with unit tests and a fuzz suite.
2. Remaining v1 views.
3. Public API routes, MCP tools, usage mapping, scopes.
4. Dashboard page.
5. Separate pool; replica routing behind `QUERY_API_DATABASE_URL`.
6. Docs: API reference, MCP docs, help-center article.

Build checks:

~~~bash
pnpm --filter @cio/api^... build && pnpm --filter @cio/api build
pnpm --filter @cio/dashboard^... build && pnpm --filter @cio/dashboard build
pnpm format:check
~~~

### Phase 3 — Content datasets

`answers`, `questions`, untrusted-text envelope, `data:read:pii` enforcement for content.

### Phase 4 — Tutor access

Tutor principals from dashboard sessions; narrowed `access_courses` / `access_members` via the shared fragment; tutor rows in the isolation matrix.

### Phase 5 — Candidates

Saved queries, scheduled CSV delivery, charts on results, rollup tables for expensive datasets.

## Acceptance Criteria

1. **Two-org fixture.** Org A and org B, a student enrolled in courses of both, a course in org B with the same title as one in org A, a private course, a template course, a deactivated member, and a child organization of A.
2. **Per-dataset isolation.** For every dataset, `SELECT * FROM <dataset>` as org A returns only rows whose course or member belongs to A, and none of the shared student's org B activity.
3. **Foreign-id probing.** Filtering any id column by an org B id returns zero rows with the same response shape and status as a non-existent id.
4. **Sentinel values.** Every column of org B's fixture rows holds a unique sentinel. No sentinel appears in any column of any org A result, including results of queries that join two datasets and of views that join several base tables.
5. **Predicate escape.** Generated queries with `OR`, `NOT`, `IS NULL` and `LEFT JOIN` combinations (at least 1,000 per dataset in the fuzz suite) never return a foreign row.
6. **DB backstop.** With the compiler bypassed, `cio_query` cannot select from any base table, and every view returns nothing when `cio.org_id` is set to org B for org A's data. With `cio.org_id` unset, every view raises.
7. **Child org.** Org A sees none of its child organization's data.
8. **Scopes.** A key with `data:read` only gets `QUERY_COLUMN_FORBIDDEN` for `people.email`; `public_api:*` alone gets 403 on both routes; a Zapier key gets 403.
9. **Limits.** Every limit in the Limits table returns `QUERY_LIMIT_EXCEEDED` or `QUERY_TIMEOUT`/`QUERY_BUSY` as specified, and a timed-out query leaves no open transaction.
10. **No error leakage.** No response body contains a Postgres error message, table name outside the catalog, or SQL text.
11. **Parity.** Dashboard, public API and MCP return identical results for the same query and principal.
12. **Read-only.** Any attempt at a write keyword is a parse error, and the transaction is `READ ONLY`.
13. **Zero regression** on existing analytics, public API and MCP tests.
14. **All copy uses translation keys**, and locale files are updated.

## Scalability

- **Interactive queries hit live OLTP tables.** Most organizations are small, and the anchor joins use indexed foreign keys. Phase 1 must measure against a seeded 5,000-learner org (the analytics PRD's benchmark) with the `EXPLAIN` of each view.
- **Isolation of load.** Separate pool, per-org concurrency of 2, `statement_timeout`, `work_mem` cap and rate limits bound one org's share of the primary.
- **Replica (Phase 2).** Moves query load off the primary; replica lag of seconds is acceptable for reporting and is shown as "data as of" when known.
- **Rollups (Phase 5).** If a dataset's p95 exceeds 2 s at the benchmark, back it with a rollup table refreshed by the jobs worker. The catalog hides the switch from customers.
- **Indexes.** Add only after measuring; candidates are `(course_id, profile_id)` on progress tables and `(course_id, created_at)` on `submission`.
- **No warehouse in v1.** Per-tenant data is small and relational; a warehouse adds a second copy of every tenant to secure.

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| A new view forgets its anchor | CI guard on `pg_views`; catalog and views must match; review checklist in the PR template for `query_api` migrations. |
| Schema changes silently change a view | Views are recreated in migrations; Drizzle migration CI fails on dependent-view errors; isolation tests run on every PR touching `packages/db`. |
| A migration changes a column a view reads | Postgres refuses to change the type of, or drop, a column a view reads (`CASCADE` drops the view instead). Views must be dropped and recreated when a column they read changes, in the same migration, with their owner and grants. It is on the PR review checklist; the guard test fails if a view is missing or its owner or grants are wrong. |
| Customers depend on dataset shape | Catalog is versioned (`v1`); columns are only added, never renamed, within a version. |
| LLM-generated queries are expensive | Low default `LIMIT`, timeouts with actionable messages, per-org concurrency. |
| PII exported in bulk | Separate `data:read:pii` scope; every export is logged to `automation_change_log` (action `export_data`) with the query hash and row count; link exports are logged at download time. Dashboard exports go to `dashboard_data_export_audit` (actor, organization, time, query hash, row count), because `automation_change_log` only takes API and MCP rows (`key_type` is not null). |
| Tutor scoping logic diverges from the dashboard | One shared SQL fragment (`courseTeamAccessCondition`, Phase 0), covered by `course-team-access.db.test.ts`; Phase 4 runs the same role matrix through the query surface. |
| Prompt injection through learner text | Content datasets deferred; untrusted envelope and MCP instructions when shipped. |
| Slow plans right after a large import | Until autovacuum has run `VACUUM` and `ANALYZE` on the new rows, plans use stale statistics and reads pay for hint-bit writes; in the benchmark, a read on freshly loaded data hit the 5 s timeout and took about 100 ms after a vacuum. Callers get `QUERY_TIMEOUT` with a suggestion and can retry later; bulk imports can run `ANALYZE` on the tables they load. |
| Keys outlive their creator's admin role | Data-query services call `assertOrgAdmin(orgId, actorId)` on every request, as most `/v1` services already do. |

## Open Questions

1. **Tutor-created credentials (Phase 4).** Keys are admin-only today. If tutors can later create keys, should a tutor key query with that tutor's narrowed access sets, matching how the rest of `/v1` treats a key as its creator?
2. **Tutor priority.** Is tutor access needed for the requesting customer, or is admin-only enough for v1?
3. **Plan gating.** Which plans get the feature, and does each query consume automation credits like other MCP tools? Until decided: the dashboard playground follows the public API plan gate, MCP data tools cost 0 credits, and dashboard queries are not counted as automation usage.
4. **Retention of query logs.** Do we store query text for support and abuse review, and for how long?
