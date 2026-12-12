# Course SEO PRD

## Status

Proposed. Prototype: [`prototypes/course-seo/`](../../prototypes/course-seo/index.html) (open `index.html` for the map of screens and journeys). One-minute demo of the prototype: [`demo.mp4`](demo.mp4). Nothing is implemented yet.

## Purpose

When an admin publishes a public course, it should show up on Google, look right in the result, and look right when someone shares the link. ClassroomIO should get the course in front of Google as fast as Google allows, and tell the admin whether it worked.

This PRD covers courses, learning paths and the academy home and catalog pages. It also fixes the duplicate-content and canonical bugs that would undo any SEO fields we add.

## Problem Statement

An admin who wants a course found today has no controls and no feedback:

- No search title, description, share image or noindex switch per course. The page title and description are the course title and description, whatever their length.
- No sitemap. `apps/dashboard/static/robots.txt` is one static file, served the same on every academy host and on the admin app, and it points to no sitemap.
- No way to tell Google about a new course, and no way to see whether Google has it.
- Most course slugs end in a timestamp (`data-science-with-python-and-pandas-1702919269375`); only `publishCourseWhenReady` / `ensureCourseSlug` produce readable ones. Admins can't type a slug: the only control, "Generate new link" in course settings, swaps in another timestamped slug and the old link 404s. Learning-path slugs can be changed through the public API and `update_learning_path`, also with no redirect.

Worse, our pages compete with themselves:

- The public course page looks the course up by slug alone (`(org-site)/course/[slug]/+page.server.ts`). Any academy's host renders any other academy's course, so Google can find the same course on many hosts.
- An academy with a verified custom domain is still served on its `*.myclassroomio.com` subdomain, and both claim to be canonical, because canonical, `og:url` and the JSON-LD `url` are built from whatever host served the request (`routes/+layout.svelte` and the course, lesson, catalog and learning-path loaders all use `url.origin`).
- Public lesson pages set their canonical to `/course/{slug}`, which 302-redirects for public-type courses.
- `og:locale` is hard-coded to `en_US`, and `twitter:site` and `twitter:creator` to `@classroomio`, on customer pages (`lib/utils/functions/metaTags.server.ts`, repeated in the course and lesson page loaders).

### Reference

LearnHouse ships a per-course SEO tab: SEO title and meta description with character guidance, keywords, canonical URL, Open Graph fields, a Public / Users-only access switch ("indexed by search engines") and an "Index for AI" badge. It stops at the form: nothing submits the course anywhere or reports whether it is indexed. We match the form, drop the keywords field, and add the part that gets the course onto Google.

## What Google allows (verified)

| Route | Possible | What we do |
| --- | --- | --- |
| Sitemap listed in robots.txt | Yes | Automatic for every academy. Google discovers it on its own; slow (days to weeks). |
| Submit sitemap via Search Console API (`sitemaps.submit`) | Yes, with the owner's OAuth consent | "Connect with Google" verifies the site (Site Verification API), adds the property, submits the sitemap. |
| Index status per URL (URL Inspection API) | Yes, read-only | Shown per course. Quota: 2,000 queries/day and 600/minute per property. |
| "Request indexing" | Only in the Search Console UI | We deep-link to Inspect for that URL. There is no API for it. |
| Google Indexing API | No | Only for `JobPosting` and `BroadcastEvent` pages. Using it for courses breaks Google's terms. |
| Sitemap "ping" URL | No | Google retired it in 2023; it returns 404. Accurate `lastmod` is what Google reads now. |
| IndexNow | Yes, but not Google | Instant notice to Bing, Yandex and other participating engines on publish, edit and unpublish. |
| `Course` structured data | Yes | Google's Course Info rich result was retired in 2025; the Course list result is still documented, and AI answers read the data. We emit full `Course` JSON-LD from data the admin already entered. |
| Meta keywords | No effect | Google has ignored it since 2009. Not built. |

## Confirmed Decisions

Taken in the prototype; confirm in review.

