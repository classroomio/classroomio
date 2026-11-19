# @cio/tenant-router

Cloudflare Worker that fronts every browser-facing ClassroomIO host:

- `*.myclassroomio.com/*` — free-tier tenant sites
- `myclassroomio.com/*` — apex (301 → `classroomio.com`)
- `app.classroomio.com/*` — admin dashboard
- `embed.classroomio.com/*` — public embed widget scripts (R2 `assets` bucket, path-for-path)
- `mcp.classroomio.com/*` — remote MCP endpoint (`/` is served by the API's `/mcp`, and `/mcp` still works) and its OAuth discovery documents
- BYOD customer domains via Approximated (their proxy forwards to `cio-api.onrender.com` directly, not through this Worker)

The Worker forwards each request to one of two Render services based on path:

| Host / path   | Upstream                                                                       |
| ------------- | ------------------------------------------------------------------------------ |
| `embed.*`     | R2 `assets` bucket — `/{widget}` maps to internal keys (`src/embed-assets.ts`) |
| `mcp.*`       | API service — `/mcp` and `/.well-known/*` only, any other path is a 404       |
| `/.well-known/*` on `ADMIN_HOST` | API service — OAuth and OpenID discovery metadata       |
| `/proxy/*`    | API service (`/proxy` prefix stripped, rest forwarded as-is)                   |
| org-site paths on an org host | `apps/sites` service when `SITES_UPSTREAM_HOST` is set, retried on the dashboard when it answers 404 with `x-cio-site-fallback` |
| anything else | Dashboard service                                                              |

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
pnpm --filter @cio/tenant-router deploy
```

Live tail:

```bash
pnpm --filter @cio/tenant-router tail
```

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

## BYOD custom domains

Handled by [Approximated](https://approximated.app/), not this Worker. Cloudflare for SaaS can't front a Render origin (Render itself runs on Cloudflare), so we use Approximated's dedicated edge cluster instead. See `apps/api/src/services/org/domain.ts` for the integration. Customers point an A record at the IP Approximated returns; the proxy forwards directly to `cio-api.onrender.com`.
