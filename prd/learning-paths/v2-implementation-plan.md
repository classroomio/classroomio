# Learning Paths v2: implementation plan

Source: [classroomio/classroomio#1727](https://github.com/classroomio/classroomio/issues/1727).
Builds on v1 ([README.md](./README.md)). Everything v1 decided stands unless this plan says otherwise.

This plan is how the PRD maps onto the code. Where the plan departs from the PRD, the
**Departures** section says why.

## Departures from the PRD

| PRD | Plan | Why |
| --- | --- | --- |
| §13 adds `learning_path.deletedAt` | Keep the existing soft delete (`learning_path.status = 'DELETED'`, slug tombstoned) | v1 already soft-deletes paths. A second flag would let the two disagree. Reports and certificate verification read deleted paths. Everything else keeps filtering on `status = 'ACTIVE'` |
| §1 "No requirement: counts as done once the learner opens the course" | New `learning_path_member_course.openedAt`, stamped the first time the learner opens the course through the path | Nothing records "opened" today. Progress > 0 is not "opened": an optional reading course with no completable items would never count |
| §1 requirement is evaluated in two places (SQL journey and TS progress sync) | One pure evaluator `isPathCourseRequirementMet()` in `@cio/utils`, applied by `evaluateMemberPathCourses()` in core. Both the journey and progress sync feed it the same facts (recorded completion, progress %, required-exercise pass, opened) and sequential unlock is computed from its result in TS | Two implementations of "met" would drift. The journey keeps one SQL statement for the facts; the rule lives in one function |
| §2 "relative to enrolment" counts from `enrolledAt` | Counts from the later of `enrolledAt` and the slot's `activeSince` (set when the slot is added, re-added or switched back on) | A course added to, or switched back on in, a path someone joined a year ago would otherwise be overdue on arrival. The PRD asks for this for re-activation (§3); adding a course is the same case |
| §2 reminder cadence "defaults to an org-level setting" | Per-path settings with platform defaults (`[7, 1]` before, every 7 days overdue, at most 4 overdue reminders). No org-level setting in this change | The org settings page has no reminder section to extend, and a per-path default covers the behaviour. An org default can be added later without a schema change on the path |
| Open question 4 (cap overdue reminders) | `learning_path.overdueReminderLimit` default 4, `0` means no overdue reminders | Adopts the recommendation, per path for the reason above |
| §2 `dueAt` computed "in the same transaction as the write that caused it" | `dueAt` is written by progress sync, which already runs on enrolment, unlock, slot changes (path-wide job) and the daily reconcile | Progress sync is the single writer of `learning_path_member_course`. Computing `dueAt` anywhere else would add a second writer for the same row |
| §6 phase 2 catalogs | Not built | The PRD itself defers it to its own PRD |
| §3 hidden course and course access | A hidden slot or a paused path grants no access through that path. A soft-removed slot still keeps v1 behaviour (grant stays usable) | §3 says learners "no longer see the course"; §5 says paused paths grant nothing. Removal behaviour is a v1 decision this change does not revisit |
| §1 `requirement_met_at` column | No new column: the member course cache's `status = 'COMPLETED'` and `completed_at` now mean the slot's requirement is met | The cache already had a completion timestamp that every report reads. A second one would let the two disagree |
| §4 rules apply "the moment someone joins the group" | Cohort and org membership changes schedule a rule sync job, and a maintenance job reconciles every live rule every 15 minutes | The job retries and catches joins from paths that do not schedule a sync (imports, SSO). Removing a rule removes only members with no other live source |
| §4 source "Group" | Every way into a path is a `learning_path_member_source` row (`DIRECT`, `INVITE_LINK`, `SELF_ENROLL`, `RULE`). Removing a member by hand is refused with 409 while a group holds them | Without per-source rows, removing a cohort would remove people who were also added by hand |
| §2 reminder email preference | Due reminders reuse the cohort reminder email toggle (`cohortReminder`); its dashboard label now reads "Goal and due date reminders" | Learners already control reminder emails with it; a second toggle for the same kind of email adds a setting without a reason |
| §11 `course.cover_image_alt` | The column is `course.banner_image_alt`, next to `banner_image` | The course image column is `banner_image` |
| §10 regenerate share link | Re-enabling a disabled path share link issues a new token | Turning a leaked link off and on again should not bring the leaked link back |
| §1–§12 automation surface | The dashboard uses the internal `/learning-path` routes (session only). The public API (`/public-api/v1/learning-paths`) and every MCP learning path tool cover the same settings, course rules, groups, tags, report and share link, following the v1-first design from #1718 | Main moved all learning path MCP tools onto the public API while this branch was open; the v2 additions follow it |

## Open questions: decisions taken

1. Course added to a completed path: the path goes back to in progress. An issued certificate stays valid. (Already v1 behaviour through progress sync; covered by a test.)
2. "Days after unlocking" is the due kind offered first in sequential paths in the dashboard picker (dashboard commit). Stored default stays `none`.
3. "All learners" and cohort groups enrol active students only. Deactivated and archived org members are skipped, and people archived after joining are not removed.
4. Overdue reminders are capped, see Departures.

## Data model (one migration)

`learning_path`

- `paused_at timestamptz` null = available
- `is_private boolean not null default false`
- `show_authors boolean not null default false`
- `show_duration boolean not null default true`
- `duration_minutes_override integer` (nullable, ≥ 1)
- `cover_image_alt text`
- `reminder_days_before jsonb not null default '[7, 1]'`
- `overdue_reminder_every_days integer not null default 7`
- `overdue_reminder_limit integer not null default 4`
- `certificate.replacesCourseCertificates` inside the existing jsonb (no column)

`learning_path_course`

- `requirement jsonb not null default '{"kind":"course_completion"}'`
- `is_active boolean not null default true`
- `active_since timestamptz not null default now()`
- `due_kind LEARNING_PATH_COURSE_DUE_KIND not null default 'none'` (`none | absolute | relative_to_enrolment | relative_to_unlock`)
- `due_date timestamptz`, `due_days integer`

`learning_path_member_course`

- `due_at timestamptz`, `opened_at timestamptz` (`completed_at` now records when the requirement was met)
- `last_reminder_sent_at timestamptz`, `last_reminder_kind varchar`, `overdue_reminder_count integer not null default 0`
- index `(due_at) WHERE due_at IS NOT NULL AND completed_at IS NULL`

`learning_path_enrollment_rule` (new)

- `id`, `learning_path_id`, `kind LEARNING_PATH_ENROLLMENT_RULE_KIND (COHORT | ALL_LEARNERS)`, `cohort_id`, `send_welcome_email`, `created_by_profile_id`, `created_at`, `removed_at`
- partial unique: one live `ALL_LEARNERS` rule per path; one live rule per `(path, cohort)`
- check: `COHORT` ⇔ `cohort_id IS NOT NULL`

`learning_path_member_source` (new)

- `id`, `learning_path_member_id`, `source LEARNING_PATH_MEMBER_SOURCE (DIRECT | INVITE_LINK | SELF_ENROLL | RULE)`, `rule_id`, `granted_at`, `revoked_at`
- partial unique on live `(member, source)` for non-rule sources and live `(member, rule_id)` for rules
- backfill: one `DIRECT` row per existing live member (`SELF_ENROLL` when the member is a student who joined a self-enrolment path is not knowable, so `DIRECT` for all)

`learning_path_tag_assignment` (new)

- `tag_id`, `learning_path_id`, `created_at`, unique `(tag_id, learning_path_id)`

`course`

- `estimated_minutes integer` (nullable, admin-editable)
- `banner_image_alt text`

## Phases (one PR)

The first commit ships the API, public API, MCP, jobs, emails, docs and tests for all six phases. The second commit ships the dashboard UI (including the share-link QR code), the help-center pages, and the course banner alt text in the journey and path course list.

1. Requirement per course (§1) and hide (§3)
2. Due dates and reminders (§2)
3. Group enrolment (§4)
4. Unlisted paths (§6 phase 1) and share link with QR (§10)
5. Pause (§5), tags (§7), duration (§8), authors (§9), alt text (§11), certificate choice (§12)
6. Reporting (§13)

The per-phase file lists follow.
