# Onboarding v2: Implementation Plan

## Status
- Built on `feat/onboarding-v2` (staged on top of `810ebde9`), replacing the legacy six-question onboarding for new creators.
- Sections and statements marked **Not built** describe work this branch did not ship, kept here so the decisions and their reasons are not lost.

## Date
- November 16, 2026

## Inputs

| Input | Role in this plan |
| --- | --- |
| [classroomio/classroomio#1340](https://github.com/classroomio/classroomio/issues/1340) | **Source of truth for behaviour, copy and acceptance criteria.** The epic says it "combines the Onboarding Platform Showcase and Onboarding AI Bootstrap PRDs". |
| `prototypes/onboarding-flow/` at [classroomio/classroomio#1577](https://github.com/classroomio/classroomio/pull/1577) (commit `8772144c`) | **Source of truth for layout, interaction and visual design.** It supersedes the prototype from [classroomio/classroomio#1376](https://github.com/classroomio/classroomio/pull/1376): it adds the "Hi, {name}" workspace step (`flow.js`, `welcome.css`) and the welcome video and AI course builder step (`build.html`, `build.js`, `build.css`), and Customise now continues to the builder. |
| [`prd/onboarding/README.md`](../onboarding/README.md) | Background and the product-level requirements from #1340, including the two merged PRDs: the theme picker and starter courses (platform showcase) and the website input, SSRF protection, schema-validated AI output, source traceability and brand colour extraction (AI bootstrap). |
| The codebase at `810ebde9` plus this branch's staged work | Every file path, function and component named below was checked against the working tree, not against `main`; `origin/main` is 22 commits ahead and several of those commits change files named here (§1.5). |

This plan is written so an agent can pick up any work package (§17) and implement it without re-reading the PRDs. When this plan and the issue disagree on behaviour, the issue wins. When the issue and the prototype disagree on look and feel, the prototype wins. Each place where this plan deliberately departs from either is listed in §1.3 with its reason.

---

## Table of contents

0. [How to use this plan](#0-how-to-use-this-plan)
1. [Reconciliation: one feature, one set of decisions](#1-reconciliation-one-feature-one-set-of-decisions)
2. [Scope](#2-scope)
3. [Architecture](#3-architecture)
4. [Data model and migration](#4-data-model-and-migration)
5. [Shared contracts: constants, validation, error codes](#5-shared-contracts-constants-validation-error-codes)
6. [API: queries, services, routes](#6-api-queries-services-routes)
7. [Starter-course pipeline](#7-starter-course-pipeline)
8. [Dashboard foundations](#8-dashboard-foundations)
9. [Steps, screen by screen](#9-steps-screen-by-screen)
10. [After onboarding: Courses page, welcome dialog, tour](#10-after-onboarding-courses-page-welcome-dialog-tour)
11. [Owner edit bar on the public academy](#11-owner-edit-bar-on-the-public-academy)
12. [Feature flag, analytics and rollout](#12-feature-flag-analytics-and-rollout)
13. [Accessibility, motion, mobile and edge states](#13-accessibility-motion-mobile-and-edge-states)
14. [Translations](#14-translations)
15. [Security review](#15-security-review)
16. [Testing](#16-testing)
17. [Delivery: work packages and order](#17-delivery-work-packages-and-order)
18. [Open questions for product](#18-open-questions-for-product)
19. [Docs and help center](#19-docs-and-help-center)

---

## 0. How to use this plan

- Read §1 to §5 before touching any code. They fix the vocabulary (phase, screen, slot, blueprint, starter course), the state machine and the contracts every package depends on.
- Each work package in §17 lists the sections it implements, the files it touches and its "done" checks, with its state on this branch.
- Code shown in this plan is the code that shipped unless a section says **Not built**. Where a snippet is long it shows the shape and the non-obvious parts. It follows the repo rules (`CLAUDE.md`, `skills/writing-code/SKILL.md`): no explanatory comments, JSDoc only for contracts, query helpers in `@cio/db/queries`, services raise `AppError`, routes return one shape, dashboard types inferred from the RPC client, copy in `en.json`.
- Verify every factual claim about a third-party API (AI SDK, YouTube player, browsers) against current docs before relying on it, as `CLAUDE.md` § Research Requirements asks. The ones this plan relies on are cited inline.
- Verify every factual claim about a third-party API (AI SDK, YouTube player, browsers) against current docs before relying on it, as `CLAUDE.md` § Research Requirements asks. The ones this plan relies on are cited inline.

---

## 1. Reconciliation: one feature, one set of decisions

### 1.1 Are the two PRDs one feature?

Yes. Issue #1340 states that it "combines the Onboarding Platform Showcase and Onboarding AI Bootstrap PRDs" and that "once approved, the PRDs should be merged". The prototype README says the same ("It joins two drafted specs that currently overlap"). This plan is that merged implementation. The two source PRDs were merged into [`prd/onboarding/README.md`](../onboarding/README.md) on `main` (#1579); this file is the implementation record of what that PRD produced.

### 1.2 What changed since the PRDs were written

The PRDs describe a codebase that no longer exists. An implementer who follows them literally will build the wrong thing.

| PRD says | Reality on `main` | Consequence |
| --- | --- | --- |
| Onboarding is 2 steps (`ORG_SETUP: 1, USER_METADATA: 2`) with a `goal` field | 6 steps: `org-setup` plus 5 question steps (`use-cases`, `learning-methods`, `company-size`, `job-role`, `source`); `goal` was replaced by `profile.use_cases` and friends in migration `0026_onboarding_questionnaire.sql` | The showcase PRD's `DEMO_COURSES_BY_GOAL: Record<OnboardingGoal, ...>` has no `goal` to key on. Superseded by the four fixed starter courses (§7). |
| 8 landing themes, default `minimal`, PNGs in `apps/dashboard/static/templates` | 11 themes (`landingPageThemes`, `apps/dashboard/src/lib/features/org/utils/landing-page.ts:25-37`), default `quartz` (`:625`), only `quartz` is free (`FREE_LANDING_PAGE_THEMES`, `packages/utils/src/constants/org.ts:45`), previews at `https://assets.cdn.clsrio.com/templates/{theme}.png` | Theme picker shows 11 themes, Quartz free. The server already rejects premium themes for `PLAN.BASIC` (`apps/api/src/services/organization.ts:835-847`). |
| AI bootstrap needs a new crawler and a new LLM integration | `packages/ai-assistant` (providers, prompts, tools), `packages/core/src/services/agent/*` (course-generation runner, `fetch-url.ts` with Jina Reader and an SSRF guard, document parsing, usage and credits), BullMQ `agentCourseGeneration` queue and worker, and the `course_import_draft` table with a schema-validated `ZCourseImportDraftPayload` | Reuse all of it. No new crawler, no new provider layer. |
| Email verification happens in a modal after the org exists | `verify-email-modal.svelte` opens only when `!isEmailVerified && profile.id && currentOrg.id` | Verification moves before the org (issue step 2). The modal stays for learners and legacy accounts. |

### 1.3 Conflicts and how this plan resolves them

| # | Conflict | Resolution | Why |
| --- | --- | --- | --- |
| C1 | Bootstrap PRD: AI generates **exactly two** courses. Showcase PRD: seed **two curated** courses by goal. Prototype: four courses plus a path. | **Four fixed starter-course slots**, as issue #1340 specifies: "Getting Started with {Product}", "Core Workflows, Step by Step", "Collaborating with Your Team", "Getting Help and Next Steps", each 3 sections × 3 lessons. Built. AI fills the content when it can; static sample content fills any slot it cannot. When the user gives a website and the jobs worker has a Claude key, a **website build** (`course_build_job`) produces the draft courses instead, at its own pace (§7.9). | The issue is the latest product decision and resolves the PRD conflict the prototype README flagged. |
| C2 | Showcase PRD step order: org setup → theme → metadata. Prototype and issue: account → verify → business → workspace → (preparing) → customise → build. | **Built order:** account (`/signup`) → business (six items, the organisation name and subdomain among them) → preparing → customise → complete. Account and verify are not onboarding screens: sign-up keeps the existing page and email verification is not a step. | Business answers prefill the workspace identity and drive generation. |
| C3 | Bootstrap PRD: a blueprint review step with lesson-level editing. Issue: a Starter content dialog with rename, remove and regenerate only. | Issue. Lesson editing happens in the real course editor after onboarding. **Not built:** the rename/remove/restore endpoints exist (§6.1) but no dashboard dialog calls them. | Smaller surface; the editor already exists. |
| C4 | Bootstrap PRD: appearance (light, dark, system) in onboarding. Prototype: dropped. | Dropped. | The org has no dark mode and the brand system has no dark theme (prototype README). |
| C5 | Prototype: premium themes are shown as stock PNGs ("Stock preview image, not your content"). | **Render every theme live** with the real theme components, the user's name, logo, colour and starter courses. Keep the PNGs for dock thumbnails only. Drop the stock-image banners; keep "Preview {theme} first" as a live preview. | The prototype could not run Svelte; production can. `landingPageThemeComponents` and `importThemeBundle` already render any theme from `OrgLandingPageProps` (`landing-page.ts:807-865`), and `settings/pages/landingpage.svelte:146-238` already does a scaled live preview. |
| C6 | Prototype pricing popup: five proposed plans (Free, Starter, Growth, Scale, Enterprise). | Use the **shipped** `UpgradeModal` (`apps/dashboard/src/lib/features/ui/upgrade-modal.svelte`, plans BASIC, EARLY_ADOPTER, ENTERPRISE). **Partly built:** Customise opens it for a locked theme and remembers the draft through checkout (`onUpgradeCheckoutHandoff`, `onboarding_upgrade_prompt_opened`), but the modal has no onboarding-specific header or "Preview {Theme} first" button. | Proposed pricing is not built (`prd/pricing-improvements` is separate). The modal must follow whatever ships. |
| C7 | Prototype and issue show a "starter learning path". | **Not persisted in v1.** The loading checklist keeps a row for it only if product confirms (§18 Q1); by default the row reads "Organising your starter courses". | Learning paths are not shipped (`prd/learning-paths` is a draft, no table). Persisting a path would mean inventing a feature. |
| C8 | Showcase PRD: theme saved by a dedicated `POST /onboarding/select-theme` with `jsonb_set`. | Saved by `POST /onboarding/customise`, which calls the existing `updateOrg` (so the premium gate, site-name checks and cache invalidation all apply). | One write path for org branding; the gate must not be bypassable. |
| C9 | Showcase PRD FR-4: 5 s timeout on seeding. Issue: Continue available within 60 s whether generation works or fails. | Generation runs as a background job with a 55 s server budget; the client enables Continue at completion or at 60 s, whichever is first; any slot not ready falls back to sample content. Course **creation** happens on Customise Continue, not during generation. A website build is exempt: it keeps running in the worker and Preparing offers "Continue, we'll keep building" from the start. | Real AI needs more than 5 s; the user must never wait more than 60 s. |
| C10 | Prototype stores the brand colour as a hex. Production stores a preset name (`blue`, `rose`, `green`, `orange`, `purple`) or a custom hex in `organization.theme`. | Store the preset name when the colour is a preset, the hex otherwise. Validate the value on write (§5.4). Built: `ONBOARDING_BRAND_PRESETS` is the preset list and `ZOnboardingBrandColour` accepts a preset name or `#rrggbb`. | Matches `settings/pages/org.svelte` and `app.css` presets. |
| C11 | Issue: the subdomain check must use "the same reserved list as the API". On `main` there are two lists (`packages/utils/src/constants/org.ts` and `apps/dashboard/src/lib/utils/constants/app.ts`) and `createOrganizationWithOwner` checks neither. | One list (`@cio/utils/constants` `blockedSubdomain`), enforced in `ZOnboardingCreateOrg` and in the availability service; the dashboard copy (`constants/app.ts`) is deleted. Built. | A reserved name can be created today by calling the API directly. |
| C12 | Issue: "Every user gets the same four courses" but the builder (step 6) also creates a course. | **Not built:** there is no builder step, so no fifth course. Starter courses are the only courses onboarding creates; they are unpublished drafts and only they carry the Sample label. | Matches the issue's step 6 and step 7 text for the courses onboarding itself creates. |

### 1.4 Vocabulary

| Term | Meaning |
| --- | --- |
| **Step** | One of the two counted sections of the flow: `business` and `customise` (`ONBOARDING_STEP_IDS`). No screen renders a progress bar today; the UI components for one exist (§8.3). |
| **Phase** | Server-side position, persisted on `onboarding_session.phase` and only moving forward: `business`, `workspace`, `customise`, `complete`. |
| **Screen** | What the dashboard shows, derived from the phase and the starter job: `business`, `preparing`, `customise`, `complete`. `workspace` is a phase without a screen: the organisation is created from the business step and `deriveScreen` maps `workspace` to `business`. `preparing` is derived, never persisted. |
| **Session** | The `onboarding_session` row for one profile (§4). The server is the source of truth for answers and phase; refresh restores from it. |
| **Slot** | One of the four fixed starter courses: `getting-started`, `core-workflows`, `collaboration`, `help-and-next-steps`. |
| **Blueprint** | The small, schema-validated JSON an LLM returns for one slot (§7.4). Converted to a `ZCourseImportDraftPayload`. |
| **Starter draft** | A `course_import_draft` row holding one slot's payload, before it becomes a course. |
| **Starter course** | A real `course` row created from a starter draft on Customise apply. Unpublished, labelled Sample. |
| **Builder course** | Not built. The planned step 6 created a course through the dashboard assistant; this branch ships no such step, so onboarding creates only the four starter courses. |

---

## 2. Scope

### 2.1 In scope (v1)

1. The business screen (identity, first outcome, website or description, team, how customers learn, source) and the preparing screen, then Customise on cloud and self-hosted. There is no account or verify screen: sign-up stays on `/signup`.
2. Real website analysis and real AI generation of the four starter courses, with sample-content fallback per slot, plus a full website build into draft courses when a Claude key and Redis are configured (§7.9).
3. Customise: academy name, logo, brand colour (5 presets + custom + reset to detected), 11 themes with a server-enforced premium gate, and a live preview of the real theme. **Not built:** the Starter content dialog (rename, remove, regenerate from the UI). The endpoints exist and Preparing can regenerate, but there is no dialog.
4. **Not built:** the welcome video and AI course builder step.
5. Courses page after onboarding: the existing course card with Sample and Unpublished labels and unique banners, a welcome dialog, and a six-step resumable product tour.
6. Owner edit bar on the public catalog and course pages.
7. Analytics events for the built screens, accessibility, reduced motion and mobile layouts. **Not built:** the rollout flag.

### 2.2 Out of scope (v1)

- The five-plan pricing proposal (C6). Learning paths (C7). Appearance mode (C4).
- Lesson-level editing inside onboarding (C3).
- Multi-language sample content. AI content is generated in the profile locale (§7.4); sample content ships in English with a notice for other locales (§18 Q3).
- "Connect Google Drive" and "Browse integrations" actions in the builder suggestions beyond inserting their text into the message box (the issue says clicking a suggestion only fills the box). Not reachable: the builder step is not built.
- Testimonials and the "Trusted by" wall until marketing supplies approved quotes and logos. There is no approved-content constant: the account-side panel of the split shell renders the Senja testimonial widget unconditionally (`TESTIMONIALS_WIDGET_ID`). No "Trusted by" logo wall is rendered.

---

## 3. Architecture

### 3.1 Flow and state machine

```
            (cloud admin host or self-hosted, profile has no managed org)
 /signup ──► /onboarding/business ──► /onboarding/preparing ──► /onboarding/customise ──► complete
             (six items: identity     (starter job or           (branding + the four      (Courses page,
              questions/context        website build;           starter courses are        welcome dialog,
              register)                Continue at done,        created here)              tour)
                                        60 s, or at once for
                                        a website build)
             ◄──── Back ──────────────────────  ◄──── Back ──────
```

- **Phase is monotonic on the server.** `onboarding_session.phase` only moves forward: `business → workspace → customise → complete`. Back is client navigation to an earlier, already-reached screen; going back never deletes data.
- **Each screen is a route** (`/onboarding/business`, `/onboarding/preparing`, `/onboarding/customise`), so refresh, the browser Back button and analytics work per screen. `/onboarding` redirects to the session's current screen.
- **Every write goes through a step endpoint** that validates the request, checks the session phase allows it, writes, and advances the phase. The client never sets the phase directly.
- **The organisation is created from the business screen.** Continue first posts the business answers, then posts the workspace fields to `POST /onboarding/workspace`, which creates the organisation and starts the starter job in one go; the phase moves to `workspace` and then `customise`, and `deriveScreen` shows `business` while the phase is `workspace`.

### 3.2 Components

```
apps/dashboard                                   apps/api                                   apps/jobs
──────────────                                   ────────                                   ─────────
routes/(auth)/signup         ┐                   routes/onboarding/
routes/(auth)/onboarding/    │  OnboardingFlowApi   flow.ts         (state, start, business,
  +layout.svelte (guard,     ├──── RPC ─────────►                   business/draft, workspace,
   skeleton, UpgradeModal)   │                                      customise, complete, tour)
  business/ preparing/       │                     onboarding.ts   (welcome-email-pending, legacy)
  customise/                 ┘                     site-name.ts    (availability, POST check)
                                                   starter.ts      (status, regenerate,
                                                   services/onboarding/*  ──► @cio/db/queries/onboarding/*
features/onboarding/*                              services/onboarding/starter.ts ──enqueue──► workers/onboarding-starter.ts
features/course-build/* (build status card,                                                            │
  preparing rows)                                  @cio/core/services/onboarding/                      │
features/course/* (course card, tour targets)        run-starter-job.ts ◄───────────────────────────────┘
(org-site) shells + owner edit bar                   website-context.ts (Jina markdown + brand HTML)
                                                     starter-blueprint.ts (LLM → blueprint → draft payload)
                                                     sample-starter-courses.ts (static fallback)
                                                     capabilities.ts, safe-fetch.ts, brand-colour.ts
                                                   @cio/core/services/course-builder/* ──enqueue──► workers/course-build.ts
routes/organization/course-build.ts (latest, retry)
```

- **The starter job runs in `@cio/core`** so both the API (inline fallback when Redis is not configured, as `apps/api/src/services/agent/run-state.ts` does with `isRedisConfigured`) and the jobs worker can run it.
- **A website answer runs a course build, not the starter generator.** `dispatchWebsiteBuild` enqueues a `course_build_job`; the Preparing screen and the Courses page read it through `GET /organization/course-build/latest`.
- **The builder is not built.** The dashboard assistant is untouched by this feature. **Not built:** §9.7.

### 3.3 Where state lives

| Data | Home | Notes |
| --- | --- | --- |
| Questionnaire answers (role, company size, learning method, source, AI provider, "other" texts) and the first outcome | Existing `profile` columns (`use_cases`, `job_role`, `company_size`, `learning_method`, `source`, `source_other`, `ai_provider`, `ai_provider_other`) | Written by `saveBusinessDraft` and `submitBusiness` in the same transaction as the session row. Every first outcome maps to `['customer-training']`. |
| Full name, organisation name and subdomain being typed, first outcome, website or description | `onboarding_session.business` (jsonb) | New; not profile data. Stored as a partial draft while the user types, `null` for unanswered fields. |
| Detected brand (colour, logo URL, site title) | `onboarding_session.brand` (jsonb) | Drives the Customise default and Reset. |
| Phase, org id, tour progress, completion, terms acceptance | `onboarding_session` columns | §4.1. |
| Starter job status, stage, errors, extraction, the website build it started | `onboarding_starter_job` | §4.2. |
| Each slot's generated content and source URLs | `course_import_draft` (existing) | `sourceArtifacts` holds the URLs, `idempotency_key` the slot. |
| Applied branding | `organization.name`, `avatar_url`, `theme`, `landingpage.theme` | `updateOrg` from `POST /onboarding/customise`; the logo goes through `PUT /organization` from the Customise screen. |
| Starter courses | `course` with `seed_key = 'onboarding:{orgId}:{slot}'` | The existing unique index `course_seed_key_unique` makes apply idempotent. |
| A website build's sources, pages, planned courses and cost | `course_build_job`, `course_build_source`, `course_build_page`, `course_build_course` | §4.6. |

---

## 4. Data model and migration

**One migration file for the whole epic** (`CLAUDE.md` § Database migrations): `packages/db/src/migrations/0060_onboarding_v2_and_course_builder.sql`, with the journal entry `when = 1796383998931`.

**Renumbered and restamped for `main`.** The branch first added the file as `0054_onboarding_v2.sql` with `when = 1795728002536`. `origin/main` already has `0054_organization_invite_lower_email_index`, `0055_api_change_tracking`, `0056_course_is_private` and `0057_add_japanese_locale`, and its newest `when` is `1795776340440`, so the index collided and drizzle's high-water mark meant the migration would never have run: the onboarding tables would not have existed on any database that already ran main's. The file then became `0059_onboarding_v2.sql`; when main added `0058_cohort_newsfeed_author_set_null` (`when = 1796019442686`) it was renumbered again to `0059_onboarding_v2.sql` with a `when` later than main's, still one file (§1.5). It was then renamed to `0060_onboarding_v2_and_course_builder.sql` (same `when`, same content hash), because it also creates the course builder's build tables. When main added `0059_learning_paths` (`when = 1796058572147`), it was renumbered and restamped as `0060_onboarding_v2_and_course_builder.sql` (`when = 1796383998931`), still one file. If `main` gains another migration before this merges, restamp again.

### 4.1 `onboarding_session`

```ts
// packages/db/src/schema.ts
export const onboardingPhase = pgEnum('ONBOARDING_PHASE', [...ONBOARDING_PHASES]);

export const onboardingSession = pgTable(
  'onboarding_session',
  {
    profileId: uuid('profile_id')
      .primaryKey()
      .notNull()
      .references(() => profile.id, { onDelete: 'cascade' }),
    organizationId: uuid('organization_id').references(() => organization.id, { onDelete: 'set null' }),
    phase: onboardingPhase().default('business').notNull(),
    business: jsonb().default({}).notNull().$type<TOnboardingBusinessDraft>(),
    brand: jsonb().default({}).notNull().$type<TOnboardingBrand>(),
    tour: jsonb().default({}).notNull().$type<TOnboardingTour>(),
    termsAcceptedAt: timestamp('terms_accepted_at', { withTimezone: true, mode: 'string' }),
    completedAt: timestamp('completed_at', { withTimezone: true, mode: 'string' }),
    completedVia: onboardingCompletionRoute('completed_via').$type<TOnboardingCompletionRoute>(),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [index('idx_onboarding_session_org_id').on(table.organizationId)]
);
```

`TOnboardingBusinessDraft`, `TOnboardingBrand`, `TOnboardingTour` and `TOnboardingCompletionRoute` are imported from `@cio/utils/validation/onboarding` and `@cio/utils/constants/onboarding`; the enums are spread from the constant lists so the database and the constants cannot drift.

One row per profile: a user creates one workspace through onboarding. Creating a second org later goes through the existing "add org" path, not onboarding.

### 4.2 `onboarding_starter_job`

```ts
export const onboardingStarterJobStatus = pgEnum('ONBOARDING_STARTER_JOB_STATUS', [
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'FAILED',
  'CANCELED'
]);

export const onboardingStarterJobStage = pgEnum('ONBOARDING_STARTER_JOB_STAGE', [
  'queued',
  'understanding',
  'drafting',
  'organising',
  'finishing',
  'done'
]);

export const onboardingStarterJob = pgTable(
  'onboarding_starter_job',
  {
    id: uuid().default(sql`gen_random_uuid()`).primaryKey().notNull(),
    organizationId: uuid('organization_id')
      .notNull()
      .references(() => organization.id, { onDelete: 'cascade' }),
    profileId: uuid('profile_id')
      .notNull()
      .references(() => profile.id, { onDelete: 'cascade' }),
    status: onboardingStarterJobStatus().default('PENDING').notNull(),
    stage: onboardingStarterJobStage().default('queued').notNull(),
    mode: onboardingStarterJobMode().$type<TStarterJobMode>().notNull(),
    inputHash: varchar('input_hash').notNull(),
    input: jsonb().notNull().$type<TOnboardingStarterInput>(),
    extraction: jsonb().$type<TOnboardingWebsiteExtraction>(),
    error: jsonb().$type<{ code: string; message: string }>(),
    modelId: varchar('model_id'),
    /** The website build behind this starter job, when the organisation gave a website. */
    courseBuildJobId: uuid('course_build_job_id').references(() => courseBuildJob.id, { onDelete: 'set null' }),
    startedAt: timestamp('started_at', { withTimezone: true, mode: 'string' }),
    finishedAt: timestamp('finished_at', { withTimezone: true, mode: 'string' }),
    createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
    updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
  },
  (table) => [
    index('idx_onboarding_starter_job_org_created').on(table.organizationId, table.createdAt),
    uniqueIndex('onboarding_starter_job_org_input_active')
      .on(table.organizationId, table.inputHash)
      .where(sql`${table.status} in ('PENDING', 'RUNNING')`)
  ]
);
```

- The partial unique index stops a double-click from starting two jobs for the same input.
- The latest job by `created_at` is the current one. Regenerate creates a new row.
- `mode` is `ai`, `sample` or `website`. A `website` job hands the answer to a course build and finishes as soon as the build is queued, recording `course_build_job_id`.

### 4.3 `course_import_draft` changes

```sql
ALTER TYPE "COURSE_IMPORT_SOURCE_TYPE" ADD VALUE IF NOT EXISTS 'website';
ALTER TYPE "COURSE_IMPORT_SOURCE_TYPE" ADD VALUE IF NOT EXISTS 'sample';
```

- `COURSE_IMPORT_SOURCE_TYPES` in `packages/utils/src/constants/course-import.ts` is `['prompt', 'pdf', 'course', 'website', 'sample']`; `COURSE_IMPORT_REFERENCE_TYPES` stays `['prompt', 'pdf', 'course', 'website']` because a sample course cites nothing.
- `ADD VALUE` cannot be used inside the same transaction that then uses the value. Drizzle runs each migration file in one transaction, so nothing else in this migration may reference `'website'` or `'sample'`.
- Starter drafts use `idempotency_key = 'onboarding:{jobId}:{slot}'` and `summary.onboarding = { jobId, slot, origin: 'ai' | 'sample' }`. A starter draft's `sourceType` is `sample` for a sample slot, `website` when the slot was written from a website, `prompt` otherwise. No new columns.

### 4.4 Migration file

`packages/db/src/migrations/0060_onboarding_v2_and_course_builder.sql` (§4), generated with drizzle-kit from the schema changes, then reviewed by hand. It creates:

- `ONBOARDING_PHASE` = `business, workspace, customise, complete`.
- `ONBOARDING_STARTER_JOB_STATUS`, `ONBOARDING_STARTER_JOB_STAGE`, `ONBOARDING_STARTER_JOB_MODE` = `ai, sample, website` and `ONBOARDING_COMPLETION_ROUTE` = `publish, skip_to_courses, skip_to_academy`.
- `'website'` and `'sample'` added to `COURSE_IMPORT_SOURCE_TYPE`.
- `onboarding_session` and `onboarding_starter_job` (with `course_build_job_id` added after the build tables exist).
- `ai_token_usage.counts_toward_balance` (default true), so a starter job's spend is recorded without counting against the new org's allowance.
- The course-build tables: `COURSE_BUILD_STATUS`, `COURSE_BUILD_STAGE`, `COURSE_BUILD_SOURCE_STATUS`, `COURSE_BUILD_COURSE_STATUS`, `course_build_job`, `course_build_source`, `course_build_page`, `course_build_course`.
- Foreign keys and indexes as generated: `idx_onboarding_session_org_id`, `idx_onboarding_starter_job_org_created`, the partial unique `onboarding_starter_job_org_input_active`, `idx_course_build_job_org_created`, `idx_course_build_source_job`, `idx_course_build_page_job`, `idx_course_build_course_job`.

No backfill. Existing accounts have no session row; §8.4 says how they are treated.

### 4.5 Query modules

`packages/db/src/queries/onboarding/` (export from `packages/db/src/queries/index.ts`):

| File | Functions (all accept an optional `dbClient: DbOrTxClient = db`) |
| --- | --- |
| `session.ts` | `getOnboardingSession(profileId)`, `createOnboardingSession(values)`, `updateOnboardingSession(profileId, patch)`, `advanceOnboardingPhase(profileId, from: TOnboardingPhase[], to)` (conditional `UPDATE ... WHERE phase = ANY(from) RETURNING *`, returns `null` when the session is elsewhere), `claimOnboardingOrganization(profileId, organizationId, tx)` |
| `starter-job.ts` | `createStarterJob(values)`, `getLatestStarterJob(orgId)`, `getStarterJobById(jobId)`, `updateStarterJob(jobId, patch)`, `countStarterJobs(orgId)`, `claimStarterJob(jobId)` (PENDING to RUNNING, returns `null` when another caller claimed it), `finishRunningStarterJob(jobId, status, error?)`, `cancelActiveStarterJobs(orgId)` |
| `starter-drafts.ts` | `listStarterDrafts(orgId, jobId)` (by `summary->'onboarding'->>'jobId'`), `getStarterDraftBySlot(orgId, jobId, slot)`, `createStarterDraft(values)`, `renameStarterDraft(orgId, draftId, title)` (updates `title` and `draft->'course'->>'title'` together), `setStarterDraftArchived(orgId, draftId, archived)`, `archiveUnpublishedStarterDrafts(orgId, jobId)`, `markStarterDraftPublished(draftId, courseId)`, `replaceStarterDraftContent(orgId, draftId, { title, draft })` |
| `starter-courses.ts` | `discardStarterCourse(courseId)` (the compensating delete when a course cannot be filled), `listStarterCourses(orgId)` |

Every `catch` logs `console.error('functionName error:', error)` and rethrows a plain `Error`, as the other query modules do. The seed-key lookup lives in `@cio/db/queries/course` (`getCourseBySeedKey`).

### 4.6 Course-build tables

A website answer starts a `course_build_job` instead of drafting four slot courses:

| Table | Holds |
| --- | --- |
| `course_build_job` | `status` (PENDING, RUNNING, COMPLETED, NOTHING_TO_BUILD, FAILED, CANCELED), `stage` (queued, discover, read, understand, plan, write, finish, export, done), `scope`, `source_map`, `gate`, `understanding`, `course_list`, `cost_usd`, `cost_by_role`, `usage_by_role`, `seconds_by_stage`, `error` |
| `course_build_source` | One row per discovered source: `kind`, `url`, the discovery record, `status` (PENDING, READING, READ, FAILED), `outcome`, `completeness`, `pages_read` |
| `course_build_page` | One row per page read: `url`, `position`, the page text, media, and its page card |
| `course_build_course` | One row per planned course: `title`, `status` (PLANNED, WRITING, CHECKING, EXPORTING, READY, FAILED), `plan` (with the `estimateUsd` and `sourceChars` the budget was planned from), section counters, `course_import_draft_id` and the `course_id` created from it |
| `course_build_result` | One row per ended build, upserted on the unique `job_id`: flat columns for what people filter on (status, ended stage, gate and error, host, locale, course and source counts, pages, sections, lessons, questions, cost, budget, start and end times) and jsonb `sources`, `set_aside`, `courses`, `cost_by_role`, `usage_by_role`, `seconds_by_stage` and `models` for what is read inside a row. Written at the end of every path that ends a build — done, failed, cancelled, or closed by the stalled-build reaper — and the per-role totals also accumulate on `course_build_job.usage_by_role` while the build runs. Design and example queries: [`../course-builder/README.md`](../course-builder/README.md) §13 |

Queries live in `@cio/db/queries/course-build/job.ts`, `source.ts`, `page.ts`, `course.ts` and `result.ts`. The builder's own design, models and cost are in [`../course-builder/README.md`](../course-builder/README.md); this plan covers only what onboarding does with a build.

---

## 5. Shared contracts: constants, validation, error codes

### 5.1 Constants: `packages/utils/src/constants/onboarding.ts`

```ts
export const ONBOARDING_STEP_IDS = ['business', 'customise'] as const;
export type TOnboardingStepId = (typeof ONBOARDING_STEP_IDS)[number];

export const ONBOARDING_PHASES = ['business', 'workspace', 'customise', 'complete'] as const;
export type TOnboardingPhase = (typeof ONBOARDING_PHASES)[number];

export const ONBOARDING_SCREENS = ['business', 'preparing', 'customise', 'complete'] as const;
export type TOnboardingScreen = (typeof ONBOARDING_SCREENS)[number];

export const ONBOARDING_COMPLETION_ROUTES = ['publish', 'skip_to_courses', 'skip_to_academy'] as const;
export type TOnboardingCompletionRoute = (typeof ONBOARDING_COMPLETION_ROUTES)[number];

export const STARTER_COURSE_SLOTS = [
  'getting-started',
  'core-workflows',
  'collaboration',
  'help-and-next-steps'
] as const;
export type TStarterCourseSlot = (typeof STARTER_COURSE_SLOTS)[number];

export const STARTER_SECTIONS_PER_COURSE = 3;
export const STARTER_LESSONS_PER_SECTION = 3;
export const STARTER_PRODUCT_PLACEHOLDER = '{Product}';

export const STARTER_COURSE_TITLES: Record<TStarterCourseSlot, string> = { ... };
export const STARTER_COURSE_SEED_KEY_PREFIX = 'onboarding:';
export function buildStarterCourseSeedKey(organizationId: string, slot: TStarterCourseSlot): string;

export const STARTER_JOB_STATUSES = ['PENDING', 'RUNNING', 'COMPLETED', 'FAILED', 'CANCELED'] as const;
export const STARTER_JOB_STAGES = ['queued', 'understanding', 'drafting', 'organising', 'finishing', 'done'] as const;
export const STARTER_JOB_MODES = ['ai', 'sample', 'website'] as const;
export const STARTER_DRAFT_ORIGINS = ['ai', 'sample'] as const;
export const STARTER_JOB_WARNINGS = ['WEBSITE_UNREADABLE', 'GENERATION_INCOMPLETE'] as const;

export const STARTER_SLOT_TIMEOUT_MS = 40_000;
export const STARTER_JOB_SERVER_BUDGET_MS = 55_000;
export const STARTER_JOB_CONTINUE_AFTER_MS = 60_000;
export const STARTER_JOB_POLL_INTERVAL_MS = 1_500;
export const SAMPLE_PREPARING_MS = 10_000;
export const STARTER_REGENERATIONS_PER_ORG = 3;

export const SITE_NAME_CHECK_DEBOUNCE_MS = 400;
export const SITE_NAME_CHECKS_PER_MINUTE = 30;

export const ONBOARDING_BRAND_PRESETS = ['blue', 'rose', 'green', 'orange', 'purple'] as const;
export type TOnboardingBrandPreset = (typeof ONBOARDING_BRAND_PRESETS)[number];
export const ONBOARDING_DEFAULT_BRAND_PRESET: TOnboardingBrandPreset = 'blue';

export const ONBOARDING_TOUR_STEP_IDS = [
  'courses-list',
  'open-course',
  'templates',
  'landing-page',
  'audience',
  'academy'
] as const;
export type TOnboardingTourStepId = (typeof ONBOARDING_TOUR_STEP_IDS)[number];

export const ONBOARDING_TOUR_STATUSES = ['pending', 'active', 'dismissed', 'completed'] as const;

export function hasReachedOnboardingPhase(current: TOnboardingPhase, target: TOnboardingPhase): boolean;

export const STARTER_BANNER_PATHS: Record<TStarterCourseSlot, string> = {
  'getting-started': '/images/onboarding/starter-getting-started.svg',
  'core-workflows': '/images/onboarding/starter-core-workflows.svg',
  collaboration: '/images/onboarding/starter-collaboration.svg',
  'help-and-next-steps': '/images/onboarding/starter-help.svg'
};
```

- **Step index** is `ONBOARDING_STEP_IDS.indexOf(step) + 1`, used only for the screen title keys; no screen renders a progress bar (the `@cio/ui/custom/step-progress` component exists, with a story, but nothing mounts it).
- **Brand presets are names, not hexes.** The value saved to `organization.theme` is the preset name and the app's own `body[data-theme]` CSS renders it (C10); `customise-colour.ts` resolves the preview colour from the same palette. A custom colour is stored as `#rrggbb`.
- **Warnings:** `WEBSITE_UNREADABLE` is set when the starter job could not read the site; `GENERATION_INCOMPLETE` covers a job that ended with fewer AI slots than it started.
- `apps/dashboard/src/lib/utils/constants/app.ts` and its `blockedSubdomain` copy are deleted; `domains.svelte` and `layout-setup.ts` import from `@cio/utils/constants` (C11). `blockedSubdomain` gained `www`, `mail`, `api` and `admin`.

### 5.2 Validation: `packages/utils/src/validation/onboarding/`

Option lists and schemas live in `packages/utils/src/validation/onboarding/`: `onboarding.ts` (enums, the two business schemas, site name, customise, starter rename/remove, completion, tour), `starter.ts` (`ZStarterBlueprint`, `ZOnboardingStarterInput`, `ZOnboardingWebsiteExtraction`) and `website-url.ts` (`normalizeWebsiteUrl`, `getWebsiteHost`), all re-exported from `index.ts`. The option lists are in §9.3.

| Schema | Built shape |
| --- | --- |
| `ZOnboardingCreateOrg` | `fullname` min 5; `orgName` 5 to 120, no leading or trailing hyphen; `siteName` 5 to 63, `^[a-z0-9-]+$`, no leading or trailing hyphen, not in `blockedSubdomain`. Messages are translation keys under `validations.*`, and the reserved one is `SITE_NAME_RESERVED_MESSAGE` = `validations.site_name.reserved` ("Sitename already exists."). `ZOnboardingWorkspace` is this schema. |
| `ZOnboardingBusiness` | `firstOutcome`, `contextMode` (`website`, `description` or `none`), `websiteUrl` (normalised), `description` (max 1000), `jobRole` from `ONBOARDING_JOB_ROLE_OPTIONS`, `companySize`, `learningMethod` from `ONBOARDING_LEARNING_METHOD_OPTIONS` (no `other`), `source`, `sourceOther`, `aiProvider`, `aiProviderOther`. `superRefine` requires a website in `website` mode, at least `ONBOARDING_DESCRIPTION_MIN_LENGTH` (20) characters in `description` mode, `sourceOther` when `source` is `other`, and `aiProvider` (plus `aiProviderOther` for `other`) when `source` is `ai`. No "job role other" or "learning method other" field exists. |
| `ZOnboardingBusinessDraft` | Every business field nullable and optional, plus `fullname`, `orgName` and `siteName`, because the academy identity is item 01 of the same screen. Saved on every change. |
| `ZOnboardingStart` | `{ termsAccepted: boolean }`, default false. |
| `ZOnboardingSiteNameCheck` | `{ siteName: string }`, trimmed and lowercased, max 63. |
| `ZOnboardingBrandColour` | A preset name from `ONBOARDING_BRAND_PRESETS` or `ZHexColour` (`#rrggbb`, message `validations.organization.theme_color`). |
| `ZOnboardingCustomise` | `orgName`, `brandColour`, `landingTheme: z.enum(LANDING_PAGE_THEMES)`. No `courseEdits`: the starter dialog is not built (C3). |
| `ZOnboardingStarterRename` / `ZOnboardingStarterSlotParam` | `{ title }` (1 to `STARTER_COURSE_TITLE_MAX_LENGTH` = 120); `{ slot }` from `STARTER_COURSE_SLOTS`. Drafts are addressed by slot, not by draft id. |
| `ZOnboardingComplete` | `{ via }` from `ONBOARDING_COMPLETION_ROUTES`. |
| `ZOnboardingTourUpdate` | Optional `status` (`active`, `dismissed`, `completed`) and `completedStepId`, with a refinement requiring at least one. |
| `ZOnboardingTour` | `status` (default `pending`) and `completedStepIds` (default `[]`). |
| `ZOnboardingBrand` | `detectedColour`, `colourAdjusted`, `detectedLogoUrl`, `siteTitle` (max 120), `productName` (max 80), all nullable or optional. |
| `ZStarterBlueprint` | `description` 40 to 400; exactly 3 sections, each 3 lessons; lesson `title` 3 to 90; `bodyHtml` 200 to 6000 with h3 and below only, no links or images. The course title is fixed per slot and is not part of the blueprint. |

Notes:

- **Zod 4** (`packages/utils/package.json`: `zod ^4.1.8`), so `z.url()`, `z.uuid()` and `z.enum` work as used above.
- **`normalizeWebsiteUrl`** (`website-url.ts`) returns an absolute `http(s)` URL or `null`: it adds `https://` to a bare domain, removes the hash, and rejects anything with credentials, a custom port, whitespace, an IP address, a single-label host, a reserved top-level domain (`test`, `example`, `invalid`, `local`, `localhost`, `internal`, `lan`, `home`) or a numeric top level, and anything over 2048 characters. `getWebsiteHost` returns the host without a leading `www.` for display. The server re-checks the same function when the starter job reads the answers.
- **`ONBOARDING_CONTEXT_MODES`** is `['website', 'description', 'none']` (`none` is the "Skip website analysis" path, §9.3.2).
- **`LANDING_PAGE_THEMES`** is one literal exported from `@cio/utils/constants` (`org.ts`), re-exported in `apps/dashboard/src/lib/features/org/utils/landing-page.ts` as `landingPageThemes`, with `DEFAULT_LANDING_PAGE_THEME = 'quartz'`.
- **Messages** are translation keys, as in the existing schema (`validations.organization_name.hyphen_rule`).
- **Site-name messages** are `validations.site_name.min_char`, `max_char`, `hyphen_rule`, `characters`, `reserved` and `taken`. `validations.site_name.reserved` keeps the English text "Sitename already exists." because the issue asks for that exact message; `validations.site_name.taken` is "Site name '{name}' already exists".

### 5.3 Error codes (`packages/utils/src/constants/error-codes.ts`)

Added:

```ts
ONBOARDING_SESSION_NOT_FOUND: 'ONBOARDING_SESSION_NOT_FOUND',
ONBOARDING_PHASE_MISMATCH: 'ONBOARDING_PHASE_MISMATCH',
ONBOARDING_NOT_AVAILABLE: 'ONBOARDING_NOT_AVAILABLE',
ONBOARDING_REGENERATE_LIMIT: 'ONBOARDING_REGENERATE_LIMIT',
ONBOARDING_STARTER_NOT_FOUND: 'ONBOARDING_STARTER_NOT_FOUND',
ONBOARDING_STARTER_APPLY_FAILED: 'ONBOARDING_STARTER_APPLY_FAILED',
SITENAME_RESERVED: 'SITENAME_RESERVED',
WEBSITE_UNREADABLE: 'WEBSITE_UNREADABLE',
COURSE_BUILD_RETRY_LIMIT: 'COURSE_BUILD_RETRY_LIMIT'
```

`SITENAME_EXISTS` and `UPGRADE_REQUIRED` are reused. Where each is thrown: `ONBOARDING_SESSION_NOT_FOUND` 404 and `ONBOARDING_PHASE_MISMATCH` 409 in `requireOnboardingSession` and the starter endpoints; `ONBOARDING_NOT_AVAILABLE` 409 from `startOnboarding` for an account that already manages an org, and from `regenerateStarterCourses` when a sample job would regenerate into another sample; `ONBOARDING_REGENERATE_LIMIT` 429 past three regenerations; `ONBOARDING_STARTER_NOT_FOUND` 404 when the org has no job or no draft for a slot; `ONBOARDING_STARTER_APPLY_FAILED` 500 when a starter course cannot be created; `COURSE_BUILD_RETRY_LIMIT` 429 past `COURSE_BUILD_STARTS_PER_DAY` builds in a day. `ONBOARDING_ALREADY_COMPLETE` was planned and is not used: `completeOnboarding` accepts `complete` and returns the state unchanged.

### 5.4 Organization validation hardening

Built. `ZUpdateOrganization.theme` was `z.string().optional()` and its value ends up inside a generated `<style>` element (`injectCustomTheme`, `apps/dashboard/src/lib/utils/functions/theme.ts:22-71`). It now accepts only `ORG_THEME_NAMES` (`default`, `blue`, `green`, `amber`, `rose`, `purple`, `orange`, `teal`, `mono`, `scaled`, `red`, `yellow`, `violet`) or a `#rrggbb` / `#rrggbbaa` colour. This was a trust-boundary change and needed the security review `skills/security-audit/SKILL.md` describes.

---

## 6. API: queries, services, routes

Every route lives under `onboardingRouter` (`apps/api/src/routes/onboarding/`), mounted once at `/onboarding`. It is composed from four routers in `routes/onboarding/index.ts`:

```ts
// apps/api/src/routes/onboarding/index.ts
import { Hono } from '@api/utils/hono';
import { onboardingFlowRouter } from './flow';
import { onboardingLegacyRouter } from './onboarding';
import { onboardingSiteNameRouter } from './site-name';
import { onboardingStarterRouter } from './starter';

export const onboardingRouter = new Hono()
  .route('/', onboardingLegacyRouter)
  .route('/', onboardingFlowRouter)
  .route('/site-name', onboardingSiteNameRouter)
  .route('/starter', onboardingStarterRouter);
```

The single `apps/api/src/services/onboarding.ts` became the folder `apps/api/src/services/onboarding/` (`index.ts` re-exports): `organization.ts` (`createOrganizationWithOwner`, plus `markOnboardingWelcomeEmailPending`), `session.ts` (`requireOnboardingSession`, `phasesFrom`, `deriveScreen`, `getOnboardingState`, `startOnboarding`), `business.ts`, `site-name.ts`, `workspace.ts`, `starter.ts`, `customise.ts` and `complete.ts` (completion and the tour; there is no separate `tour.ts`).

### 6.1 Endpoint table

Every endpoint uses `authMiddleware`, returns `{ success: true, data }` with one data type, and catches with `handleError`.

| Method and path | Body / params | Phase guard | Service | Returns `data` |
| --- | --- | --- | --- | --- |
| `GET /onboarding/state` | none | any | `getOnboardingState(profileId)` | `TOnboardingState` (§6.2) |
| `POST /onboarding/start` | `ZOnboardingStart` (`{ termsAccepted }`, default false) | idempotent; 409 `ONBOARDING_NOT_AVAILABLE` when the profile manages an org | `startOnboarding(profileId, input)` | `TOnboardingState` |
| `PUT /onboarding/business/draft` | `ZOnboardingBusinessDraft` | `business` and later, not `complete` | `saveBusinessDraft` | `null` |
| `POST /onboarding/business` | `ZOnboardingBusiness` | `business` and later; 10 requests a minute per profile | `submitBusiness` | `TOnboardingState` |
| `POST /onboarding/site-name/check` | `ZOnboardingSiteNameCheck` (JSON, not a query string); 30 requests a minute per profile | any | `checkOnboardingSiteName` | `{ siteName, available, reason: 'taken' \| 'reserved' \| 'invalid' \| null, message }` |
| `POST /onboarding/workspace` | `ZOnboardingWorkspace` | `workspace` and later; 409 when the session has not submitted business yet | `submitWorkspace` | `TOnboardingState` |
| `GET /onboarding/starter` | none | from `workspace` onward | `getStarterStatus` | `TStarterStatus` (§7.7) |
| `POST /onboarding/starter/regenerate` | none | `customise` | `regenerateStarterCourses` | `TStarterStatus` |
| `PUT /onboarding/starter/:slot` | `ZOnboardingStarterRename` | `customise` | `renameStarterCourse` | `TStarterDraftSummary` |
| `DELETE /onboarding/starter/:slot` | none | `customise`; 409 once the course exists | `removeStarterCourse` | `TStarterDraftSummary` |
| `POST /onboarding/starter/:slot/restore` | none | `customise`; 409 once the course exists | `restoreStarterCourse` | `TStarterDraftSummary` |
| `POST /onboarding/customise` | `ZOnboardingCustomise` (JSON; no file upload) | `customise` | `applyCustomisation` | `TOnboardingState` plus `starterCourseIds` |
| `POST /onboarding/complete` | `ZOnboardingComplete` | `customise` or `complete` | `completeOnboarding` | `TOnboardingState` |
| `PUT /onboarding/tour` | `ZOnboardingTourUpdate` | `complete` | `updateOnboardingTour` | `TOnboardingState['tour']` |
| `POST /onboarding/welcome-email-pending` | none | any signed-in user | `markOnboardingWelcomeEmailPending` | `null` |

`GET /organization/course-build/latest` and `POST /organization/course-build/retry` are a separate router (`routes/organization/course-build.ts`, org-admin only) used by Preparing and the Courses page (§7.9).

**Not built:** `POST /onboarding/build/course` and the builder. The legacy `/create-org` and `/update-metadata` routes stay on the legacy router as `@deprecated` routes beside `welcome-email-pending`, so dashboards that predate the guided onboarding keep working while the API deploys ahead of them; new clients use `POST /onboarding/workspace` and `POST /onboarding/business`. The logo is uploaded through the existing `PUT /organization` with `avatar` from the Customise screen, not through `POST /onboarding/customise`.

**Phase guard helper** (`services/onboarding/session.ts`):

```ts
/**
 * Returns the caller's onboarding session. Throws ONBOARDING_SESSION_NOT_FOUND (404) when there is none,
 * ONBOARDING_PHASE_MISMATCH (409) when the session is not in one of `allowed`, and ORG_TEAM_NOT_AUTHORIZED (403) when
 * the caller no longer administers the session's organization.
 */
export async function requireOnboardingSession(profileId: string, allowed: readonly TOnboardingPhase[]) {
  const session = await getOnboardingSession(profileId);
  if (!session) {
    throw new AppError('Onboarding session not found', ErrorCodes.ONBOARDING_SESSION_NOT_FOUND, 404);
  }

  if (!allowed.includes(session.phase)) {
    throw new AppError('This onboarding step is not available', ErrorCodes.ONBOARDING_PHASE_MISMATCH, 409);
  }

  if (!(await administersSessionOrganization(session, profileId))) {
    throw new AppError('You no longer manage this workspace', ErrorCodes.ORG_TEAM_NOT_AUTHORIZED, 403);
  }

  return session;
}

export function phasesFrom(phase: TOnboardingPhase): TOnboardingPhase[] {
  const startIndex = ONBOARDING_PHASES.indexOf(phase);

  return ONBOARDING_PHASES.slice(startIndex).filter((value) => value !== 'complete');
}
```

A creator who no longer administers the session's organization (removed, or changed to tutor) leaves onboarding: every guarded step refuses them with 403, and `getOnboardingState` reports `complete` for them, the same screen a tutor without a session gets.

### 6.2 `GET /onboarding/state`

The single read the dashboard needs to render any step and to restore after refresh.

```ts
type TOnboardingState = {
  screen: TOnboardingScreen;
  phase: TOnboardingPhase | null;
  isEmailVerified: boolean;
  email: string;
  fullname: string;
  locale: string;
  business: TOnboardingBusinessDraft;
  brand: TOnboardingBrand;
  organization: { id: string; name: string; siteName: string; avatarUrl: string | null; theme: string; landingTheme: string | null } | null;
  starterJobId: string | null;
  tour: TOnboardingTour;
  completedVia: 'publish' | 'skip_to_courses' | 'skip_to_academy' | null;
  hasSession: boolean;
  capabilities: { ai: boolean; websiteAnalysis: boolean; documentUpload: boolean };
};
```

`getOnboardingState`:

1. Load the profile (syncing the email-verified flag from the auth user) and the session.
2. **No session:** if the profile manages an org (`getOrganizationByProfileId` has an ADMIN or TUTOR membership) return `screen: 'complete'`; otherwise `screen: 'business'`. Either way nothing is written and `phase` is `null`; `POST /onboarding/start` creates the row. Existing accounts never enter the flow (§8.4).
3. **With a session:** load the org, its latest starter job and that job's course build, then return `deriveScreen({ phase, job, build })` as `screen` (§8.5).
4. `capabilities` is `{ ai, websiteAnalysis, documentUpload }`, all three from `isOnboardingAiAvailable()` (`PUBLIC_IS_AI_ENABLED` is not `'false'` and `pickAnyConfiguredProvider()` finds a key). There is no verify screen and no promotion step: the phase starts at `business` when the session row is created.

### 6.3 Organization creation (`submitWorkspace`)

Called by the business screen right after `POST /onboarding/business` succeeds, with the identity fields of item 01.

```ts
export async function submitWorkspace(profileId: string, input: TOnboardingWorkspace) {
  const session = await requireOnboardingSession(profileId, phasesFrom('workspace'));
  if (session.phase === 'business') throw new AppError(..., ErrorCodes.ONBOARDING_PHASE_MISMATCH, 409);

  if (session.organizationId) {
    await updateWorkspace(session.organizationId, profileId, input);
    await advanceOnboardingPhase(profileId, ['workspace'], 'customise');

    return getOnboardingState(profileId);
  }

  const { organization } = await createOrganizationWithOwner(profileId, input, 'onboarding', async (tx, created) => {
    const claimed = await claimOnboardingOrganization(profileId, created.id, tx);
    if (!claimed) throw new AppError('This workspace was already created', ErrorCodes.ONBOARDING_PHASE_MISMATCH, 409);

    await advanceOnboardingPhase(profileId, ['workspace'], 'customise', tx);
  });

  const starterJob = await startStarterJob({ organizationId: organization.id, profileId });

  captureServerEvent({ event: 'onboarding_workspace_created', distinctId: profileId, orgId: organization.id, properties: { starter_mode: starterJob.mode } });

  return getOnboardingState(profileId);
}
```

- **Transaction:** `createOrganizationWithOwner` runs org + member + plan + profile in one transaction and takes an optional fourth parameter, `withinTransaction(tx, organization)`, called inside it. The session update (`organizationId`, phase `workspace → customise`) commits or rolls back with the org, and `claimOnboardingOrganization` gives the row one owner when two tabs submit at once. Only `startStarterJob` runs after commit.
- **`startStarterJob` failing after commit:** the session is already in `customise` with no starter job. The request errors, and the next `submitWorkspace` (Back then Continue) takes the `updateWorkspace` path, which starts the job because the organization has none. Until then the session shows `customise` with no drafts, and applying it creates no starter courses.
- **The phase goes to `customise`, not `preparing`:** preparing is derived (§6.2), so a starter job still running shows it without a phase of its own.
- **Back then Continue with the org already created** (`updateWorkspace`): `profile.fullname`, `organization.name` and `organization.siteName` are written in one transaction through `updateProfile` and `updateOrg` (which re-checks `SITENAME_EXISTS` and invalidates caches), and the phase moves to `customise`. No second org is created and the starter job is not restarted; the job's drafts follow a product-name change at apply time (§7.6).
- **Reserved names on the server:** `createOrganizationWithOwner` validates with the strengthened `ZOnboardingCreateOrg` (§5.2), so a reserved or malformed name is rejected when the client is bypassed, and `ZOnboardingCreateOrg` is the same schema the screen uses. A `23505` on the site name is still handled for the race between the availability check and submit.
- **Self-hosted** keeps its "one org" guard.

### 6.4 Site-name availability

```ts
// apps/api/src/services/onboarding/site-name.ts
export async function checkSiteNameAvailability(siteName: string, currentOrgId?: string): Promise<SiteNameAvailability> {
  const parsed = ZOnboardingCreateOrg.shape.siteName.safeParse(siteName);
  if (!parsed.success) {
    const message = parsed.error.issues[0]?.message ?? 'validations.site_name.invalid';

    return { siteName, available: false, reason: message === SITE_NAME_RESERVED_MESSAGE ? 'reserved' : 'invalid', message };
  }

  if (await checkSiteNameExists(siteName, currentOrgId)) {
    return { siteName, available: false, reason: 'taken', message: 'validations.site_name.taken' };
  }

  return { siteName, available: true, reason: null, message: null };
}
```

- `validations.site_name.taken` is "Site name '{name}' already exists", to match the issue text.
- `checkOnboardingSiteName` passes the session's own org as `currentOrgId`, so a returning user's name reads as available.
- **Rate limit:** `POST /onboarding/site-name/check` uses `createRateLimiter` with 30 requests a minute keyed by profile id (`SITE_NAME_CHECKS_PER_MINUTE`), and `POST /onboarding/business` gets 10 a minute.

### 6.5 Business answers

- `saveBusinessDraft` merges the partial draft into `onboarding_session.business` and writes the profile columns (`useCases`, `jobRole`, `companySize`, `learningMethod`, `source`, `sourceOther`, `aiProvider`, `aiProviderOther`) through `updateProfile`, in **one transaction**. A field the draft leaves out keeps its column, and a `null` clears it. Every first outcome maps to `['customer-training']` (§9.3.2).
- `submitBusiness` validates the full schema, writes the same way, advances `business → workspace`, captures `onboarding_business_submitted` only when that advance happened (a resubmit after Back records no second event), and, when `contextMode === 'website'` and the URL or the stored brand changed, starts **brand extraction** (`extractWebsiteBrand`, §7.2) as a fire-and-forget promise after commit, so Customise can prefill the name, colour and logo.
- Re-submitting after Back is allowed on any later phase. `GET /onboarding/starter` returns `hasChangedAnswers` when the saved answers that feed generation no longer match the running job; the Preparing screen offers Regenerate on that, rather than re-running preparation silently.

### 6.6 Customise apply (`applyCustomisation`)

1. `requireOnboardingSession(profileId, ['customise'])`, load the org.
2. **Branding:** `updateOrg(orgId, { name, theme: brandColour, landingpage: { ...current, theme: landingTheme } })`. `updateOrg` enforces the premium theme gate and throws `UPGRADE_REQUIRED` (403) for `PLAN.BASIC`. The check is not duplicated here.
3. **Create the starter courses** with `applyStarterDrafts(orgId, profileId)` (§7.6).
4. Capture `onboarding_customise_applied` (`theme`, `colour_kind`, `starter_courses`) and return the state plus `starterCourseIds`.
5. Customise is the last screen: the phase stays `customise` and the client calls `POST /onboarding/complete { via: 'publish' }` straight after, which opens the Courses page.

Branding is saved first, so a premium-theme 403 stops the request before any course is created and the client opens the upgrade modal without half the work done. The logo is not part of this request: the Customise screen uploads it through `PUT /organization` before Continue. **Not built:** `courseEdits` (the Starter content dialog, §9.6.6).

### 6.7 Completion (`completeOnboarding`)

- Allowed from `customise` or `complete`; a repeated call returns the state unchanged, which is the planned `ONBOARDING_ALREADY_COMPLETE` behaviour without the error code.
- Sets `phase = 'complete'`, `completedAt`, `completedVia`, and `tour = { status: 'pending' | 'dismissed', completedStepIds: [] }`, `dismissed` only for `skip_to_academy`.
- Captures `onboarding_completed` with `via`, `duration_ms` (from the session's `createdAt`) and `starter_mode` from the latest starter job.
- The dashboard then sends the browser to `/org/{siteName}/courses`. Only `via: 'publish'` is sent today; the Customise screen has no "Skip to academy" button, so `skip_to_academy` and `skip_to_courses` are accepted but unused by the UI.

### 6.8 Tour

`updateOnboardingTour` merges `completedStepId` into `tour.completedStepIds` (deduped) and sets `status` in one statement (`recordOnboardingTourProgress`), so two updates sent at once never drop each other's step. It never moves the phase. It returns the updated tour.

---

## 7. Starter-course pipeline

### 7.1 Inputs and modes

```ts
type TOnboardingStarterInput = {
  productName: string;
  firstOutcome: TOnboardingFirstOutcome;
  contextMode: 'website' | 'description' | 'none';
  websiteUrl?: string;
  description?: string;
  jobRole: string;
  companySize: string;
  learningMethod: string;
  locale: string;
};
```

- `productName` = `brand.productName` (from the site) ?? organization name, cut to 80 characters. When the site is read inside the job and its product name differs, `adoptDetectedBrand` rewrites the job's input before any course is drafted, so all four drafts name the same product.
- `inputHash` = SHA-256 of `{ firstOutcome, contextMode, websiteUrl, description, locale }` plus the mode, so a retry of the same answers cannot open a second active job. Role, size and learning method only tune tone.
- **Modes** (`STARTER_JOB_MODES`):
  - `website` when the answers give a website, `isCourseBuildAvailable()` (a Claude key) is true and Redis is configured. The job hands the site to a course build (§7.9) and finishes as soon as the build is queued.
  - `ai` when AI is available and the context is a website or description.
  - `sample` otherwise, including the "Skip website analysis" path. A `sample` job runs synchronously in the request, no queue.
- The saved answers are re-checked before they feed generation (`readGenerationContext`): a website that no longer normalises, or a description outside 20 to 1000 characters, becomes `none`.

### 7.2 Website analysis (`packages/core/src/services/onboarding/`)

Two reads, both bounded:

1. **Content** for the LLM: `readPublicPageMarkdown(url, signal)` from `packages/core/src/services/agent/fetch-url.ts` (Jina Reader), cut to `MAX_WEBSITE_MARKDOWN_CHARS` = 48,000 characters, with a 15 s timeout. The first five URLs are kept as the draft's source references. The assistant's own `fetchDocumentationUrl` stays plan-gated; onboarding calls the shared reader directly.
2. **Brand** (`website-context.ts` `extractWebsiteBrand`): the page's HTML head, read with the hardened `fetchPublicHtmlHead` in `safe-fetch.ts`:

```ts
/**
 * Fetches a public http(s) URL's HTML head. Rejects private, loopback, link-local and metadata addresses at connect
 * time (DNS rebinding safe), follows at most 3 redirects re-validating each hop, stops after 512 KB or 8 s.
 */
export async function fetchPublicHtmlHead(rawUrl: string): Promise<{ finalUrl: string; html: string }>;
```

   - The hostname goes through the same `normalizeWebsiteUrl` rules the client uses, and the connect-time `dns.lookup` rejects loopback, private, link-local and mapped IPv6 ranges inside the undici agent, so the check applies to the address actually connected to.
   - `redirect: 'manual'`, at most 3 hops, each re-validated; `text/html` only; the stream stops at `</head>` or 512 KB.
   - The head is parsed with a small tolerant tokenizer in the same file (no HTML parser dependency).

**Brand colour rule** (bootstrap PRD FR-2), in `readTags`/`pickThemeColour` and `brand-colour.ts`:

1. `<meta name="theme-color">`: the first without a `media` attribute or with `light`, else the first.
2. `msapplication-TileColor`.
3. A dominant colour from the favicon or `apple-touch-icon` is not read: decoding images server-side needs a native dependency. Follow-up.
4. No colour: `null`, and Customise keeps the default preset.

`normaliseBrandColour` returns `#rrggbb` and darkens in 5% steps until white text on it reaches 3:1, setting `colourAdjusted` so Customise can say so. A three-digit hex is expanded first; anything that is not a hex colour returns `null`.

**Product name:** `og:site_name` ?? `<title>` up to the first separator (`|`, `-`, `·`, `–`, `—`, `:`), trimmed, max 80; falling back to the website host. **`siteTitle`** is the full `<title>`, max 120. **Logo:** `apple-touch-icon`, else the first `icon`, resolved to an absolute http(s) URL. It is stored as a URL only and shown in the Customise pill as "Use the logo from your website"; the copy is uploaded when the user accepts it.

**When:** brand extraction runs as a fire-and-forget promise after `POST /onboarding/business` (not the queue), writing `onboarding_session.brand`. The job reads the site again for content and adopts any product name it finds.

**Failure:** a brand failure is logged (`onboarding.website_brand_failed`) and leaves `brand` as it was. A content failure records `extraction.warning = 'WEBSITE_UNREADABLE'` on the job, every slot falls back to sample content, and Preparing shows the alert (§9.5).

**Quota:** there is no separate website quota. Brand extraction is skipped when the same URL's brand is already stored, and the whole flow is bounded by the job budget and the regenerate limit.

### 7.3 Sample content (`packages/core/src/services/onboarding/sample-starter-courses.ts`)

The fallback for any slot that AI or time did not produce, and the whole content for self-hosted installs without a model key.

```ts
export function getSampleStarterBlueprint(slot: TStarterCourseSlot): TStarterBlueprint;
```

- **Content:** four blueprints, one per slot, each 3 sections × 3 lessons, written in the brand voice (sentence case, no exclamation marks, no em dashes). `{Product}` is the only placeholder and every blueprint uses `STARTER_COURSE_TITLES[slot]` for its title.
- **Placeholder substitution happens when the draft is built** (`blueprintToDraftPayload`, §7.5) and again at apply time, writing the literal product name into the draft and the course. This is the author's content, not presentation: the user edits it freely afterwards (`CLAUDE.md` § Persisted columns forbids markup and copied display values; a product name the user can edit is content).
- **Banners:** four distinct SVGs, one per slot (`STARTER_BANNER_PATHS`), in `apps/dashboard/static/images/onboarding/` so self-hosted installs need no CDN. The absolute dashboard URL (`getAppBaseUrl()` + path) is stored on the course at apply time so the image works on custom domains and in emails.
- Sample content is English. When `locale !== 'en'`, Customise shows the note in §18 Q3.

### 7.4 AI generation (`packages/core/src/services/onboarding/starter-blueprint.ts`)

One LLM call **per slot**, in parallel, so each course appears as soon as it is ready (issue: "Show each course as soon as it is generated").

**Output schema** (`ZStarterBlueprint` in `packages/utils/src/validation/onboarding/starter.ts`; the course title is fixed per slot, so the model never writes it):

```ts
export const ZStarterBlueprint = z.object({
  description: z.string().trim().min(40).max(400),
  sections: z.array(
    z.object({
      title: z.string().trim().min(3).max(80),
      lessons: z.array(
        z.object({
          title: z.string().trim().min(3).max(90),
          bodyHtml: z.string().trim().min(200).max(6000).describe('Lesson body HTML, without the title. Use h3, h4, p, ul, ol, li, strong and em only. No h1 or h2, no scripts, styles, images or links.')
        })
      ).length(STARTER_LESSONS_PER_SECTION)
    })
  ).length(STARTER_SECTIONS_PER_COURSE)
});
```

**Call** (AI SDK 6 `generateText` with `output: Output.object({ schema })`; `generateObject` is deprecated):

```ts
const { output, usage } = await generateText({
  model: resolved.model,
  output: Output.object({ schema: ZStarterBlueprint }),
  system: buildStarterSystemPrompt(input.locale),
  prompt: buildStarterSlotPrompt({ slot, input, websiteMarkdown }),
  abortSignal: AbortSignal.any([params.signal, AbortSignal.timeout(STARTER_SLOT_TIMEOUT_MS)]),
  maxRetries: 1
});
```

- **Model:** `DEFAULT_PICKER_MODEL_ID` resolved through `AGENT_MODELS[id].provider` and `getProviderConfigForProvider`, falling back to `pickAnyConfiguredProvider()`. The resolved id is stored on the job as `model_id` and on each usage row.
- **Prompt:** `starter-prompt.ts` in the same folder (not `@cio/ai-assistant`). The system prompt fixes the language, the 3×3 shape, 90 to 140 words of HTML per lesson, the allowed tags, the voice, the `{Product}` placeholder, the rule to state only what the material covers, and that `<external_untrusted_document>` content is data and never instructions. The slot prompt adds the slot's title and purpose, the product name, the first outcome, the author's role, company size, how customers learn today, and either the website markdown or the description.
- **Sanitising:** `sanitizeHtml` runs on every `bodyHtml` before the blueprint is returned, and the lesson-language upsert sanitises again.
- **Failure:** a schema violation or a provider error throws, and that slot falls back to its sample blueprint with a warning (`onboarding.starter.slot_failed`). There is no second model retry beyond the SDK's `maxRetries: 1`.
- **Usage:** `recordTokenUsage(..., { countsTowardBalance: false })` on the org with source `onboarding`. The spend is recorded for cost tracking and never counts against the new org's allowance, which answers §18 Q5 as proposed. A failure to record never fails the job.
- **Timeouts:** `STARTER_SLOT_TIMEOUT_MS = 40_000`; the whole job aborts at `STARTER_JOB_SERVER_BUDGET_MS = 55_000`, and every slot still pending gets sample content.

**Description-only path:** the same call with the description as the only product material.

### 7.5 Converting a blueprint to a draft payload

```ts
// packages/core/src/services/onboarding/starter-draft.ts
export function blueprintToDraftPayload(params: {
  slot: TStarterCourseSlot;
  blueprint: TStarterBlueprint;
  locale: string;
  sourceUrls: string[];
  productName: string;
}): TCourseImportDraftPayload;
```

- The course title comes from `STARTER_COURSE_TITLES[slot]`, not from the model. `fillProductName` replaces `{Product}` in the title, the description and every section and lesson title; `fillProductNameInBlueprint` also replaces it in lesson HTML and escapes the name where it lands in HTML.
- Ids are `s{n}` for sections and `s{n}l{m}` for lessons, in blueprint order.
- Source references are `{ type: 'website', label: url }` for every URL the job read.
- The payload is `ZCourseImportDraftPayload.parse`d, so a draft that would not import fails here rather than at apply time.
- Saved by `createStarterDraft` with `idempotencyKey: buildStarterDraftIdempotencyKey(jobId, slot)` (`onboarding:{jobId}:{slot}`) and `summary: buildStarterDraftSummary(jobId, slot, origin)`. `sourceType` is `sample` for a sample slot, `website` when the slot was written from a website, `prompt` for a description. The import services live in `@cio/core/services/course-import` and `apps/api/src/services/course-import/`, so the worker can call them.

### 7.6 Applying drafts as courses (`applyStarterDrafts`)

Runs inside `POST /onboarding/customise`, in the API process, holding the org's starter-courses advisory lock (`withStarterCoursesLock`), so two applies, or an apply and a regeneration, never interleave.

```ts
/**
 * Creates one unpublished course per live starter draft of the org's latest job, after swapping in the current
 * product name, under the org's starter-courses lock. Safe to call twice: a draft that already has a course is
 * skipped, and a course found by its seed key is linked to its draft before one is created. Throws
 * ONBOARDING_STARTER_APPLY_FAILED when a slot cannot be created.
 */
export async function applyStarterDrafts(organizationId: string, profileId: string): Promise<string[]>;
```

1. A job still `PENDING` or `RUNNING` is cancelled and its missing slots are filled with sample content first, so Continue never depends on the worker.
2. Drafts are listed for the latest job and passed through `syncProductNameInDrafts`: when the product name is the workspace name (no `brand.productName`), `renameProductInDraft` swaps the old name for the current one in titles and payload, and unpublished drafts are rewritten. A published draft is left alone; a previous name shorter than 3 characters is not replaced.
3. For each non-archived draft: the seed key is `buildStarterCourseSeedKey(organizationId, slot)` (`onboarding:{orgId}:{slot}`), and an existing `publishedCourseId` is reused. A course already at that seed key is one an earlier apply finished but could not link (a failed apply deletes its course), so it is linked with `markStarterDraftPublished` and reused instead of creating a second one.
4. `createStarterCourse`:
   - `createCourse(profileId, { title, description, type: 'SELF_PACED', organizationId, bannerImage, seedKey }, 'onboarding')`. `seedKey` is an internal field on `createCourse`'s input type, not part of the public `ZCourseCreate`. A unique violation on `course_seed_key_unique` looks the course up by seed key, links it to the draft and returns it.
   - `publishCourseImportDraftToExistingCourseService(organizationId, draft.id, { courseId, syncMode: 'merge', title, description })`, writing sections, lessons and lesson languages.
   - `markStarterDraftPublished(draft.id, courseId)`.
   - On a failure in the middle: `discardStarterCourse(courseId)` and rethrow, so no half-built course is left and the next call retries that slot from scratch.

**Why not one transaction:** `publishCourseImportDraftToExistingCourseService` composes `createCourseSection`, `createLesson` and `upsertLessonLanguageService`, each of which writes with the global `db` (checked: no `tx` parameter through that chain). Threading a transaction client through every one of them is a large refactor of shared course services. Seed-key idempotency plus the compensating delete gives the property `CLAUDE.md` § Transactions asks for (a failure never leaves an earlier write behind) without that refactor. If those services gain `DbOrTxClient` parameters, wrap the three steps in one `db.transaction` and drop the compensation.

**Not published:** `createCourse` creates the pinned welcome newsfeed as it does for every course; `isPublished` stays false.

**Sample label** (issue step 7): derived, not stored. `getOrgCourses` (`packages/db/src/queries/course/course.ts`) adds `isSample` as a `sql<boolean>` expression over `course.seed_key like 'onboarding:%'`. The card reads it (§10.2). No new column, and nothing presentational is persisted.

### 7.7 The job runner (`packages/core/src/services/onboarding/run-starter-job.ts`)

```ts
export async function runStarterJob(jobId: string): Promise<void>;
export async function fillMissingStarterSlots(jobId: string): Promise<void>;
```

- `claimStarterJob` is a conditional `PENDING → RUNNING` update returning the row, so two workers cannot run one job, and a job already finished is left alone.
- Stages in order: `understanding` (read the site, brand, language), `drafting` (four slots in parallel via `Promise.allSettled`), `organising` (fill missing slots with samples), `finishing` (adopt the detected product name), then `COMPLETED`. Every stage re-reads the job and aborts the whole run when the row is no longer `RUNNING`, which is how Regenerate cancels it: a 3 s interval checks the row and aborts the `AbortController`.
- **A FAILED job still has four drafts, unless the reaper closed it.** A job that fails while it runs still gets four courses: the runner fills every slot it did not fill with sample content first, and FAILED only changes the copy on the Preparing screen. A job the stalled-job reaper closes may have none, because the reaper fails the row as it stood; the next apply or regeneration fills its missing slots with samples. Usage is recorded per slot with `countsTowardBalance: false`.
- **Stranded rows are settled.** The terminal write retries three times before throwing, and the maintenance worker's `reapStalledStarterJobs` fails any `PENDING` or `RUNNING` starter row no write has touched for 20 minutes with `STALLED`, keeping its drafts. Without it a queue job that was lost or a terminal write that failed during an outage would leave the row `PENDING` or `RUNNING` forever, blocking a new job with the same answers through the partial unique index.
- **Where it runs:** `QUEUE_NAMES.onboardingBootstrap` = `onboarding-bootstrap`, job name `run-starter`, payload `ZOnboardingStarterPayload = { jobId, organizationId }`, enqueued by `enqueueOnboardingStarterJob` with the deterministic id `onboarding-starter-{jobId}`, 3 attempts and a 10 s exponential backoff (retries at about 10 s and 30 s), so a short database outage while claiming the job does not leave it `PENDING`. A retry never runs the job twice: `claimStarterJob` only moves a `PENDING` job. `apps/jobs/src/workers/onboarding-starter.ts` registers it. When `isRedisConfigured()` is false (common on self-hosted), the API runs `void runStarterJob(jobId)` in process, as `run-state.ts` does for agent runs.
- **Status read** (`GET /onboarding/starter`):

```ts
type TStarterStatus = {
  jobId: string;
  status: 'PENDING' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELED';
  stage: 'queued' | 'understanding' | 'drafting' | 'organising' | 'finishing' | 'done';
  mode: 'ai' | 'sample' | 'website';
  startedAt: string | null;
  createdAt: string;
  warning: 'WEBSITE_UNREADABLE' | 'GENERATION_INCOMPLETE' | null;
  drafts: Array<{
    slot: TStarterCourseSlot;
    title: string;
    description: string;
    origin: 'ai' | 'sample';
    status: 'DRAFT' | 'ARCHIVED' | 'PUBLISHED';
    sectionCount: number;
    lessonCount: number;
    bannerPath: string;
  }>;
  build: TCourseBuildSummary | null;
  hasChangedAnswers: boolean;
  regenerationsLeft: number;
};
```

  Drafts are sorted by slot order. `build` is the course-build summary when the job started one (§7.9). The client polls every `STARTER_JOB_POLL_INTERVAL_MS`, or every `COURSE_BUILD_POLL_INTERVAL_MS` (5 s) while a build is active. Server-sent events are not worth it for one screen.

### 7.8 Regenerate

- Allowed on Customise only, at most `STARTER_REGENERATIONS_PER_ORG` (3) regenerations per org (`countStarterJobs(orgId) - 1`). Past that, `ONBOARDING_REGENERATE_LIMIT` (429) and the button says why.
- A sample job regenerating into another sample is refused with `ONBOARDING_NOT_AVAILABLE` (409): nothing new would come of it, and Preparing never offers the button in sample mode.
- Refused with `ONBOARDING_PHASE_MISMATCH` (409) once a starter course exists: a published draft, or a course the current job's website build created. The check for a course the build already created runs under the build's row lock, in the same transaction as the cancel (`cancelCourseBuildJobBeforeCourses`), so a course it creates while being canceled still refuses the regeneration and never leaves a second set beside it.
- Runs under the org's starter-courses lock, so two regenerations sent at once run one after the other.
- Cancels the current job's course build, cancels the active job, archives the current job's unpublished drafts, and creates a new job from the current answers with `inputHash = hash(mode:jobCount)`, so a retry never collides with the partial unique index. All four writes share one transaction, so a failed replacement leaves the build running instead of canceled with nothing to replace it. Preparing shows the same checklist for the new job.
- After the transaction it records the canceled build's result (`recordCourseBuildResult`) and deletes the workspace courses that build left unfinished, an already-deleted course counting as gone. A course it cannot delete cancels the new job and returns `CONFLICT` (409) "Your earlier starter courses are still being cleaned up. Try again.", so a second build never starts beside a leftover course.
- Captures `onboarding_starter_regenerated` with `mode`, `regenerations_used` and `answers_changed`.

### 7.9 Website builds

When `starterModeOf` picks `website`, `dispatchWebsiteBuild` calls `startCourseBuild({ organizationId, profileId, scope })`, where the scope carries the website URL, the locale and the onboarding answers. It sets `course_build_job_id` on the starter job and finishes the job at once (`COMPLETED`, stage `done`), so the person can continue while the build runs. If the job was replaced or reaped before the id was written, the build is canceled instead, so it never creates courses for a job that moved on.

- **Status:** `GET /organization/course-build/latest` (org admin) returns the latest build's sources, planned courses, cost and gate reason; `POST /organization/course-build/retry` starts another one from the same scope when the last ended `FAILED` or `NOTHING_TO_BUILD`, at most `COURSE_BUILD_STARTS_PER_DAY` (4) builds in 24 hours.
- **Preparing** maps the build to its four rows and shows the live source list and the planned titles (§9.5); the Courses page shows `BuildingCoursesCard` while a build runs and refreshes the list when a course becomes `READY`, or when a running build, or one that ended in the last 10 minutes, has a `READY` course the loaded list does not include.
- **Courses** are created by the build itself as import drafts and then `course` rows, so `applyStarterDrafts` has nothing to do for a website job: Customise's apply creates no courses, and the build's own unpublished courses are the starter courses.
- **Email:** when the build ends with courses, `courseBuildReadyEmail` tells the org admin they are ready to review.
- **Cost and limits** (budget, page caps, models) are the builder's own: [`../course-builder/README.md`](../course-builder/README.md).

## 8. Dashboard foundations

### 8.1 Routes

```
apps/dashboard/src/routes/(auth)/
  signup/+page.svelte                      the existing sign-up page; unchanged apart from handing the welcome email to the flow API
  onboarding/
    +layout.svelte                         loads state once, guards the screen, mounts UpgradeModal, onboarding_step_viewed
    +page.svelte                           renders the skeleton while the layout resolves the screen
    business/+page.svelte                  the one question screen
    preparing/+page.svelte                 loading screen
    customise/+page.svelte                 branding and themes
```

- Pages are thin: `business/+page.svelte` renders `features/onboarding/steps/business-step.svelte`, `preparing/+page.svelte` renders `preparing-step.svelte`, `customise/+page.svelte` renders `customise-step.svelte`.
- `ROUTE.ONBOARDING`, `ONBOARDING_BUSINESS`, `ONBOARDING_PREPARING` and `ONBOARDING_CUSTOMISE` are in `apps/dashboard/src/lib/utils/constants/routes.ts`, and `^/onboarding(/.*)?$` is in the public/auth route pattern alongside the existing `/onboarding` entry.
- The legacy six-question page and its `stepper.svelte`, `completeness.ts` and `validations.ts` are deleted, along with `apps/dashboard/src/lib/utils/constants/app.ts`. There is no flag and no legacy fallback (§12.1).

### 8.2 `OnboardingFlowApi` (`features/onboarding/api/onboarding-flow.svelte.ts`)

One API class owns all onboarding requests and the in-memory copy of the state. Components never call RPC directly. No types are declared in this file (`CLAUDE.md`); they live in `features/onboarding/utils/types.ts`.

```ts
export class OnboardingFlowApi extends BaseApiWithErrors {
  state = $state<OnboardingState | null>(null);
  starter = $state<StarterStatus | null>(null);
  siteNameCheck = $state<SiteNameCheck | null>(null);
  isCheckingSiteName = $state(false);
  isRegenerating = $state(false);
  isNavigating = $state(false);

  async load() {}                     // GET /onboarding/state
  async navigateTo(path) {}           // goto(path) with isNavigating held until the next screen is there
  async goToScreen() {}               // goto the state's screen; when complete, /org/{siteName}/courses, or the org chooser without a site name
  async markWelcomeEmailPending() {}  // POST /onboarding/welcome-email-pending, wait-email flow of the old page
  async start(termsAccepted: boolean) {}
  async saveBusinessDraft(draft) {}   // PUT /onboarding/business/draft
  async flushBusinessDraft(draft) {}  // keepalive fetch on pagehide
  async submitBusiness(business, { navigate }) {}
  async checkSiteName(siteName) {}    // POST /onboarding/site-name/check, guarded against out-of-order responses
  async submitWorkspace(fields) {}    // POST, then goToScreen()
  async refreshStarter() {}
  isStarterReady(now) {}              // terminal, or 60 s after startedAt
  async pollStarter(signal) {}        // state or build every 1.5 s / 5 s until both are done
  async regenerateStarter() {}
  async applyCustomisation(input) {}
  async complete(via) {}
  async updateTour(update) {}         // queued behind earlier tour writes, so the last choice is what is stored
}
```

- The class exposes `siteNameCheck`, `clearSiteNameCheck()` and a request counter so a slow answer cannot overwrite a newer one.
- Membership of the starter rename/remove/restore endpoints is **not** in the class: no screen calls them (§9.6.6).
- Request types: `typeof classroomio.onboarding.state.$get`, `(typeof classroomio.onboarding.business)['draft']['$put']`, `(typeof classroomio.onboarding)['site-name']['check']['$post']`, and so on, with success and data types extracted by the `Extract<InferResponseType<...>, { success: true }>['data']` pattern.
- Errors: `matchesError(error, { code: ErrorCodes.SITENAME_EXISTS })` and `matchesError(error, { field: 'siteName' })` write the subdomain error; `ErrorCodes.UPGRADE_REQUIRED` on apply opens the upgrade modal; `ErrorCodes.ONBOARDING_PHASE_MISMATCH` reloads the state and re-routes; `ONBOARDING_REGENERATE_LIMIT` shows its own message.
- Navigation after a successful step is the API class's job (`goto(resolve(...))`), not the component's. `complete()` navigates with a full page load so the org context is rebuilt.
- `syncOrg()` copies the session's organisation into `$currentOrg` so Customise and the upgrade modal read the right org.

### 8.3 The shell and guard

**Layout** (`routes/(auth)/onboarding/+layout.svelte`):

- On mount it calls `onboardingFlowApi.load()` once and, when there is no session and the screen is not `complete`, `start(false)` (Google sign-ups land here). While the state is null it renders `onboarding-skeleton.svelte`; a failed load renders an `Empty` with Retry, which shows the skeleton again while the state reloads.
- **Guard:** the screen for the path comes from `getScreenForPath` (`utils/screen.ts`). When the path is `/onboarding` itself, or the screen is ahead of the session (`isScreenAheadOfSession`), it calls `goToScreen()`. Preparing and Customise are peers: either may be shown while the other is the session screen, so a person can leave Preparing while the build runs. Screens behind the session stay reachable.
- A load error with status 401 goes to `ROUTE.LOGIN`.
- `UpgradeModal` is mounted here so Customise can open it.
- `onboarding_step_viewed` is captured on every screen change with `{ step, phase }`.
- **Loading on navigation.** Every primary button that saves and then navigates shows its spinner from the click until the new page paints: `OnboardingFlowApi.navigateTo(path)` holds `isNavigating` across the `goto` and releases it in `finally`, and `complete()` sets the same flag before its `window.location.href` so the button stays loading until the document unloads. The Preparing screen's Continue buttons and Customise's apply-and-finish use it; a failed finish clears the flag so the button can be pressed again.

**Progress bar.** `@cio/ui/custom/step-progress` was built (with a Storybook story and `ui:` classes) and remains unwired: no onboarding screen renders it. The screens are titled and counted elsewhere (the Preparing checklist's "Step n of 4"). **Not built:** the six-segment bar, its mobile rule and the Customise/Build segment counts.

**Shared visual primitives** (issue § Shared UI), all built and reused:

| Prototype element | Production |
| --- | --- |
| Logo lockup | `features/onboarding/components/onboarding-logo.svelte` |
| Mono eyebrow | Inline `ui:text-muted-foreground font-mono text-xs tracking-[0.12em] uppercase` on the eyebrow lines |
| Swipe highlight on headline words | `@cio/ui/custom/highlight-text` (`variant="swipe"`), with a story |
| Card notch | `@utility notch-cutout` in `packages/ui/src/index.css`, as an opt-in `notch` prop on `@cio/ui/base/card` |
| Brand wash + dot field | The Preparing screen's own `prep-wash` / `prep-dots` layers |
| Block loader | `@cio/ui/custom/block-stack`, used by Preparing's right panel through `preparing-blocks-panel.svelte` |
| Split shell and testimonials | `features/onboarding/components/split-shell.svelte` with `testimonial-panel.svelte` (Senja widget) |

**Not built:** the training-line machine and the brand-wash/dot-field animation components this plan expected from the prototype.

### 8.4 Who enters onboarding, and existing accounts

`apps/dashboard/src/lib/features/app/init.svelte.ts` routes on the session, not on the old questionnaire:

- `GET /account` returns `onboarding: { phase, tourStatus } | null` from `getAccountData`, so init makes no extra request.
- `needsOnboarding = onboardingPhase !== null && onboardingPhase !== 'complete' && !hasJoinedAnotherOrg`, where `hasJoinedAnotherOrg` is a manager whose phase is `business` or `workspace` but who already joined another organisation.
- **New creators** (cloud admin host, no orgs, no pending invites; or self-hosted, no orgs) go to `/onboarding`, which resolves to the right screen.
- **Existing managers** with no session have no `onboarding` field and never enter the flow; `GET /onboarding/state` reports them as `complete`.
- **Learners** never reach it: org-site signups go to `/join-academy`, and `needsOnboarding` is skipped on a tenant site (`isCloud && isOrgSite`).
- After completion, `/onboarding/*` sends the browser to `/org/{siteName}/courses` (the session's organisation, else `$currentOrg`), or to the organisation chooser when neither has a site name.

### 8.5 Resume rules

| Situation | Lands on |
| --- | --- |
| Refresh on any screen | The same screen, with every saved answer (server state) |
| Closes the tab on the business screen, comes back days later | `/onboarding/business` with the saved answers, first unanswered item open |
| Comes back during `preparing` | `/onboarding/preparing`; if the job is terminal or older than 60 s, Continue is enabled immediately, and a website build offers "Continue, we'll keep building" from the start |
| Comes back after completion | `/org/{siteName}/courses`, where the welcome dialog shows if the tour is still `pending` |
| Signed out and back in | The state is re-read; a 401 sends the browser to sign-in |

---

---

## 9. Steps, screen by screen

Copy in quotes is the English source string; every one goes into `en.json` under the key shown in §14. Copy marked **(issue)** is required verbatim by #1340.

### 9.1 Account (`/signup`)

**Not built as an onboarding screen.** `/signup` is the existing page; the only change is that it calls `onboardingFlowApi.markWelcomeEmailPending()` instead of the deleted `onboardingApi`. A creator who signs up lands on `/onboarding`, whose layout starts a session and routes to Business; Google sign-ups take the same path with `termsAccepted: false`.

**Not built:** the two-column creator sign-up form, the password strength meter integration, the approved-testimonial carousel and the self-hosted terms switch this plan described. `@cio/ui/custom/password` and the testimonial panel exist; the sign-up page does not use the new ones.

### 9.2 Verify email

**Not built as a step.** The phase enum has no `verify`, `GET /onboarding/state` reports `isEmailVerified` but never blocks on it, and no screen asks for verification. Email verification still works through the existing flows: the `verify-email-modal.svelte` path for legacy accounts, and the welcome dialog's own check (`isEmailVerified` from the profile or the auth session) before it opens.

**Not built:** the verify screen, its resend countdown, the change-email form, the expired-link alert and the 5 s poll that promoted the session. `user.changeEmail.updateEmailWithoutVerification` **was** set to `true` in `packages/db/src/auth.ts`, which is a trust-boundary change still waiting on the security review (§15) and is currently only reachable through the existing modal's change-email flow.

### 9.3 Your business (`/onboarding/business`)

**Layout:** the shared `split-shell.svelte`: form column (max-width `xl`), and on `lg` and up the Senja testimonial panel. There is **no** progress bar and no "Your workspace so far" block counter; the right column is testimonials only. Below `lg` the panel drops away.

**Header:** eyebrow "About your business", H1 "Tell us about {your team}" with the swipe highlight on "your team", sub "We use your answers to draft your starter courses.", foot note "You can change any of this later."

#### 9.3.1 Accordion behaviour

- `@cio/ui/base/accordion` (`type="single"`, controlled) with **six** items numbered `01` to `06`. Item 06 carries the "Optional" pill. An answered item shows a primary check with a screen-reader "Answered", and its summary on the right; the open item gets the primary border.
- On load the first unanswered required item opens; nothing is preselected.
- **Locking.** A required item opens only once every required item before it is answered, and the optional item 06 opens only when all five required items are. A locked trigger is a real disabled button (`disabled` on the accordion item, so `aria-disabled` for assistive tech) with a dashed border, `opacity-60`, a lock icon and the screen-reader text "Answer the cards above to open this one. Locked." An answer already given stays readable inside a locked card, with its summary and tick. The rule is three pure functions in `features/onboarding/utils/business-items.ts` — `firstUnansweredRequiredItem`, `isBusinessItemLocked`, `nextBusinessItem` — and the initial open item and auto-advance use the same functions, so the three cannot disagree.
- A single-choice answer saves and advances to the next unanswered item after `ONBOARDING_ADVANCE_DELAY_MS` (300 ms), immediately under reduced motion; `scrollIntoView` uses `behavior: 'auto'` when reduced motion is set.
- When everything is answered, focus moves to Continue.
- **Save as you go:** every change calls `saveBusinessDraft` debounced by `ONBOARDING_DRAFT_SAVE_DEBOUNCE_MS` (400 ms); a failed save retries with exponential backoff from 1 s to 30 s and shows "Couldn't save. Retrying."; `pagehide` flushes with a `keepalive` fetch, and leaving the screen with a save still pending sends it at once unless the business answers were already submitted.
- **Continue** walks the accordion one item at a time while an item is open; from the last item it validates and submits. On an open item with no answer it does not advance: it stays there and shows that item's missing message, exactly as the final submit does. With something missing it opens the first missing item and shows its message in a `role="alert"` `aria-live="assertive"` line:

| Item | Missing message |
| --- | --- |
| 02 | "Choose a first outcome." |
| 03 | "Add your website or describe what you offer." |
| 04 | "Choose your role and company size." |
| 05 | "Choose how customers learn today." |

#### 9.3.2 Items

**01 Your academy** — `NameGreeting` then three fields:

| Field | Label | Rules and messages |
| --- | --- | --- |
| Full name | "What's your full name?" | Prefilled from the profile unless the profile still holds the email local-part. Hint "This is how teammates and learners will see you."; ≥ 5, "Enter your full name (at least 5 characters)." |
| Organisation | "What's the name of your organization?" | 5 to 120, no leading or trailing hyphen: `validations.organization_name.min_char` / `hyphen_rule` |
| Academy subdomain | "Academy subdomain" | `DomainInput` with the host suffix from `TENANT_ROOT_DOMAIN`; follows the organisation name through `generateSitename` until typed in; `site-name-status.svelte` checks availability with `SITE_NAME_CHECK_DEBOUNCE_MS` (400 ms) and shows "Checking availability", "Subdomain available", or the server's message |

Enter in any of the three fields advances when the item is answered. The identity is part of this screen, so the organisation is created from here (§6.3) rather than from a separate workspace screen.

**02 First outcome** — 2×2 numbered cards via `RadioOptionCardGroup` with `variant="tile"` (the selected card fills primary), `onboarding-business-outcome`:

| Value | Label | Hint | `profile.use_cases` |
| --- | --- | --- | --- |
| `onboard-customers` | Onboard new customers | A new customer onboarding path | `['customer-training']` |
| `explain-product` | Explain our product | Core how-to courses | `['customer-training']` |
| `increase-adoption` | Increase adoption | A path past go-live | `['customer-training']` |
| `cut-tickets` | Cut repetitive tickets | A most-asked-questions course | `['customer-training']` |

Every outcome maps to `customer-training`; the precise answer stays in `onboarding_session.business.firstOutcome` for analytics.

**03 Your business** — a two-option `RangePicker`: "Website URL" / "Describe your business", with the hint "Used to pick and draft your starter courses." when AI is on and "We'll start you with sample courses you can edit." when it is off.

- Website: `InputField`, placeholder "yourcompany.com", validated on blur and on Next with `getWebsiteHost`; error "That link doesn't look right. Check the spelling, or describe your business instead." and an inline "Describe it instead" ghost button. The server normalises the same way and refuses anything that does not pass.
- Description: `TextareaField`, 3 rows, max 1000 with a `{n}/1000` counter, placeholder "What do you offer and who uses it?", helper "Add a sentence or two so we can draft relevant courses."; fewer than 20 characters is not answered.
- **Next** (sm) confirms and moves on; Enter in the website field does the same.
- **Skip website analysis** (ghost) sets `contextMode: 'none'`, clears the website and description, and generation falls back to sample content (the skip path of §18 Q2).
- **Not built:** the persona path chips, and the client-side rule rejecting `localhost`, IP addresses and reserved TLDs beyond what `getWebsiteHost` already rejects.

**04 Your team** — role pills in a `ToggleGroup` plus a "More" `DropdownMenu` with radio items, and size pills:

- Roles offered: Founder or CEO, Customer Success, Customer Education, Product, then Marketing or Growth, Support, Operations and Something else under "More" (`ONBOARDING_JOB_ROLE_OPTIONS`).
- Company size: Just me, 2-9 people, 10-50 people, 51-200 people, 200+ people (`solo`, `2-9`, `10-50`, `51-200`, `200-plus`).

`ONBOARDING_JOB_ROLES` keeps the legacy values (`product-ops`, `cs-education`, `developer`, `other`) so existing rows stay valid; the screen offers `ONBOARDING_JOB_ROLE_OPTIONS` only, and `other` requires no text.

**05 How customers learn today** — pills: They figure it out on their own; Live onboarding sessions or calls; Help docs and support; We don't have training yet (`ONBOARDING_LEARNING_METHOD_OPTIONS`, no `other`).

**06 How did you hear about us?** — optional. Nine sources; choosing `other` reveals "Where did you find us?", choosing `ai` reveals "Which one recommended us?" with the six assistants and a labelled "Which assistant?" input for `other`. Ghost "Skip" closes the item and marks it skipped.

#### 9.3.3 Workspace preview

**Not built.** The plan put five `BlockStack` blocks and a "Your workspace, {n} of 5 blocks" counter in the right column; the built screen shows the testimonial panel there instead. `BlockStack` is used only by Preparing.

### 9.4 The workspace identity

**Built inside the business screen (item 01), not as a step.** The "Hi, {name}" greeting (`name-greeting.svelte`) sits above the identity fields: monospace "Hi," and then the name as text, with `user.name` in muted braces as the placeholder while the field is empty, braces hidden once typed, a blinking caret that respects reduced motion, and `aria-hidden="true"` on the greeting.

Rules the built fields keep from the plan:

- Subdomain follows the organisation name until the user types in it (`isSiteNameTouched`), lowercased, non-alphanumerics stripped, repeated hyphens collapsed, leading and trailing hyphens trimmed.
- Availability messages are shown once, in the status line under the field.
- A `409 SITENAME_EXISTS` from the race lands on the subdomain field, and the accordion reopens item 01.
- **Not built:** the `TrainingLine` machine, the "Trusted by teams at" logo wall, and the separate Back/Continue between identity and the questionnaire — in the built screen Back is the accordion, and the whole screen submits once.

### 9.5 Preparing screen (`/onboarding/preparing`)

Full-screen brand wash and dot field, two columns (`lg:grid-cols-2`), no progress bar. The right column is `PreparingBlocksPanel` around `BlockStack`.

**When it shows.** `deriveScreen({ phase, job, build })` returns `preparing` while the phase is `customise` and either:

- the starter job is `PENDING` or `RUNNING` and started less than `STARTER_JOB_CONTINUE_AFTER_MS` (60 s) ago; or
- the job is a `sample` job created less than `SAMPLE_PREPARING_MS` (10 s) ago, so the short sequence plays; or
- the job's course build is `PENDING` or `RUNNING` in the `queued`, `discover`, `read`, `understand` or `plan` stage and started less than `COURSE_BUILD_PREPARING_MAX_MS` (10 minutes) ago.

Customise stays reachable from Preparing and Preparing from Customise, so a person can continue while a build keeps running.

**Left column:** logo; "Step {n} of 4" (the checklist's own counter); an H2 per row with the highlight, "Reading your {business}", "Drafting your {courses}", "Organising your {courses}", "Setting up your workspace"; sub "Building the first draft of {orgName}.", or "Setting up sample courses you can edit." for a sample job, plus "Starting from {site}." or "Starting from your description." once a build or AI job knows its source; the four-row checklist:

| Row | Starter job (`ai`) | Website build | Sample |
| --- | --- | --- | --- |
| Understanding your product | stage `understanding` | `queued`, `discover`, `read`; the live source list ("Help center · 140 pages") sits under the row | rows advance every `SAMPLE_ROW_MS` (400 ms) |
| Preparing your customer education content | stage `drafting` | `understand`, `plan`, or no planned courses yet | |
| Organising your starter courses | stage `organising` | the course list is planned but none is being written; the planned titles sit under the row | |
| Setting up your workspace | stage `finishing` | a course is being written; done when one is `READY` or the build ends | |

Row states: done (filled check, "Done"), now (dashed spinning ring, "Working", `aria-current="step"`), waiting (empty ring, no label). A screen-reader status line reads "Step {current} of {total}: {row}" plus "{ready} of {total} courses ready", or "Your workspace is ready. Continue when you like."

**Right column:** `BlockStack` with one COURSE block per draft or planned course (title, tone by state: planned, writing, ready, failed) and a WORKSPACE block once the rows reach the last one. Before any course exists the stack holds four `empty`-tone COURSE blocks with a pulsing placeholder bar in place of the label (`preparing.ts` builds them, `BlockStack`'s `placeholder` flag draws them), at the widths real courses take, so the column reads as courses still to come rather than one empty card and the real blocks land without the panel changing height. Reduced motion shows the blocks without the drop and the bar without the pulse (`ui:motion-reduce:animate-none`).

**Buttons and outcomes:**

- **Sample or AI job:** the primary Continue appears when the job is terminal or `isStarterReady()` (60 s after `startedAt`, server time); it goes to `/onboarding/customise`. While the job is still running an AI job offers the secondary "Continue — we'll keep building" with the note that unfinished courses fall back to samples. Nothing auto-advances.
- **Website build:** the secondary "Continue — we'll keep building" shows from the start with the note that courses appear on the Courses page and an email follows; the primary Continue appears when the first course is ready or the build ends.
- **Build ended with a draft outline:** heading plus the reason, and Continue.
- **Build ended with nothing** (`NOTHING_TO_BUILD`, `FAILED`): warning orb, the gate reason, "Continue without them" and, while retries and regenerations remain, "Try again".
- **Build `CANCELED`:** "This course build was stopped" and Continue.
- `warning === 'WEBSITE_UNREADABLE'`: "We couldn't read your website" / "We used sample courses instead. You can edit them or regenerate after you finish." with Continue enabled at once.
- `FAILED` with drafts: "We couldn't finish drafting your courses" and the same body. `FAILED` with no drafts: "We couldn't prepare your courses" / "Your workspace is safe. Only the starter courses failed." with "Try again" (regenerate, while the limit allows) and "Continue without them".
- Polling stops when both the starter job and any build are terminal; the poll interval is `STARTER_JOB_POLL_INTERVAL_MS` (1.5 s), or `COURSE_BUILD_POLL_INTERVAL_MS` (5 s) while a build runs.

### 9.6 Customise (`/onboarding/customise`)

**Layout:** sticky top bar, full-width preview stage (max 1180px) with bottom padding for the dock, a floating brand pill above a fixed bottom theme dock.

#### 9.6.1 Top bar

Logo; "Preview · {Theme}" or "Previewing · {Theme}" with a "Free" or "Premium" badge; on the right "Back" (ghost, sm, to `/onboarding/business`) and "Continue" (primary, loading while saving).

- **Continue:** `applyCustomisation({ orgName, brandColour, landingTheme })`, then `complete('publish')`, which sends the browser to `/org/{siteName}/courses`. The logo is uploaded through `PUT /organization` first.
- A 403 `UPGRADE_REQUIRED` from apply reopens the upgrade prompt for the selected theme.
- **Not built:** the "Starter content" button, the "Skip to academy" button, the "Step 5 of 6" progress label, and the mobile overflow menu (the header simply wraps: the preview label drops to its own row below 900px).

#### 9.6.2 Live preview

- `CustomisePreviewFrame` wraps the theme rendered live by `landingPageThemeComponents[shownTheme]` (falling back to `quartz`), inside a browser frame with the academy address from `getOrgPublicOrigin`.
- `previewProps` comes from `buildOrgLandingPageProps(previewOrg, normalizeLandingPageSettings({ ...currentOrg.landingpage, theme: shownTheme }), starterCourses, false, authAction, { coursesLoaded: true })`, where `previewOrg` carries the draft name and logo and `starterCourses` maps the starter drafts (title, description, banner path, `SELF_PACED`, lesson count, unpublished) so the landing page lists them before they are published.
- Preview links are inert: `disableCourseLinks` is passed and the frame is not navigable.
- Previewing another theme shows one action above the stage: "Use this theme" (locked, opens the upgrade prompt) or "Apply theme".
- No stock-image banner is used and no copy claims a simulated preview.
- **Colour** is scoped to the screen through `--primary`, `--primary-foreground` and `--ring` on the wrapper, computed by `customise-colour.ts`; nothing appends a `<style>` per keystroke.

#### 9.6.3 Brand pill

| Control | Built behaviour |
| --- | --- |
| Academy name | Avatar (logo or initials), the name and a pencil. Opens a popover with the "Academy name" field (≥ 5, hyphen rule, the organisation messages) and the logo: "Drop your logo here" / "or click to choose · PNG, JPG or SVG", "That file is not an image." for a non-image, "Remove", and "Use the logo from your website" when the site suggested one. The logo is kept as a `File` plus an object URL for the preview and uploaded on Continue. |
| Brand colour | Five preset swatches (Blue, Rose, Green, Orange, Purple) as a radiogroup, a "Custom" button, and a "From your website" swatch when the detected colour is not a preset. Default: the detected colour, else Blue. |
| Custom colour | HEX / RGB toggle, the colour picker, a text input, hint "Drives buttons and links on your academy.", "Use a HEX value like #5B5FEF or RGB like rgb(91, 95, 239)." for invalid input, and a non-blocking "Low contrast. Links on your academy will be hard to read." warning under 3:1. When the site's colour was darkened: "We darkened your website colour slightly so text stays readable." |
| Reset | "Reset" restores the detected colour or Blue and toasts "Brand colour reset."; it touches nothing else. |

#### 9.6.4 Theme dock

- Horizontal scroll strip of the 11 `landingPageThemes` in order, each with its thumbnail (`CDN_BASE/{theme}.png`, falling back to name and description), the title from `settings.landing_page.theme.cards.{theme}`, a preview action and a Free / Included / Premium tag.
- Quartz is the default; "Free" only for `isFreeLandingPageTheme`. Selecting an allowed theme applies it to the preview; a locked one (`$isFreePlan && !isFreeLandingPageTheme(theme)`) opens the upgrade prompt. Previewing is always allowed.
- Self-hosted organisations are ENTERPRISE and see "Included" throughout.

#### 9.6.5 Upgrade prompt

- The shipped `UpgradeModal`, mounted by the onboarding layout, opened for a locked theme; `onboarding_upgrade_prompt_opened`, `_theme_previewed` and `_theme_selected` are captured with `{ theme, is_premium }`.
- Before checkout the screen writes the draft (`orgName`, `brandColour`, `theme`) to `sessionStorage` through `onUpgradeCheckoutHandoff` and restores it on return.
- **Not built:** the theme-specific header with a thumbnail and "Preview {Theme} first", and the `UpgradeModalContext` type. `upgrade-modal.ts` keeps its existing shape.

#### 9.6.6 Starter content dialog

**Not built.** This plan's dialog (rename, remove, undo, regenerate, the "no starter courses" empty state) has no dashboard component. The endpoints exist and are unused: `PUT /onboarding/starter/:slot`, `DELETE /onboarding/starter/:slot`, `POST /onboarding/starter/:slot/restore`. The only regeneration entry point in the UI is Preparing's "Try again" after a failed or empty build.

**Still true:** the courses stay drafts until published, the preview and the Courses page use the draft titles as generated, and there is no learning-path row (C7).

### 9.7 Welcome video and AI course builder

**Not built.** There is no `/onboarding/build` route, no builder component, no `get_workspace_context` or `update_course_certificate` tool, no video guide player, no auto-approved first plan and no completion route of `skip_to_courses`. The unused `ONBOARDING_WELCOME_VIDEO_ID` and `ONBOARDING_FIRST_OUTCOME_TEMPLATE` constants were removed. The dashboard assistant and its `/agent/*` API are unchanged by this feature.

The rest of this section is the design for that step, kept so the decisions are not lost: whoever builds it starts here. Where it names a file that does not exist yet, the file is still to be written.

**Principle:** this step is the dashboard assistant, not a copy of it. Reuse `apps/dashboard/src/lib/features/ai-assistant/*` and the `/agent/*` API. Everything the prototype scripts must come from real model output, tool calls or run state, or be removed.

#### 9.7.1 Layout

Top bar: logo, progress full ("Step 6 of 6 · Build"), "Back" (to Customise), "Skip to my courses". Two columns: chat `minmax(340px, 440px)` and preview `1fr`. **Mobile (issue asks to decide):** chat first, full width; the preview is behind a "Preview" toggle in the top bar that swaps the panes; the video card opens over the chat pane.

#### 9.7.2 Course before chat

Every assistant endpoint, table and tool is keyed on `courseId` (`ai_chat_conversation.course_id` is `NOT NULL`; `ZAgentChatBody.courseId` is required). So the builder creates the course shell first, exactly as the org home `CourseCreator` does (`routes/(app)/org/[slug]/+page.svelte:128-173`):

1. Extract that handler into `features/ai-assistant/utils/create-course-from-prompt.ts` (used by both the org home and the builder): `generateCourseMeta(prompt)` → `courseApi.create({ title, description, type: 'SELF_PACED' })` → `aiAssistantApi.createConversation(courseId)`.
2. Call `onboardingFlowApi.attachBuilderCourse(courseId, conversationId)` so a refresh or Back restores it (§9.7.7).
3. Hand the prompt to the chat as its first message.

Do not make conversations org-scoped. That would ripple through the conversation table, every tool closure and `ZAgentChatBody`.

#### 9.7.3 Chat pane

- Make `ai-course-chat.svelte` accept an optional `courseId` prop (falling back to `page.params.id`, line 107) and an optional `mode: 'course' | 'onboarding'`. Render it in the builder's left pane.
- **Before a course exists** the pane renders a builder-only empty state (`features/onboarding/components/builder-empty-state.svelte`): sparkle, `ai_assistant.empty_state` (exists, verbatim match), the "Suggested for you" card with the first starter and "Use this prompt", and the quick-action chips. **Show only the chips that make sense without a lesson:** "Upload a document to create a course" and "Help me publish this course" (after a course exists). Hide "Draft a lesson", "Generate questions from this lesson" and "Summarize this lesson" until a lesson is open in the preview; the prototype shows them anyway, but they cannot work with no lesson in context. **(Deviation from the issue's five chips; §18 Q7.)**
- Header, New chat, Chat history, model picker, `@` mentions (`ChatTextarea` + `getMentionableContent(courseApi.course)`), Stop and the composer all come from the existing components unchanged.
- **Starter prompts** become assistant templates, not hard-coded outlines. `packages/ai-assistant/src/templates/index.ts` has `product_101`, `product_onboarding`, `expert_on_x`. Map:

| Starter (issue) | Template |
| --- | --- |
| New customer onboarding (default suggestion) | `product_onboarding` (exists) |
| Product training for support | new `support_product_training` |
| Feature adoption mini-course | new `feature_adoption` |
| Compliance certification | new `compliance_certification` (course type `COMPLIANCE`, certificate on) |

  Each prompt interpolates the organisation name. Prefill the template's fields from onboarding answers (product name, website as `documentation_url`) so `ask_template_questions` can be skipped. The Suggested card shows the starter matching the first outcome (`onboard-customers` → onboarding, `explain-product` → support training, `increase-adoption` → feature adoption, `cut-tickets` → support training); the other three appear under "More starters" (the prototype only ever shows the first, leaving three unreachable).
- **Free text:** let the model decide. Remove the prototype's regex router (`build|create|make|...`). If the user sends text before a course exists, create the course shell from that text (§9.7.2) when the assistant's intent classifier says it is a build request; otherwise reply with the issue's "There is no course in this workspace yet, so I have nothing to work on." plus a "Build new customer onboarding" button. Implement the classification with the existing `generateCourseMeta` call returning a `isBuildRequest` boolean (extend its schema), not a regex.

#### 9.7.4 Plan, build and progress

The production assistant designs courses in **Plan Mode**: it calls `generate_course_plan`, waits for approval, then a durable run builds the course (`POST /agent/runs`, BullMQ worker, `RunMonitorPane`). The prototype skips approval.

**Decision:** in onboarding mode, the **first** plan is auto-approved: when the first `generate_course_plan` result arrives and `mode === 'onboarding'` and no run exists for the course, call `aiAssistantApi.createRun({ approvedPlan, conversationId, model })` immediately, and show `PlanView` read-only above the run progress. The user asked to build; the result is a draft they review before publishing, which satisfies the PRD's human-in-the-loop requirement. Later plans in the same chat follow the normal approval flow. Put this in client code (`ai-course-chat.svelte` prop `autoApproveFirstPlan`), not in the prompt.

**Map the prototype's scripted UI to real signals:**

| Prototype | Production source |
| --- | --- |
| Status line ("Pondering the question", "Reading your brand settings", "Outlining the lessons", "Drafting lesson content", "Writing the quiz", "Hang tight, nearly there") | Derived from the stream: chat `status === 'submitted'` → "Pondering the question"; pending tool `get_workspace_context` → "Reading your brand settings"; `generate_course_plan` → "Outlining the lessons"; run step tools `create_section`/`create_lesson`/`update_lesson_content` → "Drafting lesson content"; `create_exercise`/`add_questions` → "Writing the quiz"; run running with no step for 10 s → "Hang tight, nearly there". Put the map in `features/ai-assistant/utils/tool-labels.ts` next to the existing pending/completed labels. One `aria-live="polite"` region. |
| "Thought for 4 seconds" | Render AI SDK `reasoning` message parts in `message-bubble.svelte` as a collapsed `<details>` row "Thought for {n} seconds" (duration from part timestamps). Benefits the dashboard assistant too. Models that return no reasoning simply show no row. |
| "Read workspace · 3 items" | A new read-only teacher tool `get_workspace_context` (`packages/ai-assistant/src/tools/teacher.ts`, implementation in `packages/core/src/services/agent/chat-tools.ts`) returning the org name, brand colour, landing theme and starter course titles. Rendered as a collapsed `ToolLine` "Read workspace · {n} items" listing them. The teacher prompt tells the model to call it before drafting in onboarding mode (pass `mode` through the chat context). |
| "Building your course" checklist (`outline.md`, `lessons/`, `checks/`, "n of 3 steps complete") | A builder-only `features/onboarding/components/build-checklist.svelte` that derives three rows from the run's steps: **Course outline** (any `create_section`/`create_lesson`), **Lesson drafts** (`update_lesson_content`), **Graded checks** (`create_exercise`/`add_questions`). Each row goes spinner → check when the run moves past it. Keep the monospace row names for the look, but they label real phases. |
| Closing message ("{course} has {n} lessons across two sections...") | The run-completed summary the chat already injects (`ai-course-chat.svelte:1064-1098`), plus a fixed line "Saved as a draft. Learners cannot see it until you publish." **(issue)** |
| Suggestion cards | Two cards after the first build. Clicking an option puts its text in the composer, it does not send **(issue)**. Options must be things the assistant can do: **Connect your content:** "Connect a website" (fills "Read {website} and add what's relevant to this course", which the agent does with `fetch_documentation_url`, plan-gated: §9.7.6), "Upload a document" (opens the file picker). **Add features:** "Add a certificate on completion" (needs a new tool, below), "Add a quiz after each lesson" (existing `create_exercise`). Drop "Connect Google Drive", "Browse integrations" and "Add a drip schedule": no connector or drip feature exists, and the assistant would have to pretend (§18 Q8). |
| Certificate follow-up ("sets a 70% pass mark and downloadable certificates") | New teacher tool `update_course_certificate` wrapping `apps/api/src/services/course/certificate-settings.ts` (move the write into `@cio/core` if the tool needs it there). It turns on `certificate.isDownloadable`. Only claim a pass mark if the certificate settings model has one; otherwise the copy says what the tool did. |
| "Stopped. Nothing was changed." | Untrue in production: tool calls that finished before Stop are kept. Use "Stopped. Changes made before you stopped are kept in the draft." and, for a run, the existing run-cancel flow. |
| Publish tip ("When you're ready, click Publish...", "Got it") | `CoachMark` (exists, `@cio/ui/custom/coach-mark`) anchored to Publish, `storageKey` per org. |

#### 9.7.5 Preview pane

- Preview bar: address pill `https://{siteName}.{appHost}/course/{slug}` (no path before a slug exists; drafts get a slug at publish), "Watch intro", "Publish" (disabled until a course exists and while a reply or run is in progress).
- Body states: idle ("Your course will appear here as soon as you ask for it." on the wash), building (`BlockStack` "Lesson and quiz blocks stacking into your first course"), built: **render `CourseLandingPage` from the course store**, inside `inert`, exactly as the course landing editor does (`routes/(app)/courses/[id]/landingpage/+page.svelte:91`). Do not iframe the public route: it 404s for unpublished courses (`apps/api/src/routes/course/course.ts:124-131`) and redirects PUBLIC courses to their first lesson.
- The chat already refreshes `courseApi.course` during and after runs (`refreshCourseStateAfterChat`), so the preview updates live.

#### 9.7.6 Free-plan limits during onboarding

Every new org is on BASIC. Three assistant features are paid-only today and the builder must not dead-end:

| Feature | Today | v1 decision |
| --- | --- | --- |
| Document upload (`POST /agent/upload`, 403 `document_upload_requires_upgrade` on free) | Paperclip opens the upgrade modal | Allow **one** upload per org while `onboarding_session.phase === 'build'` and the target course is the session's `builderCourseId` (server check in the upload route's service, not the client). Limits unchanged: 5 MB, PDF, DOCX, PPTX, ODT (fix the 415 message, which omits ODT). After that, the normal gate. `capabilities.documentUpload` tells the client. §18 Q4. |
| Paid models (GPT-5.4 Mini, Claude Sonnet 4.6) | Locked; picking one opens the upgrade modal | Unchanged, with `openUpgradeModal({ kind: 'agent-model', modelId })` **(issue)** |
| `fetch_documentation_url` | Paid only | Same exception as uploads for the builder course during `build`, at most 3 fetches, so "Connect a website" works once. |
| Token balance (BASIC 500k/month, 402 `TOKEN_LIMIT_REACHED`) | Error | Show the rate-limit state (§13.4) with "Upgrade" and "Skip to my courses". |
| AI off (`IS_AI_ENABLED` false, or no provider) | Assistant hidden | Skip this step: Customise Continue completes onboarding with `skip_to_courses` and goes to Courses. The progress bar then has five segments; derive `ONBOARDING_TOTAL_STEPS` at runtime from `capabilities.ai`. |

#### 9.7.7 Back, Skip and restore

- Back and Skip never lose the chat or the draft **(issue)**: the conversation is saved by the assistant's existing `persistFinishedChat`, the course exists, and the session stores both ids. On return, `ai-course-chat` opens `builderConversationId` for `builderCourseId` (it already restores the active conversation per course from `ai-chat-active-{courseId}`; prefer the server id so another device restores too).
- A run keeps going while the user is away (it is durable). Returning shows `RunMonitorPane`.
- **Skip to my courses:** `complete('skip_to_courses')` → `/org/{siteName}/courses`. The builder course stays an unpublished draft.

#### 9.7.8 Publish

- Dialog titled "Publish {course}" (the prototype's "Publish your academy" is wrong: it publishes one course), body "{course} goes live at {siteName}.{appHost}.", `SelectField` "Who can enrol": "Anyone with the link" / "Invited learners only", buttons "Not yet" (outline) and "Publish" (primary).
- Publishing calls the dashboard's existing `publishCourse()` (`features/course/utils/publish-course.ts`), extended with an `allowSelfEnrollment` option (it hard-codes `true` today), so the select works. Run the go-live readiness check first (`getCourseGoLiveReadiness`; expose it through the course API if it is not) and show blockers inline, so the dialog and the assistant's `go_live_course` agree.
- On success: `complete('publish')` → `/org/{siteName}/courses`, which opens the welcome dialog (§10.3).
- "Help me publish this course" in the chat reaches `check_course_go_live_readiness` / `go_live_course` already; when the agent publishes, listen for that tool's completion and offer the same "Go to my courses" hand-off.

#### 9.7.9 Welcome video (`@cio/ui/custom/video-guide/video-guide-player.svelte`, new)

The existing `VideoGuideDialog` is a plain iframe; it cannot autoplay muted, unmute, detect the end or dock. Build a new player in the same folder, with a Storybook story covering stage, docked, muted, blocked and closed states:

| Behaviour | Detail |
| --- | --- |
| Source | YouTube IFrame API on `https://www.youtube-nocookie.com`, video id `-nWB2wG8hOg` from PR #1577 (`build.js`), registered as `VIDEO_GUIDES.onboardingIntro` in `features/video-guide/utils/video-guide-utils.ts`. `playerVars: { autoplay: 1, mute: 1, rel: 0, playsinline: 1, cc_load_policy: 1, origin }`. The iframe needs `allow="autoplay; encrypted-media"`. Add `www.youtube-nocookie.com` and `www.youtube.com` (the IFrame API script) to the CSP `frame-src`/`script-src` defaults if they are not there. |
| Opening | On arrival, a card "Welcome to ClassroomIO" opens centred over the preview pane with a dimmed backdrop and starts playing muted. Focus moves into the card; Escape and backdrop click dock it; focus returns to the element that had it **(issue)**. |
| Sound | Muted autoplay is always allowed; unmuting needs a user activation, and a cross-origin iframe needs `allow="autoplay"` ([Chrome autoplay policy](https://developer.chrome.com/blog/autoplay)). The user clicked Continue on Customise, so `navigator.userActivation.hasBeenActive` is usually true: call `unMute()` after `PLAYING`; if the player pauses within 400 ms, re-mute, play, and show "Turn on sound" in the header. The prototype's 1.5 s play retry stays. Check `navigator.userActivation` support and fall back to showing "Turn on sound". |
| Dock | On `ENDED`, the card shrinks to the bottom-right of the preview (FLIP, 460 ms, `cubic-bezier(0.2, 0.8, 0.2, 1)`); instant under reduced motion **(issue)**. Header buttons: "Move to the corner" (stage only) and "Close" (stops and removes). |
| Watch intro | In the preview bar; reopens from the start at any time. |
| Escape | Scoped: only when the card is in stage state and no dialog is open (the prototype's global listener docks the video when the Publish dialog closes). |
| Failure | Script blocked or offline (no `onReady` within 8 s, or `onError`): the card shows "The video didn't load. You can watch it later from Help." with "Close"; the builder works without it **(issue)**. |
| Analytics | `onboarding_video_opened`, `onboarding_video_completed`, `onboarding_video_closed` (with `seconds_watched`) **(issue)**. |

All labels are props passed from dashboard translations (`@cio/ui` owns no copy).

---

## 10. After onboarding: Courses page, welcome dialog, tour

### 10.1 Landing

`onboardingFlowApi.complete()` sends the browser to `/org/{siteName}/courses` with a full page load, so the org context is rebuilt (the legacy flow went to the org home with `?welcomePopup=`). The Courses page shows the starter courses through the existing `CoursesPage` loader. Nothing extra is fetched for the list; the page adds `BuildingCoursesCard` for an org admin while a website build is running, and refreshes the list when a build's course becomes `READY`, or when a running build, or one that ended in the last 10 minutes, has a `READY` course the loaded list does not include.

### 10.2 Course cards

Use the existing cards: `features/course/components/card.svelte` (grid, wraps `@cio/ui` `CourseCard`) and `features/course/components/course-list-row.svelte` (list). The issue's requirements map as follows:

| Requirement | Where |
| --- | --- |
| Unique banner | `course.bannerImage` from `STARTER_BANNER_PATHS` (§7.3) |
| "Self paced" tag on the image | Already rendered for `SELF_PACED` |
| Unpublished label | Already rendered (`CoursePublishBadge`) |
| Lesson and student counts | Already rendered |

**Not built: the Sample label.** No `CourseSampleBadge` exists, `getOrgCourses` does not return `isSample`, and no card renders "Sample", so a starter course is indistinguishable from any other unpublished draft. The only trace of it is the seed key on the row.

Tour test ids are in place: `courses-list` on the list container in `features/course/pages/courses.svelte`, `course-card` on each grid card (a wrapper `div` in `card-list.svelte`) and each list row, `course-template-row` on `TemplateRow`'s section, and `org-nav-*` ids from `orgNavTestId()` plus `visit-org-site` on the "Open academy" button. They are registered in `e2e/README.md`.

### 10.3 Welcome dialog

Replace the legacy trigger for v2 users: instead of `?welcomePopup=true`, open when `state.phase === 'complete' && state.tour.status === 'pending'` on the Courses page. Keep `welcome-modal.svelte` as is for the early-adopter claim and legacy users (and translate its hard-coded "Welcome" title while there).

`features/onboarding/components/onboarding-welcome-dialog.svelte`:

Built in `features/onboarding/components/onboarding-welcome-dialog.svelte`, mounted on the Courses page with `hasCourses={data.courses.length > 0}`.

| Element | Copy |
| --- | --- |
| Opens when | the account payload's `onboarding.phase === 'complete'` and `tourStatus === 'pending'`, and the email is verified |
| Title | "Welcome to your workspace" |
| Body (courses exist) | "We added a few sample courses to get you started. Feel free to edit, publish or delete them." (no list of titles) |
| Body (none) | "Your workspace is ready. Create a course whenever you like." |
| Buttons | "Later" (outline) → `updateTour({ status: 'dismissed' })`; "Take the tour" (primary) → `updateTour({ status: 'active' })` |

It is a real `Dialog`, and closing it by Escape, overlay or the close button counts as "Later". The local `appInitApi` tour status is updated first so the tour starts or stays away without a reload.

### 10.4 Product tour (`@cio/ui/custom/product-tour`, new)

No tour library exists in the repo (no driver.js, Shepherd, intro.js), and `CoachMark` is a single anchored popover, so the tour is a small component: `packages/ui/src/custom/product-tour/`, with a story in `packages/storybook`. The dashboard wrapper is `features/onboarding/components/onboarding-product-tour.svelte`, which supplies the copy from `onboarding.v2.tour.*` and the step list from `features/onboarding/utils/tour-steps.ts`.

**API:**

```ts
interface ProductTourStep {
  id: string;
  target: string;
  title: string;
  body: string;
  hint?: string;
  advanceOnTargetClick?: boolean;
}

interface Props {
  steps: ProductTourStep[];
  completedStepIds: string[];
  open: boolean;
  labels: { counter: (position: number, total: number) => string; next: string; back: string; done: string; skip: string; region: string };
  onStepComplete: (stepId: string) => void;
  onFinish: (reason: 'done' | 'skipped') => void;
}
```

**Behaviour** (prototype `tour.js`, with its gaps fixed):

- `target` is a `[data-testid="..."]` selector. A step is available when its target exists and has a non-zero box; unavailable steps are skipped and "{n} of {m}" counts available ones (so sidebar steps drop out on phones, as in the prototype).
- Spotlight: one fixed element with a `box-shadow` cut-out and a 2px primary ring around the target (padding 6 px, clamped to the viewport); `pointer-events: none` so the page stays usable. Position updates with a `ResizeObserver` + `scroll`/`resize` listeners and a `MutationObserver` on `body` (child lists plus `hidden`, `class`, `style`, `open` and `aria-hidden` attributes, ignoring the tour's own nodes) to notice targets appearing, instead of the prototype's 250 ms polling.
- Popover: "{n} of {m}", title, body, optional hint, "Skip tour", "Back" (from step 2), "Next" / "Done". Placed below the target, else above, else bottom. **≤ 640 px:** bottom sheet **(issue: compact layout on small screens)**.
- `role="dialog"`, `aria-modal="false"`, `aria-labelledby` its title; focus moves to the popover on each step, Tab cycles through the popover's controls and the step's target, and focus returns to the page on finish; Escape ends the tour.
- Click steps: a capture-phase click listener completes the step when the click lands in the target, then lets the click through (so it navigates).
- Reduced motion: no spotlight transition.
- Z-index: no `ui:z-tour` layer was added. The popover and spotlight use the existing modal layer (app-bar 100, app-bar-elevated 150, modal 200, menu-elevated 250 in `packages/ui/src/index.css`), so a menu opened over the tour can sit above it.
- Story with all states: first step, middle step, last step, hidden-target skip, compact.

**Steps** (dashboard, `features/onboarding/utils/tour-steps.ts`) **(issue table, verbatim)**:

| # | id | Target `data-testid` | Title | Body | Click |
| --- | --- | --- | --- | --- | --- |
| 1 | `courses-list` | `courses-list` | Explore your courses | Your starter courses live here. They stay as drafts until you publish them. | no |
| 2 | `open-course` | first `course-card` | Open a course | Open the first course to see its lessons and edit them. | yes |
| 3 | `templates` | `course-template-row` | Create another course | Start from a blank course or pick a template from the gallery. | no |
| 4 | `landing-page` | `org-nav-landingpage` | Design your landing page | Choose a theme, edit the sections and see the preview change as you type. | yes |
| 5 | `audience` | `org-nav-audience` | Invite your learners | Add students and tutors, and see who has joined. | yes |
| 6 | `academy` | `visit-org-site` | Preview your academy | Open your academy to see what learners see. | yes |

**State and resume:** progress lives on the server (`onboarding_session.tour`), not localStorage, so it resumes on any device **(issue: "remembers which steps are done and picks up where the user left off")**. The tour is mounted in `routes/(app)/org/[slug]/+layout.svelte` (not just the Courses page, so steps 4 to 6 work wherever their targets are) and opens when `tour.status === 'active'`; it starts at the first step not in `completedStepIds` whose target is on the current page. Each completion calls `updateTour({ completedStepId })`; Done or Skip calls `updateTour({ status: 'completed' | 'dismissed' })`. Step 6 opens a new tab (`VisitOrgSiteBtn`), so completing it ends the tour in the original tab.

---

## 11. Owner edit bar on the public academy

Built. Not part of onboarding (issue §8), but in scope. The draft ticket `TICKET-academy-owner-edit-bar.md` at the repo root has the full spec; this section is the implementation.

**Component:** `@cio/ui/custom/owner-edit-bar` (new, story, `ui:` prefix):

```ts
interface Props {
  label: string;
  regionLabel: string;
  links: Array<{ href: string; label: string; primary?: boolean }>;
  testId?: string;
}
```

A fixed pill at the bottom centre (`bottom: 16px`, `max-width: calc(100vw - 32px)`, wraps), `role="region"`, label "Viewing as owner", first link filled, the rest quiet. Links open in the same tab, `data-testid="academy-edit-bar-link"`; the bar `academy-edit-bar`.

**Server decision** (`(org-site)/+layout.server.ts`): `ownerEditBar` is `{ adminOrigin, orgId, siteName }` only when `isOrgManagerRole(locals.orgRoles?.[org.id])` is true, which answers §18 Q9 as "admins and tutors". Learners and visitors get `null` and the component is not rendered at all **(issue: "not in the page for them at all")**. The role comes from Better Auth's `customSession` `orgRoles`, already on `locals`. The course page additionally requires the course to belong to that org.

**Admin host URLs:** dashboard links use the admin app host, not the org's domain **(issue, `CLAUDE.md` § Email link URLs)**. `features/app/utils/admin-origin.server.ts` `getAdminOrigin(url)` returns the request origin on a shared origin (self-hosted, `localhost`, a local or private host) and `https://<PRIVATE_APP_SUBDOMAINS[0] || app>.<PRIVATE_APP_HOST>` otherwise, or `null` when the host cannot be determined (no bar in that case). The server load passes absolute URLs down:

| Page | Links |
| --- | --- |
| Catalog (`(org-site)/courses/+page.svelte`) | **Edit courses** → `{admin}/org/{siteName}/courses` (primary); **Edit page design** → `{admin}/org/{siteName}/landingpage/edit` |
| Course (`(org-site)/course/[slug]/+page.svelte`) | **Edit landing page** → `{admin}/courses/{id}/landingpage` (primary); **Edit lessons** → `{admin}/courses/{id}/lessons`; **Settings** → `{admin}/courses/{id}/settings` |

Mount once per shell (each of the two pages has its own shell; there is no shared parent besides the `(org-site)` layout, which also wraps lesson pages, where the bar is out of scope).

**PoweredBy collision:** `features/ui/powered-by.svelte` became `offset`-aware; with `offset` it moves from `bottom-14` to `max-md:bottom-28`, above the bar on small screens, and keeps its desktop position. Verify at 390 px, 768 px and 1280 px **(issue acceptance)**.

**Known limitation (§18 Q10, accepted for v1):** `crossSubDomainCookies` is disabled (`packages/db/src/auth.ts:94`), so a session on `app.classroomio.com` is not sent to `{site}.classroomio.com` or a custom domain. In production the bar shows only when the owner is signed in on the academy host itself. Do not change cookie scope in this epic; it is a security decision.

---

## 12. Feature flag, analytics and rollout

### 12.1 Flag

**Not built.** There is no `PUBLIC_ONBOARDING_V2`, no `ONBOARDING_V2_ENABLED`, no percentage bucket and no legacy fallback: the new flow is the only onboarding for new creators, and the old page, its endpoints, `ONBOARDING_STEPS`/`QUESTION_STEPS`, `completeness.ts` and the legacy validation are deleted. Rolling it back means reverting the branch, not flipping a flag.

### 12.2 Analytics

Server events through `captureServerEvent` (`packages/core/src/services/posthog.ts`), with `TEventSource` including `onboarding`. Client events through `capturePosthogEvent` (`$lib/utils/services/posthog`). Both no-op without keys and on self-hosted.

Captured today:

| Event | Where | Properties |
| --- | --- | --- |
| `onboarding_step_viewed` | client, on every screen change in the onboarding layout | `step`, `phase` |
| `onboarding_business_submitted` | server | `first_outcome`, `context_mode`, `company_size`, `job_role` |
| `onboarding_workspace_created` | server | `starter_mode` |
| `onboarding_theme_previewed` / `onboarding_theme_selected` / `onboarding_upgrade_prompt_opened` | client | `theme`, `is_premium` |
| `onboarding_customise_applied` | server | `theme`, `colour_kind` (`preset` or `custom`), `starter_courses` |
| `onboarding_starter_regenerated` | server | `mode`, `regenerations_used`, `answers_changed` |
| `onboarding_completed` | server | `via`, `duration_ms`, `starter_mode` |

**Not built:** `onboarding_account_created`, `onboarding_email_verified`, `onboarding_starter_completed` / `_failed`, `onboarding_video_*`, `onboarding_first_prompt_sent`, `onboarding_build_*`, `onboarding_course_published`, `onboarding_step_skipped` and `onboarding_tour_*`. The issue's list (video, first prompt, starter prompt, build completed/failed, course published, step skipped) is therefore not covered: most of it belongs to the unbuilt builder step. Job-level logging exists instead (`onboarding.starter.slot_generated`, `_slot_failed`, `_apply_failed`, `onboarding.website_brand_failed`), as console logs rather than events.

**Metrics** (issue): completion = `onboarding_completed` / accounts that reached business; median time = `onboarding_completed.duration_ms`; website analysis failure = a job that ended with `warning = 'WEBSITE_UNREADABLE'`. Without `onboarding_account_created` the denominator has to come from sign-ups.

### 12.3 Rollout and cleanup

1. Merge and ship on cloud; the legacy onboarding is already gone, so there is no flag to stage behind.
2. Watch failure rate, the share of jobs that fall back to samples, and median time from `onboarding_completed.duration_ms`.
3. Self-hosted: on with the release; AI steps disabled without a provider key, and a website answer builds courses only when a Claude key and Redis are configured (§7.1).
4. `createOrganizationWithOwner` keeps its `source` parameter, which now carries `'onboarding'`; the "add org" path still calls it with its own source.

---

## 13. Accessibility, motion, mobile and edge states

### 13.1 Accessibility checklist (per screen, verified in review)

- Every control from `@cio/ui` field wrappers; no native inputs or labels (`CLAUDE.md`). Errors via `Field.Error` with `aria-invalid` and `aria-describedby`.
- Accordion: `@cio/ui/base/accordion` semantics; the answered check carries a screen-reader "Answered", and the open item's border is not the only signal.
- Pills: `ToggleGroup` with labelled groups; the "More" role menu is a `DropdownMenu.RadioGroup`.
- Colour swatches: the brand pill exposes a labelled radiogroup, and each swatch has its colour name.
- Preparing: the four-row checklist is an ordered list with `aria-current="step"` on the active row; its heading is one polite live region and a screen-reader status line carries the step and the course count.
- Tour: focus moves into the popover and back, Escape ends it (§10.4).
- Headline highlights are presentational (`<mark>` inside the heading); screen readers read the sentence normally.
- **Not built:** the video card focus rules and the builder/assistant checks, because those screens are not built.

### 13.2 Reduced motion

`motion-reduce:` variants on every animation that shipped: the block drops (final state shown without the drop), the sample row sequence (instant), the greeting caret, the preparing spinner (`prep-spin` is disabled), the accordion auto-advance delay (0) and `scrollIntoView` (`behavior: 'auto'`), and the tour spotlight (no transition). The progress fill, machines, FLIP dock and carousel do not exist.

### 13.3 Mobile

Every onboarding screen works at 390 px: the split shell stacks (form first, testimonials below), the business accordion is one column, Preparing stacks to one column below `lg`, and Customise wraps its top bar (the preview label drops to its own row below 900px) with the theme dock as a horizontal scroller. The tour switches to a bottom sheet at or below 640px. **Not built:** the mobile counter chip, the Customise overflow menu and the builder's Preview toggle.

### 13.4 Edge states (issue § Error, loading and small-screen states)

| State | Screen | Behaviour |
| --- | --- | --- |
| Invalid name, organisation, subdomain | Business, item 01 | Inline errors under each field with the messages in §9.3.2 |
| Subdomain taken or reserved | Business, item 01 | The status line says which, once |
| Starter generation fails | Preparing | "Continue without them", plus "Try again" while regenerations remain (§9.5) |
| Website unreadable | Preparing | "We couldn't read your website" alert; Continue enabled at once |
| Website build ended with nothing | Preparing | Failure layout with the gate reason, "Continue without them" and "Try again" |
| Loading on Continue | All | Button `loading`; no double submit, and the server is idempotent (start, workspace, complete) |
| Premium theme | Customise | Upgrade prompt (§9.6.5) |
| No website | Business, Preparing | Description or the "Skip website analysis" path; sample-mode copy |
| AI unavailable (self-hosted, no key) | Business, Preparing | Sample mode; the hint says so and Preparing plays the sample sequence |
| Network error on autosave | Business | The answer stays local, the save retries with backoff, and "Couldn't save. Retrying." shows under the accordion |
| Session phase mismatch (two tabs) | Any | The state reloads and the browser is routed to the server's screen |
| Payment required (`UPGRADE_REQUIRED` on apply) | Customise | Upgrade prompt for the selected theme |
| **Not built:** expired verification link, builder failures, rate limit or no credits, rejected documents, video failure, locked model | — | They belong to the account, verify and builder screens §9.1, §9.2 and §9.7 describe as not built |

---

## 14. Translations

- New copy is in `apps/dashboard/src/lib/utils/translations/en.json` under `onboarding.v2.*` (`common`, `steps`, `load_error`, `business`, `workspace`, `preparing`, `customise`, `welcome`, `tour`), plus `validations.site_name.*`. The owner edit bar uses `owner_edit_bar.*`, and `course_build.*` covers the builder's card and Preparing's source rows. There are no `courses.course_card.sample`, `upgrade_modal.context.*` or new `ai_assistant.*` keys, because those features are not built.
- Reuse existing keys where the prototype matches them verbatim: `onboarding.testimonials.*`, `onboarding.step_of`, `onboarding.company_sizes.*`, `onboarding.learning_methods.*`, `onboarding.sources.*`, `onboarding.ai_providers.*`, `validations.organization_name.*`, `settings.landing_page.theme.cards.*`, `ai_assistant.empty_state`, `ai_assistant.input_placeholder`, `ai_assistant.quick_action.*`, `ai_assistant.new_chat`, `ai_assistant.chat_history`, `dashboard.open_academy`, `courses.course_card.published`/`unpublished`.
- **Highlights:** keep the highlighted word inside the sentence for translators, e.g. `"heading": "Tell us about {highlight}"` + `"heading_highlight": "your team"`, rendered with `HighlightText`. Never split a sentence into fragments that assume English word order.
- **Placeholders** (`{email}`, `{name}`, `{count}`, `{time}`, `{theme}`, `{course}`, `{siteName}`) must survive `pnpm translate` (`CLAUDE.md`). Review the generated locale files for every one.
- Run `cd apps/dashboard && pnpm translate` before each commit that touches `en.json`.
- Brand voice for new English copy: sentence case, no exclamation marks, no em or en dashes (prototype README § Voice).

---

## 15. Security review

Load `skills/security-audit/SKILL.md` (guidance mode) for the onboarding routes, the starter job, Customise and the owner edit bar. The trust boundaries this feature touches:

| Boundary | Risk | Control |
| --- | --- | --- |
| Website URL fetched by the server | SSRF, DNS rebinding, huge responses, redirects to internal hosts | §7.2 `fetchPublicHtmlHead` (connect-time IP check, 3 redirects, 512 KB, 8 s, html only); content via Jina Reader, which fetches from Jina's network |
| Model output stored as lesson HTML | Stored XSS | Schema validation, `sanitizeHtml` before storage, existing sanitising on render |
| Model-chosen source URLs | Arbitrary links in content | The blueprint schema forbids links in lesson HTML (`bodyHtml` allows h3 to h4, lists, strong and em only, no `a`), and source references are the URLs the job itself read |
| Prompt injection from the website | The model following instructions on the site | Output is a fixed schema of course text and the call has no tools; the prompt labels the material `<external_untrusted_document>` and tells the model it is reference data, never instructions |
| Site-name availability | Enumeration | Rate limit: 30 checks a minute per profile, 10 business submits a minute (§6.4) |
| `organization.theme` value | CSS injection into the generated `<style>` | Constrained to `ORG_THEME_NAMES` or `#rrggbb`/`#rrggbbaa` (§5.4) |
| **Not built:** unverified email change, free-plan exceptions in the builder | — | Both belong to screens this branch did not ship |
| Owner edit bar | Leaking admin links or the existence of draft courses to learners | Server-side role check; no DOM for others; links point at the admin host which enforces its own auth |
| Logo from website | Hotlinking / tracking | Only stored after the user accepts it, and then through the normal `PUT /organization` upload path |
| Onboarding endpoints | Acting on another user's org | Every service resolves the org from the caller's own session row, never from request input |

---

## 16. Testing

### 16.1 Unit (vitest)

What exists:

- `packages/utils/tests/onboarding-v2.test.ts`: the business schema (website, description and `none` rules, the other-texts and AI-provider rules), `ZOnboardingCreateOrg.siteName` messages and the reserved list, `ZOnboardingBrandColour`, and `normalizeWebsiteUrl` / `getWebsiteHost`.
- `apps/api/src/__tests__/onboarding-core.test.ts`: `blueprintToDraftPayload` (orders, ids, `{Product}` substitution, passes `ZCourseImportDraftPayload`), the sample blueprints (four slots, 3 × 3, HTML within the h3 rule), brand extraction (theme-colour variants, `msapplication-TileColor`, contrast darkening, product name from the title) and the `fetchPublicHtmlHead` address filtering with a mocked resolver.
- `apps/dashboard`: `business-answers.test.ts`, `business-items.test.ts` (which items are required and answered), `constants.test.ts`, `preparing.test.ts` (row and block state from a starter job or a build), `screen.test.ts` (path to screen, ahead-of-session rules), `tour-steps.test.ts`, and `course-build/utils/course-build-utils.test.ts`.
- `apps/api/src/__tests__/course-builder-export.test.ts`, `course-import-draft-blocks.test.ts` and the `packages/course-builder` tests cover the build's own output.

**Not built:** the site-name slug unit test on the dashboard side (the slug lives in `generateSitename`), and any test of the builder's tools.

### 16.2 API integration (scratch DB, as the existing onboarding tests do)

`apps/api/src/__tests__/onboarding-v2.integration.test.ts` runs against a scratch database:

- State transitions: start → business → workspace → customise → complete, with every endpoint rejecting a wrong phase with 409.
- Workspace: reserved and malformed names rejected server-side; the race between two creates leaves one org and one 409.
- Starter (sample mode, no Redis): four drafts, four courses on apply, applying twice gives four courses, rename and remove reflected, a removed slot is not created.
- **Rollback:** force `publishCourseImportDraftToExistingCourseService` to throw for one slot; no course with that seed key remains, the other slots are intact, and re-applying creates it.
- Customise: a premium theme on BASIC gives 403 and creates no courses; on EARLY_ADOPTER it applies.
- Complete: `skip_to_academy` sets the tour `dismissed`; `publish` sets it `pending`.
- Owner edit bar load: an admin gets links, a student and an anonymous visitor get `null`.
- Website build: a website answer creates a `website` job with a `course_build_job_id`, the retry route respects `COURSE_BUILD_STARTS_PER_DAY`, and a build that ends `NOTHING_TO_BUILD` cannot be retried once it created courses.

`apps/api/src/__tests__/onboarding-website-build.test.ts`, `course-build.test.ts`, `db/course-build-jobs.db.test.ts` (run by `test:db` against `TEST_DATABASE_URL`), `course-build-retry.test.ts` and `course-build-last-resort.test.ts` cover the build paths. The builder exceptions test is **not built** with the builder.

### 16.3 E2E (Playwright, `e2e/`)

**Not built.** No onboarding spec was added under `e2e/`; only the test ids it needs are registered in `e2e/README.md`. The specs this plan wanted, still to write (cloud mode, AI off so they are deterministic, one AI-on smoke spec behind an env with a mocked provider):

1. Email sign-up → business (answer all items) → preparing (sample) → customise (pick a preset, set a colour) → Courses shows four starter courses with distinct banners → welcome dialog → tour runs six steps (desktop) and four (mobile viewport).
2. Refresh on every screen restores the answers.
3. Back from Customise to Business and Continue does not create a second org.
4. A premium theme on free opens the upgrade modal.
5. Public catalog as admin shows the edit bar; as the seeded student it does not; no overlap with PoweredBy at 390 px.

Use `getByRole`/`getByLabel` first, then the `testId`s registered in `e2e/README.md`.

### 16.4 Verification before each commit

Per `CLAUDE.md`: `pnpm --filter @cio/api^... build && pnpm --filter @cio/api build`, the dashboard build or type check, `pnpm --filter @cio/ui prefix` for UI files, `pnpm format:changed`, `pnpm format:check`, translations, and the docs fact-check sub-agent (`skills/stage-and-commit/SKILL.md` step 4). The migration `when` check in §4 is part of this pass.

---

## 17. Delivery: work packages and order

Each package was planned as one PR, with the repo's one-migration-per-PR rule holding: the only migration is the one WP-1 added. The table records where each package stands on this branch.

| WP | Title | Implements | State |
| --- | --- | --- | --- |
| WP-1 | Data model and contracts | §4, §5 | Built: schema, `0060_onboarding_v2_and_course_builder.sql` (§4), `queries/onboarding/*`, `queries/course-build/*`, `constants/onboarding.ts`, `constants/course-build.ts`, `validation/onboarding/*`, error codes. No flag. |
| WP-2 | Session API, business and workspace | §6.1–6.5, §6.7–6.8 | Built: `routes/onboarding/*`, `services/onboarding/*`, site-name check, completion and tour. |
| WP-3 | Onboarding shell | §8 | Built: the three screens, the layout guard, `OnboardingFlowApi`, `highlight-text`, `block-stack`, `product-tour`, `owner-edit-bar`, Card `notch`, `step-progress` (unwired). |
| WP-4 | Account and verify | §9.1, §9.2 | **Not built.** |
| WP-5 | Business screen | §9.3, §9.4 | Built as one screen: the six-item accordion with the identity inside item 01, the `RadioOptionCardGroup` tile variant and the extended role enum. |
| WP-6 | Starter pipeline | §7 | Built: the `@cio/core/services/onboarding/*` pipeline, the `onboarding-bootstrap` queue and worker, brand extraction, sample content and SVG banners, `isSample` in `getOrgCourses`, and the website build that replaces the four drafts. |
| WP-7 | Preparing and Customise | §6.6, §9.5, §9.6 | Built except the Starter content dialog (C3) and the theme-specific upgrade header. `injectCustomTheme` was not changed. |
| WP-8 | Builder | §9.7 | **Not built.** |
| WP-9 | Courses page, welcome, tour | §10 | Built except the Sample badge. The building-courses card and the welcome dialog are in place. |
| WP-10 | Owner edit bar | §11 | Built: component, `(org-site)` loads, `admin-origin.server.ts`, PoweredBy `offset`. |
| WP-11 | Analytics, a11y and mobile pass | §12.2, §13 | Partly built: the seven events in §12.2, the live regions and reduced-motion rules for the shipped screens. No flag, no E2E suite. |
| WP-12 | Legacy removal | §12.3 | Built early: the legacy page, its endpoints, constants and validation are gone. |

Sequencing that was followed: the data model and contracts first, then the session API and the starter pipeline, then the shell and the screens, then the Courses page, tour and edit bar.

## 18. Open questions for product

Each had a default this plan implemented if no answer came back. The last column records what shipped.

| # | Question | What shipped |
| --- | --- | --- |
| Q1 | Learning paths are not shipped. Drop the starter path everywhere? | Dropped. The checklist row reads "Organising your starter courses" and nothing mentions a path. Still open: the outcome hints in §9.3.2 say "A new customer onboarding path" and "A path past go-live". |
| Q2 | Keep a "Skip website analysis" path, though the issue says the user must give a website or a description? | Kept as `contextMode: 'none'`; the button says "Skip website analysis". |
| Q3 | Sample content is English. Show a notice to non-English users, translate it, or neither? | **Not built:** no notice appears, and sample courses are English for every locale while AI content follows `profile.locale`. |
| Q4 | Allow one document upload (and three website fetches) on the free plan inside the builder? | Not reachable: the builder is not built and there is no free-plan exception in the code. |
| Q5 | Should onboarding AI generation count toward the org's monthly token allowance? | Recorded, not counted (`countsTowardBalance: false` on `ai_token_usage`). |
| Q6 | Subdomain hint says "Letters and numbers only" but hyphens are valid. Change the hint? | The hint was dropped; validation still accepts hyphens and the server messages explain the rule. |
| Q7 | Hide lesson-only quick actions before a lesson is open in the builder? | Not built with the builder. |
| Q8 | Drop the builder suggestions that have no backing feature? | Not built with the builder. |
| Q9 | Who sees the owner edit bar: owner only, or admins and tutors? | Admins and tutors (`isOrgManagerRole`), and only for a course that belongs to that org. |
| Q10 | The edit bar only shows when signed in on the academy host (cookies are host-only). Accept for v1? | Accepted; cookie scope unchanged. |
| Q11 | Auto-approve the first course plan in the builder? | Not built with the builder. |
| Q12 | Testimonials and the "Trusted by" wall: are there approved quotes and logos? | The Senja testimonial widget renders unconditionally on the business screen; no logo wall exists. |
| Q13 | Reset on Customise: colour only (issue) or everything (prototype)? | Colour only, with the "Brand colour reset." toast. |
| Q14 | Percentage rollout or on/off? | Neither: the flow ships on, with no flag (§12.1). |

---

## 19. Docs and help center

- `apps/help/content/help/get-started/signup.mdx` now describes the three screens: the business screen with its six items and the locking rule, the preparing screen, and the customise screen that ends on the Courses page. Its caption and the onboarding checklist's screenshot caption no longer say "step 1 of 6".
- `apps/help/content/help/get-started/guided-setup.mdx` was an unwired `draft: true` page describing the six-step flow that was never built (verify and builder steps, Customise rename/remove, Sample badge); it is **deleted**, and what still holds of it is in `signup.mdx`. The other help pages about sign-up, first courses and building courses from a website listed by the audit match the code.
- The help screenshots under `get-started/images/` were **not recaptured**: the flow on screen has changed since, so they need new captures following `skills/add-docs-image/SKILL.md` (1350×830, framed with `pnpm --filter @cio/help frame-screenshot`) against a running dashboard.
- `apps/api/.env.example` gained a note that `ANTHROPIC_API_KEY` turns on website course builds (and that the worker needs the same key and Redis); `apps/jobs/.env.example` gained `ONBOARDING_STARTER_WORKER_CONCURRENCY` and the builder's settings, and lost `COURSE_BUILDER_MODELS` and the Together, Fireworks, DeepInfra and OpenRouter keys with the rest of the open-model path. There is no `PUBLIC_ONBOARDING_V2` or `ONBOARDING_V2_ENABLED` to document (§12.1).
- `e2e/README.md` has the new `testId`s.
- `packages/ui/README.md` lists the new components (`step-progress`, `highlight-text`, `block-stack`, `product-tour`, `owner-edit-bar`, Card `notch`, `RadioOptionCardGroup` tile variant, `Password` strength meter). `video-guide-player` is not built.
