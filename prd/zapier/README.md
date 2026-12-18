# Zapier Integration PRD

## Status

- Public beta on Zapier since 2026-12-03 ([listing](https://zapier.com/apps/classroomio/integrations))

**Prototype:** [`prototypes/zapier-integration`](../../prototypes/zapier-integration) in this repo. Run it locally (`python3 -m http.server 4748` from that folder) and open `index.html?returning=1`. · **Demo video:** [watch the walkthrough](https://www.awesomescreenshot.com/video/57929349?key=6d5fe60a45237a8c6e4051cec3ca9777)

## Purpose

Let ClassroomIO admins connect ClassroomIO to the thousands of apps on Zapier (HubSpot, Slack, Zoom and more) without us building each integration. Zaps are built on Zapier. ClassroomIO helps admins discover an integration and get to Zapier.

Non-engineering teams connect ClassroomIO to the tools they already use (CRMs, HRIS, Slack, spreadsheets, email platforms, ticketing) without writing code. Triggers fire instantly from the shipped webhooks platform. Actions call the existing public REST API.

## Problem

Customers keep asking for "ClassroomIO + {tool}" integrations: enrol a student when a CRM deal closes, post to Slack when a course is completed. Building these one by one doesn't scale. We already have a public API, so Zapier is the cheapest way to cover all of them.

ClassroomIO exposes a versioned public REST API at `/public-api/v1/*`, an MCP server, and a webhooks platform. All three serve engineering teams. The customers who run training programs (HR, customer success, sales enablement) cannot, without one:

- Enroll learners automatically when a contact reaches a CRM stage.
- Sync course completions and certificates to HRIS, Drive, or BI warehouses.
- Trigger Slack/email workflows on learner activity.
- Connect ClassroomIO into the no-code stacks (Zapier, Make, n8n, Pipedream) those teams operate.

## At a Glance

### Triggers (ClassroomIO → Zapier: "when this happens in ClassroomIO, start a Zap")

| # | Trigger | What it does | Webhook event | Optional filter |
| --- | --- | --- | --- | --- |
| 1 | New Course Enrollment | Fires when a student is added to a course, however it happened (invite, invite link, self-enroll, import, API, SSO, payment, admin, cohort). Includes the source. | `course.member.added` | Course, Source |
| 2 | Student Removed From Course | Fires when a student is removed from a course. Includes their progress at removal. | `course.member.removed` | Course |
| 3 | Course Completed | Fires when a student completes all required lessons in a course. | `course.completed` | Course |
| 4 | New Certificate | Fires when a certificate is issued to a learner. Includes certificate id, issue/expiry dates. | `course.certificate.issued` | Course |
| 5 | New Exercise Submission | Fires when a student submits an exercise. | `course.submission.created` | Course |
| 6 | Submission Status Changed | Fires when a submission is graded or its status changes. Includes previous and new status. | `course.submission.status_changed` | Course |
| 7 | Lesson Completed | Fires when a student marks a lesson complete. | `lesson.completion.updated` (`isComplete: true`) | Course |
| 8 | Course Invite Accepted | Fires when a student accepts a course invite or joins through a course invite link. | `course.invite.accepted` | Course |
| 9 | New Payment Request | Fires when a learner submits a payment request for a course. | `course.payment_request.created` | Course |
| 10 | New Organization Member | Fires when someone joins the organization (student, tutor, or admin). | `organization.member.added` | Role |
| 11 | Compliance Status Changed | Fires when a learner's compliance record changes (compliant, in grace period, non-compliant, and so on), including `not_started` when they enroll. Includes due date and valid-until. | `compliance.record.status_changed` | Course, Status |
| 12 | Course Published | Fires when a course is published. | `course.published` | — |
| 13 | Live Session Scheduled | Fires when a lesson session is scheduled or rescheduled, or its call link or length changes. Includes start time, length, end time and call URL. | `lesson.session.scheduled` | Course |
| 14 | New Cohort Member | Fires when a student is added to a cohort. | `cohort.member.added` | Cohort |

`Course` and `Cohort` filters are applied by ClassroomIO when the event is sent, so filtered-out events never reach Zapier. `Source` and `Role` filters are applied in the Zapier app.

### Actions (Zapier → ClassroomIO: "do this in ClassroomIO")

| # | Action | What it does | Endpoint |
| --- | --- | --- | --- |
| 1 | Enroll Student in Course | Enrolls a student in a course by email, inviting them first if they are new. Safe to retry. | `POST /courses/:courseId/enrollments` |
| 2 | Add Student to Organization | Invites a student to the organization without enrolling them in a course. | `POST /audience` |
| 3 | Update Student | Updates a student's name, or the email of an invite that hasn't been accepted. | `PUT /audience/:memberId` |
| 4 | Remove Student From Organization | Removes a student from the organization. | `DELETE /audience/:memberId` |
| 5 | Remove Student From Course | Removes a student from one course and keeps them in the organization. Since 1.1.0 it cancels a pending invite for the course instead, and succeeds with `outcome: not_enrolled` when there is nothing to remove. | `GET /courses/:courseId/members?email=`, then `DELETE /courses/:courseId/members/:memberId` or `POST /courses/:courseId/invites/:inviteId/revoke` |
| 6 | Send Course Invite | Emails an invite to join a course. | `POST /courses/:courseId/invites` |
| 7 | Revoke Course Invite | Cancels a pending invite so its link stops working. | `POST /courses/:courseId/invites/:inviteId/revoke` |
| 8 | Reset Student Course Progress | Clears a student's progress in a course and keeps them enrolled. | `POST /courses/:courseId/members/:memberId/reset-progress` |
| 9 | Mark Lesson Complete | Marks a lesson complete on a student's behalf. | `PUT /courses/:courseId/members/:memberId/lessons/:lessonId/completion` |
| 10 | Add Student to Cohort | Adds a student to a cohort. | `POST /cohorts/:cohortId/members` |
| 11 | Post to Cohort Feed | Posts an announcement to a cohort's newsfeed. | `POST /cohorts/:cohortId/newsfeed` |
| 12 | Create Lesson | Adds a lesson to the end of a course (or the chosen section), with an optional note and video. Added in 1.1.0. | With a video: `POST /assets`, `PUT` to the upload URL and `POST /assets/:assetId/complete` first. Then `POST /courses/:courseId/lessons`, and `POST /courses/:courseId/lessons/:lessonId/blocks` for the note |
| 13 | Upload Video to Media Library | Uploads a video to the media library and starts its processing (thumbnail, streaming versions, transcript). Added in 1.1.0. | `POST /assets`, `PUT` to the upload URL, then `POST /assets/:assetId/complete` |

### Deferred (not in v1)

- Triggers: `exercise.completion.updated`, invite created/revoked (course and organization), `organization.member.removed`, `organization.member.updated`, `compliance.record.waived`, `course.unpublished`, `cohort.member.removed`, `program_completed` (no webhook event yet).
- **Tag Student.** Tags attach to courses today, not to students. The action ships once student tags exist.
- **Grade Submission.** Grading takes a per-question answers payload that a Zapier form can't collect sensibly. It needs an overall-score endpoint first.
- **Clone Course.** Zapier holds `course:write` since 1.1.0, but the clone route isn't in `ZAPIER_PUBLIC_API_ROUTES` until the action ships.
- **Issue Certificate and Create Payment Request.** No public API route yet.
- Create Course, Update Course, Publish Course.

## Decisions

| Area | Decision |
| --- | --- |
| Distribution | Public Zapier listing ([approved](https://zapier.com/apps/classroomio/integrations); in Zapier's 90-day beta). |
| Plans | Early Adopter and above. Basic sees an upgrade prompt. Access is binary: no monthly task credits and no plan-specific usage caps. |
| Plan downgrade | Zapier pauses. Every call returns `403 UPGRADE_REQUIRED`, trigger deliveries stop, and the dashboard explains why. Connections and subscriptions stay in place, so upgrading resumes every Zap without reconnecting. |
| Auth | OAuth 2.0 with admin consent. No API-key paste. Admins can grant read-only access on the consent screen. |
| Triggers | Instant. Every trigger is a REST Hook delivered by the webhooks platform. No polling triggers in v1. |
| Trigger scope | Org-wide by default, with optional `Course` / `Cohort` / `Source` / `Role` filters. No separate per-course trigger duplicates. |
| Scope | ClassroomIO does not build Zaps. Building, mapping, testing and publishing stay on zapier.com. |
| App Directory | Zapier's Workflow Element, embedded on the Zaps page: app search, ClassroomIO's published Zap templates, the Zap editor and the admin's Zaps. Without an embed client ID, a card links to the public listing. |
| Code | The Zapier app lives in `apps/zapier`. It only packages the existing public API and the generic subscription endpoint. Nothing else in the monorepo imports from it. |
| iPaaS parity | The public REST API plus webhooks is the integration surface. No Zapier-specific payloads. The subscription endpoint is generic so other iPaaS vendors can use it. |
| Revoke UX | Per-connection revoke in the dashboard for the safety-net case (compromised Zapier account, employee offboarding). No bulk "Disconnect Zapier" button. |
| Self-hosted | Zapier is a ClassroomIO Cloud feature. Self-hosted installs use Webhooks with Zapier's "Webhooks by Zapier" trigger, and API keys for actions. |

## Product Goals

1. An org admin connects ClassroomIO from inside Zapier in under 60 seconds, with no token copy-paste: Connect → log in → consent → done.
2. Non-engineering customers can build the canonical Zaps without code:
   - CRM new customer → Enroll Student in Course.
   - New Certificate → upload to HRIS / Drive.
   - New Exercise Submission → notify the tutor in Slack.
3. 14 instant triggers and 11 actions in v1.
4. The same OAuth flow, REST endpoints, and subscription endpoint work for Make, n8n, and Pipedream.
5. Connected Zapier accounts are visible to admins in the dashboard, with per-connection revoke.
6. A Zap fires within seconds of the event, not on a polling cadence.

## Non-Goals (v1)

1. Polling triggers (superseded by webhooks).
2. Make / n8n / Pipedream curated app listings.
3. Free / Basic plan access.
4. Inbound webhooks from Zapier to ClassroomIO (Zapier writes via REST actions).
5. Monthly task credits.
6. Customer-authored custom triggers.
7. A cap on the number of Zapier connections or trigger subscriptions.
8. Bulk "Disconnect Zapier" button.
9. Branding review and Zapier marketplace screenshots (before directory submission).
10. Zapier on self-hosted installs.
11. Deferred triggers and actions listed in At a Glance.

## User Stories

1. As an HR ops admin, I want a new hire in BambooHR to auto-enroll in the onboarding course so I don't manage a spreadsheet.
2. As a sales engineer, I want a HubSpot deal moving to "Customer" to enroll the buyer in product training so onboarding starts on day zero.
3. As an L&D admin, I want every certificate issued to upload a PDF to the employee's Google Drive folder so my audit trail lives in the source of truth.
4. As a tutor, I want every exercise submission in my course to DM me in Slack so I can grade quickly.
5. As a finance ops admin, I want every payment request to create a HubSpot deal so I don't reconcile manually.
6. As a compliance lead, I want an overdue or expired compliance record to open a ticket so nothing slips.
7. As an org admin, I want to revoke Zapier access without breaking my other integrations.
8. As a cautious admin, I want to connect Zapier with read-only access so it can watch events without changing anything.

## User Flow

```mermaid
flowchart TD
    subgraph New["Not connected yet"]
        N1[Automation, Zapier: Workflow Element] -->|Create a Zap| N4[Zapier editor, new tab]
        N1 -->|search an app / Use this workflow| N3[Workflow Element: Zap editor in a modal]
        N3 -->|sign in to ClassroomIO| N5
        N4 -->|add ClassroomIO, sign in| N5[ClassroomIO: choose workspace, consent]
        N5 -->|Allow access| N6[Back in Zapier, connected; Zaps page shows the connection]
    end
    subgraph Connected["Already connected"]
        C1[Automation, Zapier: connection, Workflow Element] -->|Create a Zap| C2[Zapier editor, new tab]
        C1 -->|Use this workflow / edit a Zap| N3
        C1 -->|My Zaps| C3[Zapier: My Zaps]
        C1 -->|Disconnect| C4[Disconnect dialog]
    end
```

**Not connected**

1. The admin opens Automation, Zapier and sees Zapier's Workflow Element, with **Create a Zap** in the page header. ClassroomIO adds no status of its own until a connection exists, so nothing on the page contradicts the element's Zapier sign-in.
2. The Workflow Element shows Zapier's introduction, an app search, ClassroomIO's published Zap templates with **Use this workflow**, and a sign-in to Zapier. A template or a search result opens Zapier's Zap editor in a modal. An admin without a Zapier account sees Zapier's consent page with their name and email filled in; accepting it creates the account (quick account creation).
3. **Create a Zap** opens Zapier's plain Zap editor in a new tab, where the admin adds ClassroomIO as the trigger or action. Zapier needs a trigger event chosen before a Zap can be published, so the editor is not pre-filled with ClassroomIO alone.
4. When the admin adds ClassroomIO to a Zap, Zapier sends them to ClassroomIO to sign in, choose a workspace and allow access, then returns them to Zapier. Signing in to Zapier alone connects nothing: the connection is the grant saved when the admin selects **Allow access**.
5. **Allow access** tells every open Zaps page for that workspace in the same browser to reload its connections (a same-origin `BroadcastChannel`). The connection list appears above the Workflow Element without a page reload, and the element, with any Zap editor open in it, stays where it is. The page also reloads connections when it opens and when its tab becomes visible again.
6. When `PUBLIC_ZAPIER_EMBED_CLIENT_ID` is unset, or Zapier's script cannot load, the page shows "Zapier isn't connected yet" with **Create a Zap**, and a card linking to ClassroomIO's [page on Zapier](https://zapier.com/apps/classroomio/integrations), instead of the Workflow Element.

**Already connected**

1. The **Connection** section shows each Zapier connection: its access (Read and write or Read only), who connected it and when, and a **Disconnect** button.
2. When events from the last 24 hours failed to reach Zapier while the trigger is still active, a warning offers **Resend failed events**.
3. When repeated failures have turned a trigger off, a separate warning explains there is nothing to resend: the admin fixes the receiving end in Zapier and turns the Zap off and back on to resubscribe it.
4. The Workflow Element follows the connection list. Once the admin signs in to Zapier there, it also lists their ClassroomIO Zaps and lets them edit one in place.
5. **My Zaps** opens the admin's Zaps on Zapier ([zapier.com/app/zaps](https://zapier.com/app/zaps)), where Zaps and their run history are managed.

> [!NOTE]
> Zapier hosts its directory, templates, Zap editor and Zap manager inside the Workflow Element, plus its connections page and "Add new connection" modal. ClassroomIO keeps its own Zaps page for connections and failed deliveries.

## Screens ClassroomIO Builds

- **Zaps page** (`/org/[slug]/automation/zapier`): header actions **Read docs** (the ClassroomIO help article), **My Zaps** (once connected) and **Create a Zap** (plans with Zapier only), each in a new tab. Not connected: only Zapier's Workflow Element, with a placeholder while Zapier's script loads. Connected: the connection list with **Disconnect**, a failed-events or disabled-triggers warning when needed, then the Workflow Element, which stays mounted when the first connection appears. Without `PUBLIC_ZAPIER_EMBED_CLIENT_ID`, or when Zapier's script fails to load, the Workflow Element is replaced by a card linking to the public listing, preceded by a "Zapier isn't connected yet" empty state with **Create a Zap** while nothing is connected. A failed background reload keeps the connections already shown. Plans without Zapier get an upgrade empty state; non-admins, a paused plan and self-hosted installs get callouts.
- **Workspace picker** (the **Workspace** dropdown on `/oauth/consent`): every workspace where the admin is an admin is listed, and one whose plan excludes Zapier is shown but can't be chosen. A single eligible workspace is preselected, and when none qualifies the page shows **No eligible workspace**.
- **OAuth consent screen** (`/oauth/consent`): shown when Zapier starts the connection. Shows the app (with a Verified badge for Zapier), the workspace, what the app will be able to do, the redirect host, and Allow / Deny. Admins can turn off "Allow Zapier to make changes" to connect read-only.
- **Disconnect dialog** on the Zaps page.

Only the Zapier logo is bundled with the dashboard. App logos inside the Workflow Element come from Zapier's CDN. The MCP tab lists other connected apps and leaves Zapier to the Zapier tab.

### Workflow Element

- Loaded from `https://cdn.zapier.com/packages/partner-sdk/v0/zapier-elements/` (`zapier-elements.esm.js` and `.css`) once per page, and rendered as `<zapier-workflow>` with `client-id`, the dashboard theme, intro copy, app search, Zap manager, the AI Zap guesser and the **Use this workflow** button on, and every template's ID (`template-ids`, `template-limit`; only public ones show). `zap-create-from-scratch-display` is left out: the element ignores it once `template-ids` is set.
- The SaaS CSP allows `https://cdn.zapier.com` for scripts and styles, `https://zapier.com` for frames, and `https://zapier.com` and `https://api.zapier.com` for requests. Self-hosted builds add none of them, since Zapier is cloud-only.
- Zapier recommends the `strict-origin-when-cross-origin` referrer policy. The dashboard sends no `Referrer-Policy` header, so browsers apply that default.
- Zapier's sign-in frame inside the element loads only on domains listed under **Embed → Settings → Embedding Domains** in the Developer Platform, never on `localhost`, where it shows "Domain blocked". The templates, app search and AI Zap guesser still render there, so the links Zapier builds for a template can be checked locally.
- Quick account creation: the embed passes the admin's email and name from their profile (`sign-up-email`, `sign-up-first-name`, `sign-up-last-name`), splitting the full name at its first space. Zapier needs all three, so a one-word name, such as the email local part that signup stores, goes out with `ClassroomIO` as the last name; the admin can rename the account in Zapier's profile settings. Zapier creates the account only after the admin accepts its consent page. The privacy policy lists Zapier as a subprocessor for this.

## Consent and Workspace Selection

1. Logged-out users sign in first and return to the authorization request.
2. The admin chooses a workspace. A single eligible workspace is chosen automatically.
3. The consent screen shows the app name, the workspace, the permissions grouped by area (View or Add and manage), "Stay connected until you remove access", and the redirect host.
4. **Allow {app} to make changes** is on by default. Turning it off grants read-only access: every scope that changes workspace data is dropped, and the permission list updates to match. The connection keeps the scopes it needs to read data and subscribe to triggers.
5. `Allow access` returns to Zapier with an authorization code. `Deny` returns with `error=access_denied`.
6. The consent screen shows on every authorization request, reconnects included, even when the admin already granted the app access in that workspace. The approved scopes replace the stored grant, so reconnecting with the switch off makes the connection read-only and reconnecting with it on allows changes again. Tokens issued earlier with a scope the grant no longer covers are rejected, and the first such token that reaches the API deletes the stale tokens, refresh tokens included.

## Trigger Delivery (REST Hooks)

Each trigger is a Zapier REST Hook trigger:

1. **subscribe**: Zapier calls `POST /public-api/v1/webhooks/subscriptions` with its unique `targetUrl`, the trigger's event type, and an optional `courseId` or `cohortId`. The API creates a Zapier-managed webhook endpoint bound to the connection and returns its id.
2. **perform**: ClassroomIO delivers the standard webhook envelope to `targetUrl`. The Zapier app unwraps `data`, applies the optional `Source` / `Role` filter, and returns the record.
3. **unsubscribe**: Zapier calls `DELETE /public-api/v1/webhooks/subscriptions/:subscriptionId` when a Zap is turned off.
4. **performList**: Zapier calls `GET /public-api/v1/webhooks/samples` to populate the Zap editor with the latest real payload of that event type for the org, or a static sample when none exists. It never runs in a live Zap.

Envelope, headers and signing are those of `prd/webhooks`. Delivery is at-least-once; the Zapier app dedupes on the envelope `id`.

- **Hosts**: Zapier targets are unguessable HTTPS URLs on `hooks.zapier.com`. Subscribe rejects any other host. Signing stays on.
- **Retries**: 6 attempts over roughly 2.6 hours (immediately, then after 10 s, 1 min, 5 min, 30 min and 2 hours).
- **Give-up**: after the last failure the delivery is marked `GAVE_UP`. The trigger's health degrades after repeated give-ups, and the endpoint is auto-disabled at the threshold.
- **Redelivery**: when events from the last 24 hours failed, the Zaps page shows a warning that resends every failed trigger in one call.
- **410 Gone**: when Zapier reports the Zap was turned off or deleted, the managed subscription is deleted.
- **Isolation**: Zapier-managed subscriptions are not shown in the Webhooks tab and do not count toward its 20-endpoint cap. Removing a connection deletes its subscriptions.

## Authentication and Scopes

ClassroomIO's OAuth 2.1 authorization server is shared by MCP clients, Zapier and future connected apps.

- **Grants**: authorization code with PKCE, plus refresh tokens.
- **Tokens**: 10-minute JWT access tokens bound to the public API resource, carrying the workspace in `org_id`. Rotating refresh tokens last 90 days, with a 60-second reuse window so Zapier's parallel tasks don't invalidate each other.
- **Client**: Zapier is registered once by ops as a confidential client and marked trusted, which shows the Verified badge on consent.
- **Per-request checks**: every call re-checks that the connecting user is still an admin of the workspace and that the plan includes Zapier. Losing admin rights removes that user's connections.
- **Actor**: actions run as the admin who connected the account.
- **Connection test**: `GET /public-api/v1/me` returns the workspace, the connection's granted scopes and the actor. Zapier labels the connection with the workspace name, adding "(read-only)" for a read-only connection.

### Scopes

Zapier requests exactly:

| Scope | Used for |
| --- | --- |
| `offline_access` | Refresh tokens |
| `audience:read`, `audience:write` | Look up students by email; add, update and remove students |
| `course:read` | Course dropdowns |
| `course:member:read`, `course:member:write` | Enrollments, removals, invites, progress reset |
| `course:student:write` | Mark Lesson Complete |
| `course:certificate:read` | Certificate payloads |
| `cohort:read`, `cohort:write` | Cohort dropdowns, Add Student to Cohort, Post to Cohort Feed |
| `course:write` | Create Lesson (1.1.0) |
| `media:write` | Upload Video to Media Library and Create Lesson's video upload (1.1.0) |
| `webhook:subscription:read`, `webhook:subscription:write` | Trigger subscribe, unsubscribe and samples |

No team or organization scopes. Version 1.0.0 also requested no `course:write`; 1.1.0 adds it for the lesson actions, so more course actions can follow without another scope. The API limits Zapier tokens to the routes the app calls (`ZAPIER_PUBLIC_API_ROUTES` in `packages/utils/src/constants/zapier.ts`) and refuses any other with `403 FORBIDDEN`, so `course:write` reaches lesson creation and lesson blocks only, not publishing, cloning, settings or content deletion. The app builds every public API URL from that list through `apiRoute`, so it can't call an unlisted route; a test fails when an entry is unused or not a real route, or when app code builds a public API URL another way.

Migration `0072_zapier_lesson_scopes` raised the Zapier client's scope ceiling and gave `course:write` and `media:write` to connections approved with changes allowed, on their consent and live refresh token. Read-only connections gained nothing, because both scopes change data.

A read-only connection keeps every `:read` scope plus `webhook:subscription:read` and `webhook:subscription:write`, so triggers work. An action on a read-only connection returns `403 INSUFFICIENT_SCOPE` naming the missing scope, and the Zapier app explains that the connection is read-only and how to reconnect with changes allowed.

Automation keys of type `zapier` can no longer be created. Zapier connects only through OAuth.

## Access

Zapier is available on the Early Adopter and Enterprise plans. Basic sees an upgrade prompt. Access is binary: when the plan includes Zapier, there are no caps on connections or trigger subscriptions, and no plan-specific read or write quotas. Requests use the same public API rate limit as every other client (100 requests per minute per connection). When the plan does not include Zapier, every call returns `403 UPGRADE_REQUIRED`.

- Only org admins can connect. Admins can revoke a connection at any time.

## Technical Design

| Layer | What ships |
| --- | --- |
| Validation (`packages/utils`) | Subscription, enrollment and `/me` schemas; `?email=`, `?slug=` and `?title=` filters; the trigger and action catalog; read-only scope rules. |
| Queries (`packages/db`) | Managed webhook endpoints bound to an OAuth grant (deleted with the grant); connection and trigger listings; failed-delivery lookups. |
| API (`apps/api`) | `GET /public-api/v1/me`; `POST /public-api/v1/courses/:courseId/enrollments`; `POST` and `DELETE /public-api/v1/webhooks/subscriptions`; `GET /public-api/v1/webhooks/samples`; `GET /organization/automation/zapier` and `POST /organization/automation/zapier/triggers/redeliver` (one batch of trigger ids, one rate-limit slot) for the dashboard; connected apps listed by kind so the MCP tab excludes Zapier. |
| Dashboard (`apps/dashboard`) | The Zaps page under the Automation → Zapier tab, with Zapier's Workflow Element (`PUBLIC_ZAPIER_EMBED_CLIENT_ID`) or a card linking to the public listing; workspace picker and consent changes. |
| Zapier app (`apps/zapier`) | Zapier Platform CLI app with OAuth, 14 REST Hook triggers, 11 actions, course and cohort dropdowns, and error mapping (plan, read-only, rate limit, validation). Built, tested and validated in CI; pushed manually. |

## API and Docs

1. Annotate every new route with `describeRoute`; run `pnpm --filter @cio/api upload:openapi`.
2. Add Zapier guides to the help center: connect your account, read-only connections, trigger catalog with sample payloads, action catalog with required fields, managing connections, and troubleshooting (connection removed, read-only, plan paused, rate limited).
3. Name Zapier alongside REST API, Webhooks and MCP on the website's automation pages (done: Zapier section with the canonical Zaps as copy on `apps/website/src/routes/automation/+page.svelte`, fourth Zapier lane in the home page automation band, SEO meta; `automate-section.svelte` left untouched — it is exported but unrendered. The section CTA reads "Connect on Zapier" → the public listing). Does not gate the integration itself.

## Rollout Plan

1. **Authorization**: done. OAuth server, consent and workspace picker, plan and admin checks, read-only consent.
2. **Public API and subscriptions**: done. `/me`, filters, enrollment endpoint, subscription and samples routes, OpenAPI upload.
3. **Dashboard**: done. Zaps page, translations, and links to the public listing.
4. **Zapier app**: done. 14 triggers, 11 actions, dropdowns, `zapier push`. The live version sends `prompt=consent`, so every connect and reconnect shows the consent screen.
5. **Early access**: skipped. The listing was approved first.
6. **Public listing**: approved 2026-12-03 and in Zapier's 90-day beta. All 87 Zap templates are on Zapier and listed in [`zap-templates.md`](./zap-templates.md). The Workflow Element shows every public one, and the website's automation page links three.
7. **Workflow Element**: embedded on the Zaps page. Zapier ends the beta early the day after it detects a Zapier signup that originates from a ClassroomIO embed, such as the Workflow Element on the Zaps page or an element embedded in a help article or blog post. Plain links to Zapier are not embeds and do not count: the listing, a Zap template link (including one in a launch post) and **Create a Zap**.
8. **Later**: deferred triggers and actions, other iPaaS clients.

### Public beta

**Create a Zap** opens Zapier's plain editor: pre-filling only the ClassroomIO app, with no trigger event, left a Zap that could not be published, so the editor is not pre-filled. Zapier's Workflow Element carries the templates, app search and Zap manager.

| Going-public item | Outcome |
| --- | --- |
| Clear `PUBLIC_ZAPIER_CONNECT_URL` | Done. The invite dialog and the invite note are deleted, and the env var is removed from `.env.example`. |
| Point docs and help at the public listing | Done. The help center, docs, website, READMEs and pricing link the public listing. |
| Decide Workflow API features | The Workflow Element's **Manage** section lists an admin's Zaps without API work. Detecting connections deleted in Zapier and removing the Zapier-side connection on **Disconnect** are not built: disconnection already surfaces through the refresh token, and our Disconnect revokes the grant. |
| Swap the bundled app logos | Not needed. Only `zapier.svg` remains, for the connection list; the Workflow Element loads app logos from Zapier. |

## Success Metrics

1. At least 5 orgs connect via OAuth within 30 days of the public listing.
2. Orgs with at least one connected Zap, and Zaps created per connected org.
3. At least 100 Zap runs per week within 60 days.
4. p95 event-to-Zap latency under 30 seconds.
5. Under 2% of Zap runs fail on API errors (excluding misconfiguration).
6. At least 80% of connected orgs use one trigger and one action.
7. Share of connections started from ClassroomIO (Create a Zap, the Workflow Element) vs Zapier.
8. Zero security incidents involving OAuth tokens.

## Risks and Mitigations

1. **The OAuth server is an attack surface.** Short-lived JWT access tokens, rotating refresh tokens, PKCE, server-side scope checks, per-request admin and plan checks, and a security review.
2. **Subscription volume.** Each Zap trigger is one subscription. Keep them separate from the 20-endpoint webhook limit, delete on Zap-off and on revoke, and show counts in the dashboard.
3. **A Zapier outage longer than the retry window loses events.** Retry for about 2.6 hours, show failed deliveries on the Zaps page, and let admins resend the last 24 hours.
4. **Auto-disable.** Failing endpoints are degraded or disabled by the webhook health logic. Show failures on the Zaps page; a new subscribe recovers the trigger.
5. **Plan mismatch.** Zapier and webhook entitlement drifting apart. Both derive from the same public API plan check.
6. **Downgrade breaks live Zaps.** Zaps pause rather than disconnect, the dashboard explains the pause, and upgrading resumes everything without reconnecting.
7. **Schema drift between the Zapier app and the API.** `apps/zapier` imports `@cio/utils` types, scopes and the trigger list (`ZAPIER_TRIGGERS`).
8. **App logos are third-party trademarks.** Only `zapier.svg` ships in the dashboard, for the connection list. A logo that fails to load falls back to a monogram.
9. **The embed is blocked or fails to load.** An unlisted domain, a CSP gap or a blocked CDN leaves the Workflow Element empty. A failed script load swaps in the listing card; a domain Zapier has not allowlisted shows Zapier's own "This embed is blocked" message, so add every admin domain under Embedding Domains.

## Open Questions

1. **Redirect from Zapier's connections page.** Resolved: not needed. The Workflow Element is the in-app directory.
2. **Your Zaps inside ClassroomIO.** Resolved: the Workflow Element's **Manage** section lists an admin's Zaps inside ClassroomIO, with no Workflow API work on our side. **My Zaps** still opens Zapier.
3. **Cohort and compliance triggers.** Keep both in v1, or hold them until a customer asks?

## Build and Verification Commands

1. `pnpm --filter @cio/utils build`
2. `pnpm --filter @cio/db build`
3. `pnpm --filter @cio/api build`
4. `pnpm --filter @cio/api upload:openapi`
5. `pnpm --filter @cio/zapier build`
6. `pnpm --filter @cio/zapier zapier:push` (manual, gated)

Manual verification:

1. Start from the public listing while logged out; Zapier prompts for ClassroomIO login.
2. Complete OAuth as an Early Adopter admin; the Test step shows the org name from `/me`.
3. Try OAuth as a non-admin; no workspace can be chosen and access is not granted.
4. Try OAuth on a Basic org; the workspace is marked as needing an upgrade and can't be chosen.
5. Turn off "Allow Zapier to make changes"; the connection is labelled read-only, actions return a read-only error, and triggers still work.
6. Zap: New Exercise Submission → Slack. Submit an exercise; the message arrives within seconds.
7. Zap: HubSpot deal → Enroll Student in Course. The student appears and is enrolled.
8. Zap: New Certificate → Google Drive upload.
9. Turn a Zap off; confirm its subscription is deleted. Turn it on; confirm a new one is created.
10. Remove access in the dashboard; Zaps show re-connect, and its subscriptions are gone.
11. Downgrade to Basic; the Zaps page shows the paused callout, calls return `UPGRADE_REQUIRED`, and deliveries stop. Upgrade; Zaps resume without reconnecting.
12. Force access token expiry; Zapier refreshes silently.
13. Make the target return 500 repeatedly; confirm retries, the failed delivery on the Zaps page, redelivery, and the health state.
