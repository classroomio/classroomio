# Realtime Sync PRD

## Overview

When a teammate saves a change on a page I have open, I see it straight away, with their name, and my
out-of-date form can never overwrite what they saved.

Three goals:

1. **No silent overwrites.** Saving an out-of-date form must not erase a teammate's newer save.
2. **See changes as they happen.** Course, org, settings, lesson and exercise pages update live. The
   changed field is highlighted with who changed it.
3. **Know who's here.** I can see who else has the same page open.

These are two problems, so the plan has two halves: **stopping stale saves** and **live updates**.
Live updates alone cannot fix overwrites. A message can arrive one second after I click Save, and
connections drop. The server has to be the final guard.

## Product decisions

| Question | Decision |
| --- | --- |
| A teammate saves a field I am still editing | Show a **Keep mine / Take theirs** banner, with their value shown next to mine. Never replace my edit silently. Edits to different fields of the same record never prompt. |
| Where presence avatars appear | Settings pages, course pages, lessons and exercises. Settings pages are the core use case. |
| Students | They see a "this lesson was updated" notice while on a lesson page. No live re-render, no editor names and no presence. |
| Changes made through the public API or MCP | Labelled **API key: \<name\>**. Changes from the AI assistant are labelled as the assistant. |
| Public API parity | Public API users are notified through new webhook events: `course.updated`, `lesson.updated`, `exercise.updated`, `organization.updated`. The dashboard stream itself is a transport, and these webhooks are its API equivalent. No parity exception needed. |

## What is wrong today

There is no realtime code anywhere. Worse, most saves send everything the page loaded, not only the
fields the user changed, so a save from an old tab puts old values back:

- The course landing page editor sends the whole course: title, publish state, price, certificate
  and compliance.
- Course settings re-sends all of `metadata`, `certificate` and `compliance`. Its form is seeded once
  per course id, so even the Refresh button does not update it.
- The grouping toggle, session timezone and publish flow each re-send all course metadata to change one key.
- Customize LMS and the org landing page replace their whole JSON object. Auth → General re-sends
  every org setting.
- A stale exercise save can delete options and sections a teammate just added.
- Lesson text saves get a `BLOCK_VERSION_CONFLICT`, but the dashboard reloads and retries with the
  local text, overwriting the teammate (`saveUnsavedContent` and `saveUnsavedData` in
  `apps/dashboard/src/lib/features/block/api/block-list.svelte.ts`).
- Only `block` has a version column. `organization` has no `updated_at`. `course`, `lesson` and
  `exercise` have `updated_at`, but nothing compares it.

## Half 1: stop stale saves

This fixes goal 1 even with no live updates.

### Send only what changed

Each form compares itself to what it loaded and sends only the fields the user edited. If I only
edited the title, a teammate's price change survives my save.

### Patch rules for JSON columns

`metadata`, `certificate`, `compliance`, `landingpage`, `customization` and `settings` are JSON
columns. Sending only changed fields helps only if the server merges them by key, so every one of
them follows the rule `mergeCourseMetadata` already uses:

- **Top-level keys are merged** in SQL (`coalesce(column, '{}') || patch`), in the same statement as
  the version check. The server never reads the column, merges in memory and writes it back.
- **A key sent as `null` is deleted.**
- **Arrays and nested objects are replaced whole.** A landing page section is one top-level key, so it
  is replaced as a unit. There is no deep merge into section contents.

Org `settings` is merged two levels deep today. That stays, with the same `null` and array rules.

### Version check on the server

`course`, `organization`, `lesson` (settings) and `exercise` get a `version` integer. Every save sends
the version it started from. The update runs as one statement,
`update … set …, version = version + 1 where id = $id and version = $expected`. If no row matches,
the server returns 409 and writes nothing. Lesson blocks already work this way in production.

The check and the write are one statement, so two saves that both send a version cannot both pass,
however close together they arrive.

**`expectedVersion` is optional.** The dashboard always sends it. The public API and MCP accept it as
an optional field, the way the block routes already document it, and the docs recommend it. Making it
required would break existing integrations. A call without it is last-write-wins, as it is today, and
is still published as a live update so open pages show the change.

### The version is raised in the query layer

