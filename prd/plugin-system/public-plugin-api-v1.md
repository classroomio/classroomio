# Public Plugin API v1 — Permissions and End-to-End Delivery Plan

Status: **approved contract, incremental implementation**. A scope in this document is not available
to plugins until its complete end-to-end slice is implemented, tested, documented, and marked
`active` in the platform capability registry. Active data capabilities are available through the
hosted browser bridge. The dashboard host performs authenticated requests to installation-scoped
data routes and returns only authorized, field-filtered results. Other rows remain subject to the
registry status.

## Purpose

Define the first useful ClassroomIO data and command surface for independently developed plugins.
This document is the platform-wide dependency for official plugins such as Certificate Studio; it is
not specific to one plugin.

The public plugin API is a compatibility and security boundary. Plugins never import ClassroomIO
stores, database queries, internal API clients, private types, session cookies, or application source
paths. First-party and third-party plugins use the same public contracts.

## Plugin icon assets

Plugin UI is free to render its own images and icons. When ClassroomIO itself renders a plugin or
contribution icon—for example in the catalog, navigation, or a host-rendered action—the manifest
uses a packaged artifact-relative asset:

```json
"icon": { "resource": "assets/icon.svg" }
```

The platform resolves that resource only against the approved immutable artifact for the relevant
plugin version. It supports SVG, PNG, JPEG, and WebP icons and uses a generic fallback if the asset
is missing or invalid. Arbitrary remote URLs are not accepted for host-rendered images; this keeps
the catalog independent of a plugin server's availability and prevents unreviewed tracking content.

## Scope names and API method names are different things

These two lines serve different purposes:

```ts
await client.organization.getProfile();
```

```text
organization.profile:read
```

- `organization.profile:read` is a **permission scope**. A plugin declares it in `plugin.json`, an
  administrator grants it during installation, and ClassroomIO checks it during every protected
  request. It describes authority; it does not fetch anything.
- `client.organization.getProfile()` is a **runtime SDK operation**. It asks ClassroomIO for data.
  The operation succeeds only when the installation has the required scope and all other actor,
  tenant, resource, and surface checks pass.

The same operation is represented differently at each layer:

| Layer | Representation |
| --- | --- |
| Manifest/grant | `organization.profile:read` |
| Browser SDK | `client.organization.getProfile()` |
| Hosted data route | `GET /plugins/installations/:installationId/data/organization` |
| Required scope check | `authorizePluginRequest({ requiredScope: 'organization.profile:read' })` |

One scope may authorize several closely related methods. A method may require more than one scope
only when the additional capability is genuinely independent. Scope names must not be generated
from method names.

## Naming convention

### Permission scopes

Use:

```text
<singular-resource>[.<facet>]:<action>
```

Rules:

- lowercase ASCII only;
- singular resource names;
- dot-separated facets;
- a colon before the action;
- no underscores, route names, SDK method names, or implementation terminology;
- initial actions are `read` and `write`; introduce another action only when neither describes the
  authority accurately;
- a `read` scope documents the exact fields it can disclose;
- a `write` scope includes the corresponding read-back fields only when documented;
- sensitive and bulk scopes require enhanced review and prominent consent.

Examples:

```text
organization.profile:read
course.metadata:read
course.enrollment:write
certificate.template:write
plugin.storage:read
```

The existing pre-v1 spellings below must be migrated before the v1 contract is frozen:

| Pre-v1 spelling | Canonical v1 spelling |
| --- | --- |
| `courses.metadata:read` | `course.metadata:read` |
| `courses.content:read` | `course.content:read` |
| `courses:write` | split into the narrow write scopes that are actually needed |
| `lessons.metadata:read` | `lesson.metadata:read` |
| `learners.profile:read` | `learner.profile:read` |
| `learners.progress:read` | `learner.progress:read` |
| `learners.progress:write` | `learner.progress:write` |
| `certificates.issued:read` | `certificate.issued:read` |
| `certificate_templates:read` | `certificate.template:read` |
| `certificate_templates:write` | `certificate.template:write` |

Because no public v1 has shipped, perform this as a direct pre-release migration rather than
supporting aliases indefinitely. Manifests, grants, tests, official plugins, and documentation must
change together.

### SDK methods

Use camelCase methods grouped into discoverable namespaces:

- singular namespaces for singleton context: `client.identity`, `client.organization`;
- plural namespaces for collections: `client.courses`, `client.lessons`, `client.learners`;
- conventional verbs: `get`, `list`, `create`, `update`, `delete`, plus a precise domain command
  such as `issue`, `revoke`, `enroll`, or `setCompletion`;
- hosted-data collections use cursor pagination and explicit filters; bounded reference catalogs may
  return arrays;
- no method returns an internal database row.

### HTTP routes

Hosted browser operations use installation-scoped routes under
`/plugins/installations/:installationId/data`. Collection routes use plural nouns. Plugin iframe
code calls typed SDK methods; the dashboard host authenticates the current session and proxies the
operation without exposing cookies or access tokens to the plugin.

## Authorization equation

Possessing a scope is necessary but never sufficient. Effective access is the intersection of:

```text
declared manifest scope
AND installation grant
AND active and approved installation
AND organization boundary
AND current session actor's ClassroomIO permissions
AND resource-level authorization
AND contribution-surface binding, when applicable
AND field, rate, quota, and data-policy restrictions
```

An organization ID, user ID, role, course ID, or lesson ID supplied by plugin code is never trusted
by itself. Tenant and actor identity come from the authenticated dashboard session. A
surface-bound command such as applying a certificate template uses the course bound by the host;
the iframe cannot substitute an arbitrary course ID.

Identity claims and profile data are deliberately separate. An opaque actor ID and role may be
required in the authenticated host context for authorization and audit. A name, avatar, email
address, or other profile field requires a documented profile scope. Email and other contact data
are not part of `identity.profile:read` v1.

## Proposed v1 scope and API catalog

The catalog contains exactly 30 initial scopes. `P0` scopes support the existing launch plugins and
Certificate Studio. `P1` supports common learning integrations. `P2` covers powerful administrative
and reporting plugins and receives additional security review.

### Identity and organization

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 1 | `identity.profile:read` | `identity.getCurrent()` | Current actor's profile UUID, display name, avatar URL, locale, and verified organization role. No email. | P1 |
| 2 | `organization.profile:read` | `organization.getProfile()` | Organization ID, name, avatar URL, and locale. No settings blob. | P0 |
| 3 | `organization.members:read` | `organization.listMembers({ role?, cursor?, limit? })` | Cursor-paged opaque member and profile IDs, display name, avatar URL, organization role, status, last activity, and joined date. Email excluded. | P2 sensitive |

Raw organization settings are deliberately not part of v1. New use cases should first receive a
narrow resource API rather than access to a general settings object.

### Courses and enrollment

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 4 | `course.metadata:read` | `courses.list()`, `courses.get()` | ID, title, slug, description summary, image URL, status, visibility, published date, and timestamps. | P0 |
| 5 | `course.content:read` | `courses.getStructure(id)` | Ordered section and lesson references; excludes lesson bodies, answers, and private authoring state. | P1 sensitive |
| 6 | `course.metadata:write` | `courses.create()`, `courses.update()`, `courses.archive()` | Create or modify allowlisted course metadata; publishing remains a separately authorized business rule. | P2 sensitive |
| 7 | `course.enrollment:read` | `courses.listEnrollments(courseId, options)` | Cursor-paged opaque enrollment, course, and profile IDs; display name; avatar; role; status; enrolled date; and completed date. | P1 sensitive |
| 8 | `course.enrollment:write` | `enrollments.enroll()`, `enrollments.unenroll()` | Idempotent enrollment changes; cannot elevate organization roles or bypass plan limits. | P2 sensitive |

### Lessons

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 9 | `lesson.metadata:read` | `lessons.list()`, `lessons.get()` | ID, course ID, title, type, order, publication state, estimated reading metrics, and timestamps. | P0 |
| 10 | `lesson.content:read` | `lessons.getContent(id)` | Sanitized lesson HTML, public attachments, reading metrics, and updated timestamp; excludes solutions and private author notes. | P1 sensitive |
| 11 | `lesson:write` | `lessons.create()`, `lessons.update()`, `lessons.delete()` | Mutate allowlisted lesson fields with optimistic concurrency and course-level actor authorization. | P2 sensitive |

