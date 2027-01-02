---
name: Pages as Content Layer (Customer Education)
overview: For B2B SaaS customer education, Pages is the shared content primitive — write once, reuse in courses, catalog, blogs, cohorts, and learning paths. Editing a page updates every reference. Solves slow content creation and “product changed, update every course.” Library search and URL bookmarks remain supporting slices.
todos:
  - id: prd-review
    content: Align on Pages vs Media vs lesson ownership; confirm catalog/blog wait on landing-page primitives
    status: pending
  - id: land-pages-workspace
    content: Merge Pages workspace (#699) so kb_page exists on main
    status: pending
  - id: fix-public-page-reader
    content: Public Page page called /org-site/note instead of /org-site/kb, so every public Page URL 404'd
    status: done
  - id: reusable-page-lessons
    content: Live-link a Page into many course lessons; edit once, apply everywhere (intro/outro)
    status: pending
  - id: usage-graph
    content: Show where a Page is used (courses, paths, cohorts, landing, blog)
    status: pending
  - id: unified-search
    content: Org/LMS/academy search across Pages, courses, paths, and library assets
    status: pending
  - id: catalog-one-off-lessons
    content: Public/LMS catalog filter by lesson (Page), course, or learning path
    status: pending
  - id: pages-as-blog
    content: Landing-page section that renders selected Pages as blog posts
    status: pending
  - id: pages-in-cohorts
    content: Attach Pages as cohort materials (paths deferred — no learning-path product exists yet)
    status: pending
  - id: page-freshness
    content: Steward plus review-due dates so CE teams can triage which Pages a release invalidated
    status: pending
  - id: pages-through-channels
    content: Expose Pages through the public API, MCP, course widget, and AI tutor retrieval
    status: pending
  - id: url-bookmarks
    content: URL bookmarks in Media for non-Page resources (help pages, vendor links)
    status: pending
isProject: true
---

# Pages as the Content Layer — Customer Education PRD

## Status

- **Draft** — 2026-09-09
- **ICP:** B2B SaaS **customer education** (CS / CE / product marketing at product-led companies)
- **Depends on:** Pages workspace on `main` ([PR #699](https://github.com/classroomio/classroomio/pull/699))
- **Build sequencing:** [`implementation-plan.md`](./implementation-plan.md) — phase-by-phase spec, verified against the code on the Pages branch
- **Strategy feedback:** [`strategy-review.md`](./strategy-review.md) — what to cut, what to promote, and why reuse alone is not customisability
- **Related problem (cross-cutting, not unique to this PRD):** When the **product changes**, courses go stale. Pages-as-source-of-truth is how we attack that — one page, many courses.

---

## Marketing use case

**Who:** Customer education, CS, and product marketing at a B2B SaaS company. They run an academy for customers (onboarding, product 101, admin/cert tracks) and also need help pages, changelog posts, and one-off guides.

**The mess today:** Every time Billing or SSO changes, someone hunts through courses, Intercom, and a blog to paste the same update. The intro lesson is copy-pasted into five courses. A “how to invite your team” page either lives inside a full course nobody finishes, or in a help center the academy doesn’t know about.

**The unlock:** **Write it once as a Page. Use it everywhere. Change it once.**

A Page is the source of truth. Courses, the academy catalog, the blog, cohorts, and learning paths only *point* at it — they don’t own a copy.

| They write | They place it |
| --- | --- |
| “Welcome to Acme” | Intro lesson in every course |
| “Set up SSO” | Catalog lesson *and* step 3 in Admin Cert |
| “What’s new in Billing” | Blog on the landing page *and* a lesson in Product 101 |
| “How this cohort works” | Cohort materials, not a dummy course |

When product ships, they edit the SSO Page. Onboarding, the cert path, and the public page update together. No CMS, no duplicate lessons, no stale academy.

**One line:** *Your academy stays current because the lesson, the help page, and the blog post are the same page.*

**Not this:** A second wiki next to the LMS. Pages *are* the content layer the academy is built from.

---

## Positioning

ClassroomIO is a **customer academy** for SaaS, not a generic corporate LMS.

Content creation should be **fast**: write a Page, drop it into onboarding, admin cert, and a changelog blog without rewriting three lessons.

**Pages** are the authored page (Notion-like). **Media** stays files, video, and URL bookmarks. **Courses / paths / cohorts / landing page** are **distribution** — they reference Pages; they do not own a copy of the prose.

```
                    ┌─────────────┐
                    │    Pages     │  write / version / share
                    └──────┬──────┘
           ┌───────────────┼───────────────┬──────────────┐
           ▼               ▼               ▼              ▼
      Course lessons   Landing catalog   Blog section   Cohort / path
      (intro, outro,   (filter lessons   (same Page,     (guide, intro)
       reusable)        / courses /       blog chrome)
                        paths)
```

---

## Problems we are solving

| Pain (SaaS CE) | Today | Target |
| --- | --- | --- |
| Same intro/outro copied into every course | Duplicate lesson JSON | One Page, many lesson references |
| Product UI/copy changes | Hunt every course and paste | Edit the Page; all courses update |
| Help page vs course vs blog | Three tools (Intercom, LMS, CMS) | One Page, different **surfaces** (lesson, catalog, blog, cohort) |
| Learners only browse **courses** | Can’t find a single “SSO setup” page | Catalog filter: **lessons (Pages) / courses / paths** |
| Cohort needs a one-pager | Stuff it into a dummy course | Attach a Page to the cohort |

Faster creation is a consequence: authors write **once** and compose academies from Pages + video + exercises.

---

## Personas

| Who | Job |
| --- | --- |
| **Customer education lead** | Onboarding + product 101 + admin tracks that stay current when PM ships |
| **CS / success** | Point customers at one SSO guide used in the academy, a blog, and a cohort |
| **Learner (customer)** | Filter “all learning” by a single lesson, not only full courses |
| **Author** | Reuse “Welcome to Acme” across every product line course |

---

## Principles

1. **Pages are the primitive.** A lesson *can be* a Page. A blog post *can be* a Page. A cohort guide *can be* a Page.
2. **Reference, don’t copy.** Change the Page → every attached surface updates.
3. **Surfaces have chrome, not content.** Course player, blog layout, catalog card, cohort sidebar wrap the same `kb_page`.
4. **Presentation is a Page setting + placement**, not a new content type. Example: `appearance: lesson | kbPage | blog` (names TBD) plus where it is mounted.
5. **Media is not prose.** PDFs, videos, and **URL bookmarks** (external help centers) live in Media and can also be referenced — secondary to Pages for this ICP.
6. **Product-change updates** are the same mechanism: the “What’s new in Billing” Page is the lesson in three courses.

---

## Capabilities

### 1. Reusable Page lessons (P0)

**Story:** Introductory lesson (or shared outro) used in every course. Edit once.

**Behavior**

- In course builder: **Add lesson → From Page** (create new Page or pick existing).
- Lesson row stores `kb_page_id` (and optional local title override). Body always from the Page.
- Same Page in Course A and Course B; progress is **per course enrollment**, not global.
- Page editor shows **Used in:** Course A · Lesson 1, Course B · Lesson 1.
- Convert-to-course remains for “this tree becomes a new course outline.” Reuse is **link**, not convert.

**Acceptance**

- [ ] One Page embedded in two courses; edit heading; both player views update.
- [ ] Removing the lesson from a course does not delete the Page.
- [ ] Deleting/archiving a Page in use: warn with usage list.

### 2. Catalog: one-off lessons on the academy (P1)

**Story:** Customers open **Courses** or **All learning** and filter by **individual lessons**, **courses**, or **learning paths**.

Some Pages are **standalone** (SSO how-to, “Invite your team”) — not only a step inside an 8-lesson course.

**Behavior**

- Page flag or placement: **Show in catalog** (and visibility: public / enrolled / logged-in).
- Catalog types: `course` | `path` | `lesson` (Page).
- Card: title, excerpt, duration estimate (optional), tags.
- Opening a catalog lesson uses academy chrome (not the full Pages workspace).
- Optional: still attach that Page inside a course **and** list it standalone.

**Acceptance**

- [ ] Filter All learning → Lessons shows only catalog Pages the visitor can access.
- [ ] Same Page can appear as a catalog lesson and as a step in a course.

### 3. Pages as blog posts (P1)

**Story:** Landing page has a **Blog** (or Changelog / Resources) section. Posts are Pages, not a second CMS.

**Behavior**

- Landing section: **Pages collection** with layout `blog` (title, date, author, cover, excerpt).
- Author picks Pages (or a Pages folder / tag).
- URL: `/blog/[slug]` or `/resources/[slug]` mapping to the Page slug.
- SEO: title, description from Page; `appearance = blog` for typography/date.
- No separate `blog_post` table in v1 if Page + placement is enough.

**Acceptance**

- [ ] Publish a Page, add it to the blog section, it renders as a page on the academy.
- [ ] Updating the Page updates the blog post.
- [ ] Unpublished / private Pages never appear on the public landing page.

### 4. Pages on cohorts and learning paths (P1)

**Story:** Cohort gets a single onboarding guide. A path mixes courses and a “Start here” Page.

**Cohort**

- **Materials:** attach Pages (intro, office-hours notes, program FAQ).
- Shown in cohort home / LMS for members — not buried as a fake course.

**Learning path** — deferred. No path entity exists to attach to; when one is specced, `path_item` should be heterogeneous (`course` | `kbPage` | `exercise`) from day one rather than repeating the course-only shape of `program_course` and `cohort_course`.

**Acceptance**

- [ ] Cohort members see attached Pages without enrolling in an extra course.

### 5. Unified search (P0 with reuse)

**Story:** CE lead and customers find the SSO Page whether they search the org, LMS, or academy.

- Org ⌘K: Pages + courses + paths + Media.
- LMS / academy: permission-aware Pages (catalog + enrolled course Pages) + courses + paths.
- Result type: Page vs Course vs Path vs File vs Link.

### 6. URL bookmarks (P2 for this ICP)

External help pages and dashboards remain **Media `kind = link`**, embeddable in lessons. **Do not** replace Pages. SaaS CE still lives in Intercom/pages sites; bookmarks are the bridge until content is rewritten as Pages.

Mostly built already: `assets.provider` includes `external_url` and `assets.is_external` exists, so this is adding `'link'` to the `AssetKind` Zod enum plus a media filter option — not a phase of work.

### 7. Product-change updates (cross-cutting)

Not a separate feature in v1. Mechanism:

- Canonical Page per concept (“Billing seats”, “SSO”).
- Courses/paths/blog/cohorts **reference** it.
- Optional later: “This Page is used in 12 lessons — notify authors” on save; AI “update this Page from changelog.” Out of v1 unless cheap.

---

## What we are not doing in v1

| Item | Notes |
| --- | --- |
| Zoho-style approval / mandatory read | Later; CE academy first |
| Second CMS for blogs | Pages + blog chrome only |
| Auto-sync product changelog → Page | Follow-up to product-change problem |
| Agent RAG knowledge base | Separate PRD |
| Learning paths product itself | There is **no** learning-path or path-item table yet (`program_*` is legacy, `cohort_*` links courses only), so Page-as-path-item moves to a paths PRD. Cohort materials stay in scope |
| Duplicating Media Manager | Files/video stay there |

---

## Phasing (after #699)

Order matches **faster creation + stay in sync**, then **distribution**.

| Phase | Ships | CE claim |
| --- | --- | --- |
| **0** | Pages workspace on `main` | Authors have a place to write |
| **1** | Reusable Page lessons + usage graph | “Intro in every course, edit once” |
| **2** | Unified search (Pages in org/LMS/academy) | “Find the SSO guide anywhere” |
| **3** | Catalog one-off lessons + filters | “All learning: lessons / courses / paths” |
| **4** | Blog section from Pages | “Resources without WordPress” |
| **5** | Cohort materials + path items | “Guide for this cohort / this path” |
| **6** | URL bookmarks + bulk import | Bridge from old help center |

**Phase 1 is the wedge.** Catalog/blog/cohorts are the same primitive on more surfaces.

---

## Data model (illustrative)

```
kb_page                          -- already
  appearance: 'page' | 'lesson' | 'blog'   -- optional
  show_in_catalog: boolean

kb_page_placement (
  kb_page_id,
  surface,        -- 'lesson' | 'catalog' | 'blog' | 'cohort' | 'path'
  target_id,      -- lesson_id | cohort_id | path_id | landing_section_id
  position,
  title_override  -- nullable
)
```

Lesson row: `kb_page_id` nullable. If set, player renders that Page as the lesson body (plus existing video/exercises as siblings if needed — **open question**: Page-only lesson vs Page as one material tab).

Usage query: all `kb_page_placement` + `lesson.kb_page_id` for the Page editor sidebar.

---

## Open questions

1. **Page-only lesson vs material tab:** Is a reusable intro a **whole lesson** (replaces note/video tabs) or a **material** next to video? Recommend **whole lesson type `kbPage`** plus optional video on the same lesson if we already allow mixed materials.
2. **Progress:** Settled for courses — `lesson_completion` is unique on `(lesson_id, profile_id)` and each course keeps its own `lesson` row, so two completion records fall out with no extra work. Still open: whether a catalog one-off (no lesson row) needs its own “read” record.
3. **Blog URL vs Page public URL:** `/blog/sso` vs `/kbPage/sso` — one canonical, the other redirect?
4. **Who can attach:** tutors vs admins for blog/catalog (recommend admin for public surfaces).
5. **Landing filters:** New “All learning” page vs extend existing courses list?

---

## Success metrics

- Reuse: % of courses with ≥1 shared Page lesson (intro/outro).
- Time-to-update: edit one Page, N courses reflect it (qualitative + usage count).
- Catalog: visits to standalone Page lessons vs full courses.
- Blog: public Page views from landing section.

---

## Related

- [content-library-lms-bridge](../content-library-lms-bridge/README.md) — stub pointing here
- [notes-sidebar](../notes-sidebar%20%5BDONE%5D/README.md) — Pages workspace (done, pending #699 → main)
- [notes-comments](../notes-comments%20%5BDONE%5D/README.md) — inline comments (done)
- [website-customer-ed-positioning](../website-customer-ed-positioning/README.md) — marketing wedge
- [pages-kb](../pages-kb/README.md) — Zoho-style governance (later)
- [programs](../programs%20%5BDONE%5D/README.md) — paths/programs primitive
- [media-manager](../media-manager%20%5BDONE%5D/README.md) — files/video/links

---

## Next steps

1. Land **#699**.
2. Spec Phase 1 (lesson `kb_page_id`, picker, usage graph) as `implementation-plan.md`.
3. Decide catalog vs blog next for the public academy (both are placements).