1. The per-course controls live in a new **Search & sharing** card in course Settings, after General. No separate SEO page.
2. Empty fields fall back to the course title, description and cover. Admins who do nothing still get correct tags.
3. One **Show in search engines** switch instead of robots options. Off means noindex and out of the sitemap, while the link keeps working.
4. A **Search checklist** (6 computed checks) instead of a score out of 100.
5. **Write with AI** fills search title, description and slug, using the org's AI credits like other AI writing.
6. Slugs become editable and readable. The old slug 301-redirects to the new one, forever.
7. A new org settings page, **Search engines**, under Workspace after Domains. It holds Google Search Console, the academy's own search fields, the academy-wide index switch, IndexNow and llms.txt.
8. **Connect with Google** (OAuth) is the main path. Pasting a `google-site-verification` meta tag is the fallback for admins who won't connect.
9. A verified custom domain is the only canonical host. The subdomain 301-redirects to it.
10. Private courses never reach any SEO surface (see [Private courses stay out of discovery](../../AGENTS.md#private-courses-stay-out-of-discovery)).
11. Same fields for learning paths.
12. Dashboard, public API and MCP ship together.

## Product Goals

- A published public course is in its academy's sitemap within seconds of publishing, and IndexNow engines are notified.
- An admin with Search Console connected sees, per course, whether Google has indexed it.
- Every public page has one canonical URL on one host, and no academy host serves another academy's content.
- A course with no SEO fields filled in still produces a correct title, description, canonical, share card and structured data.
- An internal academy can keep everything out of search with one switch.

## Non-Goals (v1)

- Keywords field, per-page robots directives beyond the one switch, an SEO score.
- Submitting individual URLs to Google (no API exists).
- Rank tracking or keyword research. We show Search Console's own clicks, impressions and position only.
- Hreflang across translated courses (lesson translations exist; course-level locales do not yet).
- SEO fields on individual lessons. Public lessons inherit from the course.
- Bing Webmaster Tools OAuth. IndexNow covers Bing.

## Functional Requirements

### 1. Course: Search & sharing card

In `features/course/pages/settings.svelte`, a new `SettingsCard` after General, composed with `Field.*` per the form rules.

**Status line** (one line, top of the card), one of:

- `In your sitemap · added {date} · Google status unknown` + link "Connect Search Console to see it" (not connected). Without an inspection result we can't know whether Google already has the page, so we never say it doesn't.
- `On Google · indexed {date} · {impressions} impressions, {clicks} clicks in 28 days` (connected and indexed).
- `Found by Google, not indexed yet` / `Crawled, not indexed` (connected; links to Inspect).
- `Not published` — "We add it to your sitemap and notify search engines when you publish."
- `Hidden from search engines` — "Anyone with the link can still open it."

**Private course:** the card shows one alert, "Private courses never appear in search", and no fields. Turning off Private brings the fields back with their saved values.

**Preview:** tabs Google and Shared link. Google renders the snippet (favicon, academy name, breadcrumb URL, title `{search title} | {academy}`, description clamped at two lines, rich facts: price, self-paced, language). Shared link renders a 1200×630 card. Both update on `input`.

**Fields:**

| Field | Limit shown | Fallback | Notes |
| --- | --- | --- | --- |
| Search title | `n / 60` | course title | Academy name is appended on render, not stored. |
| Search description | `n / 160` | course description, trimmed at a word near 160 | |
| Course URL | — | current slug | Lowercase, `a-z0-9-`, unique. Changing it shows "The old link keeps working: it redirects here". |
| Share image | 1200 × 630 recommended | course cover, then the academy's generated image | Upload through the existing media pipeline. |
| Show in search engines | — | on | Off: `noindex`, removed from sitemap and llms.txt, IndexNow notified. |
| Canonical URL (Advanced) | — | the course's own URL | https only, `isAllowedHref`, must not point at another ClassroomIO tenant host. |

**Write with AI** fills search title (≤60), description (≤160) and a slug from the course title, description, landing-page goals and outline. It never overwrites a field without the user seeing the save bar. Costs AI credits like other AI writing; blocked with the existing out-of-credits message when the org has none.

**Search checklist**, computed client-side and by the API (same function in `packages/utils`):

1. Search title is 30–60 characters.
2. Description is 70–160 characters.
3. Readable URL (no run of 6+ digits).
4. Share image present (cover counts).
5. "What you'll learn" has at least one goal.
6. An instructor is shown on the landing page.

Each unmet item links to the field or landing-page section that fixes it. The header shows `{n} of 6 done`.

**Save** goes through the existing settings save bar. On success: snackbar "Saved. Search engines will see the change on their next visit." If IndexNow is on, the course URL is queued for IndexNow.

### 2. Publish moment

When a course goes from unpublished to published (settings switch, one-click publish, `publishCourseWhenReady`, API or MCP), the server:

1. Bumps the sitemap `lastmod` for the course (it is derived, see §8).
2. Queues an IndexNow ping (if enabled and the course is indexable).
3. If Search Console is connected, queues a sitemap resubmit and a first URL inspection 24 hours later.

The dashboard then shows a **"Your course is live"** dialog: what we did (sitemap, IndexNow, Search Console if connected) and, when Search Console is not connected, one line explaining Google finds it through the sitemap in days to weeks, with **Connect Search Console** as the primary button. Buttons follow the dialog hierarchy: See how it looks (secondary, left), Done (outline), Connect Search Console (primary). The dialog is not shown for private courses. "Don't show again" is stored per user.

Unpublishing or making a course private queues IndexNow for that URL and drops it from the sitemap.

### 3. Learning paths

Learning path settings get the same card (status line, preview, fields, switch, checklist without the instructor check). Learning paths already have a slug, `isPrivate` and `isPublished`, so the same rules apply.

### 4. Org Settings → Search engines

New page `features/settings/pages/search-engines.svelte`, linked in `settings-sidebar.svelte` under Workspace after Domains, with a New badge. Admins only. Uses `Page.SettingsActions` for the academy fields.

Sections:

1. **Google Search Console** (see §5).
2. **Your academy in search:** "Let search engines index my academy" switch; search title, description and share image for the academy home (fallback: landing-page heading, org description, generated image). Turning the switch off shows: "Your academy will drop out of Google. Pages already on Google disappear over the next few weeks as Google recrawls them. Course settings are kept and come back when you turn this on."
3. **Other search engines and AI:** "Notify Bing and IndexNow search engines instantly" (default on); "Let AI assistants read your public courses" publishes `/llms.txt` (default on).
4. **Files we publish for you:** rows for `sitemap.xml`, `robots.txt`, `llms.txt` with what each contains and a View link to the live file on the academy's canonical host.

### 5. Google Search Console connection

**Connect with Google** (primary): OAuth consent for `https://www.googleapis.com/auth/webmasters` (add property, submit sitemaps, read search data and URL inspection) and `https://www.googleapis.com/auth/siteverification.verify_only` (verify a new site), plus `openid` and `email` so the token response carries an ID token; we validate it and take `sub` and `email` from it. The consent URL always sends `access_type=offline` and `prompt=consent`: Google returns a refresh token only on a fresh consent, and a Reconnect after automated cleanup is not a first authorization, so without `prompt=consent` it would come back with no refresh token. A callback that still gets no refresh token fails the attempt with Reconnect. Then, in one background job with visible steps:

1. Get a verification token for the academy's canonical origin (`site.type` `SITE`, identifier the origin with a trailing `/`, method `META`).
2. Store the token; every page of the academy renders `<meta name="google-site-verification">`.
3. Verify through the Site Verification API.
4. Add the property (`sites.add`) and submit `https://{host}/sitemap.xml` (`sitemaps.submit`).

`POST …/connect` creates or replaces the org's row with a new `attempt_id` (status `connecting`) and binds that `attempt_id` into the signed `state`. Every write the callback or a step makes (refresh token, `google_sub`, verification token, `verified_at`, property, `sitemap_submitted_at`, status) is one conditional write in a transaction that checks the row still has that `attempt_id` and that `connected_by_user_id` still holds the admin role in the org. Each step re-checks the same before calling Google. If a check fails, the attempt stops and writes nothing (the callback may still revoke at Google, see Disconnect). Retrying a failed step keeps the `attempt_id`; starting Connect again replaces it, which stops the older attempt. Disconnect deletes the row, so a pending attempt can never recreate a connection or bring back the verification tag.

UI states: not connected (button plus one sentence on what we can do with access), connecting (steps), connected, error (which step failed, with retry; when Google access was removed, Reconnect instead of retry). Connected shows the property, the Google account, last sitemap read, 28-day clicks, impressions, courses on Google (`n of m`) and average position, then a table of public courses with their index state and an action: **Inspect ↗** (deep link to Search Console's URL inspection for that URL, where "Request indexing" lives), **Improve** (course settings, when crawled but not indexed), **Settings** (when hidden by the admin). The ⋯ menu has Resubmit sitemap and Disconnect.

**Meta tag fallback:** "Verify with a meta tag" shows the steps: add a URL-prefix property for the copied origin, paste the tag, click Verify in Search Console, submit the copied sitemap URL. We accept the pasted tag or bare token, extract the `content` value, and store only a token matching `^[A-Za-z0-9_-]{10,100}$`. Raw pasted HTML is never rendered. With a tag we can't show index status; the page says so.

**Custom domain change:** when an academy's custom domain is verified, a connected academy gets the new origin verified, added and its sitemap submitted, and the page shows "Your academy moved to {domain}. Old links redirect, so your Google rankings carry over." When the domain is removed, the subdomain property is used again.

**Disconnect** deletes the org's stored credentials and status rows, and keeps the verification meta tag only if the admin pasted it manually. Revoking at Google is shared state: it removes the scopes that Google account granted to the Google Cloud project and invalidates tokens issued to every OAuth client in that project, so every academy connected with that Google account loses access. The Search Console OAuth client must therefore live in its own Google Cloud project, separate from the project(s) behind Google sign-in (`GOOGLE_CLIENT_ID`, which already requests offline access) and the Drive picker (`PUBLIC_GOOGLE_PICKER_CLIENT_ID`), so a Disconnect never signs anyone out or breaks a Drive import. PR 2 adds its own env vars (`GOOGLE_SEARCH_CONSOLE_CLIENT_ID`, `GOOGLE_SEARCH_CONSOLE_CLIENT_SECRET`, not present today) and documents them in `.env.example` and `apps/docs/content/docs/self-hosted/configuration/integrations.mdx` in the same PR; without them the Connect button is hidden and the meta-tag path still works. So:

- Only an admin's explicit Disconnect causes a revoke at Google, either in the Disconnect itself or in a callback that finds the Disconnect landed mid-connect. Automated cleanup (a replaced or stopped attempt, the connecting admin losing the role or leaving) only deletes our copy of the token. Google keeps the grant listed in that Google account until someone removes it there.
- Revocation and credential storage are serialised per Google account: the callback exchanges the code, then takes a transaction advisory lock on the returned `google_sub` (`pg_advisory_xact_lock(hashtext(...))`, the pattern in `queries/tag/tag.ts`) and stores the refresh token and `google_sub` in that transaction. Disconnect takes the same lock, deletes this org's row, checks that no other row has that `google_sub`, and revokes before committing.
- A Disconnect can land after the admin approved consent but before the callback stored anything. The callback's conditional write then fails because the row is gone. The callback takes the `google_sub` lock and, if no row has that `google_sub`, this org has no row at all, and the connecting admin still holds the admin role in the org (so the row went away through an explicit Disconnect, not through role or membership cleanup or a newer Connect), revokes the token it just received. A replaced attempt, or one stopped because the admin lost the role or left, never revokes.
- An academy that exchanged its code just before another academy's revocation ends up storing a dead token. Each connect step and the daily sync use the stored token, so the first call fails (`invalid_grant`), the connection goes to `error` with "Google access was removed. Reconnect.", and nothing else breaks.
- When other connections share the account we only delete this org's copy, and the dialog says "This Google account is also connected to another academy, so it stays connected there" without naming academies the admin can't see.

Each connection stores the Google account's stable id (`google_sub`) to find them.

### 6. Index status

A daily job per connected org inspects each public, indexable course and learning path URL with the URL Inspection API (oldest `checkedAt` first, capped well below the 2,000/day property quota) and stores verdict, coverage state and last crawl time. Search analytics (clicks, impressions, position, 28 days) are fetched once a day per property with `searchanalytics.query`, by page. The course status line and org table read the stored rows only; no page load calls Google. If Google answers `invalid_grant`, the sync stops, the connection goes to `error` with "Google access was removed. Reconnect.", and stored index status stays visible with its date.

### 7. Public page tags

On every public page of an academy, built in `metaTags.server.ts` and the page loaders:

- `<title>` and description from the search fields with fallbacks (§1).
- `<link rel="canonical">` on the academy's canonical origin (verified custom domain, else `{siteName}.myclassroomio.com`), never `url.origin`. Canonical overrides from Advanced replace it on the course page only.
- `robots`: `index, follow, max-image-preview:large` when indexable; `noindex` when the course, path or academy is hidden from search, and on the pages listed in §10.
- Open Graph and X tags from the search fields and share image; `og:image:alt`; `og:locale` from the course language, else the org locale, else omitted; `twitter:site` from the org's X handle if set, else omitted (never `@classroomio`).
- `google-site-verification` meta when a token is stored.
- Public lesson pages: canonical to their own lesson URL (fixes the 302 canonical). They already emit a `Course` → lesson `BreadcrumbList`; keep it.
- The first item of a public-type course uses the course's search title, description and share image.

### 8. Structured data

- Public-type course item pages: the course's `Course` JSON-LD, alongside the existing `BreadcrumbList`.

- Course page `Course` JSON-LD adds `inLanguage`, `teaches` (landing-page goals), `coursePrerequisites` (requirements), `educationalCredentialAwarded` (when certificates are on), `instructor`, `offers` (price or Free, currency), `hasCourseInstance` (`courseMode: Online`, `courseWorkload` when known) and `aggregateRating` only from real student reviews, never from landing-page testimonials. Plus `BreadcrumbList`.
- Academy home: `Organization` and `WebSite`. Catalog: `ItemList` of public courses. Learning path: replace today's `Course` + `hasPart` JSON-LD with an `ItemList` of its courses.
- Everything is derived at render time. No JSON-LD is stored.

### 9. sitemap.xml (per academy)

`GET /sitemap.xml` on each academy host, generated from the database and cached (invalidated on publish, edit, privacy or slug change).

- Includes: home, `/courses`, each published, non-private, indexable course (`/course/{slug}`, except public-type courses with content, see below), public-type course items, each published, non-private, indexable learning path.
- Public-type courses (`type = PUBLIC`) with content: today `/course/{slug}` 302-redirects to the first item, so that URL is left out and their item URLs (`/course/{slug}/lesson/{itemSlug}`, lessons and exercises) are listed instead. Each of their item pages renders the course's `Course` JSON-LD, and the first item page uses the course's search title and description. Whether public-type courses should get a crawlable landing page instead is an open question.
- `lastmod` is the real last change of the page's content or SEO fields, not the request time.
- `image:image` with the share image for courses and paths.
- Never: private, unpublished, hidden-from-search, another org's content, enroll, auth or dashboard pages.
- When the academy switch is off, `/sitemap.xml` returns 404.
- Only rows with `status = 'ACTIVE'`. Deleting a course or path soft-deletes it and leaves `is_published` and `is_private` unchanged.
- Above 50,000 URLs, a sitemap index (not expected in v1; enforce the cap).

### 10. robots.txt (per academy and admin host)

Generated per host, replacing the static file.

Academy host, indexable:

```
User-agent: *
Allow: /
Disallow: /login
Disallow: /signup
Disallow: /forgot
Disallow: /onboarding
Disallow: /invite/
Disallow: /lms
Disallow: /org/
Disallow: /home
Disallow: /courses/
Disallow: /paths/
Disallow: /cohorts/
Disallow: /course/*/enroll
Disallow: /learning-paths/*/enroll
Disallow: /reset
Disallow: /logout
Disallow: /claim/
Disallow: /oauth
Disallow: /organizations
Disallow: /auth-failed
Disallow: /verify-email-error
Disallow: /student-home
Disallow: /join-academy
Disallow: /widgets
Disallow: /widget-preview
Disallow: /api/
Disallow: /proxy/
Sitemap: https://{canonical host}/sitemap.xml
```

`/courses/` (admin course pages) is disallowed while `/courses` (the catalog) stays open. `/verify` already sets its own `noindex`. Re-check the list against the route tree during implementation.

Academy host with the switch off, and the admin app host: the same rules without the `Sitemap:` line, and every page on those hosts gets `noindex` (meta tag and `X-Robots-Tag` header). We do not `Disallow: /`: a crawler blocked by robots.txt never fetches the page, never sees `noindex`, and pages Google already has can stay in results.

### 11. llms.txt (per academy)

`GET /llms.txt` when the academy is indexable and the setting is on: academy name, one-line description, then Markdown lists of public courses and learning paths with URL and search description. Same inclusion rules as the sitemap. 404 otherwise.

### 12. IndexNow

- One key per academy host, generated on first use, served at `https://{host}/{key}.txt` (the file contains only the key).
- On publish, unpublish, edit of indexable fields, slug change (old and new URL), privacy change or hide/show, queue the affected URLs. A worker batches per host and POSTs to `https://api.indexnow.org/indexnow` with `host`, `key` and `urlList`.
- Treat `200` and `202` as sent; log `403` and `422` with the host and stop retrying until the key file is reachable.
- Off when the academy switch or the IndexNow setting is off.

### 13. Slug changes and redirects

- Slug edits are validated (`^[a-z0-9]+(?:-[a-z0-9]+)*$`, 3–100 chars, unique across courses as today).
- The old slug is stored in a redirect table. `/course/{old}` and everything under it 301-redirect to the new slug. A slug that is in the redirect table cannot be taken by another course of another org; it can be reclaimed by the same course.
- Learning paths get the same.
- The "Generate new link" button in course settings is replaced by the editable field. Every slug change, including through `PUT /course/:courseId`, the public API and MCP, records a redirect.

### 14. One host per academy

- The public course loaders resolve the academy from the host first, then require the course's `organization_id` to match (public learning-path lookups are already org-scoped). On a mismatch, a public course 301-redirects to the same path on its own academy's canonical host; anything else is a 404. Same rule in the API's public slug lookups when an org context is present.
- When an academy has a verified custom domain, anonymous requests (no session cookie on that host) to its `*.myclassroomio.com` host 301-redirect to the same path on the custom domain (in `hooks.server.ts`, before rendering). `/api/auth/login-link` and signed-in sessions are left alone: dashboard handoffs (View as student, org switcher) deliberately sign users in on the subdomain to keep login tokens off customer-controlled domains (`getOrgHandoffOrigin`, and the custom domain help article). Crawlers are always anonymous, so Google only ever sees the custom domain, and canonical points there either way.
- `getCourseBaseUrl` (widget payload) uses the verified flag like `getDashboardBaseUrl`.

## Technical Design

### Data model

One migration.

`course.seo` (jsonb, default `{}`), `learning_path.seo` (jsonb, default `{}`):

```ts
type TSeoSettings = {
  title?: string;        // ≤ 70 stored, 60 recommended
  description?: string;  // ≤ 300 stored, 160 recommended
  imageUrl?: string;     // media pipeline URL
  indexable?: boolean;   // default true
  canonicalUrl?: string; // course only, https
};
```

`organization.seo` (jsonb, default `{}`):

```ts
type TOrgSeoSettings = {
  title?: string;
  description?: string;
  imageUrl?: string;
  indexable?: boolean;           // default true
  indexNowEnabled?: boolean;     // default true
  llmsTxtEnabled?: boolean;      // default true
  googleVerificationToken?: string;
  indexNowKey?: string;
  xHandle?: string;
};
```

New tables:

- `slug_redirect` — `id`, `organization_id`, `entity_type` (`course` | `learning_path`), `entity_id`, `old_slug`, `created_at`; unique (`entity_type`, `old_slug`).
- `search_console_connection` — `organization_id` (unique), `attempt_id` (new on each Connect; every connect write checks it, see §5), `connected_by_user_id` (the ClassroomIO admin who connected it, used to delete the connection, without revoking at Google, when that user loses the admin role or leaves the organization, and checked by every connect write), `google_sub`, `google_email`, `refresh_token_encrypted`, `property_url`, `status` (`connecting` | `connected` | `error`), `error_step`, `verified_at`, `sitemap_submitted_at`, `last_synced_at`, timestamps.
- `search_index_status` — `organization_id`, `entity_type`, `entity_id`, `url`, `verdict`, `coverage_state`, `last_crawl_time`, `clicks_28d`, `impressions_28d`, `position_28d`, `checked_at`; unique (`entity_type`, `entity_id`).

Sitemap `lastmod` for a course is the newest of `course.updated_at` and the `updated_at` of its sections, lessons, exercises and activities. Every write to the outline (create, update, delete, reorder, move) also bumps `course.updated_at`, because a plain max misses deletes and reorders (see `queries/course/content-timestamp.ts`). Lesson, exercise and block services already call `touchCourseUpdatedAt`; `createCourseSection`, `updateCourseSectionService`, `deleteCourseSectionService`, `reorderCourseSections` and `reorderCourseContent` don't yet. A path's `lastmod` is the newest of `learning_path.updated_at` and its courses' `lastmod`; adding, removing or reordering path courses bumps `learning_path.updated_at`. All these tables already have `updated_at`; no new column.

Course language: if no course-level language exists when this ships, use the org locale and note it in Open Questions.

### Validation (`packages/utils/src/validation/`)

`ZSeoSettings`, `ZOrgSeoSettings` and an editable-slug schema (`ZEditableSlug`, 3–100 characters) built on the existing `SLUG_REGEX` in `validation/shared/slug.ts` (not the existing `ZSlug`, which is the 1–80 character lesson/exercise slug), shared by `ZCourseUpdate`, the learning path update schema, `ZUpdateOrganization`, and the public-API schemas (`ZPublicApiUpdateCourseSettings` and the learning path / organization equivalents). `getSearchChecklist(input)` lives in `packages/utils` so the dashboard, API and MCP report the same checklist.

### Query layer (`packages/db/src/queries/`)

- `seo/sitemap.ts`: `listSitemapEntries(orgId)` — one query per entity type, `status = 'ACTIVE' AND is_published AND NOT is_private AND coalesce((seo->>'indexable')::boolean, true)`.
- `seo/slug-redirect.ts`: `findRedirect`, `recordSlugChange` (takes `DbOrTxClient`).
- `seo/search-console.ts`: connection CRUD, `upsertIndexStatus`, `listIndexStatus(orgId)`, `listUrlsDueForInspection(orgId, limit)`.
- Course slug lookups (`getCourseLandingPage`, `getPublicCourseTreeService`, `getPublicCourseItemService`) gain an `organizationId` filter. Public learning-path lookups are already org-scoped.

### Services (`apps/api/src/services/seo/`)

- `seo-settings.ts`: update course/path/org SEO fields; slug change and redirect in one transaction; enqueue IndexNow after commit.
- `sitemap.ts`, `robots.ts`, `llms.ts`: build the documents for an org and host.
- `search-console.ts`: OAuth start/callback, connect job steps, disconnect, resubmit, sync.
- `indexnow.ts`: queue and send.
- Google calls go through one client module with the org's refresh token; tokens are encrypted with AES-256-GCM keyed from `PRIVATE_SERVER_KEY`, generalising the webhook secret helper (`packages/core/src/services/webhook/secret.ts`), and never logged or returned.

### Routes

Dashboard-internal API (session):

- Course and learning path SEO fields ride on the existing update routes (`PUT /course/:courseId`, learning path update).
- `GET|PUT /organization/seo` — org search settings (admin).
- `POST /organization/seo/search-console/connect` → returns Google consent URL after creating or replacing the org's row with a new `attempt_id`, with a signed, single-use `state` bound to org, user and `attempt_id`.
- `GET /organization/seo/search-console/callback` — exchanges the code, starts the connect job.
- `GET /organization/seo/search-console` — connection, stats, per-course index status.
- `POST /organization/seo/search-console/resubmit`, `DELETE /organization/seo/search-console`.
- `POST /course/:courseId/seo/suggest` — Write with AI (AI credits).

Public academy files (dashboard SvelteKit routes, resolved by host, added to `PUBLIC_ROUTES`): `/sitemap.xml`, `/robots.txt`, `/llms.txt`, `/[indexNowKey].txt`. They call API endpoints with the server API key: `GET /org-site/seo/:siteName/{sitemap|robots|llms}`.

### Public API and MCP (same PR as each dashboard capability)

| Dashboard action | Public API | MCP |
| --- | --- | --- |
| Read/update course SEO fields, slug | `seo` and `slug` on `GET/PATCH /public-api/v1/courses/:courseId/settings` | `get_course_settings` / `update_course_settings` gain `seo`, `slug` |
| Course search checklist and index status | `searchChecklist`, `searchStatus` on course settings response | same tools |
| Learning path SEO fields | `seo` on learning path get/update | `get_learning_path` / `update_learning_path` |
| Org search settings | `GET/PATCH /public-api/v1/organization/seo` | `get_organization_seo` / `update_organization_seo` |
| Search Console status and course index list (read-only) | `GET /public-api/v1/organization/seo/search-console` | `get_search_console_status` |
| Resubmit sitemap | `POST /public-api/v1/organization/seo/search-console/resubmit` | `resubmit_sitemap` |
| Disconnect Search Console | `DELETE /public-api/v1/organization/seo/search-console` | `disconnect_search_console` |
| Write with AI | `POST /public-api/v1/courses/:courseId/seo/suggest` (returns suggestions, does not save) | `suggest_course_seo` |

Connecting Google stays dashboard-only: it is an interactive OAuth consent by a person signing in to Google, which an API key cannot give. Disconnecting needs no consent, so it has an endpoint and tool. Record this exception in the PR and the API docs. The meta-tag fallback token is settable through the org SEO endpoint and tool.

Add the `v1-mcp-usage.ts` mappings, OpenAPI docs, `apps/docs/content/docs/api/` pages, MCP docs and tests for all three surfaces. `course.published` webhook payloads gain the course's canonical URL.

### Jobs (`apps/jobs` / BullMQ workers)

- `seo.indexnow` — batched per host, 1-minute debounce.
- `seo.search-console.connect` — the connect steps, retryable per step.
- `seo.search-console.sync` — daily per connected org: search analytics, then URL inspection for due URLs within quota.
- `seo.search-console.resubmit` — on publish and slug change (debounced per org, at most hourly).

### Dashboard

- `features/course/components/settings/search-sharing-card.svelte`, preview components (`search-result-preview.svelte`, `share-card-preview.svelte`) reused by learning paths and the org page.
- `features/seo/api/seo.svelte.ts`, `features/seo/utils/types.ts` (types inferred from the RPC client).
- `features/settings/pages/search-engines.svelte` and its sidebar entry.
- Publish dialog in `features/course/components/publish-live-dialog.svelte`, opened from every publish path in the dashboard.
- All copy in `en.json`, translated.

### Security

- Trust boundaries: Google OAuth tokens (encrypted at rest, admin-only routes, `state` bound to org, user and `attempt_id` and single-use, connect writes conditional on the current `attempt_id` and the connecting admin's role so a pending attempt can't recreate a deleted connection; when the connecting admin loses the admin role or leaves the organization, delete this org's credentials and status rows without revoking at Google; only an explicit Disconnect revokes, under a per-`google_sub` advisory lock shared with credential storage, and only if no other connection has that `google_sub`; a callback whose attempt was removed by an explicit Disconnect revokes the token it just received, under the same lock and the same check), user-controlled URLs (canonical, image) through `isAllowedHref` and https-only, the pasted verification tag (token extracted and pattern-checked, never rendered as HTML), host-based org resolution for the public files.
- Tenant isolation is the core of §14: tests that org A's host never renders org B's course (public: 301 to org B's canonical host; otherwise 404) and that it is absent from org A's sitemap and llms.txt.
- Private courses: tests that a private course is absent from sitemap, llms.txt, JSON-LD lists, IndexNow pings and the Search Console course table, and that the SEO card shows the private notice.
- Google OAuth app verification: `webmasters` is a sensitive scope class to confirm in the Cloud Console. Unverified apps are capped at 100 users, so Google's verification must be done before launch.

## Implementation Order

Ship as three PRs, each with its own migration and parity.

1. **Foundations** (no Google account needed): §7 tags and canonicals, §8 structured data, §9 sitemap, §10 robots, §13 slug redirects, §14 host and tenant fixes, §1 card (without status line), §3 learning paths, §4 page (academy fields and switch), §12 IndexNow, §11 llms.txt, API and MCP for all of it.
2. **Search Console**: §5, §6, status line in §1, §2 dialog, API and MCP read-only status, resubmit and disconnect.
3. **Write with AI** and checklist polish.

## Acceptance Criteria

- A course published with no SEO fields renders title, description, canonical on the academy's canonical host, OG/X tags with the cover image, and `Course` JSON-LD; it appears in `/sitemap.xml` with its `lastmod`.
- Filling search title and description changes the page tags and both previews; empty fields fall back.
- Changing a slug 301-redirects old URLs (course page and lessons), updates the sitemap and pings IndexNow for both URLs.
- Turning off Show in search engines adds `noindex`, removes the course from the sitemap and llms.txt; the link still works.
- A private course never appears in the sitemap, llms.txt, catalog JSON-LD, IndexNow or the Search Console table, and its card shows the private notice.
- Org A's host never renders org B's course: a public course of org B 301-redirects to the same path on org B's canonical host, and a non-public one returns 404.
- With a verified custom domain, the subdomain 301-redirects path-for-path and canonical uses the custom domain.
- robots.txt differs per academy and lists the sitemap. On the admin host and on academies with the switch off it has no `Sitemap:` line, crawling stays allowed, and every page carries `noindex`.
- Connect with Google verifies the site, adds the property and submits the sitemap; a failed step is reported with retry; disconnect deletes this org's credentials and status rows, and revokes the Google grant only when no other academy's connection uses the same Google account (`google_sub`). Removing the connecting admin's admin role, or removing them from the organization, deletes the org's connection the same way but never revokes at Google. An academy whose stored token was revoked by another academy's disconnect shows "Google access was removed. Reconnect." on its next sync. A disconnect or loss of the admin role while a connect is running leaves no connection row, refresh token or OAuth-created verification tag; a manually pasted tag stays. A Disconnect that lands between consent and the callback still revokes an unshared grant.
- Index status and 28-day stats appear per course after the daily sync; no page load calls Google.
- Every dashboard field is readable and writable through `/public-api/v1` and MCP, with tests.

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Google OAuth verification delays launch | Ship PR 1 first; start verification when PR 2 begins; meta-tag fallback works without it. |
| 301 from subdomain to custom domain breaks sign-in handoffs | Redirect anonymous requests only and exempt `/api/auth/login-link` (§14). Test View as student, the org switcher, login and invite flows on an academy with a custom domain. |
| Tenant-isolation fix breaks links that worked by accident | Public courses 301 to their own academy's host instead of 404 (§14); log mismatches to see how often it happens. |
| URL Inspection quota on large academies | Rotate oldest-first, cap per day well below 2,000 per property. |
| IndexNow 403 when the key file is unreachable (custom domain proxy) | Check the key file before the first ping; surface "IndexNow not reachable" on the page. |
| AI-written descriptions overclaim | Prompt uses only course data; result is shown, not saved, until the admin saves. |

## Open Questions

1. Is there a course-level language field, or do we use the org locale for `inLanguage` and `og:locale`?
2. For academies on `*.myclassroomio.com`, can ClassroomIO submit their sitemaps from a ClassroomIO-owned `sc-domain:myclassroomio.com` property, so every academy is submitted without the admin connecting? Google allows a sitemap for a subdomain under a domain property; check whether we want ClassroomIO's account to hold that data.
3. Should Write with AI cost credits, or be free like other one-line suggestions?
4. Does the X handle belong on this page or in Branding?
5. Should public-type courses get a crawlable landing page at `/course/{slug}` instead of redirecting to their first item?
6. Do we show the publish dialog on API/MCP publishes (as an in-app notice the next time the admin opens the course)?
7. Should dashboard handoffs move to the custom domain eventually, so signed-in users also land there? Today they target the subdomain on purpose (token safety); this PRD keeps that and redirects only anonymous visitors.

## Docs to update when this ships

- `.env.example` and `apps/docs/content/docs/self-hosted/configuration/integrations.mdx` (Search Console OAuth client env vars, separate Google Cloud project; PR 2).
- `apps/help/content/help/publish-and-brand/custom-domain.mdx` (subdomain redirect for anonymous visitors).
- `apps/help/content/help/publish-and-brand/academy-sharing-and-branding.mdx` (lesson links now canonical to themselves).
- `apps/docs/content/docs/contributing/org-site-opengraph-and-favicon.mdx` (canonical and `og:url` no longer come from the request URL).
- `apps/website/src/routes/public-courses/+page.svelte` claims "SEO-friendly pages"; accurate for basic tags today, but should name the sitemap and Search Console once PR 1 and PR 2 ship.

## Sources

- [Search Console API: sitemaps.submit](https://developers.google.com/webmaster-tools/v1/sitemaps/submit)
- [Search Console API: authorizing requests (scopes)](https://developers.google.com/webmaster-tools/v1/how-tos/authorizing)
- [Site Verification API: getting started](https://developers.google.com/site-verification/v1/getting_started)
- [Site Verification API: webResource.getToken](https://developers.google.com/site-verification/v1/webResource/getToken)
- [Block Search indexing with noindex (robots.txt must allow crawling)](https://developers.google.com/search/docs/crawling-indexing/block-indexing)
- [RFC 7009: revoking a token invalidates its grant](https://www.rfc-editor.org/rfc/rfc7009)
- [Google OpenID Connect (`openid` and `email` scopes, ID token validation)](https://developers.google.com/identity/openid-connect/openid-connect)
- [Google OAuth 2.0 for web server apps (`access_type=offline`, `prompt=consent`, revoking tokens)](https://developers.google.com/identity/protocols/oauth2/web-server)
- [Search Console API usage limits](https://developers.google.com/webmaster-tools/limits)
- [Indexing API: supported content](https://developers.google.com/search/apis/indexing-api/v3/using-api)
- [Sitemaps ping endpoint deprecation (2023)](https://developers.google.com/search/blog/2023/06/sitemaps-lastmod-ping)
- [Simplifying search results (Course Info retired, 2025)](https://developers.google.com/search/blog/2025/06/simplifying-search-results)
- [Course list structured data](https://developers.google.com/search/docs/appearance/structured-data/course)
- [Google does not use the keywords meta tag](https://developers.google.com/search/blog/2009/09/google-does-not-use-keywords-meta-tag)
- [IndexNow documentation](https://www.indexnow.org/documentation) and [participating engines](https://www.indexnow.org/searchengines)
- [Google OAuth sensitive scope verification](https://developers.google.com/identity/protocols/oauth2/production-readiness/sensitive-scope-verification)
