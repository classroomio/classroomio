# @cio/tenant-router

Cloudflare Worker that fronts every browser-facing ClassroomIO host:

- `*.myclassroomio.com/*` — free-tier tenant sites
- `myclassroomio.com/*` — apex (301 → `classroomio.com`)
- `app.classroomio.com/*` — admin dashboard
- `embed.classroomio.com/*` — public embed widget scripts (R2 `assets` bucket, path-for-path)
- `mcp.classroomio.com/*` — remote MCP endpoint (`/` is served by the API's `/mcp`, and `/mcp` still works) and its OAuth discovery documents
- `*.<SCORM_CONTENT_DOMAIN>/*` — SCORM/activity package content (R2 `scorm` bucket, token-checked, edge-cached)
- BYOD customer domains via Approximated (their proxy forwards to `cio-api.onrender.com` directly, not through this Worker)

The Worker forwards each request to one of two Render services based on path:

| Host / path                  | Upstream                                                                       |
| ---------------------------- | ------------------------------------------------------------------------------ |
| `embed.*`                    | R2 `assets` bucket — `/{widget}` maps to internal keys (`src/embed-assets.ts`) |
| `mcp.*`                      | API service — `/mcp` and `/.well-known/*` only, any other path is a 404       |
| `/.well-known/*` on `ADMIN_HOST` | API service — OAuth and OpenID discovery metadata                        |
| `*.<SCORM_CONTENT_DOMAIN>` + `/activity/content/*` | R2 `scorm` bucket — per-version content token, edge-cached (`src/activity-content.ts`) |
| `*.<SCORM_CONTENT_DOMAIN>` + `/activity/player*`, `/activity/scorm/runtime/*` | API service (path preserved, `X-Forwarded-Host` set) |
| org-site paths on an org host | `apps/sites` service when `SITES_UPSTREAM_HOST` is set, retried on the dashboard when it answers 404 with `x-cio-site-fallback` |
| `/proxy/*`                   | API service (`/proxy` prefix stripped, rest forwarded as-is)                   |
| anything else                | Dashboard service                                                              |

### Published org sites

Published org sites are rendered by `apps/sites`. On an org host (every host except `ADMIN_HOST`), the Worker sends a GET or HEAD request to `apps/sites` first when:

- the path starts with `/_site/`, `/_site-preview/` or `/_site-embed/`, or is `/sitemap.xml` or `/robots.txt`, or
- the first path segment is not reserved by the platform (`SITE_RESERVED_SLUGS` in `packages/utils`), or
- the path is `/` and the visitor has no platform session cookie. A signed-in visitor's home page stays on the dashboard so the student redirect keeps working.

`/courses` and `/course/:slug` (exactly) go to `apps/sites` first, like custom pages; deeper paths such as `/course/:slug/enroll` stay on the dashboard. The Worker cannot cheaply tell whether an org has a published site, so `apps/sites` answers `404` with `x-cio-site-fallback: 1` when it has none, and the Worker retries the same request against the dashboard. Sites-only prefixes never fall back. The routing rules live in `packages/utils/src/functions/site-routing.ts` and the Worker decisions in `src/sites-routing.ts`.

The `/proxy` prefix is the same-origin escape hatch the dashboard's
browser code uses so its auth cookies stay host-only while still reaching
the API. Example: a browser request to
`https://app.classroomio.com/proxy/api/auth/sign-in/email` becomes
`/api/auth/sign-in/email` on the API service (where Better Auth lives).

It preserves the original host as `X-Forwarded-Host` so:

- The dashboard's SvelteKit adapter-node reads it via `HOST_HEADER=x-forwarded-host` and `event.url.host` becomes the tenant/admin/BYOD host.
- Better Auth on the API emits session cookies without a `Domain` attribute (see `packages/db/src/auth.ts` — `crossSubDomainCookies: { enabled: false }`), so the browser scopes each session to the exact host it called. Tenants on `acme.myclassroomio.com`, the admin app on `app.classroomio.com`, and BYOD `learn.acme.com` each get host-only sessions.

## Deploy

```bash
pnpm --filter @cio/tenant-router run deploy
```

`SCORM_CONTENT_DOMAIN` and the `*.<domain>/*` route live in `wrangler.toml`; change both together to use another domain. Use a domain one label below its zone (`{orgKey}.example.com`): Universal SSL covers only one wildcard level.

The deploy command binds `SCORM_BUCKET` to `OBJECT_STORAGE_BUCKET_SCORM`, defaulting
to `scorm`. Set it to the same value as the API and jobs services:

```bash
OBJECT_STORAGE_BUCKET_SCORM=custom-scorm pnpm --filter @cio/tenant-router run deploy
```

The command generates a temporary Wrangler config and removes it afterward. Use
this command for deployments so the content host reads the configured bucket.

The content route must be deployed by hand with this command before the
cloud SCORM beta: until the `*.<SCORM_CONTENT_DOMAIN>` route is live, package
files have no edge origin.

Live tail:

```bash
pnpm --filter @cio/tenant-router tail
```

## Activity content (`src/activity-content.ts`)

`GET`/`HEAD /activity/content/{contentToken}/{path}` on a content subdomain
(`{orgKey}.<SCORM_CONTENT_DOMAIN>`) reads `{p}/{path}` from the private
`scorm` bucket, where `p` is the storage prefix inside the verified content
token. The token is checked before any cache read. Behavior mirrors the API
content route (self-hosted origin) except the edge cache:

- Missing, forged or expired tokens get 401; a token naming another
  organization gets 403. Tokens are accepted in their mint week and the next.
- Paths are normalized (backslash, Unicode NFC, `..`, absolute and drive
  paths rejected with 400) and never escape `p`.
- On an exact-key miss, `{p}/index.json` (then `{p}.index.json`) resolves a
  case-insensitive match for packages built on Windows with wrong-case
  references. The processor writes the index as a JSON array of
  prefix-relative paths.
- `Range` returns 206; unsatisfiable ranges return 416 with
  `Content-Range: bytes */{size}`.
- Full 200 responses are stored in `caches.default` keyed by storage path
  plus a hash of the allowed ancestors (never the token), so repeat launches
  in a week share edge entries while different ancestors never do. Range
  responses are never cached. Files over 512 MB bypass the cache.
- Responses carry `Cache-Control: public, max-age=604800, immutable`,
  `Accept-Ranges: bytes`, stored-or-extension content types,
  `Content-Security-Policy: frame-ancestors 'self' {ancestors}`,
  `Cross-Origin-Opener-Policy: unsafe-none`,
  `Referrer-Policy: strict-origin`, `X-Content-Type-Options: nosniff` and
  `Cross-Origin-Resource-Policy: cross-origin`.
  No `X-Frame-Options` is set.
- `/activity/content/*` off the content host is 404, and any other path on
  the content host is 404 except `/activity/player*` and
  `/activity/scorm/runtime/*`, which forward to the API upstream with the
  path preserved.

Verify after deploy (spike Q9 / acceptance criterion 27):

```bash
dig +short anything.<SCORM_CONTENT_DOMAIN>
curl -sS -o /dev/null -w '%{http_code}\n' https://<orgKey>.<SCORM_CONTENT_DOMAIN>/activity/content/<token>/index.json
curl -sSI https://<orgKey>.<SCORM_CONTENT_DOMAIN>/activity/content/<token>/sco.html | grep -i cf-cache-status
```

The second request for the same immutable file must return
`cf-cache-status: HIT`.

## Env vars (wrangler.toml `[vars]`)

| Var                       | Value                                                                           |
| ------------------------- | ------------------------------------------------------------------------------- |
| `DASHBOARD_UPSTREAM_HOST` | `.onrender.com` host of the dashboard service (no scheme)                       |
| `API_UPSTREAM_HOST`       | `.onrender.com` host of the API service                                         |
| `APEX_REDIRECT_TARGET`    | URL to redirect `myclassroomio.com` apex to (default `https://classroomio.com`) |
| `EMBED_HOST`              | Hostname for public embed widgets (default `embed.classroomio.com`)             |
| `ADMIN_HOST`              | Admin dashboard hostname that serves OAuth discovery documents                  |
| `MCP_HOST`                | Hostname that fronts the remote MCP endpoint (default `mcp.classroomio.com`)    |
| `API_URL`                 | API origin injected into embed scripts as `window.CIO.apiBaseUrl`               |
| `SCORM_CONTENT_DOMAIN`    | Content domain the API and dashboard also read from `SCORM_CONTENT_DOMAIN`     |
| `SITES_UPSTREAM_HOST`     | `.onrender.com` host of the sites service. Optional: unset keeps org hosts on the dashboard |

Update the values in `wrangler.toml` after looking them up in the Render dashboard.

## Cloudflare DNS expected setup

`myclassroomio.com` zone:

- `*` CNAME → any valid target, **Proxied**
- `@` CNAME → any valid target, **Proxied** (Worker serves the 301)

`classroomio.com` zone:

- `app` CNAME → **Proxied** so the route binds
- `embed` CNAME → **Proxied** (serves `embeds/*` from R2 via Worker)
- `api` CNAME → **DNS only** (server-to-server callers and webhooks bypass the Worker)

The SCORM content zone (the zone that contains `SCORM_CONTENT_DOMAIN`):

- `*` CNAME → any valid target, **Proxied**
- No apex serving record; only `*.<SCORM_CONTENT_DOMAIN>` serves content
- Secret: `wrangler secret put ACTIVITY_SIGNING_SECRET` (same value as the
  API `ACTIVITY_SIGNING_SECRET`)

## BYOD custom domains

Handled by [Approximated](https://approximated.app/), not this Worker. Cloudflare for SaaS can't front a Render origin (Render itself runs on Cloudflare), so we use Approximated's dedicated edge cluster instead. See `apps/api/src/services/org/domain.ts` for the integration. Customers point an A record at the IP Approximated returns; the proxy forwards directly to `cio-api.onrender.com`.
