# Site Builder PRD

## Status

- Implementation in review (built on `feat/site-builder-e2e-sites`). The Technical Design describes the built behaviour; known gaps are called out where they apply.

## Prototypes: the UX source of truth

**The UX of this feature comes from the prototype folder.** Interactive HTML prototypes for every surface live in [`prototypes/site-builder/`](../../prototypes/site-builder/). They are the approved reference for layout, states, copy and navigation flow. When this document and a prototype disagree on a UI detail, the prototype wins. When they disagree on data, security or architecture, this document wins. One known case: the prototype draws the editor canvas as a scaled `div` so it opens from `file://`. Production uses the preview `iframe` described under Rendering and routing.

**Start here:**

```
prototypes/site-builder/index.html
```

The editor canvas renders **Uptrail's real home page rebuilt from Site Builder blocks**. Uptrail ([uptrail.co.uk](https://uptrail.co.uk/)) is a ClassroomIO customer that hosts its courses with us but runs its marketing site on a separate Next.js build. Our landing page cannot express a site like it today. Rebuilding it in the prototype is the bar this feature has to clear. A section-by-section teardown of all 14 Uptrail pages (blocks, nav, forms, SEO, design tokens) is in [`uptrail-teardown.md`](uptrail-teardown.md).

| Surface | Files |
| --- | --- |
| Entry | `index.html` |
| Admin: build | `editor.html` (builder), `course-page-template.html` (dynamic course page) |
| Admin: manage | `pages.html`, `templates.html`, `history.html` |
| Admin: content and leads | `posts.html`, `post-editor.html`, `forms.html` |
| Public visitor | `public-home.html` (desktop and mobile) |
| Shared | `site-data.js` (one site document), `blocks.js` (block registry and renderer), `app-theme.css`, `landing-theme.css`, `site.css` |

## Purpose

Turn the org landing page editor into a **site builder for academy websites**: many pages, a drag-and-drop editor where every word, image, colour and section can be changed, blocks that pull live data from the academy (courses, learning paths, reviews, posts), and the 11 templates we already ship as starting points. An academy owner should be able to build something as complete as Uptrail's site (mega-menu, programme catalogue, programme detail pages, guides, testimonials, employer page, lead forms) without leaving ClassroomIO or hiring a developer.

## Problem Statement

- **One page, seven fixed sections.** The editor (`apps/dashboard/src/lib/features/settings/pages/landingpage-editor.svelte`) lists Navigation, Hero, Courses, Links, Embed, Callout and Footer. Section order is fixed per theme inside each `{theme}/org.svelte` composer. An owner cannot add a second hero, a testimonial wall, a stats row or an FAQ, and cannot reorder anything.
- **No pages.** The org site only has `/` (the root `routes/+page.svelte`), `/courses`, `/course/[slug]` (with its enroll and public lesson routes) and `/join-academy` (`apps/dashboard/src/routes/(org-site)`). Signed-in learners are sent on to the LMS under `(app)/lms`. There is nowhere to put About, Hire talent, Blog, Contact or a programme page. Uptrail has about 14 page types.
- **Templates are code, not content.** Each of the 11 themes (`packages/ui/src/custom/org-landing-page/{theme}/`) hard-codes its layout. The `add-landing-template` skill touches about 30 files to add one theme. Visual customisation beyond the theme is impossible: no colour, font, radius or spacing controls.
- **Sections without data cannot exist.** The template rules forbid testimonials, faculty, stats and instructor sections because `OrgLandingPageProps` has no fields for them, which is exactly the content academies sell with.
- **Saving is publishing.** `PUT /organization` writes `organization.landingpage` and the change is live at once. There is no draft, preview link, version history or rollback.
- **No lead capture.** `organization_contacts` and `organization_emaillist` exist in the schema, but the landing page has no form, so academies push visitors to Calendly or Typeform.
- **No per-page SEO.** `org-site-meta.ts` builds one title and description per org. Programme pages, guides and FAQs get no structured data.

## Confirmed Decisions

The request was: an editor where everything can be edited and dragged, that works with today's templates and builds sites as advanced as Uptrail. The orchestrator made the calls below without a question round. Items marked **(veto?)** are product calls the reviewer should confirm or reject.

1. **Evolve, don't fork.** Site Builder replaces the org landing page editor at `/org/[slug]/landingpage/edit` and becomes the only way to edit the org site. The old editor is retired after migration (Phase 6).
2. **Structured blocks, not free-form canvas.** Pages are a tree: page → sections → columns → blocks. Blocks flow responsively. Owners do not position things on an absolute x/y canvas, Wix-style. That trade gives up pixel-placement and gets reliable mobile layouts, accessibility, theme switching and AI or MCP authoring in return. **(veto?)**
3. **Templates become theme presets plus starter documents.** Each of the 11 themes becomes (a) a token set (the existing `--landing-*` variables, extended) and (b) a starter page document built from blocks. Every block renders in every theme, so switching template restyles the site without touching content.
4. **Today's sites migrate losslessly.** A deterministic converter turns `organization.landingpage` into a home page document that renders the same sections in the same order as the theme's current composer. No owner has to rebuild anything. Exceptions: the hero video (`landingpage.hero.video`) is skipped because the Site Builder hero block has no video prop (a separate Video block exists), and the learning paths section is skipped because no Site Builder block lists learning paths yet.
5. **Multi-page sites with a dynamic course template.** Owners create unlimited custom pages on paid plans. `/courses` and `/course/[slug]` start in the dashboard and move to `apps/sites` once an org has published a site (the dashboard keeps serving them for orgs that have not). Their header, footer and body sections become editable templates whose blocks bind to course fields.
6. **Draft and publish.** Edits autosave to a draft. Visitors see only the published version. Every publish creates a restorable revision.
7. **Global chrome.** The header (with dropdowns and mega-menu), announcement bar and footer are edited once and shared by every page, including platform pages and the learner-facing catalogue.
8. **Data blocks never copy data.** Course, learning path, review and post blocks store a query (source, filter, sort, limit), not copies of titles or prices. Hand-picked lists are stored in a join table, not as IDs inside JSON.
9. **Blog ("Posts") is in scope, in Phase 4.** Uptrail's guides drive its SEO, so a simple posts collection ships after the core builder. A general custom-collection CMS is a Non-Goal. **(veto?)**
10. **Forms write to existing tables first.** The Form block stores submissions in a new `site_form_submission` table and, when the form has an email field, adds the sender to `organization_contacts`. A webhook event fires so the existing webhooks and Zapier work can route leads.
11. **Custom code stays sandboxed.** No tenant JavaScript runs on the org origin. The HTML block renders inside a sandboxed iframe. Today's iframe-only Embed block (`sanitizeEmbedHtml`, DOMPurify with `iframe` only) keeps its rules.
12. **Plans.** Basic (free) keeps one page, the Quartz theme (matching `FREE_LANDING_PAGE_THEMES`) and all basic blocks. Paid plans unlock multiple pages, all templates, posts, forms, custom code, version history beyond 7 days and custom fonts. **(veto?)**
13. **AI and MCP authoring ship with the builder, not after.** Because the document is typed, the in-app assistant and MCP get tools to create pages and insert or update blocks, validated by the same schema as the editor.

## Current-State Audit

