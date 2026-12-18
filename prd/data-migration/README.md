# Data migration into ClassroomIO: verified plan

Status: research and proposal. No code has been written. Nothing here is decided until the team signs off on section 6.

Goal: let customers move courses, media and students from another platform into ClassroomIO through:

1. the public API (Phase 1),
2. MCP (Phase 1),
3. a dashboard file import (later),
4. a CLI (later).

LearnHouse is the reference design. We are not copying it.

**How to read the citations.**

- `path:L10-L20` is a file in this repo on `main` at `fe714f001`.
- `[L-…]` and `[G-…]` are LearnHouse sources, listed with their full URLs below.
- `[T-…]` and `[TH-…]` are Teachable and Thinkific sources.
- Anything not checked against a primary source is marked **UNVERIFIED**.

## Sources

### LearnHouse docs (release v1.4.5, pages say "Last edited Dec 11, 2026"; read 2026-12-12)

| Key | URL |
| --- | --- |
| L-MIG | https://docs.learnhouse.app/developers/migration |
| L-LMS | https://docs.learnhouse.app/developers/migration/from-another-lms |
| L-PROG | https://docs.learnhouse.app/developers/migration/programmatic |
| L-ACT | https://docs.learnhouse.app/developers/migration/activity-types |
| L-AI | https://docs.learnhouse.app/developers/migration/assisted |
| L-AUTH | https://docs.learnhouse.app/developers/api/authentication |
| L-IE | https://docs.learnhouse.app/platform/courses/import-export |
| L-ASSIGN | https://docs.learnhouse.app/developers/api/headless-assignments |
| L-REL | https://docs.learnhouse.app/releases |

### LearnHouse source

All files are in GitHub `learnhouse/learnhouse` on branch `dev`, at commit `0cc67d8c6905f1d5660a409d865ac8f89e669e30`. Every URL below starts with `https://github.com/learnhouse/learnhouse/blob/0cc67d8c6905f1d5660a409d865ac8f89e669e30/apps/api/src/`.

| Key | File |
| --- | --- |
| G-LMSSVC | `services/courses/transfer/lms_import_service.py` |
| G-IMPORT | `services/courses/transfer/import_service.py` |
| G-IR | `services/courses/lms_import/ir.py` |
| G-CLI | `services/courses/lms_import/cli.py` |
| G-PKG | `services/courses/lms_import/package.py` |
| G-TIPTAP | `services/courses/lms_import/html_to_tiptap.py` |
| G-ARCH | `services/courses/lms_import/archive.py` |
| G-CC | `services/courses/lms_import/sources/common_cartridge.py` |
| G-MOODLE | `services/courses/lms_import/sources/moodle.py` |
| G-MCP | `services/mcp/server.py` |
| G-AITOOL | `services/ai/tools/course_import.py` |
| G-AIROUTE | `routers/courses/migration.py` |
| G-AISVC | `services/courses/migration/migration_service.py` |

### Teachable and Thinkific

| Key | Source |
| --- | --- |
| T-IDX | https://docs.teachable.com/v2.0/llms.txt (the endpoint index) |
| T-COURSE | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id |
| T-SEC | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id-sections |
| T-LEC | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id-lectures-lecture-id |
| T-ATT | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id-lectures-lecture-id-attachments |
| T-ATTC | https://docs.teachable.com/v2.0/reference/post_v2-products-courses-course-id-lectures-lecture-id-attachments |
| T-QUIZ | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id-lectures-lecture-id-quizzes-quiz-id (marked Beta) |
| T-ENR | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id-enrollments |
| T-PROG | https://docs.teachable.com/v2.0/reference/get_v2-products-courses-course-id-users-user-id-progress |
| T-USER | https://docs.teachable.com/v2.0/reference/get_v2-users-user-id |
| TH-SPEC | https://developers.thinkific.com/openapi/thinkific-admin-api-v1.yaml (the OpenAPI spec behind https://developers.thinkific.com/api/api-documentation) |

---

## 1. Verified facts

### 1a. LearnHouse

