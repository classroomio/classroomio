# @cio/ui

UI component library for ClassroomIO, built with Svelte 5 and Tailwind CSS.

## Package Information

- **Name**: `@cio/ui`
- **Type**: Svelte component library
- **Framework**: Svelte 5
- **Styling**: Tailwind CSS with custom `ui` prefix

## Folder Structure

```
packages/ui/
├── src/
│   ├── base/          # Components from shadcn-svelte
│   ├── custom/        # Components from other sources or built on top of base components
│   ├── hooks/         # Reusable Svelte hooks
│   ├── tools/         # Utility functions (cn, sanitize, etc.)
│   ├── index.css      # Global styles
│   └── index.ts       # Main export file
├── package.json
├── components.json    # shadcn-svelte configuration
└── jsrepo.json        # jsrepo configuration
```

## Storybook

We maintain a Storybook instance at `packages/storybook` to make it easy to browse, visualize, and reuse every UI component in the app. Instead of digging through source code or guessing how a component looks, you can see each piece rendered in isolation with its variants, props, and states documented.

This is especially useful when you're building a new feature and need to find the right existing component — check Storybook first before creating something from scratch.

<img alt="Storybook Preview" src="https://brand.cdn.clsrio.com/storybook-preview.png" />

To run it locally:

```bash
cd packages/storybook && pnpm dev
```

See `packages/storybook/README.md` for detailed instructions on creating stories and publishing.

## Content Structure

### Base Components (`src/base/`)

