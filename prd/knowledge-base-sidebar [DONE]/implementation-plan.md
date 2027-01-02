# Docs Sidebar — Implementation Plan

Companion to [`README.md`](./README.md). **Done** on `cursor/docs-foundation-6d09` (PR #715 merged into #699).

---

## Phase 1: Schema + queries + access

### 1.1 Migration SQL (`packages/db/src/migrations/0005_docs.sql`)

Append after existing `org_doc` table definition (or ALTER if table already created in same file — prefer inline columns in CREATE TABLE):

```sql
-- In org_doc CREATE TABLE, add:
"parent_id" uuid,
"sort_order" integer DEFAULT 0 NOT NULL,

-- After org_doc table, add FK + indexes:
ALTER TABLE "org_doc" ADD CONSTRAINT "org_doc_parent_id_fkey"
  FOREIGN KEY ("parent_id") REFERENCES "public"."org_doc"("id") ON DELETE CASCADE ON UPDATE NO ACTION;
CREATE INDEX "idx_org_doc_parent_sort" ON "org_doc" USING btree ("parent_id","sort_order");
CREATE INDEX "idx_org_doc_org_parent" ON "org_doc" USING btree ("organization_id","parent_id");

CREATE TYPE "public"."doc_share_permission" AS ENUM('read', 'write');

CREATE TABLE "org_doc_favorite" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "profile_id" uuid NOT NULL,
  "doc_id" uuid NOT NULL,
  "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT "org_doc_favorite_profile_doc_key" UNIQUE("profile_id","doc_id")
);
ALTER TABLE "org_doc_favorite" ADD CONSTRAINT "org_doc_favorite_profile_id_fkey"
  FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE CASCADE;
ALTER TABLE "org_doc_favorite" ADD CONSTRAINT "org_doc_favorite_doc_id_fkey"
  FOREIGN KEY ("doc_id") REFERENCES "public"."org_doc"("id") ON DELETE CASCADE;
CREATE INDEX "idx_org_doc_favorite_profile" ON "org_doc_favorite" ("profile_id");

CREATE TABLE "org_doc_share" (
  "id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
  "doc_id" uuid NOT NULL,
  "profile_id" uuid NOT NULL,
  "shared_by" uuid NOT NULL,
  "permission" "doc_share_permission" DEFAULT 'read' NOT NULL,
  "created_at" timestamp with time zone DEFAULT timezone('utc'::text, now()) NOT NULL,
  CONSTRAINT "org_doc_share_doc_profile_key" UNIQUE("doc_id","profile_id")
);
ALTER TABLE "org_doc_share" ADD CONSTRAINT "org_doc_share_doc_id_fkey"
  FOREIGN KEY ("doc_id") REFERENCES "public"."org_doc"("id") ON DELETE CASCADE;
ALTER TABLE "org_doc_share" ADD CONSTRAINT "org_doc_share_profile_id_fkey"
  FOREIGN KEY ("profile_id") REFERENCES "public"."profile"("id") ON DELETE CASCADE;
ALTER TABLE "org_doc_share" ADD CONSTRAINT "org_doc_share_shared_by_fkey"
  FOREIGN KEY ("shared_by") REFERENCES "public"."profile"("id") ON DELETE CASCADE;
CREATE INDEX "idx_org_doc_share_profile" ON "org_doc_share" ("profile_id");
CREATE INDEX "idx_org_doc_share_doc" ON "org_doc_share" ("doc_id");
```

Post-deploy data migration (script or SQL in seed):

```sql
INSERT INTO org_doc_favorite (profile_id, doc_id, created_at)
SELECT owner_id, id, COALESCE(updated_at, created_at)
FROM org_doc WHERE is_pinned = true AND deleted_at IS NULL
ON CONFLICT DO NOTHING;
```

### 1.2 Drizzle schema

`packages/db/src/schema.ts`:

- `orgDoc.parentId`, `orgDoc.sortOrder`
- Self-FK on `parentId`
- `orgDocFavorite` table
- `orgDocShare` table + `docSharePermission` enum

Regenerate `0005_snapshot.json` via `pnpm --filter @cio/db db:generate` if repo workflow requires.

### 1.3 New query modules

**`packages/db/src/queries/docs/favorite.ts`**

- `addDocFavorite(profileId, docId)`
- `removeDocFavorite(profileId, docId)`
- `listFavoriteDocIds(profileId)`
- `isDocFavorited(profileId, docId)`

**`packages/db/src/queries/docs/share.ts`**

- `listDocShares(docId)`
- `replaceDocShares(docId, sharedBy, grants[])`
- `listDocsSharedWithUser(organizationId, profileId)`

**Extend `packages/db/src/queries/docs/doc.ts`**

- Add `parentId`, `sortOrder` to `docListSelect`
- `listDocsForSidebar(params)` — joins favorites, computes accessible set
- `listDocChildren(docId)` — direct children ordered by sortOrder
- `listTrashedDocs(ownerId, organizationId)`
- `restoreDoc(docId)`
- `hardDeleteDoc(docId)`
- `cascadeDocVisibility(docId, visibility)`
- `wouldCreateCycle(docId, newParentId)` — walk ancestors

### 1.4 Access rewrite (`apps/api/src/services/docs/access.ts`)

Replace owner-only write with:

```ts
export function resolveDocAccess(params): { canRead: boolean; canWrite: boolean } {
  // owner → read+write
  // team + isOrgTeamRole → read+write
  // team + student → read only
  // share read → read only
  // share write → read+write
  // public → read only (unless owner)
}
```

Update all services to use `resolveDocAccess` instead of separate assert functions where `canWrite` matters.

**Current bug:** line 29-30 returns `canWrite: false` for team docs for team members — change to `canWrite: isOrgTeamRole(roleId)`.

---

## Phase 2: API routes

File: `apps/api/src/routes/docs/docs.ts`

| Route | Service function |
| --- | --- |
| `GET /sidebar` | `listDocsSidebarService` |
| `POST /:id/favorite` | `favoriteDocService` |
| `DELETE /:id/favorite` | `unfavoriteDocService` |
| `GET /:id/shares` | `listDocSharesService` |
| `PUT /:id/shares` | `replaceDocSharesService` |
| `GET /trash` | `listTrashedDocsService` |
| `POST /:id/restore` | `restoreDocService` |
| `DELETE /:id/permanent` | `permanentDeleteDocService` |

Extend existing:

- `createDocService` — accept `parentId`, validate parent access + visibility inherit
- `updateDocService` — accept `parentId`, `sortOrder`; cycle + visibility checks
- `updateDocVisibilityService` — cascade visibility
- `getDocService` — include `children` array

Validation: `packages/utils/src/validation/docs/docs.ts`

---

## Phase 3: Sidebar UI

### Component tree

```
KbPageListSidebar
├── KbPageSidebarSearch (opens modal on click; shows ⌘K hint)
├── KbPageSidebarNewDoc (full-width row)
├── scroll area
│   ├── KbPageSidebarSection (favorites)
│   ├── KbPageSidebarSection (private)
│   │   └── KbPageSidebarTree
│   ├── KbPageSidebarSection (shared)
│   └── KbPageSidebarSection (workspace)
└── KbPageSidebarFooter (templates, trash)
```

### `doc-tree-utils.ts`

```ts
buildDocTree(flat: SidebarDoc[]): TreeNode[]
partitionSidebarSections(flat, userId): { favorites, private, shared, workspace }
getExpandedStorageKey(orgId): string
```

### `docs-workspace-page.svelte` changes

- Remove `listScope`, `selectedTagFilter` state passed to sidebar
- Call `docsApi.listSidebar()` instead of `listDocs({ scope })`
- Remove tab-change handlers

### Selection style

```ts
selectedDocId === doc.id ? 'bg-primary/10 text-foreground' : 'hover:bg-muted/60'
```

---

## Phase 4: SUB-PAGES

**`doc-subpages.svelte`**

Props: `docId`, `children`, `canWrite`, `onCreateChild`

Render card list; click → `goto(/org/[slug]/docs/[id])`

**`doc-editor-page.svelte`**

- Fetch children on load (from getDoc or separate call)
- Render `KbPageSubpages` below editor
- "New sub-page" calls API with `parentId: docId`

---

## Phase 5: Search modal

**`doc-search-modal.svelte`**

- Dialog from `@cio/ui/base/dialog`
- `Command` pattern optional; minimum: Input + tag chips + result list
- Debounce search 250ms
- `svelte:window onkeydown` for ⌘K when docs layout mounted (`docs/+layout.svelte`)

Register shortcut in `apps/dashboard/src/routes/(app)/org/[slug]/docs/+layout.svelte`.

---

## Phase 6: Share dialog

**`doc-share-dialog.svelte`**

When visibility = private:

- List current grants from `GET /docs/:id/shares`
- Org member combobox (reuse team member list from `orgApi.getOrgTeam()`)
- Permission select: read / write
- Save → `PUT /docs/:id/shares`

---

## Phase 7: Templates page

Replaces `KbPageTemplatesBrowser` modal and `doc-builtin-templates.ts` with a dedicated full-page experience.

### 7.1 Template catalog (`utils/doc-course-templates.ts`)

```ts
export type CourseTemplateId =
  | 'cohort_bootcamp'
  | 'self_paced_video'
  | 'single_workshop'
  | 'semester_course'
  | 'certification_prep'
  | 'blank_course';

export type CourseTemplate = {
  id: CourseTemplateId;
  title: string;
  emoji: string;
  gradient: string; // Tailwind classes, e.g. 'from-violet-500 to-blue-500'
  description: string;
  modules: string[]; // child doc titles
  introHtml?: string; // optional parent body placeholder
};

export const DOC_COURSE_TEMPLATES: CourseTemplate[] = [ /* 6 entries per PRD */ ];
```

Module titles per template — see PRD § Templates page → Module titles.

### 7.2 API

**`apps/api/src/routes/docs/docs.ts`**

| Route | Service |
| --- | --- |
| `POST /from-course-template` | `createDocFromCourseTemplateService` |

**`apps/api/src/services/docs/create-from-course-template.ts`**

1. Validate `templateId` against shared catalog
2. Assert org admin/tutor role
3. In one transaction:
   - Insert root `org_doc` (`parent_id = null`, `sort_order = 0`)
   - Insert N children with `parent_id = root.id`, `sort_order = 0..N-1`
4. Return `{ doc: rootDoc, children }`

Validation: `packages/utils/src/validation/docs/docs.ts` — `courseTemplateIdSchema`.

### 7.3 Dashboard route + page

| File | Purpose |
| --- | --- |
| `routes/(app)/org/[slug]/docs/templates/+page.svelte` | Route shell |
| `pages/doc-templates-page.svelte` | Page layout: title, subtitle, grid, your-templates |
| `components/doc-template-card.svelte` | Gradient banner card + CTA |

**Layout:** Reuse docs `+layout.svelte` — sidebar stays visible; main panel renders templates page.

**Grid:** `grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6`

**Apply flow:**

```ts
async function useTemplate(templateId: CourseTemplateId) {
  const { doc } = await docsApi.createFromCourseTemplate({ templateId });
  goto(`/org/${orgSlug}/docs/${doc.id}`);
}
```

### 7.4 Your templates section

- Fetch `GET /docs/templates` on page load
- Render below built-in grid under heading **Your templates**
- Simpler cards (title + preview snippet); CTA calls existing `POST /docs/from-template`
- Empty state: "Save a doc as a template to reuse it here."

### 7.5 Sidebar footer wiring

**`doc-sidebar-footer.svelte`**

```svelte
<a
  href="/org/{orgSlug}/docs/templates"
  class:active={page.url.pathname.endsWith('/docs/templates')}
>
  Templates
</a>
```

Active state: `bg-primary/10 text-foreground`.

### 7.6 Deprecations

| Remove / replace | After |
| --- | --- |
| `KbPageTemplatesBrowser.svelte` | Templates page ships |
| `doc-builtin-templates.ts` | `doc-course-templates.ts` |
| `showTemplatesBrowser` in `docs-workspace-page.svelte` | Navigate to `/docs/templates` |
| Empty-state "Templates" picker action | `goto(/docs/templates)` |

### 7.7 Verification

- [ ] `/org/[slug]/docs/templates` renders 6 cards with correct gradients + copy
- [ ] Cohort Bootcamp → 1 parent + 4 children in PRIVATE tree
- [ ] Editor SUB-PAGES block lists module children
- [ ] Org-saved template appears in Your templates
- [ ] Sidebar Templates footer highlights on templates route
- [ ] Modal no longer opens anywhere

---

## i18n keys (`docs.sidebar.*`)

Add to all files in `apps/dashboard/src/lib/utils/translations/*.json`:

```
docs.sidebar.search_placeholder
docs.sidebar.search_modal_title
docs.sidebar.new_doc
docs.sidebar.sections.favorites
docs.sidebar.sections.private
docs.sidebar.sections.shared_with_me
docs.sidebar.sections.workspace
docs.sidebar.footer.templates
docs.sidebar.footer.trash
docs.subpages.heading
docs.subpages.new
docs.subpages.empty
docs.trash.title
docs.trash.empty
docs.trash.restore
docs.trash.delete_forever
docs.trash.confirm_delete
docs.favorite.add
docs.favorite.remove
docs.share.people_heading
docs.share.permission_read
docs.share.permission_write
```

### i18n keys (`docs.templates.*`)

```
docs.templates.page_title
docs.templates.page_subtitle
docs.templates.use_template
docs.templates.modules_included
docs.templates.your_templates_heading
docs.templates.your_templates_description
docs.templates.your_templates_empty
```

---

## Files to delete or gut after Phase 3

- `buildDocListSections` usage in sidebar (keep function if used elsewhere)
- `listScope` / `scopeOptions` in workspace page
- `formatPinnedDocDate`, `formatRecentDocMeta` in sidebar rows (use simple title truncate)
- Pin via `isPinned` in editor menu → favorite toggle

---

## Verification commands

```bash
pnpm --filter @cio/db db:setup
pnpm api:dev
pnpm dashboard:dev
# Login admin@test.com / 123456
# /org/udemy-test/docs
```

---

## PR checklist

- [x] `0005` docs/docs migration only (no extra docs migrations)
- [x] Access tests: team write for admin, read-only for student
- [x] Favorites (leaf-only) instead of global is_pinned
- [x] Four sidebar sections + trash restore + templates page
- [x] `KbPageTemplatesBrowser` modal removed
- [ ] i18n all locales (en only for new workspace strings)
- [ ] Screenshots in PR (optional leftover)
