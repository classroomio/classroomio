# Media Library Parity PRD

## Status

- Draft, not started
- Recording: [`demo.mp4`](./demo.mp4), the Media page and the lesson editor on the ClassroomIO Academy after an AI assistant built three courses through the MCP server

## Date

- December 15, 2026

## Purpose

Every video, image and document a course uses shows up in the org's Media library, whoever added it: a teacher in the lesson editor, or an AI assistant calling the public API or the MCP server. The library is the one place an admin can see, search, reuse and count an org's media.

## Problem Statement

A teacher who uploads a file by hand in a lesson block finds it in the Media library afterwards. An admin who asks an AI assistant to build a course through the MCP server often does not. The assistant adds the same kinds of media, yet some never reach the library, and neither does any of it show up in the library picker inside the lesson editor.

The recording walks through the ClassroomIO Academy: a video added by hand in a lesson, the Media page, and the AI-built courses. The Media page and the editor's library picker are missing media from the AI-built courses, as reported by the author of this PRD. The clearest case is **Essential Soft Skills for the Workplace**, built through the MCP server: its lessons carry image blocks and YouTube video blocks that store no asset reference (see Root Cause).

The effect for an admin:

- The Media page undercounts what a course really uses, so storage and usage figures are wrong.
- A file an AI added cannot be found, reused in another lesson, renamed, or archived from the library.
- Deleting or replacing it means opening each lesson that holds it, because the library has no record of where it is used.

## Root Cause (from the code)

The Media library lists rows in the `asset` table. A media item appears there only when something creates an asset row for it and, for the usage map, an `asset_usage` row that ties it to the lesson. The dashboard's video and document pickers create those rows. Three of the paths an AI assistant uses do not:

| Media | Added by hand in the dashboard | Added through the public API or MCP | In the library |
| --- | --- | --- | --- |
| Uploaded video | Asset row, attached to the lesson | Asset row reserved up front, attached with the block | Yes |
| Document (PDF and others) | Asset row, attached to the lesson | Asset row reserved up front (`create_document_upload`), activated when a document block uses it | Yes |
| Video link (YouTube, Vimeo, other) | Asset row of kind `video`, with title, thumbnail and video id | The block stores only `{ type, link }`. No asset row, no `assetId` | **No** |
| Image | The file goes to storage and the block stores only `{ url, alt, fit }`. No asset row | `create_image_upload` returns an upload URL and a public URL. The block stores only the URL. No asset row | **No** |
| Slides embed (Canva, Google Slides and others) | Embed URL in the block | Embed URL in the block | Not an asset today |

Where it happens:

- Image block data has no `assetId` and the block definition declares no media (`packages/utils/src/validation/block/definitions/image.ts`).
- The dashboard image upload posts to `POST /media/image`, which writes the file to the media bucket and returns a URL (`apps/api/src/services/media.ts`). It creates no asset.
- The public API image upload (`apps/api/src/services/v1/media/images.ts`) creates no asset either.
- For a video link, `resolveLessonVideos` returns `{ type, link }` without creating an asset (`apps/api/src/services/v1/lessons/videos.ts`).
- `syncLessonAssetUsages` writes usage rows only for blocks whose data carries an `assetId`, so a block without one is never recorded (`packages/core/src/services/block/block.ts`).

So the gap for images is not an AI-only gap: a teacher's own image upload is also missing from the library today. The Media page already has an **Image** filter, but nothing fills it.

## Open Questions to Verify

- One AI-added YouTube link, "Introduction to Generative AI", does appear in the Academy's library even though the block code above stores no asset. Trace what created it before changing video links, so the fix does not double-register.
- Confirm on a live org which document and video-upload items are missing. The code says they register, and "Assessment Integrity Slides.pdf" does appear in the recording.
- Whether the editor's library picker lists images at all. The Image block today offers upload and Unsplash search only.

## Expected Behavior

A media item is in the library from the moment it is added to a lesson, by any route, and stays in step with where it is used.

1. **Video links register.** Adding a YouTube, Vimeo or other video link to a lesson through the API or MCP finds or creates an external asset of kind `video` for the org, and the block carries its `assetId`. The asset has the same title, thumbnail, video id and provider the dashboard sets. The same link added twice in one org points at one asset.
2. **Images register, from every route.** An image uploaded in the lesson editor, through `POST /media/image`, or through `create_image_upload` creates an asset of kind `image` with its URL, MIME type and byte size. The image block carries the `assetId` next to its URL. Image alt text and fit stay on the block, not on the asset.
3. **Usage is recorded for all of them.** A lesson that plays a registered video, image or document has a usage row, so the library's "where used" list is right and an asset in use cannot be deleted without a warning.
4. **The library picker shows them.** The Video, Image and Document pickers in the lesson editor list the org's registered assets of that kind, whoever added them, and picking one reuses it instead of uploading a second copy.
5. **Storage figures are right.** Uploaded images and documents count toward the org's internal storage. External video links do not, as the Media Manager PRD already defines.
6. **Cover and banner images stay out.** Course banners, logos, favicons, avatars and other image fields on settings pages are not lesson media and do not appear in the library.
7. **Existing content is backfilled.** A one-off job registers assets and usage rows for lesson image and video-link blocks that already exist, including those AI assistants created, and skips any block that already has an `assetId`. The job is safe to run twice and reports how many it created.
8. **Public API and MCP stay at parity with the dashboard.** An assistant can list the library by kind, read an asset and its usages, and attach an existing asset to a lesson by id. Responses carry `assetId` for images and video links the same way they do for documents and uploaded videos.

## Out of Scope

- Slides embeds. They stay as embed URLs.
- HTML page blocks and other block types that already register.
- Cross-organization sharing, as in the Media Manager PRD.
- Re-encoding or optimising existing images.

## Test Plan

- A video link added through the API creates one asset and one usage row. Adding it again in the same org reuses the asset.
- An image uploaded in the editor and one uploaded through `create_image_upload` each create an image asset and a usage row.
- A user of another org cannot attach, read or list the asset.
- A lesson with an image removed loses its usage row, and the asset remains in the library.
- The backfill registers existing blocks once, a second run creates nothing, and a block that already has an `assetId` is untouched.
- The Media page lists the new items under the right type filter and counts uploaded images in storage.

## Related

- [`prd/media-manager [DONE]/README.md`](<../media-manager [DONE]/README.md>): the asset and usage model this builds on.
- [`prd/media-manager [DONE]/backfill-lesson-videos-to-assets.md`](<../media-manager [DONE]/backfill-lesson-videos-to-assets.md>): the earlier backfill for lesson videos.
