---
name: write-docs
description: Write, revise, split, or audit customer-facing ClassroomIO Help Center guides under apps/help/content/help. Use for task guides, troubleshooting answers, concept/reference pages, student guides, and their media or internal-link plans. Do not use for developer or API reference documentation.
---

# ClassroomIO Help Guide Writer

Create help articles that let a reader finish one job without contacting support. Every article must be accurate to the current product, independently shareable, easy to scan, and complete without relying on a screenshot or video.

## Non-negotiable outcomes

- Give one article one primary search intent or task. Split unrelated jobs into separate URLs.
- Put the answer or outcome before background information.
- Use the product's exact current labels and behavior. Never document a roadmap item, unfinished control, or inferred behavior as available.
- Keep the written instructions sufficient on their own. Images confirm location or state; videos demonstrate motion or a long workflow.
- Use specific words. Replace “relevant,” “appropriate,” “if needed” and similar words with the name, number or condition they hide.
- Preserve a canonical explanation for each concept. Summarize and link instead of duplicating full instructions across pages.
- Make every new article discoverable through the sidebar and at least one contextual link from an existing page.
- Warn before a destructive, irreversible, paid, permission-gated, or behavior-changing action.

## Where the help center lives

- Articles: `apps/help/content/help/**/*.mdx`
- Sidebar: `apps/help/blume.config.ts`
- Help-site assets and scripts: `apps/help/`
- Current public-image archive: `apps/help/public/`
- Proposed information architecture: `apps/help/help-center-sidebar-proposal.html`

The help site is rendered by Blume at `classroomio.com/help`. Do not use the retired `apps/docs/` paths.

## Workflow

### 1. Define the reader and the job

Write down, for your own use:

- reader: administrator, tutor/instructor, or student;
- job: the single result they need;
- entry state: where they begin and what must already be true;
- success state: what they should see or be able to do at the end;
- likely failure states: permissions, plan limits, missing setup, processing delays, and destructive consequences.

If the draft needs two different success states, two unrelated navigation paths, or serves both administrators and students with separate procedures, split it unless the comparison itself is the point.

### 2. Verify the current product

Research before writing. Prefer the narrowest authoritative source that proves the claim:

- visible UI and routes: `apps/dashboard/src/routes/`;
- feature pages and components: `apps/dashboard/src/lib/features/`;
- exact UI labels: `apps/dashboard/src/lib/utils/translations/en.json`;
- validation and shared product rules: `packages/utils/src/validation/`;
- API behavior and errors: `apps/api/src/routes/` and `apps/api/src/services/`;
- persisted concepts: query and schema code under `packages/db/src/`;
- emails and link destinations: `packages/email/` and the API caller that builds each URL.

Trace both the normal path and meaningful branches. Confirm:

- who can see and use the control;
- plan or feature-flag requirements;
- defaults and inherited values;
- save, publish, enrollment, notification, and deletion side effects;
- what administrators see versus what students see;
- exact success, empty, pending, and error states when those affect the task.

These checks catch the mistakes found most often in our guides:

- **A saved setting is not a working setting.** Find the code that reads it before you describe its effect. If nothing reads it, do not promise the effect.
- **A label in `en.json` is not a visible label.** Find the component that renders it, and check when it renders. Some values, such as a callback URL, appear only after an earlier step.
- **Take a default from the component or service,** not from the hint text beside the field.
- **Check a plan limit in the API as well as the UI,** then name the plans. Never write “a paid plan” when some paid plans lack the feature.
- **Verify every “there is no…” and “not available yet” claim** each time you review the page. These go stale without anyone noticing.
- **Name every side effect of a control,** such as a switch that also turns on another setting or an action that emails students.
- **For a removal, revocation or downgrade,** state what happens to access, membership and records separately.
- **Follow a workaround through the code before you recommend it.** “Delete it and create it again” fails when the delete leaves a record behind.
- **Give a limit in the unit the code enforces,** such as bytes or characters, and events or attempts.
- **Before you write “kept” or “you can leave the page,”** check for cleanup jobs, and check that the work runs on the server.

Do not expose implementation-only details unless the reader needs them to make a decision or troubleshoot. If the source and visible UI disagree, document the shipped UI and report the discrepancy instead of guessing.

### 3. Choose the article pattern

Read [references/article-blueprints.md](references/article-blueprints.md) and choose the smallest pattern that fits:

- task/how-to guide;
- quick answer or troubleshooting guide;
- concept or feature reference;
- overview or decision guide;
- student guide.

Do not force every optional section into every article.

### 4. Apply the editorial standard

Read [references/editorial-standard.md](references/editorial-standard.md) before drafting or substantially revising a page. It defines titles, introductions, voice, terminology, headings, procedures, callouts, tables, accessibility, and maintenance rules.

When you revise an existing page, treat its text as unverified. Check every claim you keep against the code, not only the ones you add, because restructuring makes an old mistake easier to believe. Then compare the old and new versions and confirm that no condition, limit or side effect was lost. When you correct a claim, search the help center for the same claim and correct it everywhere. Keep existing headings that other pages link to, or update those links.

### 5. Audit existing images and plan links and media

Read [references/media-and-linking.md](references/media-and-linking.md) whenever the article adds, removes, or meaningfully changes screenshots, videos, diagrams, internal links, anchors, or related guides.