| # | Claim | Source |
| --- | --- | --- |
| LH1 | There are four migration paths: import from another LMS (dashboard, CLI or API); programmatic API scripts; AI-assisted migration from a folder of media; and LearnHouse's own package import/export. | L-MIG, L-IE |
| LH2 | Supported source formats are Moodle 1.9–5.2 `.mbz`, Canvas `.imscc`, Blackboard Learn Original/Ultra `.zip`, D2L Brightspace `.zip`, Open edX `.tar.gz`, and any IMS Common Cartridge 1.0–1.3. The format is detected automatically. | L-LMS; parsers in `sources/` (G-CC, G-MOODLE) |
| LH3 | The LMS import is asynchronous and takes three calls:<br>1. `POST /api/v1/courses/import/lms/analyze?org_id&source&quiz_mode` with multipart field `package`, which returns `{temp_id, status:"processing"}`.<br>2. Poll `GET …/analyze/{temp_id}` until it is `ready` or `failed`; the response carries `courses` and `report{counts, warnings, skipped}`.<br>3. `POST /api/v1/courses/import?org_id` with `{temp_id, course_uuids, set_private, set_unpublished}`. | L-LMS; G-LMSSVC, G-IMPORT |
| LH4 | The upload limit is 4 GB by default (env `LEARNHOUSE_LMS_IMPORT_MAX_MB`). `Content-Length` is required: a missing header returns 411 and an oversized one 413. | G-LMSSVC L57, L275-L279 |
| LH5 | Each API process runs at most 2 conversions, queues at most 8, and allows 2 per user. Beyond that it returns 429. | G-LMSSVC L62-L64, L297-L299 |
| LH6 | Conversions send a heartbeat; stale conversions are reported failed. Temp packages are removed after 24 h. The upload and the import must reach the same API instance. | G-LMSSVC L73, L200-L218; L-LMS |
| LH7 | The CLI `learnhouse-lms-import` has three commands: `inspect`, `convert` and `push`. `push` calls the same three API calls as LH3. | G-CLI; L-LMS |
| LH8 | An intermediate model sits between the source and LearnHouse. It has Course, Section, Page (made of parts), VideoItem, DocumentItem, Assessment, AssignmentItem, ScormItem and UnsupportedItem. Every object has an `id` and a `visible` flag, and the Course carries `warnings` and `skipped`. | G-IR (Course at the end of the file, Question L119-L153, Page L252, Assessment L282-L296) |
| LH9 | Every import mints a new `course_{uuid4}`. There is no source-id mapping, so importing the same export twice creates duplicate courses. | G-IMPORT L638 |
| LH10 | A converted package can be imported only once. It is claimed with `os.rename`, and a second claim returns 409. | G-IMPORT L587-L597 |
| LH11 | Each course is written in its own savepoint and rolled back on failure. The course limit is checked per course, and usage is counted after commit. | G-IMPORT L635-L686 |
| LH12 | Remote images in HTML are kept as remote URLs; the bytes are not downloaded. | G-TIPTAP L550, L580; G-PKG L824 |
| LH13 | Not migrated: students, enrollments, grades, submissions, forums (their text becomes a page), LTI, H5P, some question types, release and completion rules, rubrics, time limits, shuffling. Random question draws import the whole pool. | L-LMS; G-MOODLE L74-L97 |
| LH14 | The CC reader maps `webcontent`/`associatedcontent` to pages or files, `imswl` to links (YouTube and Vimeo become video), `imsdt` to a page, and `imsqti` to quizzes. `imsbasiclti` is reported as unsupported. | G-CC L12-L18, L130-L150 |
| LH15 | The programmatic path is a series of calls: `POST /courses/`, `/chapters/`, `/activities/`, typed upload endpoints, and assignments in three steps. Typed uploads force `published:false`, and `PUT /chapters/course/{uuid}/order` replaces the whole order. | L-PROG, L-ACT, L-ASSIGN |
| LH16 | AI-assisted migration needs a JWT; API tokens get 403. It accepts only media files, is limited to 5 GB per file and 20 GB in total, and creates the course in one transaction, private and unpublished. | L-AI; G-AIROUTE, G-AISVC |
| LH17 | The MCP server exposes `import_content` and `import_outline`: Markdown, HTML or a URL become pages, and an outline becomes a course spec. | G-MCP; G-AITOOL |
| LH18 | API tokens start with `lh_`, are bound to one org, need the Pro plan on cloud, and are capped by the creator's role. | L-AUTH |

### 1b. ClassroomIO