All components in the `base` directory are primarily from [shadcn-svelte](https://www.shadcn-svelte.com/). These are the foundational UI components that follow the shadcn design system.

**Guidelines:**

- Any new component from shadcn-svelte should be added to the `base` directory
- Components are organized in their own folders with an `index.ts` file for exports
- Each component folder typically contains the main component file(s) and an `index.ts` export file

**Examples:**

- `base/button/` - Button component from shadcn-svelte
- `base/dialog/` - Dialog component from shadcn-svelte (see [Dialog button hierarchy](#dialog-button-hierarchy) below)
- `base/tooltip/` - Tooltip component from shadcn-svelte

### Custom Components (`src/custom/`)

Components in the `custom` directory come from various sources or are built on top of base components:

1. **External Sources:**
   - Components from [shadcn-svelte-extras](https://www.shadcn-svelte-extras.com/)
   - Components from [Edra Editor](http://edra.tsuzat.com/) (rich text editor)
   - Other third-party component libraries

2. **Extended Components:**
   - Any component that builds on top of shadcn-svelte base components
   - Custom implementations that extend base component functionality

**Examples:**

- `custom/code/` - From shadcn-svelte-extras (syntax-highlighted code block with copy and overflow)
- `custom/underline-tabs/` - From shadcn-svelte-extras
- `custom/editor/` - Rich text editor based on Edra/Tiptap
- `custom/image-cropper/` - Custom image cropping component
- `custom/checkbox-field/` - Field component built on top of base Checkbox
- `custom/newsfeed-reactions/` - Newsfeed reaction picker and summary used by course and program feeds
- `custom/course-creator/` - ChatGPT-style course creation input with level and type selects
- `custom/attention-highlight/` - Prop-driven focus pulse and smooth scroll wrapper to draw user attention to specific items
- `custom/question-type-picker/` - Question type picker modal and QuestionTypeIcon glyph/icon component
- `custom/org-landing-page/` - 11-theme org and course landing page system, including `LearnerMenu` authenticated popover
- `custom/add-block/` - the add-content entry points for lessons (`Menu` between-block plus, `Grid` tile grid, `Row` floating add bar, `AiButton` Ask AI trigger, `AiLauncher` Ask AI pill that expands into a panel, `Item` choice button)
- `custom/block/` - lesson block container (ordering, gap menus, rail) and presentational blocks (image, document, slide, video, note, chart, flashcards, tabs, multiple choice, process, HTML)

### Question type icon (`src/custom/question-type-picker/question-type-icon.svelte`)

Renders a question type glyph tile or Lucide icon based on `key` (QuestionTypeKey) or `typeId` (number), matching the design system from the question type picker.

| Prop        | Type                        | Default | Description                                          |
| ----------- | --------------------------- | ------- | ---------------------------------------------------- |
| `key`       | `QuestionTypeKey \| string` | `null`  | Question type key (e.g. `'RADIO'`, `'SHORT_ANSWER'`) |
| `typeId`    | `number`                    | `null`  | Numeric question type ID                             |
| `class`     | `string`                    | `''`    | Additional classes for the container tile            |
| `iconClass` | `string`                    | `''`    | Additional classes for the inner Lucide icon         |

```svelte
<QuestionTypeIcon typeId={offender.typeId} />
<QuestionTypeIcon key="SHORT_ANSWER" class="ui:size-8" />
```

### Attention highlight (`src/custom/attention-highlight/`)

Wrapper component that highlights its content with an animated focus pulse ring and smooth scrolls into view when triggered.

| Prop          | Type                    | Default     | Description                                                                     |
| ------------- | ----------------------- | ----------- | ------------------------------------------------------------------------------- |
| `highlight`   | `boolean`               | `false`     | When true, triggers the pulse animation and auto-scroll                         |
| `trigger`     | `number`                | `0`         | Incremental counter to imperatively trigger the pulse animation and auto-scroll |
| `duration`    | `number`                | `3`         | Duration of the pulse animation in seconds                                      |
| `autoScroll`  | `boolean`               | `true`      | Whether to smoothly scroll the element into view on trigger                     |
| `scrollBlock` | `ScrollLogicalPosition` | `'center'`  | Scroll alignment (`'center'`, `'start'`, `'nearest'`, `'end'`)                  |
| `id`          | `string`                | `undefined` | Optional DOM element id                                                         |
| `class`       | `string`                | `''`        | Additional CSS classes                                                          |
| `onComplete`  | `() => void`            | `undefined` | Callback fired when the duration timer completes                                |

```svelte
<!-- Declarative (e.g. from URL / state) -->
<AttentionHighlight highlight={isHighlighted} duration={3}>
  <div class="rounded border p-4">Content to highlight</div>
</AttentionHighlight>

<!-- Imperative (e.g. from button click) -->
<AttentionHighlight trigger={triggerCount} duration={3}>
  <div class="rounded border p-4">Content to highlight</div>
</AttentionHighlight>
```

### Brand wash (`src/custom/animation/brand-wash/`)

Decorative background layer: a top-down gradient tinted from `--primary` with an optional faded dot grid. Because it reads `--primary`, it renders in ClassroomIO blue on the app and in the org's theme colour on org sites. Place it as the first child of a `relative` container; later siblings stack above it.

| Prop    | Type      | Default     | Description                 |
| ------- | --------- | ----------- | --------------------------- |
| `dots`  | `boolean` | `true`      | Show the masked dot grid    |
| `class` | `string`  | `undefined` | Additional classes on layer |

```svelte
<div class="relative">
  <BrandWash />
  <div class="relative">Content</div>
</div>
```

### Block skyline (`src/custom/animation/block-skyline/`)

Ambient brand animation: notch blocks drop in one at a time and stack. By default they clear together and repeat on a 10s loop; with `loop={false}` they drop in once and stay. Hidden from assistive tech and static under `prefers-reduced-motion`. Tones come from `--muted` and `--primary`. Use it for ClassroomIO-branded surfaces only, not org sites.

| Prop     | Type      | Default     | Description                                                          |
| -------- | --------- | ----------- | -------------------------------------------------------------------- |
| `loop`   | `boolean` | `true`      | Clear and repeat every 10s; `false` drops in once and stays          |
| `repeat` | `number`  | `1`         | Repeats the column pattern across the width (extra copies from `md`) |
| `rows`   | `number`  | `3`         | Tallest stack; values above 3 add same-size blocks to every column   |
| `class`  | `string`  | `undefined` | Width / placement                                                    |

```svelte
<BlockSkyline class="w-full max-w-[400px]" />

<!-- Taller stacks -->
<BlockSkyline rows={6} class="w-full" />

<!-- Full-width page footer -->
<BlockSkyline loop={false} repeat={3} class="absolute inset-x-0 bottom-0 px-4" />
```

### Notch cutout utility (`ui:notch-cutout`)

Cuts the brand notch (a trapezoid with flared top corners and rounded bottom corners) out of an element's top edge with a CSS mask, so it reads correctly over gradients and images. Tune it with `--notch-x` (default `2.5rem`), `--notch-w` (`46px`) and `--notch-h` (`11px`). Masks clip `box-shadow`, so put shadows on a wrapper with `drop-shadow`.

```svelte
<div class="drop-shadow-md">
  <Card.Root class="ui:notch-cutout">…</Card.Root>
</div>
```

### Exercise question (`src/custom/exercise-question/`)

Learner and author UIs for exercise questions (take, preview, review, submission, edit per question type).

- **`renderers/shared/`** — Cross-type presentation pieces reused by multiple question families (for example `labeled-value-row.svelte`, `mcq-preview-option-row.svelte`, `submission-response-pie-chart.svelte`). Mode entry files stay thin; add new shared pieces here when two or more types need the same markup.
- **`renderers/<question-type>/`** — One folder per type (`radio`, `numeric`, …) containing `take.svelte`, `preview.svelte`, and optional `review.svelte`, `submission.svelte`, `edit.svelte`, plus type-specific fragments (for example `numeric-expected-fields.svelte`, `ordering-display.svelte`).
- **`renderers/option-image.svelte`**, **`renderers/submission-utils.ts`** — Existing shared helpers at the `renderers/` root; keep importing from there unless consolidating in a later pass.

**Types with heavier or distinct UIs** (textarea editor, file upload, matching/hotspot authoring, link lists) intentionally keep separate `take` / `preview` implementations until a second consumer (for example a dedicated `review` mode) justifies extracting more shared fragments.

### Image lightbox (`src/custom/image-lightbox/`)

Full-screen image viewer for screenshots and other detailed images. `ZoomableImage` renders an image uncropped (`object-contain`) as a button with a hover "enlarge" hint. `ImageLightbox` opens one image or a gallery: click or `+`/`-` to zoom (up to 300%), arrow keys or the side buttons to move between images, Esc or a click on the backdrop to close. Both `open` and `index` are bindable. Copy is passed via `labels: ImageLightboxLabels` (`close`, `zoomIn`, `zoomOut`, `previous`, `next`). Exercise question and option images, and image, tab and process blocks, use both in every non-edit mode. See `Molecules/ImageLightbox` in Storybook.

```svelte
<ZoomableImage {src} {alt} enlargeLabel="Click to enlarge" onclick={() => (open = true)} />
<ImageLightbox images={[{ src, alt }]} {labels} bind:open />
```

### Board frame (`src/custom/board-frame/`)

`BoardFrame` wraps one image in the ClassroomIO browser board used for help screenshots: browser chrome with three dots and a URL pill, the paper-colored board, a shelf and two feet. It mirrors the geometry in `apps/help/scripts/frame-screenshot.mjs`, so a framed image looks the same whether it is composited at build time or loaded at runtime. Pass `src`, `alt`, and optionally `url` (the text in the address pill, truncated with an ellipsis). The frame scales with its container width, and the image keeps its aspect ratio uncropped. See `Molecules/BoardFrame` in Storybook.

```svelte
<BoardFrame src={coverUrl} alt={title} url="feedback.classroomio.com/updates" />
```

### Video guide (`src/custom/video-guide/`)

Entry points for a short YouTube walkthrough of a feature. All three open the same dialog component, which plays the video from `youtube-nocookie.com` with autoplay. They take a YouTube `videoId` rather than a URL. Pass every label from the host app (`closeLabel` falls back to an untranslated "Close").

- `VideoGuideCard`: a thumbnail card with a play button, optional `badgeLabel` and `actionLabel`, and a `description`. Use it in an empty state or under a setup guide. It is centred with `max-w-md`; pass `align="start"` to keep it at the start of its container.
- `VideoGuideButton`: a button with a play icon and a `label`. Takes the `Button` `variant` (default `outline`) and `size`.
- `VideoGuideDialog`: the dialog on its own, for a custom trigger. Bind `open`.

`title` is the dialog title and the iframe title, and `closeLabel` is its close button. The card and the button own their dialog, and `open` is bindable on both. See `Molecules/VideoGuide` in Storybook.

```svelte
<VideoGuideCard
  videoId="9hpGCqzypLk"
  title={$t('video_guide.lesson_blocks.title')}
  description={$t('video_guide.lesson_blocks.description')}
  badgeLabel={$t('video_guide.new_badge')}
  actionLabel={$t('video_guide.watch_video')}
  closeLabel={$t('video_guide.close')}
/>
```

### Coach mark (`src/custom/coach-mark/`)

`CoachMark` is a small primary-colored tip with a pointer that sits under the control it introduces. Render it inside a `relative` wrapper around that control. It takes a `title`, an optional `description`, a `dismissLabel`, and an optional `actionLabel` with `onAction` and an `actionIcon` snippet. `align` (`end` by default, or `start`) picks which edge of the wrapper the tip and its pointer line up with; `class` and `arrowClass` override the position, for example at a breakpoint.

Pass `storageKey` to show the tip once: it is stored in `localStorage` when the tip is dismissed, when its action runs, or when the tip is removed from the page, and the tip stays hidden afterwards. Without `storageKey` it shows on every mount. See `Molecules/CoachMark` in Storybook.

```svelte
<div class="relative">
  <LessonModeToggle {mode} onToggle={toggleMode} />
  <CoachMark
    title={$t('video_guide.lesson_blocks.coach_title')}
    description={$t('video_guide.lesson_blocks.coach_description')}
    dismissLabel={$t('video_guide.dismiss')}
    actionLabel={$t('video_guide.watch_video')}
    storageKey="classroomio:lesson-blocks-coach-mark-seen"
    onAction={() => (videoOpen = true)}
  />
</div>
```

### Changelog cover (`src/custom/changelog-cover/`)

`ChangelogCover` is the fallback image for a changelog entry that has no cover. It draws a 1600×838 SVG in the brand style (sand background, the blue ClassroomIO mark and wordmark, a heavy Geist title with tight tracking, Geist Mono labels and a hairline) from `title`, with optional `label` (top right, default "Changelog") and `footer` (bottom left, for example a date). SVG text cannot wrap, so `layoutChangelogTitle` from `@cio/utils/functions/changelog-cover` wraps the title and steps the font size down for long ones, cutting a very long title with an ellipsis. The SVG fills its container (`preserveAspectRatio="xMidYMin slice"`, so a wide crop keeps the top row and trims from the bottom), so give the parent the aspect ratio. It inherits the page's Geist when loaded and falls back to system fonts otherwise. See `Molecules/ChangelogCover` in Storybook.

```svelte
<div class="aspect-video w-full overflow-hidden rounded-md border">
  <ChangelogCover {title} footer="Oct 5, 2026" />
</div>
```

### Question type picker (`src/custom/question-type-picker/`)

Marketing / demo widget: left-hand list of question types and a live **take**-mode preview using `ExerciseQuestion.QuestionRenderer`. Copy is English-only (no dashboard i18n). Also consumed by the **`@cio/embeds`** app as a CDN bundle (`apps/embeds`).

### Attachment list (`src/custom/attachment-list/`)

Presentational list for lesson (or similar) file attachments with **view** and **edit** modes. View mode shows a header (paperclip + title + file count) and rows with view/download icon buttons. Edit mode shows sortable rows (when `onReorder` is provided) with a drag handle, view, and delete actions. Copy is passed via the `labels: AttachmentListLabels` prop (including `reorder` for the drag handle) so dashboard wrappers can supply translated strings. `AttachmentListFile.type` accepts a file extension or MIME type for icon styling. See `Molecules/AttachmentList` in Storybook.

### Upload file card (`src/custom/upload-file-card/`)

One compact row (about 52px) for a file that is uploading or has uploaded, meant to be stacked into an upload queue next to `FileDropZone`. A file-type badge (`PDF`, `CSV`, `XLSX`, `IPYNB`, `PY`, …) sits on the left, with the file name and a one-line status beside it. While the file is in flight the card fills with a gradient that sweeps to `progress` and a 2px bar tracks the same value along the bottom edge. `status` is `queued`, `uploading`, `processing`, `done` or `error`: `queued` shows `labels.queued` until the queue starts the file, `uploading` shows the percentage, `processing` shows `labels.processing` with a full, pulsing bar while the server prepares a file whose bytes are already sent, `done` fades the fill and shows a green check, and `error` shows `labels.failed` followed by `errorMessage` (or the file size when there is none), with a Retry button when `onRetry` is passed. `onRemove` renders an icon-only secondary button on every state except `done`, so a finished file is never deleted by accident. Copy is passed via `labels: UploadFileCardLabels`, including the `uploading(percent)` and `transferred(uploaded, total)` formatters, so the host supplies translated strings. `size` is in bytes and formatted with `formatSize` (default `formatFileSize`). `FileTypeBadge` is the primary-tinted tile with the file extension (`size="sm"` or `"md"`); use it on its own for file pickers such as the lesson document library. See `Molecules/UploadFileCard` in Storybook.

```svelte
<UploadFileCard
  name={item.file.name}
  size={item.file.size}
  status={item.status}
  progress={item.progress}
  {labels}
  onRemove={() => queue.remove(item.id)}
  onRetry={() => queue.retry(item.id)}
/>
```

### Slide embed (`src/custom/slide-embed/`)

Guided picker, added-embed card, and 16:9 iframe for lesson slide decks. Copy is passed via `labels` so the dashboard can translate. The picker accepts a **full iframe** and offers a one-click switch when the pasted embed belongs to a different platform than the selected tab; pasted width/height are ignored and the frame always uses `aspect-video`. Platform marks use the official product logos (Google Slides, Canva, PowerPoint, Keynote, Figma, Prezi, Pitch, Gamma, SlideShare, Beautiful.ai). See `Molecules/SlideEmbed` in Storybook.

### Lesson blocks (`src/custom/block/`, `add-block/`)

The lesson block canvas is split into a reusable **container** and **block bodies**, so any host can render an ordered, draggable list of mixed content. Import via `import * as AddBlock from '@cio/ui/custom/add-block'` and `import * as Block from '@cio/ui/custom/block'` (legacy names such as `BlockList`, `ImageBlock`, `AddContentMenu` remain exported as aliases inside those namespaces).

**Container**

- `Block.List` hosts ordering (drag and drop via `svelte-dnd-action`), the gap `+` rows, the scroll rail and active-block tracking, the insert highlight, and the drag hint. It is generic over `T extends { id: string }` and takes `items`, `editable`, `spacingClass`, `addChoices`, `onAdd(type, index)`, optional `addAiLabel` / `addAiShortcut` / `onAddAi()` for the gap menu's Ask AI button, `addNewLabel` for the New badge on `isNew` choices, `addMoreChoices` (with `addMoreLabel`, `addSearchLabel`, `addNoResultsLabel`, `addComingSoonLabel`) for an All blocks tile in the gap menu, `gapTestId` for the gap `+`, `onReorder(items)`, and a `renderItem({ item, index, total, highlighted })` snippet. The scroll rail is a column of short horizontal dashes, one per block, with the active block drawn longer and in the primary colour. The dash the tooltip points at grows the most (the most recently hovered or keyboard-focused dash that is still hovered or focused), and its neighbours grow in two decreasing steps. Hovering a dash or giving it keyboard focus (`:focus-visible`) shows one shared tooltip beside it with that block's title and optional description. Moving the pointer or keyboard focus to another dash while it is open slides the tooltip to that dash and fades in the new text instead of closing and reopening it; with reduced motion it appears, hides and moves without animating. The pointer can move onto the open tooltip without closing it. The tooltip follows its block by id, so it hides if that block is removed. Hover and keyboard focus are tracked separately and the most recent one wins: when either the pointer or keyboard focus leaves the rail while the other is still tracked on a dash, the tooltip returns to that dash, and it hides once neither is on the rail. Pressing a dash with the pointer ends keyboard tracking, so a clicked dash keeps the tooltip only while the pointer stays on the rail. Escape hides it until the pointer enters a dash or a dash receives keyboard focus. Clicking a dash scrolls to that block. Each dash's accessible name is `goToBlockLabel(n)` (1-based) followed by the title and description. Pass `scrollRailLabel` (the rail's accessible name) and `goToBlockLabel(n)` (1-based; the start of each dash's accessible name), both required; `itemTitle(item, index)` sets the tooltip's main line (it falls back to `goToBlockLabel(n)`) and `itemDescription(item, index)` adds a muted second line, omitted when empty. While a gap menu is open, every block dims and the menu stays at full opacity. With no items it shows an `Empty` card illustrated with `MachineBlankLesson`; pass `emptyMachineHeading` with the translated label drawn on the machine (defaults to `LESSON`), or `emptyIcon` to show an icon instead. `emptyTitle` and `emptyDescription` show in both modes. Pass `emptyAction` to render an action inside the empty card in either mode, and `showRail={false}` when the list is embedded in a narrow panel.
- `Block.Shell` renders a single block's frame: optional drag handle, type label, example badge, actions dropdown (`menuItems`), and the `highlighted` ring.
- `AddBlock.Menu` is the between-block `+` row that opens a popover with a small `AddBlock.Grid` of `choices` and, when `aiLabel` and `onAi` are passed, an "Ask AI instead" `AddBlock.AiButton`. Pass `moreChoices` (with `moreLabel`, `searchLabel`, `noResultsLabel`, `comingSoonLabel`) to add an All blocks tile; it closes the popover and opens the All blocks drawer, and a block picked there is added at that gap. The popover opens above the `+` when it fits, below when only that side fits, and otherwise on the roomier side with a height cap so it scrolls instead of leaving the viewport. The `+` is always visible; the guide lines beside it appear when the row is hovered or focused.
- `AddBlock.Grid` is a grid of choice tiles with neutral icons (`choices`, `label`, `size`, `newLabel`, `testId`, `onSelect`). A choice with `isNew` shows a `newLabel` pill on the tile's top edge; `AddBlock.Item` and `AddBlock.Menu` take the same `newLabel`. Pass `moreChoices` (with `moreLabel`, `searchLabel`, `noResultsLabel`, `comingSoonLabel`) to append an All blocks tile, which switches the grid to six columns and opens the same All blocks drawer as `AddBlock.Row`; pass `onMore` to open a drawer the host owns instead. `size="lg"` is the large empty-state grid: five columns (six with All blocks), two (three) when the grid is narrower than 480px. `size="sm"` is the gap menu: five columns, three below 380px.
- `AddBlock.Catalog` is the searchable All blocks list (`choices`, `label`, `searchLabel`, `noResultsLabel`, `newLabel`, `comingSoonLabel`, `autofocus`, `testId`, `onSelect`). It lists choices under their `group` heading in order of first appearance, three tiles per row (two below 400px), each with an icon, the label, an inline `newLabel` or `comingSoonLabel` pill, and the `description`. A `comingSoon` choice is `aria-disabled` and ignores clicks, but still takes hover and focus. `onActiveChange(choice, tile)` fires when a tile is hovered or focused, and with `null`s when the pointer or focus leaves. The search matches label, description and group.
- `AddBlock.AiLauncher` is an Ask AI pill that expands in place into a panel (`label`, `panelLabel`, `shortcut`, `open`, `onOpen`, `panel` snippet, test ids). Opening it grows the pill to its open width, then reveals the `panel` snippet from the trigger outwards with the same clip-path timing as `AddBlock.Row`; closing plays both steps in reverse and returns focus to the trigger.
- `AddBlock.AiButton` is the Ask AI trigger (`label`, `shortcut`, `variant`, `expanded`, `testId`, `onclick`): `variant="pill"` is the raised pill `AddBlock.AiLauncher` uses, with the shortcut as keycaps, and `variant="menu"` is the full-width button at the bottom of the gap menu.
- `AddBlock.Item` is one choice button: an icon above a label, with `compact`, `hideLabelOnMobile`, and `testId` props. `AddBlock.Row` renders it at 12px with the label hidden on mobile.
- `AddBlock.Row` is the lesson add bar, inside an empty lesson and floating at the bottom once it has blocks: Ask AI trigger, choice buttons, and the AI panel shell. `aiOpen` drives an animated clip-path reveal of the `aiPanel` snippet, keeps the toolbar `inert` while open, and restores focus to the trigger on close. Pass `moreChoices` (with `moreLabel`, `searchLabel`, `noResultsLabel`, `comingSoonLabel`) to add an All blocks button after the pinned `choices`; it opens a drawer from the right with an `AddBlock.Catalog` of every choice, which closes on select, Escape or an outside click.
- `AddBlock.CatalogSheet` is that All blocks drawer on its own (`choices`, `label`, the catalog labels, `testId`, `onSelect`, and a `trigger({ open, toggle })` snippet). Hovering or focusing a tile shows `AddBlock.Preview` beside the drawer.
- `AddBlock.Preview` is the hover card for a choice (`choice`, `anchor`, `newLabel`, `comingSoonLabel`): an animated scene, the label with its pill, and the choice's `caption`. It sits left of the 480px drawer, centred on the `anchor` tile, and docks to the bottom of the screen at 900px and narrower.
- `AddBlock.PreviewScene` plays one animated scene by key (`scene`) and loops it. `BLOCK_PREVIEW_SCENES` holds the scenes: `note`, `tabs`, `process`, `video`, `slides`, `document`, `image`, `chart`, `flashcards`, `multiple_choice`, `html`, `audio`, `poll`, `timeline`, `code` and `embed`. A choice picks its scene with `scene`, which defaults to its `type`. With reduced motion the scene shows a still frame.

Labels are individual props with English defaults, so the dashboard overrides them with translated copy. All blocks live in `src/custom/block/`:

| Block                                         | Props worth knowing                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | Story                        |
| --------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------- |
| `Block.Image` (+ `Block.ImageSettingsDialog`) | `url`, `alt`, `fit` (`cover` crops to a 16:9 frame, `contain` letterboxes inside it, `natural` keeps the image's own shape, no wider than the column or the file), `editable`, `changeLabel`, `onChange`, `onSaveSettings`, `enlargeLabel`, `lightboxLabels` — outside edit mode a click opens the image in `ImageLightbox`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     | `Blocks/ImageBlock`          |
| `Block.Document`                              | `file`, `editable`, `labels` (`view`, `download`), `changeLabel`, `onView`, `onDownload`, `onChange` — one file per block, shown as a single card                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `Blocks/DocumentBlock`       |
| `Block.Slide`                                 | `slide`, `isExample`, `editable`, `frameTitle`, `changeLabel`, `onChange`                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                       | `Blocks/SlideBlock`          |
| `Block.Video`                                 | `title`, `thumbnailUrl`, `fallbackThumbnailUrl`, `durationLabel`, `channelLine`, `metaLine`, `changeLabel`, `onChange`, plus `actions`, `status`, `notice`, and `player` snippets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `Blocks/VideoBlock`          |
| `Block.Note`                                  | `editable`, `contentHtml`, `empty`, `emptyLabel`, plus `editor` and `view` snippets                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `Blocks/NoteBlock`           |
| `Block.ChangeButton`                          | `label`, `onclick`, `disabled` — the hover "Change …" action the source blocks overlay on their media                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                           | `Blocks/BlockChangeButton`   |
| `Block.InlineText`                            | `value`, `editable`, `multiline`, `placeholder`, `maxLength`, `tag`, `onInput`, bindable `ref` — plain text typed straight into a block (titles, questions, card text); Enter ends a single-line field                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                          | `Blocks/BlockInlineText`     |
| `Block.Chart`                                 | `title`, `type` (`bar`, `line`, `pie`, `donut`), `points`, `editable`, `maxPoints` (12), `maxValue`, `titleMaxLength`, `labelMaxLength`, `labels`, plus `on*` callbacks for each edit — one chart drawn in HTML and SVG (no chart library, so it is safe to render on the server) with a summary line, round axis steps for bar and line, and a legend with percentages for pie and donut; it animates in when it scrolls into view. In edit mode the title is typed in place, a `Tabs` list (one tooltip per type) switches the type, and "Edit data" opens a label/value table that redraws the chart as you type                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `Blocks/ChartBlock`          |
| `Block.Flashcards`                            | `cards`, `editable`, `maxCards` (100), `textMaxLength`, `labels`, `onQuestionInput`, `onAnswerInput`, `onAddCard`, `onRemoveCard` — a deck shown one card at a time; the card flips between question and answer, arrows and the arrow keys step through it, and in edit mode a trash button beside the flip button removes the card on screen (hidden on the last card), and a numbered strip lists every card, wrapping onto more rows, to jump to one or add one. Nothing a learner does is saved                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                             | `Blocks/FlashcardsBlock`     |
| `Block.Tabs`                                  | `tabs`, `align` (`left`, `center`, `right`), `editable`, `maxTabs` (10), `nameMaxLength`, `noteMaxLength`, `labels`, a `content` snippet that renders the open tab's image or video, plus `on*` callbacks for each edit — a row of named tabs built on the base `Tabs`, each with a note. In edit mode the open tab's name is typed in place, an X removes it, "Add tab" adds one and selects its name, and a `ToggleGroup` sets the row's position. Outside edit mode tab names never truncate: they wrap, and the row wraps onto more lines when the tabs do not fit. In edit mode each name stays on one line                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                | `Blocks/TabsBlock`           |
| `Block.MultipleChoice`                        | `question`, `options`, `correctOptionId`, `imageUrl`, `editable`, `minOptions` (2), `maxOptions` (10), `questionMaxLength`, `optionMaxLength`, `labels`, plus `on*` callbacks for each edit — one question with one correct answer; learners pick, check and try again, and their answer is never saved                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         | `Blocks/MultipleChoiceBlock` |
| `Block.Process`                               | `steps`, `editable`, `maxSteps` (20), `headingMaxLength`, `bodyMaxLength`, `labels`, plus `on*` callbacks for each edit — a walkthrough shown one step at a time under a numbered stepper (passed steps show a tick); Back, Next and Start over move through it and nothing a learner does is saved. In edit mode the heading and body are typed in place, the toolbar adds the current step's image (an X on the image removes it) and deletes the step, and "Add step" appends one. Step labels wrap under their nodes (the open step's label in full, the others up to two lines); below 560px the labels give way to a "Step N of M" line (`labels.stepCount`). Step images keep their shape and open in `ImageLightbox` outside edit mode (`enlargeLabel`, `lightboxLabels`)                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                               | `Blocks/ProcessBlock`        |
| `Block.Html` (+ `Block.HtmlSourceDialog`)     | `src` (signed page URL; nothing renders when null), `downloadHref` (optional; hides **Download HTML** when absent), `name`, `width` (% of the column), `height` (px), `editable`, `generating`, `immediateInteraction`, `labels`, `onResize`, `onRename` (with `editable`, the file name above the page becomes an inline rename field), `onChange`, `onImmediateInteractionChange`, `onEditWithAi` — renders an author's HTML page in a sandboxed iframe (`allow-scripts allow-modals allow-popups allow-popups-to-escape-sandbox`, no same-origin, lazy-loaded) pointed at `src`; the API serves it with a CSP that allows inline scripts and styles, scripts and requests to `https://*.classroomio.com`, plus the configured embed host (`PUBLIC_EMBED_BASE_URL`) for scripts and the API's `/widgets/` path for requests (so course widgets work), and Google Fonts stylesheets, so other external `https:` scripts, requests and stylesheets are blocked while images, fonts and media still load. The page is inert until **Interact** is clicked, and leaves interact mode on Escape or an outside click, unless `immediateInteraction` is set, which drops the overlay so the page is usable at once; with `editable` and `onImmediateInteractionChange`, the **More actions** menu shows an **Enable immediate interaction** switch with an info tooltip; full screen opens it in a dialog. In edit mode the corner handles resize the width symmetrically and the bottom bar resizes the height, saved once on release. `HtmlSourceDialog` is the Add HTML picker: upload a file, generate with AI from a template or a prompt, paste code, or (when the host passes the `library` snippet) pick a saved page from a **Library** tab labelled by `labels.libraryTab` | `Blocks/HtmlBlock`           |

`Block.Video` and `Block.Note` are presentational: the host injects its own player, editor, dropdown, and math-rendering wrapper through snippets, while the block owns layout, chrome, and the example states.

### Reading density (`src/custom/density-control/`)

`DensityControl` pairs a compact segmented toggle with a live gap swatch, mirroring the lesson-editor prototype: picking Compact / Comfortable / Spacious updates the swatch gaps (4 / 7 / 11px) with a short transition. It takes `value`, `options` (`{ value, label }[]`, labels injected by the host so copy stays translated), `onChange`, `groupLabel`, and an optional `testIdPrefix` for per-option hooks. See `Molecules/DensityControl` in Storybook.

### Public course Copy Page (`src/custom/public-course/copy-page-button.svelte`)

Split button used on public lesson pages when the course has Markdown export enabled. Primary action copies the lesson Markdown; the chevron menu offers View as Markdown, Open in ChatGPT, and Open in Claude. Both halves use `variant="secondary"`. Copy is passed via `labels: CopyPageLabels`. The host app supplies `markdownUrl` plus ChatGPT/Claude URLs (see `buildStudyChatUrl`) and snackbar callbacks. Render it through `PublicLessonView`'s `titleActions` snippet (its `content` snippet replaces the default video and body with host-rendered content, which the dashboard uses for lesson blocks) so it sits beside the lesson title at every breakpoint, with `ShareButton` to its right. The outline rail still has the matching copy / share / chat actions. See `Molecules/PublicCourse` → **Lesson · Copy Page split button** in Storybook.

### Public course Share button (`src/custom/public-course/share-button.svelte`)

Icon-only secondary share control for the public lesson/exercise title row. Opens the same Facebook / LinkedIn / X / Instagram menu as `OutlineRailActions`. Copy is passed via `labels: ShareActionLabels`. Instagram copies the page URL and the host shows a snackbar via `onInstagramCopied`. The outline rail keeps its own share row on `lg+`.

### Public course outline rail actions (`src/custom/public-course/outline-rail-actions.svelte`)

Muted icon+label links rendered **under** `PageOutline`, separated by a top border. Matches the docs-site pattern (copy, share, open in chat):

- **Copy as Markdown** — same fetch as Copy Page; only when `markdownUrl` is set.
- **Share on social media** — dropdown for Facebook, LinkedIn, and X (intent URLs). Instagram copies the page URL (there is no web share intent) and the host shows a snackbar via `onInstagramCopied`.
- **Open in chat** — dropdown for ChatGPT and Claude when those URLs are passed.

Pass copy via `labels: OutlineRailActionLabels`. Render through `PublicLessonView` / `PublicExerciseView`'s `outlineActions` snippet. Share-only is valid for exercises. See `Molecules/PublicCourse` → **Lesson · outline rail actions**.

### Page outline (`src/custom/page-outline/`)

Sticky in-page table of contents for long-form content (public lessons, exercises, docs). Pass `items: PageOutlineItem[]` (`id`, `title`, `level` 1–3). Clicking an item updates the URL hash, restores that hash on reload, and highlights the active heading via `IntersectionObserver`. Hierarchy is shown with indent (`h1` / `h2` / `h3`) along a dotted left rail; the active item uses the primary color.

**Hidden on mobile by default.** `hideBelow` defaults to `lg` (`hidden` below that breakpoint). Pass `never` when the parent already hides the rail (for example `PublicLessonView`'s `aside`). Pin the rail to the **page** edge (a full-width flex sibling of the article column), not next to a centered content max-width. Put copy / share / chat links under the outline via `OutlineRailActions` (see **Public course outline rail actions**). Helpers: `injectHeadingIds(html, used?)` rewrites `h1`–`h3` with unique ids and returns outline entries (pass one shared `used` set when a page renders several HTML fragments, such as lesson blocks, so ids match the outline built from the joined body); `withPageTitle` prefixes the page title; `outlineFromSections` builds a title + subsection list. See `Molecules/PageOutline` in Storybook.

### Comment tree (`src/custom/comment-tree/`)

Presentational parts for an arbitrarily deep comment thread. All copy is passed in, so dashboard wrappers supply translated strings. See `Molecules/CommentTree` in Storybook.

- `Root` / `Item` — layout wrappers.
- `Node` — the recursive node. It renders one comment via the `body` snippet, then recurses over `node.children`. It imports its own file to recurse (`svelte:self` is deprecated in Svelte 5). Indent is applied as an inline `padding-left` from `indentStep` rather than a class, because a composed `ui:pl-*` string would never be emitted. At `indentCap` (default 5) indenting stops and `onContinueThread` is offered instead, so deep chains stay readable on narrow screens. Collapse state is not held by the node — pass `isCollapsed(id)` and `onToggleCollapse(id)` so it survives remounts and sibling appends.
- `CollapseToggle` — the `[−]` / `[+]` control. Carries `aria-expanded` and `aria-controls` pointing at the children container.
- `ThreadLine` — the vertical rail beside a nesting level; a real `<button>` so it is a keyboard-safe target, with `tabindex="-1"` to avoid a duplicate tab stop per level.
- `MoreReplies` — one control for both "N more replies" (`kind="more"`) and "Continue this thread" (`kind="continue"`).
- `Header` — avatar, name, optional `roleBadge`, date, and an edit/delete dropdown gated by `canEdit` / `canDelete`.
- `Content` — sanitizes and renders comment HTML.
- `Actions` — reply button plus an optional delete dropdown.
- `Input` — the composer, with optional "replying to" chrome that is live UI state and never persisted.
- `ReplyingTo` — the "↳ Replying to @X" line. Only for rows written before replies carried a real parent, where the visual parent is the thread root rather than the comment being answered.
- `Replies` — superseded by `Node`; kept for compatibility and no longer used.

### Live session card (`src/custom/live-session-card/`)

Presentational card for a live-class lesson with three states (`live`, `upcoming`, `ended`) derived from `lessonAt` + `durationMinutes`, or forced via the `status` prop (used by Storybook). Shows a join/copy action set when live, an "Add to calendar" combo button (Google, Outlook.com, Office 365, Yahoo, plus an `.ics` download for Apple) and a countdown when upcoming. When ended, a "Watch recording" button opens `recordingUrl` if one is set. All copy is passed in via the `labels: LiveSessionLabels` prop, so the dashboard wrapper supplies translated strings; `onCopyLink` fires after the link is copied (e.g. for a snackbar). See `Molecules/LiveSessionCard` in Storybook.

### Action popover (`src/custom/action-popover/`)

Popover with a scrollable body, an optional search bar, and a pinned full-width action button in the footer. Import as `import { ActionPopover } from '@cio/ui/custom/action-popover'`. The default trigger is an outline icon `Button` with a plus icon; pass a `trigger` snippet (receives `{ props }` to spread on your own control) to replace it. Content is passed via the `children` snippet and scrolls at `max-h-64` (override with `bodyClass`). When `buttonText` is set, the footer renders below a border; clicking it awaits `onAction` (showing a spinner when it returns a Promise) and closes the popover unless `closeOnAction` is false. Omitting `buttonText` renders no footer. All copy comes from props, so dashboard wrappers supply translated strings.

Passing `searchPlaceholder` renders a search input above the scrollable body — independent of `title`, so it works with or without a heading. The component does not filter content itself; bind `searchQuery` (cleared automatically when the popover closes) and filter your list in the consumer.

| Prop                | Description                                                  |
| ------------------- | ------------------------------------------------------------ |
| `title`             | Optional heading rendered above the scrollable body          |
| `buttonText`        | Footer button label; omit to render no footer                |
| `onAction`          | Footer button handler; may return a Promise (shows loading)  |
| `buttonDisabled`    | Disables the footer button                                   |
| `buttonLoading`     | Forces the footer loading state                              |
| `closeOnAction`     | Close the popover after the action resolves (default `true`) |
| `align`             | Popover alignment (default `start`)                          |
| `contentClass`      | Extra classes on `Popover.Content` (e.g. width)              |
| `bodyClass`         | Extra classes on the padded body wrapper                     |
| `searchPlaceholder` | Show a search bar when provided; used as its placeholder     |
| `searchQuery`       | Bindable search query; cleared when the popover closes       |
| `open`              | Bindable open state                                          |
| `trigger`           | Optional snippet replacing the default plus-icon trigger     |
| `children`          | Snippet with the popover body content                        |

See `Molecules/ActionPopover` in Storybook.

### Vimeo link form (`src/custom/vimeo-link-form/`)

Form component for validating, normalizing, and attaching Vimeo video links (standard, channels, showcases, and unlisted URLs with privacy hashes). Displays domain-level privacy guidance with a one-click host copy button and a direct link to Vimeo's official domain privacy documentation.

| Prop                  | Purpose                                                                                          |
| --------------------- | ------------------------------------------------------------------------------------------------ |
| `inputLabel`          | Text label for the link input                                                                    |
| `inputPlaceholder`    | Placeholder text inside the input                                                                |
| `addButtonLabel`      | Label for the submit button                                                                      |
| `invalidVimeoMessage` | Error text displayed when the input contains invalid Vimeo links                                 |
| `privacyHintPrefix`   | Optional leading text before the copyable domain badge                                           |
| `privacyHintSuffix`   | Optional trailing text after the copyable domain badge                                           |
| `disabled`            | Disables the input and submit button                                                             |
| `onSubmit`            | Callback `(links: string[]) => Promise<void> \| void` invoked with deduplicated, canonical links |
| `onInputChange`       | Optional callback when the raw input text changes                                                |

See `Molecules/VimeoLinkForm` in Storybook.

### Media player (`src/custom/media-player/`)

Unified video player component supporting HTML5 video (direct MP4 and HLS via `hls.js`), YouTube embeds, and Vimeo videos via the official `@vimeo/player` SDK.

**Features:**

- **Native Vimeo SDK Integration**: Seamless playback with strict-origin referrer policy and unlisted privacy hash support (`?h=...`).
- **Domain Privacy Error Recovery**: Automatically detects Vimeo `PrivacyError` events on domain-restricted videos, providing instructors with the exact host to whitelist and a live Retry button, while displaying a learner-friendly notice in learner mode.
- **HLS Adaptive Streaming**: Plays master manifests through hls.js with automatic rendition selection. Segments are authorized by a short-lived signed cookie that the player renews before it expires, or by the viewer's session. Players that cannot send cookies use a signed token in the manifest URL path (`/hls/<assetId>/t/<token>/<manifest path>`, valid for 4 hours).
- **YouTube Embeds**: Lightweight iframe embed with responsive aspect-ratio wrappers.

| Option                    | Purpose                                                                                                                                                                                                                                                                                                                                                                         |
| ------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `source`                  | `VideoSource` object (`type: 'upload' \| 'hls' \| 'youtube' \| 'vimeo' \| 'generic'`, `url`, `metadata`, `tracks`)                                                                                                                                                                                                                                                              |
| `options.isLearnerView`   | When `true`, displays learner-friendly fallback messages instead of technical configuration hints                                                                                                                                                                                                                                                                               |
| `options.onTimeUpdate`    | Callback invoked as playback position advances                                                                                                                                                                                                                                                                                                                                  |
| `options.onPlayerReady`   | Callback invoked when the underlying player SDK is initialized                                                                                                                                                                                                                                                                                                                  |
| `options.vimeoRetryLabel` | Optional label override for the Vimeo playback retry button                                                                                                                                                                                                                                                                                                                     |
| `options.resumeAtSeconds` | Where a returning viewer left off, in seconds. Upload playback only: before the first play the player seeks there and, for HLS, loads one fragment so the frame and progress bar show the position. Ignored once playback has started                                                                                                                                           |
| `options.onBeforeHlsLoad` | HLS only. Mints the playback cookie and returns `{ expiresInSeconds?, authExpired? }`. Called before the manifest loads, shortly before `expiresInSeconds` elapses, after a playlist or segment request is rejected as unauthorized, and on reload. If it throws, playback continues and the call is retried a few times. Return `authExpired: true` to show the sign-in prompt |

### Button group toolbar variant (`src/base/button-group/`)

`ButtonGroup.Root` takes a `variant`: `default` (the default) joins its buttons into one segmented control, and `toolbar` draws a floating strip of icon buttons. A toolbar group has a `bg-background` fill, a border and a small inner padding. Its buttons keep their own rounded corners, sit transparent over the fill at rest, and fill with `bg-secondary` only on hover or keyboard focus. A disabled button stays unfilled.

Keep `variant="secondary"` and `size="icon-sm"` on the buttons inside a toolbar group; the group overrides their background, so the buttons still read as secondary buttons everywhere else. Wrap each button in a `Tooltip` and give it an `aria-label`, since icon buttons have no visible text.

```svelte
<ButtonGroup.Root variant="toolbar" aria-label="Widget actions">
  <Button variant="secondary" size="icon-sm" aria-label="Expand"><Maximize2 /></Button>
  <Button variant="secondary" size="icon-sm" aria-label="Download CSV"><Download /></Button>
</ButtonGroup.Root>
```

See `Molecules/ButtonGroup` → `Toolbar` in Storybook.

### Combo button (`src/custom/combo-button/`)

A split button: a labelled primary action joined to a chevron that opens a menu of alternatives. Import as `import { ComboButton, type ComboButtonItem } from '@cio/ui/custom/combo-button'`.

Use it when there is a genuine default worth one click, and **label the primary half with the action it performs** — `Export as CSV`, not `Export`. An unlabelled primary silently picks one of the alternatives for the user. When no option dominates, use a plain `Button` with a `DropdownMenu` instead.

Each item owns its own handler, so the component carries no behaviour: the consumer passes `onSelect` for the primary and one per item. Copy comes from props, so dashboard callers supply translated strings.

| Prop        | Description                                                      |
| ----------- | ---------------------------------------------------------------- |
| `label`     | Primary button label; name the action, not a category            |
| `onSelect`  | Primary button handler; may return a Promise                     |
| `items`     | Menu entries (`ComboButtonItem[]`), each with its own `onSelect` |
| `menuLabel` | Accessible name for the chevron, which has no visible text       |
| `icon`      | Optional lucide icon for the primary half                        |
| `variant`   | Button variant applied to both halves (default `outline`)        |
| `size`      | `sm` \| `default` \| `lg` (default `sm`)                         |
| `disabled`  | Disables both halves                                             |
| `loading`   | Spinner on the primary half; also disables the menu              |
| `align`     | Menu alignment (default `end`)                                   |
| `testId`    | Primary `data-testid`; the chevron gets `${testId}-menu`         |

`ComboButtonItem` takes `id`, `label`, and `onSelect`, plus optional `icon`, `description` (rendered muted beneath the label — use it to say _why_ an item is disabled rather than hiding it), `disabled` and `destructive`.

See `Molecules/ComboButton` in Storybook.

### List panel (`src/custom/list-panel/`)

A two-column picker inside a dashed frame: a list on the left and the selected item's panel on the right, split by a solid line, with an optional footer pinned under the list. The footer's top border runs the full width of the list column. Each list row shows the item's icon in a tile, filled when the row is selected, and its label. It stacks into one column on small screens. Give it a height (for example `h-full` in a fixed-height dialog) and, from the `md` breakpoint, the panel scrolls on its own while the list and footer stay put. Import as `import { ListPanel, type ListPanelItem } from '@cio/ui/custom/list-panel'`.

The list is a vertical tab list, so arrow keys move between items and select them. The list does not show `description`; it is there for the panel to use. Copy comes from props, so dashboard callers pass translated strings.

| Prop        | Description                                                                                                                          |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `items`     | `ListPanelItem[]`: `value`, `label`, and optional `description`, `icon`                                                              |
| `value`     | Bindable selected `value`; when it matches no item the first item's panel shows, but `value` is left unchanged until a row is picked |
| `listLabel` | Accessible name for the list                                                                                                         |
| `panel`     | Snippet `(item: ListPanelItem)` rendering the selected item's panel                                                                  |
| `footer`    | Optional snippet pinned under the list                                                                                               |
| `class`     | Classes for the framed grid container                                                                                                |

See `Molecules/ListPanel` in Storybook.

### Media modal (`src/custom/media-modal/`)

The dialog frame for adding media (the Add media dialog, the lesson video and document dialogs, the SCORM package dialog and the image dialog), so adding a video, a document, a SCORM package or an image looks the same everywhere. Import as `import { MediaModal, MediaPanelHeader } from '@cio/ui/custom/media-modal'`.

- **One kind:** pass `subtitle` and put the source tabs (`@cio/ui/base/tabs`) straight in `MediaModal`. There is no sidebar and no second header: the dialog title names the kind.
- **Filling the height:** both sizes have a fixed height (`min(90vh, 42rem)`, or `46rem` when `wide`), so switching tabs never resizes the dialog. The body is a flex column: give a tab's content `flex-1` to fill it, for example a `FileDropZone.Trigger` with `class="flex-1"` (its drop area keeps a 12rem minimum), a list with `min-h-0 flex-1 overflow-y-auto`, or `mt-auto` on a row of buttons to keep them at the bottom.
- **Several kinds:** pass `wide` and put a `ListPanel` inside, with a `MediaPanelHeader` at the top of each panel to name the kind picked in the list. The panel scrolls on its own.

`MediaModal` props:

| Prop           | Description                                                                            |
| -------------- | -------------------------------------------------------------------------------------- |
| `open`         | Bindable open state                                                                    |
| `title`        | Dialog title                                                                           |
| `subtitle`     | Optional line under the title, for a dialog that holds one kind |
| `description`  | Optional text for screen readers only; ignored when `subtitle` is given |
| `wide`         | Wider and taller layout for a `ListPanel` with a sidebar                               |
| `locked`       | Hides the close button and ignores Escape and outside clicks, for example mid-upload   |
| `testId`       | `data-testid` on the dialog                                                            |
| `onOpenChange` | Called with the new open state; not called for a close that `locked` blocks           |
| `class`        | Classes for the dialog content                                                         |

`MediaPanelHeader` takes `title`, an optional `subtitle` and `class`, and renders the kind's name with a muted line under it.

The image dialog (`ImageUploadModal` from `@cio/ui/custom/editor`) is built on this frame. Its copy comes from an optional `labels: ImageUploadModalLabels` prop, with English defaults; `Editor` passes it on as `imageUploadLabels`.

See `Molecules/MediaModal` in Storybook.

### Course card (`src/custom/course-card/`)

Presentational course card used across the dashboard (LMS, explore, admin, certificate, and org landing surfaces). Import as `import { CourseCard, DEFAULT_COURSE_BANNER_IMAGE, type CourseCardLabels } from '@cio/ui'` (or from `@cio/ui/custom/course-card`).

The card is **labels-driven and presentational**: all copy is passed in via `labels: CourseCardLabels` from the host, so dashboard wrappers supply translated strings. The surface is derived from the boolean flags in priority order: `isCertificateView` → `isAdmin` → `isExplore` → `isOnLandingPage` → `isLMS` → admin default. Each surface selects which data rows render (progress bar, completed badge, earned-on date, publish + student count, compliance status) and the default CTA label (`manage`, `viewCertificate`, `learnMore`, `reviewCourse`/`continueCourse`, `learnMore`). `ctaLabel` overrides the derived label.

| Prop                                                                        | Description                                                                                |
| --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `href`                                                                      | Course link; omitted when the card is explore-clickable                                    |
| `title`                                                                     | Course title                                                                               |
| `description`                                                               | Truncated course description                                                               |
| `coverImage`                                                                | Banner image; falls back to `coverGradient` background                                     |
| `coverGradient`                                                             | CSS gradient behind the banner (default green brand gradient)                              |
| `typeBadge`                                                                 | `{ label, icon, iconClass }` pill rendered next to the course badge                        |
| `visibilityBadge`                                                           | Extra pill (e.g. "Public") rendered next to the course badge                               |
| `lessonCount`                                                               | Renders the lesson count row when provided                                                 |
| `exerciseCount`                                                             | Renders the exercise count row when provided                                               |
| `progressPercent`                                                           | Progress value 0–100; only shown on LMS surfaces                                           |
| `status`                                                                    | Enrollment state; `COMPLETED` flips the CTA to "Review course" and shows a done badge      |
| `totalStudents`                                                             | Enrolled-student count; only shown on admin surfaces                                       |
| `isPublished`                                                               | Publish/unpublished badge; only shown on admin surfaces (`labels.published`/`unpublished`) |
| `isPrivate`                                                                 | Adds a `labels.private` badge beside the publish badge on admin surfaces (default `false`) |
| `certificateEarnedAt`                                                       | ISO date shown as "Earned on" on certificate surfaces                                      |
| `certificateAvailable`                                                      | Certificate surface: shows the "View certificate" CTA only when `true` (default `false`)   |
| `compliance`                                                                | `CourseCardCompliance` (`statusLabel`, `statusVariant`, `dateLabel`, `dateValue`)          |
| `partOfPath`                                                                | `{ name, href }` link rendered as "Part of: {name}"                                        |
| `isLMS` / `isExplore` / `isAdmin` / `isCertificateView` / `isOnLandingPage` | Surface flags                                                                              |
| `ctaLabel`                                                                  | Overrides the surface-derived CTA label                                                    |
| `onExploreClick`                                                            | When set on the explore surface, the whole card (and CTA) becomes a button that fires it   |
| `overlay`                                                                   | Optional snippet rendered inside the cover (e.g. an admin dropdown)                        |
| `tags`                                                                      | Optional snippet rendered below the description (e.g. tag overflow)                        |
| `labels`                                                                    | `CourseCardLabels` object with all UI copy                                                 |

The old snippet/pill-driven card is preserved as `CourseCardLegacy` (used by the classic org-landing theme); new code should use `CourseCard`.

See `Molecules/CourseCard` in Storybook.

### Learning path card (`src/custom/learning-path-card/`)

Presentational card, badge, and progress bar for learning paths. Import as `import { LearningPathCard, LearningPathBadge, LearningPathProgress, type LearningPathCardLabels } from '@cio/ui'` (or from `@cio/ui/custom/learning-path-card`).

`LearningPathCard` is labels-driven like the course card. The surface is derived from the same flag priority (`isCertificateView` → `isAdmin` → `isExplore` → `isOnLandingPage` → `isLMS` → admin default). The LMS surface shows progress, and is `done` when `certificateEarned` or `coursesCompleted === courseCount` with `courseCount > 0`. On the certificate surface, and on a `done` LMS card, the certificate badge and "View certificate" CTA show only when `certificateEarned`; without it there is no CTA; admin surfaces show a status badge (`status: 'DRAFT' | 'ACTIVE' | 'ARCHIVED'`) and a "Continue setup"/"Manage" CTA. `ctaLabel` overrides the derived label.

| Prop                                                                        | Description                                                 |
| --------------------------------------------------------------------------- | ----------------------------------------------------------- |
| `href`                                                                      | Path link                                                   |
| `name`                                                                      | Path name                                                   |
| `description`                                                               | Truncated path description                                  |
| `coverGradient` / `coverImage`                                              | Banner background / image                                   |
| `courseCount`                                                               | Number of courses in the path                               |
| `totalHours`                                                                | Estimated duration                                          |
| `progressPercent`                                                           | Overall progress 0–100                                      |
| `coursesCompleted`                                                          | Courses completed so far                                    |
| `certificateEarned`                                                         | A certificate exists: badge and "View certificate" CTA      |
| `certificateEarnedAt`                                                       | ISO date shown as "Earned on" on certificate surfaces       |
| `status`                                                                    | Admin status (`DRAFT` \| `ACTIVE` \| `ARCHIVED`)            |
| `isLMS` / `isExplore` / `isAdmin` / `isCertificateView` / `isOnLandingPage` | Surface flags                                               |
| `onExploreClick`                                                            | Fires when the whole card is clicked on the explore surface |
| `ctaLabel`                                                                  | Overrides the surface-derived CTA label                     |
| `overlay`                                                                   | Optional admin menu snippet rendered over the cover         |
| `footer`                                                                    | Optional extra row below the action row                     |
| `labels`                                                                    | `LearningPathCardLabels` object with all UI copy            |

On hover or keyboard focus, the card fans its course covers. While the card is hovered or focused, `liftOnHover` (`lift-on-hover.ts`) pins it to the viewport at the `z-app-bar-elevated` layer and keeps it over the card's slot every frame, so it follows scrolling, resizing and layout shifts such as a collapsing sidebar. The fan renders above sidebars, sticky headers, neighbouring cards and ancestors that clip overflow (such as `Page.Body`), and the card goes back into the page once the fan has closed. The landing-page `LearningPathCard` uses the same attachment. Hosts don't need extra padding around the grid for the fan. In the dashboard, lay path cards out with the `grid-cols-cards` utility, which adds columns as space allows and keeps each card at least 17rem wide, or the full width of the grid when the grid is narrower than that.

`LearningPathBadge` renders the small "Learning Path"/"Course" pill used on covers and rows (the `label` comes from the host; `onCover` switches to the translucent on-banner style). `LearningPathProgress` is a thin progress bar you can reuse in rows and heroes.

See `Molecules/LearningPathCard` in Storybook.

### Landing card grid (`src/custom/org-landing-page/landing-card-grid.svelte`)

`LandingCardGrid` lays out a card row on an org landing page. It sizes its columns to `count`, the number of cards it holds, so a short row isn't stretched across empty columns: one or two cards use two columns, three cards use three, and four or more use four (extra cards wrap to the next row). Columns respond to the grid's own width (a container query), not the viewport, so the row stacks inside a narrow preview too. `maxColumns={2}` caps the row at two columns for wide, horizontal cards. `gapClass` sets the gap (default `ui:gap-6`). `landingCardGridColumns(count, maxColumns)` returns the same column classes for hosts that need them without the wrapper.

```svelte
<LandingCardGrid count={courses.length} gapClass="ui:gap-5">
  {#each courses as course (course.id)}
    <CourseCard {course} />
  {/each}
</LandingCardGrid>
```

See `Molecules/Landing/LandingCardGrid` in Storybook.

### Landing hero video (`src/custom/org-landing-page/landing-hero-video.svelte`)

`LandingHeroVideoPlayer` (`landing-hero-video.svelte` inside the themes) plays a landing page hero video. Every theme's hero renders it from `hero.video`, and `LearningPathHero` renders it at the top of the enroll card. Until a visitor clicks, it shows the video's thumbnail (or an accent gradient when there is none) with a play button, so no player loads with the page. On click a YouTube or Vimeo link plays in an autoplaying embed, and any other video plays in `MediaPlayer`, which is imported only then. Pass `hls: true` with a signed manifest URL for an HLS upload, `onBeforeHlsLoad` when playback needs a cookie first, and `resolveUrl` when the link expires and a fresh one must be fetched on play (both used by the dashboard preview). The frame uses the theme's `--landing-radius-card`, border and shadow tokens, and `class` adds to them. `size` sets the play button (`lg` default, `md` for the enroll card). Pass a translated `playLabel`; the title falls back to it.

```svelte
<LandingHeroVideoPlayer
  video={{ type: 'youtube', url: 'https://www.youtube.com/watch?v=...', thumbnailUrl, title, playLabel }}
/>
```

See `Molecules/Landing/LandingHeroVideo` in Storybook.

### Machines (`src/custom/animation/machines/`)

Isometric line illustrations that show a mechanism instead of describing it: grey hairlines everywhere and one moving part in the accent colour. Seven machines, one per marketing section: `MachineTrainingLine` (hero), `MachineRepeater` (problem), `MachineSpectrum` (education), `MachineCertificatePress`, `MachineBrandStand`, `MachineEventWire` and `MachineGlassBox` (pillars 2 to 5). Three more illustrate product states: `MachineBrokenTrack` (a block tips over a gap it cannot cross, and a playable runner game) for error pages, `MachineBlankLesson` (a blank lesson page whose title starts being written) for an empty lesson, and `MachineZapierNoZaps` (a switchboard where a cable plugs Zapier into Slack, HubSpot and email in turn while events travel out and replies travel back) for a Zapier page with no Zaps. The animation is SVG SMIL, so the drawings run without JavaScript. `MachineBrokenTrack` adds an optional game that does need JavaScript; without it the animation still plays. Under `prefers-reduced-motion` each machine freezes on the frame at `stillAt` seconds. Without a `label` the SVG is hidden from assistive tech; with one it is an `img`.

The accent comes from `--primary` and the surface from `--muted`. Place a machine on a `--muted` card, or set `--machine-face` to the card colour so hidden lines stay hidden, and set `--machine-ink` to change the accent. Size it with the height or width you give it. Text inside the marketing drawings is placeholder copy (brand and domain names are placeholders). `MachineBrokenTrack` draws real UI strings, so pass translated labels. Use the marketing machines for ClassroomIO-branded surfaces only, not org sites. `MachineBrokenTrack` and `MachineBlankLesson` carry no brand text and take the accent from `--primary`, so they are safe on org sites too. `MachineZapierNoZaps` draws fixed, untranslated labels (CLASSROOMIO, ZAPIER, SLACK, HUBSPOT, EMAIL), so keep it on admin screens. `MachineBlankLesson` draws a `LESSON` caption; pass `heading` with translated text.

Machine styles live in the global `machines.css`, which `src/index.css` imports, not in a scoped `<style>` block. SvelteKit loads the CSS of chunks it reaches through a dynamic import lazily, so scoped styles painted server-rendered machines solid black until hydration. The host app must load `@cio/ui/output.css` (the dashboard, website, course-app, embeds and Storybook already do); without it, machines render unstyled.

| Prop                   | Type                                 | Default                  | Description                                                                                                                                                                          |
| ---------------------- | ------------------------------------ | ------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `label`                | `string`                             | `undefined`              | Accessible description; omit to hide from assistive tech                                                                                                                             |
| `stillAt`              | `number`                             | `6`                      | Second to freeze on under `prefers-reduced-motion`                                                                                                                                   |
| `class`                | `string`                             | `undefined`              | Size and placement                                                                                                                                                                   |
| `heading`              | `string`                             | `'LESSON'`               | Caption drawn on the page (`MachineBlankLesson` only)                                                                                                                                |
| `playable`             | `boolean`                            | `true`                   | Show the play prompt and start the game on Space, ArrowUp or a tap (`MachineBrokenTrack` only)                                                                                       |
| `startLabel`           | `string`                             | `'PRESS SPACE TO PLAY'`  | Blinking prompt before the game starts (`MachineBrokenTrack` only)                                                                                                                   |
| `gameOverLabel`        | `string`                             | `'GAME OVER'`            | Shown after a crash (`MachineBrokenTrack` only)                                                                                                                                      |
| `restartLabel`         | `string`                             | `'PRESS SPACE TO RETRY'` | Shown after a crash (`MachineBrokenTrack` only)                                                                                                                                      |
| `scoreLabel`           | `string`                             | `'SCORE'`                | Label for the live score (`MachineBrokenTrack` only)                                                                                                                                 |
| `bestLabel`            | `string`                             | `'BEST'`                 | Label for the best score (`MachineBrokenTrack` only)                                                                                                                                 |
| `newRecordLabel`       | `string`                             | `'NEW RECORD!'`          | Shown when a run beats the best score (`MachineBrokenTrack` only)                                                                                                                    |
| `enterFullscreenLabel` | `string`                             | `'Full screen'`          | Accessible name of the full-screen button (`MachineBrokenTrack` only)                                                                                                                |
| `exitFullscreenLabel`  | `string`                             | `'Exit full screen'`     | Accessible name of the full-screen button while in full screen (`MachineBrokenTrack` only)                                                                                           |
| `muteLabel`            | `string`                             | `'Mute sound'`           | Accessible name of the sound button while sound is on (`MachineBrokenTrack` only)                                                                                                    |
| `unmuteLabel`          | `string`                             | `'Unmute sound'`         | Accessible name of the sound button while muted (`MachineBrokenTrack` only)                                                                                                          |
| `onstatechange`        | `(snapshot: RunnerSnapshot) => void` | `undefined`              | Called when the game's state changes with `{ status, passed, isNewRecord }`; `status` is `'idle'`, `'extending'`, `'countdown'`, `'running'` or `'over'` (`MachineBrokenTrack` only) |

```svelte
<div class="bg-muted rounded-xl p-6">
  <MachineTrainingLine label={$t('marketing.machines.training_line')} class="h-80" />
</div>
```

Three machines show features that are not shipped yet: the training line and event wire show webhook deliveries, and the certificate press shows a public verification URL and expiry. The glass box shows a 69/mo tag by default; pass `price` (e.g. `price="35/mo"`) to show the real plan price.

`MachineBrokenTrack` is also a small game in the style of the Chrome offline dinosaur. It shows a blinking "PRESS SPACE TO PLAY" prompt; on the first Space, ArrowUp or tap it loads the game code on demand (a dynamic import, so error pages that never play pay nothing), the board slowly extends, a 3-2-1 countdown runs, and obstacles rise out of the far end block for the block to jump. The score is the number of obstacles cleared. The best score is stored in localStorage under `cio-track-runner-best` and a new best shows a record line. Once the game starts, two icon buttons appear in a row above the board, right-aligned: mute and, where the browser supports it, full screen (it fullscreens the enclosing `Empty` card, not the whole page); the mute choice is stored under `cio-track-runner-muted`, and if storage is blocked nothing is remembered and nothing breaks. Sound effects (jump, point, countdown, crash and record) are synthesized with the Web Audio API and loaded on first use, so no audio files are fetched. The key listener is on `window`: while idle, Space and ArrowUp anywhere on the page (outside form controls, buttons and links) start the game and suppress scrolling, but only while the illustration is visible (it is hidden on phones and short viewports); during play they jump, and after a crash Space, ArrowUp or a tap restarts. Labels default to English, so pass translated strings, or pass `playable={false}` for the plain animation. `stillAt` applies to the idle animation only; once the game starts it is ignored, and under `prefers-reduced-motion` the game still runs but the board extension is skipped.

`stillAt` defaults to `3.9` for `MachineBrokenTrack`, `3` for `MachineBlankLesson` and `2.5` for `MachineZapierNoZaps`, the frames where each drawing reads best.

In an empty state, pass the machine through the `media` snippet of `Empty` (`@cio/ui/custom/empty`). With `media`, the `Empty` card grows to fit its content, and a `full-page` layout scrolls rather than clipping, leaving room for the logo when `showLogo` is set. The media is hidden on phones (below the `sm` breakpoint, or shorter than 640px), so the message and actions fit without scrolling and the game is not reachable on phones. Without `media`, the card keeps its 360px height cap. `Empty` takes three props for this: `size` (`'default'` or `'lg'`; `'lg'` makes a `page` card wider and taller), `mediaOnly` (hides the title, description and actions so the media fills the card, but only where the media is shown, so on phones and short viewports the message stays) and `overlay` (a snippet rendered over the card, which hides the card's own dashed border). `MachineRunnerBorder` is the overlay the game uses: pass it the `onstatechange` snapshot (`{ status, passed, isNewRecord }`) that `MachineBrokenTrack` emits. It redraws the dashed border as a progress meter: each obstacle cleared lights the next 1/30 of the border (a stretch of dashes) clockwise from the top-left in the accent colour, the lit dashes flow faster as the score rises, a full lap (30 obstacles) flashes the border and starts again, a crash turns the lit dashes red and scatters them, and a new record locks the whole border green with a glow. Reduced motion turns the animation off. Off a `--muted` card, set `--machine-face` to the page colour:

```svelte
<Empty title={...} description={...} variant="page" layout="full-page">
  {#snippet media()}
    <div class="mx-auto h-52 w-full max-w-[340px]" style:--machine-face="var(--background)">
      <MachineBrokenTrack />
    </div>
  {/snippet}
</Empty>
```

### Loaders (`src/custom/block/block-loader.svelte`, `src/custom/compact-loader/`)

Branded loading states: lesson blocks drop in, stack and clear on a loop. Use `Block.Loader` for page-level waits (the root page, a course opening) and `CompactLoader` for small waits inside panels, tables, settings pages and modals. The blocks use the theme tokens (`--muted`, `--primary`, `--foreground`), cut the notch with `ui:notch-cutout`, and need no surface colour. Under `prefers-reduced-motion` the stack is shown without animation.

`Block.Loader` ("BlockLoader"): four blocks share a left edge and stack with a 2px gap, each block's tab locking into the notch of the block under it.

| Prop        | Type                 | Default     | Description                                                               |
| ----------- | -------------------- | ----------- | ------------------------------------------------------------------------- |
| `title`     | `string`             | `undefined` | Heading under the stack; also the accessible name when `label` is not set |
| `caption`   | `string`             | `undefined` | Supporting line under the title                                           |
| `label`     | `string`             | `undefined` | Accessible name when there is no `title`                                  |
| `blocks`    | `BlockLoaderBlock[]` | 4 blocks    | `{ kind, title, tone: 'muted' \| 'tint' \| 'primary' \| 'dark', width }`  |
| `blockText` | `boolean`            | `true`      | Show the kind and title inside each block; `false` gives plain blocks     |
| `class`     | `string`             | `undefined` | Placement                                                                 |

`CompactLoader`: three wordless blocks, so it works in any language.

| Prop    | Type           | Default     | Description         |
| ------- | -------------- | ----------- | ------------------- |
| `size`  | `'sm' \| 'md'` | `'md'`      | `sm` is 60% of `md` |
| `label` | `string`       | `undefined` | Accessible name     |
| `class` | `string`       | `undefined` | Placement           |

The default block labels in `Block.Loader` ("LESSON", "Getting started", ...) are illustrative English copy; pass `blocks` with translated text where that matters. Pass `title`, `caption` and `label` from the host (`$t(...)` in the dashboard).

```svelte
<Block.Loader title={$t('common.loading_states.opening_academy_title')} />
<CompactLoader label={$t('common.loading')} />
```

### Number field (`src/custom/number-field/`)

Number input that emits live only for valid in-range values and never rewrites text while typing. Use it for every numeric field instead of `Number(value)`.

| User does                               | Text shown                                | Value emitted                       |
| --------------------------------------- | ----------------------------------------- | ----------------------------------- |
| types a valid in-range number           | as typed                                  | that number, on the keystroke       |
| types an intermediate (`-`, `1.`, `1e`) | as typed                                  | nothing                             |
| types out of range (`150` in 0–100)     | as typed                                  | nothing until blur                  |
| blurs or presses Enter                  | normalized (`100`; `3` for `2.5` integer) | the normalized value, if it changed |
| clears an optional field                | empty                                     | `null`, on the keystroke            |
| clears a required field, then blurs     | the value it had when focused is restored | that value, if it changed           |
| value changes from outside              | re-seeded                                 | —                                   |

Pass `onCommit` for follow-up work that must run only on blur or Enter with the normalized value (for example re-clamping a dependent field). It fires after the value settles, even when the value itself did not change.

```svelte
<script lang="ts">
  import { NumberField } from '@cio/ui/custom/number-field';

  let points = $state<number | null>(1);
</script>

<NumberField label="Points" integer min={1} bind:value={points} />
```

### Chart legend (`src/base/chart/chart-legend.svelte`, `chart-legend-item.svelte`)

Legend row for the Analytics charts. `ChartLegend` renders one `ChartLegendItem` per entry and keys each row by label plus index, so two series with the same label still render. Items truncate their label and reveal the full text in a tooltip on hover or focus.

| Prop        | Type                | Default     | Purpose                                                      |
| ----------- | ------------------- | ----------- | ------------------------------------------------------------ |
| `items`     | `ChartLegendItem[]` | —           | Series to list: `label`, `color`, optional `value`, `dashed` |
| `showValue` | `boolean`           | `true`      | Show each item's `value` in parentheses                      |
| `class`     | `string`            | `'ui:mt-4'` | Extra classes on the row                                     |

`ChartLegendItem` takes a single `item` plus the same `showValue`. A `dashed` item draws a dashed swatch instead of a solid one, for reference lines such as a target or pass mark. Import it directly rather than through the `@cio/ui/base/chart` barrel when a host renders on the server (the barrel pulls in layerchart).

```svelte
<script lang="ts">
  import ChartLegend from '@cio/ui/base/chart/chart-legend.svelte';
</script>

<ChartLegend items={[{ label: 'Graduates', color: 'var(--chart-1)', value: 128 }]} />
```

### Copy input (`src/custom/copy-input/`)

Read-only `InputGroup` that shows a value with an inline Copy button. Focusing the input selects the value; the button switches to the copied label for two seconds. Use it to reveal a one-time secret, an invite link, or any value the user should copy rather than edit. The host passes translated labels.

```svelte
<script lang="ts">
  import { CopyInput } from '@cio/ui/custom/copy-input';
</script>

<CopyInput
  value={secret}
  copyLabel={$t('automation.keys.reveal.copy')}
  copiedLabel={$t('automation.keys.reveal.copied')}
/>
```

### AI client badge (`src/custom/ai-client-badge/`)

`AiClientBadge` shows which AI client or integration made a change. Pass the stored `clientName`; matching is case-insensitive and loose, and covers the names clients send as MCP `clientInfo.name` or register as an OAuth client name (`claude-ai`, `claude-code`, `codex-mcp-client`, `cursor-vscode`, `Visual Studio Code`, `gemini-cli-mcp-client`, `goose-cli`, `openai-mcp`, and so on). `resolveAiClient(name)` returns `{ kind, label, iconPath }` for logic outside the badge.

- Logo and display name: Claude, Claude Code, ChatGPT, Cursor, OpenCode, GitHub Copilot, Gemini CLI, Zed, Warp, Windsurf, Amp, Cline.
- Monogram and display name (no verifiable logo source): Codex, VS Code, Goose, Factory Droid, Devin, Kiro, Grok, Muse Code.
- Any other name: a monogram of its first letter and the name as reported.

The logos are path data in `ai-client-icons.ts` (simple-icons, CC0, plus the OpenAI mark from lobe-icons, MIT), so nothing is fetched at render time. Each mark stays the property of its brand.

### Checklist item (`src/custom/checklist-item/`)

One row of a checklist: media, title, optional description and an action. A completed item strikes through its text, swaps its media for a green check and its action for a disabled `doneLabel` button, shows a not-allowed cursor, and ignores clicks. Used by the setup checklist. The host passes translated text.

| Prop          | Type         | Default     | Description                                       |
| ------------- | ------------ | ----------- | ------------------------------------------------- |
| `title`       | `string`     | required    | Item title                                        |
| `description` | `string`     | `undefined` | Supporting line under the title                   |
| `completed`   | `boolean`    | `false`     | Shows the done state                              |
| `doneLabel`   | `string`     | required    | Label of the disabled button shown once completed |
| `media`       | `Snippet`    | `undefined` | Icon or step number while open                    |
| `action`      | `Snippet`    | `undefined` | Controls while open                               |
| `onclick`     | `() => void` | `undefined` | Row click while open; without it the row is inert |
| `testId`      | `string`     | `undefined` | `data-testid` on the row                          |
| `class`       | `string`     | `undefined` | Extra classes on the row                          |

```svelte
<ChecklistItem title={$t('setup.create_course')} completed={isDone} doneLabel={$t('setup.done')} onclick={open}>
  {#snippet media()}<BookOpenIcon class="size-5" />{/snippet}
  {#snippet action()}<Button variant="outline" size="sm">{$t('setup.todo')}</Button>{/snippet}
</ChecklistItem>
```

### Alert dismiss (`src/base/alert/`)

`Alert.Root` and `Alert.Callout` take an optional `onDismiss`. With it, the alert shows a close button in its top-right corner that calls the handler; pass `dismissLabel` as the button's accessible name. Remembering the dismissal is the host's job.

```svelte
<Alert.Callout variant="information" {title} {description} onDismiss={hide} dismissLabel={$t('common.dismiss')} />
```

### Hooks (`src/hooks/`)

Reusable Svelte hooks are located in the `src/hooks/` directory. These are Svelte 5 runes-based utilities that can be used across components.

**Available Hooks:**

- `is-mobile.svelte.ts` - Media query hook for mobile breakpoints
- `use-clipboard.svelte.ts` - Clipboard copy functionality with state management
- `image-retry.svelte.ts` - `ImageRetry` reloads an `<img>` that failed (retries after 1s, 2s and 4s, and again when the browser comes back online); wrap the image in `{#key retry.reloadKey}` and read `retry.exhausted` to show a placeholder
- `field-draft.svelte.ts` - Text draft separate from stored value that re-seeds only on external change, with live `input()` and blur-time `commit()`

**Usage:**

```svelte
<script lang="ts">
  import { isMobileStore } from '@cio/ui/hooks/is-mobile.svelte';
  import { UseClipboard } from '@cio/ui/hooks/use-clipboard.svelte';
</script>
```

### Tools (`src/tools/`)

Utility functions and helpers are located in `src/tools/`. The main utility is the `cn` function for class name merging.

### Dialog button hierarchy

When a dialog has multiple actions in `Dialog.Footer`, use `size="sm"` on every button and follow this variant hierarchy (left to right):

| Position            | Role                                               | Variant         |
| ------------------- | -------------------------------------------------- | --------------- |
| Left                | External / repeat action (e.g. "Create another …") | `secondary`     |
| Right group (first) | Cancel / dismiss (e.g. "Later", "Cancel")          | `outline`       |
| Right group (last)  | Main CTA (e.g. "Open now", "Save", "Create")       | default primary |

Place the main CTA on the right; group cancel and primary together when both appear on the right.

### Page layout (`src/base/page/`)

Composable page shell used across dashboard list and settings screens. Import as `import * as Page from '@cio/ui/base/page'`.

| Export                         | Purpose                                                      |
| ------------------------------ | ------------------------------------------------------------ |
| `Page.Root`                    | Flex column wrapper with minimum viewport height             |
| `Page.Header`                  | Title row; pass `isSticky` to pin the header while scrolling |
| `Page.HeaderContent`           | Title + subtitle column                                      |
| `Page.Title` / `Page.Subtitle` | Page heading and description                                 |
| `Page.Action`                  | Right-aligned header actions                                 |
| `Page.Body`                    | Main content area (`child` snippet)                          |
| `Page.BodyHeader`              | Toolbar inside the body                                      |
| `Page.FloatingBar`             | Shell for the bar that rises from the bottom of a page       |
| `Page.SettingsActions`         | Compact save/discard card for dirty settings forms           |

**`Page.FloatingBar`** owns the dark pill itself: sticky at the bottom, centered, `z-50`, with a `pointer-events: none` wrapper so it does not block clicks beside it. `Page.SettingsActions` is built on it, and so is the audience selection bar, which is why the two look identical without either re-implementing the pill. Pass `show`, a `status` string (also announced to screen readers, since the bar appearing _is_ the notification), an optional `badge` snippet before the status, and the buttons as children.

Set `fixed` to pin it to the viewport instead of sticking it to the end of the page content. **Anything rendered through `Page.Body`'s `child` snippet must use `fixed`**, because `Page.Body` sets `overflow-x-hidden` and a sticky bar inside a scroll container has no travel. It is a boolean rather than a `'sticky' | 'fixed'` union deliberately: the `ui:` prefix script rewrites class-like string literals, and turns `position === 'fixed'` into `position === 'ui:fixed'`, which never matches.

See `Molecules/PageFloatingBar` in Storybook.

**Settings pages:** Place `Page.SettingsActions` as the last child inside `Page.Root`, after `Page.Body`. The card uses `position: sticky; bottom: 0` so it stays pinned to the viewport bottom while you scroll, then settles into normal flow at the end of the page. Do not put `overflow` on `Page.Root` that would break sticky positioning (horizontal overflow on `Page.Body` is fine). The card is compact and centered (not full width) and **only renders when `hasChanges` is true**. Pass translated `statusLabel`, `discardLabel`, and `saveLabel` props from the dashboard. Save is a primary button; Discard is a secondary button. Use `disabled` to block Save only (Discard still follows `loading`). Use `contentClass` for extra classes on the inner card when needed.

**`Page.Root` can come from a layout.** "Last child of `Page.Root`" is a runtime relationship, not a same-file one. Where a `+layout.svelte` owns the `Page.Root` and renders pages into it via `{@render children?.()}`, the page file itself contains only `Page.Header`, `Page.Body`, and `Page.SettingsActions` — that is correct and already satisfies the rule. Do **not** add a second `Page.Root` in the page: nesting them stacks two `min-h-[calc(100vh-48px)]` containers, drops the layout's width constraints, and shortens the sticky bar's containing block so it stops floating. Pages that rely on a layout-owned `Page.Root`:

- `routes/(app)/org/[slug]/settings/+page.svelte` and `settings/org/+page.svelte`, `settings/customize-lms/+page.svelte`, `settings/notifications/+page.svelte` → `routes/(app)/org/[slug]/settings/+layout.svelte`
- `routes/(app)/lms/settings/+page.svelte`, `routes/(app)/lms/settings/notifications/+page.svelte` → `routes/(app)/lms/settings/+layout.svelte`

**Never render `Page.SettingsActions` from inside `Page.Body`.** That includes rendering it from a feature component that a route passes into `Page.Body`'s `child` snippet. `Page.Body` sets `overflow-x-hidden`, and CSS computes `overflow-y` to `auto` whenever the other axis is not `visible` — so `Page.Body` is a scroll container. It is sized by its content and never scrolls internally, so a sticky bar inside it has no travel and renders flat at the end of the content. Keep the bar a sibling of `Page.Body` and lift the dirty/saving state up to the route with `bind:this` and `bind:hasUnsavedChanges`, the way `routes/(app)/courses/[id]/settings/+page.svelte` does.

The card also sits at `z-50`, matching the editor root so it paints above editor content (later in DOM wins the tie) while staying below body-portaled dialogs and sheets. The sticky wrapper is full width with `pointer-events: none` so it does not block clicks beside the compact card.

| Prop           | Description                                            |
| -------------- | ------------------------------------------------------ |
| `hasChanges`   | When true, shows the floating save/discard card        |
| `loading`      | Shows loading state on Save                            |
| `disabled`     | Disables Save only (e.g. while not initialized)        |
| `contentClass` | Extra classes on the inner card (width, padding, etc.) |
| `statusLabel`  | Left-side status text (e.g. "Unsaved changes")         |
| `discardLabel` | Discard button label                                   |
| `saveLabel`    | Save button label                                      |
| `onSave`       | Save handler                                           |
| `onDiscard`    | Discard handler                                        |

```svelte
<Page.Root>
  <Page.Header>...</Page.Header>
  <Page.Body>
    {#snippet child()}
      <!-- form sections -->
    {/snippet}
  </Page.Body>
  <Page.SettingsActions
    hasChanges={hasUnsavedChanges}
    loading={isSaving}
    statusLabel={$t('common.unsaved_changes.label')}
    discardLabel={$t('common.discard')}
    saveLabel={$t('common.save_changes')}
    onSave={handleSave}
    onDiscard={handleDiscard}
  />
</Page.Root>
```

See `Molecules/Page` → **Settings Actions** in Storybook.

## Importing `cn`

The `cn` utility function is used throughout the codebase for merging Tailwind CSS classes. It combines `clsx` and `tailwind-merge` to handle class conflicts intelligently.

**Import:**

```typescript
import { cn } from '../../tools';
```

**Example usage:**

```svelte
<script lang="ts">
  import { cn } from '../../tools';

  let { class: className } = $props();
</script>

<div class={cn('ui:bg-primary ui:text-white', className)}>Content</div>
```

The `cn` function is exported from `src/tools/index.ts` and is also available as a named export from the main package:

```typescript
import { cn } from '@cio/ui';
```

## Tailwind Prefix

All Tailwind CSS classes in this package use a custom prefix: **`ui`**

This ensures that styles don't conflict with other Tailwind configurations in consuming applications.

**Usage:**

```svelte
<div class="ui:bg-primary ui:text-primary-foreground ui:rounded-md">Content</div>
```

**Note:** When adding new components or styles, always use the `ui:` prefix for all Tailwind classes.

## Test hooks (`testId`)

Optional `testId` props on form wrappers and buttons render `data-testid` for Playwright. Prefer roles/labels first; use `testId` when a flow needs a stable, locale-independent hook.

Supported today: `InputField`, `TextareaField`, `CheckboxField`, `Button`. Fixed ids on `Page.SettingsActions` (`page-settings-save`, `page-settings-discard`).

```svelte
<InputField testId="course-settings-title" label="Title" bind:value={title} />
<Button testId="course-create-submit">Create</Button>
```

Registry and naming rules: `e2e/README.md` and AGENTS.md § E2E test hooks.

## Chevrons up down

`ChevronsUpDownIcon` is the moving chevron pair. Hovering it splits the chevrons apart for 200ms, then they settle. Pass `animate` to play that motion from a parent, and `ariaHidden` when it sits next to a visible label.

```svelte
<script lang="ts">
  import { ChevronsUpDownIcon } from '@cio/ui/custom/moving-icons';
</script>

<ChevronsUpDownIcon size={16} ariaHidden />
```

## Package check

`PackageCheckIcon` is the moving package check. Hovering it draws the check mark over 500ms, then it settles. Pass `isHovered` to play that motion from a parent.

```svelte
<script lang="ts">
  import { PackageCheckIcon } from '@cio/ui/custom/moving-icons';
</script>

<PackageCheckIcon size={16} />
```

## Template card

`TemplateCard` is the small course-template tile used on the courses page and in the template gallery. Pass `blank` for the empty plus tile, which uses a dashed border. Pass `loading` for the skeleton, `typeBadge` for the course-type chip, and `overlay` for a menu that sits outside the button.

```svelte
<TemplateCard title="Customer Onboarding" subtitle="by ClassroomIO" imageUrl={cover} />
```

## Component Exports

Components are exported from the main `src/index.ts` file in an alphabetical order. There are two main export patterns:

### Base Components

Base components are exported as namespaced exports:

```typescript
export * as Button from './base/button';
export * as Dialog from './base/dialog';
export * as Tooltip from './base/tooltip';
```

**Usage:**

```svelte
<script lang="ts">
  import { Button, Dialog, Tooltip } from '@cio/ui';
</script>

<Button.Root>Click me</Button.Root>
<Dialog.Root>...</Dialog.Root>
```

### Custom Components

Custom components may use namespaced exports or direct exports depending on their structure:

```typescript
// Namespaced
export * as UnderlineTabs from './custom/underline-tabs';

// Direct exports
export { Chip } from './custom/chip';
export { IconButton } from './custom/icon-button';
```

**Usage:**

```svelte
<script lang="ts">
  import { UnderlineTabs, Chip, IconButton } from '@cio/ui';
</script>
```

### Component Index Files

Each component directory contains an `index.ts` file that exports the component and its types:

```typescript
// base/button/index.ts
import Root, { type ButtonProps, buttonVariants } from './button.svelte';

export { Root, Root as Button, type ButtonProps, buttonVariants };
```

## Adding New Components

When adding a new component to this package, follow these steps:

1. **Determine the location:**
   - If it's from shadcn-svelte → add to `src/base/`
   - If it's from another source or extends base components → add to `src/custom/`

2. **Create the component structure:**
   - Create a folder with the component name (kebab-case)
   - Add the component file(s)
   - Create an `index.ts` file for exports

3. **Export from main index:**
   - Add the export to `src/index.ts`

4. **Add Tailwind prefix:**
   - Run `pnpm prefix` to automatically add the `ui:` prefix to all Tailwind classes

5. **Create a Storybook story:**
   - **Required:** After adding a new component, you must add a story for it in `packages/storybook`
   - See `packages/storybook/README.md` for detailed instructions on how to create stories
   - Stories help document component usage and enable visual testing

## Development

### Scripts

- `pnpm generate-css` - Generate CSS from Tailwind
- `pnpm build` - Build the package
- `pnpm dev` - Watch mode for CSS generation
- `pnpm format` - Format code with Prettier
- `pnpm prefix:list` - List files that need the `ui:` prefix (dry-run, exit 0)
- `pnpm prefix:check` - Fail if any file under `src/` needs the `ui:` prefix
- `pnpm prefix:check:staged` - Fail if **staged** `packages/ui` files need the prefix (pre-commit)
- `pnpm prefix:check:changed` - Fail if **changed** `packages/ui` files need the prefix (CI; set `UI_PREFIX_GIT_BASE`)
- `pnpm prefix` - Add `ui:` prefix to all Tailwind classes and format

### Configuration

- `components.json` - shadcn-svelte configuration
- `jsrepo.json` - jsrepo configuration for component installation
- `svelte.config.js` - Svelte configuration
- `tsconfig.json` - TypeScript configuration

### Public course mixed outline

`PublicCourseSidebarSection.standalone` renders its items directly, without a section heading or collapse control. Group consecutive root lessons and exercises into one standalone entry, interleaved with section entries in course order. Standalone rows show the item type icon in the badge instead of a number, since numbers count position within a section. Standalone entries stay visible when `collapsibleSections` is enabled.

`NumberBadge` renders its `children` snippet in place of `number`, for a badge that shows an icon.
