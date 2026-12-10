# Docs Sidebar & Hierarchy PRD

> **Location:** `prd/docs-sidebar [DONE]/README.md`

## Status

- **Done** — implemented on `cursor/docs-foundation-6d09` (PR **#715** merged into **#699**). Not on `main` until #699 lands.
- Product was later renamed **Docs → Docs** on that branch (`org_doc`, `/org/.../docs`).
- Follow-on: [docs-content-layer](../docs-content-layer/README.md) (reuse, catalog, blog — not started).

## Progress

| Phase | Scope | Status |
| --- | --- | --- |
| **1** | Schema + DB queries + access control | ☑ |
| **2** | API routes (tree, favorites, share, trash) | ☑ |
| **3** | Sidebar UI (sections, tree, footer) | ☑ |
| **4** | Editor SUB-PAGES block + create child | ☑ |
| **5** | Search modal (⌘K) + tag filter | ☑ |
| **6** | Individual share UI in share dialog | ☑ |
| **7** | **Templates page** (course-structure templates, replaces modal) | ☑ |

---

## Purpose

Redesign the org workspace **docs list sidebar** to match a Notion-style navigation pattern:

- Hierarchical **docs-with-children** (sub-pages), not separate folders
- Fixed sections: **Favorites**, **Private**, **Shared with me**, **Workspace**
- **Search modal** with text + tag filter (not inline sidebar filters)
- **Trash** with restore and permanent delete
- **Per-user favorites** (so students can favorite team docs)
- **Individual share** grants for "Shared with me"
- **Templates page** — full-page course-structure starters (not the current modal/browser)

This PRD is written so another agent can implement without prior conversation context.

---

## Problem Statement

The current docs sidebar (`doc-list-sidebar.svelte`) uses:

- All / Mine / Shared **tabs**
- Inline **search** + **tag dropdown**
- **Date-bucket** sections (Pinned, Previous 7 days, etc.)
- **Flat list** — no parent/child tree
- Global **`is_pinned`** on the doc row (not per-user)
- **No** individual share model (only `visibility: team | private | public`)
- **No** trash UI (soft delete exists but docs are unrecoverable in UI)
- Amber selection highlight; templates mixed into filter area
- **Templates:** small modal (`KbPageTemplatesBrowser`) with weak built-ins (Blank, TOC, meeting docs) — **replace with dedicated Templates page**

The product goal is a cleaner, Notion-like sidebar where containers are docs with sub-pages, team docs live under Workspace, personally shared docs appear under Shared with me, and **course planning starts from a beautiful Templates page** that seeds a doc tree (parent + module sub-pages).

---

## Reference mockup (target UX)

```
┌─────────────────────────┐
│  🔍 Search        ⌘K    │
│  + New doc             │
├─────────────────────────┤
│  ▼ FAVORITES            │
│    ★ Grading Rubric     │
├─────────────────────────┤
│  ▼ PRIVATE              │
│    ▶ Course Outline     │  ← parent doc (expandable)
│      Module 1           │  ← child (indented)
│      Module 2           │
│    Onboarding Checklist │
│    Lecture Docs — W4   │
├─────────────────────────┤
│  ▼ SHARED WITH ME       │
│    Faculty Meeting Docs│
├─────────────────────────┤
│  ▼ WORKSPACE            │
│    Codex Academy Handbook│
│    Academic Calendar    │
├─────────────────────────┤
│  Templates              │  ← navigates to /docs/templates (active highlight)
│  Trash                  │
└─────────────────────────┘
```

**Templates page** (main content when footer Templates is selected):

```
┌──────────────────────────────────────────────────────────────────────────┐
│  Start a new course                                                      │
│  Pick a template to pre-fill the module structure for the kind of       │
│  course you're building — everything stays editable after.               │
│                                                                          │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                      │
│  │ 🚀 gradient │  │ 🎥 gradient │  │ 🛠 gradient │                      │
│  │ Cohort      │  │ Self-Paced  │  │ Single      │                      │
│  │ Bootcamp    │  │ Video Course│  │ Workshop    │                      │
│  │ description │  │ description │  │ description │                      │
│  │ 4 modules   │  │ 5 modules   │  │ 4 modules   │                      │
│  │[Use template]│  │[Use template]│  │[Use template]│                      │
│  └─────────────┘  └─────────────┘  └─────────────┘                      │
│  ┌─────────────┐  ┌─────────────┐  ┌─────────────┐                      │
│  │ Semester    │  │ Cert Prep   │  │ Blank       │                      │
│  │ Course      │  │             │  │ Course      │                      │
│  └─────────────┘  └─────────────┘  └─────────────┘                      │
│                                                                          │
│  ── Your templates (optional section below grid) ──                      │
│  Org-saved doc templates (is_template) as smaller cards                 │
└──────────────────────────────────────────────────────────────────────────┘
```

**Doc detail (main panel)** also shows:

- Title + visibility subtitle (`Private · only visible to you`)
- Tags row on the doc (unchanged — tags stay on doc, not in sidebar)
- Body content
- **SUB-PAGES** section listing direct children as navigable cards

**Explicitly NOT in sidebar:**

- COURSES section (removed — do not show converted courses block)
- All / Mine / Shared tabs
- Inline tag filter dropdown
- Date-based groupings (Previous 7 days, etc.)
- Custom per-doc emoji/icons (v1)

---

## Confirmed product decisions

| # | Topic | Decision |
| --- | --- | --- |
| 1 | **Favorites** | Pin = favorite. Favorited docs appear **only** under FAVORITES, **not** duplicated in PRIVATE. Use **per-user** favorites table. |
| 2 | **Hierarchy** | Docs with children via `parent_id`. **Unlimited depth**. No folder entity. |
| 3 | **Workspace** | Section = docs with `visibility = 'team'`. |
| 4 | **Shared with me** | Section = individual grants via `org_doc_share` where `visibility ≠ 'team'`. |
| 5 | **Tags** | Filter lives in **search modal** only (triggered by sidebar search click or ⌘K). |
| 6 | **Trash** | Soft delete → Trash view → Restore or Delete forever. |
| 7 | **Courses block** | **Removed** from sidebar entirely. |
| 8 | **Child visibility** | **Must match parent.** Enforced on create, move, and visibility change (cascade to descendants). |
| 9 | **Permissions** | Org members (admin/tutor) can **write** team docs. Students can **read** team/public org docs, **write** only own private docs, **favorite** any readable doc. Students cannot add/remove/reorder children on team docs. |
| 10 | **Icons** | Skip custom per-doc icons in v1 (generic doc/lock/globe only). |
| 11 | **Branch** | Build on PR **#715** (`cursor/docs-workspace-feedback-6d09`). |
| 12 | **Depth** | Unlimited nesting. |
| 13 | **Templates UI** | **Dedicated page** at `/org/[slug]/docs/templates` — **not** a modal/dialog. |
| 14 | **Built-in templates** | Replace current `DOC_BUILTIN_TEMPLATES` (blank/TOC/meeting) with **course-structure templates** (see below). |
| 15 | **Template apply** | Creates **parent doc + child sub-pages** (modules) using `parent_id` tree — not flat HTML-only content. |
| 16 | **User templates** | Org-saved templates (`is_template`) shown in **"Your templates"** section on the same page (secondary to built-ins). |

---

## User stories

| # | As a… | I want to… | So that… |
| --- | --- | --- | --- |
| 1 | Org admin/tutor | See my docs organized in a tree under Private | I can structure curriculum like Course Outline → modules |
| 2 | Org admin/tutor | Create a sub-page under the current doc | Child inherits context and visibility |
| 3 | Org admin/tutor | Publish a doc to Workspace (`visibility = team`) | All org members can read it |
| 4 | Org admin/tutor | Edit team docs in Workspace | I can maintain shared handbooks |
| 5 | Org admin/tutor | Share a private doc with a specific colleague | They see it under Shared with me |
| 6 | Org admin/tutor | Favorite important docs | I can find them quickly under Favorites |
| 7 | Student | Read Workspace docs | I can access org handbooks |
| 8 | Student | Favorite a team doc | It appears in my Favorites without mutating the doc for others |
| 9 | Student | Create my own private docs | I have personal space |
| 10 | Any user | Search docs by title/text and filter by tag in a modal | I can find docs without cluttering the sidebar |
| 11 | Doc owner | Delete a doc to Trash and restore it | Mistakes are recoverable |
| 12 | Doc owner | Permanently delete from Trash | I can free space when sure |

---

## Sidebar section rules

A doc appears in **exactly one** primary navigational section. **Favorited docs appear only in FAVORITES**, not duplicated elsewhere.

### FAVORITES

```
profile_id IN org_doc_favorite WHERE profile_id = current_user
AND doc is readable by current_user
AND deleted_at IS NULL
```

- Collapsible section header
- Ordered by `org_doc_favorite.created_at DESC` or doc `updated_at DESC`

### PRIVATE

```
owner_id = current_user
AND doc_id NOT IN current_user favorites
AND deleted_at IS NULL
AND is_template = false
AND origin = 'workspace'
```

- **Root docs only** (`parent_id IS NULL`) at top level; children nested recursively
- Expand/collapse: localStorage `docs-sidebar-expanded:{orgId}`

### SHARED WITH ME

```
EXISTS org_doc_share WHERE profile_id = current_user AND doc_id = doc.id
AND visibility != 'team'
AND owner_id != current_user
AND deleted_at IS NULL
```

### WORKSPACE

```
visibility = 'team'
AND origin = 'workspace'
AND is_template = false
AND deleted_at IS NULL
```

### Footer

- **Templates** → navigate to **`/org/[slug]/docs/templates`** (full page; sidebar footer item shows **active** state when on this route)
- **Trash** → `/org/[slug]/docs/trash`

**Do not** open `KbPageTemplatesBrowser` modal from the footer. Deprecate that component after Templates page ships.

---

## Templates page (dedicated route)

### Purpose

Replace the current `KbPageTemplatesBrowser` dialog and minimal built-ins (`blank`, `table_of_contents`, `meeting_docs`, `lesson_plan`) with a **marketing-quality full page** for starting structured course docs. Templates seed the **doc hierarchy** (parent + module children), aligning with SUB-PAGES and the sidebar tree.

### Route & layout

| Item | Value |
| --- | --- |
| URL | `/org/[slug]/docs/templates` |
| Svelte route | `apps/dashboard/src/routes/(app)/org/[slug]/docs/templates/+page.svelte` |
| Page component | `apps/dashboard/src/lib/features/docs/pages/doc-templates-page.svelte` |
| Shell | Same docs workspace layout: **sidebar stays visible**; main panel shows Templates page |
| Sidebar | Footer **Templates** row highlighted (`bg-primary/10`) when `page.url.pathname` ends with `/docs/templates` |

### Page copy (i18n)

| Key | English default |
| --- | --- |
| `docs.templates.page_title` | Start a new course |
| `docs.templates.page_subtitle` | Pick a template to pre-fill the module structure for the kind of course you're building — everything stays editable after. |
| `docs.templates.use_template` | Use this template |
| `docs.templates.modules_included` | {count} modules included |
| `docs.templates.your_templates_heading` | Your templates |
| `docs.templates.your_templates_description` | Docs you saved as templates for this organization. |
| `docs.templates.your_templates_empty` | Save a doc as a template to reuse it here. |

### Built-in course templates (v1)

Ship exactly **six** built-ins in a **responsive 3×2 grid** (3 cols desktop, 2 tablet, 1 mobile). Each card:

| Element | Spec |
| --- | --- |
| Top banner | ~120px tall; **CSS gradient** (unique per template); centered **emoji** (decorative, not per-doc icon system) |
| Title | `text-lg font-semibold` |
| Description | 2–3 lines muted body copy |
| Stat | `N modules included` |
| CTA | Full-width or card-footer **Use this template** button |

#### Template catalog

| ID | Title | Emoji | Gradient (example) | Modules | Description (EN) |
| --- | --- | --- | --- | --- | --- |
| `cohort_bootcamp` | Cohort Bootcamp | 🚀 | purple → blue | 4 | A structured, cohort-based sprint — everyone moves through it together, week by week. |
| `self_paced_video` | Self-Paced Video Course | 🎥 | blue → cyan | 5 | Async lessons students move through on their own schedule, wherever they are. |
| `single_workshop` | Single Workshop | 🛠️ | green | 4 | One focused live session — in, hands-on, and out in an afternoon. |
| `semester_course` | Semester Course | 🏛️ | red → yellow → orange | 6 | A full academic term with graded units and a midterm checkpoint. |
| `certification_prep` | Certification Prep | 📝 | teal → blue → purple | 4 | Exam-focused review, organized around a certification blueprint. |
| `blank_course` | Blank Course | ✨ | pink → red | 1 | Start from a single empty module and build the structure yourself. |

#### Module titles per template (child sub-pages)

Define in `apps/dashboard/src/lib/features/docs/utils/doc-course-templates.ts` (replaces `doc-builtin-templates.ts`):

**cohort_bootcamp** (4):

1. Week 1 — Kickoff & Goals
2. Week 2 — Core Skills
3. Week 3 — Projects
4. Week 4 — Demo & Retrospective

**self_paced_video** (5):

1. Introduction & Setup
2. Module 1 — Foundations
3. Module 2 — Practice
4. Module 3 — Advanced Topics
5. Wrap-up & Next Steps

**single_workshop** (4):

1. Pre-work
2. Session — Part 1
3. Session — Part 2
4. Follow-up & Resources

**semester_course** (6):

1. Unit 1
2. Unit 2
3. Midterm Review
4. Unit 3
5. Unit 4
6. Final Project

**certification_prep** (4):

1. Domain 1 — Core concepts
2. Domain 2 — Applied skills
3. Practice exams
4. Exam day checklist

**blank_course** (1):

1. Module 1

Parent doc gets optional intro `content` HTML (short placeholder paragraph). Children start with empty or minimal placeholder body.

### Apply template flow

1. User clicks **Use this template** on a card.
2. **API** `POST /docs/from-course-template` with `{ templateId: string }` (or extend `POST /docs` with `courseTemplateId`).
3. Server **in one transaction**:
   - Create root doc: `title` from template, `parent_id = null`, `visibility = private` (or org default), `owner_id = current user`
   - Create N child docs: `parent_id = root.id`, `sort_order = 0..N-1`, titles from template module list, same `visibility` as parent
4. Navigate to **`/org/[slug]/docs/[rootDocId]`** — editor shows parent body + **SUB-PAGES** block with children.
5. Sidebar **PRIVATE** shows expandable parent with module children (per tree rules).

**Permissions:** Org admin/tutor only for built-in course templates. Students use Templates page only if product later allows — **v1: admin/tutor only** (same as workspace doc creation limits).

### Your templates section (org-saved)

Below the built-in grid, optional section **Your templates**:

- Lists docs where `is_template = true` for the org (existing `GET /docs/templates` API).
- Card style: simpler than built-ins (no gradient hero required); title + preview + **Use this template**.
- **Use** calls existing `POST /docs/from-template` — copies template doc tree (if template has children, copy entire subtree).
- **Save as template** remains in editor ⋮ menu (`convert-to-template`); saved templates appear here.

### What to remove / deprecate

| Current | Action |
| --- | --- |
| `KbPageTemplatesBrowser.svelte` (Dialog modal) | Remove after Templates page ships |
| `DOC_BUILTIN_TEMPLATES` in `doc-builtin-templates.ts` | Replace with `DOC_COURSE_TEMPLATES` |
| Sidebar "Browse templates" in filter area | Already removed in sidebar redesign |
| `docs-workspace-page.svelte` modal binding | Remove `showTemplatesBrowser` |
| Empty page picker → Templates option | Navigate to `/docs/templates` instead of opening modal |

### Empty page picker

When user picks **Templates** from new-doc empty state → `goto(/org/[slug]/docs/templates)` instead of modal.

---

## Data model

All in **`packages/db/src/migrations/0005_docs.sql`**.

### Extend `org_doc`

```sql
"parent_id" uuid REFERENCES org_doc(id) ON DELETE CASCADE,
"sort_order" integer DEFAULT 0 NOT NULL
-- INDEX (parent_id, sort_order)
-- INDEX (organization_id, parent_id)
```

### `org_doc_favorite`

```sql
CREATE TABLE "org_doc_favorite" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "profile_id" uuid NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  "doc_id" uuid NOT NULL REFERENCES org_doc(id) ON DELETE CASCADE,
  "created_at" timestamptz DEFAULT timezone('utc', now()) NOT NULL,
  UNIQUE ("profile_id", "doc_id")
);
```

Migrate: `INSERT INTO org_doc_favorite SELECT owner_id, id, updated_at FROM org_doc WHERE is_pinned = true ON CONFLICT DO NOTHING;`

### `org_doc_share`

```sql
CREATE TYPE "doc_share_permission" AS ENUM('read', 'write');
CREATE TABLE "org_doc_share" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "doc_id" uuid NOT NULL REFERENCES org_doc(id) ON DELETE CASCADE,
  "profile_id" uuid NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  "shared_by" uuid NOT NULL REFERENCES profile(id) ON DELETE CASCADE,
  "permission" "doc_share_permission" DEFAULT 'read' NOT NULL,
  "created_at" timestamptz DEFAULT timezone('utc', now()) NOT NULL,
  UNIQUE ("doc_id", "profile_id")
);
```

---

## Access control

**Fix:** `access.ts` must allow **admin/tutor write** on `visibility = team` docs (not owner-only today).

### Read

| Condition | Read |
| --- | --- |
| Owner | Yes |
| `visibility = team` + org member | Yes (incl. students) |
| `visibility = public` | Yes |
| `org_doc_share` grantee | Yes |
| Else | 404 |

### Write

| Condition | Write |
| --- | --- |
| Owner | Yes |
| Team + `isOrgTeamRole` | Yes |
| Share `permission = write` | Yes |
| Student on team doc | No |

### Visibility inheritance

- Create child: inherit parent visibility
- Private sub-page: `owner_id = creator`
- Team sub-page: `owner_id = parent.owner_id`
- PATCH visibility: cascade to descendants
- Move: reject visibility mismatch; reject cycles

---

## API

| Method | Path | Docs |
| --- | --- | --- |
| GET | `/docs/sidebar` | Flat list with parentId, sortOrder, isFavorited, canWrite |
| POST | `/docs` | + `parentId` |
| PATCH | `/docs/:id` | + `parentId`, `sortOrder` |
| PUT | `/docs/:id/visibility` | Cascade to children |
| POST/DELETE | `/docs/:id/favorite` | Per-user |
| GET/PUT | `/docs/:id/shares` | Individual grants |
| GET | `/docs/trash` | Owned deleted docs |
| POST | `/docs/:id/restore` | Clear deleted_at |
| DELETE | `/docs/:id/permanent` | Hard delete |
| GET | `/docs/:id` | Include `children[]` for SUB-PAGES |
| POST | `/docs/from-course-template` | `{ templateId }` → creates parent + module children atomically |
| GET | `/docs/templates` | Existing — org-saved templates for "Your templates" section |

### `POST /docs/from-course-template`

Request:

```ts
{ templateId: 'cohort_bootcamp' | 'self_paced_video' | ... }
```

Response:

```ts
{
  rootDoc: KbPageListItem,
  children: KbPageListItem[]
}
```

Implementation: template definitions live in **`packages/core`** or **`packages/utils`** (shared catalog); API imports module title list and creates rows. **Do not** store built-in templates in DB.

---

## Dashboard files

| Component | Path |
| --- | --- |
| Sidebar (refactor) | `apps/dashboard/src/lib/features/docs/components/doc-list-sidebar.svelte` |
| New | `doc-sidebar-*.svelte`, `doc-search-modal.svelte`, `doc-subpages.svelte` |
| Utils | `utils/doc-tree-utils.ts` |
| Trash route | `routes/(app)/org/[slug]/docs/trash/+page.svelte` |
| **Templates page** | `routes/(app)/org/[slug]/docs/templates/+page.svelte` |
| **Templates UI** | `pages/doc-templates-page.svelte`, `components/doc-template-card.svelte` |
| **Template catalog** | `utils/doc-course-templates.ts` (replaces `doc-builtin-templates.ts`) |
| API | `api/docs.svelte.ts` |
| DB | `packages/db/src/queries/docs/{doc,favorite,share}.ts` |
| Access | `apps/api/src/services/docs/access.ts` |

### Visual

- `w-72`; blue active row (`bg-primary/10`); uppercase collapsible sections; `pl-4` per tree depth

### Remove

- All/Mine/Shared tabs, inline tag filter, date buckets, COURSES block

### Search modal

- Sidebar search + `⌘K`; text + tags; see `content-ask-ai-bar.svelte` for shortcut pattern

### SUB-PAGES (editor)

- Child cards + "New sub-page" when `canWrite`

---

## Phases

1. **Schema + access** (2–3d)
2. **API** (2–3d)
3. **Sidebar UI** (2–3d)
4. **SUB-PAGES** (1–2d)
5. **Search modal** (1–2d)
6. **Share picker** (1–2d)
7. **Templates page** (2–3d) — built-in grid, apply API, Your templates section, remove modal

---

## Trash behavior (confirmed)

1. Delete → sets `deleted_at` → doc leaves sidebar → appears in **Trash**
2. **Restore** → clears `deleted_at`
3. **Delete forever** → hard delete from DB

Trash v1: **owned docs only**.

---

## Test plan

- [ ] Tree unlimited depth; visibility inherit/cascade
- [ ] Admin writes team doc; student read-only
- [ ] Favorites deduped from Private
- [ ] Individual share → Shared with me
- [ ] Trash restore + permanent delete
- [ ] Search modal + tags
- [ ] SUB-PAGES
- [ ] No tabs, no COURSES
- [ ] Templates page: all 6 built-ins render with gradients
- [ ] Use template → parent + N children in PRIVATE tree
- [ ] Navigate to root doc after apply
- [ ] Your templates section lists org templates
- [ ] `KbPageTemplatesBrowser` modal removed
- [ ] Sidebar Templates footer highlights on `/docs/templates`

---

## Agent handoff

1. Branch: `cursor/docs-workspace-feedback-6d09`
2. Read: `doc-list-sidebar.svelte`, `access.ts`, `0005_docs.sql`
3. Phases 1–6 in order; **no** `0006` migration
4. Test: `admin@test.com` / `udemy-test`

---

## Changelog

| Date | Change |
| --- | --- |
| 2026-07-19 | Initial PRD |
| 2026-07-19 | Added Templates page spec (course-structure built-ins, replaces modal) |