| # | Claim | Source |
| --- | --- | --- |
| C1 | No migration or import job exists. The queue name `course-imports` is declared with defaults (3 attempts, 30 s exponential backoff), but there is no job name, payload, producer or worker for it. | `packages/jobs/src/queues/names.ts`; `packages/jobs/src/queues/defaults.ts:L58-L63`; `apps/jobs/src/workers/` (no course-import worker) |
| C2 | The import draft model is a JSON payload of course, sections, lessons, lessonLanguages, exercises and activities (by existing id only), keyed by `externalId`. | `packages/utils/src/validation/course-import/course-import.ts:L29-L178`, `L181-L423` |
| C3 | Publishing a draft only matches `externalId` against existing row ids in the target course. Any other string, such as a Teachable id, creates a new row on every run. | `apps/api/src/services/course-import/course-import.ts:L876`, `L1091`, `L1267` |
| C4 | Draft publish runs without a database transaction, so a failure halfway leaves partial writes. | `apps/api/src/services/course-import/course-import.ts` (no `db.transaction` in the file) |
| C5 | A replay of `createCourseImportDraftService` with the same idempotencyKey returns the stored draft and ignores the new payload. `PUT /courses/:courseId/structure` then publishes that stored draft again. | `apps/api/src/services/course-import/course-import.ts:L672-L708`; `apps/api/src/services/v1/courses/course.ts:L254-L303` |
| C6 | `PUT /courses/:courseId/structure` is the only bulk write in the public API, and only `public_api:*` keys may call it (its scope maps to null). | `apps/api/src/routes/v1/courses/course.ts:L368-L404`; `apps/api/src/middlewares/public-api-scopes.ts:L114-L116` |
| C7 | MCP course-draft tools and the org draft routes were removed in #1556 (2026-11-13). MCP now edits courses directly. | `git show 8bcdc4956` (deleted `packages/mcp/src/tools/course-drafts.ts`, `apps/api/src/routes/organization/course-import.ts`) |
| C8 | No table stores a cross-platform external id. The `sourceId` columns on section, lesson, exercise and block are self-references used for template sync. | `packages/db/src/schema.ts:L536-L558`, `L1288-L1400`, `L1535`, `L2423-L2465` |
| C9 | `job_step` is a generic checkpoint ledger with fields (domain, runId, stepKey, status, inputHash, result), unique on (domain, runId, stepKey). Its comment names a `course-import` domain. Today only media processors use it. | `packages/db/src/schema.ts:L5136-L5173`; `apps/jobs/src/processors/media/` |
| C10 | `media_job` cannot track an import run because `assetId` is NOT NULL. | `packages/db/src/schema.ts:L5084-L5130` |
| C11 | `created_via` already has the value `import`, and `COURSE_ENROLLMENT_SOURCE` already has `IMPORT`. Today `IMPORT` is used only by the legacy grant backfill. | `packages/utils/src/constants/created-via.ts:L1`; `packages/db/src/schema.ts:L4628-L4637`; `packages/db/src/queries/learning-path/enrollment-grant.ts:L370-L390` |
| C12 | Lesson content now lives in `block` + `block_placement` + `block_locale`. `lesson_language` reads and writes the lesson's primary note block. | `packages/db/src/schema.ts:L2423-L2532`; `packages/db/src/queries/lesson/language.ts:L180-L213` |
| C13 | Block types are chart, document, flashcards, html, image, multiple-choice, note, process, slides, tabs and video. | `packages/utils/src/validation/block/definitions/` |
| C14 | Lesson HTML is sanitized with DOMPurify. `iframe`, `embed`, `object`, `script`, `form` and `math` are stripped, and remote `<img>` URLs are kept as hotlinks. | `packages/utils/src/functions/sanitize.ts:L1-L53`; `packages/core/src/utils/sanitize-html.ts` |
| C15 | Video items accept youtube, vimeo, generic, upload and google_drive. A link must pass `isAllowedHref`. | `packages/utils/src/validation/lesson/lesson.ts:L13-L36` |
| C16 | 16 question types exist, and all are allowed in drafts. | `packages/question-types/src/question-type-registry.ts`; `packages/utils/src/validation/exercise/exercise.ts:L13-L32` |
| C17 | Media enters only by presigned client upload: `POST /assets` (video), `/assets/documents` and `/assets/images`. No server path copies a remote URL into storage. | `apps/api/src/routes/v1/media/assets.ts`; `apps/api/src/routes/v1/media/images.ts`; searched for `fromUrl\|remoteUrl\|ingest\|await fetch(` |
| C18 | Upload limits: video 1024 MB, document 5 MB, image 5 MB, SCORM 500 MB. All can be overridden with the `UPLOAD_MAX_*_MB` env vars. | `packages/utils/src/config/upload-limits.ts:L48-L74` |
| C19 | The only server-side URL fetch is the agent's text fetcher. It runs through a reader service and blocks private hostnames and IPs. | `packages/core/src/services/agent/fetch-url.ts:L33-L60` |
| C20 | Course enrollment takes `{email, name, sendEmail (default true), activate (default false)}`. Bulk audience create and assign also take `sendEmail`, so emails can be turned off per call. | `packages/utils/src/validation/public-api/course-enrollment.ts:L3-L25`; `packages/utils/src/validation/public-api/audience.ts:L31-L48`, `L109-L126` |
| C21 | Seats: going over the limit returns `over_seat_limit` per row, or 403 `UPGRADE_REQUIRED` on single enrollment. `checkStudentCapacity` locks the org and is skipped on self-hosted instances. | `apps/api/src/services/v1/courses/enrollments.ts:L115-L306`; `packages/core/src/services/organization/student-capacity.ts:L32-L70` |
| C22 | The plans limit only students (BASIC 20, EARLY_ADOPTER 10000, ENTERPRISE unlimited) and templates. There is no course-count or storage limit. | `packages/utils/src/plans/limits.ts:L7-L21`; `packages/utils/src/plans/constants.ts:L71-L91` |
| C23 | The public API works on cloud only for EARLY_ADOPTER and ENTERPRISE, and on self-host only for ENTERPRISE. A key acts as its creator, who must still be an org admin. | `packages/utils/src/plans/public-api.ts:L3-L13`; `apps/api/src/services/organization/automation-key.ts:L215-L236`; `apps/api/src/middlewares/automation-key.ts:L11-L40` |
| C24 | Middleware order on v1 is: failed-auth limiter, then key/OAuth auth, then scopes, then a rate limiter (100 per minute per key), then MCP usage. | `apps/api/src/routes/v1/index.ts:L30-L50`; `apps/api/src/constants/rate-limiter.ts` |
| C25 | There is already a pattern for async bulk work: large learning-path bulk adds are queued and polled at `GET /learning-paths/:pathId/bulk-enrollment/:jobId`. | `apps/api/src/routes/v1/learning-paths/members.ts:L97`, `L135-L166` |
| C26 | Hosted MCP has no local-file tools. Stdio MCP adds `upload_video`, `upload_document` and `upload_scorm_package`. | `apps/api/src/services/mcp/mcp.ts:L73`; `packages/mcp/src/index.ts:L10`; `packages/mcp/src/server.ts:L36-L100` |
| C27 | Repo rules that constrain this work:<br>• One migration file per PR, and its `when` must be greater than the latest on main (today 0066, `when` 1796918399364).<br>• At most 135 files per PR, with a stack's server side in the lowest PR.<br>• The route-guard manifest is updated with `pnpm --filter @cio/api route-guards:update`.<br>• Value-bearing endpoint rules 1–9 apply.<br>• Dashboard/API/MCP parity, including the `v1-mcp-usage.ts` mapping. | `AGENTS.md:L13-L27`, `L55-L62`, `L95-L124`, `L162-L171`; `packages/db/src/migrations/meta/_journal.json` (last entry) |
| C28 | Route naming rules: actions use `POST /resource/:id/action`, nesting stops at three levels, nouns are plural and params camelCase. | `apps/api/ROUTE_NAMING_BEST_PRACTICES.md:L137-L162`, `L487-L497`, `L515-L530` |
| C29 | The course-import PRD planned Teachable, Thinkific, CSV and SCORM connectors with `course_import_job`/`course_import_log` tables. None of it was built. | `prd/course-import/implementation-plan.md:L1-L239`; grep finds no such tables or routes |

### 1c. Teachable and Thinkific (APIs only; we have not run either)

