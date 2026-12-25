# Learning Paths v2

## Status

- Draft, for product and engineering review.
- Builds on the shipped v1 in [`prd/learning-paths`](../learning-paths/README.md). Everything v1 decided still stands unless this document says otherwise.

## Summary

v1 sells and runs a path as a bundle: an ordered list of courses, an optional sequential unlock, a path certificate, a public landing page and a price.

Teams that use paths for internal and customer training need more control **per course inside a path** and **per group of learners**. They want to say:

- "this course only counts once the learner passes its final quiz"
- "finish this course within 30 days of joining the path"
- "hide this course for now, but keep its place"
- "everyone in the company, including people who join next month, is on this path"

This document lists every capability v2 has to add, how each one should behave, and how it fits the ClassroomIO data model. It does not port another product screen by screen. Each section describes the outcome learners and admins should get, then the best way to get it here.

## Principles

1. **Path rules live on the path's course slot, not on the course.** A course can sit in several paths and be taken on its own. A requirement or due date set in one path never changes the course or another path. It belongs on `learning_path_course`.
2. **One progress record per learner per course stays true.** v2 never forks progress. Path rules only change how existing progress (`lesson_completion`, `submission`) is read for that path.
3. **Reuse what exists.** Deadlines and reminders follow cohort and program goals (`deadlineKind`, `relativeDays`, `reminderDaysBefore`). Groups are cohorts. Topics are tags. QR codes reuse the course share QR. Catalog hiding follows `course.isPrivate`.
4. **Parity.** Every new setting and action ships in the dashboard, `/public-api/v1/learning-paths` and the MCP server in the same PR, as AGENTS.md requires.

## Where v1 stands

| Area | v1 today | Gap |
| --- | --- | --- |
| Course order | Ordered list; `sequentialUnlock` per path (default on) | None |
| What "complete" means for a course in a path | Fixed: the course's own completion rules (`getCourseCompletionStatsForProfile`) | No per-path requirement |
| Due dates | None on paths. Deadlines exist only on cohort goals, program goals and compliance courses | No due date per course in a path |
| Taking a course out | Soft remove (`learning_path_course.removedAt`); it leaves the learner's path | No "hidden but kept in place" state |
| Enrolment | One person at a time (People page, invite link, self-enrol) | No group enrolment, no "all learners now and later" |
| Availability | `isPublished` hides the path from the catalog and blocks self-enrolment; members keep access | No way to pause access for enrolled learners |
| Catalog | Published paths appear in the catalog and Explore | No "published but unlisted" state, no separate catalogs |
| Topics | Tags exist for courses only (`tag_assignment.course_id`) | Paths cannot be tagged or filtered |
| Duration | Path header has a total-hours slot, passed `0` | No real duration, no show/hide |
| Authors | Landing page lists instructors from course tutors | No per-course author on the path overview, no toggle |
| Cover | `coverImage` | No alt text |
| Share | Path invite link | No QR code; link behaviour on sign-up is undefined |
| Certificate | Path certificate on full completion | No rule for course certificates earned inside a path |

---

## 1. Completion requirement per course in a path

### What it should do

For each course in a path, the admin chooses what the learner must do for that course to count as done **in this path**:

| Option | Meaning |
| --- | --- |
| **Course completion** (default) | The course's own completion rules, as today. |
| **Progress** | The learner has completed at least _N_% of the course. |
| **Pass an exercise** | The learner has passed one chosen exercise in that course. |
| **Progress and pass an exercise** | Both of the above. |
| **No requirement** | Counts as done once the learner opens the course. Useful for optional reading. |

- The admin sets this from the course row on the path's Courses page (row menu → "Completion requirement").
- The chosen exercise is picked from that course's exercises. Its pass mark is the exercise's own `passThreshold`. The admin can override it for this path.
- Under sequential unlock, the next course opens as soon as this requirement is met, not when the whole course is finished.
- Path progress, the path certificate and path analytics all use the requirement.
- The learner sees the requirement on the path hub course card and in the in-course ribbon, for example "Pass _Final quiz_ (80%) to continue". The ribbon updates when it is met.
- A learner who has used all their attempts on the required exercise without passing stays blocked. The admin can see this on the path People page and reset the attempt from the course.

### How to build it

- Add to `learning_path_course`:
  - `requirement jsonb` default `{ "kind": "course_completion" }`
  - shape: `{ kind: 'course_completion' | 'progress' | 'exercise' | 'progress_and_exercise' | 'none', minProgressPercent?: number, exerciseId?: uuid, passThreshold?: number }`
