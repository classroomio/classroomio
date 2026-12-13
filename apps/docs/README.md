# docs

The ClassroomIO documentation site, built with [Blume](https://useblume.dev) (Astro + Vite). Served at
[classroomio.com/docs](https://classroomio.com/docs).

## Requirements

Node **>= 24.22.1** (see `.nvmrc`), matching the rest of the monorepo, so switch versions
before working here:

```bash
nvm use
```

## Develop

```bash
pnpm dev      # fetches the OpenAPI spec, then starts the dev server
pnpm build    # builds to dist/, then packages to build/ for the worker
pnpm preview  # builds, then serves through the worker on :4173
pnpm validate # checks internal links and heading anchors
```

Use `pnpm preview` before deploying anything that touches routing. `pnpm dev` serves pages straight
from Blume and never sees Cloudflare's asset server, so it cannot show you the `_redirects` rules, the
404 page, or the trailing-slash handling — only `preview` runs the site the way production does.

## How it's served

The site is fully static. `classroomio.com/docs/*` is proxied by the marketing site
(`apps/website/src/hooks.server.ts`) to the `cio-docs` worker, which serves the build as static
assets — there is no server-side rendering.

Two things follow from being mounted at `/docs`:

- **Links** are authored root-relative (`/course-enrollment`). Blume prepends the base in the HTML at build time.
  It leaves the Markdown copies for agents (`.md`, `.mdx`, `llms-full.txt` and the page JSON) unchanged, so
  `scripts/package-assets.mjs` rewrites their root-relative links to absolute `https://classroomio.com/docs/...` URLs.
  Links to `/help/...` keep pointing at the Help Center.
- **Images** must be written with the base (`/docs/certificates-rules.webp`). Blume deliberately does
  not rebase images, so an unprefixed path would 404.

`scripts/package-assets.mjs` moves `dist/` under `build/docs/` to match the served path and writes the
`_redirects` file (`/docs` → `/docs/developers`, plus legacy docs and guide URLs → their new pages). Exact-path rules
are written before wildcard rules, as Cloudflare requires, and the build fails on a duplicate source. It also adds the
product OpenAPI spec (`PUBLIC_API_OPENAPI_URL`) as the `service-desc` of the API reference entry in
`/.well-known/api-catalog`, because Blume only links a spec there when the openapi source is a remote URL.

Search ranking is also changed by `patches/blume@1.6.3.patch`, which drops English stop words from queries. See
`apps/help/README.md` § Search.

## API reference

`/docs/api` holds the hand-written Getting started pages (`content/docs/api`). The generated reference
lives at `/docs/api/reference`, rendered at build time; old `/docs/api/<tag>/*` endpoint URLs 301 there.
`scripts/fetch-openapi.mjs` pulls the spec from R2 and injects the bearer auth scheme via
`@cio/utils/openapi/public-api`. Because it is static, a new spec reaches the site only on a rebuild —
`.github/workflows/upload-openapi-spec.yml` triggers one automatically.