| Capability | Current state | Notes |
| --- | --- | --- |
| Storage | `organization.landingpage` jsonb (the `organization` table in `packages/db/src/schema.ts`), typed as `OrgLandingPageJson` (`packages/utils/src/validation/org-landing-page/types.ts`, re-exported by `apps/dashboard/src/lib/utils/types/org.ts`): `theme`, `hero` (including `video`), `navItems`, `footer`, optional `embed`, `callout`, `links`, `featuredCourse` | The schema type still lists the legacy shape (`header`, `aboutUs`, `faq`…). `normalizeLandingPageSettings` in `packages/utils/src/validation/org-landing-page/normalize.ts` handles both. |
| Validation | `ZUpdateOrganization.landingpage` is `z.record(z.string(), z.unknown())` plus `containsDisallowedHrefs` (`packages/utils/src/validation/organization/organization.ts:178`) | No structural validation, only href schemes. |
| Save path | `PUT /organization` → `updateOrg` (`apps/api/src/services/organization.ts`), with a paid-plan gate for non-free themes (`isFreeLandingPageTheme`) | Writes are immediately live. |
| Themes | 11: minimal, bold, classic, saas, tech, studio, corporate, terminal, editorial, vibrant, quartz. Each folder has `nav`, `hero`, `course-card`, `org` (composer), `course` (course landing), `vars.ts`, `course-tokens.ts` | Registered in `theme-style.ts`, `landing-page.ts` (lazy imports) and `landing-page-components.ts` (eager map for the settings preview). |
| Theme tokens | `--landing-*` CSS variables (`theme-vars-base.ts`): surfaces, foregrounds, borders, accent and three button tiers, plus heading/eyebrow typography vars | A good base for global styles. `--landing-radius-card`, `--landing-radius-pill` and `--landing-mono-family` already exist. It needs heading and body font, button shape, section spacing and dark-section tokens added. |
| Editor | Full-screen route `(app)/org/[slug]/landingpage/edit/+page.svelte`: left `Sidebar` with 7 sections, right live preview; `EditableLandingSection` (`editable-section.svelte`) adds a click-to-select dashed outline with a primary cap label | The preview is rendered inline from `landingPageThemeComponents` (`features/org/utils/landing-page-components.ts`), not in an iframe. The page is reached from the org sidebar's Landing Page item (Distribute group, `/org/[slug]/landingpage`), not from Settings. We reuse the selection affordance. The section list becomes a layers tree. |
| Course landing | `{theme}/course.svelte` plus shared `course-*.svelte` sections; per-course content edited at `(app)/courses/[id]/landingpage` | Becomes the "Course page" template (Decision 5). |
| Public render | `routes/+page.svelte` renders `data.ThemeComponent` with `buildOrgLandingPageProps(...)` when `isOrgSite`; `(org-site)/courses` and `(org-site)/course/[slug]` reuse the theme nav, hero and cards. `toPublicOrg` ships `organization.landingpage` to the browser on every page load, so the `site` document needs its own load, not a field on `PublicOrg` | Hosts: `*.myclassroomio.com` through `apps/tenant-router`, and custom domains. `isOrgSite` comes from `getOrgSiteInfo` (`features/app/layout-setup.ts`) in the root `+layout.server.ts`: the subdomain or custom domain on cloud, the first org on self-hosted (where it is true on every host), and the `?org=` cookie on localhost. `(org-site)/+layout.server.ts` throws 404 when `isOrgSite` is true and no org resolves. |
| Featured courses | `course.displayOrder` (`display_order` on the `course` table), set by the public API and the `set_featured_courses` MCP tool (`packages/mcp/src/tools/landing-page.ts`). Featured learning paths use `learning_path.display_order` (migration 0066), set by `PUT /public-api/v1/organization/landing-page/featured-learning-paths` and the `set_featured_learning_paths` MCP tool | Courses are reused as the "Featured" data source. Site Builder has no learning path data source yet. |
| Leads | `organization_contacts` (`email`, `phone`, `name`, `message`, `organization_id`) and `organization_emaillist` tables exist; no landing UI writes to them and no code outside the schema, types and the org-deletion script reads them | Used by the Form block. Neither table has a unique key on organization and email. |
| Media | Media manager and `asset` / `asset_usages` tables (`assetUsage` in `schema.ts`, keyed by `target_type` and `target_id`); `upload-widget` | The image picker reuses them. Site images should register usage rows so the media manager can show and protect them. |
| Embeds | `embed-frame.svelte` injects `sanitizeEmbedHtml(code)`, which allows only `<iframe>` with `https:` sources (`packages/ui/src/tools/sanitize.ts:141`). It is browser-only (it returns an empty string on the server, so embeds are not server-rendered) and it allows but does not force a `sandbox` attribute. The dashboard CSP `frame-src` is an allowlist (`apps/dashboard/src/lib/utils/csp-domains.js`: YouTube, Vimeo, Google, slide platforms), so other embeds are blocked in production | Kept for the Embed block. The new HTML block uses a sandboxed iframe. The Booking and social-post embeds need CSP additions (see Rendering and routing). |
| Analytics | `analytics_page_event` stores `path`, UTM fields, device and `props`. Event types are a closed list in `packages/tracking/src/events/taxonomy.ts`, and the org-site layout reports every non-course page view as `kind: 'landing'` | Page views per site page are stored with their `path`, but the landing-view aggregates (`analytics_org_daily.landing_views`) would count every custom page unless the layout reports a page kind. Form conversions need `form_submit` added to `SERVER_EVENTS`. |
| Drag and drop | `svelte-dnd-action` is already a dependency of `@cio/ui` and the dashboard | Used for layers and repeaters. Canvas dragging needs its own pointer layer (see Technical Design). |
| AI / MCP | The in-app agent has `update_course_landing_page` (`packages/core/src/services/agent/chat-tools.ts`), but `buildAgentTools` is built per course (`orgId`, `userId`, `courseId`). MCP has `set_featured_courses`, `set_featured_learning_paths` and `set_landing_page_hero_video` (`packages/mcp/src/tools/landing-page.ts`); `set_featured_courses` calls the public API (`PUT /public-api/v1/organization/landing-page/featured-courses`) and is listed in `packages/utils/src/plans/automation.ts` and `apps/api/src/middlewares/v1-mcp-usage.ts` | No tools for org pages yet, and no org-level agent context. |
| Custom code | `organization.customCode` text column. The domains settings page shows it as a disabled "Coming soon" textarea, nothing saves or renders it, and `toPublicOrg` (`features/app/public-org.ts`) drops it from public loads | Not a working feature today. A site-wide head snippet would run tenant markup on the org origin, which Decision 11 and the CSP rule out, so v1 offers site-level custom CSS (`site.custom_css`) only. Paid only. |
| Auth gate | `hooks.server.ts` redirects any request without a session or `cio` cookie to `/login` unless the path matches `PUBLIC_ROUTES` (`apps/dashboard/src/lib/utils/constants/routes.ts`). It also treats any path that contains `/api` as an API request (`pathname.includes('/api')`) | Custom pages are not in `PUBLIC_ROUTES`, so signed-out visitors would be redirected to login. See Rendering and routing. |
| HTML caching | `hooks.server.ts` sets `Cache-Control: private, no-cache, must-revalidate` on every `text/html` response. `apps/tenant-router` edge-caches only `/_app/immutable/*` and the org OG image. The dashboard runs on `adapter-node` (Render, Docker). The SSR HTML is personalised (auth action and learner menu come from `locals`) | Org-site pages are not cached today, and shared HTML caching is not safe without removing the personalisation. |
| CSP | `svelte.config.js` sets `frame-ancestors 'self'`, `frame-src 'self'` plus the `csp-domains.js` list, `font-src` for Google Fonts and Plyr only, and `script-src` without `unsafe-inline`. `form-action` is `'self'` | The preview iframe is same-origin and allowed. Other embeds, uploaded fonts and tenant inline scripts are blocked. |
| Meta and OG consumers | `org-site-meta.ts` (`extractOrgSiteMetaCopy`), `metaTags.server.ts` (reads `landingpage.header.banner.image`), `apps/api/src/utils/org-site-og.ts` (`extractOrgTagline`) and `apps/api/src/services/org/og.ts` read `organization.landingpage`. The OG route is `GET /org-site/og/:siteName` (`apps/api/src/routes/org-site/og.ts`) | These must read the Site Builder home page and site profile once an org publishes, or they go stale. |
| Learner entry points | `(org-site)/+layout.svelte` also wraps `/course/[slug]/enroll`, the public lesson routes and `/join-academy`. The themes' nav renders the auth action and `learner-menu.svelte` (`resolveOrgLandingAuthAction`, `resolveOrgLandingLearnerAccount`). The root `+page.server.ts` redirects signed-in students to their student home | The site chrome must keep the auth action and learner menu, must not wrap enroll, lesson or join pages, and `apps/sites` must run the student-home redirect for `/` itself, because it now answers `/` for signed-in visitors too. |
| Course catalogue | `(org-site)/courses` is filterable and paginated (search, tags, types, pricing, `page`) and renders the theme nav, hero and cards itself | The Course catalogue system page needs a catalogue block, not only a grid. |
| Programs and learning paths | `program` is the legacy table: `schema.ts` describes cohorts as the successor and `migrate:programs-to-cohorts` copies it. Learning paths now exist: `learning_path` (plus `learning_path_course`, `learning_path_member` and related tables), the admin API at `/learning-path`, the public list `GET /organization/learning-paths/public`, public pages at `(org-site)/learning-paths` and `/learning-paths/[slug]` (with `enroll`), and learner pages at `(app)/paths/[publicId]`. The legacy landing page (`routes/+page.server.ts`) already loads published learning paths into the themes' `learningPaths` prop | Site Builder does not bind to them yet: there is no Learning paths block, no `path` link kind and no `learning_path_id` on `site_block_item`. `/learning-paths` and `/paths` stay dashboard routes (both are reserved slugs). |
| Webhooks | `WEBHOOK_EVENT_TYPES` is a closed list in `packages/utils/src/constants/webhook.ts` | `site.form.submitted` must be added there. |

## Product Goals

1. An owner can rebuild Uptrail's home page, a programme page and a blog with Site Builder, using only the UI, in under two hours.
2. Every visible piece of text, image, link and colour on the org site is editable, and every section can be added, removed, reordered, duplicated or hidden per device.
3. Any of the 11 templates can be applied at any time without losing content.
4. Publishing is safe: drafts, preview links, version history and one-click restore.
5. Org sites stay fast: published pages server-render with no editor code. Target Lighthouse performance ≥ 90 on mobile for a template starter.
6. The AI assistant and MCP can build and edit pages through the same validated schema.

## Non-Goals (v1)

- Free-form absolute positioning, or arbitrary CSS on every element (Decision 2). An "Advanced → custom class" field plus site-level custom CSS covers edge cases.
- Running tenant JavaScript on the org origin.
- A general CMS with user-defined collections. Posts is the only collection in v1.
- E-commerce beyond what courses already do (no product catalogue, cart or coupons in the builder).
- Multi-language page variants. Content is stored as authored. Translation is a later PRD.
- Real-time co-editing. v1 uses optimistic locking and a conflict banner.
- A/B testing, personalisation and scheduled publishing of pages (later). Posts are the one exception: a post can be scheduled, which needs a small job in `apps/jobs` that publishes due posts.
- Editing learner app (LMS) screens.
- Importing an arbitrary external site by URL. That is a later AI feature that writes this document format.

## Functional Requirements

### 1. Builder (`editor.html`)

Full-screen route that replaces today's editor. Layout: top bar, left rail, canvas, right inspector.