Services are not a few central doors. Many proper services call a query function that writes to these
tables without going through `updateOrg` or a core course service. The org AI tutor settings
(`apps/api/src/services/agent/tutor-config.ts`) write the organization row directly. If the version
were raised in the services, that save would not raise `organization.version`, and the version check
would not know a write happened.

Every write reaches the query layer, whichever service it starts from. So the bump lives there:

- One shared helper per versioned table in `packages/db/src/queries`, for example
  `updateOrganizationRow(orgId, patch, { expectedVersion }, dbClient)`. It applies the JSON key-merge
  rules, raises `version` and sets `updated_at` in the same statement, and applies the
  `expectedVersion` check when one is given. It returns the new version, or nothing on a version
  mismatch.
- Every query function that writes one of these tables calls the helper instead of its own
  `update(schema.<table>)`. A test reads the query sources and fails when a file outside the helper
  calls `update(schema.organization)`, `update(schema.course)`, `update(schema.lesson)` or
  `update(schema.exercise)`.
- Writes to the child tables (questions, options, exercise sections) call the exercise helper in the
  same transaction, so the parent version rises too.

`lesson/language.ts` already follows this pattern for blocks: its writes call `bumpBlockVersion`
itself.

### What raises each version

| Write | Raises |
| --- | --- |
| Course fields, including its JSON columns and tags | `course.version` |
| Org fields, including its JSON columns | `organization.version` |
| Lesson settings (title, unlock, completion policy, …) | `lesson.version` |
| Block content, data and placements | The block's own `version`, **not** `lesson.version`. Block writes already touch the lesson's `updated_at` (`touchLessonsUpdatedAt`). If they raised the lesson version too, a lesson settings save would 409 whenever someone is typing in the lesson. |
| Exercise fields, and any write to its questions, options or sections | `exercise.version`, in the same transaction as the child write. Otherwise a stale exercise save can still delete a teammate's options. |
| Adding, removing or reordering sections, lessons and exercises | `course.outline_version`. Drag reorder sends the whole outline, so it needs its own check. Order changes do not raise `course.version`, `lesson.version` or `exercise.version`, or every reorder would 409 settings saves. |
| Order shifts (`shiftCourseRootOrders`, `shiftLessonOrders`, `shiftExerciseOrders`) and `touchLessonsUpdatedAt` | Only `course.outline_version` for order shifts. `touchLessonsUpdatedAt` raises nothing. |

The migration adds `version` to `organization`, `course`, `lesson` and `exercise`, `outline_version`
to `course`, and `updated_at` to `organization`. The query-layer helper sets `updated_at` in the same
statement that raises the version, the way the repo already sets `updated_at` for courses and lessons.
There is no trigger.

### What happens on a 409

The version is per row, so a 409 does not mean the same field was edited. If I edit the title and a
teammate saves the price, my save still gets a 409. The client resolves this itself:

1. Refetch the row.
2. Compare it with the copy the form loaded to find the fields the teammate changed.
3. **No overlap with my fields:** re-send my changes with the new version, without asking. My form
   now also shows the teammate's change, highlighted.
4. **Overlap:** show the Keep mine / Take theirs banner for the overlapping fields only, with their
   value next to mine. Non-overlapping fields are saved as in step 3. Keep mine re-sends against the
   new version. Take theirs swaps in their value.

If the re-send in step 3 gets another 409, the client repeats from step 1, up to three times, then
shows the banner.

## Half 2: live updates

### Transport: SSE, not websockets

One long-lived HTTP response from the API (`text/event-stream`) sends a small message whenever
something changes.

- **It is the only option that works through our proxies today.** Browsers reach the API through
  `/proxy`: the Cloudflare tenant-router in cloud (`apps/tenant-router/src/index.ts`), or the SvelteKit
  proxy (`apps/dashboard/src/lib/utils/proxy-api-request.ts`) on self-hosted and custom domains. Both
  forward the body as a stream, and the AI agent and MCP already stream through them. Both strip the
  `upgrade`/`connection` headers that websockets need. Websockets would mean changing the Worker, the
  SvelteKit proxy and the self-hosted Caddy config, and adding a websocket library to the API.
