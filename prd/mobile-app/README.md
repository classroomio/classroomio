# ClassroomIO Mobile App PRD

## Status

- Approved. The approved scope is the Mobile App Product Specification, which replaces this draft's scope where they differ. The sections below are updated to match it.
- Being built in [#1468](https://github.com/classroomio/classroomio/pull/1468).
- The prototypes predate the approved scope and still show the old Learn, Compliance, Community and Teach tabs. For navigation and scope, this document wins. For visual details, the prototypes still apply.

## Approved scope by role

| Role | Tabs |
| --- | --- |
| Student | Home · My learning · Explore · Goals · Profile |
| Tutor | Home · Learning · Students · Submissions · Profile |
| Admin | Home · People · Learning · Profile |

- **Student:** pick up where you left off, current learning and live class carousels, a daily streak greeting, Ask AI on every tab, learning paths, courses and assignments with search and filters, learning history, Explore with live classes, Goals (streak, weekly learning goal, milestones), course and lesson screens, compliance retakes, and sign-up from an invite.
- **Tutor:** key numbers, the next live session and attendance, recent activity, course performance and settings, course people and invites, learning paths that include a taught course, students with a Needs a nudge filter, reminders and one-way messages, submissions (upcoming with reminders, review, history, grading and resubmission requests), and Ask AI.
- **Admin:** organization health, plan usage and draft courses, people filtered by role with invites by email or link, course performance and settings, and Ask AI.
- **Not in the app:** course authoring, community and discussion boards, cohorts, billing and plans, landing pages, organization settings and integrations, deep analytics and bulk import, and join requests.
- **Scoped out of V1 but built:** offline mode and the student Profile tab.
- **Proposed, not committed:** ongoing calendar sync, home screen widgets, a lock-screen countdown for live classes, actions on push notifications, and a grading widget. Picture-in-picture, playback speed, deep links from notifications and the streak reminder are built because other sections of the specification require them.

## Prototypes — the UX source of truth

**The UX of this feature must be taken from the prototype folder.** Interactive HTML prototypes for every screen live in [`prototypes/mobile-app/`](../../prototypes/mobile-app/) and are the approved design reference for layout, states (locked / overdue / offline / graded / empty), copy, and navigation flow. When this document and a prototype disagree on a UI detail, the prototype wins.

**Start here:**

```
prototypes/mobile-app/index.html
```

Open it in a browser (`open prototypes/mobile-app/index.html`) — it maps both journeys (learner → tutor) and every screen cross-links so you can click through each flow end to end. Each page has a light/dark toggle, renders inside a 390 × 844 device frame, and shows the alternate states of that screen side by side.

The prototypes are built on the real design tokens from `packages/ui/src/index.css` (OKLCH palette, Geist, `--radius: 0.625rem`) via `app-theme.css`, so the app reads as the same product as the dashboard.

| Surface | Files |
| --- | --- |
| Entry | `index.html` (screen map), `auth.html` |
| Learner — core | `home.html`, `learn.html`, `course.html`, `lesson.html`, `exercise.html` |
| Learner — compliance & proof | `compliance.html`, `certificates.html` |
| Learner — engagement | `community.html`, `notifications.html` |
| Learner — platform | `downloads.html`, `profile.html` |
| Tutor companion | `tutor-grading.html`, `tutor-attendance.html`, `tutor-course.html` |

## Purpose

Ship a native iOS and Android app that makes ClassroomIO usable by the people companies actually train — frontline staff, field technicians, distributed employees, partners, and customers — who often have no work laptop and unreliable connectivity. The app is a **learner-first companion**, not a port of the dashboard: it optimizes for "open the app → see what needs my attention → finish it," with a small tutor mode for grading and attendance on the go. Reference experiences: TalentLMS (offline company training), Canvas Student (learner productivity), Teachable (polished consumption).

## Problem Statement

- ClassroomIO is browser-only. A warehouse worker, retail associate, or field technician with no company laptop has no practical way to complete assigned compliance training.
- There is **no push channel**. Deadline, renewal, and assignment nudges exist only as email (`packages/email/src/emails/`), which is the wrong medium for staff who do not check work email daily. Overdue compliance is discovered by the admin, not prevented by the learner.
- There is **no offline path**. Lessons, video (HLS), and exercises all require a live connection, so training cannot happen on a plane, in a basement, on a shop floor, or in a low-coverage region.
- Mobile web is a poor substitute for the parts that matter: background audio, lock-screen video controls, camera/file submissions, biometric re-entry, and a home-screen icon that pulls a learner back in.
- Compliance status — the product's core value — is buried in a dashboard the learner rarely opens. There is no "am I compliant, what expires next, where is my certificate" surface in the learner's pocket.
- Competitors treat mobile as table stakes: Moodle, Canvas, Blackboard, TalentLMS, Thinkific, and Teachable all ship apps, and every one of them offers push notifications; all but Thinkific offer offline content.

## Confirmed Decisions

These were locked from the mobile brainstorm that preceded this PRD. Items marked **(product call)** were decided without an explicit answer and are the ones to veto first.

1. **One role-aware app, not two.** A single binary serves students, tutors and admins; the tab bar and course screens change by role. Canvas ships separate Student/Teacher apps, but ClassroomIO's tutor surface is far smaller (grade, attend, announce, moderate) and its orgs are smaller, so two store listings would be overhead without benefit. **(product call)**
2. **All three roles ship in v1.** The approved scope gives students, tutors and admins their own tabs in the first release.
3. **Authoring stays on the web.** No course/lesson/exercise creation, media manager, AI course builder, analytics configuration, billing, SSO setup, domains, or API keys on mobile. Admins can invite students and tutors by email or invite link from People. Roles, billing and other organization settings stay on the web.
4. **Expo + React Native**, as a new `apps/mobile` workspace package. It shares `@cio/utils` validation and the Hono RPC types from `@cio/api/rpc-types`, so request/response shapes stay type-checked against the real API.
5. **No new BFF.** Mobile calls the existing API. Where mobile needs something the web does not (a home digest, a device token, a token-authenticated HLS URL), we add narrow endpoints to the existing routers rather than forking business logic.
6. **Auth is Better Auth via `@better-auth/expo`.** The repo already runs `better-auth@^1.4.18` (`packages/db/package.json`). The Expo client plugin stores the session cookie in `expo-secure-store` and handles OAuth deep links; the server adds the matching `expo()` plugin and the `classroomio://` scheme to `trustedOrigins` (`packages/db/src/auth.ts`). Email/password, Google, and enterprise SSO all work through it.
7. **Biometric lock is a re-entry gate, not an auth method.** Face ID / fingerprint unlocks an existing stored session; it never replaces the initial sign-in.
8. **Org context is explicit.** There are no subdomains on mobile, so the user picks an organization after sign-in and the app sends `cio-org-id` on every request, matching how the API authorizes today (`apps/api/src/middlewares/org-team-member.ts`).
9. **No purchasing in the app, in any storefront.** No course checkout, no plan upgrade, no AI token packs. Selling digital content in-app would trigger Apple's Guideline 3.1.1 in-app-purchase requirement outside the US storefront; ClassroomIO's B2B model (training is assigned, not bought by the learner) means we can sidestep IAP entirely. Paid self-serve enrollment stays on the web.
10. **Push notifications are a hard dependency on `prd/notification-system`.** That PRD builds the `notification` table and the `notify()` service; mobile adds a **push transport** (device token registry + Expo Push delivery) and a per-category preference screen on top of it. Mobile must not build a parallel notification system.
11. **Offline v1 is read-only content plus a queued write for completion.** Download lessons, video, audio, PDFs, and transcripts; completions and video watch progress queue locally and sync on reconnect. **Offline exercises and submissions are v2** — quiz integrity, grading, and conflict resolution need their own design (this is where Canvas and Blackboard also draw the line).
12. **Compliance has no tab of its own.** Courses due for a retake lead the current learning carousel on Home and show a "Retake due in N days" status on Home and in My learning. The course screen shows when the certification expires, or how long it has been overdue, and a Retake course button. A course's certificate is reached from its course screen or from the certificate notification.
13. **Branding is dynamic, white-label is later.** v1 themes the app with the org's name, logo, and primary color at runtime (multi-org accounts re-theme on switch). Dedicated per-customer App Store listings are an enterprise follow-up, as Thinkific and TalentLMS both sell them.
14. **The app is cloud-first but self-host compatible.** The sign-in screen accepts a custom server URL so self-hosted deployments can point the same binary at their own API; single-org self-hosted installs skip the org picker.

## Current-State Audit

| Capability | Current state | Notes for mobile |
| --- | --- | --- |
| Native app | **None.** `apps/course-app` is a CLI generator for standalone SvelteKit course sites, not a client | Greenfield; no code to migrate |
| API surface | Hono app with ~24 mounted routers (`apps/api/src/app.ts`) | Reuse as-is; mobile is another client |
| Typed client | `hcWithType` + `InferRequestType`/`InferResponseType` (`apps/api/src/rpc-types.ts`) | Mobile imports the same types; no hand-written DTOs |
| Auth | Better Auth 1.4.18, cookie sessions, 30-day expiry, 1-hour cookie cache, `customSession` injecting `orgRoles` (`packages/db/src/auth.ts`) | Add `expo()` server plugin + scheme in `trustedOrigins`; `orgRoles` already rides the session so RBAC needs no extra call |
| Session endpoint | `GET /session` returns `{ session, user }` (`apps/api/src/app.ts`) | Cold-start hydration |
| Org RBAC | `cio-org-id` header → `orgRoles[orgId]`; ADMIN=1, TUTOR=2, STUDENT=3 (`packages/utils/src/constants/roles.ts`) | Drives the role-aware tab bar |
| Course delivery | `/course/:courseId/{content,section,lesson,exercise,submission,mark,attendance,newsfeed,members,compliance,ai-tutor,presign}` | Covers nearly all of the learner and tutor scope |
| Question types | 16 keys incl. `VIDEO_RECORDING`, `FILE_UPLOAD`, `HOTSPOT`, `MATCHING` (`packages/question-types/src/question-type-keys.ts`) | Each needs a touch renderer; camera/mic permissions required |
| Video | HLS proxied from R2, authorized by an **HMAC cookie** `classroomio_hls_<assetId>` **or** an org-role session (`apps/api/src/routes/hls/hls.ts`) | ⚠️ Native players can't carry per-asset cookies — needs a token-in-URL variant (see Technical Design) |
| Transcripts / media | `/transcripts`, `/media`, presigned uploads (`apps/api/src/routes/course/presign.ts`) | Presign is already the right shape for mobile uploads |
| Compliance | Deadlines, grace, renewals, waivers (`apps/api/src/routes/course/compliance.ts`; `prd/compliance-training-platform [DONE]`) | Data for the home surface exists; needs a learner-scoped aggregate |
| Certificates | `packages/certificates`, issuance + LMS certificates page | Wallet reads the same records |
| Community / newsfeed | `/community`, `/course/:id/newsfeed`, cohort newsfeed | Maps to the Community tab |
| Cohorts | `/cohort` with goals and deadlines | Surfaces as cohort cards + announcements |
| AI lesson tutor | `/course/:courseId/ai-tutor` with fair-use caps (`prd/ai-tutor-fair-use`) | Renders as a bottom sheet in the player |
| **Notifications** | ⚠️ **Not shipped.** `prd/notification-system` is todo (`PRD-TRACKER.md` rank 1); bell icon is a placeholder; only email exists | Hard dependency — see Decision 10 |
| **Offline** | ⚠️ None. No service worker, no sync queue | Built from scratch in the app |
| **Device tokens** | ⚠️ No table | New `device_token` table |
| Deployment modes | `PUBLIC_IS_SELFHOSTED` switches multi-org, licensing, billing (`FEATURE_AUDIT.md` §5) | App must handle both; see Decision 14 |
| Background jobs | BullMQ workers incl. a `notifications` worker (`apps/jobs`) | Push fan-out belongs here, not in the request path |

## Product Goals

1. A learner signs in (password, Google, or enterprise SSO), picks an org, and lands on a home screen that answers "what needs my attention today" in one glance.
2. A learner completes a full course on a phone: read lessons, watch video, take exercises, and get a certificate — without touching a browser.
3. A learner receives a push notification for an assignment, a deadline, a renewal, a grade, or a reply, and taps straight into the relevant screen.
4. A learner downloads a course, completes the lesson content on a plane, and sees their progress sync automatically on reconnect.
5. A learner can always answer "am I compliant, what expires next, where is my certificate" in two taps.
6. A tutor clears a grading queue, takes attendance, and nudges stalled learners from a phone. An admin checks organization health, people and course performance.
7. The web dashboard, self-hosted deployments, and existing API behavior are unchanged (zero regression).

## Non-Goals (v1)

- Course, lesson, or exercise **authoring**; media manager; AI course builder.
- Org administration: settings, roles, billing, SSO config, custom domains, API keys, widgets. Admins can invite students and tutors by email or invite link from People.
- **Any purchase flow** (see Decision 9) — no course checkout, plan upgrade, or AI token packs.
- **Offline exercises, quizzes, and submissions** (v2) — offline is read-only content plus queued completion.
- Live-class video conferencing inside the app (join links open the existing external provider).
- Two-way messaging. A tutor can send a learner a one-way message, delivered as a notification; the learner cannot reply.
- Community and discussion boards, and cohorts. Both stay on the web.
- Join requests and approvals. People join by invite.
- Deep analytics and bulk import.
- SCORM playback (`prd/scorm-support` is todo; not shipped on web either).
- Per-customer white-label App Store listings (enterprise follow-up, Decision 13).
- Tablet-optimized layouts, watch apps, widgets, offline video for public/unenrolled catalog courses.

---

## Functional Requirements

**Information architecture.** Tabs depend on the role in the active organization (see Approved scope by role). Notifications open from the bell in the header of each tab's main screen except My learning and Profile, in a card that drops down over the dimmed screen. Notification settings and Downloads are reached from Profile. A course's certificate is reached from its course screen or from the certificate notification.

### 1. Onboarding and authentication — `auth.html`

- **Sign-in**: email + password, "Continue with Google", and "Sign in with SSO" (email-domain discovery via `/sso`). Google and SSO open the system browser and return through the `classroomio://` deep link.
- **Self-hosted**: a "Use a custom server" affordance accepts an API base URL, validated before the credential step.
- **Org picker**: shown after sign-in when the account belongs to more than one org; each row shows the org logo, name, and role. Single-org accounts (including all self-hosted installs) skip it.
- **Biometric**: after the first successful sign-in the app offers Face ID / fingerprint for subsequent launches; declining falls back to the stored session, and a remote sign-out invalidates it.
- **States to build**: idle, invalid credentials, SSO-required-for-this-domain, offline (no network at launch → "you're offline, showing downloaded content" with a path to Downloads), and session-expired re-auth.
- Invitation and password-reset deep links open the app when installed and the web flow otherwise.

### 2. Home — `home.html`

- **Pick up where you left off:** the in-progress course with the most progress. When nothing is in progress, **Start learning** offers the first course not started.
- **Current learning:** a carousel of learning paths and courses in progress, with See all. Compliance courses due for a retake come first, with a "Retake due in N days" status.
- **Upcoming live classes:** a carousel with date, time, host, and Register, Add to calendar or Join now.
- **Streak welcome:** on the first open of the day with a streak, a full-screen greeting offers to resume or explore.
- **Ask AI:** a floating button on Home, My learning, Explore, Goals and Profile that opens a chat about the learner's courses and goals. It hides while the learner scrolls down, shows again on scrolling up, and is hidden offline.
- States: no courses yet, and offline (the other tabs stay visible but are disabled, and the app moves to My learning).

### 3. My learning and Explore — `learn.html`, `course.html`

- **My learning:** Learning paths, Courses and Assignments segments, a search bar, and a filter sheet for status, level and duration. Learning history lists completed paths and courses once there is one. Compliance courses stay in the main list with their retake status.
- **Explore:** learning paths and courses the learner has not started, upcoming live classes with Register and Add to calendar, and search with filters for content type, level and duration. Paths whose courses are all free and open to self-enrollment can be joined in place; there is no paid checkout (Decision 9).
- **Course detail** (`course.html`): description, level, duration, lesson count, instructor, progress, and the section/lesson outline. Every lesson row shows its state: complete, current, locked with the reason, or downloaded. Compliance courses show their compliance status. When a retake is due within 30 days or overdue, a Retake course button replaces Continue.
- Locked content is enforced by the API, not just hidden (`apps/dashboard/src/lib/features/course/utils/content-lock-utils.ts` is the web equivalent).

### 4. Lesson player — `lesson.html`

- **Video**: HLS playback with captions, playback speed, AirPlay/Chromecast, picture-in-picture, background audio, and lock-screen controls. Position is remembered per lesson and synced across devices.
- **Text, slides, and documents** rendered natively; multilingual lessons respect the learner's chosen language (`lesson-language.ts`).
- **Transcript** in a bottom sheet, tap-to-seek where timestamps exist.
- **AI Lesson Tutor** in a bottom sheet, scoped to the current lesson, showing the fair-use cap state when exhausted (`prd/ai-tutor-fair-use`).
- **Completion is automatic:** a lesson is marked complete when the learner has spent a few seconds on it, reached the end, and played every uploaded video to the end. There is no button to tap. Offline, the completion is queued and syncs on reconnect.
- States: online, downloaded/offline, locked, video-unavailable-offline, and tutor-cap-reached.

### 5. Exercises — `exercise.html`

- Touch renderers for all 16 question types in `packages/question-types`, including `MATCHING` (drag), `ORDERING` (drag), `HOTSPOT` (tap target), `FILE_UPLOAD` (files/photo library/document scan), and `VIDEO_RECORDING` (in-app camera).
- Answers autosave locally as the learner works so a call or app switch never loses progress.
- Submission uses the existing presigned upload path for media (`apps/api/src/routes/course/presign.ts`) with a visible upload progress state and retry.
- Result view: score, per-question correctness where allowed, rubric, tutor feedback, and resubmit when the exercise permits it.
- States: unattempted, in progress, submitted/awaiting grade, graded/passed, graded/failed with retake, and **connection-required** (an explicit blocking state, since exercises are online-only in v1).

### 6. Compliance — `compliance.html`

- No Compliance tab. Retake status appears on Home, in My learning and on the course screen (Decision 12).
- The Retake course button is disabled offline.
- Compliance retake reminders arrive as notifications on each reminder day the course sets (by default 30, 7 and 1 days before), and again when overdue.

### 7. Certificates — `certificates.html`

- Wallet list of issued certificates with course, issue date, certificate ID, and expiry when applicable.
- Detail view: rendered certificate, share sheet (PDF), save to device, and a verification QR/link.
- Downloaded certificates remain viewable offline.
- States: populated, empty ("Finish a course to earn your first certificate"), and expiring-soon.

### 8. Community — `community.html`

Not in the app. Community and discussion boards stay on the web.

### 9. Notifications — `notifications.html`

- **Center**: grouped Today / Earlier, unread dots, deep-link on tap, mark-all-read.
- **Student notifications:** live class starting soon (an hour before and at the start), exercise graded, new assignment, retake due, course recommended, streak at risk (weekday evenings), weekly goal reached, assignment due soon (a day before, or when a tutor sends one with Remind learners), a nudge from a tutor, a personal message from a tutor, a submission sent back for resubmission, course enrolled, new lesson or post, replies, certificate issued, and cohort goal due.
- **Tutor notifications:** new submission to grade, live session reminder (an hour before), learner needs a nudge (failed a quiz twice or inactive for several days), attendance reminder after a session, new student joined, and added to a course.
- **Admin notifications:** student limit approaching, student limit reached, payment failed, webhook failing, and webhook disabled. These open the web dashboard.
- **Preferences** (Profile › Notifications): one switch per category, which turns push, in-app and email on or off together. Locked categories (Overdue) show a disabled switch that stays on. Tutors and admins see only the categories for their role. A Quiet hours card appears when push is set up on the server. Changes write through to the same preference store the web uses (`prd/email-notification-preferences`).
- The first launch asks for the OS notification permission with an explanatory pre-prompt, not a cold system dialog.

### 10. Downloads and offline — `downloads.html`

- Download a whole course or an individual lesson; per-item progress and cancel.
- Storage manager: total used, per-course breakdown, delete individual courses or lessons.
- Settings: Wi-Fi-only downloads (default on), auto-download newly assigned required training (default off).
- **Sync queue** panel, shown only while any event has not synced: pending completion events with their state (queued / syncing / synced / failed-retry), and a manual "Sync now".
- A persistent offline banner appears app-wide when the device is offline.
- Content that cannot work offline (exercises, live classes, AI tutor, community compose) is visibly marked rather than silently broken — the failure mode TalentLMS solved with an authoring-side compatibility check.

### 11. Profile and settings — `profile.html`

- Profile shows the name, email, organization and role, with links to Notifications, Downloads (students) and Settings, and Sign out. When the user belongs to more than one organization, tapping the organization opens the switcher (re-themes the app).
- Settings: name, language, app lock, theme (system/light/dark), video quality (students), switch organization (when the user belongs to more than one), change password (sends a reset email), delete account (opens the web).

### 12. Tutor and admin — `tutor-grading.html`, `tutor-attendance.html`, `tutor-course.html`

Tutors and admins have no offline mode; every action needs a connection.

- **Tutor tabs:** Home, Learning, Students, Submissions and Profile.
- **Tutor Home:** key numbers (Enrolled, Completion rate, Average grade, Median days to finish), the next live session as a card with its artwork, Join while it is live and Take attendance, the full schedule through See all, course performance, recent activity, and the notifications bell.
- **Attendance:** mark each learner present, late or absent, or use Mark all present. Attendance saves once everyone is marked, and the summary links to the full record on the web. Code or QR check-in is still available.
- **Learning:** every course with its Published or Draft status and performance, and the learning paths that include a taught course (every path for an admin). Inside a course: open any lesson as a student sees it, people with progress, invite by email or link, remove a student after confirmation, Grade submissions, Attendance, course settings (thumbnail, title, description, Published, Access, Certificate), announcements, and moderating course posts. At the student limit the invite sheet shows a banner and only people who are already students can join. Level, duration and the sequential setting are edited on the web.
- **Students:** each learner's course and progress, a Needs a nudge filter for learners who have stalled, and Nudge. Send a reminder to N learners nudges everyone in the filter, skipping learners nudged in the last 24 hours. Send a message posts an announcement to a chosen course. A learner's detail screen has Send a message (a one-way personal message), Send a reminder and their email address.
- **Submissions:** upcoming submissions, the review queue, grading, and history, filtered by course or learning path. An upcoming exercise lists who has yet to submit, with Remind learners. Grading offers Approve & send feedback and Request resubmission; after a resubmission request the learner sees "Sent back for another try" and can submit again.
- **Ask AI:** tutors and admins get the floating Ask AI button on Home, Learning, Students, People and Profile. It answers from the courses a tutor teaches, or from organization-wide data for an admin.
- **Admin Home:** a learner summary (learners, new this month, a 30-day trend, active this week, completion and certificates), tiles for courses, tutors and seats left, weekly student logins, Needs your attention (draft courses), plan usage, top courses, tutor activity and recent activity.
- **Admin People:** search, a role filter with counts for Students, Tutors and Admins, a list grouped by role, and Add, which invites students (several emails at once) or tutors by email and copies the student or tutor invite link.
- **Admin Learning:** course overview, performance and course settings.
- Explicitly absent: authoring, roles, organization settings, billing and analytics configuration.

### 13. Goals

- **Daily streak:** the current streak, the best streak and the last seven days, counted in the learner's time zone. Weekends never break a streak.
- **Weekly learning goal:** lessons completed since Monday against a target the learner can raise or lower.
- **Milestones:** streaks of 3, 7, 14, 30, 60 and 100 days, shown as achieved or with the days still to go.

### 14. Learning paths

- Admins create and manage learning paths on the web: courses in order, people and settings.
- On mobile, learners see their paths in My learning and can join open paths from Explore. When a path unlocks courses in order, a course stays locked until the learner finishes every lesson and exercise in the course before it.

### 15. Cross-cutting requirements

- **Accessibility**: full screen-reader labels, Dynamic Type, minimum 44 pt touch targets, and no color-only status encoding (every status carries an icon and text). Canvas advertises VPAT 2.2 conformance; we should not ship below that bar.
- **Localization**: the app reads the same translation catalog the dashboard uses (`apps/dashboard/src/lib/utils/translations/`), covering the 10+ supported languages; no hardcoded strings.
- **Frontline mode**: large-target layout, low-bandwidth media defaults, and QR-code course launch, aimed at shared or shop-floor devices.
- **Security**: session in `expo-secure-store`, biometric re-lock, no analytics of lesson content, and remote sign-out honored on next foreground.

---

## Technical Design

### Workspace

```
apps/mobile/                      # @cio/mobile — Expo (React Native)
  app/                            # expo-router routes, grouped by tab
  src/features/<domain>/          # mirrors the dashboard's feature folders
    api/                          # typed calls via @cio/api/rpc-types
    components/
    utils/types.ts                # request/response types inferred from the API
  src/lib/{auth,offline,push,i18n}/
```

`apps/mobile` joins the existing `apps/*` workspace glob (`pnpm-workspace.yaml`). It depends on `@cio/utils` (validation, constants, roles) and `@cio/api` (types only). It must **not** depend on `@cio/ui` (Svelte) or `@cio/db`.

### Data model additions (`packages/db/src/schema.ts`)

```
device_token
  id uuid PK · profileId FK(profile, cascade) · token varchar NOT NULL
  platform DEVICE_PLATFORM ('ios' | 'android')
  provider PUSH_PROVIDER ('expo')            -- room for direct FCM/APNs later
  appVersion varchar · deviceName varchar · locale varchar
  lastSeenAt timestamptz · disabledAt timestamptz nullable
  createdAt / updatedAt
  unique(token) · index(profileId) · index(profileId, disabledAt)

notification_preference                      -- extends prd/notification-system
  id uuid PK · profileId FK(profile, cascade)
  category NOTIFICATION_CATEGORY             -- reuses the notification type enum
  push boolean default true · inApp boolean default true · email boolean default true
  unique(profileId, category)

profile_quiet_hours
  profileId FK(profile) PK · startMinute smallint · endMinute smallint · timezone varchar
```

Notes, per repo rules: no relational IDs inside `jsonb`; nothing computed is stored. Download state, sync queue, and playback position live **on the device** (SQLite), not in Postgres — the server keeps only the authoritative completion records it already has. Last-read playback position reuses existing lesson progress rather than a new column.

### Video: token-authenticated HLS

Today `/hls/:assetId/*` authorizes on an HMAC cookie `classroomio_hls_<assetId>` **or** an org-role session (`apps/api/src/routes/hls/hls.ts`). A native player (AVPlayer / ExoPlayer) fetches manifests and segments outside the app's HTTP client, so neither mechanism is reliable on mobile.

```
GET /hls/:assetId/playback-token        [authMiddleware + asset org membership]
  → { url: "/hls/<assetId>/master.m3u8?t=<hmac>", expiresIn: 3600 }

hlsRouter authorization order becomes:
  1. query param `t`  → verifyHlsToken (NEW — same HMAC, same claims)
  2. cookie           → verifyHlsToken (unchanged, web)
  3. session orgRoles → membership check (unchanged)
```

The token is the existing HMAC payload; only the transport is new, so web behavior is untouched. Offline downloads fetch the segment set once and store it locally; expiry is enforced at download time, not playback time, so a downloaded lesson keeps working on a plane.

### Push delivery

Push rides on `prd/notification-system` — mobile adds a transport, not a second notification pipeline.

```
notify(...)                                # existing service (notification-system PRD)
  ├─ INSERT notification                   # in-app center
  ├─ enqueue email                         # existing
  └─ enqueue push  (NEW)
       └─ apps/jobs notifications worker:
            tokens = active device_token rows for profileId
            skip if preference.push = false for category
            skip / defer if inside quiet hours
            skip if the recipient is no longer an active member of the org
            chunk ≤100 → Expo Push API (expo-server-sdk)
            on a refused chunk → re-queue only its pushes (30 s, then 60 s; 3 attempts)
            on DeviceNotRegistered → set device_token.disabledAt
```

Payload carries `{ type, entityId, deepLink }` so the app can route without a fetch. Expo Push abstracts APNs and FCM behind one endpoint; the `provider` column leaves room to move to direct FCM/APNs if enterprise requirements demand it.

### Offline architecture

| Concern | Approach |
| --- | --- |
| Content cache | SQLite (`expo-sqlite`) for lesson/section/course metadata; file system for video segments, audio, PDFs, images |
| Download unit | Course or lesson; queued, resumable, cancellable; Wi-Fi-only by default |
| Write queue | Append-only local table of intents (`lesson.complete`, `playback.position`), each with an idempotency key |
| Sync | On reconnect and on foreground: replay queue oldest-first; `409`/duplicate responses are treated as success |
| Conflict rule | Completion is monotonic — once complete, always complete; the server value wins for everything else |
| Eviction | Manual delete only in v1 (no silent eviction of content a learner deliberately downloaded) |

Because v1 queues only completion and playback position — never grades or submissions — there is no merge conflict class that can corrupt an assessment record. That is exactly why offline exercises are deferred.

### API additions

All additions follow the repo layering (validation → queries → services → routes) and mount under existing root segments.

| Method | Path | Auth | Purpose |
| --- | --- | --- | --- |
| GET | `/account/home-digest` | auth + org | One call for the Home screen: continue-learning, due-soon, newly-assigned, announcements, feedback, compliance summary |
| GET | `/account/compliance` | auth + org | Learner-scoped compliance across courses (today's data is per-course) |
| POST | `/account/device-tokens` | auth | Register/refresh a push token |
| DELETE | `/account/device-tokens/:token` | auth | Deregister on sign-out |
| GET | `/account/notification-preferences` | auth | Category matrix + quiet hours |
| PUT | `/account/notification-preferences` | auth | Update |
| GET | `/course/:courseId/offline-manifest` | course member | Everything needed to download a course in one call: lessons, media URLs, sizes, checksums |
| POST | `/course/:courseId/sync` | course member | Batch-replay queued completion and watch-progress intents idempotently |
| GET | `/hls/:assetId/playback-token` | auth + asset org | Token-authenticated playback (above) |
| GET | `/account/grading-queue` | org team member | Tutor: submissions awaiting grading across courses |
| GET | `/account/grading-queue/:submissionId` | org team member | One submission with its questions and the learner's answers, for grading |
| POST | `/account/grading-queue/:submissionId/return` | org team member | Return a submission to its learner for another attempt, with optional feedback (up to 5,000 characters), and notify them |
| POST | `/account/staff-assistant/chat` | org team member | Ask AI for tutors (taught courses) and admins (organization-wide); 20 requests a minute per user |
| GET | `/account/teaching-paths` | org team member | Learning paths that include a taught course (every path for an admin) |
| GET | `/account/teaching-submissions/upcoming/:exerciseId` | org team member | One exercise with its submitted and enrolled counts and the students yet to submit |
| POST | `/account/teaching-submissions/upcoming/:exerciseId/remind` | org team member | Remind the students yet to submit, once per learner per day |
| POST | `/account/teaching-learners/nudge` | org team member | Nudge a learner for one course, once per learner per course every 24 hours; with `message` (up to 1,000 characters), send a personal message instead, which is not rate limited |
| POST | `/account/teaching-learners/nudge-all` | org team member | Nudge every learner who needs one, in the taught courses or one `courseId`, skipping learners nudged in the last 24 hours |

`/account/home-digest` exists to avoid the 6–8 round trips a cold mobile launch would otherwise need on a slow connection; it is a read-only composition of existing services, not new business logic.

### Client plan

- **Auth**: `@better-auth/expo` client with `scheme: 'classroomio'` and `expo-secure-store`; server adds the `expo()` plugin and the scheme to `trustedOrigins` in `packages/db/src/auth.ts`. `orgRoles` already arrives on the session via `customSession`, so the role-aware tab bar needs no extra request.
- **Types**: every request/response type is inferred from `@cio/api/rpc-types` into `features/<domain>/utils/types.ts` — the same rule the dashboard follows. No hand-maintained mobile DTOs, and no importing from `@cio/db`.
- **Validation**: reuse the Zod schemas in `packages/utils/src/validation/`.
- **State**: TanStack Query with a SQLite-backed persister so cached screens render instantly offline.
- **i18n**: load the dashboard translation catalog; no literal user-facing strings in components.

### Build verification

```bash
export PATH="$HOME/.nvm/versions/node/v20.19.3/bin:$PATH"
pnpm --filter @cio/utils build && pnpm --filter @cio/db build && pnpm --filter @cio/api build
pnpm --filter @cio/mobile typecheck && pnpm --filter @cio/mobile test
pnpm --filter @cio/dashboard^... build && pnpm --filter @cio/dashboard build   # regression
pnpm format:check
```

---

## Implementation Order

1. **Unblock notifications.** Ship `prd/notification-system` (table, `notify()`, in-app center). Mobile push has no foundation without it.
2. **Backend for mobile.** `device_token` + preference tables, push transport in the `apps/jobs` notifications worker, `/account/home-digest`, `/account/compliance`, HLS playback token, offline manifest, sync endpoint.
3. **App skeleton.** `apps/mobile` Expo project, auth (password → Google → SSO), org picker, role-aware tab bar, theming from org branding, i18n.
4. **Consumption path.** My Learning → course detail → lesson player (video, text, transcript) → mark complete → certificate. This is the first genuinely useful build.
5. **Assessment path.** All 16 question types, autosave, presigned media upload, results and resubmission.
6. **Compliance and certificates.** Home compliance band, compliance screen, certificate wallet with share/verify.
7. **Push end to end.** Token registration, categories, quiet hours, deep links from every notification type.
8. **Offline.** Download manager, storage settings, write queue, sync-on-reconnect, offline banners and blocked-state messaging.
9. **Engagement.** Community, newsfeed, cohorts, AI lesson tutor sheet.
10. **Tutor mode.** Grading queue, attendance, announcements, moderation.
11. **Store readiness.** Accessibility audit, App Store / Play listings, privacy nutrition labels, data-safety form, beta via TestFlight and Play internal testing.

Releases: 3–6 = Release 1 (learner core), 7–9 = Release 2 (push, offline, engagement), 10 = Release 3 (tutor), then white-label and microlearning. This was the draft plan; the approved scope builds all three roles together in #1468.

## Acceptance Criteria

1. A learner can sign in with email/password, Google, and enterprise SSO; multi-org accounts choose an org and every request carries `cio-org-id`.
2. A self-hosted user can point the app at a custom API base URL and sign in; the single-org install skips the org picker.
3. Home shows the course to pick up or start, current learning with retakes first, upcoming live classes, the streak greeting and Ask AI.
4. A learner can complete an entire course on a phone — lessons, video, all 16 exercise question types, and certificate issuance — with progress matching the web dashboard exactly.
5. Video plays via HLS with captions, background audio, lock-screen controls, and PiP; the playback token authorizes a native player, and the existing cookie and session paths still work on web (regression check).
6. Push notifications arrive for every category in §9, respect per-category preferences and quiet hours, and deep-link to the right screen; disabling a category stops both push and in-app for that category.
7. A learner downloads a course, airplane-mode completes its lesson content, and every completion appears on the web dashboard after reconnect, with no duplicates on retry.
8. Offline, the student's other tabs are disabled and the app moves to My learning and their downloaded courses, with an offline banner; exercises and the AI tutor are not available. For tutors and admins every tab is disabled, and each shows "You are offline" with Try again.
9. Compliance status, renewal dates, grace periods, and waivers match the web compliance view for the same learner.
10. Students, tutors and admins each see only their own tabs. A tutor can grade a submission, take attendance, nudge a learner, invite and remove students, and change course settings. An admin can see organization health, people by role, and course performance.
11. A student-role user has no path to authoring, org settings, billing, or admin data anywhere in the app; the API rejects such calls independently of the UI.
12. No purchase, upgrade, or checkout affordance exists anywhere in the app on any storefront.
13. Accessibility: screen-reader labels on all interactive elements, Dynamic Type honored, 44 pt minimum targets, no color-only status.
14. All user-facing copy comes from translation keys; the app runs in every language the dashboard supports.
15. Zero regression: dashboard, API, and self-hosted deployments behave exactly as before; all builds and `pnpm format:check` pass.

## Risks and Mitigations

- **Notification-system dependency slips.** Mobile's headline retention feature has no foundation. *Mitigation*: sequence it first (Implementation Order 1); if it slips, Release 1 ships without push and the app remains useful for consumption, but do not build a parallel notification path.
- **HLS auth on native players.** Cookie-based gating silently 403s in AVPlayer/ExoPlayer, which is easy to misdiagnose as a media bug. *Mitigation*: the playback-token endpoint is scheduled in Implementation Order 2, before any player work, and the web cookie path is left untouched.
- **Offline scope creep into assessments.** Offline quizzes bring conflict resolution, integrity, and grading-race problems. *Mitigation*: v1 queues only monotonic completion and playback position (Decision 11); revisit with its own PRD.
- **App Store rejection under Guideline 3.1.1.** Any in-app path to buying a course or plan triggers IAP obligations outside the US storefront. *Mitigation*: no purchase affordance at all (Decision 9), enforced by acceptance criterion 12; revisit only with a deliberate IAP design.
- **16 question types is a large surface.** Drag, hotspot, camera, and file types each carry native complexity. *Mitigation*: ship the legacy trio (`RADIO`, `CHECKBOX`, `TEXTAREA`) plus the common objective types first, gate uncommon types behind a "open in browser" fallback until their renderer lands, and never let an unsupported type silently render blank.
- **Storage exhaustion on low-end devices.** Downloaded video can fill a cheap Android phone. *Mitigation*: pre-download size estimate, a visible storage manager, Wi-Fi-only default, and a device-space check before each download.
- **Two clients drifting.** Mobile and web can diverge into different business rules. *Mitigation*: shared Zod validation, types inferred from the live API, and no mobile-only business logic — new capability lands in the API and both clients consume it.
- **Push cost and deliverability at scale.** Expo Push is a third-party hop in the delivery chain. *Mitigation*: the `provider` column and a transport-shaped worker make a move to direct FCM/APNs a swap rather than a rewrite.
- **Self-hosted push.** Self-hosters cannot use our Expo credentials. *Mitigation*: push degrades gracefully to in-app plus email when unconfigured — the same fallback pattern `prd/notification-system` uses for Trigger.dev.
