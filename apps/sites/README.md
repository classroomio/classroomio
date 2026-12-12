# @cio/sites

SvelteKit app that renders an organization's published Site Builder site. It is the public face of an org: the dashboard
keeps the learning platform (login, courses, admin) and `apps/sites` serves everything an org publishes through the editor.

For each request it resolves the host to an organization, asks the API for the published page (`GET /org-site/site/page`),
and renders it with the same renderer the editor uses (`@cio/ui`). It never touches the database.

## Run it

```bash
cp apps/sites/.env.example apps/sites/.env   # PRIVATE_SERVER_URL and PRIVATE_SERVER_KEY must match apps/api
pnpm sites:dev                               # http://localhost:5183
```

On localhost, pick the org with `?org=<siteName>` (remembered in a cookie), the same as the dashboard. The
signed-in header state and form submissions call `/proxy/*`, which the dashboard (or the tenant router) forwards to the
API. In development this dev server forwards `/proxy/*` and the platform's `/images/*` to `SITES_DEV_DASHBOARD_ORIGIN`, so run the dashboard too and
browse the site on this port. Set `SITES_ORIGIN=http://localhost:5183` in `apps/dashboard/.env` as well when you want the
dashboard to hand org-site paths to this app.

| Variable | Purpose |
| --- | --- |
| `PRIVATE_SERVER_URL`, `PRIVATE_SERVER_KEY` | API origin and the shared server key used for org lookups |
| `PUBLIC_IS_SELFHOSTED` | One org on one domain: the first organization answers every host |
| `PRIVATE_APP_HOST`, `PRIVATE_APP_SUBDOMAINS`, `FIRST_PARTY_ORG_SITE_HOSTS` | Tenant subdomain and custom-domain resolution, as in the dashboard |
| `SITES_PREVIEW_ORIGINS` | Dashboard origins allowed to frame and control `/_site-preview` |
| `SITES_DEV_DASHBOARD_ORIGIN` | Local development only: the dashboard dev server that `/proxy/*` and `/images/*` are forwarded to. Leave it unset to turn the forwarding off |
| `HOST_HEADER`, `PROTOCOL_HEADER` | Set to `x-forwarded-host` and `x-forwarded-proto` behind a proxy |
| `ALLOWED_EXTERNAL_DOMAINS`, `CSP_*_DOMAINS` | Extra Content-Security-Policy domains, same meaning as the dashboard (`connect-src` is not extended). The booking and embed hosts the site blocks need (Cal.com, Calendly, LinkedIn, Tally, Typeform, Loom, Wistia, Spotify) are always allowed in `frame-src` |

## Routing

Org hosts are routed by the tenant router (`apps/tenant-router`, `SITES_UPSTREAM_HOST`) or, where the dashboard is the public
entry (customer domains, self-hosted, local development), by the dashboard (`SITES_ORIGIN`). Both use the rules in
`packages/utils/src/functions/site-routing.ts`:

- `/_site/*` (this app's assets), `/_site-preview/*`, `/_site-embed/*`, `/sitemap.xml` and `/robots.txt` always come here.
- Any other path comes here when its first segment is not in `SITE_RESERVED_SLUGS`.
- `/` comes here for every visitor. A signed-in student of an org with a student home is redirected there (the same destination the dashboard's root route uses), and any other signed-in visitor gets the published home page with `private, no-store`.
- `/courses` and `/course/:slug` (exactly, no deeper path) come here and render the CATALOG and COURSE_TEMPLATE system pages. `/course/:slug/enroll`, `/course/:slug/lesson/*` and every other path under `/course/` stay on the dashboard.

Neither router knows whether an org has a published site. When it has none, this app answers `404` with
`x-cio-site-fallback: 1` and the router retries the same request on the dashboard. A real "page not found" inside a
published site is a `404` without that header, rendered with the site's own not-found page.

## Course catalogue and course pages

- `/courses` is the published CATALOG page. Its Course catalogue block filters the org's public courses from the query string (`q`, `type`, `pricing`, `tag`, `page`; the dashboard's `search`, `types` and `tags` names still work).
- `/course/:slug` is the published COURSE_TEMPLATE page filled with one course from `GET /org-site/site/course`. The payload is the public projection of the course, and a course of another org answers the site's not-found page. A PUBLIC course redirects to its first lesson, as the dashboard does.
- Both fall back to the dashboard (`x-cio-site-fallback`) when the org has no published site, so the dashboard keeps serving them for those orgs.
- Enroll and pricing buttons link to `/course/:slug/enroll` on the same host. After hydration the browser asks `GET /proxy/org-site/site/course-enrollment` and switches the button to Continue learning for a learner who belongs to the course, so the HTML stays cacheable.
- The catalogue and course pages report `landing_view` and `course_page_view` to `/proxy/dash/track`, minting the `cio_aid` cookie when it is missing.
- The draft preview takes `?course=<slug>` to fill the template with a course.

## What a request does

- Resolves the org from the host (`src/lib/server/org-host.ts`), then the page from the path (`site-request.ts`).
- Follows the site's redirect rules (301 or 302) before rendering.
- Renders a published post when an unknown path is exactly one segment below the site's posts page (`chrome.posts.homePath`, `blog` by default), with Article and breadcrumb JSON-LD. Posts are not part of the published snapshot: edits go live without a site publish (after a short cache), and a scheduled post appears when its time passes. Any other unknown path gets the NOT_FOUND page with a 404 status.
- Pages marked `learners` render for enrolled learners only; others see the not-found response. The signed-in header state
  is resolved in the browser from `/proxy/api/auth/get-session`, so cached HTML is identical for every visitor.
- Public pages send `public, s-maxage=60, stale-while-revalidate=600`. Anything that depends on the visitor, previews and
  fallback responses send `private, no-store`.
- `/sitemap.xml` and `/robots.txt` are generated per host from the published pages and posts.
- Forms post to `/proxy/org-site/forms/:pageId/:blockId` on the same host, which the router sends to the API.

## Fonts and cookie consent

- **Fonts.** The theme scope emits a Google Fonts stylesheet (with preconnects) for the curated heading, body and mono
  families the theme resolves to, so a custom theme's fonts load instead of falling back to the system serif or sans. The
  app's CSP always allows `fonts.googleapis.com` and `fonts.gstatic.com` for this. Hotlinking Google Fonts is a privacy
  trade-off for UK and EU academies; self-hosting the curated list is the open alternative in the PRD.
- **Cookie banner.** It never renders on the server. The page HTML stays identical for every visitor, so the CDN can cache
  it. The banner mounts in the browser, reads the `cio_site_consent` cookie, and stays hidden for visitors who already
  chose. Accept and reject set that cookie for a year; customise does not.

## HTML blocks

An HTML block holds author-written markup and scripts, so it is never inlined into the page. The page renders an
`<iframe src="/_site-embed/:blockId?path=…">`, and that endpoint answers with
`Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups`. Without `allow-same-origin` the block runs in
an opaque origin: it cannot read this site's cookies or call its endpoints as the viewer. The Layer 3 API has no separate
embed endpoint, so this app serves it from the page document it already fetched. Drafts use
`/_site-embed/:blockId?pageId=…&token=…` with the preview token.

## Draft preview and the editor bridge

The editor canvas iframes `/_site-preview/:pageId?token=…`. The preview is the only route that can be framed
(`frame-ancestors` lists `SITES_PREVIEW_ORIGINS`) and the only one that loads the `postMessage` bridge. It is
`noindex`, `no-referrer` and `no-store`. A post draft previews at `/_site-preview/post/:postId?token=…`, without the bridge. The message contract and trust rules are in
[`packages/utils/src/validation/site/PREVIEW_BRIDGE.md`](../../packages/utils/src/validation/site/PREVIEW_BRIDGE.md).
In the preview the author can also double-click a heading title or rich-text body to edit it in place; the edited
text goes back to the editor as an `inline:commit` message.

## Checks

```bash
pnpm --filter @cio/sites check
pnpm --filter @cio/sites test
pnpm --filter @cio/sites build
```

## Docker

`docker/Dockerfile.sites` builds the app and listens on port 3083. Both compose files run it as the `sites` service and
point the dashboard at it with `SITES_ORIGIN=http://sites:3083`.