- **Nothing needs to travel from browser to server in real time.** Saves stay as normal requests, with
  their existing auth, validation and rate limits. Presence is a heartbeat request every 20 seconds.
- **The browser reconnects on its own,** and the page catches up on anything it missed (see Reliability).

### Where the signal comes from

`publishChange` stays in the services, not the query layer, because only the service knows who made
the change (`actor`) and where it came from (`source`). Every service that writes a synced table calls
it after the commit:

```ts
publishChange({
  orgId,
  courseId,
  entity, // 'organization' | 'course' | 'outline' | 'lesson' | 'block' | 'exercise'
  id,
  version,
  changedFields,
  actor, // { profileId, name } | { apiKeyName } | { assistant: true }
  source // 'dashboard' | 'public_api' | 'mcp' | 'agent'
});
```

- It is called after the commit, so nobody sees a change that then rolls back. Several services accept
  a caller's transaction, so the call is deferred until that transaction commits.
- Shared blocks fan out to every lesson they are placed in (`listLessonIdsForBlock`).
- The same call records the webhook events (see Webhooks), so live updates and webhooks come from one source.

#### Every writer

Traced from each query file that writes a synced table to the services that call it. "Main path" means
the write already goes through `updateOrg` or a core course, lesson, block or exercise service.

| Query file | Called from | Main path? |
| --- | --- | --- |
| `organization/organization.ts` | `updateOrg` (dashboard, v1 organization, customization, domain) | Yes |
| `organization/organization.ts` → `setOrganizationLandingHeroVideo` | `apps/api/src/services/v1/organization/landing-page.ts` | No |
| `organization/student-home.ts` | `updateOrg` | Yes |
| `analytics/settings.ts` → `setOrganizationStudentTarget` | `apps/api/src/services/analytics/settings.ts` | No |
| `agent/tutor-config.ts` → `updateOrgAiTutorSettings`, `updateCourseAiTutorOverride` | `apps/api/src/services/agent/tutor-config.ts` | No |
| `account/account.ts` → `setSecondariesReadOnlyUntil` | `apps/api/src/services/account/grace.ts` (billing grace job) | No |
| `course/course.ts` | Core course services | Yes |
| `course/course.ts` → `mergeCourseMetadata` | `apps/api/src/services/v1/courses/settings.ts` | No |
| `course/content-batch.ts` | `packages/core/src/services/course/content.ts` | Yes |
| `course/root-order.ts` → `shiftCourseRootOrders` | `packages/core/src/services/course/root-order.ts`, `apps/api/src/services/course/template-sync.ts` | Partly |
| `course/template-sync.ts` → `shiftLessonOrders`, `shiftExerciseOrders`, `deleteExerciseChildren` | `apps/api/src/services/course/template-sync.ts` | No |
| `course/course-template.ts` → `stampCopiedTemplateUnits` | `apps/api/src/services/course/template-sync.ts`, `apps/api/src/services/course/clone.ts` | No |
| `course/course-template.ts` → `retireSeededTemplates` | Seed script only (`packages/db/src/utils/seed/platform-templates/insert.ts`) | No live update needed |
| `lesson/lesson.ts` | Core lesson service | Yes |
| `lesson/language.ts` | `packages/core/src/services/lesson-language.ts`, `apps/api/src/services/course/template-sync.ts` | Partly |
| `block/block.ts`, `block/locale.ts`, `block/placement.ts` | Core block services: `block.ts`, `lesson-structure.ts`, `copy.ts`, `legacy-content.ts` | Yes |
| `exercise/exercise.ts`, `exercise/exercise-section.ts` | Core exercise services | Yes |

Every row marked No or Partly needs `publishChange` added in the service named. The query-layer helper
covers their version bumps without changes in those services. Two rows need more:

- `updateCourseAiTutorOverride` reads the course metadata, changes it in memory and writes it back.
  Two saves at the same moment can undo each other. It moves to the key-merge helper.
- `pullCourseTemplateUpdates` (template sync) deletes and rewrites exercise questions on a course
  someone may have open. It raises `exercise.version` and `course.outline_version` and publishes one
  change per exercise and one outline change.

