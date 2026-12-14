# help

The ClassroomIO Help Center, built with [Blume](https://useblume.dev) (Astro + Vite). Served at
[classroomio.com/help](https://classroomio.com/help).

This is the user-facing counterpart to `apps/docs` (developer docs). Guides here are for people
running a ClassroomIO academy — creating courses, managing enrollment, publishing an academy.
Anything for people integrating with, running, or contributing to the product itself belongs in
`apps/docs` instead.

## Requirements

Node **>= 24.22.1** (see `.nvmrc`), matching the rest of the monorepo, so switch versions
before working here:

```bash
nvm use
```

## Develop

```bash
pnpm dev      # starts the dev server
pnpm build    # builds to dist/, then packages to build/ for the worker
pnpm preview  # builds, then serves through the worker on :4174
pnpm validate # checks internal links and heading anchors
```

Use `pnpm preview` before deploying anything that touches routing. `pnpm dev` serves pages straight
from Blume and never sees Cloudflare's asset server, so it cannot show you the 404 page or the
trailing-slash handling — only `preview` runs the site the way production does.

## Navigation

`blume.config.ts` defines an **explicit `navigation.sidebar` array**, which controls group
membership and order and overrides Blume's default folder-tree/`meta.ts` inference entirely.
A page must be listed in that array to appear in the sidebar at all — adding a new `.mdx` file
under `content/help` is not enough by itself. Within a group, page order is purely each item's
position in that array; a page's `sidebar: { order: N }` frontmatter has no effect once
`navigation.sidebar` is explicit like this — don't set it.

## Editing docs without a repo clone

Non-technical writers can edit pages in the folders listed in `public/admin/config.yml` through a browser-based CMS (Sveltia) at
`classroomio.com/help/admin` instead of cloning the repo — see `CMS_GUIDE.md` for how to log in,
edit, and submit changes for review. Editing existing pages needs no config change. The PR workflow
(`register` job in `.github/workflows/help-cms.yml`, via `scripts/register-sidebar-pages.mjs`)
automatically appends a new page to the end of the top-level `navigation.sidebar` section that already lists the most
pages from its folder (ties go to the earlier section). A developer is only needed to move it into a subgroup, reorder
pages or groups, or register a page from a folder that no section lists yet.

## How it's served

The site is fully static. `classroomio.com/help/*` is proxied by the marketing site
(`apps/website/src/hooks.server.ts`) to the `cio-help` worker, which serves the build as static
assets — there is no server-side rendering.

Two things follow from being mounted at `/help`:

- **Links** are authored root-relative to the content root (e.g. `/create-and-deliver/course-types`).
  Blume prepends the base in the HTML at build time. It leaves the Markdown copies for agents (`.md`, `.mdx`,
  `llms-full.txt` and the page JSON) unchanged, so `scripts/package-assets.mjs` rewrites their root-relative links to
  absolute `https://classroomio.com/help/...` URLs. Links to `/docs/...` keep pointing at the developer docs.
- **Images in `public/`** must be written with the base (for example, `/help/course-page.webp`). Blume deliberately
  does not rebase those images, so an unprefixed path would 404. Article images stored beside content use relative paths.

`scripts/package-assets.mjs` moves `dist/` under `build/help/` to match the served path. There are no
redirects from the old `/docs/guides/*` URLs — this is a clean-break move, by design.

## Search

Help and Docs search use Blume's built-in Orama index. Orama prefix-matches every query word, so a short word such as "a" in
"create a learning path" matched every word starting with "a" and pushed the right guide down the results.
`patches/blume@1.6.3.patch` drops common English stop words from the query before searching. Remove the patch when
Blume is upgraded past 1.6.3, and recheck ranking for multi-word queries.
