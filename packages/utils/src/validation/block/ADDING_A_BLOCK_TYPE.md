# Adding a block type

A block is one piece of content in an ordered list (a lesson today). Every block type lives in two places, and each place has one file or folder per type and one registry line.

| Layer     | Where                                                       | What it owns                                 |
| --------- | ----------------------------------------------------------- | -------------------------------------------- |
| Contract  | `packages/utils/src/validation/block/definitions/<type>.ts` | Data schema, capabilities, public projection |
| Dashboard | `apps/dashboard/src/lib/features/block/components/<type>/`  | View, edit, optional picker, example data    |

No migration, route, store, or service change is needed: `block.type` is a free `varchar`, the API validates `data` through the registry, and the editor, reader, and add menu all read the registries.

## 1. Contract: `definitions/<type>.ts`

```ts
import * as z from 'zod';
import { defineBlock } from '../definition';

export const ZQuoteBlockData = z.object({
  attribution: z.string().max(120).optional()
});
export type TQuoteBlockData = z.infer<typeof ZQuoteBlockData>;

export const quoteBlock = defineBlock({
  key: 'quote',
  dataSchema: ZQuoteBlockData,
  localizedContent: true,
  media: null,
  toPublicData: (data) => data,
  agentEditableFields: ['attribution']
});
```