### Learners and progress

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 12 | `learner.profile:read` | `learners.list()`, `learners.get()` | Opaque learner ID, display name, avatar URL, membership status. Contact fields excluded. | P2 sensitive |
| 13 | `learner.progress:read` | `progress.getCurrent({ type, id })` | Current actor's lesson completion or course completion percentage, lesson counts, and certificate-earned date. | P0 sensitive |
| 14 | `learner.progress:write` | `progress.setCompletion(lessonId, isComplete)` | Set or clear the current actor's completion for an authorized lesson. | P0 sensitive |

### Exercises, submissions, and grades

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 15 | `exercise.metadata:read` | `exercises.list()`, `exercises.get()` | Exercise ID, lesson ID, title, question-type summary, availability, attempts policy, and points. No answer key. | P1 |
| 16 | `submission:read` | `submissions.list(options)`, `submissions.get(id)` | Authorized attempt metadata, status, total, feedback, and timestamps. Submitted answers are excluded. | P2 sensitive |
| 17 | `submission:write` | `submissions.create()`, `submissions.update()` | Create/update an authorized actor's attempt or a host-bound activity response; idempotency required. | P2 sensitive |
| 18 | `grade:read` | `grades.list(options)`, `grades.get(submissionId)` | Total and maximum points, grading and overall status, graded date, and per-question scores. Grader identity and feedback are excluded. | P2 sensitive |
| 19 | `grade:write` | `grades.set()`, `grades.release()` | Set/release grades only for authorized plugin-owned or host-bound activities; audit required. | P2 sensitive |

### Certificates

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 20 | `certificate.issued:read` | `certificates.list()`, `certificates.get()` | Credential ID, course/learner opaque IDs, issue date, status, and verification URL. | P1 sensitive |
| 21 | `certificate.issuance:write` | `certificates.issue()` | Idempotently request issuance after core eligibility validation; plugin cannot forge verification data. | P2 sensitive |
| 22 | `certificate.revocation:write` | `certificates.revoke()` | Revoke with a documented reason after privileged actor and core policy checks. | P2 highly sensitive |
| 23 | `certificate.template:read` | `certificateTemplates.list()`, `certificateTemplates.getApplied(courseId)` | Core template metadata and the normalized applied design visible in the current organization/course context. | P0 |
| 24 | `certificate.template:write` | `certificateTemplates.apply()` | Validate and snapshot a design onto the host-bound course; never provides general course write access. | P0 sensitive |

### Cohorts, analytics, messaging, and plugin storage

| # | Scope | SDK operations | Minimum response or effect | Priority |
| --- | --- | --- | --- | --- |
| 25 | `cohort.metadata:read` | `cohorts.list(options)`, `cohorts.get(id)` | ID, name, description, cover image, status, course and member counts, and timestamps. | P2 |
| 26 | `cohort.membership:read` | `cohorts.listMembers(cohortId, options)` | Cursor-paged opaque membership, cohort, and profile IDs; display name; avatar; role; and joined date. | P2 sensitive |
| 27 | `analytics.summary:read` | `analytics.getSummary({ courseId? })` | Pre-aggregated course, learner, enrollment, completion, submission, grading, and certificate counts. Organization summaries are admin-only; tutor summaries are course-bound. | P2 sensitive |
| 28 | `notification:write` | `notifications.sendToActor()`, `notifications.sendToMembers()` | Send templated in-product notifications under recipient, volume, branding, and abuse controls. | P2 sensitive |
| 29 | `plugin.storage:read` | `storage.get()`, `storage.list()` | Read namespaced installation- or user-scoped JSON documents within field, item-size, and total quotas. | P0 |
| 30 | `plugin.storage:write` | `storage.set()`, `storage.delete()` | Write namespaced installation- or user-scoped JSON documents with quotas and optimistic concurrency. | P0 |

`plugin.secrets:read` is intentionally excluded. Browser UI must never read secrets. Backend client
credentials are provisioned out of band, and a future secret service should provide operation-bound
use or backend-only retrieval under a separately reviewed contract.

## Standard response contracts

Every public operation has runtime schemas and stable response shapes. Hosted data routes return
`{ success: true, data }`. Route-handler failures return
`{ success: false, error: string, code: string, field?: string }`. Authentication and rate-limit
middleware currently use their own failure envelopes; the dashboard normalizes every non-success
response into a bridge error for the plugin SDK. Cursor-paginated collections use
`{ items: T[], nextCursor: string | null }`; bounded reference catalogs may return arrays.

Requirements:

- ISO 8601 UTC timestamps;
- opaque IDs, never sequential database identifiers;
- cursor pagination with bounded `limit` for collections that can grow with tenant data;
- deterministic filtering and documented ordering;
- idempotency keys for retryable writes;
- optimistic concurrency tokens for conflicting updates;
- `429` retry metadata and per-scope quotas;
- stable machine-readable errors such as `permission_denied`, `installation_inactive`,
  `resource_not_found`, `conflict`, `validation_failed`, and `rate_limited`;
- no raw ORM rows, settings blobs, stack traces, SQL errors, or undisclosed fields;
- response-field allowlists enforced before serialization.

## Hosted browser authorization

Plugin code calls the browser SDK inside a sandboxed iframe. The SDK sends a typed request over the
nonce-bound `MessageChannel`; the dashboard host then calls an installation-scoped route under
`/plugins/installations/:installationId/data` with the current authenticated session. Cookies and
access tokens are never exposed to the iframe.

Every data request resolves the installation, organization, actor, granted scopes, and requested
resource on the server. The server rejects inactive or unapproved installations, actors outside the
organization, missing grants, unauthorized roles, and resources outside the actor's access. Surface
and bound-resource validation is additionally enforced for surface-bound operations.
Disable, uninstall, membership removal, and permission revocation therefore take effect on the next
request.

The iframe context provides identifiers for SDK ergonomics, not proof of authority. Caller-supplied
organization, actor, course, lesson, exercise, submission, cohort, or certificate identifiers are
always checked against server-derived installation and session context.

## Implemented hosted browser slices

The active browser SDK includes typed, field-filtered operations for identity, organization profile
and members, course metadata and structure, enrollments, lesson metadata and content, exercise
metadata, current-actor progress, issued certificates, submissions, grades, cohorts, analytics,
certificate templates, and plugin storage.

Each operation has a runtime request/response schema, a capability-registry entry, a centralized
authorization check, query and service layers, a hosted data route, bridge payload validation, SDK
types, actor/resource tests, and developer documentation. Cursor-paginated collection operations use
opaque cursors, default to 20 items, and cap `limit` at 100. Public responses are serialized from
explicit allowlists and do not expose raw database rows, settings blobs, contact fields, or
sequential database identifiers.

## One capability registry, not disconnected enums and switches

Replace the scope-only enum as the source of truth with a typed capability registry. A conceptual
entry is:

```ts
interface PluginCapabilityDefinition {
  scope: PluginPermissionScope;
  status: 'planned' | 'experimental' | 'active' | 'deprecated';
  apiVersion: string;
  sensitivity: 'standard' | 'sensitive' | 'highly-sensitive';
  allowedInstallationOwners: Array<'organization' | 'user'>;
  allowedTransports: Array<'ui'>;
  fieldsDisclosed: readonly string[];
  consentDescription: string;
  documentationUrl: string;
}
```

Only `active` scopes may be used by a publishable manifest. Experimental scopes require a
development/private distribution channel. The registry drives manifest validation, installation
consent, review warnings, hosted authorization, API documentation, and conformance tests.

## End-to-end implementation template for every API operation

An operation is not complete when an SDK method or route exists. Each vertical slice must include
all of the following:

1. **Contract:** request, response, pagination, error, and field-level Zod schemas in a public,
   runtime-safe contract package. Export TypeScript types inferred from those schemas.
2. **Capability metadata:** register its scope, sensitivity, transports, disclosed fields, consent
   copy, API version, and lifecycle status.
3. **Query layer:** add pure tenant-aware query functions under `packages/db/src/queries/{domain}`.
   Routes and services never query the database directly.
4. **Authorization service:** call one centralized `authorizePluginRequest()` that resolves the
   authenticated session, installation, organization, and actor, checks grants, evaluates actor and
   resource authorization, and returns a typed authorization context.
5. **Domain service:** call normal domain rules through a plugin-specific facade. Never expose an
   internal service or database row merely because it already exists.
6. **Hosted route:** add the operation under `/plugins/installations/:installationId/data`. Keep
   routes resource-oriented rather than adding plugin-specific endpoints.
7. **Surface binding:** carry contribution and resource context through the nonce-bound bridge;
   never trust caller-controlled organization, actor, course, lesson, or certificate identifiers.
8. **SDK:** add browser client methods checked against the runtime contract. The SDK must not rely
   on dashboard types.