| # | Claim | Source |
| --- | --- | --- |
| TT1 | Teachable API v2 objects:<br>• Course: `id, name, description, is_published, is_listed, image_url`.<br>• Sections: `id, name, position`.<br>• Lectures: `id, section.id, name, description, position, is_published, free_preview`.<br>Auth is an `apiKey` header. | T-COURSE, T-SEC, T-LEC, T-ATTC |
| TT2 | A Teachable lecture's content is a list of attachments with `kind` (text, embed, code_embed, code_display, open_response_question, image, video, audio, pdf_embed, file) and `url, text, name, position, file_size, content_type, alt_text`. | T-ATT, T-ATTC |
| TT3 | Teachable quizzes are Beta. Question types are `single, multiple, fill_blank, matching`, with `answers[]` and `correct_answer_id[]`. | T-QUIZ |
| TT4 | Teachable has student data: enrollments `status (active/completed/expired/disabled), enrolled_at, expires_at, progress.percent_complete`; per-lecture completion; and certificate `serial_number`. Users have an `email` and `name`. | T-ENR, T-PROG, T-USER |
| TT5 | Thinkific Admin API v1 objects:<br>• Course: `id, name, slug, subtitle, description, banner_image_url, course_card_image_url, chapter_ids`.<br>• Chapter: `id, name, position, description, content_ids`.<br>• Content: `id, name, position, chapter_id, contentable_type, free, take_url`.<br>Auth is `X-Auth-API-Key` + `X-Auth-Subdomain`, or OAuth bearer. | TH-SPEC (`CourseResponse`, `ChapterResponse`, `ContentResponse`, `securitySchemes`) |
| TT6 | Thinkific `ContentResponse` has no body, video URL or question fields. **The Admin API cannot export lesson bodies or quiz questions**, only the outline. | TH-SPEC (`ContentResponse`; no body/question fields in the spec) |
| TT7 | Thinkific enrollments carry `user_email, user_name, course_id, percentage_completed, completed, completed_at, started_at, activated_at, expiry_date`. | TH-SPEC (`EnrollmentResponse`) |

---

## 2. LearnHouse vs ClassroomIO today

| Capability | LearnHouse | ClassroomIO today |
| --- | --- | --- |
| Import another LMS export file | Yes, six format families (LH2) | No (C1) |
| Async job with status polling | Yes, in-process thread on one instance (LH3, LH6) | Not for imports. A BullMQ queue name exists (C1); learning-path bulk add shows the polling pattern (C25) |
| Upload size | 4 GB (LH4) | Video 1 GB, document and image 5 MB (C18) |
| Import report (counts, warnings, skipped) | Yes (LH3, LH8) | Drafts carry `warnings` (C2); no report object |
| Re-run without duplicates | No; every import is a new course (LH9) | No; external ids are not stored (C3, C8) |
| All-or-nothing per course | Yes, savepoint per course (LH11) | No, publish has no transaction (C4) |
| Bulk structure write by API | No; one call per object (LH15) | Yes, `PUT /courses/:courseId/structure`, but only for an existing course and only with `public_api:*` keys (C6) |
| Programmatic create, one object at a time | Yes (LH15) | Yes: v1 courses, sections, lessons, blocks, exercises and questions |
| Remote media copied into storage | No; remote images stay hotlinked (LH12) | No; hotlinked too (C14, C17) |
| Video and audio conversion | ffmpeg on import (L-LMS) | HLS pipeline on uploaded video (C17) |
| MCP import tools | `import_content` and `import_outline` (LH17) | None; drafts removed (C7) |
| CLI | Yes (LH7) | No |
| Students and enrollments | Not migrated (LH13) | Enrollment and audience APIs exist with `sendEmail:false` (C20), but there is no bulk import tied to a migration |
| Progress, grades, certificates | Not migrated (LH13) | No API to write them |
| Teachable / Thinkific | Not supported (L-LMS lists neither) | Planned in an unbuilt PRD (C29) |
| Plan gate | Course create right; API tokens need Pro on cloud (LH18) | Public API on EARLY_ADOPTER/ENTERPRISE (C23) |

Where we can do better than LearnHouse:

- Re-runs that update instead of duplicating.
- A queue-backed job that works across API instances.
- Student import with emails off.

---

## 3. Field mapping

Legend:

- ✅ maps directly
- ⚠️ maps with loss or conversion
- ❌ gap: no target today
- **UNV**: the source field is not verified from a primary source

Target table and column names come from `packages/db/src/schema.ts` (C8, C12) and the draft schema (C2).

### 3a. Course

| ClassroomIO target | LearnHouse IR (G-IR) | Common Cartridge (G-CC) | Moodle `.mbz` (G-MOODLE) | Teachable (TT1) | Thinkific (TT5) |
| --- | --- | --- | --- | --- | --- |
| `course.title` ✅ | `Course.title` | manifest organization title | course `fullname` **UNV** (field name not read in G-MOODLE) | `name` | `name` |
| `course.description` ✅ (plain text) | `Course.summary` (rich text) ⚠️ HTML must become text | manifest metadata description **UNV** | course `summary` **UNV** | `description` | `subtitle` or `description` ⚠️ |
| `course.overview` | — | — | — | — | `description` (HTML) ⚠️ sanitize |
| `course.bannerImage` / `course.logo` ⚠️ the image has to be copied (gap G3) | `Course.thumbnail` (Asset) | — | course image file **UNV** | `image_url` | `banner_image_url`, `course_card_image_url` |
| `course.slug` | — | — | `shortname` **UNV** | — | `slug` ✅ |
| `course.isPublished` | — | — | visible flag **UNV** | `is_published` ✅ | **UNV** (not in `CourseResponse`) |
| `course.isPrivate` | — | — | — | `is_listed` ⚠️ (inverse) | — |
| `course.createdVia = 'import'` ✅ (C11) | — | — | — | — | — |
| tags (`assignCourseTagsByName`) | `Course.tags` ✅ | — | course tags **UNV** | — | — |
| source id → new map table ❌ (G1) | `Course.id` | manifest identifier | backup course id | `id` | `id` |