- `dataSchema` validates `block.data` on every write. Store what the author chose, never markup or copy (see "Persisted columns store data" in `CLAUDE.md`).
- `localizedContent: true` stores per-locale HTML in `block_locale` with version history, like a note. Use it for text the author writes.
- `media: 'video' | 'document' | 'html'` makes the API check the asset belongs to the org, track it in asset usage, and sign its URL. The asset id must be `data.assetId`. An `html` item gets a signed `url` to the sandboxed `/usercontent/html/:assetId` route instead of a storage URL (see `definitions/html.ts`).
- `embeddedMedia` is for a block that keeps media inside its own data instead, such as a tab's video. `read(data)` lists the media items in a fixed order and `write(data, items)` puts back items of the same order; the API then checks, tracks, signs and polls those videos exactly like a Video block's. Read media through `listBlockMedia(type, data)` rather than branching on a type. Tabs (`definitions/tabs.ts`) uses it.
- `agent` lets the AI assistant create the block and rewrite its whole data with a generated `write_lesson_<type>_block` tool, and shows the data to it when it reads the lesson. `purpose` says when to pick the block, `inputSchema` is what the assistant sends, `toInput(data)` is what it reads, and `fromInput(input, previous)` builds the stored data, keeping from `previous` what the assistant cannot write (Tabs keeps a tab's video this way). A rewrite must pass the block's `version` as `expectedVersion`; the generated tool requires it. For an image URL the assistant writes, use `ZAgentImageUrl` with `ZAgentKeepImage` in `inputSchema`, and `toAgentImageUrl` / `fromAgentImageUrl` in `toInput` / `fromInput`, so a stored image that is not https survives a rewrite (Multiple Choice, Process and Tabs do this). Leave it out for blocks that point at uploaded media. Add the new tool name to the dashboard lists in `features/ai-assistant/utils/tool-labels.ts` and `run-summary.ts`, with its `ai_assistant.tool.pending` and `done` copy.
- `toPublicData` is what an anonymous public-course viewer receives. Return `null` to keep the type off public pages.
- `agentEditableFields` lists the `data` fields the AI assistant may change on an existing block (`update_lesson_block_settings`). Leave out fields that point at an uploaded or organization-owned asset, such as `assetId`, `key` or `link`; an external https `url`, like the image block's, may be listed. Use `[]` when the assistant should not edit the block's data.

Then add the type to `BLOCK_DEFINITIONS` in `registry.ts` and export the file from `index.ts`. Add a create sample to `packages/utils/tests/block-registry.test.ts`; the test fails until you do.

## 2. Dashboard: `features/block/components/<type>/`

```
<type>-view.svelte    what a learner sees            BlockViewProps<'<type>'>
<type>-edit.svelte    what an author sees            BlockEditProps<'<type>'>
<type>-picker.svelte  optional source picker         BlockPickerProps<'<type>'>
<type>-utils.ts       optional example data, helpers
```

- The view only reads `block.data` and `block.content`. It must not import editor code, because the public lesson page renders it.
- The edit file reports changes with `onDataChange(data)` and `onContentChange(html)`. Both update the block at once and save after a short pause, so call them on every keystroke. It never calls the store or an API directly. When edit is "view plus a button", render the view inside it.
- `onRequestImage()` opens the shared image picker and resolves with the chosen URL, or `null` when dismissed. Use it for an image that is part of the block's own data.
- A picker is for types whose data comes from somewhere (a library, an upload, an embed). It calls `onPick(items)` with validated data for each item and `onClose()` when dismissed. When a type has a picker, the editor passes `onRequestSource` to its edit file for the "Change" action.
- Presentational parts belong in `@cio/ui/custom/block/block-<type>.svelte`, with a story in `packages/storybook/src/blocks/`. Add one only when the type needs new visuals.

Register the type in both registries:

- `utils/block-view-registry.ts` — `BLOCK_VIEWS`
- `utils/block-edit-registry.ts` — `BLOCK_EDITORS`, with its add-menu icon and `createInitial()`. Return the data a menu click inserts, or `null` to open the picker first.

Both registries are typed against `TBlockType`, so a type registered in `registry.ts` without a view or an editor does not compile.

## 3. Copy

Add the menu label at `course.navItem.lessons.materials.blocks.types.<type>` and the version history label at `course.navItem.lessons.version_history.block_type.<type>` in `apps/dashboard/src/lib/utils/translations/en.json`, plus any strings the view or edit file shows, then run `pnpm translate` from `apps/dashboard`.

## Optional

- **Public API.** `packages/utils/src/validation/public-api/course-lesson-block.ts` lists the types API keys may create, each with a friendlier payload. Add a variant only if integrations should create the type.
- **Asset-backed playback.** A new `media` kind needs a branch in `enrichBlocksMedia` (`packages/core/src/services/block/block-view.ts`) and a slot in `LESSON_MEDIA_SLOTS` (`block.ts`).

## Course builder

Adding a type to `BLOCK_DEFINITIONS` fails the utils typecheck until it has one line in `COURSE_BUILDER_BLOCKS` (`registry.ts`), the website course builder's policy for every type. Pick its `via`:

- `native`: the builder's own lesson blocks become this type at export: text and callouts a `note`, an image an `image`, a video a `video`. `export.ts` in `packages/core/src/services/course-builder` maps them, typed against this list.
- `catalogue`: the builder writes the block from documentation through its `agent` contract, so only a type whose definition has `agent` type-checks here. `courseBuilderBlockCatalogue()` in `export.ts` turns each such line into a catalogue entry with `z.toJSONSchema(agent.inputSchema)` and a check through `agent.inputSchema` and the data schema. The export stores `agent.fromInput(input, null)` once `parseBlockData` accepts it, else drops the block with a warning. Add a sample input for it to the contract test in `apps/api/src/__tests__/course-builder-export.test.ts`, and add the type only after the course-builder eval (`prd/course-builder/README.md`, §10) shows it helps.
- `page`: the builder makes whole HTML pages of this type (only `html` type-checks here), `{ via: 'page', templates: COURSE_BUILDER_HTML_TEMPLATES }`. That map names, for every template the lesson editor offers (`HTML_TEMPLATE_IDS`), the page kind that realises it (Slides a recap, Report a quick reference, Explainer a course map, Dashboard a dashboard, Game a matching game) or `{ via: 'none', reason }` (Prototype: it would show invented product screens). `COURSE_BUILDER_PAGE_KINDS`, and core's `PAGE_KINDS`, are derived from it. `courseBuilderBlockCatalogue()` offers it as a `by: 'page'` entry whose `pages` holds one input builder per kind. Code places the matching game (one a course, at the end of its last lesson), map (first lesson start), recap and reference (last lesson end) once their minimums are met; its `visual` builder turns a lesson visual into a try-it, challenge or parts page (null for a kind the entry does not build), and its presence is what asks the write stage for visuals, which code checks against the lesson again at the finish stage and places after the last block holding a passage they cite; and the writer is offered a dashboard in place of the chart candidates of 2+ columns that share their rows; a dashboard is checked by its figures. The export compiles each input into a page (`compileHtmlPage` in `html-pages.ts`: fixed markup and script per kind, the base stylesheet and the organisation's theme) and emits a draft `{ type: 'html', page: { name, html, height } }`. The importer stores that page as an asset and creates the block. A new kind needs its data schema, markup and script, harness checks and fixtures, and labels in the package.
- `none`: the builder never makes it; `reason` says why.

