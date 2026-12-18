# Implementation brief: data migration into ClassroomIO (v1)

You are implementing v1 of **data migration**: letting a ClassroomIO customer move courses, media and students from another learning platform into ClassroomIO. Customers can do it in three ways:

- by uploading their old platform's **export file**: a Moodle course backup (`.mbz`) or any IMS Common Cartridge export (`.imscc`, from Canvas, Schoology, Sakai and others);
- by sending a **migration package** (JSON) through the public API;
- through **MCP**, with an AI agent;

all from the **dashboard** or through automation.

You have not seen the discussion that produced this brief. Everything you need is here or in the files it names.

You will work in **phases with review gates**, all in **one pull request**. Each phase ends at a checkpoint: you commit, push, report to me, and wait for my go-ahead.

---

## 1. Read first, then summarise back (before any code)

### 1.1 What to read, in this order

**Repo rules and guides**

1. `CLAUDE.md` / `AGENTS.md`: all rules, especially:
   - **at most 135 changed files per PR** (see section 6);
   - one migration per PR and the `when` high-water mark;
   - the route-guard manifest;
   - value-bearing endpoint rules 1–9;
   - verification before commit;
   - Conventional Commits with no agent attribution;
   - dashboard/API/MCP parity;
   - translations.
2. `skills/writing-code/SKILL.md`. The comment policy is mandatory.
3. `skills/security-audit/SKILL.md`, in guidance mode, including its "ClassroomIO project rules".
4. `skills/public-api-review/SKILL.md`.
5. `skills/stage-and-commit/SKILL.md`, including the docs fact-check step.
6. `skills/classroomio-design/SKILL.md`, before any dashboard UI.
7. `skills/write-docs/SKILL.md` and `skills/add-docs-image/SKILL.md`, before any docs or help-center change.
8. `skills/ship-feature/SKILL.md`, if it applies to how features ship here. Tell me what it asks of you.
9. `apps/api/ROUTE_NAMING_BEST_PRACTICES.md` and `ARCHITECHTURE.md` (the spelling is the repo's).

**Background**

10. `prd/data-migration/README.md`: an evidence report written at commit `fe714f001`, with facts C1–C29, field mappings and gaps G1–G11. Treat it as background evidence, not the spec. Main has moved since: for example #1816 (learner grants), migrations up to `0069`, and #1610 (Alchemy self-host deploy). Re-verify any fact before relying on it. Section 3 of it (field mapping) is your starting point for both converters.
11. `prd/course-import/implementation-plan.md`: an old, unbuilt plan, for context only. This brief replaces it.
12. **LearnHouse's open-source converters**, as reference for how each format maps. The files are `apps/api/src/services/courses/lms_import/` in `github.com/learnhouse/learnhouse` (`ir.py`, `archive.py`, `html_to_tiptap.py`, `sources/common_cartridge.py`, `sources/moodle.py`). Read them to understand the formats. **Check their licence before porting any code**, and tell me what you find.

**Code you will integrate with.** Line numbers are approximate; find and confirm each one.

Jobs and database:
- `packages/jobs/src/queues/names.ts` (`courseImports: 'course-imports'`, declared and unused) and `defaults.ts` (its retry defaults); `packages/jobs/src/enqueue/*`, `payloads/*`; `apps/jobs/src/index.ts`, `apps/jobs/src/workers/*.ts`.
- `packages/db/src/schema.ts`: `jobStep`, `mediaJob`, `courseEnrollmentSource` (`COURSE_ENROLLMENT_SOURCE`), `organizationmember`, `course`, `lesson`, `block`, `blockPlacement`, `exercise`, `courseImportDraft`.
- `packages/db/src/migrations/meta/_journal.json` (latest on main on 13 Dec 2026: `0069_course_certificate_request`, `when` `1797089172134`; re-check).
- The `job_step` queries (`upsertJobStep` / `listJobStepsByRun`; confirm where they live).
- `packages/db/src/drizzle.ts` (`DbOrTxClient`).

The existing SCORM upload pipeline, your main reuse for export-file uploads:
- `packages/activity-packages/src/zip/index.ts`: `checkZipEntries`, `normalizeZipPath`, `findManifestEntry`, `SCORM_ZIP_LIMITS` (max 10,000 entries, 100:1 ratio), `zipByteLimit`.
- `packages/activity-packages/src/scorm/manifest/index.ts`: `imsmanifest.xml` parsing with `fast-xml-parser`. **Note that it sets `processEntities: true`.** Before reusing the parser for untrusted Moodle or Common Cartridge XML, check its behaviour against entity expansion ("billion laughs") and external entities.
- `apps/jobs/src/processors/activity-package/process-scorm.ts` (download, safety checks, extract), its tests and fixtures.
- The SCORM upload routes and services: the presigned upload, then processing. Find them under `apps/api/src/routes/v1/scorm-packages*` and its services.
- `packages/utils/src/config/upload-limits.ts` (`UPLOAD_MAX_SCORM_MB`, default 500).

Core services:
- `packages/core/src/services/course/course.ts`: `createCourse`, which opens its own `db.transaction` (around L390).
- The section create path (`createCourseSection`; find it).
- `packages/core/src/services/lesson/lesson.ts`: `createLesson`, with its own `db.transaction` (around L98).
- `packages/core/src/services/block/legacy-content.ts`: `applyLegacyLessonContent`.
- The exercise create path and `replaceExerciseService` (find them; say whether they are in core or `apps/api`).
- `packages/core/src/services/assets/assets.ts`: `createAssetFromUploadService`, `startMediaJob`.
- `packages/core/src/services/agent/fetch-url.ts`: the SSRF guard pattern only; it fetches text through a reader service.
- `packages/core/src/services/organization/student-capacity.ts`: `checkStudentCapacity`.
- `packages/core/src/services/webhook/emit.ts`: find which create and enroll paths emit `course.published`, `course.member.added`, `course.invite.created`.

Shared utils:
- `packages/utils/src/validation/course-import/course-import.ts`: draft question shapes, `getDraftRootEntries`.
- `packages/utils/src/validation/block/definitions/`.
- `packages/utils/src/validation/lesson/lesson.ts`: `ZLessonVideoItem`, `isAllowedHref`.
- `packages/utils/src/functions/sanitize.ts`, `packages/core/src/utils/sanitize-html.ts`.
- `packages/utils/src/constants/created-via.ts` (has `import`).
- `packages/utils/src/plans/public-api.ts`.
- `packages/utils/src/validation/public-api/course-enrollment.ts`.

API:
- `apps/api/src/routes/v1/index.ts`, `apps/api/src/middlewares/public-api-scopes.ts`, `apps/api/src/middlewares/v1-mcp-usage.ts`, `apps/api/src/__tests__/route-guards.manifest.json`.
- `apps/api/src/services/v1/courses/enrollments.ts`: `enrollCourseStudentService` (around L115).
- `apps/api/src/services/tag.ts`: `assignCourseTagsByName` (around L384).
- `apps/api/src/services/course/access.ts` (around L68–92): an unpublished course gives students a 404.
- `apps/api/src/services/course-import/course-import.ts` and `apps/api/src/services/v1/courses/course.ts` (around L254–303): `PUT /courses/:courseId/structure` and its two bugs.
- `apps/api/src/routes/v1/learning-paths/members.ts`: the async bulk-job polling pattern.
- `apps/api/src/routes/v1/courses/course.ts`: the comment that creating a course needs `public_api:*`, "which OAuth tokens never carry".

MCP, dashboard and docs:
- `packages/mcp/src/server.ts`, `packages/mcp/src/tools/*.ts` (the SCORM upload tools are a good pattern), `apps/api/src/services/mcp/mcp.ts`.
- Dashboard: find where org-level settings and course creation live in `apps/dashboard`, and how the dashboard calls the API (the RPC/client pattern). Translations live in `apps/dashboard/src/lib/utils/translations/` (13 locale files).
- Docs: `apps/docs/content/docs/api/`, `apps/docs/content/docs/developers/mcp/`, `apps/docs/blume.config.ts`; the help center in `apps/help`.

### 1.2 Which source wins

- **This brief wins on behaviour**: what the feature does, statuses, defaults.
- **The current code wins on facts**: what exists, how it behaves.
- **`AGENTS.md` / `CLAUDE.md` win on process.**
- **The README and LearnHouse's code are evidence and reference only.**

Tell me about every disagreement. Do not settle it quietly.

### 1.3 Your first reply (no code yet)

Reply with:

- a short summary of how you understand the feature;
- **everything in this brief that conflicts with the current code**;
- your answers to the "find and confirm" items;
- the licence finding for LearnHouse's converters;
- a **file-count forecast** per phase against the 135-file limit (section 6);
- your questions.

Then wait for my go-ahead.

---

## 2. What we're building

Every source ends up as one neutral **migration package**. It describes courses, sections, lessons (as blocks), exercises, media and students, and every object carries the **source platform's own id** (`sourceId`). There are three ways in:

- the customer's own script, or an AI agent through MCP, builds the package and posts it as JSON;
- the customer uploads a package file (`.json`), for packages too big for a request body;
- the customer uploads a **Moodle `.mbz`** or **Common Cartridge `.imscc`** export, and our worker converts it into the package.

From the package on, everything is the same:

1. **Analyze.** Validate the package and show a **plan**: what will be created, updated or left unchanged, what was skipped, and how many staged students fit the seat limit.
2. **Run.** Write the content as **unpublished drafts** and **stage** the students. No membership, invite or seat is created yet.
3. **Launch.** Publish the chosen courses, then enroll the staged students, checking seat limits at that moment. Emails are off unless asked; webhooks are on unless silenced.

The most important idea is the **source map** (`migration_source_map`). It remembers which source object became which ClassroomIO row. Posting or uploading the same data again therefore updates or skips what already landed instead of duplicating it, and that is how every failure gets fixed: correct the source, run it again.

Non-technical admins do all of this from **dashboard screens**; developers and agents use the API and MCP. Both use the same endpoints (parity rule).

---

## 3. Rules that must never be broken

Stop and ask me rather than weaken any of these.

1. **Org isolation.** `organizationId` and the acting profile come only from the session or API key, never from a package, an uploaded file or a request body. Every id read from a package, archive or the source map is re-checked against `organizationId` **in the same query**.
2. **Enrollment state has no new writers.** Students are enrolled only through the existing enrollment and audience services, moved into core by Phase 0b without behaviour change. Launch follows `AGENTS.md` value-bearing rules 1–9.
3. **No student, invite, membership or seat before launch.** Analyze and run only stage students.
4. **Seat limits are enforced when a student is enrolled**, using `checkStudentCapacity`, which locks the org. Never skip it on cloud.
5. **Imported courses stay unpublished until launch.**
6. **A re-run never deletes** customer content.
7. **A re-run never duplicates.** Each source-map row is written in the **same transaction** as the row it points to.
8. **All imported HTML goes through the existing sanitizer.** Never store raw source HTML.
9. **No server-side fetch of a URL except through the new SSRF-guarded fetcher:**
   - https only;
   - private, loopback and link-local addresses blocked after DNS resolution and on every redirect;
   - size caps enforced while streaming.
10. **Uploaded archives are untrusted.**
    - They are opened **only in the jobs worker**, never in the API process.
    - They always pass archive safety checks before anything is extracted: entry count, compression ratio, total uncompressed size, no absolute paths, no `..`, no symlinks or hard links (reuse and extend `checkZipEntries`).
    - XML from them is parsed with entity expansion and external entities **disabled** or strictly bounded.
    - Nothing from an archive is ever executed.
11. **An idempotency replay never applies different content.** The same key with a different package hash gets 409.
12. **Existing endpoints keep their behaviour**, apart from the Phase 0 refactors (proven identical by tests that pass on the old and the new code) and the `PUT /structure` fix in Phase 0c.
13. **One migration file in the PR.** Later phases edit it; they never add another. Its `when` must be greater than every migration on `main`; re-check before every push.
14. **The PR stays within 135 changed files.** If a phase would take it past that, stop before writing it (section 6).

---

## 4. Easy-to-miss details

**Transactions and code structure**

- **Don't reuse draft publish** (`course-import.ts`). It matches `externalId` only against existing row ids, has no transaction, and its idempotency replay republishes the old payload.
- **Core create services open their own transactions.** One transaction per course needs them to accept the caller's transaction (Phase 0a). Confirm that drizzle with our pg driver turns a nested `tx.transaction` into a savepoint.
- **The jobs worker can't import `apps/api`.** `enrollCourseStudentService` and `assignCourseTagsByName` move to core in Phase 0b.

**Students and seats**

- **Students opening an unpublished course get a 404.** That is why students wait for launch.
- **A pending invite takes a seat even with no email.** "Emails off" is not "no seats used".
- **Self-hosted skips the seat check.** Test cloud behaviour explicitly.
- **#1816 changed enrollment grants after the evidence report.** Re-verify before the launch phase.
- **A Moodle backup "without user data" contains no students.** That is the export customers are told to make. Students come from the package's `students[]`, or from a students CSV the dashboard turns into `students[]`.

**Scopes and webhooks**

- **OAuth tokens never carry `public_api:*`.** Check whether hosted MCP over OAuth can reach the migration routes with the new scopes.
- **Launch webhooks are on by default.** A school whose Zapier emails every `course.member.added` will email migrated students even when launch emails are off. The docs and the launch screen must say so and offer `sendWebhooks: false`.

**Re-runs**

- **`contentHash` must be computed on normalised input.** Otherwise every re-run counts as changed.
- **A `sourceId` must stay the same between runs.** For converters, use the platform's own stable ids: Moodle activity and section ids, Common Cartridge manifest identifiers. Never use positions or generated ids.

**Common Cartridge and Moodle formats**

- **Common Cartridge comes in versions 1.0 to 1.3**, with quizzes in QTI XML. QTI is the hard part: map what we support and send the rest to `skipped`. Its manifest belongs to the same IMS family as SCORM's `imsmanifest.xml`, so reuse that parsing.
- **Moodle `.mbz` can be a zip or a tar.gz**, depending on version and settings. tar.gz needs its own safety checks (the same rules as zip).
- **Moodle 1.9 backups are a completely different format.** v1 supports Moodle 2.x and later and rejects 1.9 with a clear error.
- **Moodle lesson HTML references files as `@@PLUGINFILE@@/…`.** The files themselves sit under hashed names, listed in `files.xml`. Both have to be resolved.
- **Media inside an archive is not a URL.** The package needs a second kind of media reference, a file inside the uploaded archive, which the worker stores through the asset service, with the same size limits as uploads (documents and images 5 MB, video 1 GB by default).
- **What we can't hold goes to `skipped` with a reason**, never silently dropped: forums and discussions, LTI, H5P, embeds stripped by the sanitizer, audio, unsupported question types, completion and release rules, time limits.

**Statuses, retries and limits**

- **Converting a large archive takes time.** Analysis of an uploaded file is therefore **asynchronous**; only an inline JSON dry run is synchronous.
- **Retries.** `course-imports` retries 3 times with backoff, so every step must be idempotent through `job_step`.
- **Cancel takes effect between steps.** Committed work stays.
- **Active-run guard:** a partial unique index on (org, source_system) while a run is active.
- **Test fixtures count toward the 135 files.** Use a few small, representative real exports, and say where they came from.

---

## 5. Phases

All phases go into **one PR** on branch `feat/data-migration-v1`. Each phase ends at a checkpoint with one or more clearly named Conventional Commits. Do them in order.

### Phase 0: groundwork in existing code (behaviour-identical, except 0c)

**0a. `refactor(core): let create services join a caller's transaction`**
- **Tasks:**
  - Add an optional `dbClient: DbOrTxClient = db` to `createCourse`, the section create, `createLesson`, `applyLegacyLessonContent` where needed, the exercise create, and the tag assignment used for imports.
  - Use `dbClient.transaction(...)` inside them.
  - Confirm the savepoint behaviour.
  - Find how the runner can create content without emitting webhooks (Q6) without changing other callers, and report it.
- **Done when:**
  - Characterization tests pass on the old and the new code.
  - A new DB test shows two creates inside one outer transaction both roll back when it throws.
  - Existing tests are unchanged.

**0b. `refactor: move course enrollment and tag assignment into core`**
- **Tasks:**
  - Move the logic of `enrollCourseStudentService` and `assignCourseTagsByName` into `packages/core`; `apps/api` keeps thin wrappers.
  - List every writer of enrollment state in the PR description.
- **Done when:** the route-guard manifest is unchanged, existing tests pass, and no new writer of enrollment state exists.

**0c. `fix(api): wrap structure publish in a transaction and stop idempotency replay`**
- **Tasks:**
  - Wrap `PUT /courses/:courseId/structure`'s publish in a transaction.
  - Make the same idempotency key with a different payload return 409.
- **Done when:** tests prove a mid-publish failure leaves no partial writes and the replay returns 409, and both fail on the old code.

### Phase 1: foundation

**1a. `feat(db): add migration tables`**
- **Tasks:** one migration, the next number on main (`0070` on 13 Dec 2026; re-check), made with drizzle-kit.
  - `migration_run`:
    - columns: id, organization_id, created_by_profile_id, channel (dashboard, public_api, mcp), source_system, input_kind (package_json, package_file, moodle, common_cartridge), status (ANALYZING, ANALYZED, QUEUED, RUNNING, SUCCEEDED, PARTIAL, FAILED, CANCELLED), launch_status (NOT_LAUNCHED, QUEUED, RUNNING, SUCCEEDED, PARTIAL, FAILED), launch_options, idempotency_key, package_hash, package_storage_key, upload_storage_key, plan, options, counts, report, error, started_at, finished_at, launched_at, cancel_requested_at, created_at, updated_at;
    - unique (organization_id, idempotency_key);
    - partial unique index (organization_id, source_system) while status is ANALYZING, QUEUED or RUNNING.
  - `migration_source_map`:
    - columns: organization_id, source_system, source_kind (course, section, lesson, block, exercise, question, student, media), source_id, target_kind, target_id, content_hash, last_run_id, timestamps;
    - unique (organization_id, source_system, source_kind, source_id);
    - index (organization_id, target_kind, target_id).
  - Add `MIGRATION` to `COURSE_ENROLLMENT_SOURCE` (decided, Q5).
  - Regenerate types.
  - Store packages in object storage (`package_storage_key`), not in a jsonb column: uploaded and converted packages can be large.
- **Done when:**
  - The migration applies on a fresh database and on one at main's latest.
  - Its `when` is greater than main's latest.
  - A DB test proves the partial unique index blocks a second active run.

**1b. `feat(utils): add migration package schema`**
- **Tasks:** `packages/utils/src/validation/migration/`, reusing the draft question shapes, `getDraftRootEntries` ordering and the block definitions.
  - Shape:
    - `formatVersion: 1`;
    - `source { system, label? }`;
    - `courses[]`: sourceId, title, description, overview?, slug?, tags?, isPublished?, isPrivate?, bannerImage?, `sections[]`, `lessons[]` with `blocks[]` (note, video, document, image, flashcards), `exercises[]` with questions;
    - `students[]`: `{ sourceId, email, name?, enrollments[{ courseSourceId }] }`;
    - `skipped[]`;
    - `MediaRef`: either `{ url, kind, sourceId?, sha256? }` or `{ archivePath, kind, sourceId?, sha256? }`. `archivePath` is allowed only in packages produced by our converters, never in posted JSON.
  - Cross-checks: references exist, no duplicate `sourceId` per kind, no duplicate student emails, media URLs are https, video links pass `isAllowedHref`, errors carry field paths (for example `courses[2].lessons[5].blocks[0].url`).
- **Done when:** unit tests have one failing example per rule and valid examples.

**1c. `feat(db): add migration queries`**
- **Tasks:** `packages/db/src/queries/migration/`. Every query takes `organizationId`.
- **Done when:** DB tests show cross-org lookups return nothing.

### Phase 2: `feat(jobs): add course-imports runner and worker`

- **Goal:** a queued run writes courses as drafts and stages students, correctly and re-runnably.
- **Tasks:**
  - Runner in `packages/core/src/services/migration/` (confirm the location).
  - Enqueue helper and payload in `packages/jobs`; worker `apps/jobs/src/workers/course-imports.ts`.
  - Steps, each checkpointed in `job_step` with domain `course-import`:
    - (a) media, as links only in this phase;
    - (b) each course in one transaction, using the Phase 0a services, with map rows in the same transaction, `createdVia: 'import'`, unpublished, and no webhooks;
    - (c) stage students: `staged` or `invalid` with a reason;
    - (d) report.
  - Map rules:
    - found and target exists → update, or skip if `contentHash` is unchanged;
    - found but target deleted → create, repoint, warn;
    - not found → create.
  - Run status:
    - **SUCCEEDED**: every course committed and every student staged; warnings allowed.
    - **PARTIAL**: at least one course failed or one student is invalid, and at least one course landed (also when retries run out after some courses committed).
    - **FAILED**: nothing landed.
    - **CANCELLED**: cancel requested; stop before the next step or course.
  - Warnings never change a status; failures do.
- **Done when** DB tests on a real database prove:
  - drafts land unpublished;
  - re-posting creates no duplicates;
  - editing one lesson updates only it;
  - a forced failure in course 2 leaves courses 1 and 3 committed and the run PARTIAL;
  - a crash after step (b) resumes without repeating it;
  - staged students create no `organizationmember` row and no seat;
  - each status is reachable;
  - no webhook fires during a run.

### Phase 3: `feat(api): add /migrations routes`

- **Goal:** the API for the JSON path, with analysis, idempotency and concurrency rules. The routes are under `/public-api/v1`; confirm naming against the route rules.
  - `POST /migrations` with an inline `package`:
    - `dryRun: true` returns the plan synchronously and writes nothing;
    - otherwise it queues the run and returns 202 `{migrationId, status: QUEUED}`;
    - takes `idempotencyKey` in the body or an `Idempotency-Key` header;
    - same key and same hash → the same run; same key and different hash → 409; an active run for the same org and system → 409.
  - `GET /migrations` (paginated), `GET /migrations/:migrationId` (status, plan, report, launch status), `GET /migrations/:migrationId/mappings` (paginated), `POST /migrations/:migrationId/cancel`.
  - Scopes `migration:read` and `migration:write` (Q10), not added to existing custom keys; then `public-api-scopes.ts`, `v1-mcp-usage.ts`, OpenAPI descriptions (at most 200 characters per route, 160 per field), and `pnpm --filter @cio/api route-guards:update`.
  - The plan contains: per course, how many objects will be created, updated or left unchanged; staged students and how many fit today's seat limit (a warning); warnings; skipped items.
- **Files:** `apps/api/src/routes/v1/migrations/*`, `apps/api/src/services/v1/migrations/*`, `apps/api/src/routes/v1/index.ts`, `apps/api/src/__tests__/migrations-*.db.test.ts`.
- **Done when:** tests cover each dry-run error class, prove the dry run writes nothing, and cover idempotency, concurrency and cross-org rejection; the manifest diff shows only the intended guards.
- **Then open the PR as a draft.**

### Phase 4: `feat(core): copy remote media through an SSRF-guarded fetcher`

- **Tasks:**
  - A new fetcher in `packages/core/src/services/assets/` that follows rule 9 and sniffs content types.
  - Store files through `createAssetFromUploadService`; video goes through `startMediaJob`.
  - YouTube and Vimeo become video links with no copy.
  - A failed copy keeps the original URL with a warning (decided, Q1).
- **Done when:**
  - Tests reject http, `127.0.0.1`, `10.x`, `169.254.169.254`, `::1`, a redirect to a private IP, a DNS name resolving to a private IP, an oversized body, and a wrong content type.
  - Unchanged media isn't downloaded again on a re-run.

### Phase 5: `feat(api): add migration launch`

- **Tasks:**
  - `POST /migrations/:migrationId/launch`, allowed when the run is SUCCEEDED, PARTIAL or CANCELLED.
  - Options:
    - `courseSourceIds`: default, all courses that landed;
    - `publish`: default true;
    - `sendEmail`: **default false** (Q4);
    - `sendWebhooks`: **default true** (Q6b).
  - A second job type on the same queue, with its own `job_step` checkpoints:
    1. Publish.
    2. Enroll staged students through the moved core enrollment service in chunks, with `checkStudentCapacity` per chunk inside the transaction and source `MIGRATION`.
    3. Write a map row per enrolled student.
  - Launch status:
    - **SUCCEEDED**: the chosen courses are published and all their staged students are enrolled.
    - **PARTIAL**: some students failed.
    - **FAILED**: nothing published and nobody enrolled.
  - Only one active launch per run.
- **Done when** tests prove:
  - no seat or invite exists before launch;
  - `sendEmail: false` sends no email;
  - `sendWebhooks: false` emits no webhook;
  - over-limit students become failed rows;
  - a second launch after adding seats enrolls only them;
  - concurrent launches return 409;
  - value-bearing regression tests reject a session member, an admin and a user from another org, and accept a correctly scoped key.

### Phase 6: `feat: analyze uploaded migration files`

- **Goal:** the shared upload and analysis path. It accepts a package `.json` file in this phase; the converters plug in next.
- **Tasks:**
  - `POST /migrations/uploads` reserves a presigned upload (modelled on the SCORM upload) for `.json`, `.mbz` or `.imscc`. The size limit comes from a new `UPLOAD_MAX_MIGRATION_MB` env var (default 500, like SCORM; Q16).
  - `POST /migrations` with `{ uploadId }` creates a run in **ANALYZING**. The worker:
    - downloads the file;
    - detects the format by content, not by extension;
    - runs the archive safety checks (rule 10), extending `checkZipEntries` with a total-uncompressed-size cap and adding the same checks for tar.gz;
    - for `.json`, validates it;
    - for archives, calls the converter;
    - stores the resulting package;
    - computes the plan and sets **ANALYZED**, or **FAILED** with errors.
  - `POST /migrations/:migrationId/start` moves an ANALYZED run to QUEUED.
  - Archive media (`archivePath`) is stored through the asset service during the run, with upload size limits.
  - Re-check the route names against the naming rules and propose alternatives if needed.
- **Done when** tests prove:
  - a large package file analyzes and runs;
  - the start route refuses a run that isn't ANALYZED;
  - zip and tar.gz bombs, path traversal, absolute paths, symlinks and over-limit archives are rejected before extraction;
  - an XML entity-expansion payload is rejected or bounded;
  - format detection ignores a misleading file extension.

### Phase 7: `feat(core): convert Common Cartridge exports`

- **Tasks:**
  - Converter in `packages/core/src/services/migration/converters/common-cartridge/` (confirm the location), for Common Cartridge 1.0–1.3:
    - manifest organizations → sections and lessons;
    - `webcontent` HTML → note blocks, with relative file references → `archivePath` media;
    - `imswl` web links → video items (YouTube/Vimeo) or links;
    - `imsqti` → exercises, for the question types we support;
    - discussions and LTI → `skipped`.
  - `sourceId` comes from manifest identifiers.
- **Done when:**
  - Fixtures from at least Canvas and one other CC producer convert and pass a dry run.
  - The skipped list matches what the fixture contains.
  - Re-uploading the same export creates no duplicates.

### Phase 8: `feat(core): convert Moodle backups`

- **Tasks:**
  - Converter for Moodle 2.x and later (`.mbz`, zip or tar.gz):
    - `moodle_backup.xml` and the section and activity folders;
    - activity types page, label, url, resource, book, folder, quiz (map the others to `skipped`);
    - the question bank;
    - `files.xml` hashed files → `archivePath` media;
    - `@@PLUGINFILE@@` rewriting.
  - `sourceId` comes from Moodle ids.
  - Moodle 1.9 is rejected with a clear error.
- **Done when:**
  - Fixtures from at least two Moodle versions (for example 3.x and 4.x) convert and pass a dry run.
  - A 1.9 file is rejected clearly.
  - Re-uploading creates no duplicates.

### Phase 9: `feat(mcp): add course migration tools`

- **Tasks:** in `packages/mcp/src/tools/migrations.ts`:
  - `start_course_migration` (inline package, `dryRun` supported);
  - `get_course_migration` (status, plan, report, mappings);
  - `start_analyzed_migration`;
  - `launch_course_migration` (its description tells the agent to confirm with the user first);
  - for stdio only, `upload_migration_file`, for a local `.json`, `.mbz` or `.imscc` (pattern: `upload_scorm_package`).
  - Descriptions: one sentence, plus at most one more.
- **Done when:** MCP tests pass, and the OAuth reachability finding is reported.

### Phase 10: `feat(dashboard): add migration screens`

- **Before coding, propose the screen flow in your phase report and wait for approval.** That covers where the entry point lives and each state. Follow `skills/classroomio-design/SKILL.md`. Check `prototypes/` for an existing design first.
- **Screens and states:**
  - **Choose a source:** upload a Moodle or Common Cartridge file, with short "how to export it" help per platform.
  - **Upload:** progress, then analysis progress.
  - **The plan:** counts per course, skipped items with reasons, warnings, staged students versus seats.
  - **Optional students CSV:** maps to `students[]`; its format is documented.
  - **Start the run.**
  - **Run progress, then the report.**
  - **Launch:** course selection, an emails toggle (off), a webhooks toggle (on, with the Zapier warning), and the seat summary.
  - **Launch report**, including failed students and "add seats and launch again".
- **Rules:**
  - Same endpoints as the API (parity).
  - Every new string translated in all 13 locale files under `apps/dashboard/src/lib/utils/translations/`, written by you, with every `{placeholder}` exactly as in English.
  - Plan gating per Q7 (default: the same plans as the public API).
- **Done when:**
  - You ran the app and clicked through every state, including errors and PARTIAL.
  - Keyboard use was checked.
  - Screenshots are posted in a PR comment.

### Phase 11: `docs: add migration guides`

- **Tasks:**
  - API guide and MCP guide; sidebar in `apps/docs/blume.config.ts`.
  - Platform guides (Moodle, Common Cartridge/Canvas, plus package-building guides for Teachable, Thinkific and LearnHouse), each with what that platform can't export. For example, Thinkific's API gives outlines only.
  - Help-center articles for the dashboard flow, with screenshots per `skills/add-docs-image/SKILL.md`.
  - Stress that the `sourceId` must stay stable, batches are recommended for JSON, polling should respect the rate limit, and `sendWebhooks: false` is there for quiet moves.
- **Done when:** the docs fact-check passes, and every sample in the docs passes a dry run in a test.

### Out of scope (do not start)

- Blackboard, Brightspace and Open edX converters; Moodle 1.9.
- A CLI.
- Importing students or progress from Moodle user data.
- Progress, grades, submissions and certificates.
- Deleting content on re-run.
- Auto-launch (Q15).
- Fetching Teachable or Thinkific data for the customer (they build packages with our guides).
- Any change to existing endpoints beyond Phase 0.

---

## 6. One PR, reviewed commit by commit

- **One PR** for everything: `feat/data-migration-v1`, based on `main`.
  - Each phase is a checkpoint with clearly named Conventional Commits, so the reviewer can go commit by commit.
  - Every commit leaves the build and tests green; run the `AGENTS.md` verification commands for what it touches.
- **Open it as a draft after Phase 3.** Push at every checkpoint after that.
- **One migration file.** Later phases edit it. Re-check its number and `when` against `main` before every push.
- **Rebasing:** if main moves, merge `main` into the branch rather than rebasing in the middle of review. **Never force-push** over commits reviewers have seen.
- **The 135-file limit is a repo rule, not a preference.** Count with `git diff --name-only origin/main...HEAD | wc -l` at every checkpoint, and include the count and a forecast for the remaining phases in every phase report.
  - If the next phase would take the PR past 135, **stop before starting it** and tell me.
  - The options I'll choose from are: trimming the phase (fewer fixtures, combined files); a TL-approved exception; or moving the dashboard, help-center and docs phases into a PR stacked on this one, the split `AGENTS.md` describes.
  - Do not decide this yourself.
- **Keep a commit map at the top of the PR description:** phase → commits → what each covers → which ones need the closest review. Phases 0a, 0b, 1a, 2, 5, 6 and 8 always need the closest review.

---

## 7. The pause after every phase

After each phase, stop, push, and send me a **phase report**:

1. **What shipped:** commits (hash and title), files, the migration name if touched.
2. **Acceptance criteria and threats covered**, each with the **name of the test** that proves it.
3. **Changes from this brief, and choices you made yourself**, so I can veto them.
4. **Open questions and risks** found along the way.
5. **How to verify locally:** exact commands (migrate, seed, run the tests, an example `curl` or a fixture upload).
6. **CI status, the PR link, and the file count and forecast.**

Then wait for my go-ahead.

---

## 8. Testing standards

- **Use a real database** for transactions, rollbacks, unique indexes, locks (`checkStudentCapacity`) and concurrency. A fake transaction can hide a real regression.
- **Prove each test can fail.** Break the code on purpose, or run the test against the old code. For Phase 0 refactors, write characterization tests first and show they pass on both the old and the new code.
- **Tests run on a fresh database, in any order**, using the shared seed helpers.
- **Security and isolation tests fail loudly, never skip**, when the environment is wrong. Cover cross-org access, SSRF, archive safety, XML entities and seat enforcement.
- **Test the seat limit on a cloud-mode configuration.**
- **Converter tests use real exports** from the platforms, not hand-written imitations. Keep them few and small (they count toward the file limit), and record their origin.
- **When CI fails:**
  - get the logs;
  - find the root cause and reproduce it locally;
  - fix the cause.

  No skipped tests, retries, loosened assertions or bigger timeouts.
- **For the dashboard:** run the app, click through every state, compare with the approved flow, check keyboard use, and post screenshots in a PR comment.

---

## 9. Repo and team rules

- **Follow `AGENTS.md`:**
  - naming;
  - commit format, with no agent attribution;
  - verification commands;
  - the docs fact-check before commits;
  - migration rules;
  - dashboard/API/MCP parity.
- **Translations:** write all 13 locales yourself, without an external translation API key, and keep every placeholder exactly as in English.
- **Before editing the PR description, fetch the live one first.** Never remove bot-generated sections.
- **Out-of-scope problems** (bugs that already existed, unrelated gaps): don't fix them here. Open a GitHub issue and link it in your phase report.
- **If the machine is low on memory or unstable,** commit and push often, and let CI confirm full builds.

---

## 10. Decisions and open questions

### Decided (13 December 2026). Build these as stated.

| # | Decision | Applies in |
| --- | --- | --- |
| Q1 | Remote media is copied into our storage. If a copy fails, the lesson keeps the original URL and the report gets a warning. | Phase 4 |
| Q3/Q8 | v1 accepts inline JSON, uploaded package files, and uploaded **Moodle (2.x+)** and **Common Cartridge (1.0–1.3)** exports, converted in the worker. | Phases 6–8 |
| Q4 | Launch `sendEmail` defaults to **false**. | Phase 5 |
| Q5 | New `MIGRATION` value in `COURSE_ENROLLMENT_SOURCE`, used by launch. `IMPORT` stays for the legacy backfill. | Phases 1a, 5 |
| Q6 | A run emits **no webhooks** for imported content. | Phases 0a, 2 |
| Q6b | Launch emits its usual webhooks by default; `sendWebhooks: false` silences them. | Phase 5 |
| Q10 | New scopes `migration:read` / `migration:write`; launch also needs `course:member:write`; not added to existing custom keys. Report whether OAuth-connected MCP can use them. | Phase 3 |
| Q11 | Fix `PUT /structure` in Phase 0c. | Phase 0 |
| Q15 | No auto-launch in v1. | n/a |
| PR | One PR, phased commits, within 135 files (section 6). | All |

### Still open. Build on the safe assumption, list it under "⚠️ Unconfirmed assumptions" in the PR, and keep it in "Questions for the TL".

| # | Question | Safe assumption | Needed by |
| --- | --- | --- | --- |
| Q7 | Which plans get migration in the dashboard? | The same plans as the public API (EARLY_ADOPTER, ENTERPRISE), behind one check that is easy to change. | Phase 10 |
| Q16 | Upload size limit for migration files | `UPLOAD_MAX_MIGRATION_MB`, default 500. Larger files fail with a clear message suggesting the customer split the course export. | Phase 6 |
| Q-slug | Course slug collision | Add a suffix and a report warning. | Phase 2 |
| Q-retention | How long to keep uploads and packages | Keep them with the run; no cleanup job in v1. | Phase 1a |
| Q-csv | The students CSV format for the dashboard | `email,name,course` columns, one row per enrollment, where `course` is the source course id or title as shown in the plan. Propose it in the Phase 10 flow. | Phase 10 |
| Q13 | Self-hosted: no seat check, and media copy needs outbound network | Document both; no extra limits in v1. | Phase 11 |

Every open item stays listed in the PR until I mark it approved.

---

## 11. Addressing review comments

When I ask you to address PR comments:

1. Collect all of them, from bots and humans, skipping resolved ones.
2. Send me a table **before changing anything**: comment → **Fix / Decline (why) / Ask me**. Wait for my OK.
3. Then:
   - fix with new commits and re-run the checks;
   - reply to each comment with the commit hash or the reason;
   - resolve the threads you fixed;
   - leave human reviewers' threads for them to resolve.

---

## 12. When to stop and ask instead of guessing

Stop and ask me when:

- the code contradicts this brief;
- a change would weaken any rule in section 3, even temporarily or only in tests;
- you'd need a new writer of enrollment state, seats, plans or API-key scopes beyond what this brief names;
- the savepoint behaviour isn't what Phase 0a assumes, or a core service can't take a `dbClient` without changing behaviour for existing callers;
- the run can't avoid webhooks without changing other callers;
- hosted MCP over OAuth can't reach the migration routes with any scope design;
- the next phase would take the PR past 135 files;
- a converter would have to execute, fetch or follow anything from inside an archive, or the XML parser can't be made safe against entity expansion;
- LearnHouse's licence doesn't allow porting what you'd want to port;
- analysis or a run of the sample fixtures takes more than about 30 seconds, or a run holds the org lock longer than one enrollment chunk;
- you're unsure whether data is sensitive (student emails in logs, stored uploads). Default to not logging it;
- an open question in section 10 blocks you and its safe assumption doesn't fit what the code shows.

When unsure between two options, pick the **safer** one (no emails, no seats, no publish, no delete, no fetch, reject the archive), say so in the phase report, and carry on.