### 3b. Section, lesson and content

| ClassroomIO target | LearnHouse IR | Common Cartridge | Moodle | Teachable | Thinkific |
| --- | --- | --- | --- | --- | --- |
| `course_section` (title, order) ✅ | `Section.title`, order | organization `<item>` that has children | `sections/section_<id>/section.xml` | section `name, position` | chapter `name, position` |
| `lesson` (title, order, sectionId) ✅ | `Page`, `VideoItem`, `DocumentItem` | leaf `<item>` with `identifierref` (G-CC L200-L300) | activity `page`, `resource`, `url`, `book`, `label`, `folder`, `lesson` (G-MOODLE L2146-L2211) | lecture `name, position, section.id` | content `name, position, chapter_id` |
| `lesson.isUnlocked` ⚠️ | `visible` | `visible` attribute | module visible | `is_published` | — |
| `lesson.public` (free preview) | — | — | — | `free_preview` ✅ | `free` ✅ |
| note block HTML (`block_locale`) ⚠️ sanitized (C14) | `HtmlPart`, `HeadingPart`, `CodePart` | `webcontent` HTML | page `content` with `@@PLUGINFILE@@` refs that must be rewritten | attachment `kind=text` (`text`) | ❌ no body in API (TT6) |
| video block / `ZLessonVideoItem` ✅ for YouTube/Vimeo/generic; ⚠️ uploads need copying | `MediaPart(video)`, `VideoItem.url/asset` | `imswl` YouTube/Vimeo link (LH14) | `url` module, or video files | attachment `kind=video` (`url`) | ❌ (TT6) |
| document block ⚠️ copy (G3); PDF and office files only (C18) | `DocumentItem`, `FilePart` | `webcontent` file | `resource` file | `pdf_embed`, `file` | `Pdf`, `Download` types: no file URL in the API ❌ |
| image block ⚠️ copy or hotlink | `MediaPart(image)` | image in HTML | image in HTML | `kind=image` | — |
| embed / iframe ❌ stripped by the sanitizer (C14); no embed block | `EmbedPart` | LTI ❌ | `lti` ❌ (G-MOODLE L80) | `embed`, `code_embed` | `Iframe` ❌ |
| audio ❌ no audio block (C13) | `MediaPart(audio)` | file | file | `kind=audio` | `Audio` ❌ |
| flashcards block ✅ | `FlashcardsPart` | — | `glossary` (needs user data) | — | — |
| math ⚠️ the sanitizer forbids `math` but keeps `data-latex` (C14) | `MathPart` | MathML in HTML ⚠️ | TeX filter ⚠️ | — | — |
| `course_activity` (SCORM) ⚠️ through the existing SCORM package flow, not inline | `ScormItem` | — | `scorm` | — | — |
| ❌ skipped, recorded in the report | `UnsupportedItem` | `imsdt` (discussion) | forum, chat, H5P… (G-MOODLE L74-L89) | `open_response_question` → exercise TEXTAREA ⚠️ | `Survey`, `Disqus`, `LiveLesson`, `BrilliumExam` |

### 3c. Exercises and questions

| ClassroomIO target | LearnHouse IR | Common Cartridge | Moodle | Teachable | Thinkific |
| --- | --- | --- | --- | --- | --- |
| `exercise` (title, description, dueBy) ✅ | `Assessment.title/intro/due_date` | `imsqti` assessment | `quiz` | quiz on lecture (Beta, TT3) | `Quiz` type: ❌ no questions in API (TT6) |
| `exercise` pass mark (`passThreshold`) ✅ | `pass_percent` | QTI cutvalue **UNV** | grade to pass **UNV** | `graded` ⚠️ | — |
| time limit, shuffle, attempts ❌ no field | `time_limit_minutes`, `shuffle`, `max_attempts` | ❌ | ❌ | — | — |
| question RADIO / CHECKBOX ✅ | `multichoice` (+ `multiple`) | QTI choice | `multichoice` (G-MOODLE L832, L975) | `single` / `multiple` | — |
| TRUE_FALSE ✅ | `truefalse` | QTI | `truefalse` | — | — |
| SHORT_ANSWER ✅; regex/wildcard ⚠️ | `shortanswer` | QTI fib | `shortanswer` | — | — |
| NUMERIC ⚠️ tolerance and units **UNV** in our settings | `numerical` | QTI | `numerical` | — | — |
| TEXTAREA ✅ | `essay` | QTI essay | `essay` | `open_response_question` | — |
| MATCHING ✅ | `matching` | QTI | `match` (G-MOODLE L893) | `matching` | — |
| ORDERING ✅ | `ordering` | — | ordering plugin | — | — |
| FILL_BLANK / WORD_BANK ⚠️ | `cloze` (`Blank`) | QTI fib | `multianswer`, `gapselect`, `ddwtos` | `fill_blank` | — |
| FILE_UPLOAD ✅ | `file_upload` | — | essay with attachments | `upload_enabled` ⚠️ | — |
| ❌ code questions | `code` (`CodeSpec`) | — | — | — | — |
| ❌ skipped | `unsupported` | — | ddimageortext, stack, formulas… (G-MOODLE L91-L97) | — | — |
| option `isCorrect` ✅, feedback ⚠️ **UNV** whether our option settings hold per-answer feedback | `Choice.correct/feedback` | — | answer fraction > 0 | `correct_answer_id[]`, `feedback.correct/incorrect` | — |

