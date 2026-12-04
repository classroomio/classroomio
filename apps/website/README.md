<a href="https://classroomio.com/">
  <img alt="ClassroomIO, the intelligent customer education platform: stop training every customer one by one" src="static/og/classroomio.png" />
  <h1 align="center">ClassroomIO</h1>
</a>

The intelligent customer education platform.

## Tools

- SvelteKit
- Tailwind
- Cloudflare Workers (`cio-web`) + Workers KV

## Cloudflare KV (GitHub stars cache)

The marketing site caches the GitHub star count in a Workers KV namespace bound as `CACHE` (see `wrangler.jsonc`). Values survive deploys and are refreshed from GitHub at most once every 24 hours.

One-time setup (requires `wrangler login`):

```bash
cd apps/website
pnpm kv:create
# copy the returned id into wrangler.jsonc → kv_namespaces[0].id
# optionally: pnpm exec wrangler kv namespace create CACHE --preview
# and set preview_id as well
```

Local `vite dev` / prerender use Wrangler’s local KV via `platformProxy` in `svelte.config.js`.

## Page stylesheets (`/home/*.css`)

Pages in the new design are styled by the static stylesheets in `static/home/`. The root layout adds them, not the page:

- To give a page those styles, add its SvelteKit route ID (for example `/pricing`, `/industries/[slug]` or `/(marketing)/cohort-training`) and its stylesheets to `STYLESHEETS_BY_ROUTE` in `src/lib/utils/page-stylesheets.ts`. A route that is not listed gets none of them. If a page renders `PrototypeHead` without an entry, `PrototypeHead` throws: a prerendered page fails the build, and a page with `prerender = false` returns a 500.
- Add a new stylesheet to `PAGE_STYLESHEETS` in that file, in the order it should cascade.
- `PrototypeHead` adds a few inline style overrides for the navigation, footer and `main#top`. It does not set the page title or description, and it does not load the page stylesheets.

On a client-side navigation the layout loads the next page's stylesheets before the page switches. It waits up to 4 seconds, then switches anyway. A stylesheet that failed to load is requested again the next time you open a page that uses it.

## Page titles, descriptions and link previews

- A static page's title and description come from its entry in `STATIC_SITE_PAGES` (`src/lib/data/site-pages.ts`). The root layout turns them into the `<title>`, meta description and Open Graph and X title and description, adding `| ClassroomIO` unless the title already contains it. The same list feeds the sitemap and `llms.txt`.
- `src/lib/data/site-pages.test.ts` fails if a page is missing from the list (unless it is in `NON_INDEXED_ROUTES`) or has no title or description.
- Dynamic routes such as `/industries/[slug]` and `/alternatives/[slug]`, and pages that need other tags (such as `noindex` on `/early-adopter/thanks`), return `pageMetaTags` from their `load` function. These override the list entry.
- The homepage uses the layout defaults. Every page shares the link preview image `static/og/classroomio.png` (1200×630) unless its `pageMetaTags` set another, as blog posts do.