Before writing or revising articles, inventory every image already referenced by each page in scope. Also inspect existing guides that the work newly adds to the sidebar or links from a new article; readers will reach those pages as part of the same path. Open each image and compare it with the current product and the surrounding instructions. Check that the relevant control or result is visible, labels and navigation still match, the page has finished loading, and no skeleton, placeholder, sensitive data, or retired feature appears. An existing image is not evidence that the page is current.

Keep images that pass this review. Replace stale images with verified current captures, or remove their references when a correct capture is unavailable and report the missing media. Do not retain a misleading image merely to satisfy the lead-screenshot requirement. When replacing an old public asset, check every reference before retiring the file or URL.

Every article includes one lead screenshot after the opening paragraph and before the first `##`. Choose any further screenshots after the written procedure is known. Do not add extra screenshots to fill space, and do not use a video to compensate for missing written instructions.

If an article needs media that is not available, ask the user for it before treating the article as complete. Do not request screenshots as a list of unexplained UI labels. For every requested asset, state:

- the article and section where it will appear;
- the page, menu, or workflow the user should open;
- the exact control or state that must be visible;
- what uncertainty the image resolves for the reader;
- the preferred crop or whether separate captures are needed;
- any demo-data, privacy, or redaction requirements.

Explain product-specific terms in plain language so the user can reproduce the requested state without already knowing the documentation plan. If a supplied image does not match the requested state, explain the mismatch and request a replacement with the same level of context.

### 6. Write the MDX

Every page starts with:

```mdx
---
title: Action-oriented or question-shaped title
description: One sentence that states the article's answer, outcome, or scope.
last_reviewed: 'YYYY-MM-DD'
---
```

Blume renders `title` as the page H1, so body headings start at `##`.

Use globally available Blume syntax without imports:

- `:::note`, `:::info`, `:::tip`, `:::success`, `:::warning`, and `:::danger` callouts;
- numbered `###` action headings, or a numbered list, for every step-by-step procedure;
- `<Tabs>` only for equivalent variants of the same task;
- `<Accordion>` only for optional or FAQ material that does not hide a required step;
- `<CardGroup>` and `<Card>` for overview/index navigation;
- `<YouTube id="..." title="..." />` for approved video embeds.

Every step-by-step process is numbered, in help articles and in `apps/docs`. Never write steps as a prose paragraph, even for a connector or client setup with only a few actions, and never as bullets. Do not use `<Steps>` for help procedures. Numbered Markdown headings create visible, linkable anchors and survive plain-Markdown export more reliably.

### 7. Connect the article

For a new page:

1. Use a short, durable, kebab-case slug based on the task, not the current menu location.
2. Add it to `navigation.sidebar` in `apps/help/blume.config.ts`, in the correct section and topic group, as `{ label: '<Sidebar label>', root: '/<section>/<slug>' }`. A page that is not listed there does not appear in the sidebar, and `validate` does not catch it. Put any new group inside an existing top-level section.
3. Add at least one natural inbound link from an existing guide where a reader would need the new task.
4. Add focused outbound links in the body and `## Related guides`.

For a page split, leave a short summary and link at the old point of explanation. Do not leave two complete, drifting copies of the same procedure.

Avoid changing a published URL only to improve wording. If a move is necessary, identify every inbound link and require a redirect plan before removing the old path.

### 8. Review and verify

Check the rendered article, not only its source. Confirm that:

- the first paragraph answers the title;
- a reader can complete the task using text alone;
- every label and navigation path matches the product;
- no sentence can be read two ways, and no vague word stands in for a fact;
- conditions and warnings appear before the affected action;
- headings form a useful in-page table of contents;
- screenshots sit beside the instruction they clarify and remain legible on mobile;
- every existing image on a page in scope was opened and checked against the current product, including images on existing guides newly surfaced by navigation or links;
- videos have descriptive titles and written equivalents;
- every new page is listed in `navigation.sidebar`;
- internal links, fragments, images, and sidebar entries resolve;
- the page has no placeholders, speculative copy, or stale screenshots;
- `last_reviewed` reflects the date the product behavior was actually checked.

Format and validate the changed files:

```bash
pnpm exec prettier --write apps/help/content/help/<path>.mdx
pnpm --filter @cio/help validate
pnpm help:lint-prose apps/help/content/help/<path>.mdx
pnpm --filter @cio/help build
```

For each new page, confirm it is in the sidebar. No output means it is missing:

```bash
grep -n "root: '/<section>/<slug>'" apps/help/blume.config.ts
```

When only planning or auditing content, do not modify product code or capture new media unless the user asks. Report missing evidence, unavailable screenshots, or product/documentation discrepancies explicitly.

## ClassroomIO terminology

- **organization**: the administrator-managed entity that owns courses, people, settings, branding, and an academy;
- **academy**: the public-facing organization site on a ClassroomIO subdomain or custom domain;
- **LMS**: the signed-in student learning area;
- **student**: the person taking a course; use “learner” only when quoting an exact UI label;
- **administrator** and **tutor**: use the exact role relevant to the permission being described;
- **academy landing page**: the public organization homepage;
- **course landing page**: the public page for one course.

Use **ClassroomIO** exactly. Use American English because the current interface uses forms such as “organization” and “customize.”

Use **organization**, not **workspace**, in customer-facing prose, titles, routes, and article names. Use **Workspace** only when reproducing an exact current ClassroomIO UI label, and use third-party product names such as **Google Workspace** unchanged.