### 3d. Students (Phase 1 scope to be decided, see section 6)

| ClassroomIO target | LearnHouse | Common Cartridge | Moodle | Teachable | Thinkific |
| --- | --- | --- | --- | --- | --- |
| profile + `organizationmember` (by email) ✅ through the audience/enrollment services (C20) | ❌ not migrated (LH13) | ❌ no users in CC **UNV** | only in backups made with user data **UNV** | user `email, name` (TT4) | user `email, first_name, last_name` (TH-SPEC `UserResponse`) |
| `groupmember` + `course_enrollment_grant` ✅ (source: open question Q5) | ❌ | ❌ | **UNV** | enrollment `status, enrolled_at, expires_at` | enrollment `course_id, activated_at, expiry_date` |
| enrollment expiry ❌ no column found | — | — | — | `expires_at` | `expiry_date` |
| lesson completion / progress ❌ no write API | — | — | **UNV** | per-lecture `is_completed, completed_at` (T-PROG) | `percentage_completed`, `completed_at` |
| grades / submissions ❌ | — | — | **UNV** | quiz responses (Beta, T-IDX) | — |
| certificates ❌ no import of a historical serial | — | — | — | certificate `serial_number, issued_at` | — |

---

## 4. Phase 1 gaps (public API + MCP)

| # | Gap | Evidence | Files it touches |
| --- | --- | --- | --- |
| G1 | No place to store "source object X became our row Y", so re-runs duplicate. | C3, C8 | `packages/db/src/schema.ts`; one new migration `packages/db/src/migrations/0067_*.sql` + `meta/_journal.json` + snapshot; new queries under `packages/db/src/queries/migration/` |
| G2 | No import job: no run record, status, report or worker. | C1, C10 | `packages/jobs/src/queues/names.ts` (queue already there), new `packages/jobs/src/enqueue/*`, `packages/jobs/src/payloads/*`, new `apps/jobs/src/workers/course-imports.ts`, a new core runner under `packages/core/src/services/` |
| G3 | No server-side copy of remote media into our storage. | C17, C19 | new fetcher in `packages/core/src/services/assets/` (SSRF guard modelled on `packages/core/src/services/agent/fetch-url.ts:L33-L60`); reuse `createAssetFromUploadService` and `startMediaJob` (`packages/core/src/services/assets/assets.ts:L505-L596`); limits from `packages/utils/src/config/upload-limits.ts` |
| G4 | The package format cannot carry document, image or video blocks, embeds, source ids, students or enrollments. | C2, C13 | new `packages/utils/src/validation/migration/*.ts` (reuse `ZCourseImport*` parts and block definitions) |
| G5 | Publish writes without a transaction, and its idempotency replays the old payload. | C4, C5 | `apps/api/src/services/course-import/course-import.ts`; `apps/api/src/services/v1/courses/course.ts:L254-L303`. The fix can be a separate PR (Q11). |
| G6 | No way to import into a new course in one call; draft publish needs an existing course. | C3; `PublishDraftResult` unused | new core service; reuse `createCourseService` and the lesson/block services (`packages/core/src/services/lesson/lesson.ts:L63-L151`, `packages/core/src/services/block/legacy-content.ts:L297-L337`) |
| G7 | No routes, scopes or docs for migrations. | C6, C24 | new `apps/api/src/routes/v1/migrations/*.ts`, mount in `apps/api/src/routes/v1/index.ts`; `apps/api/src/middlewares/public-api-scopes.ts`; `apps/api/src/middlewares/v1-mcp-usage.ts`; `apps/api/src/__tests__/route-guards.manifest.json`; scope list in `packages/utils`; `packages/utils/src/openapi/public-api.ts` tags; `apps/docs/blume.config.ts` `API_SECTIONS`; a guide in `apps/docs/content/docs/api/` |
| G8 | No MCP tools for migration. | C7, C26 | new `packages/mcp/src/tools/migrations.ts`, register in `packages/mcp/src/server.ts`; docs `apps/docs/content/docs/developers/mcp/` |
| G9 | Student import is tied to no run: no report rows, no source ids, and no seat summary per run. | C20, C21 | reuse `apps/api/src/services/v1/courses/enrollments.ts` / audience services; `checkStudentCapacity` |
| G10 | Content we cannot hold (embeds, audio, time limits, progress, grades) must be reported, not silently dropped. | section 3 ❌ rows | report shape in G4 schema; no extra files |
| G11 | No end-to-end DB tests for import idempotency or concurrency (required by the public API review skill). | `skills/public-api-review/SKILL.md` | new `apps/api/src/__tests__/migrations-*.db.test.ts` (never next to routes) |

---

## 5. Proposed Phase 1 design

These are proposals for the team to approve; nothing is built.

### 5.1 What the server accepts

The server accepts only **one neutral format, the ClassroomIO migration package (JSON)**. Converters from Moodle, CC, Teachable and Thinkific run outside the API: in the CLI (Phase 4), or in a later dashboard worker (Phase 3).

Why:

- Phase 1 stays small.
- No untrusted archive parsing happens on the API (LearnHouse needed archive bomb limits for this, G-ARCH).
- The same package serves the API, MCP and later the CLI.

Package shape (`packages/utils/src/validation/migration/`, reusing draft and block validators):