9. **Field filter:** serialize through the public response schema so internal fields cannot leak.
10. **Operational controls:** rate limit, quota, request size, timeout, idempotency, audit, metrics,
    and structured security logs.
11. **Tests:** cover success, missing scope, wrong organization, insufficient actor role, guessed
    resource ID, disabled/revoked installation, malformed payload, rate limit, and field leakage.
12. **Documentation:** publish method reference, scope consent text, field list, examples, errors,
    limits, changelog, and a mock-host fixture.

## Delivery sequence

### Phase 0 — Contract and enforcement foundation

- freeze the naming convention in this document;
- introduce the typed capability registry and migrate pre-v1 scope spellings atomically;
- create public runtime schemas for auth context, errors, pagination, and common resource refs;
- implement `authorizePluginRequest()` as the single authorization entry point;
- establish `/plugins/installations/:installationId/data` as the hosted data route root;
- keep ClassroomIO credentials host-only and expose data through the typed browser bridge;
- publish browser SDK types and runtime schemas from the public contracts;
- add request IDs, standard errors, rate-limit headers, audit helpers, and conformance tests;
- fail manifest publication when it requests a planned or unknown scope.

### Phase 1 — Existing official-plugin foundation (P0, delivered)

Ship end to end:

- `organization.profile:read`;
- `course.metadata:read`;
- `lesson.metadata:read`;
- `learner.progress:read` and `learner.progress:write` for host-bound operations;
- `certificate.template:read` and `certificate.template:write`;
- `plugin.storage:read` and `plugin.storage:write`.

This phase completes the APIs already exercised by Reading Time, Announcement Banner, Lesson
Acknowledgment, and the Certificate Studio plan. Existing one-off methods such as
`courses.getLatestPublished()` should become ordinary filtered calls rather than permanent special
endpoints.

### Phase 2 — Common read integrations (P1, delivered)

Ship identity, course structure, lesson content, exercises, enrollments, and issued certificate
reads. Add cursor pagination, field projections, and browser SDK examples. Use these APIs to build
one plugin outside the ClassroomIO repository as a conformance test.

### Phase 3 — Sensitive learning records (partially delivered)

Submission and grade reads are active with actor- and course-level authorization. Learner profiles
and broader progress reads remain planned. Implement bulk-access thresholds, export limits, privacy
logging, and organization-admin warnings before enabling those remaining scopes.

### Phase 4 — Mutations and privileged commands

Ship course/lesson authoring, enrollment changes, submissions, grades, certificate issuance and
revocation, and notifications. Every mutation requires idempotency, audit, actor authorization,
resource binding, and rollback/error semantics before activation.

### Phase 5 — Cohorts and analytics (summary reads delivered)

Cohort metadata, cohort membership, and bounded aggregate-count summaries are active. Future
analytics expansion must apply privacy thresholds and must not expose arbitrary SQL, unbounded
exports, or internal reporting tables.

### Phase 6 — Developer platform readiness

- public API reference and per-scope consent catalog;
- a typed browser SDK for UI-host and hosted data operations;
- mock host and local test organization fixtures;
- contract test kit that third-party CI can run;
- API-version and deprecation policy;
- usage dashboard, audit log, and rate-limit visibility;
- external-repository reference plugin proving no monorepo dependency is required.

## Certificate Studio dependency

Certificate Studio initially needs only:

```text
organization.profile:read
certificate.template:read
certificate.template:write
```

Its template editor can use declared ClassroomIO plugin storage without general course write access.
Its picker receives a host-bound course reference and uses the browser SDK's
`certificateTemplates.apply()` operation; it cannot select an arbitrary course because the host
validates the active surface and bound course. The optional
`certificate.issued:read` scope should be added only when a real Studio feature needs issued
credential data.

## Definition of done for a scope

A scope is `active` only when:

- manifest validation, consent UI, grants, hosted authorization, and revocation all understand it;
- every associated API method has runtime request and response schemas;
- field disclosure is documented and tested;
- tenant, actor, resource, and surface authorization tests pass;
- list operations are paginated and bounded;
- writes are idempotent or explicitly documented as non-retryable;
- rate, quota, audit, privacy, and lifecycle behavior are implemented;
- browser SDK documentation and the iframe-to-host request flow are published;
- disabled or uninstalled plugins immediately lose access;
- the public contract has compatibility and deprecation coverage.