**Top bar.** Close (returns to the org sidebar's Landing Page page, renamed **Site**), site name and **page switcher**, **device toggle** (Desktop 1440, Tablet 834, Mobile 390, which resizes the canvas iframe), zoom, undo and redo (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z, 100 steps per session), **Preview** (opens the draft in a new tab via a signed preview link), autosave status ("Saving…", "Saved · draft", "Offline, changes kept locally"), and **Publish**.

**Left rail.**

- **Add**: searchable block library grouped into Layout, Basic, Marketing and Academy data (block list below), plus **Section templates** (prebuilt multi-block sections, for example "Split hero with stat" or "Employer band") and **Saved sections** (the owner's own). Drag a block onto the canvas, where an insertion line shows the drop target, or click to insert below the selection.
- **Layers**: the page as a tree (section → columns → blocks). Drag to reorder or reparent. Eye icon hides the node; lock stops canvas selection and in-place editing for the node and everything inside it.
- **Pages**: page list with status (Draft, Published, Changed), add page (blank, from a page template, or duplicate), page settings (below).
- **Theme**: template picker (thumbnails of the 11 themes plus "Custom"), and global styles: colours (primary, background, surface, text, muted text, border, plus dark-section colours), fonts (heading, body, mono, from a curated Google Fonts list or an uploaded font on paid plans), radius scale, button shape and style, section spacing density. Changes restyle the canvas live.
- **Navigation**: header (logo, menu items with nested dropdowns and mega-menu columns, CTA button, sticky on or off, transparent-over-hero on or off), announcement bar (text, link, dismissible), footer (columns, socials, bottom links, copyright). Menu links use the link picker.
- **Assets**: the org media library.

**Canvas.** The draft page rendered in an iframe with the real theme and real data. Hover outlines a node with its name. Click selects it, using the primary outline and cap label from `editable-section.svelte`, and shows a floating toolbar: drag handle, move up and down, duplicate, hide on this device, save as section, delete. Double-click a Heading's title or a Rich text block's text to edit it in place: Enter saves a heading, Cmd/Ctrl+Enter saves rich text, clicking away saves, and Esc cancels. Blocks that are locked, or sit inside a locked section or column, cannot be edited in place. "+" buttons appear between sections. Empty columns show a drop zone. Esc selects the parent. Arrow keys move the selection. Delete removes it. Cmd/Ctrl+D duplicates.

**Inspector**, driven by each block's schema:

- **Content**: text, rich text, image (media picker, alt text, warned about at publish when missing), link picker (page, course, post, anchor on a page, external URL, email, phone; learning paths are not a link kind yet), repeaters with drag reorder (stats, chips, FAQ items, logos, cards), and for data blocks the data source (below).
- **Style**: background (none, surface, accent, dark, image with overlay), padding top and bottom, width (contained, wide, full bleed), alignment, columns per breakpoint, gap, entrance animation (none, fade, slide up; always off under `prefers-reduced-motion`), decoration (none, glow, grid, dots, aurora; sections only). Style values can be overridden per breakpoint. The device toggle chooses which breakpoint you are editing, and overridden fields show a dot.
- **Advanced**: anchor ID, visibility per device, custom CSS class (paid).
- **Nothing selected**: page settings.

**Page settings**: title, slug (validated and unique; renaming offers to create a redirect), SEO title, meta description, OG image (defaults to the hero image), noindex, canonical URL, show in navigation (turning it on, or creating a page with it on, adds a top-level header link labelled with the page title unless the header already links to the page anywhere or is full; turning it off removes the top-level links to the page and keeps dropdown and mega-menu entries), and page access (public, or signed-in learners only).

**Pre-publish checks** popover. Errors block publish: broken page, course or post links; a form with no fields; a form field with no label, or a Select field with no options; and paid blocks, paid themes or theme overrides, custom pages, or learners-only pages on a plan that does not include them. Warnings do not: broken anchors, missing alt text, empty SEO description, hand-picked courses or posts that are unavailable, a missing posts home page, and a form with no notification email. A form field may be saved without a label, or a Select field without options, so autosave keeps working while the author types.

**States** (all in the prototype): empty page, block validation error, conflict banner ("Ada edited this page 2 minutes ago. Reload to see their changes."), offline autosave, publish success toast, plan-gated block (lock badge plus upgrade prompt).

### 2. Block library (v1)

| Group | Blocks |
| --- | --- |
| Layout | Section, Columns (2, 3, 4, custom ratios), Spacer, Divider |
| Basic | Heading, Rich text, Button group, Image, Video (YouTube, Vimeo, upload), Icon list, Badge or eyebrow |
| Marketing | Hero (split, centred, full-bleed image, with stats), Bento grid (cards or glass tiles; 1 to 3 column spans, tall tiles), Announcement bar, Logo strip (static or marquee), Stats, Feature grid (icon tiles, numbered steps), Testimonials (cards, wall, carousel, or social-post embeds), FAQ accordion (optionally grouped), CTA band, Pricing table, Comparison (two columns), Value ladder (for example salary progression), Schedule (day, title, description rows), Team or mentors, Form, Booking embed (Cal.com, Calendly), Embed (iframe), HTML (sandboxed), Tabs |
| Academy data | Course grid, Course catalogue (search, type, pricing and tag filters, pagination; used by the Course catalogue system page), Course carousel, Featured course, Learning paths (not built: learning paths now have a table and a public API, but the block, a `path` link kind and a `learning_path_id` pick column are a follow-up), Course categories (by tag), Course reviews, Instructor cards, Live stats (learner count, course count), Posts |
| Course page template only | Course hero, At-a-glance sidebar (sticky facts, price and CTA), Curriculum, Pricing card, Instructor, Reviews, Skills and tools, Requirements, Goals, Certificate (wrapping today's `course-*.svelte` sections), Related posts |

**Data sources** for academy blocks: All published, Featured (`course.displayOrder`), By tag (existing tags feature), By type, or Hand-picked (ordered picker). Plus sort (featured order, newest, title, price), limit, card fields to show (image, tag, duration, chips, price, level, CTA label), and an empty-state message. Unpublished items never render publicly.

### 3. Pages manager (`pages.html`)

Table of pages with path, status, last edited by and when, nav visibility, and actions (edit, duplicate, settings, unpublish, delete). **System pages** are locked rows bound to platform routes: Course catalogue (`/courses`), Course page template (`/course/[slug]`), 404, and Sign in (chrome only). They can be edited but not deleted or re-slugged. A **Redirects** tab lists from-path to to-path rules, with 301 or 302. Empty state for a new site.

Slugs are one or more lowercase path segments (Uptrail needs `bootcamps/business-analysis-bootcamp`). Only the first segment is checked against the reserved list, and the whole path must be unique across pages and posts.

Reserved first segments, taken from `apps/dashboard/src/routes`, the dashboard hooks and the tenant router, live in `SITE_RESERVED_SLUGS` (`packages/utils/src/constants/site.ts`). They include `courses`, `course`, `learning-paths`, `paths`, `verify`, `join-academy`, `lms`, `home`, `org`, `cohorts`, `widgets`, `widget-preview`, `login`, `signup`, `logout`, `forgot`, `reset`, `oauth`, `onboarding`, `organizations`, `verify-email-error`, `auth-failed`, `invite`, `claim`, `student-home`, `404`, `csp-report`, `api`, `proxy`, `mcp`, `.well-known`, `ingest`, `hls`, `pages`, `site-preview`, `site-embed`, `sitemap.xml`, `robots.txt`, `favicon.ico`, `manifest.json`, `_app`, `_site` and every other file in `apps/dashboard/static`. Any first segment that starts with `_` is also reserved (`isReservedSiteSlug`), which covers `apps/sites`' own `/_site`, `/_site-preview` and `/_site-embed` prefixes. The list lives in one shared constant in `packages/utils`, and a test fails when a top-level route directory under `apps/dashboard/src/routes` is missing from it.

### 4. Templates (`templates.html`)

"Start your site": keep my current site (migrated), start from a template (each of the 11 themes plus multi-page **starter kits**: Career academy (Uptrail-style), Compliance training, Creator school, Single course), or blank. The preview modal lists the kit's pages. Applying a kit to a site that has content asks "Replace pages" or "Only apply theme". Applying a theme alone never changes content. Replacing pages and starting blank need a paid plan, and on Basic only the Quartz theme can be applied, so the dialog disables those options there and says why. Replacing pages also drops top-level header links to the custom pages it removes (dropdown and mega-menu entries stay and show up as broken links at publish), and adds links for the kit's navigation pages.

### 5. Course page template (`course-page-template.html`)

Edits the template used by every `/course/[slug]`. Blocks bind to course fields, and a "Preview with" course picker swaps the data. Per-course content (description, goals, pricing and so on) is still edited in the course's own Landing page tab, so the template controls layout and the course controls content. An owner can add marketing blocks (logo strip, testimonials, FAQ, form) around the bound sections.

### 6. Posts (`posts.html`, `post-editor.html`), Phase 4

List with status (Draft, Published, Scheduled), author, cover, read time (computed at render, never stored), and tags. The post editor has title, slug, cover, excerpt, body (the existing rich text editor), SEO fields and author. Posts render at `/blog/[slug]`. The listing page is a normal site page with a Posts block, so owners pick its path. The Posts block has the same data-source controls as course blocks.

### 7. Forms (`forms.html`)

Form block settings: fields (name, email, phone, message, single select, checkbox; required toggles), submit label, success message or redirect, notification emails, and consent text. Submissions inbox: filter by form and page, view one, export CSV. Spam protection: honeypot field plus rate limit per IP and form; Turnstile optional later. Each submission writes `site_form_submission`, creates an `organization_contacts` row when an email exists and none is on file (the table has no unique key on organization and email today, so the service looks the contact up first and never overwrites an existing one), emits a `site.form.submitted` webhook event (added to `WEBHOOK_EVENT_TYPES`) and records an `analytics_page_event` with `eventType = 'form_submit'` (added to `SERVER_EVENTS` in `packages/tracking`).

### 8. Version history (`history.html`)

Published versions and named restore points, newest first, with who, when and which pages changed. Side-by-side preview of a version against the current draft. **Restore** copies that version into the draft, including the hand-picked courses and posts it published (minus courses and posts that no longer exist). It does not publish, so the owner reviews first. The target retention is 7 days on Basic and 1 year on paid plans. It is not built yet: no job deletes revisions and the history lists every revision (see Revisions under Core logic for what a cleanup job must preserve).

### 9. Public site (`public-home.html`)

Server-rendered, no editor code. Header with keyboard-accessible dropdowns and mega-menu, a mobile drawer, the existing sign-in or dashboard button and learner menu, announcement bar, and footer on every site page, `/courses` and `/course/[slug]` (not on enroll, lesson or join pages, which keep their own shells). Two site-level options under Navigation: a **cookie consent banner** (Accept, Reject, Customise; analytics events wait for consent where the org turns it on) and a **floating contact button** (WhatsApp, phone or any link, with a hover label). Both appear on Uptrail. Per-page `<title>`, meta, OG tags, canonical, and JSON-LD: `EducationalOrganization` and `WebSite` site-wide, `BreadcrumbList` on every non-home page, `Course` on course pages, `FAQPage` for FAQ blocks, `Article` for posts. Plus `/sitemap.xml` and `/robots.txt` per org. Respects `prefers-reduced-motion`. The "Powered by ClassroomIO" badge stays on Basic.

## Technical Design

### Document model

One typed, versioned JSON document per page, validated by zod in `packages/utils/src/validation/site/`. Everything visual is data. Relationships to other rows (courses, posts, pages) live in tables or are resolved at render.

```ts
// packages/utils/src/validation/site/document.ts
export const SITE_DOCUMENT_VERSION = 1;

type Breakpoint = 'desktop' | 'tablet' | 'mobile';
type Responsive<T> = { desktop: T; tablet?: T; mobile?: T };

type NodeBase = {
  id: string;                       // nanoid, stable across edits (used for selection, diffs, hand-picked rows)
  hidden?: Partial<Record<Breakpoint, boolean>>;
  anchor?: string;
  className?: string;               // paid
};

type SectionNode = NodeBase & {
  kind: 'section';
  style: {
    background: 'none' | 'surface' | 'accent' | 'dark' | { image: string; overlay: number };
    paddingY: Responsive<'none' | 'sm' | 'md' | 'lg' | 'xl'>;
    width: 'contained' | 'wide' | 'full';
    animation?: 'none' | 'fade' | 'slide-up';
    decoration?: 'none' | 'glow' | 'grid' | 'dots' | 'aurora';
  };
  columns: ColumnNode[];            // 1..4
  layout: Responsive<string>;       // e.g. '1fr 1fr', '2fr 1fr'; mobile defaults to stacked
};

type ColumnNode = NodeBase & { kind: 'column'; blocks: BlockNode[] };

type BlockNode = NodeBase & {
  kind: 'block';
  type: BlockType;                  // 'heading' | 'hero' | 'course-grid' | …
  variant?: string;                 // e.g. hero: 'split' | 'centered' | 'image'
  props: Record<string, unknown>;   // validated per type by BLOCKS[type].schema
  style?: Partial<Omit<SectionNode['style'], 'decoration'>>;
};

export type SitePageDocument = { version: number; sections: SectionNode[] };
```

Rules:

- Text props hold author text only: no markup, wrapper classes or localised strings (AGENTS.md, "Persisted columns store data"). Rich text props hold sanitised HTML limited to `p, strong, em, a, ul, ol, li, br`, sanitised server-side on write with `isomorphic-dompurify` (already a dependency of `apps/api`; the `@cio/ui` `sanitizeHtml` helper only works in the browser). Link values of kind `url` must pass `isAllowedHref`, an allowlist. `containsDisallowedHrefs` stays as a backstop, but it only rejects strings that start with a disallowed scheme and does not see an `href` inside rich text.
- Links are `{ kind: 'page' | 'course' | 'post' | 'url' | 'anchor' | 'email' | 'tel', value: string }` (`SITE_LINK_KINDS`; a `path` kind for learning paths is not built). Internal kinds store a slug, never an ID, and resolve at render. Slug renames rewrite links in the site's own documents inside the same transaction and add a redirect.
- Data blocks store a query: `{ source: 'all' | 'featured' | 'tag' | 'type' | 'picked', tag?: string, type?: string, sort, limit, fields }`. `picked` rows live in `site_block_item` (below). `tag` is the tag slug (unique per org), never a tag id.
- Limits: 200 nodes per page, 256 KB per document, 50 pages per site on paid plans and 1 on Basic. All are enforced in the service.
- `version` lets later releases migrate documents on read.

### Block registry (one source of truth)

```
packages/ui/src/custom/site-builder/
├── blocks/{type}/
│   ├── {type}.svelte        render component, reads only --landing-* / --site-* vars
│   └── fields.ts            inspector field descriptors (label keys, control type, repeaters, group)
├── registry.ts              BLOCKS: Record<BlockType, { component, schema, fields, category, icon, plan }>
├── render/
│   ├── page-renderer.svelte  walks the document, renders sections/columns/blocks, applies responsive CSS
│   └── chrome.svelte         header, announcement bar, footer
└── theme/tokens.ts           token contract (extends --landing-*), per-theme presets
```

- The zod contract for each block (props schema, defaults, plan, public projection) lives in `packages/utils/src/validation/site/blocks/{type}.ts`, not in `@cio/ui`. `@cio/ui` depends on `@cio/utils`, and the API cannot import a Svelte package. This follows the lesson-block pattern in `packages/utils/src/validation/block/` (`defineBlock`, `BLOCK_DEFINITIONS`, one contract file per type, `ADDING_A_BLOCK_TYPE.md`): capabilities such as a media field are declared in the contract, so the API can check that an asset belongs to the org and record asset usage. Name the types `SiteBlock*` so they do not collide with lesson blocks. Blocks in `@cio/ui` take data and callbacks as props (enrol, buy, sign in) and import nothing from the dashboard.
- Field descriptors generate the inspector. No hand-written form per block, so adding a block is about four files, against about 30 to add a theme today.
- Theme fidelity: blocks read CSS variables only (see Theme tokens). Theme-specific looks (the Quartz bordered rows, the Terminal mono cards, the Editorial hero) come from each theme's existing nav, hero, course card and footer, which become that theme's default variant of the Header, Hero, Course grid and Footer blocks through adapters. Other blocks share one component and a per-theme class-token map with base defaults. The migration starter for a theme uses that theme's variants, so migrated sites render as they do today.
- Every block ships with a Storybook story covering each variant and state, per AGENTS.md.

### Theme tokens

`site.theme = { preset: OrgLandingPageTheme | 'custom', base?: OrgLandingPageTheme, overrides }`. Each theme's existing `vars.ts` is the base token layer, and site overrides sit on top of it. New variables are added to `LandingThemeVars` with base defaults, so no theme breaks: `--landing-font-heading`, `--landing-font-body`, `--landing-section-space`, `--landing-dark-bg` and `--landing-dark-fg`. `--landing-mono-family`, `--landing-radius-card` and `--landing-radius-pill` already exist. The allowlist of override tokens, and the validation of each value (hex colours, a curated font list, radius and spacing scales), lives in `packages/utils/src/validation/site/theme.ts`, so the API rejects anything else. Resolved tokens are emitted once as a `<style>` on the page root, so there is no per-element inline style. Uploaded fonts need a `font-src` entry, because the CSP only allows Google Fonts and Plyr today. Fonts load with `font-display: swap` and preload for the two used weights.

How the existing themes become presets:

- Each theme's `nav`, `hero`, `course-card` and `footer` become that theme's default variant of the Header, Hero, Course grid and Footer blocks, through adapters that map block props to the component's props.
- New shared blocks (stats, FAQ, testimonials and the rest) use one component with a per-theme class-token map, like `course-tokens`, with base defaults. A theme only adds an entry when it wants a different look.
- Each theme's `org.svelte` section order becomes its starter document, and the migration converter maps `landingpage` JSON onto it. A parity test per theme renders the old and the new page and compares them.

### Data model

```ts
// packages/db/src/schema.ts (new tables). The design sketch below; schema.ts is the source of truth. Every table,
// including site_post, site_post_tag and site_block_item.post_id, ships in one migration (0067_site_builder.sql).
export const site = pgTable('site', {
  id: uuid().defaultRandom().primaryKey(),
  organizationId: uuid('organization_id').notNull().unique()
    .references(() => organization.id, { onDelete: 'cascade' }),
  theme: jsonb().$type<SiteTheme>().notNull(),
  draftChrome: jsonb('draft_chrome').$type<SiteChrome>().notNull(),     // header, announcement, footer, profile
  customCss: text('custom_css'),                                          // paid; sanitised, scoped to site root
  publishedSnapshot: jsonb('published_snapshot').$type<SiteSnapshot>(),   // theme + chrome + redirects + every published page; what apps/sites reads
  publishedAt: timestamp('published_at', { withTimezone: true, mode: 'string' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
});

export const sitePageKind = pgEnum('SITE_PAGE_KIND', ['HOME', 'CUSTOM', 'COURSE_TEMPLATE', 'CATALOG', 'NOT_FOUND', 'POST_TEMPLATE']);
export const sitePageStatus = pgEnum('SITE_PAGE_STATUS', ['DRAFT', 'PUBLISHED']);

export const sitePage = pgTable('site_page', {
  id: uuid().defaultRandom().primaryKey(),
  siteId: uuid('site_id').notNull().references(() => site.id, { onDelete: 'cascade' }),
  kind: sitePageKind().notNull(),
  slug: text().notNull(),                         // '' for HOME; system kinds have fixed slugs
  title: text().notNull(),
  seo: jsonb().$type<SitePageSeo>().default({}).notNull(),
  showInNav: boolean('show_in_nav').default(false).notNull(),
  access: text().default('public').notNull(),     // 'public' | 'learners'
  draftDocument: jsonb('draft_document').$type<SitePageDocument>().notNull(),
  publishedDocument: jsonb('published_document').$type<SitePageDocument>(),
  status: sitePageStatus().default('DRAFT').notNull(),
  draftVersion: integer('draft_version').default(1).notNull(),   // optimistic lock
  position: integer().default(0).notNull(),
  updatedByProfileId: uuid('updated_by_profile_id').references(() => profile.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
}, (t) => [uniqueIndex('site_page_site_slug_uq').on(t.siteId, t.slug)]);

export const siteRevision = pgTable('site_revision', {
  id: uuid().defaultRandom().primaryKey(),
  siteId: uuid('site_id').notNull().references(() => site.id, { onDelete: 'cascade' }),
  label: text(),
  snapshot: jsonb().$type<SiteRevisionSnapshot>().notNull(),   // theme + chrome + redirects + page metadata with a content hash; a page's document and picks only when its hash changed since the previous revision
  publishedByProfileId: uuid('published_by_profile_id').references(() => profile.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
}, (t) => [index('site_revision_site_created_idx').on(t.siteId, t.createdAt)]);

// Hand-picked items for data blocks, as they stand in the DRAFT (keeps relational IDs out of jsonb).
// Publish freezes each page's ordered ids into the snapshot (`picks`), and the public site reads only those.
export const siteBlockItem = pgTable('site_block_item', {
  id: uuid().defaultRandom().primaryKey(),
  pageId: uuid('page_id').notNull().references(() => sitePage.id, { onDelete: 'cascade' }),
  blockId: text('block_id').notNull(),          // node id inside the document
  courseId: uuid('course_id').references(() => course.id, { onDelete: 'cascade' }),
  postId: uuid('post_id').references(() => sitePost.id, { onDelete: 'cascade' }),
  position: integer().notNull()
}, (t) => [
  index('site_block_item_page_block_idx').on(t.pageId, t.blockId),
  check('site_block_item_one_target', sql`num_nonnulls(${t.courseId}, ${t.postId}) = 1`)
]);
// Built with unique (page_id, block_id, course_id) and (page_id, block_id, post_id) indexes. There is no
// learning_path_id column: a Learning paths block would add one and extend the check.

export const siteRedirect = pgTable('site_redirect', {
  id: uuid().defaultRandom().primaryKey(),
  siteId: uuid('site_id').notNull().references(() => site.id, { onDelete: 'cascade' }),
  fromPath: text('from_path').notNull(),
  toPath: text('to_path').notNull(),
  permanent: boolean().default(true).notNull()
}, (t) => [uniqueIndex('site_redirect_from_uq').on(t.siteId, t.fromPath)]);

export const siteFormSubmission = pgTable('site_form_submission', {
  id: uuid().defaultRandom().primaryKey(),
  siteId: uuid('site_id').notNull().references(() => site.id, { onDelete: 'cascade' }),
  pageId: uuid('page_id').references(() => sitePage.id, { onDelete: 'set null' }),
  blockId: text('block_id').notNull(),
  fields: jsonb().$type<Record<string, string | boolean>>().notNull(),
  contactId: bigint('contact_id', { mode: 'number' }).references(() => organizationContacts.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
}, (t) => [index('site_form_submission_site_created_idx').on(t.siteId, t.createdAt)]);

// Phase 4
export const sitePost = pgTable('site_post', {
  id: uuid().defaultRandom().primaryKey(),
  siteId: uuid('site_id').notNull().references(() => site.id, { onDelete: 'cascade' }),
  slug: text().notNull(),
  title: text().notNull(),
  excerpt: text(),
  coverImage: text('cover_image'),
  body: text().notNull(),                       // sanitised HTML
  seo: jsonb().$type<SitePageSeo>().default({}).notNull(),
  status: text().default('draft').notNull(),    // 'draft' | 'published' | 'scheduled'
  publishAt: timestamp('publish_at', { withTimezone: true, mode: 'string' }),
  authorProfileId: uuid('author_profile_id').references(() => profile.id, { onDelete: 'set null' }),
  createdAt: timestamp('created_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull(),
  updatedAt: timestamp('updated_at', { withTimezone: true, mode: 'string' }).defaultNow().notNull()
}, (t) => [uniqueIndex('site_post_site_slug_uq').on(t.siteId, t.slug)]);
```

`organization.landingpage` stays read-only during rollout as the migration source and the rollback path, then is dropped in a later PRD.

### Core logic

```ts
// Save draft (autosave, debounced 800 ms on the client)
saveDraft(pageId, document, expectedVersion):
  assert org admin for page.site.organizationId
  parsed = ZSitePageDocument.parse(document)          // structure + per-block schemas
  assertLimits(parsed); sanitiseRichText(parsed); assertSafeHrefs(parsed)
  updated = updateSitePageDraft(pageId, parsed, expectedVersion)   // WHERE draft_version = expected
  if !updated: throw AppError('Page changed by someone else', SITE_DRAFT_CONFLICT, 409)
  deleteSiteBlockItemsExcept(pageId, blockIds(parsed)) // same tx: drop DRAFT picks of removed blocks
  return { draftVersion: updated.draftVersion }

// Hand-picked items (PUT /site/pages/:pageId/blocks/:blockId/items, …/post-items)
replaceSiteBlockItems(pageId, blockId, ids):           // block must exist in the DRAFT document; ids owned by the org/site
  delete + insert site_block_item rows for (pageId, blockId)   // draft only; the public site is unaffected until publish

// Publish (services/site/publish.ts, queries/site/publish.ts)
publishSite(siteId, pageIds | 'all'):
  checks = runSitePublishChecks(orgId)                 // reads current drafts, outside the publish transaction
  if errors on the pages being published (or site-wide): throw AppError(..., SITE_PUBLISH_BLOCKED, 422)
  tx:
    lock site row FOR UPDATE                           // serialises publishes of one site
    pages = select site_page rows
    update listed pages: published_document = draft_document (SQL copy), status = 'PUBLISHED'
    picks = site_block_item rows of the listed pages   // the DRAFT picks, frozen into the snapshot
    site.published_snapshot = { theme, chrome, redirects, pages: [{ …meta, document, picks }] }
    insert site_revision                               // per page: contentHash of meta + document + picks;
                                                       // document and picks only when the hash differs from the newest revision

// Public render (GET /org-site/site/page, called by apps/sites with the server key)
getPublishedSitePage(organizationId | siteName, path, viewer):
  snapshot = site.published_snapshot                   // null: SITE_NOT_PUBLISHED, apps/sites falls back to the dashboard
  if redirect = snapshot.redirects[path]: return redirect
  page = snapshot.pages[path] ?? NOT_FOUND page
  if page.access == 'learners' and viewer is not an org member: throw SITE_LEARNERS_ONLY (403)
  data = page.access == 'learners'
    ? resolveSiteBlockData(org, page.document, page.picks)           // never cached
    : cachedRead(`site:page-data:${siteId}:${publishedAt}:${pageId}`, 60 s, resolveSiteBlockData(…))
  return { chrome, theme, nav, page, data }
```

**Draft and published picks.** `site_block_item` holds only the draft selection. Editing a picked list, or deleting its block, changes those rows and nothing public. Publish copies each published page's ordered ids into `snapshot.pages[].picks`, and `resolveSiteBlockData` resolves picked course grids and Posts blocks from those frozen ids, never from the live table, so a draft edit stays invisible until the next publish. Picks are part of each page's revision hash, so a pick-only change counts as a changed page and is stored in the revision. Restore saves the revision's document through the normal draft save, then writes the revision's picks back to `site_block_item` for every `course-grid` and Posts block in that document, dropping courses the org no longer owns and posts the site no longer has.

**Publish and concurrent saves.** `publishSiteService` records each page's `updatedAt` and the site row's `updatedAt` before it runs the checks, and passes them into the publish transaction. The transaction locks the site row and the page rows (`FOR UPDATE`) and publishes nothing when a page's draft document or settings, the chrome or the theme changed since: the request fails with `SITE_DRAFT_CONFLICT` (409) and the author publishes again. A save that lands between the checks and the copy (a second admin, or an autosave still in flight) therefore never goes live unchecked. Edits to a hand-picked list, to redirects, or to a post's published state in that window touch neither row and are not detected; they are published as they stand. The editor flushes pending saves before it opens the checks and before it publishes, so the conflict only shows up when someone else is editing.

**Revisions.** A revision stores a page's document and picks only when the page's content hash differs from the newest revision. An unchanged page carries only its hash, and restore finds the content in the newest earlier revision with the same page id and hash (`getSiteRevisionPageContent`). When no earlier revision holds it, the page is skipped and reported in `skippedPageIds`. Today nothing deletes revisions, so every hash resolves. A retention job must not delete a revision whose document a retained revision still points to: either keep the newest revision holding each (page, hash) that a retained revision references, or copy the document and picks into the oldest retained revision before deleting older ones. The history read should also apply the plan window (`listSiteRevisions` already accepts `since`).

### Rendering and routing

Public site pages are rendered by a new, separate SvelteKit app, **`apps/sites`**. The dashboard keeps everything that is personalised or authenticated. There is no catch-all route in the dashboard.

- **One host, split by path.** On an org host (`academy.myclassroomio.com`), the `apps/tenant-router` Worker decides, in this order (`apps/tenant-router/src/index.ts`, rules in `packages/utils/src/functions/site-routing.ts`):

  | Request | Goes to |
  | --- | --- |
  | `/hls/*`, `/proxy/hls/*` | R2, directly |
  | `/ingest*` | PostHog |
  | `/proxy/*` (prefix stripped), `/api/auth/*` | API |
  | Any method other than GET or HEAD | Dashboard (`apps/sites` is never tried, because a body cannot be replayed) |
  | `/_site/*`, `/_site-preview/*`, `/_site-embed/*` | `apps/sites` only, never falls back |
  | `/sitemap.xml`, `/robots.txt` | `apps/sites`, falls back to the dashboard |
  | `/courses` (exactly) and `/course/:slug` (exactly two segments) | `apps/sites`, falls back to the dashboard when the org has no published site, or no CATALOG or COURSE_TEMPLATE page |
  | `/` | `apps/sites`, for every visitor (see the home page below) |
  | Any other path whose first segment is not reserved and does not start with `_` | `apps/sites`, falls back to the dashboard |
  | Everything else: reserved first segments (`/login`, `/lms`, `/invite`, `/join-academy`, `/learning-paths`, `/paths`, `/verify`, `/course/:slug/enroll`, `/course/:slug/lesson/…` and the rest), `/_app/*` | Dashboard |

  "Falls back" means `apps/sites` answered 404 with the `x-cio-site-fallback` header (the org has no published site, or the path is a platform page the site does not replace) and the Worker retries the request against the dashboard. The Worker, the dashboard bridge and slug validation all use `SITE_RESERVED_SLUGS`, so one list decides routing and slug validation. The admin host never tries `apps/sites`.
- **Assets.** `apps/sites` sets `kit.appDir = '_site/app'`, so its assets live under `/_site/app/*` and never collide with the dashboard's `/_app/*`. The Worker edge-caches `/_site/app/immutable/*` and `/_app/immutable/*`.
- **Why a separate app.** The dashboard hooks were built for personalised pages: the auth gate redirects signed-out visitors to `/login`, `pathname.includes('/api')` treats `/blog/api-testing-guide` as an API call, and every HTML response is `private, no-cache`. A separate app has none of that, and its HTML can be identical for every visitor, which makes it cacheable at the edge.
- **Login and the LMS stay in the dashboard.** The session cookie is host-only, so it is sent to both apps unchanged. Site pages render the same HTML for everyone. The signed-in state (the auth action and learner menu in the header) is fetched in the browser from `/proxy/api/auth/get-session` after hydration, with the header space reserved so nothing shifts. Pages with `access = 'learners'` are the one exception: the API answers `SITE_LEARNERS_ONLY` to an anonymous fetch, `apps/sites` then sends a visitor without a session cookie to `/login?redirect=…`, retries with the visitor's platform cookies, sends a signed-in non-member to `/join-academy`, and answers a member with `private, no-store`.
- **The home page and the student-home redirect.** `/` goes to `apps/sites` for every visitor. When the request carries a session cookie and the org has a student home, `apps/sites` asks the API for the viewer's student home (`GET /organization/student-home/resolve` with the viewer's platform cookies) and redirects a student there (`302`, `private, no-store`), with the same `isSafeStudentHomePath` guard the dashboard uses. Everyone else signed in (admins, tutors, students of an org without a student home, non-members) gets the published HOME page, served `private, no-store` so no shared cache keeps a signed-in response. An org without a published site falls back to the dashboard's root route, which still runs its own student-home redirect and renders the legacy landing page.
- **Publishing writes an immutable snapshot.** Publish stores theme, chrome, redirects and every published page (document and frozen picks) on `site.published_snapshot`, with `site.published_at` as its version. `apps/sites` reads it through the public API (`GET /org-site/site/page`, called with the server key) on every request; the snapshot itself is not cached. It never touches draft tables.
- **Caching.** Two layers, both built:
  - The API caches the resolved data blocks of a public page in Redis (`cachedRead`, key `site:page-data:{siteId}:{publishedAt}:{pageId}`, 60-second TTL). The path is resolved to a page from the snapshot before the cache, so the key holds the page id rather than the path. Publish changes `publishedAt`, so a publish switches keys at once. Course changes (a course unpublished, made private, or edited) are not invalidated: they show within the 60-second TTL. Posts use the same scheme (`site:post:{siteId}:{publishedAt}:{slug}`). Learners-only pages are never cached.
  - `apps/sites` sends `public, s-maxage=60, stale-while-revalidate=600` on public pages, snapshot redirects, `/sitemap.xml` and `/robots.txt`, and `private, no-store` on learners-only pages, the home page for any visitor with a session cookie, the login, join and student-home redirects, previews, embeds and fallbacks. The Worker does not edge-cache HTML today (it sets `cacheEverything` only for immutable assets and the OG image), so these headers matter only to a shared cache added later.
  - Access changes take effect on publish only: `access` lives in the snapshot, so a page switched to learners-only stays public until the next publish, and from then on is fetched uncached. If an edge HTML cache is ever turned on, it must bypass requests with a session cookie, and `stale-while-revalidate=600` would let a page that became learners-only be served from cache for up to 11 minutes after publish unless publish purges it.
- **Orgs that have not published.** `apps/sites` answers 404 with `x-cio-site-fallback` when the API reports no published snapshot, and the Worker (or the dashboard bridge) serves the request from the dashboard instead. Those orgs keep rendering `organization.landingpage` exactly as today, and creating the `site` row when an admin first opens the editor changes nothing public. A per-org flag in `organization.settings` still gates who sees the editor.
- **Bridge for hosts that do not pass the Worker.** Custom domains served through Approximated and self-hosted installs reach the dashboard directly. When `SITES_ORIGIN` is set, the dashboard hooks (`shouldForwardToSites` and `proxyRequestToSites` in `apps/dashboard/src/lib/utils/proxy-sites-request.ts`) apply the same `isSitesPath` rule as the Worker on those hosts (custom domains, self-hosted, localhost), before the auth gate runs, and fall through to the dashboard on the fallback header. The same hooks change anchors API detection to `pathname === '/api' || pathname.startsWith('/api/')`, because the bridge would otherwise never see `/blog/api-testing-guide`. Custom domains through the Worker are deferred.
- **Chrome and course pages.** The site header, announcement bar and footer render on every `apps/sites` page. `/courses` and `/course/[slug]` are rendered by `apps/sites` from the CATALOG and COURSE_TEMPLATE system pages once the org has published a site, so they carry the same chrome as every other page; orgs without a published site keep the dashboard versions with their theme navigation. A PUBLIC course's `/course/[slug]` redirects to its first lesson, as the dashboard does. Enroll, public lesson and join pages, `/learning-paths/*` and `/verify` stay in the dashboard with their own shells.
- **One renderer.** `page-renderer.svelte` and the chrome components live in `@cio/ui`. `apps/sites` renders the published snapshot with them, and the dashboard preview renders the draft with the same code, so the editor canvas cannot drift from production. `apps/sites` carries no editor code.
- **The editor canvas** is an `<iframe>` pointing at `/_site-preview/[pageId]?token=…`, served by `apps/sites` on the org host with a signed, page-scoped token. It renders the draft with the same renderer as the live site, receives draft updates over the zod-validated `postMessage` protocol in `packages/utils/src/validation/site/preview-bridge.ts`, and posts node clicks and hovers back. Breakpoints are real viewport widths and editor CSS never leaks into the site. The preview only accepts messages from, and posts to, the configured admin origin, and sends `frame-ancestors` for that origin; the dashboard adds the preview origin to `frame-src`. When no preview origin is configured (local development), the editor falls back to rendering the page in process.
- **Preview links** are `/_site-preview/[pageId]?token=…` on the org host, with a signed, 24-hour, page-scoped token. The route sends `Referrer-Policy: no-referrer`, `X-Robots-Tag: noindex` and `Cache-Control: private, no-store`.
- **CSP.** `apps/sites` sets its own CSP. The allowlists in `apps/dashboard/src/lib/utils/csp-domains.js` move to `@cio/utils` so both apps read one list (self-hosted installs still override with the `CSP_*` env vars). Booking embeds (Cal.com, Calendly), social-post embeds and uploaded fonts get entries with the blocks that use them; the embed hosts live in `siteEmbedFrameSrc` in `apps/sites/svelte.config.js` and are always allowed by the `sites` service.
- **HTML block.** A `srcdoc` iframe inherits the page CSP, so inline scripts and unlisted hosts would be blocked. The block loads from its own endpoint in `apps/sites`, `/_site-embed/[blockId]` (`?path=` for a published page, `?pageId=&token=` for a draft preview). It is anonymous, routed to `apps/sites` on every host (a sites-only prefix, never the dashboard), answers `private, no-store`, and returns the owner's HTML with `Content-Security-Policy: sandbox allow-scripts allow-forms allow-popups`. The iframe carries the same `sandbox` attribute. Neither grants `allow-same-origin`, so the document has an opaque origin.
- **`/sitemap.xml` and `/robots.txt`.** On org hosts the Worker (and the dashboard bridge) sends both to `apps/sites`, which builds them from the snapshot (pages with `access = 'learners'` or `noindex` stay out) plus published posts. For an org without a published site `apps/sites` answers the fallback and the dashboard serves them as before (its `static/robots.txt`; it has no sitemap route). The admin host keeps the dashboard's `static/robots.txt`. Both names stay in the reserved list, so no page can take them.
- **Deployment.** `apps/sites` is one more service: a Render service and a Docker image, a `docker-compose` entry for self-hosters, and a Worker origin variable. It needs only the API URL and the server key, no database access.

### API routes

Admin routes are mounted at `/site` (single root segment, per AGENTS.md). All are admin-only (`authMiddleware`, `orgAdminMiddleware`) and org-scoped: every `:pageId`, `:blockId` and `:revisionId` is resolved through the caller's org, and every course or post in a hand-picked list is checked to belong to that org. Public routes are anonymous and live under `/org-site`, next to the existing public course and OG routes (`apps/api/src/app.ts`, `apps/api/src/routes/org-site/`), not next to the admin routes.

| Method | Path | Purpose |
| --- | --- | --- |
| GET | `/site` | Site (theme, draft chrome) and page list for the current org; creates it from `landingpage` on first call |
| PUT | `/site/theme` | Update theme preset and overrides (plan-gated presets) |
| PUT | `/site/chrome` | Update draft header, announcement and footer |
| POST | `/site/pages` | Create page (blank, from a page template, or duplicate) |
| GET | `/site/pages/:pageId` | Page with draft document |
| PUT | `/site/pages/:pageId` | Save draft document (`expectedVersion` required; 409 on conflict) |
| PUT | `/site/pages/:pageId/settings` | Title, slug, SEO, nav, access |
| DELETE | `/site/pages/:pageId` | Delete custom page (system pages rejected) |
| PUT | `/site/pages/:pageId/blocks/:blockId/items` | Replace the draft's hand-picked courses for a Course grid (published picks change only on publish) |
| PUT | `/site/pages/:pageId/blocks/:blockId/post-items` | Replace the draft's hand-picked posts for a Posts block |
| GET | `/site/checks` | Pre-publish checks |
| POST | `/site/publish` | Publish all or listed pages; creates a revision |
| GET | `/site/revisions` | Version history |
| POST | `/site/revisions/:revisionId/restore` | Copy a revision into drafts |
| GET / PUT | `/site/redirects` | List and replace redirects |
| POST | `/site/templates/apply` | Apply a theme or a starter kit (`mode: 'theme' \| 'replace'`) |
| POST | `/site/preview-token` | Signed preview link |
| GET | `/site/forms/submissions` | Submissions inbox (filter, paginate, CSV) |
| GET | `/org-site/site/page` | **Public**: published page, chrome, theme and resolved data blocks for `siteName` or `organizationId` and `path`, or the redirect target. A page with `access = 'learners'` returns only to a signed-in member of the org (otherwise 403 `SITE_LEARNERS_ONLY`). `/org-site/site/post`, `/course`, `/course-enrollment`, `/preview` and `/post-preview` serve posts, the course template data, enrolment state and signed previews |
| GET | `/org-site/site/sitemap` | **Public**: published, indexable paths for `siteName` |
| POST | `/org-site/forms/:pageId/:blockId` | **Public**: submit a form (honeypot, per-IP and per-form rate limit, schema from the published block) |
| CRUD | `/site/posts…` | Phase 4 |

The form endpoint is called by the browser (through `/proxy` on org hosts), not by a SvelteKit form action. Calls from the dashboard server carry `PRIVATE_SERVER_KEY`, which skips the global rate limiter and hides the visitor's IP. Use `createRateLimiter` keyed on IP plus form id with `failClosed: true`, so a Redis outage does not remove the limit, and cap field count, field length and body size. The service re-checks that the page is published, the org is not restricted and the plan still allows forms. A submission never overwrites an existing `organization_contacts` row.

Layering follows AGENTS.md: zod in `packages/utils/src/validation/site/`, queries in `packages/db/src/queries/site/`, services in `apps/api/src/services/site/`, routes in `apps/api/src/routes/site/`, and dashboard types and API classes in `apps/dashboard/src/lib/features/site/`. Each route returns a single response type.

### AI and MCP

MCP tools in `packages/mcp/src/tools/site.ts`, registered next to `registerLandingPageTools`: `list_site_pages`, `get_site_page`, `create_site_page`, `insert_site_blocks` (at a position), `update_site_block`, `remove_site_block`, `set_site_theme`, `update_site_page` (title, slug, SEO, navigation, access), `get_site_chrome` and `set_site_chrome` (header, announcement, footer and the other site-wide parts) and `get_site_checks` (the pre-publish checks). MCP tools call the public API, so each one needs a `/public-api/v1/site/…` route (`apps/api/src/routes/v1/site/`, services in `apps/api/src/services/v1/site/`) that calls the same `saveDraft` service as the dashboard routes, plus a narrow API-key scope, entries in `packages/utils/src/plans/automation.ts` and `apps/api/src/middlewares/v1-mcp-usage.ts`, OpenAPI tags and summaries, and an MCP package release. All writes are drafts through `saveDraft` with the same schema, so AI output can never publish. Publishing stays a human action in v1. `buildAgentTools` in `packages/core/src/services/agent/chat-tools.ts` is built per course, so the site tools live in their own org-scoped tool set, `buildSiteAgentTools` (`apps/api/src/services/site/agent-tools.ts`), which calls the same public-API services. The in-app **Site assistant** (`POST /agent/site-chat`, org admins only, `apps/api/src/services/agent/site-assistant.ts`) streams a chat with those tools from a panel in the editor (`apps/dashboard/src/lib/features/site/components/assistant/`). It charges the org's AI allowance like the course assistant, recording spend against the nil course id. Before each request the editor saves pending edits, the workspace is inert while the assistant works, and the editor reloads the working copy after each write tool, so local and assistant edits cannot conflict. The conversation is not persisted. One guide, `SITE_BUILDER_AGENT_GUIDE` (`packages/utils/src/site-builder/agent-guide.ts`), explains how sites are built: the MCP server sends it as server instructions and the assistant puts it in its system prompt, and an MCP test fails if it names a tool the server does not register. Public API and MCP changes follow `skills/public-api-review/SKILL.md`.

### Frontend plan

`apps/dashboard/src/lib/features/site/`:

- `api/site.svelte.ts` and `api/site-page.svelte.ts` (BaseApiWithErrors), with types inferred in `utils/types.ts`.
- `editor/`: an editor store holding the draft document as `$state`, a command stack for undo and redo (every mutation is a command: insert, move, update props, delete), selection and breakpoint state, and an autosave queue with offline `localStorage` fallback.
- `editor/canvas-bridge.ts`: the editor side of the postMessage bridge to the preview iframe. The preview runs on the `apps/sites` origin, so the bridge is cross-origin and checks both origin and source. The message contract lives in `packages/utils/src/validation/site/preview-bridge.ts` and is described in `PREVIEW_BRIDGE.md` next to it. Editor to preview: `draft:update`, `draft:reload`, `select`, `hover`, `locks`. Preview to editor: `ready`, `node:select`, `node:hover`, `selection:rect` (places the floating toolbar), `inline:commit` (text edited in place).
- Drag and drop: `svelte-dnd-action` for the layers tree and repeaters. Planned: canvas pointer dragging with drop-target computation inside the iframe; the bridge has no drag messages yet, so canvas moves use the toolbar and the layers tree. Keyboard alternatives (move up and down, cut and paste) for accessibility.
- All copy goes through translation keys in `en.json`, with the other locales updated by `pnpm translate`. Translatable defaults for new blocks are looked up at insert time and stored as the author's text, never as keys.

## Implementation Order

1. **Schema and contracts** (this branch, Layer 1). Tables in one migration; `ZSitePageDocument`, per-block contracts, theme, chrome, page and snapshot schemas in `@cio/utils`; the reserved-slug constant and its test; queries in `@cio/db`. Before merge, confirm the new journal entry's `when` is later than every entry on `origin/main` (AGENTS.md, Database migrations). Verify with `pnpm --filter @cio/utils build && pnpm --filter @cio/db build`.
2. **Renderer and core blocks** in `@cio/ui`: page renderer, chrome, token contract, and the blocks. Each theme's existing nav, hero, course card and footer become that theme's default variant of the Header, Hero, Course grid and Footer blocks through adapters. New shared blocks use one component with a per-theme class-token map (like `course-tokens`) and base defaults. Each block ships with a Storybook story. Verify with `pnpm --filter @cio/ui build`, `pnpm --filter @cio/ui prefix:check` and `svelte-check`.
3. **Migration converter.** `landingpage` to site plus a HOME document per theme, with a parity test per theme that renders old and new and compares the DOM structure. Each theme's `org.svelte` section order becomes its starter document. Lazy on the first admin `GET /site` (insert with `ON CONFLICT (organization_id) DO NOTHING`), plus a backfill script. Nothing public changes until the org first publishes.
4. **API**: services, routes, checks, publish, revisions, redirects, preview tokens, and the anonymous `/org-site/site/*` read endpoints that `apps/sites` calls. Verify with `pnpm --filter @cio/api^... build && pnpm --filter @cio/api build`.
5. **`apps/sites` and public rendering.** Scaffold the app (`kit.appDir = '_site'`, adapter-node, Dockerfile, compose entry, Render service). It reads the snapshot through the API, renders pages with the shared renderer, fetches session state client-side, and adds SEO, JSON-LD, sitemap, robots, the CSP and the fall-through to the dashboard for unpublished orgs. Then the tenant-router split (platform paths versus the rest, `/_site`, `/` by cookie, edge cache rule) and the dashboard bridge in `hooks.server.ts` (proxy non-platform paths before the auth gate, anchored `/api` check). Add the per-org editor flag in `organization.settings`.
6. **Editor**: top bar, layers, add panel, canvas bridge, preview route, inspector generator, theme and navigation panels, autosave, undo, publish, history. Then retire the old editor for flagged orgs.
7. **Academy data blocks and the course page template.** Move `/courses` and `/course/[slug]` to `apps/sites` once the catalogue and course template blocks are the real pages.
8. **Forms** (block, public `/org-site` endpoint, inbox, `site.form.submitted` in `WEBHOOK_EVENT_TYPES`, `form_submit` in the tracking taxonomy).
9. **AI and MCP tools** (public API routes first, then MCP tools, then an org-level agent context).
10. **Posts** (Phase 4, its own migration).
11. **Starter kits** (Career academy and others), then remove the flag and migrate all orgs. Custom domains through the Worker come after this.

Verify the dashboard after steps 5 to 11 with `pnpm --filter @cio/dashboard^... build && pnpm --filter @cio/dashboard build`, and `apps/sites` with its own build once it exists. Run `pnpm format:check` before every commit.


## Acceptance Criteria

1. An owner can reproduce the Uptrail home page (`prototypes/site-builder/public-home.html`) using only the editor UI, including the mega-menu, logo strip, programme grid bound to real courses, testimonials, community split, dark employer band, CTA band and footer.
2. Blocks can be added from the library by drag and by click, reordered by drag on the canvas and in Layers, duplicated, hidden per device and deleted, and each action can be undone and redone.
3. Every block renders correctly in all 11 themes, and switching theme never changes document content (verified by a Storybook matrix and a test that diffs the document before and after).
4. Each existing org's migrated home page renders the same sections, in the same order, with the same content as before migration, for all 11 themes.
5. Visitors never see draft changes. Publish creates a revision. Restore copies a revision into the draft without publishing.
6. Two admins saving the same page: the second save gets a 409 and the conflict banner, and no data is lost.
7. Custom pages cannot use reserved slugs, and a test fails when a top-level route directory is missing from the reserved list. `/courses`, `/course/[slug]`, `/lms` and the auth routes behave exactly as today. A signed-out visitor can open a custom page on a subdomain (through the Worker), on a custom domain and on a self-hosted install (through the dashboard bridge), and a path such as `/blog/api-testing-guide` is not treated as an API request.
8. Data blocks show only published items from the current org, and unpublished hand-picked items are dropped at render and flagged in checks.
9. Form submissions are stored, create the `organization_contacts` row when none exists, fire the webhook event, and are rate-limited and honeypot-protected. The submit endpoint accepts only fields defined in the published block.
10. No tenant-authored script executes on the org origin. The HTML block runs in a sandboxed iframe (`sandbox="allow-scripts allow-forms allow-popups"`, no `allow-same-origin`). Link values pass `isAllowedHref`, the document passes `containsDisallowedHrefs` as a backstop, and rich text is sanitised server-side with `isomorphic-dompurify`. The HTML block is served from its own endpoint with a `sandbox` CSP header, so the page CSP does not decide what runs inside it.
11. Basic plans are limited to one page and the Quartz theme, and plan gates are enforced in the API, not only the UI.
12. A published template starter scores ≥ 90 Lighthouse performance and ≥ 95 accessibility on mobile.
13. Agent and MCP tools can create a page and insert blocks. Their writes land in drafts only and pass the same validation.
14. All copy uses translation keys, and every new `@cio/ui` component has a Storybook story.
15. Zero regression on existing features: course landing pages (including the editor at `(app)/courses/[id]/landingpage`), the learner menu and auth action, enroll and public lesson pages, featured courses and the public API featured-courses endpoint, custom domains, the OG image route, page meta tags, the student home redirect, and `PUT /organization` for orgs that have not published from Site Builder behave as before. Known gap: the course hero video (`course.metadata.heroVideo`) is not shown yet on course pages served by `apps/sites`.
16. Embed and Video blocks load under the production CSP: the booking and embed hosts are in `siteEmbedFrameSrc` in `apps/sites/svelte.config.js`, and the YouTube and Vimeo player hosts come from the cloud defaults in `csp-domains.js` (self-hosted installs add them with `CSP_FRAME_SRC_DOMAINS`).
17. Meta tags, the OG tagline and JSON-LD of a published site come from Site Builder content, not from the stale `organization.landingpage`.

## Risks and Mitigations

| Risk | Mitigation |
| --- | --- |
| Scope: this is a large product | Ship in phases behind a per-org flag. Phases 1 to 6 alone (pages, blocks, editor, publish) already beat today's editor and unblock Uptrail-class sites. |
| Migration changes how existing sites look | Per-theme converter with DOM parity tests; `landingpage` kept as the source of truth until the org first publishes from Site Builder; `apps/sites` falls through to the dashboard for unpublished orgs. |
| Theme × block matrix explodes (11 themes × 35 blocks) | Each theme's `vars.ts` is the base token layer and site overrides sit on top. Shared blocks use one component with a per-theme class-token map and base defaults. Only Header, Hero, Course grid and Footer keep per-theme variants (the existing components, through adapters). The Storybook matrix catches regressions. |
| Editor and public render drift | One renderer in `@cio/ui`, used by `apps/sites` and by the dashboard preview iframe. The canvas is the real page. |
| A second app to build, deploy and run | One Dockerfile and one Render service, no database access (API URL and server key only), a compose entry for self-hosters. CI builds it with the dashboard. |
| The Worker sends a platform path to `apps/sites` (or the reverse) | One shared reserved list drives the Worker, slug validation and the route-directory test. A test checks the Worker's prefixes against it, and an end-to-end check covers `/login`, `/lms`, `/course/x/enroll`, `/api/auth/*` and a custom page. |
| Hosts that skip the Worker (custom domains via Approximated, self-hosted) | The dashboard hooks proxy non-platform paths to `apps/sites`, before the auth gate, with a test for a signed-out visitor and for a path that contains `/api`. Custom domains through the Worker are deferred. |
| The header differs between site pages and `/courses` until those move | Accepted for the first release and documented. Step 7 moves both to `apps/sites`. |
| Signed-in header state appears after hydration | The header space is reserved so nothing shifts, and the learners-only pages check the session on the server. |
| Stale pages after publish | The snapshot is read uncached on every request and publish changes the Redis data-block key at once, so a publish shows on the next request. Course changes show within the 60-second data-block TTL. HTML is not edge-cached today; turning that on needs a session-cookie bypass and a purge on publish (see Caching). |
| Owners build inaccessible or slow pages | Structured layouts, required alt text, contrast warnings in checks, lazy-loaded images, no free-form positioning, and node and size limits. |
| XSS through rich text, links, custom CSS or HTML | Server-side sanitisation, href scheme validation, sandboxed HTML block, custom CSS stripped of `@import` and `url(javascript:)` and scoped under the site root, CSP unchanged. |
| Concurrent edits overwrite work | Optimistic `draftVersion` lock with a 409 and conflict banner; autosave queue; local backup. |
| Route collisions with platform pages | Shared reserved-slug constant checked on create and rename, and a test that fails when a top-level route directory or static file is missing from it. |
| Revisions grow large | A revision stores a page's document and picks only when its content hash changed since the newest revision, plus a hash per page. Retention (7 days or 1 year) is not built; the cleanup job in `apps/jobs` must keep or re-inline any document a retained revision references by hash (see Revisions). |
| CSP blocks embeds, fonts or tenant scripts | Allowlist additions ship with each block, the HTML block runs from its own sandboxed endpoint, and a CSP test covers each embed block. |
| Spam on public forms | Honeypot, per-IP and per-form rate limit, server-side schema from the published block; Turnstile as a follow-up. |
| AI writes break pages | Same zod validation as the editor, drafts only, and the human publishes. |


## Open Questions for Product Review

These came out of the engineering review and need a product decision before Phase 1 starts. Each one changes scope.

1. **Forms overlap.** `prd/forms-product` (draft) plans standalone public forms on the exercise question engine. Do we ship the minimal Form block here and migrate it later, or make the Form block a thin wrapper over that product?
2. **Plan downgrade.** When an org drops to Basic, does a published multi-page site freeze, unpublish its extra pages, or stay read-only? Does "one page on Basic" mean HOME only, with the platform pages (catalogue, course template, 404) always included?
3. **Learning paths.** Learning paths have shipped (`learning_path` table, `/learning-path` admin API, public `/learning-paths` pages), but Site Builder has no Learning paths block, `path` link kind or pick column. Is that block, with a `learning_path_id` on `site_block_item`, a follow-up to this PR, or part of v1?
4. **Third-party widgets.** Uptrail runs a WATI chat widget. With no tenant JavaScript, owners only get the floating contact button and iframe embeds. Is that enough for v1, or do we add an allowlisted widget block (Cal.com, WATI, Calendly)?
5. **Consent banner.** Opt-in or opt-out by default? Does it gate PostHog and Umami as well as ClassroomIO's own tracking?
6. **Learners-only pages.** Does a non-member see a sign-in prompt, a join prompt or a 404? Do these pages show in navigation for signed-out visitors?
7. **Self-hosted.** On self-hosted installs the single org shares a host with the dashboard, so custom slugs compete with every dashboard route. Does self-hosted get Site Builder at launch?
8. **Old editor retirement.** How long does the old editor stay available for orgs that never publish from Site Builder, and what happens to `featuredCourse` and the Embed section for them?
9. **Fonts.** Hotlink Google Fonts (allowed by the current CSP) or self-host a curated set, which is better for UK and EU privacy? Uploaded fonts raise licensing as well as CSP questions.
10. **Block default copy.** When an owner inserts a block, is the English sample copy translated and stored as their own text, or shown as a localised placeholder that disappears when they type?

The full engineering review, including 14 medium and 12 low findings with suggested fixes, is in [`engineering-review.md`](engineering-review.md). The medium items cover revision size and retention, slug-rename rewrites, legacy `landingpage` writes after publish, tenant isolation for hand-picked items, custom CSS parsing, analytics page kinds, and docs updates.