```
{
  "formatVersion": 1,
  "source": { "system": "teachable|thinkific|moodle|cc|learnhouse|other", "label"?: string },
  "courses": [{
    "sourceId": string,                 // required on every object below
    "title", "description", "overview"?, "slug"?, "tags"?, "isPublished"?, "isPrivate"?,
    "bannerImage"?: MediaRef,
    "sections": [{ "sourceId", "title", "order" }],
    "lessons":  [{ "sourceId", "sectionSourceId", "title", "order", "public"?, "isUnlocked"?,
                   "blocks": [ NoteBlock(html) | VideoBlock | DocumentBlock | ImageBlock | FlashcardsBlock ] }],
    "exercises":[{ "sourceId", "sectionSourceId", "lessonSourceId"?, "title", "description"?, "order",
                   "dueBy"?, "passThreshold"?, "questions": [...existing draft question shape + sourceId] }]
  }],
  "students"?: [{ "sourceId", "email", "name"?, "enrollments": [{ "courseSourceId" }] }],
  "skipped"?: [{ "sourceId", "title", "kind", "reason" }]   // converter-reported losses, copied into the report
}
MediaRef = { "url": string, "kind": "image|video|document", "sourceId"?: string, "sha256"?: string }
```

- Block payloads use the existing block definitions (C13), so there is no new content model.
- Size cap: a JSON body limit, with an optional presigned upload of the package for large courses (Q8).

### 5.2 Data: one migration, `0067` (check `when` against main before opening)

1. **`migration_run`**:
   - Columns: `id`, `organizationId`, `createdByProfileId`, `channel` (public_api|mcp), `sourceSystem`, `status` (QUEUED, RUNNING, SUCCEEDED, PARTIAL, FAILED, CANCELLED), `idempotencyKey` (unique per org), `packageHash`, `packageStorageKey`, `options` jsonb, `counts` jsonb, `report` jsonb (warnings, skipped, per-row student results), `error`, `startedAt`, `finishedAt`, `cancelRequestedAt`.
   - Columns store data only, with no derived flags (AGENTS.md L141-L158).
2. **`migration_source_map`**:
   - Columns: `organizationId`, `sourceSystem`, `sourceKind` (course|section|lesson|block|exercise|question|student|media), `sourceId`, `targetKind`, `targetId` (uuid), `contentHash`, `lastRunId`, timestamps.
   - **Unique on (organizationId, sourceSystem, sourceKind, sourceId).**
   - `sourceSystem` lets one org migrate from two platforms whose ids collide.
3. Checkpoints reuse **`job_step`** with domain `course-import` (C9). No new table is needed for that.

### 5.3 Endpoints (`/public-api/v1`, naming per C28)

| Method + path | What it does | Scope (proposed) |
| --- | --- | --- |
| `POST /migrations` | Validate the package and queue a run. Returns 202 with `{migrationId, status}`. `dryRun: true` validates and returns the planned counts without queueing. The `idempotencyKey` comes in the body or the `Idempotency-Key` header. | `migration:write` |
| `GET /migrations` | List runs, paginated. | `migration:read` |
| `GET /migrations/:migrationId` | Status, counts and report. | `migration:read` |
| `GET /migrations/:migrationId/mappings` | Source id to ClassroomIO id pairs, paginated, so scripts can continue with per-object APIs. | `migration:read` |
| `POST /migrations/:migrationId/cancel` | Request cancel. Takes effect between steps. | `migration:write` |

- Five routes; no retry route, because posting the same package again is the retry (5.5).
- New scopes must not be added to existing custom keys by the migration (`skills/public-api-review/SKILL.md`).
- `public_api:*` covers them as it does every other scope.
- Every route goes into the route-guard manifest (C27), `public-api-scopes.ts` and `v1-mcp-usage.ts`.
- Descriptions stay at most 200 characters per route and 160 per field.

### 5.4 Job

1. `POST /migrations` stores the run and the package, then enqueues on the existing `course-imports` queue (C1) with the payload `{runId, organizationId}`.
2. A worker in `apps/jobs` runs these steps, recording each in `job_step` so a retried attempt resumes rather than repeats:
   - (a) fetch media (5.6);
   - (b) for each course, write it inside **one transaction per course**, so a failure rolls back that course only (LearnHouse does the same per course, LH11);
   - (c) students (5.7);
   - (d) write the report.
3. The final status is SUCCEEDED, PARTIAL (some courses or rows failed, listed in the report) or FAILED.
4. Content rows use `createdVia: 'import'` (C11).
5. Webhooks that fire during import (for example `lesson.session.scheduled` when `lessonAt` is set, `packages/core/src/services/lesson/lesson.ts:L63-L151`) are an open question (Q6).

### 5.5 Re-run safety

- For each object, look up `migration_source_map` by (org, system, kind, sourceId):
  - **Found, and the target row still exists in this org:** update in place. If the `contentHash` is unchanged, skip it.
  - **Found, but the target is gone** (deleted by an admin): create a new row, repoint the map, and add a warning.
  - **Not found:** create the row and insert the map entry **in the same transaction**.
- Phase 1 only adds and updates. It never deletes ClassroomIO content that is missing from the package (Q9).
- The same `idempotencyKey` returns the existing run, with no second run. The same key with a different `packageHash` returns 409. This avoids the replay bug in C5.
- Only one active run per org and source system at a time (409 otherwise). This is the "active-job uniqueness guard" from the old PRD's risk list (C29).
- Every target id read from the map is re-checked against `organizationId` in the same query (security-audit rule, `skills/security-audit/SKILL.md:L194-L204`).

### 5.6 Media

- YouTube and Vimeo URLs become video link items with no copy (C15).
- Other media is **copied by the worker**:
  - an SSRF-guarded fetch: https only, block private and loopback IPs after DNS resolution, re-check on every redirect, size cap from `upload-limits.ts` (C18), and content-type sniffing;
  - the file goes into the existing buckets through `createAssetFromUploadService`, and video goes through the HLS media job (C17).