### Adding an HTML template

The lesson editor's HTML templates are `HTML_TEMPLATE_IDS` in `definitions/html.ts`. The dashboard's `TEMPLATES` in `features/block/components/html/html-utils.ts` is a record over those ids (tone and icon), and `html-utils.test.ts` requires a label and a prompt for each in `en.json` (`course.navItem.lessons.materials.blocks.html.templates.<id>`). Adding or renaming an id fails the utils typecheck until `COURSE_BUILDER_HTML_TEMPLATES` maps it: to an existing kind only if no other template names it (`block-registry.test.ts` checks each kind is named once), to a new kind, which then fails core's typecheck until it has its data schema, markup, script, harness checks, fixtures and package labels, or to `{ via: 'none', reason }`.

A `catalogue` line also says who writes the block, `by`:

- `writer`: the lesson writer writes it, given `agent.purpose` followed by the line's `rule` (guidance on when the block helps a learner, never a fixed position or count). `check` picks how the built course checks it:
  - `claims`: the block's text (its string fields, without ids and URLs) is checked against the pages it cites like any lesson text.
  - `figures`: every number of the input must be written in the text of the blocks it cites, in one unit form shared by all of them and as a quantity, not a year, version, id or phone number (formats normalised, nothing computed). `figures(input, cited)` then says what else that text rules out (Chart: a pie only for percentages that sum to 100 or parts of a total the text names, a line only for points in time in order). A failure asks the writer for text instead, and a block still failing at the check is taken out. Its text is then checked as claims.
  - Set `fromTable(table)` for a block that shows numbers: it builds the input from one column of numbers code read in a source block (`{ caption, label, measure, unit, rows: [{ label, value }] }`, already one unit form, quantities only, 2 to 12 rows), or returns null when the column does not suit the block. The writer is then offered that block ready made and only decides where it helps, naming it instead of typing its numbers (Chart: a pie for percentages that sum to about 100, a line for points in time in order, else a bar, titled by the heading and column header).
  - Set `withItemImage(input, index, image)` for a teaching block whose items can show an image (a step, a tab): the builder then shows a source screenshot on the item of the first array at the top of the input that cites the text the screenshot follows, when `validate` accepts the result, and the export applies it for https images only.
- `quiz`: a request a section, sent once its quiz is written, writes the content for its lessons, checked like quiz questions, and code builds the block and places it after the last text of its lesson that cites what it covers. The lesson writer is never offered it.
  - `from: 'question'` with `fromQuestion(question)`: at most one single-answer question a lesson on its main point, with one sentence on why its answer is right (`why`). Its item may be one an exercise tests, never as a copy of that question. It must meet the quiz option rules and pass the blind key check, and its reason the claim check, else it is dropped and reported.
  - `from: 'pairs'` with `fromPairs(pairs)`: the key terms a lesson's sources define, each with its meaning. They are matched blind to their shuffled meanings and each meaning is checked as a claim; a lesson keeps a deck only with at least two verified terms.
  - The matching game's rounds come from the same key terms: one or two rounds of 3–8 of the course's verified terms, leaving out any whose meaning names a term.

Every catalogued block needs at least two items in each list at the top of its input.

## Rendering on a new surface

Blocks render anywhere through `BlockReader` (view) and `BlockEditor` (edit) from `features/block/components/`:

- Give the reader a `BlockViewHost`. It supplies the one thing that differs per surface, the video player.
- Give the editor a `BlockListApi` loaded with a `BlockOwner`. `createLessonBlockOwner` in `features/course/utils/lesson-block-owner.ts` is the lesson implementation. A new owner implements the same interface against its own endpoints. Its `updateData` returns `{ status: 'conflict', reason }` when `expectedVersion` is stale, so the list reloads and retries once, and `{ status: 'failed' }` for any other error, so the list restores the saved block without retrying. On `failed`, the owner shows its own error message.

Placements are stored per lesson today (`block_placement.lesson_id`). A second owner needs its own nullable foreign-key column on `block_placement`, with a check that exactly one owner column is set, plus routes that reuse `packages/core/src/services/block/block.ts`.