- Validate in Zod (`packages/utils/src/validation/learning-path`):
  - `exerciseId` must belong to the slot's course.
  - `minProgressPercent` must be 1–100.
- Replace `courseCompleteForPath(profileId, courseId)` with `pathCourseRequirementMet(profileId, pathCourse)` in `packages/core/src/services/learning-path/progress-sync.ts`. `unlockedCourses` and `evaluatePathCompletion` take the slot, not the course id.
- "Progress %" reuses the numbers `getCourseCompletionStatsForProfile` already returns (completed lessons and exercises out of the total), so the course page and the path agree.
- If the required exercise is deleted, fall back to `course_completion` and flag the slot on the path Courses page ("Requirement needs attention").
- Re-run progress sync for all path members when a requirement changes, through the existing progress-sync job.

### Acceptance

- One course in two paths, with different requirements: the learner is done in one path and not yet in the other.
- Changing a requirement updates every member's path progress and unlock state without the learner doing anything.
- API: `PATCH /public-api/v1/learning-paths/:id/courses/:courseId` accepts `requirement`; `GET` returns it. MCP: `update_learning_path_course`.

---

## 2. Due dates per course in a path

### What it should do

For each course in a path, the admin sets when it is due:

| Option | Meaning |
| --- | --- |
| **No due date** (default) | Nothing shows. |
| **Specific date** | Due on a calendar date and time, the same for everyone. |
| **Days after enrolling** | Due _N_ days after the learner joined the path, counted separately for each learner. |
| **Days after unlocking** (sequential paths only) | Due _N_ days after this course unlocked for the learner. This stops a learner who is slow on course 1 from being overdue on course 4 before they can open it. |

Learners:

- See the due date on the path hub card, the in-course ribbon and the My Learning path card, which shows the next one due.
- See a countdown in hours when less than 24 hours remain, and "Overdue by _N_ days" once it is more than a day late. Under a day late, they see "Overdue by _N_ hours".
- Can still finish overdue courses. A due date never locks content.
- See My Learning sorted by the nearest due date by default, then by enrolment date. They can also sort by title.

Reminders:

- Email reminders before the due date (default 7 days and 1 day before) and when a course becomes overdue (default once on the day after, then weekly).
- Admins set the reminder cadence per path, defaulting to an org-level setting. These are org-branded emails.
- No reminder once the requirement is met. No reminder for a course still locked behind another course.

Admins:

- Changing a due date changes it for every member. "Days after" values are recalculated from each learner's own enrolment or unlock date.
- The path People page and analytics show each learner's next due date. Overdue rows are marked, and there is an "Overdue" filter.

### How to build it

- Add to `learning_path_course`:
  - `dueKind` enum `none | absolute | relative_to_enrolment | relative_to_unlock`
  - `dueDate timestamptz`
  - `dueDays integer`
  - These mirror `programGoal.deadlineKind / deadlineDate / relativeDays`.
- Add to `learning_path_member_course`:
  - `dueAt timestamptz`: worked out per member, so reminders and "overdue" are simple indexed queries
  - `lastReminderSentAt timestamptz`
- Add `learning_path.reminderDaysBefore jsonb` default `[7, 1]` and `overdueReminderEveryDays integer` default `7`.
- Compute `dueAt` on enrolment, on unlock, and when the slot's due settings change, in the same transaction as the write that caused it.
- The reminder scan joins the existing scheduled-job worker that cohort goals use (`remind_overdue_cohort_goals`). Add one email template per kind (due soon, overdue) under `packages/email`, org-branded with `getDefaultTemplate(content, branding)`.
- Link URLs use `getDashboardBaseUrl(org)` and point to `/paths/[publicId]/courses/[courseId]`.

### Acceptance

- "Days after enrolling" with 30 days gives two learners who joined a week apart due dates a week apart.
- Editing the due days moves every member's `dueAt` and does not send a reminder for the change itself.
- A learner who meets the requirement gets no more reminders for that course.
- API: due fields on the path course resource and `dueAt` / `isOverdue` on the member course progress. MCP: `update_learning_path_course` and `list_learning_path_members` expose both.

---

## 3. Hide a course in a path without removing it

### What it should do

An admin can switch a course in a path **off** without deleting the row:

- Learners no longer see the course in the path. It does not count toward path progress, it does not block the next course, and it has no due date or reminders.
- The admin still sees it on the path Courses page, greyed out in its place, with its requirement and due settings kept.
- Switching it back **on** puts it back in the same position. Learners who already met its requirement keep that. Learners who did not see it as a new step, and their due dates start from the moment it came back on.
- If the course itself is unpublished, it behaves as hidden in every path, and the path Courses page says why.

This lets teams take a course out for a rewrite, or add a course early and release it later, without rebuilding the path.

### How to build it

- Add `learning_path_course.isActive boolean` default `true`. Keep `removedAt` for real removal.
- Every learner-facing query (`getCourseIdsInPath`, journey, progress sync, analytics totals) filters on `isActive AND course.isPublished AND removedAt IS NULL`. Admin queries return all rows with a `visibility` field: `active | hidden | course_unpublished`.
- Turning a slot on or off re-runs progress sync for path members.
- Removing a course that has progress asks: "Hide it instead?" Removing stays possible.

### Acceptance

- Hiding course 2 of 3 in a sequential path opens course 3 for anyone who finished course 1, and path progress becomes "1 of 2".
- Showing it again restores "1 of 3" and locks course 3 again for learners who have not done course 2, unless they already met course 3's requirement through independent access.

---

## 4. Enrol groups, including everyone

### What it should do

On the path People page, next to "Add people", an admin can enrol **groups**:

- **A cohort**: everyone in the cohort now, and anyone who joins it later, is enrolled. Leaving the cohort removes them from the path, unless they were also enrolled another way.
- **All learners**: every student in the organization now, and every student who joins later, is enrolled. This is how you make a path required for the whole company.

The People page gets two tabs:

- **People**: everyone enrolled. Each person shows how they were enrolled ("Direct", "Cohort: Sales onboarding", "All learners"), and can be filtered by that.
- **Groups**: the enrolled groups, with member counts. Removing a group removes only the people who have no other way in. It asks for confirmation and shows how many people that is.

Rules:

- Enrolling through a group is the same as enrolling one by one: same course grants, same progress, same emails. A setting on the group row controls whether a welcome email goes out, off by default for "All learners" so a large org does not get thousands of emails at once.
- The learner count on the path list and the path header includes group members.
- A path is reachable to its members even when it is hidden from the catalog (§6).

### How to build it

- New table `learning_path_enrollment_rule`:
  - columns: `id`, `learningPathId`, `kind` (`COHORT | ALL_LEARNERS`), `cohortId`, `sendWelcomeEmail`, `createdByProfileId`, `createdAt`, `removedAt`
  - a unique partial index so a path has at most one live `ALL_LEARNERS` rule and one live rule per cohort
- New table `learning_path_member_source`:
  - columns: `learningPathMemberId`, `source` (`DIRECT | INVITE_LINK | SELF_ENROLL | RULE`), `ruleId`, `grantedAt`, `revokedAt`
  - It mirrors `course_enrollment_grant`. A member is removed only when their last source is revoked.
- Hooks, each in the same transaction as the event that triggers it:
  - Cohort member added or removed → apply or revoke `COHORT` rules for that cohort.
  - Organization STUDENT member created or removed → apply or revoke `ALL_LEARNERS` rules for that org.
  - Rule created → backfill in a background job (BullMQ). The job is idempotent: it reuses the enrol function and skips people who are already members.
- Student limits: "All learners" only enrols people who are already org students, so it adds no org seats. A cohort rule follows the cohort's own seat checks.

### Acceptance

- A student who joins the org after an "All learners" rule exists is a member of the path within one job cycle, with the right due dates.
- A learner enrolled directly and through a cohort keeps the path after leaving the cohort.
- API: `GET/POST/DELETE /public-api/v1/learning-paths/:id/enrollment-rules`, and `source` on members. MCP: `list_learning_path_enrollment_rules`, `add_learning_path_enrollment_rule`, `remove_learning_path_enrollment_rule`.

---

## 5. Pause access

### What it should do

Separate from publishing, an admin can **pause** a path:

- Enrolled learners still see it in My Learning, marked "Unavailable". The hub explains that the admin has paused it. Courses they can reach only through this path cannot be opened.
- Learners who reach a course another way (enrolled directly, or through a cohort) keep that access.
- Due-date reminders stop while the path is paused. Due dates do not move.
- Resuming restores everything as it was. Progress is never lost.

Use it to close a path for a short time (an audit, a content freeze, a contract gap) without unenrolling anyone.

### How to build it

