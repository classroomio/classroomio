# Check-ins PRD

## Status

- Draft, not started
- Prototype: [`prototypes/check-ins/index.html`](../../prototypes/check-ins/index.html), the full flow on real dashboard screens

## Date

- December 10, 2026

## Purpose

Let a learner book a check-in, a one-to-one meeting with an instructor, from inside a course, and let the instructor pass them, fail them, or confirm they attended. The author picks which per check-in. Passing completes the course item, which opens the next item and, when it is the last required item, the next course in a learning path.

The product name is **Check-in**. It names the meeting, not the number of people in it, so later formats (group, panel) stay check-ins. A teachback is one use, and the first we design for: after studying the material, the learner presents or "teaches" it back to an instructor, who signs them off. Paychex's sales onboarding is the reference pattern (see External Research).

Build the scheduling underneath as a general **booking** capability, not as a teachback feature, so office hours, coaching and other time-based features can reuse it later.

## Problem Statement

Orgs that train salespeople, support staff and implementation teams finish a course with a live check: the learner pitches, demos or explains back, and a coach signs them off. Today they run that outside ClassroomIO. The learner books through a separate tool, the coach records the result in a spreadsheet, and the course cannot tell whether the learner passed, so it cannot hold back the next course or issue the certificate at the right time.

## Product Thesis

A check-in is a **step inside a course whose completion depends on an instructor's result after a scheduled meeting**. Three things change at different speeds and must stay separate:

1. **Availability**: when an instructor can be booked. It belongs to the instructor.
2. **Booking**: one scheduled meeting between a host and a learner, for a purpose.
3. **Outcome**: whether the learner passed the course item. It belongs to the learner's progress, not to the booking.

A booking that took place is not a pass. A no-show or a fail leaves the item incomplete and the learner books again, as the retry policy allows.

## External Research