- Failures become report warnings. The lesson keeps the original URL as a link only if the team accepts hotlinking (Q1).
- `@@PLUGINFILE@@`-style refs are the converter's job; the package carries resolved URLs.

### 5.7 Students and enrollments

- `students[]` goes through the existing enrollment/audience services with **`sendEmail:false`** (C20) and the seat check per chunk (C21).
- Seat overflow becomes `over_seat_limit` rows in the report, not a failed run.
- Each student gets a map row (kind `student`) so re-runs do not re-invite.
- Whether students are created active (`activate:true`, no email, account unverified) or invited is Q4.
- Progress, grades and certificates are **out of Phase 1** (3d).
- This writes enrollment state, so AGENTS.md value-bearing rules 1–9 apply (C27). The PR must:
  - name the callers;
  - show that every `courseSourceId` resolves through org-filtered map rows;
  - add regression tests.

### 5.8 MCP

- Two tools, matching the TL's "fewer tools, consolidated endpoints" direction and the removal of draft tools (C7):
  - **`start_course_migration`**: takes the package object; `dryRun` supported.
  - **`get_course_migration`**: status, report and, optionally, mappings.
- Stdio MCP may add `start_course_migration_from_file` for a local package path, like the existing local upload tools (C26). Hosted MCP gets neither local tool.
- Tool descriptions are one sentence, plus at most one more.

### 5.10 v1 limitations (Phase 11 docs note)

- **Canvas/Common Cartridge Files-area files outside modules are excluded in v1.** Files that exist only in the Canvas Files area and are not referenced by a module/page are not imported. The converter reports them as a warning with the excluded file count so the admin can upload them manually if needed.

### 5.9 PR stack (each ≤135 files, server side lowest, one migration in the stack)

| PR | Contents |
| --- | --- |
| A (lowest) | Migration 0067; package schema; run and map queries; core runner for content with link-only media; worker; the five routes; scopes; manifest; `v1-mcp-usage`; DB tests for idempotency, re-run and concurrency |
| B | Media copy (SSRF fetcher plus tests); student import with `sendEmail:false` and seat checks; value-bearing notes in the PR description |
| C | MCP tools, API guide, docs sidebar (tree in the PR description) |
| Separate small fix (if agreed) | G5: the `PUT /structure` idempotency replay and the missing transaction |

Estimates are **not given**. They should come from similar merged PRs (repo-velocity rule), and that lookup has not been done.

---

## 6. Unverified assumptions and open questions

### Unverified (not checked against a primary source)

- U1. Moodle field names for the course: `fullname`, `summary`, `shortname`, course image, visibility. Only the module and question-type handling in G-MOODLE was read.
- U2. Common Cartridge manifest description and QTI cut score element names. The IMS CC spec itself was not read; only LearnHouse's reader (G-CC) was.
- U3. Whether Moodle and CC exports can contain users and progress at all ("backups made with user data" appears in G-MOODLE L89, but the format was not checked).
- U4. Whether Thinkific's `Pdf`, `Download` and `Quiz` content can be read by any other Thinkific API. The Admin API spec has no such fields (TT6).
- U5. Teachable quiz endpoints are marked Beta and "may not be available yet" (T-QUIZ). Real access is unconfirmed.
- U6. Whether our NUMERIC question settings hold tolerance and units, and whether option settings hold per-answer feedback. The question-type settings schemas were not read in full.
- U7. Which webhooks fire for enrollment and lesson creation during an import (the enrollment side effects were not traced).
- U8. The real production body-size limit on the API. The size cap for a JSON package was not traced.
- U9. LearnHouse's Blackboard, Brightspace and Open edX readers were not read; only the docs list them (L-LMS).
- U10. Nothing was run. Every ClassroomIO behaviour above comes from reading code, not from tests.

### Open questions for the team

- Q1. Remote media: copy always, link always, or copy with link fallback? (Copying costs storage, and there is no storage quota today, C22.)
- Q2. Are Teachable and Thinkific converters in scope for the CLI phase? Thinkific's API exports only outlines (TT6), so a Thinkific migration would need a ZIP/export path, if one exists (**UNV**).
- Q3. Server-side conversion of `.mbz` / `.imscc` uploads (like LearnHouse) in Phase 3, or keep conversion only in the CLI?
- Q4. Students: create them active with no email, or as pending invites with emails off? Should the welcome email be sent later, on demand?
- Q5. Enrollment grant source: reuse `IMPORT` (today it means "legacy backfill", C11) or add a new enum value? A new value needs the same single migration.
- Q6. Should webhooks and notifications be suppressed during an import run?
- Q7. Plan gate: the public API is already EARLY_ADOPTER/ENTERPRISE (C23). Should migration be offered to BASIC through a later dashboard import?
- Q8. Package size: JSON body only in Phase 1, or a presigned package upload too?
- Q9. Should a re-run ever delete content that disappeared from the source, like draft `replace` mode does?
- Q10. Scopes: new `migration:read`/`migration:write`, or require the existing `course:write` + `course:member:write`? Should they be MCP defaults?
- Q11. Fix the `PUT /structure` replay and transaction bugs (C4, C5) now as a separate PR, or leave them? (Reported here, not fixed.)
- Q12. Parity: when the dashboard import arrives, does it use the same run and report endpoints? (AGENTS.md L162-L171 requires API and MCP parity for anything in the dashboard.)
- Q13. Self-hosted: the seat check is skipped (C21) and media fetching needs outbound network. Any extra limits there?
- Q14. Should progress and completion import be a Phase 2 goal? Teachable exposes per-lecture completion (T-PROG), and Thinkific exposes percentages only (TT7).