- Add `learning_path.pausedAt timestamptz` (null means available).
- `assertCourseNotLockedForStudent` treats a paused path as granting no access. The standalone-grant bypass already covers the "reached another way" rule.
- Reminder scan skips paused paths.

---

## 6. Catalog visibility and catalogs

### What it should do

**Show in catalog** (on by default): a published path is listed on the org site, in the path catalog and in Explore. Turned **off**, the path is published but unlisted. Only members and people with the share link (§10) can reach it. This is the usual setting for internal training paths, and the same model as a private course.

**Catalogs** (later phase): an organization can have more than one catalog, each shown to a set of learners (everyone, or chosen cohorts). An admin picks which catalogs a path, or a course, appears in. A learner's Explore page shows the union of the catalogs they can see. Being left out of a catalog never removes access to a path someone is enrolled in.

### How to build it

- Phase 1: add `learning_path.isPrivate boolean` default `false`, with the same rules as `course.isPrivate` in AGENTS.md:
  - Excluded in the query from the landing page, catalog, Explore, search, sitemap, tag counts and public routes for non-members.
  - Self-enrolment without the share link is rejected.
  - Add a test that a private path is absent from each surface.
- Phase 2: `catalog` (id, organizationId, name, isDefault) and `catalog_audience` (catalogId, kind `ALL_LEARNERS | COHORT`, cohortId), with `catalog_item` (catalogId, courseId or learningPathId). This affects courses as much as paths, so it gets its own PRD before it is built.

---

## 7. Topics

### What it should do

Admins tag a path with the org's existing tags, the same picker courses use. Tags show on path cards. The catalog and Explore tag filters return paths as well as courses. Tag counts include paths and exclude private ones.

### How to build it

- New table `learning_path_tag_assignment` (tagId, learningPathId, createdAt), unique on the pair. A separate table keeps `tag_assignment.course_id` NOT NULL and its FKs simple.
- Extend tag queries and `set_course_tags`-style endpoints with a path version: `PUT /public-api/v1/learning-paths/:id/tags`, MCP `set_learning_path_tags`.

---

## 8. Duration

### What it should do

- The path shows an estimated time to complete. It is the sum of the estimated times of its visible courses, recalculated when courses are added, hidden or changed.
- The admin can override it with their own value, and go back to the automatic one.
- A **Show duration** switch controls whether learners and visitors see it on the hub, the path card and the landing page.

### How to build it

- Courses need an estimate first: add `course.estimatedMinutes` (nullable, admin-editable). Fall back to an automatic figure:
  - uploaded video length (`durationSeconds`)
  - plus about 200 words per minute for lesson text
  - plus a fixed allowance per exercise question
- This also fills the course card, which has the same gap.
- Add `learning_path.durationMinutesOverride integer` and `learning_path.showDuration boolean` default `true`. The displayed value is the override if set, otherwise the sum.
- Replace the hard-coded `totalHours={0}` in `path-detail.svelte`.

---

## 9. Show course authors

### What it should do

A **Show authors** switch on the path. When on, each course card on the path hub and on the public path page shows who made it, from the course's tutors, with avatar and name. When off, no names show. The landing page's instructor section keeps its own switch.

### How to build it

- Add `learning_path.showAuthors boolean` default `false`. Return the course tutors (`groupmember` with the TUTOR role) on the journey and public path responses only when it is on.

---

## 10. Share link and QR code

### What it should do

In the path's share dialog:

- **Share link** switch. When on, the path has one link. Anyone signed in to the org can open it and join the path. Someone without an account can sign up through it, unless the org has turned sign-up off (`disableSignup`). In that case they see the org's sign-up-disabled message.
- **Copy link** and **Download QR code** (PNG, named after the path).
- Turning the link off kills it. Turning it on again makes a new link, so old copies stop working.
- The link works for unlisted paths (§6). That is how most internal paths get shared.

### How to build it

- Reuse the path `invite_link` (`resource_type = 'LEARNING_PATH'`) and the course `share-qr-image.svelte` component.
- Turning the switch on creates or rotates the token; turning it off revokes it.
- Sign-up through the link calls the same enrol function, with source `INVITE_LINK` (§4).

---

## 11. Cover image alt text

### What it should do

Admins add alt text when they set the path cover. It is used everywhere the cover renders: cards, hub and landing page. When empty, the cover is treated as decorative (`alt=""`).

### How to build it

- Add `learning_path.coverImageAlt text`. Do the same for `course` in the same change, so course and path covers stay consistent.

---

## 12. Certificates earned inside a path