- **Paychex "Selling Simplified"** is a 10-week blended sales onboarding program. In each skill, the rep records a video role-play in Rehearsal and submits it to an instructor for feedback. It ends in week 10 with a presentation certification reviewed by a district sales manager and a learning coach. ([ELB Learning case study](https://elblearning.com/case-studies/paycheck-rehearsal), [casestudies.com summary](https://www.casestudies.com/company/elb-learning/case-study/paychex-customer-case-study))
- **Paychex instructor certification** includes a final teach-back. ([Training Magazine](https://trainingmag.com/pinnacle-of-service/))
- Nothing public places teachbacks inside the Paychex Flex software. It is a training method, not a Paychex Flex LMS feature.
- **Calendly** can book through `POST /invitees` (OAuth per user) and sends `invitee.created`, `invitee.canceled` and `invitee.rescheduled` webhooks. A reschedule arrives as a cancel plus a create. A Calendly community post says the Scheduling API and webhooks are on the Free plan, limited to 5 API bookings per user per day. ([Create Event Invitee](https://developer.calendly.com/api-docs/calendly-api/scheduled-events/create-event-invitee), [webhooks](https://developer.calendly.com/receive-data-from-scheduled-events-in-real-time-with-webhook-subscriptions), [Free plan post](https://community.calendly.com/developer-faq-62/scheduling-api-post-invitees-and-webhooks-now-available-on-the-free-plan-6162))
- **Cal.com** v2 has `POST /v2/bookings` and webhooks with a `BOOKING_CREATED` trigger. I could not confirm that booking metadata is returned in the webhook payload. Verify that before relying on it. ([create a booking](https://cal.com/docs/api-reference/v2/bookings/create-a-booking.md), [org webhooks](https://cal.com/docs/api-reference/v2/orgs-webhooks/create-a-webhook.md))

## Current-State Audit

| Concept | Existing code | Notes |
| --- | --- | --- |
| Course types | `COURSE_TYPE_VALUES` = `SELF_PACED`, `LIVE_CLASS`, `COMPLIANCE`, `PUBLIC` (`packages/utils/src/constants/course-type.ts`) | Mutually exclusive. A check-in is not a course type (decision 1) |
| Lesson completion | `LESSON_COMPLETION_POLICIES` = `manual`, `video_watch`, `none` (`packages/utils/src/functions/course-progression.ts`) | No instructor-only completion today |
| Exercise completion | `completionPolicy` = `submitted`, `passed`, `none`, plus `passThreshold` | `passed` already blocks the learner until a teacher grades manual questions |
| Retakes | `exercise.allow_multiple_attempts` boolean | Too coarse for the retry policy in decision 6. Verify how attempts are counted before reusing it |
| Question types | `packages/question-types` registry with `manualGradingRequired`, `autoGradable` | A new type registers here |
| Async teachback | `VIDEO_RECORDING` question type (`prd/video-recording-question-type [DONE]`) | Already works: video question + `passed` + sequential progression |
| Calendar invites | `buildSessionIcs` in `packages/email/src/ics.ts`, used by `apps/api/src/services/course/session-invite.ts` | Supports `uid`, `sequence`, `method`, alarms. Reuse for booking, reschedule and cancel |
| Reminders | `apps/jobs/src/processors/notifications/session-reminder-scan.ts`, gated on `LIVE_CLASS` | Bookings get their own scan. Do not widen the course scan |
| Live session fields | `lesson.lesson_at`, `lesson.call_url` | One time per lesson for the whole class. Not per learner |
| Related PRD | `prd/events/README.md` | Events are admin-scheduled, one-to-many. Bookings are learner-picked, one-to-one. They share `.ics`, reminders and the timezone rules, not tables |

## Primary Users

1. **Learner**: books a slot, attends, sees the result, books again if needed.
2. **Instructor (course team: tutors and admins on the course)**: sets availability, runs the check-in, passes or fails the learner or confirms attendance.
3. **Org admin**: adds a check-in to a course or learning path and reads completion.

## Goals

1. A course author can add a check-in step to any course, alongside self-paced material.
2. A learner can book a slot from any course instructor without leaving ClassroomIO and receives a calendar invite.
3. An instructor can pass or fail the learner, or confirm attendance, from Submissions; a pass or attendance completes the item and moves the learner on.
4. The booking model is general enough that office hours and coaching can reuse it without a schema change.

## Non-Goals (v1)

1. Video conferencing. The meeting link is the host's own Zoom, Meet or Teams URL.
2. Google or Microsoft calendar sync (Phase 2).
3. Native Calendly or Cal.com integration (see decision 8).
4. Group, panel and peer check-ins. See Deferred Formats.
5. Rubric scoring. The result is pass or fail, or attendance.
6. Payments for check-ins.
7. Timetabling: recurring classes, matching tutors to students, reassignment, approvals for bulk changes, attendance tracking. ClassroomIO is not a tutoring operations product.
8. A combined "Schedule" page across bookings, live classes and events. Reconsider it once Events (`prd/events/README.md`) ships. Until then, the course item shows the learner's booking and each course's Submissions board shows the instructor's check-ins.

## Confirmed Product Decisions

1. **Not a course type.** Course types are exclusive, and the reference pattern is self-paced material followed by a check-in. A course that is only a check-in is a course with one item.
2. **A check-in is an exercise containing a new "Check-in" question type.** Exercises already own submissions, manual grading, feedback, the `passed` completion rule, grading notifications and analytics. An exercise can mix a check-in with other questions, for example "upload your deck" plus "book your check-in".
3. **Host: any course instructor.** The learner sees the combined open slots of every course team member who has set availability. When several are free at the same time, the slot goes to the one with the fewest upcoming bookings, then the one booked least recently. Any course instructor can grade, not only the host.
4. **Result type, chosen per question.** The check-in question has no points scale. The author picks one `resultMode`:
   - `verdict`: the instructor passes or fails the learner. For teachbacks, oral exams and practical sign-offs.
   - `attendance`: the instructor confirms the learner attended, and attending completes the item. For coaching and mentoring calls.
   Both modes resolve to the same question outcome, so the exercise keeps the `passed` completion rule in both: Passed or Attended counts as passed. Not passed or Didn't attend keeps the exercise incomplete, even if other questions score above `passThreshold`. Booking alone never completes the item, in either mode.
5. **Passing (or attending, in attendance mode) completes the item.** It then follows the existing rules: sequential progression opens the next item, and course completion moves the learner along a learning path and issues the certificate.
6. **Retry after a fail or a no-show is configurable per question**:
   - `retryPolicy`: `immediate` (book again at once), `cooldown` (after `cooldownHours`), or `instructor_reopens` (blocked until an instructor reopens it).
   - `maxAttempts`: a number or unlimited. When used up, only an instructor can reopen.
   - A **no-show** counts as an attempt only when the instructor marks it so.
7. **Availability belongs to the person, not the course.** One schedule per instructor per org serves every course they teach and every future booking feature.
8. **Native booking first; external tools are an escape hatch.** Every instructor needing a Calendly or Cal.com account does not work for enterprise or self-hosted orgs, and the link from an external booking back to our learner and item depends on webhook metadata we could not confirm. Phase 2 adds an "external booking link" option: the instructor pastes their Calendly or Cal.com URL, the learner books there, and the instructor still passes or fails in Submissions. Calendar sync (Google, Microsoft) is the priority integration, because it stops double-booking.
9. **Times are timezone-explicit**, following `prd/events/README.md` decision 14: availability is stored in the host's IANA timezone, and slots are shown in the learner's timezone with the abbreviation.
10. **One question type, with a `format` setting. v1 ships only `one_on_one`.** Group and panel check-ins are deferred because of their edge cases (see Deferred Formats). When they come, they are new `format` values, not new question types, so authoring, results, retries, learner states, progression, Submissions and the API stay one implementation. The v1 editor does not show `format`: with one value there is nothing to choose.

## Open Product Decisions

1. Does a check-in in a **cohort** limit hosts to the cohort's instructors? (Default: no, any course instructor.)
2. Can a learner **reschedule or cancel**, and up to how many hours before the start? Proposed default: up to 24 hours before.
3. Should the instructor see the learner's **earlier answers** in the same exercise from the booking screen?
4. Should the instructor be able to **record the check-in or attach notes** visible to the learner, or keep feedback as the existing grading comment?

## User Stories

### Course author

1. As an author, I choose **Add content → Check-in**, pick a section and a title, and get an exercise that already holds a check-in question and requires a pass.
2. As an author, I add a check-in question to an existing exercise from the question type menu, and set the duration, instructions for the learner, the result type (pass or fail, or attendance), the retry policy and the max attempts.
3. As an author, I set the exercise to `passed` so the learner cannot move on until signed off. The check-in shortcut does this for me.

### Learner

1. As a learner, I open the check-in item, see the open slots for the next N days in my timezone, and book one.
2. As a learner, I receive an email with a calendar invite and the meeting link, and reminders before it starts.
3. As a learner, I see my booking, and can reschedule or cancel within the allowed window.
4. As a learner, after a fail I see the feedback and, if the retry policy allows, book again.

### Instructor

1. As an instructor, I set my weekly hours, timezone, buffers and meeting link once for the org.
2. As an instructor, I see booked and finished check-ins on each course's Submissions board. A page listing my check-ins across courses is Phase 2.
3. As an instructor, after the check-in I open the submission, mark pass or fail (or attended, in attendance mode), mark a no-show, and write feedback.
4. As an instructor, I can reopen a check-in item for a learner who has run out of attempts.

## Functional Requirements

### FR-1: Instructor availability

- Weekly recurring hours per weekday, IANA timezone, date overrides (days off, extra hours).
- Booking rules: minimum notice (default 12 hours), how far ahead a learner can book (default 30 days), buffer between check-ins (default 10 minutes), and an optional cap on check-ins per day (default none).
- Default meeting link (any http/https URL, validated with `isAllowedHref`).
- Set on a new **Availability** page under Personal settings (`/org/<slug>/settings/availability`), next to Notifications. It uses the existing settings page layout and save bar.

### FR-2: Question authoring

- New question type `CHECK_IN` in `packages/question-types`, with `manualGradingRequired: true` and `autoGradable: false`.
- Settings: `format` (`one_on_one` only in v1, stored but not shown), `durationMinutes` (15, 30, 45, 60), `instructions` (rich text shown before booking), `resultMode` (`verdict` default, or `attendance`), `retryPolicy`, `cooldownHours`, `maxAttempts`.
- The editor shows `resultMode` as a **Result** radio: "Instructor passes or fails" and "Instructor confirms attendance", each with a one-line example of when to use it.
- At most one check-in question per exercise in v1.
- The question type menu gets a group "With an instructor" holding "Check-in". The editor shows the check-in settings where answer options normally sit, and shows "Pass or fail · graded by an instructor" (or "Attendance · confirmed by an instructor") instead of points.
- The editor lists which course instructors have availability, so an author can see when nobody can be booked.
- The exercise header badge reads "Instructor graded" instead of "Auto-grade".
- **Add content → Check-in** is a shortcut. The card reads "Learners book a check-in with an instructor, who then passes them or confirms they attended. Use it for teachbacks, oral exams or coaching calls." in the existing Add content dialog. Its second step matches the exercise step (section, title). Finish creates the exercise with one check-in question (30 minutes, 3 attempts, book again right away), sets the completion rule to `passed`, and opens the editor. A check-in is an exercise in every other place: content list, sidebar, API and MCP. It gets its own icon and a "Check-in · 30 min" chip in the content list.
- While an exercise holds a check-in question, "Allow multiple attempts" is on and locked in the exercise settings, because `maxAttempts` on the question decides.
- While an exercise holds a check-in question, its completion rule is `passed` or `none`, never `submitted`, because booking creates the submission before the meeting happens. Adding a check-in question to an exercise set to `submitted` switches it to `passed` and tells the author. The API and MCP apply the same rule.

### FR-3: Slot calculation

- Slots = each eligible host's availability, minus existing bookings and buffers, minus the minimum notice, inside the booking window, split into `durationMinutes` intervals.
- Eligible hosts = course team members with availability set.
- Computed on the server. The learner receives slot times only, never the instructor's schedule or other bookings.

### FR-4: Booking

- **Booking is the exercise's submit action.** In an exercise that mixes a check-in with other questions (for example "upload your deck"), the learner answers the other questions first, and the Book button submits those answers together with the chosen slot. One request creates the `booking`, its `booking_attendee` row and one submission holding every answer, in one transaction. Book stays disabled until the other required questions are answered, so the scan never meets a submission with missing answers. Rescheduling changes only the booking. Booking again after a fail creates a new submission for the new attempt, prefilled with the previous attempt's other answers.
- The submission follows the existing Submissions board columns:
  - **In progress** while the check-in is upcoming. The card shows the check-in time, host and attempt.
  - **Submitted** once the check-in's end time passes, moved by the booking scan (FR-5). This sends graders the existing "new submission to grade" notification, and the card shows "Needs a result".
  - **Graded** once an instructor gives the result. The card shows Passed, Not passed, Attended or Didn't attend.
- Guard against double-booking with a database constraint on host and time range, including the host's buffer (see Data model).
- Calendar invite via `buildSessionIcs` with a stable `uid` per booking. Reschedule bumps `sequence`. Cancel sends `method: 'CANCEL'`.
- Org-branded emails to the learner, and a notification to the host.

### FR-5: Reminders

- Defaults: 24 hours and 1 hour before, to both the learner and the host.
- A new booking scan. Do not widen the `LIVE_CLASS` scan. Each run does two things:
  - Sends reminders for upcoming bookings, idempotent per booking, recipient, reminder kind and `starts_at`. Including the start time means a rescheduled booking gets reminders for its new time, and the old time's reminders are never sent twice.
  - Moves ended bookings whose submission is still In progress to Submitted, and sends the "new submission to grade" notification. It is idempotent on the submission's state, so a missed run is picked up by the next one.
  - The notification is tracked per submission with an explicit marker, `submission.grader_notice`: `pending` or `sent`, empty for every other submission. A check-in submission is set to `pending` when the scan moves it to Submitted, and a scored-question retake when the learner submits it. It becomes `sent` only after the notification is queued. Each run retries every `pending` submission, whatever the exercise's current questions, so a failed send is retried even if the author later removes the check-in, and submissions that existed before a check-in was added are never picked up. Today `sendExerciseSubmissionUpdateEmail` (`apps/api/src/services/submission/submission.ts`) catches enqueue errors and returns normally, so the check-in path needs a variant that reports failure to the scan. Its idempotency key includes the submission id (`check-in-submitted:<submissionId>`), not the existing course, exercise and learner key, so a new attempt's notice is never suppressed by an earlier attempt's job.

### FR-6: Result

- In the existing grading dialog, the check-in question shows the booking (time, host, meeting link) and the attempt number in place of the points field. In `verdict` mode the instructor picks **Passed**, **Not passed** or **Didn't attend**. In `attendance` mode the choices are **Attended** and **Didn't attend**. Either way the instructor writes feedback in the existing comment field, and clicks **Submit result**. The Details panel shows "Result" in place of "Total grade". "Grade with AI" is hidden for check-in questions.
- **Pass** / **Attended**: marks the attendee `attended`, the booking `completed` and the question passed, and lets the exercise reach `passed`.
- **Fail**: marks the attendee `attended`, the booking `completed` and the question failed. The retry policy decides whether the learner can book again.
- **No-show**: marks the attendee `no_show` and the booking `completed`. The instructor chooses whether it counts as an attempt.
- Grading uses the existing notification path to the learner.
- **Reopen**: resets attempts for one learner on one question.

### FR-7: Learner states

The item shows exactly one of:

- **Before booking:** "Book your check-in".
- **Booked:** "Booked for <time>" (with reschedule and cancel).
- **After the meeting:** "Waiting for your instructor's result".
- **Done:** "Passed" ("Attended" in attendance mode).
- **Not passed:** "Not passed, book again", "Not passed, available again on <date>" or "Not passed, ask your instructor to reopen", depending on the retry policy and attempts left.
- **No-show:** "Didn't attend, book again", "Didn't attend, available again on <date>" or "Didn't attend, ask your instructor to reopen", by the same rules.
- **Check-in passed, other questions below the pass mark:** "Check-in passed, retake the other questions", then "Check-in passed, waiting for your other answers to be graded" once the retake is submitted and needs manual grading.

### FR-8: Public API and MCP parity

Every dashboard action ships with a `/public-api/v1` route, an MCP tool, the `v1-mcp-usage.ts` mapping, tests and API docs, as AGENTS.md requires:
- Read and update instructor availability.
- List bookings (by course, host, learner, status).
- Give a check-in result (passed, not passed, attended, didn't attend) and reopen.
- Create the check-in question (extends `add_exercise_question`).

## Technical Design

### Data model

```text
availability_schedule
  id, organization_id, profile_id (host), timezone,
  weekly_hours jsonb (per weekday: list of start/end minutes),
  min_notice_minutes, booking_window_days, buffer_minutes,
  meeting_url, created_at, updated_at
  unique (organization_id, profile_id)

availability_override
  id, schedule_id, date, kind ('unavailable' | 'available'),
  start_minute, end_minute

booking                                              -- one scheduled meeting (the slot)
  id, organization_id,
  host_profile_id,
  starts_at timestamptz, ends_at timestamptz,
  capacity integer not null default 1,              -- v1 enforces 1
  status ('scheduled' | 'cancelled' | 'completed'),
  meeting_url,
  subject_type ('exercise_question'), subject_id,   -- what the booking is for
  course_id,                                         -- real FK for the v1 subject
  blocked_until timestamptz not null,               -- ends_at + the host's buffer at booking time
  ics_sequence integer,
  cancelled_by, cancelled_at, created_at, updated_at
  exclude using gist (host_profile_id with =, tstzrange(starts_at, blocked_until) with &&)
    where status = 'scheduled'

booking_attendee                                     -- one learner in that meeting
  id, booking_id, attendee_profile_id,
  status ('booked' | 'cancelled' | 'attended' | 'no_show'),
  submission_id,
  cancelled_by, cancelled_at, created_at, updated_at
  unique (booking_id, attendee_profile_id)
```

- The slot and the people in it are separate tables even though v1 has one learner per booking. No-show and cancellation are per learner anyway, and group check-ins later become `capacity` above 1 with no migration. Panels later add a `booking_host` table; `host_profile_id` stays the lead host.
- `subject_type` keeps the table reusable. Every subject also gets its own real FK columns. Never store relational ids only in JSON.
- The result lives in the submission's answer for the check-in question (`passed`, `failed`, `attended`, `no_show`, attempt number), not on `booking` or `booking_attendee`, which only record whether the meeting happened. `attended` exists only in attendance mode; `passed` and `failed` only in verdict mode.
- `submission` gets one new nullable column, `grader_notice` (`'pending' | 'sent'`), the marker for the check-in grader notice. It lives on the submission rather than the booking because a retake of the scored questions creates a submission without a booking. Existing and non-check-in submissions leave it empty, so the scan never touches them.
- Weekly hours are rules, not foreign keys, so `jsonb` is acceptable.
- The buffer is enforced by the database, not only by the slot calculation. Each booking blocks its host from `starts_at` to `blocked_until`, so two learners booking adjacent slots from the same slot list cannot both succeed when the gap is shorter than the buffer. The buffer is copied onto the booking, so changing it later does not affect existing bookings.
- The daily cap is checked inside the booking transaction under a per-host lock (`pg_advisory_xact_lock` on the host and date), so concurrent bookings cannot exceed it.

### Completion

Today the `passed` rule cannot work for a check-in unchanged. `submissionMeetsCompletionPolicySql` (`packages/db/src/queries/course/progression.ts`) treats an exercise with no points as never passed, and otherwise compares only the total score with `passThreshold`. The exercise view in the dashboard (`view-mode.svelte`) does the same. Both checks change together:

- An exercise with a check-in question meets `passed` only when the check-in's result is `passed` or `attended`.
- If the exercise also has questions with points, their score must also reach `passThreshold`, measured against those questions' points only.
- If the check-in is the only question, the check-in result alone decides.
- A failed or missed check-in keeps the exercise incomplete, whatever the other questions score.
- **Check-in passed, other questions below `passThreshold`:** the learner retakes the other questions without booking again. The retake creates a new submission that carries the passed (or attended) check-in result forward, so only the scored questions are graded again. The check-in's `maxAttempts` counts check-in attempts only.
- Exercises without a check-in question are unchanged.

### Layering

- Queries in `packages/db/src/queries/booking/`, services in `apps/api/src/services/booking/`, and routes in `apps/api/src/routes/booking/`, mounted once at `/booking`.
- The slot calculation is a pure function in `packages/utils`, with unit tests for timezones, DST changes, buffers and overrides.
- Booking plus submission creation, and verdict plus progression, each run in one service transaction. Emails go out after commit.

### Security

- A learner can book only for exercises in courses they are enrolled in, and only while the item is open to them (released, and the previous required item complete in a sequential course).
- Only course team members can grade, reopen or see other learners' bookings.
- Every query is scoped to the org of the session or API key.
- The slots endpoint never returns the instructor's private schedule.

## Deferred Formats

v1 ships only `format: one_on_one`. The others were considered and deferred because of these edge cases. Whoever picks them up starts here.

### Group (one host, several learners)

Use cases: office hours, small-group teachbacks, tutorials, lab sign-offs.

- **Slots cannot come from weekly availability.** If any learner can pick any open time, six learners pick six times and no group forms. The instructor has to publish specific times with seats ("Tue 3pm, 8 seats"). That is a new scheduling surface, separate from availability.
- **Overlap with Events.** Published times with seats look like Events. Keep the line: a group check-in belongs to one course item, gives each learner their own result, and caps seats (around 15). No registration page or webinar features.
- **Grading needs a roster.** The grading dialog grades one submission. A group needs one screen listing every attendee, with a result for each.
- **Privacy.** Attendees see each other's names and share the meeting link. State this to the author.
- **Host cancellation** affects every attendee at once and needs a bulk notice and rebooking path.

### Panel (several hosts, one learner)

Use cases: oral exams, certification boards, thesis defenses. Paychex's final certification (district sales manager plus learning coach) is this format.

- **Slot search is an intersection** of several instructors' availability, so far fewer slots exist. The editor must warn when a panel has little shared time.
- **One lead panelist records the result**; the others comment. Voting or averaging would bring in rubric scoring, a v1 non-goal.
- **Composition.** "Any two instructors" does not fit cases that need one person of each kind. Start with named required panelists plus a minimum panel size; role-based pools come later. Course teams have no such roles today.
- Calendar invites and reminders go to every panelist; the meeting link is the lead's.

### Peer (a learner hosts a learner)

Not planned as a gate.

- **Gameable.** If a peer's result completes a required item, two friends can pass each other.
- **Learners would need availability**, a learner-side settings page, and matching rules (anyone, only learners who already passed, only the same cohort).
- **Safeguarding.** The platform would arrange private calls between learners, which orgs with minors will refuse.
- **Two-sided credit.** In role-play both people practise, so one meeting would produce two results.

If it comes, the safe version is peer practice: attendance only, never required.

## Phases

1. **Phase 1:** availability, bookings, the `CHECK_IN` question type, invites and reminders, the result in Submissions (both result types), the retry policy, and API and MCP parity.
2. **Phase 2:** Google and Microsoft calendar sync (free/busy reads, event writes), the external booking link option, and an instructor "my check-ins" page.
3. **Phase 3:** group and panel formats (see Deferred Formats), office hours (bookings with a subject other than an exercise question), and cohort-scoped hosts.

## Success Metrics

1. Share of check-in items passed or attended within 14 days of becoming available.
2. Median days from booking to result.
3. No-show rate.
4. Double bookings: zero.
