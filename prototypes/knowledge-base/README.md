# Knowledge base prototype

A knowledge base inside ClassroomIO where a company writes, imports and publishes what it knows. Pages are built from the same blocks as lessons, so a page and a lesson can share video, slides, documents and images, and lessons can cite the pages they were written from.

Serve the folder and open `index.html`, for example `python3 -m http.server 8791` and then `http://localhost:8791`. The dark bar at the top switches between the three surfaces and the theme.

| Surface | File | Who it is for |
| --- | --- | --- |
| Team app | `index.html` | Admins and tutors who write, sync and publish |
| Help site | `public.html` | Customers and learners who read and ask. Switch **Viewing as** to see what members see. |
| Student notes · later | `notes.html` | Learners keeping their own notes from lessons. Not in v1. |

## Jobs

1. **Find a page fast.** The tree in the panel, **Search or ask** (`/`), or the header's ⌘K.
2. **Write a page.** Type straight into it. `/` opens the block menu, and Markdown shortcuts work (`##`, `-`, `1.`, `[]`, `>`, `---`). The floating **Add content** row adds a Note, Video, Slides, Document or Image block, exactly as in the lesson editor.
3. **Bring knowledge in.** **Sources** connects Confluence, Notion, Google Drive, GitHub, a website or uploaded files, and maps each source space to a knowledge space.
4. **Keep it true.** Each page has an owner, and can be **Verified** for 30 days, 90 days or 6 months. **Needs review** lists pages whose verification ran out, and synced pages that changed after lessons were written from them, each with a one-line reason.
5. **Publish.** **Help site** sets the address, and who can read each space: Team only, Members or Anyone.
6. **Answer questions.** Ask in ⌘K (team) or on the help site (readers). Answers come only from pages that reader can see, and cite them.

## How it fits the dashboard

The design sits inside the shipped org shell, not beside it.

| Prototype | Dashboard today |
| --- | --- |
| Icon rail on the left, Knowledge active | The org sidebar collapsed, as it already is on pages with their own panel |
| App header: org switcher › Knowledge › Space › Page, ring, Your Academy, Search, bell | The shared app header. The page breadcrumb goes into the header, so the page itself has only one slim action row. |
| Knowledge panel (pages, review, sources, site, spaces tree) | A second-level panel, like the course shell's navigation |
| **Add content** row at the bottom | `features/block/components/block-add-row.svelte` / `@cio/ui/custom/add-block` |
| Video, slides, document and image blocks | The existing `*-view` components and pickers in `features/block/components/` |
| Settings pages with the floating save bar | `Page.SettingsActions` |
| **Your Academy** opens the help site | The help site lives on the academy's domain (`/help` or a custom domain) |

## How it uses blocks

A knowledge page is a **second block owner**, next to lessons. `ADDING_A_BLOCK_TYPE.md` already describes this: `BlockEditor` and `BlockReader` take a `BlockOwner`, and `block_placement` gets a nullable `knowledge_page_id` beside `lesson_id`, with a check that exactly one is set.

- **Text is the note block.** Continuous text in the editor (paragraphs, headings, lists, checklists, quotes, callouts, code) is one note block's TipTap content. The `/` menu's **Basic** items are TipTap nodes. The editor already ships a slash command (`packages/ui/src/custom/editor/extensions/slash-command`).
- **Media items are block types.** Inserting a Video, Slides, Document or Image block from `/` or the Add content row splits the note there, as it does in a lesson. Each media block renders through its existing view and opens its existing picker.
- **The editor hides block chrome.** Lessons wrap each block in `Block.Shell` with a label and a menu. A knowledge page renders the same blocks without the shell, so it reads as one document. The hover handle (⋮⋮ for move and options, + to add below) keeps the shell's actions.
- **One new block type: Course.** It points readers to a course. It is the only thing in the `/` menu that is not already a lesson block.
- **Shared assets.** A video uploaded to a page is the same media-library asset a lesson can use, with transcript and summary.

## Decisions the prototype shows

- **Spaces decide who can read.** Pages inherit from their space. Drafts are only visible to the team. A page in a team-only space never reaches the help site.
- **Synced pages are read-only.** The source tool stays the source of truth. Typing on a synced page explains this and offers **Detach**. A detached page is edited here and stops syncing. Disconnecting a source keeps its pages and detaches them.
- **The drift loop is visible.** When a synced page changes and lessons were written from it, the page shows what changed (highlighted), and the lessons go to review. **Lessons are still right** dismisses it and tells the course owner.
- **Verification comes from Notion wikis.** Owner plus an expiring "Verified" replaces stale badges and view counts.
- **One primary action per screen.** Publish (drafts), Edit in Confluence (synced pages), New page, Add source, Sync now. Everything else is in ⋯ or a ⌘K command.
- **No decorative colour.** Colour marks only meaning: the amber dot for "needs review", the highlight on changed text, the primary button.
- **Edits on published pages go live**, as lesson edits do. There is no separate draft copy of a published page.

## Not in v1

- Student notes (`notes.html`). Highlights there are stored as a link to the lesson and position, and rendered live, not copied text.
- Comments and suggested edits on pages.
- Two-way sync, or editing a synced page here without detaching.
- Per-page visibility that differs from its space.
- Creating a whole course from a set of pages. v1 has **Create a lesson from this page**.
- Draft changes on a published page.

## Where each part would live

| In the prototype | Real place |
| --- | --- |
| Knowledge route and panel | `routes/(app)/org/[slug]/knowledge/`, `features/knowledge/` |
| Page editor | `BlockEditor` with a `createKnowledgePageBlockOwner`, alongside `features/course/utils/lesson-block-owner.ts` |
| Help site page | `BlockReader` with a public `BlockViewHost`, the same as public lessons |
| Sources and sync | Ingestion worker in `apps/jobs/`, provenance per page (source id and content hash), see `prd/agent-knowledge-base` |
| Ask | The `search_knowledge` tool in `prd/agent-knowledge-base`, scoped to what the reader can see |
| Lessons citing a page | A page-to-block reference on the lesson, which drives "Used in lessons" and the review flag |