A course created by clone or import has no open pages yet, so it publishes nothing. Template sync on an
existing course does.

#### Guard test

A test lists every service that calls a query function writing a synced table, found from the query
imports. It fails when one of them does not call `publishChange`. A new side door fails CI instead of
silently missing live updates.

### Fan-out: Redis pub/sub

`publishChange` publishes to a channel per org. Every API instance listens on its own duplicated
connection and forwards matching messages to its open streams.

- During a deploy, Render runs an old and a new API instance at the same time, so in-memory messages
  would not reach every tab.
- Redis already runs in every deployment we ship.
- If Redis is unavailable, the API falls back to in-process delivery. Redis is already optional for
  the API, and the version check still prevents overwrites.

### Who receives what

There is no subscribe call. The server sends each connection every event its user may see, and each
tab keeps only the events for the page it is on.

| Caller | Connects | Receives |
| --- | --- | --- |
| Org admin | Across the dashboard | Every event in the org, with actor, changed fields and presence. |
| Tutor | Across the dashboard | Events for the org record and for courses they are on the team of, with actor, changed fields and presence. |
| Student | Only while on a lesson page | `lesson updated` for lessons in courses they are enrolled in. No actor, no field names, no presence. |

Students far outnumber staff, so a student holds a connection only while a lesson is open, not across
the whole app.

### Security

- The stream uses the normal session cookie. The role and course access are checked against the
  database on connect, not taken from the session's cached `orgRoles`, which can be up to an hour stale.
- **Messages carry no content.** They say only "lesson X changed, version 7, by Jane, fields: title".
  The page loads the new data through its normal API call, with its normal permission checks, so the
  stream never shows data the user could not already load.
- **Revocation.** A connection can stay open for up to 100 minutes, so access is not checked only once:
  - Removing a member from the org, changing their role, or removing a tutor from a course team
    publishes a `revoked` event, and every API instance closes that user's matching connections.
  - As a backstop, each connection re-checks the role and course access against the database every
    5 minutes and closes when the check fails.
- Native `EventSource` cannot send the `cio-org-id` header, so the org id comes from a query parameter
  and is checked against the database membership.
- The new routes go into the route-guard manifest (`apps/api/src/__tests__/route-guards.manifest.json`).

### Reliability

- **Heartbeat every 15 seconds.** Render caps HTTP responses at 100 minutes and recommends a comment line
  about every 15 seconds, because idle connections get dropped. Cloudflare sets no duration limit for
  Workers while the client stays connected, but streams with about 100 seconds of silence are reported
  to drop.
- **No buffering.** The stream sends `Cache-Control: no-cache, no-transform` and is never compressed.
- **Catch-up.** Each message carries a version. After any reconnect, including the 100-minute cap, the
  page refetches what it is showing and compares versions. A missed message means a refetch, never
  stale data. Half 1 means even a fully missed message cannot cause an overwrite.
- **One stream per browser.** Tabs compete for a Web Lock (`navigator.locks.request('cio-realtime')`).
  The tab holding the lock opens the stream and passes events to the other tabs through
  `BroadcastChannel`. When that tab closes, the lock passes to another tab, which reconnects.
  Self-hosted installs on HTTP/1.1 allow about six connections per site, so one stream per browser
  keeps tabs from hitting that limit.
- The realtime client does not go through `ApiClient`, whose 30-second timeout and retries do not suit
  a stream.

### Presence

- Stored in Redis, one hash per page (`presence:org:<id>`, `presence:course:<id>`,
  `presence:lesson:<id>`, `presence:exercise:<id>`), with one field per user holding their name and
  colour, and an expiry time of 45 seconds per entry.
- Each open page sends a heartbeat every 20 seconds to refresh its entry. Joins and leaves are
  published on the org channel to staff connections only.
- When a user leaves a page, `navigator.sendBeacon` sends a leave request on `pagehide`. Beacons cannot
  set headers, so the org id goes in the body and the session cookie authenticates it. If the beacon
  never arrives, the entry expires after 45 seconds.
- Students are never added to presence.

### Webhooks

- `course.updated`, `organization.updated`, `exercise.updated` and lesson **settings** changes fire
  as soon as the write commits.