### What it should do

The path certificate settings get one more choice: **When a learner finishes this path, award**

- "the path certificate and each course's own certificate" (today's behaviour, default), or
- "only the path certificate".

With "only the path certificate", course certificates are not issued for courses completed **through this path**. If the learner also has independent access to a course, they still get that course's certificate.

### How to build it

- Add `certificate.replacesCourseCertificates boolean` in the path's `certificate` jsonb.
- The course certificate issuer checks whether the learner's only live grant for the course is a `LEARNING_PATH` grant from a path with this setting on.

---

## 13. Reporting

### What it should do

The path analytics and People pages add:

- per learner and course: status, completed date, due date, overdue
- the requirement each course uses, and how many learners are blocked on it, for example "failed the required exercise with no attempts left"
- how each learner was enrolled (§4)
- CSV export of all of the above

When a path is deleted, its history stays in reports, labelled "Path deleted". Deleting a path soft-deletes it. It never removes completion records or certificates.

### How to build it

- Add `learning_path.deletedAt` and filter it out everywhere except reports and certificate verification.
- Export follows the existing course analytics export.

---

## Data model summary

One migration file for the whole change (see AGENTS.md, Database migrations).

| Table | Change |
| --- | --- |
| `learning_path` | add `pausedAt`, `isPrivate`, `showAuthors`, `showDuration`, `durationMinutesOverride`, `coverImageAlt`, `reminderDaysBefore`, `overdueReminderEveryDays`, `deletedAt`; `certificate.replacesCourseCertificates` |
| `learning_path_course` | add `requirement`, `isActive`, `dueKind`, `dueDate`, `dueDays` |
| `learning_path_member_course` | add `dueAt`, `lastReminderSentAt`; index on `dueAt` |
| `learning_path_enrollment_rule` | new |
| `learning_path_member_source` | new; backfill one `DIRECT` row per existing member |
| `learning_path_tag_assignment` | new |
| `course` | add `estimatedMinutes`, `coverImageAlt` |
| `catalog`, `catalog_audience`, `catalog_item` | phase 2, separate PRD |

## API and MCP

Every v2 item ships with:

- the route change and its OpenAPI docs
- the MCP tool change
- the `v1-mcp-usage.ts` mapping
- tests on all three surfaces

| Capability | Public API | MCP tool |
| --- | --- | --- |
| Pause, private, duration, authors, alt text, reminders, certificate choice | New fields on `PATCH /learning-paths/:pathId` | New fields on `update_learning_path` |
| Member due dates and how they were enrolled | New fields on `GET /learning-paths/:pathId/members` | New fields on `list_learning_path_members`, `get_learning_path_member` |
| Overdue and requirement data in analytics | New fields on `GET /learning-paths/:pathId/analytics` | New fields on `get_learning_path_analytics` |
| Report CSV export | `GET /learning-paths/:pathId/report` | `export_learning_path_report` |
| Requirement, due date, hide per course | `PATCH /learning-paths/:pathId/courses/:courseId` | `update_learning_path_course` |
| Group enrolment | `GET/POST/DELETE /learning-paths/:pathId/enrollment-rules` | `list_` / `add_` / `remove_learning_path_enrollment_rule` |
| Tags | `PUT /learning-paths/:pathId/tags` | `set_learning_path_tags` |

## Suggested order

1. Per-course requirement (§1) and hide (§3): both change how progress is read, so build them together.
2. Due dates and reminders (§2).
3. Group and "All learners" enrolment (§4).
4. Unlisted paths (§6, phase 1) and the share link with QR (§10).
5. Pause (§5), tags (§7), duration (§8), authors (§9), alt text (§11), certificate choice (§12).
6. Reporting additions (§13).
7. Catalogs (§6, phase 2), as its own PRD.

## Open questions

1. When a course is added to a path that a learner has already completed, does the path go back to "in progress"? Recommendation: yes. A path certificate already issued stays valid.
2. Should "Days after unlocking" (§2) be the default for sequential paths? Recommendation: yes, because "days after enrolling" makes later courses overdue before they can open.
3. Should "All learners" include tutors and admins? Recommendation: no, students only, matching how course grants work today.
4. Overdue reminders: should there be a cap (for example, stop after 4)? Recommendation: yes, configurable per org.

## Out of scope

- Branching paths, electives, "pick 3 of 5".
- Recurring retraining on paths (compliance courses already handle this for single courses).
- Manager or team-lead views of their reports' path progress.