- Block edits do not fire `lesson.updated` on every autosave. Note text autosaves every 500 ms, which
  would flood customers' endpoints. Instead, a block edit schedules a delayed job keyed by lesson id.
  Later edits in the same lesson join that job. Once edits stop for 5 minutes, one `lesson.updated`
  event fires listing the changed block ids.
- Delivery uses the existing path: `recordWebhookEvent` writes the event to the database and queues
  the delivery, so recording it after the commit is enough.
- The live dashboard stream is never batched.

### How pages react

- One realtime client for the whole app. Each page filters the events for what it shows.
- **A field I have not touched** updates on its own and is highlighted with AttentionHighlight:
  "Edited by Jane" or "API key: Zapier". The component gains `label` and `color` props. Auto-scroll is
  off for remote edits: a live update never moves the page or takes focus.
- **A field I am editing** stays as I have it, and the Keep mine / Take theirs banner shows their value.
- **Presence:** avatars on settings, course, lesson and exercise pages, one colour per person.
- **Lessons:** only the changed block updates. If I am typing in that block, it is not replaced under
  my cursor. I see "Jane changed this block" with a way to review their version. The silent retry in
  `saveUnsavedContent` / `saveUnsavedData` is removed.
- **Exercises** reuse the existing three-way merge (`exercise-state-merge.ts`) and remote-update banner.
- **Outline** changes refresh the course content.
- **Students** see a "this lesson was updated" toast with a reload action.

## Alternatives considered

| Option | Why not |
| --- | --- |
| Websockets | Needs changes to three proxies. Nothing needs browser-to-server realtime. |
| Polling | Slower, a constant load from every open tab, and still leaves overwrite gaps. |
| Collaborative editing (Yjs) | A large rebuild of the editor, saves, history and AI writes, and it only helps note text. Can be added for notes later on top of this. |
| Live updates without the version check | A late or missed message still lets an overwrite through. |
| A version per field | More precise than the client resolving 409s itself, but it needs a version map in every row and every JSON column. The client-side resolution gives the same result for users. |

## Build order

Stacked PRs. The single migration ships in PR 1. Each PR stays at or under 135 changed files.

1. **Server foundation:** migration (`version` and `outline_version` columns, `updated_at` on
   `organization`), the query-layer version helpers and their test, `publishChange` in every writer
   listed under Every writer, the guard test, the Redis channel, the SSE route with
   per-role filtering and revocation, presence storage and routes, the four webhook events with
   batching and docs, and the route-guard manifest.
2. **Stale-save fix:** course and org pages send only changed fields. Key-merge for JSON columns.
   Version check and 409 on the dashboard, public API and MCP, including the outline reorder.
   Client-side 409 resolution and the conflict banner.
3. **Live admin pages:** the realtime client (Web Lock and `BroadcastChannel`), settings, course and
   org pages update live, labelled highlights and presence avatars.
4. **Live lessons, exercises and outline:** per-block updates, removing the silent retry, the exercise
   merge, outline refresh and the student notice.

## Risks

- **A missed writer.** A write that skips `publishChange` will not appear live. The version bump cannot be
  missed, because it lives in the query layer. The Every writer table lists today's writers, and the
  guard test fails CI when a new writer does not publish.
- **Open connections.** One per staff browser, and one per student with a lesson open. Check memory
  with a few hundred connections in a load test.
- **Repeated 409s on a busy record.** The client re-sends automatically when fields don't overlap, so
  users only see a banner for a real same-field clash. Three automatic retries in a row show the banner
  instead of looping.
- **API callers without `expectedVersion`** keep last-write-wins behaviour. The docs recommend sending it.

## References

- [Render: SSE vs WebSockets](https://render.com/articles/sse-vs-websockets-llm-streaming) (100-minute
  response limit, heartbeat advice)
- [Cloudflare Workers limits](https://developers.cloudflare.com/workers/platform/limits/) (no duration
  limit while the client is connected)
- [Report of Cloudflare dropping silent streams](https://levelup.gitconnected.com/the-125-second-silence-why-your-ai-stream-dies-behind-cloudflare-40f776d9e055)
- [Render community: buffered streams](https://community.render.com/t/remix-using-server-sent-events/26840)
