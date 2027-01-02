# @classroomio/mcp

> **Deprecated.** Running this package through `npx` with `CLASSROOMIO_API_KEY` is deprecated. Connect to the hosted server at `https://mcp.classroomio.com` instead: your client signs in with your ClassroomIO account and no key or Node.js install is needed. This package keeps working for now and is still the only way to use `upload_video`, `upload_document` and `upload_scorm_package`, which read a file from your own computer. See [Connect an MCP client](https://classroomio.com/docs/developers/mcp/setup).

Thin MCP server for ClassroomIO course authoring. It runs over stdio for local clients, and ClassroomIO's API also serves it over HTTP for remote clients.

The package does not parse PDFs or generate course structures. The agent does that work. `@classroomio/mcp` only exposes tools, validates tool input, and forwards requests to the ClassroomIO API.

## Architecture

```text
Teacher / Admin
  |
  v
Claude Code / Codex / Cursor / OpenCode / other MCP client
  |
  | 1. Reads prompt, PDF, or existing course goal
  | 2. Produces or edits normalized course JSON
  v
@classroomio/mcp (stdio)
  |
  | 3. Sends authenticated tool calls
  |    Authorization: Bearer <cio_mcp_...>
  v
ClassroomIO API
  |
  | 4. Validates payloads
  | 5. Resolves the organization from the key
  | 6. Creates courses or applies changes to them directly
  v
ClassroomIO DB
```

## Transports

### stdio (this package)

`npx -y @classroomio/mcp` starts a local process for clients that can spawn one (Cursor, Claude Code, Codex, OpenCode). It authenticates with `CLASSROOMIO_API_KEY` and pins one organization for the life of the process. It is the only transport that registers `upload_video`, `upload_document` and `upload_scorm_package`, because those tools read a file from the machine running the server.

### Streamable HTTP (hosted by the API)

Remote clients such as Claude and ChatGPT connect to `POST /mcp` on the ClassroomIO API (`https://mcp.classroomio.com` on ClassroomIO cloud, where the Cloudflare Worker maps `/` to `/mcp`). The endpoint is stateless and builds one server per request:

- **Authentication.** A request carries `Authorization: Bearer <credential>`, either an OAuth access token issued for the MCP resource or a `cio_mcp_...` automation key. A missing or invalid credential gets `401` with a `WWW-Authenticate` header that points at `/.well-known/oauth-protected-resource`, which starts the OAuth flow in the client. A credential that was not issued for MCP gets `403`. A `cio_mcp_...` key also gets `401` once its creator is no longer an org admin.
- **Per-request identity.** Tool calls run in-process against the real `/public-api/v1` routes with the caller's own credential, so scopes, rate limits, plan limits and usage metering apply exactly as for a direct API call. There is no shared client.
- **Tools.** The same tools as stdio, without `upload_video`, `upload_document` and `upload_scorm_package`.
- **Accept header.** A missing or partial `Accept` header is treated as `application/json, text/event-stream`. Rejected requests (status 400 or above) are logged on the server.
- **Methods.** Only `POST` is accepted. `GET` and `DELETE` return `405` because the server never opens a stream or session.

The API imports `createMcpServer` and `ClassroomIoApiClient` from `@classroomio/mcp/server`. Importing the package root starts the stdio server, so never do that from another process.

## Principles

1. The agent owns reasoning.
2. The MCP package owns transport and input validation.
3. ClassroomIO API remains the trust boundary for auth, validation, and persistence.
4. New courses start unpublished. `publish_course`, or publishing a learning path that contains them (courses the key creator teaches or administers, when the key has `course:write`), makes a course visible to students. Publishing a path skips the go-live readiness check that `publish_course` runs.
5. Agents write directly into the course; lesson version history lets the team review or undo changes to lesson content and blocks.

## Tool Surface

Current tools:

- `list_org_courses`
- `get_course_structure`
- `get_course_settings`, `update_course_settings`
- `update_course_landing_page`
- `create_course`
- `publish_course`
- `unpublish_course`
- `set_course_private`
- `tag_courses`
- `clone_course`
- `list_related_courses`
- `set_featured_courses`
- `set_featured_learning_paths`
- `set_landing_page_hero_video`
- `set_landing_page_help_site_link`
- `list_tags`
- `create_tag`
- `update_tag`
- `create_tag_group`
- `update_tag_group`
- `set_course_tags`
- `list_course_members`
- `add_course_member`
- `enroll_course_student`
- `get_course_member`
- `update_course_member`
- `delete_course_member`
- `reset_course_member_progress`
- `get_course_member_analytics`
- `list_course_invites`
- `create_course_invite`
- `revoke_course_invite`
- `list_org_cohorts`
- `create_cohort`
- `get_cohort`
- `update_cohort`
- `delete_cohort`
- `list_cohort_members`
- `add_cohort_members`
- `update_cohort_member`
- `delete_cohort_member`
- `list_cohort_courses`
- `add_cohort_course`
- `remove_cohort_course`
- `list_cohort_newsfeed`
- `create_cohort_newsfeed_post`
- `update_cohort_newsfeed_post`
- `update_cohort_newsfeed_reaction`
- `delete_cohort_newsfeed_post`
- `list_cohort_newsfeed_comments`
- `create_cohort_newsfeed_comment`
- `delete_cohort_newsfeed_comment`
- `list_cohort_goals`
- `create_cohort_goal`
- `get_cohort_goal`
- `update_cohort_goal`
- `archive_cohort_goal`
- `delete_cohort_goal`
- `evaluate_cohort_goal`
- `evaluate_all_cohort_goals`
- `get_org_goals_overview`
- `list_my_cohort_goals`
- `list_my_enrolled_cohorts`
- `list_my_enrollments`
- `invite_students_to_cohort`
- `revoke_cohort_invite`
- `assign_students_to_cohort`
- `get_cohort_invite_link`
- `create_cohort_invite_link`
- `set_cohort_invite_link_revoked`
- Academy analytics (**Analytics → Academy**, plus each course's, cohort's and learning path's Analytics page):
  - `get_academy_analytics`
  - `list_academy_students`
  - `get_academy_catalog`
  - `query_academy_analytics`
  - `get_course_analytics`
  - `list_course_analytics_students`
  - `get_cohort_analytics`
  - `list_cohort_analytics_students`
  - `get_learning_path_analytics`
- Marketing analytics (**Analytics → Marketing**):
  - `get_marketing_analytics`
  - `get_course_marketing_analytics`
- Compliance analytics (**Analytics → Compliance**):
  - `get_compliance_analytics`
  - `list_compliance_students`
- Other analytics:
  - `get_org_overview`
  - `get_student_analytics`
- `list_audience_members`
- `get_audience_member`
- `add_audience_member`
- `assign_audience_courses`
- `update_audience_member`
- `remove_audience_member`
- `set_audience_status`
- `list_team_members`
- `get_team_member`
- `update_team_member`
- `invite_team_members`
- `remove_team_member`
- `get_team_invite_link`
- `set_team_invite_link`
- `list_webhook_deliveries`
- `get_webhook_delivery`
- `redeliver_webhook_delivery`
- `get_organization`
- `update_organization`
- `get_organization_customization`
- `update_organization_customization`
- `get_email_notifications`
- `update_email_notifications`
- `get_transcription_settings`
- `get_transcription_history`
- `update_transcription_settings`
- `list_email_templates`
- `get_email_template`
- `update_email_template`
- `reset_email_template`
- `send_test_email_template`
- `list_academies`
- `create_academy`
- `delete_academy`
- `get_domain`
- `update_domain`
- `connect_custom_domain`
- `refresh_custom_domain`
- `remove_custom_domain`

Course certificate tools:

- `get_course_certificate`
- `update_course_certificate`
- `list_course_certificates`
- `list_course_certificate_requests`
- `download_course_certificate`
- `verify_certificate`
- `get_course_certificate_details`
- `revoke_course_certificate`
- `reinstate_course_certificate`
- `update_certificate_metadata`

Certificate tools call the public API certificate endpoints. MCP keys get the `course:certificate:read` and `course:certificate:write` scopes by default. Existing MCP keys that still have the default scope set were given them too; a key created with a narrower scope list is left unchanged, so connect the client by signing in to the hosted server to use these tools. Signing in must be completed by an active organization admin; a tutor or other non-admin key holder needs an admin to do it. These scopes open only the certificate endpoints.

The tools act as the person who created the key, with the same permissions that person has in the dashboard. That role is checked on every call, so if the creator loses access, the key loses it too:

- Reading the certificate settings and design needs them to be a member of the course (including access through a program) or an org admin.
- Changing the settings or design, listing who earned the certificate, listing certificate requests, and downloading a certificate need them to be a course tutor/admin or an org admin.

A signatory's `signatureUrl` must be an http or https URL; other schemes are rejected. `get_course_certificate` and `update_course_certificate` return effective settings: stored values with the dashboard's defaults filled in where nothing is stored (`isDownloadable` false, the default design, and so on).

`update_course_certificate` is a partial update: fields you leave out keep their values, and `null` clears `deadline` or `emailMessage`. `design` is replaced as a whole object, so read it first and send the full design. `deadline` must be an ISO 8601 datetime with a timezone, for example `2026-12-31T23:59:59Z`. Like the dashboard, it needs a paid plan: on the Basic (free) plan it fails with 403 `UPGRADE_REQUIRED`. Setting or changing `expiresAfterMonths` (verifiable certificates with expiry) needs the Growth plan or higher (403 `UPGRADE_REQUIRED`, field `verifiableCertificates`); clearing it and saving the stored value again stay allowed.

`list_course_certificates` lists the students who earned the course certificate, with when they earned it and when the certificate email was sent. It takes `page` and `limit` (default 20, max 100) and an optional `search` on name or email. `download_course_certificate` takes a `memberId` from that list and a `format` of `pdf` (default) or `png`.

`list_course_certificate_requests` lists the students who pressed **Request certificate** while the course's certificate was unavailable, newest first. It takes `page` and `limit` (default 20, max 100). Each item has the student's `fullname` and `email`, `requestedAt`, and a `reason`: `PLAN` when the organization was on the Free plan, or `DISABLED` when the course had certificates turned off. A student can request once per course, and verified org admins with an email address are emailed when they do.

`verify_certificate` verifies a certificate by its printed code (`XXXX-XXXX`, case-insensitive, hyphens and spaces ignored). It needs `course:certificate:read` and returns the public view (status, recipient, course, organization, dates, custom fields) of a certificate in the key's organization. A malformed or unknown code, or one from another organization, fails with 404. It has no plan check, so certificates stay verifiable after a downgrade.

`get_course_certificate_details` returns full details for one issued certificate (`certificateId` from the list or details view) including profile, verify code, status (`valid`/`expired`/`revoked`), metadata, expiry and `events`, the revoke/reinstate history newest first with who acted, when and the revocation reason. `revoke_course_certificate` revokes with a required `reason` (max 500 chars) and an optional `note` (max 2000 chars), `reinstate_course_certificate` clears the revocation and records who reinstated it in `events`, and `update_certificate_metadata` replaces metadata (max 5 keys, ~40-char key, 500-char value). All four need `course:certificate:read` (details) or `course:certificate:write` (writes) plus the course team role.

What the tools cover compared with the dashboard:

- Covered: certificate settings and design, the list of students who earned the certificate, downloading an issued certificate, verifying a code, fetching full certificate details, revoking/reinstating, and updating metadata.
- Not covered, on purpose: previewing a design, which is a UI concern.
- Not covered yet: compliance certificate history. For compliance courses, the dashboard also shows each learner's cycle-by-cycle completion and recertification history. That belongs to a separate compliance API and is not part of these tools.
- Not covered because the dashboard does not have it: manual issuance. Certificates are issued automatically when a student meets the course's completion rules.

Course settings and what students can open:

- `get_course_settings` and `update_course_settings` read and change the settings on the course Settings page: Student progression (`progressionMode`, `free` or `sequential`), self-enrollment, Markdown export and lesson comments. They call `GET` and `PATCH /public-api/v1/courses/:id/settings` with the key's `course:read` and `course:write` scopes, and the key creator must be a course tutor/admin or an org admin. A private course cannot turn self-enrollment on. Plan-limited and structural settings (lesson download, content grouping, privacy, welcome email, live session reminders) are not covered; `set_course_private` changes privacy.
- When a client connects, the server sends instructions explaining the three controls that decide what a student can open: Student progression, each item's completion rule (`completionPolicy` on `update_lesson` and `update_course_exercise`) and release (`isUnlocked`, a manual hold that `set_course_content_released` sets for many items at once). To make students finish one item before the next, use a sequential course with a required completion rule, never a release hold.
- `update_lesson` takes `completionPolicy` (`manual`, `video_watch` or `none`) and `videoWatchThreshold` (1 to 100, 95 when unset; a video block can set its own threshold, and the highest applicable one counts).

Course section, lesson and content tools:

- `list_course_sections`, `create_course_section`, `update_course_section`, `delete_course_section`
- `list_course_lessons`, `get_course_lesson`, `delete_course_lesson`, `notify_course_lesson_session_update`
- `list_lesson_blocks`, `add_lesson_block`, `attach_lesson_block`, `update_lesson_block`, `get_lesson_html_page`, `set_lesson_block_content`, `update_lesson_block_placement`, `move_lesson_block`, `remove_lesson_block`, `duplicate_lesson_block`
- `list_course_lesson_translations`, `set_course_lesson_translation` (these read and write the lesson's first note block)
- `list_course_lesson_history` (the text versions of every text block in one language, newest first, with `blockId` naming the block and `source` and `clientName` naming who made each change, such as Claude or ChatGPT; it does not include blocks being added, moved or removed, and there is no MCP restore or undo)
- `list_course_lesson_comments`, `create_course_lesson_comment`, `update_course_lesson_comment`, `delete_course_lesson_comment`
- `reorder_course_content`, `set_course_content_released`, `delete_course_content`

SCORM activity and package tools:

- `create_course_activity`, `get_course_activity`, `update_course_activity`, `update_course_activity_settings`, `delete_course_activity`
- `attach_course_activity_package`, `detach_course_activity_package`
- `list_course_activity_results`, `export_course_activity_results`, `get_course_activity_student_results`, `reset_course_activity_student`
- `convert_course_to_standard`
- `list_scorm_packages`, `get_scorm_package`, `get_scorm_package_download_url`
- `create_scorm_package_upload`, `create_scorm_package_version`, `process_scorm_package_version`, `set_scorm_package_current_version`
- `create_courses_from_scorm_packages`
- `upload_scorm_package` (local server only: reads a ZIP from your computer, uploads it and starts processing)

The activity tools call `/public-api/v1/courses/:id/activities/**` and the package tools `/public-api/v1/scorm-packages/**`, with the key's `course:read` (reads) and `course:write` (everything else) scopes; the results tools use `course:member:read` and `course:member:write` because they return student names and emails. Authoring (creating, changing or attaching packages and activities, and creating courses from packages) needs the Growth plan or higher, or an Early Adopter, Scale or Enterprise plan, and fails with 403 `UPGRADE_REQUIRED` (field `scorm`) otherwise; reads, results, reset and delete do not. `create_course` with `format: "single_activity"` starts a SCORM course. Launching and playing a package is interactive and has no tool.

- Upload a package with `create_scorm_package_upload`, PUT the ZIP to the returned URL, call `process_scorm_package_version`, then poll `get_scorm_package` until the version is `ready`.
- `update_course_activity_settings` replaces every setting; a field left out returns to its default.
- `set_scorm_package_current_version` also restores an older version; `closeOpenAttempts` restarts open attempts on it.
- `reset_course_activity_student`, `delete_course_activity` and `convert_course_to_standard` cannot be undone; ask the user first.

They call `/public-api/v1/courses/:id/{sections,lessons,content}` with the key's `course:read` (reads) and `course:write` (everything else) scopes, which MCP keys have by default. Every tool, reads included, needs the key creator to be a course tutor/admin or an org admin.

- `create_course_section` with `moveUngrouped: true` moves every lesson and exercise without a section into the new section.
- `delete_course_section`, `delete_course_lesson` and `delete_course_content` are hard deletes. Deleting a section also deletes its lessons and exercises. If students have submissions or lesson completions in what you delete, they fail with 409 unless `force` is true, which deletes that work too.
- `reorder_course_content`, `set_course_content_released` and `delete_course_content` are all or nothing: one id outside the course fails the whole call with 404.
- Comments are posted as the key creator. Only the author can edit a comment; the author or the course team can delete it.
- Lesson content is a list of blocks: note, video, slides, image, document, html, chart, flashcards, tabs, accordion, multiple_choice and process. A block can be reused in several lessons and editing it changes all of them; send the `version` you last read as `expectedVersion` so concurrent edits fail with 409 instead of overwriting each other. `required` and the watch threshold belong to a lesson's use of a block, not to the block.
- Creating and editing lessons and uploading videos use `create_lesson`, `update_lesson` and `upload_video`; the `videos` they take are video blocks. `upload_video` fails with 403 `STORAGE_LIMIT_REACHED` when the video would take the organization past its plan's storage. Restoring a lesson version is not covered.
- `add_lesson_block` and `update_lesson_block` also take image blocks: `image` is `{ url, alt?, fit? }`, where `url` is an http(s) URL and `fit` is `cover` (the default; crops to fill a 16:9 frame), `contain` (the whole image inside that frame) or `natural` (the whole image at its own shape, no wider than the column or the file).
- Every block type except note puts its content under a key named after its type, the same on `add_lesson_block` and `update_lesson_block`: `{ "block": { "type": "chart", "chart": {...} } }` to add, `{ "expectedVersion": 2, "chart": {...} }` to update. An update sends exactly one such key, and it must match the block's type. Note text is set per language with `set_lesson_block_content`.
- `document` is `{ assetId }` for a document reserved with `create_document_upload` (or uploaded with `upload_document` on the local server) whose file has been uploaded; adding it before the upload finishes fails with 409.
- `html` is `{ name, html, width?, height?, immediateInteraction? }`: one complete, self-contained HTML document of up to 2 MB. Instead of `name` and `html`, send `{ assetId, name?, ... }` to reuse an HTML page that is already in the media library; `name` then renames that page everywhere it is used, and sending both `assetId` and `html` is rejected. Reusing a library page needs an org admin or tutor; a key creator who is only on the course team can send an `assetId` only for a page this lesson already shows, and otherwise gets 403 `FORBIDDEN`. It is stored as a separate page, saved to the media library as an HTML file, and shown in a sandboxed frame with no storage or form access. Its scripts may load only from ClassroomIO (`https://*.classroomio.com`) addresses and the server's configured embed host, and send requests only to ClassroomIO addresses and the API's `/widgets/` path, so course widget embed code works. Google Fonts stylesheets load too, and images, fonts and media may load from any https URL. With `immediateInteraction` set, students can use the page without selecting Interact first; an update that leaves it out keeps the current value. `get_lesson_html_page` returns its `name` and `html` so a client can rewrite it and send the whole new document to `update_lesson_block`, which keeps the block's size unless the update sets one.
- `chart`, `flashcards`, `tabs`, `accordion`, `multiple_choice` and `process` take the same content the in-app assistant writes; the tool schema lists each one's fields and limits. Each tab and accordion item also takes a `video`, in the same shape as a video block's: leave it out on an update to keep the item's video (matched by the item's `id`) unless you send an `image`, which replaces it, or send `null` to remove it. An item's image is removed unless you send `image` again or `keepImage: true`. Sending `video` with `image` or `keepImage: true` is rejected.
- `create_document_upload` reserves a document (pdf, docx, doc, csv, ipynb, xlsx, xls or py) through `POST /public-api/v1/assets/documents`, from the hosted server or the local one. Send `fileName`, `mimeType` and `byteSize`; it returns `assetId`, `uploadUrl` and `expiresAt`. PUT the file to `uploadUrl` with `Content-Type` equal to `mimeType` and no authorization header. A `byteSize` over the document limit (5 MB by default, `UPLOAD_MAX_DOCUMENT_MB` on self-hosted servers) fails with 413. It needs the `media:write` scope.
- `create_image_upload` puts an image (jpg, jpeg, png, gif or webp) into ClassroomIO from the hosted server or the local one. Send `purpose`, `fileName`, `mimeType` and `byteSize`; it returns `uploadUrl`, `url` and `expiresAt`. PUT the file to `uploadUrl` with `Content-Type` equal to `mimeType` and no authorization header, then use `url` in an image block (an image used in an image block is also added to the media library as an image; external URLs such as Unsplash links are not, and deleting the library item leaves the stored file), an exercise option's `settings.imageUrl`, a course banner, the organization logo or any other image field. The client has to be able to make that HTTP request itself.
- `list_assets`, `get_asset`, `update_asset` and `delete_asset` manage the media library through `GET /public-api/v1/assets`, `GET`, `PATCH` and `DELETE /public-api/v1/assets/:assetId`, and match the dashboard's Media manager. One set covers every kind, so images, HTML pages, videos and documents all use it: filter the list with `kind` (`image`, `html`, `video`, `document`, `audio`, `scorm` or `other`), `status` and `search`, then pass an asset id as a block's `assetId` to reuse it. `update_asset` takes `title`, `description` or `status` — only `active` or `archived`, to archive or restore it, since `processing` and `failed` are set by the pipeline, not by you — (the dashboard library hides archived assets, while the list returns assets of every status — active, archived, processing or failed — unless you pass `status`); renaming an HTML page renames it in every lesson that uses it. `delete_asset` fails with 409 `ASSET_IN_USE` while a lesson, exercise or activity still uses the asset, or a platform template references it; an image used only in a lesson image block does not block it. The key creator must be an org admin or tutor, and an org admin to delete. Responses never include storage keys, and `url` is set only for images and linked media. `list_assets` and `get_asset` cost no credits; `update_asset` and `delete_asset` cost 1 credit per call. They need the `media:write` scope.
- `upload_video` uploads a local video and then calls `complete_video_upload` (`POST /public-api/v1/assets/:assetId/complete`), which starts thumbnails and adaptive-bitrate encoding. Uploads are never transcribed on their own: call `transcribe_video`. The video is processed and appears in the media library whether or not a lesson uses it; attaching it with `create_lesson` or `update_lesson` is optional. `complete_video_upload` is safe to repeat, costs no credits and needs the `media:write` scope. If processing can't be queued after the bytes were uploaded, `upload_video` still succeeds and returns the `assetId` with `processingQueued: false`, `status: processing`, `hlsStatus: pending` and a `message`; any other failure of the completion call is an error that names the `assetId`. In both cases call `complete_video_upload` with that `assetId` instead of uploading the file again. `complete_video_upload` itself fails with a `503` that names the stage that could not be queued; call it again later.
- `get_asset_thumbnails`, `regenerate_asset_thumbnails` and `set_asset_thumbnail` manage a video's thumbnail through `GET /public-api/v1/assets/:assetId/thumbnails`, `POST /public-api/v1/assets/:assetId/thumbnails/regenerate` and `PUT /public-api/v1/assets/:assetId/thumbnail`, and match the dashboard's Manage thumbnails dialog. Reading returns `thumbnailUrl`, `candidates` and `canRegenerate` (false for YouTube, Vimeo and other linked videos). Regenerating cuts new frames from an uploaded video in the background, including videos stored only as HLS. It needs a Growth, Scale or Enterprise plan: on Free, Starter and Early Adopter it fails with 403 `UPGRADE_REQUIRED` (field `videoThumbnailRegeneration`), checked before the 409 below, and self-hosted instances are not plan-gated. It fails with 409 `CONFLICT` when another job is already running on this same video, but has no organization-wide cap — it succeeds even while other assets in the organization are mid-pipeline (only HLS encoding itself is capped per organization, and that cap is enforced internally, not returned to this call). Setting takes a `url` that is one of the candidates or an image reserved with `create_image_upload`. Every lesson, course page and player shows the video's own thumbnail, so setting it changes it everywhere. Regenerating a video that is not an upload, or has no stored file, fails with 400 `ASSET_NOT_THUMBNAILABLE`. `get_asset_thumbnails` costs no credits; the other two cost 1 credit per call. They need the `media:write` scope.
- `transcribe_video` calls `POST /public-api/v1/assets/:assetId/transcribe` and matches Generate transcription in the lesson video menu: it transcribes an uploaded video, or fetches a YouTube video's captions, in the background. The API key creator must be an org admin or tutor, and the key needs the `media:write` scope. An upload uses the account's transcription minutes on every call, a video that already has a transcript included; a linked YouTube video only fetches the platform's captions, so the setting and the minutes don't apply to it. On an upload it fails with 403 `TRANSCRIPTION_DISABLED` while transcription is off for the organization and 402 `TRANSCRIPTION_MINUTES_EXHAUSTED` when the account has fewer minutes left than the video needs. Both kinds fail with 409 `CONFLICT` while another job runs on the video. It costs 1 credit per call.
- Image size limits match the dashboard for each `purpose`: `content` 5 MB (lesson and exercise images), `cover` 0.5 MB (course and dashboard banners, login background, favicon) and `avatar` 2 MB (logos, profile and instructor photos, certificate images). Self-hosted servers change the first two with `UPLOAD_MAX_IMAGE_MB` and `UPLOAD_MAX_LANDING_IMAGE_MB`, and `UPLOAD_MAX_IMAGE_MB` is also the ceiling for `cover` and `avatar`. A larger `byteSize` fails with 413, and the tool needs the `media:write` scope, which MCP keys have by default. Each call costs 1 credit.
- `update_lesson` also accepts `lessonAt`, the live-session start time as an ISO 8601 timestamp with a UTC offset (`null` clears it). `create_lesson` rejects a `sectionId` that belongs to another course with 404. Lessons created with `create_lesson` start with no date, and there is no field for the join link, so set that in the dashboard. Students see a live session, and get reminders, only when the lesson has both a date and a join link; reminders also need a published Live class course.

Course copy, related courses and landing page tools:

- `clone_course` calls `POST /public-api/v1/courses/:id/clone` with the `course:write` scope. The key creator must be an org admin or tutor and becomes the copy's tutor. The copy keeps the source's published state, and its exercise due dates are set to the time of copying. Templates are refused.
- `list_related_courses` calls `GET /public-api/v1/courses/:id/related` with the `course:read` scope. It returns published courses that share at least one tag with the course, most shared tags first, then newest, with the tags they share. Pass `profileId` to leave out courses that person is already in, `pricing` (`free` or `paid`) to filter by price, and `limit` (1–20, default 4). A course with no tags returns an empty list.
- `set_featured_courses` calls `PUT /public-api/v1/organization/landing-page/featured-courses` with the `organization:write` scope. The key creator must be an org admin. It sets the published courses (at most 4) shown first, in the order given, on the landing page and public course list. Other published courses still show after them, newest first. It replaces the current list; an empty list clears it.
- `set_featured_learning_paths` calls `PUT /public-api/v1/organization/landing-page/featured-learning-paths` with the `organization:write` scope. The key creator must be an org admin. It sets the published, non-private learning paths (at most 4) shown first, in the order given, on the landing page and public learning path list. Other published paths still show after them, newest first. It replaces the current list; an empty list clears it.
- `set_landing_page_hero_video` calls `PUT /public-api/v1/organization/landing-page/hero-video` with the `organization:write` scope. The key creator must be an org admin. It sets the video in the landing page hero from `{ "url": "..." }` (a YouTube, Vimeo or other video link) or `{ "assetId": "..." }` (a video already in the organization's media library), and `null` removes it. A library video from another organization is refused. Every landing page theme shows it.
- `set_landing_page_help_site_link` calls `PUT /public-api/v1/organization/landing-page/help-site-link` with the `organization:write` scope. The key creator must be an org admin. It shows or hides the help site link in the landing page header and footer (`enabled`) and sets its text (`label`; an empty label uses the help site's own name). The link appears only while the help site has a published page in a space anyone can read.

MCP keys have both scopes by default.

Course exercise tools:

- `list_course_exercises`
- `get_course_exercise`
- `create_course_exercise`
- `update_course_exercise`
- `delete_course_exercise`
- `add_exercise_question`
- `update_exercise_question`
- `delete_exercise_question`
- `add_exercise_section`
- `update_exercise_section`
- `delete_exercise_section`
- `notify_course_exercise`
- `get_course_exercise_notify_status`
- `list_exercise_templates`
- `get_exercise_template`

Submission and marks tools:

- `list_course_submissions`
- `get_course_submission`
- `grade_course_submission`
- `update_course_submission`
- `delete_course_submission`
- `get_course_marks`

Exercise and template tools call the public API (`/public-api/v1/courses/:id/exercises` and `/public-api/v1/exercise-templates`) with the `course:exercise:read` / `course:exercise:write` scopes. Submission and marks tools call `/public-api/v1/courses/:id/submissions` and `/public-api/v1/courses/:id/marks` with the `course:submission:read` / `course:submission:write` scopes. MCP keys get all four by default. Existing MCP keys that still have the default scope set were given the submission scopes too; a key created with a narrower scope list is left unchanged, so connect the client by signing in to the hosted server to use the submission tools. Signing in must be completed by an active organization admin; a tutor or other non-admin key holder needs an admin to do it.

These tools act as the person who created the key:

- Every exercise, template, and submission tool needs them to be a course tutor/admin or an org admin (templates: an org admin or tutor). Exercise reads include the correct answers, which is why reading needs the team role too.
- `get_course_marks` needs them to be a member of the course or an org admin. A student only gets their own row, as in the dashboard.

`create_course_exercise` takes either `title` and `questions`, or a `templateId` from `list_exercise_templates`; with a template, only `sectionId`, `lessonId` and `order` may be sent alongside it. `create_course_exercise_from_template` was merged into it. `update_course_exercise` is a diff: send a question with its `id` to edit it, with `id` and `delete: true` to remove it, and without an `id` to add it; options work the same way. Question, option, and section ids must belong to the exercise. File upload, ordering, link, star rating, and video recording questions need a paid plan (403 `UPGRADE_REQUIRED` on Basic).

For one question or exercise section, use `add_exercise_question`, `update_exercise_question` and `delete_exercise_question`, or `add_exercise_section`, `update_exercise_section` and `delete_exercise_section`. They never delete anything you leave out. `delete_exercise_question` and `update_course_exercise` fail with 409 when they would delete a question students have answered, unless `force` is true, which also deletes their answers. In `update_course_exercise`, sections follow the same diff rules as questions: sections you leave out are kept. Exercise changes apply immediately, also on published courses, and past submissions are not regraded.

`delete_course_exercise` and `delete_course_submission` are hard deletes. Deleting an exercise also deletes every submission for it.

`grade_course_submission` sets the points per answer, the total, and feedback, and marks the submission completed. `update_course_submission` only changes the grading state or feedback. The student is emailed when the state changes, as in the dashboard. `notify_course_exercise` emails every course member and returns a `jobId` for `get_course_exercise_notify_status`; each call sends the emails again.

List tools (`list_course_exercises`, `list_exercise_templates`, `list_course_submissions`, `get_course_marks`) take `page` and `limit` (default 20, max 100) and return `{ data, pagination }`.

What the tools cover compared with the dashboard:

- Covered: creating, editing, deleting, and notifying about exercises (including exercise sections and templates), reviewing and grading submissions, and the gradebook.
- Not covered, on purpose: student actions (submitting an exercise, recording video answers). A key acts as its creator, an admin or tutor, and must not submit on a student's behalf.
- Covered by other tools: moving or reordering exercises (`reorder_course_content`) and releasing or holding one back (`isUnlocked` on `update_course_exercise`).

Course template tools:

- `list_course_templates`
- `get_course_template`
- `create_course_from_template`
- `save_course_as_template`
- `set_course_template_sharing`
- `push_course_template_updates`

They call `/public-api/v1/course-templates`, `/public-api/v1/course-templates/:id/sharing`, `/public-api/v1/course-templates/:id/push-updates` and `/public-api/v1/courses/:id/template` with the `course:read` (reads) and `course:write` (writes) scopes, which MCP keys have by default. They act as the person who created the key, with the same rules as the dashboard:

- Listing and reading templates needs them to be an org admin or tutor.
- Creating a course from a template, saving a course as a template, sharing a template and pushing its updates need them to be an org admin.

`list_course_templates` returns the organization's own templates first, then the ones other organizations in the same account shared, then the curated global ones. Pass `source` (`all`, `org`, `account` or `global`) to narrow it; it takes `page` and `limit` (default 20, max 100) and returns `{ data, pagination }`. `get_course_template` returns the outline, item counts and the settings a new course starts with.

`set_course_template_sharing` sets a template's `shareScope`. `ACCOUNT` publishes it to every organization in the same account (the primary organization and its children), and `ORGANIZATION` withdraws it back to its own organization; copies already made keep working either way. `push_course_template_updates` applies the template's latest changes to every course created from it, skipping copies whose units already have submissions, and returns the copies updated, the ones skipped and a failure count.

`create_course_from_template` copies the template's content and settings into a new unpublished course and adds the key creator to it as a tutor. `save_course_as_template` copies a course into a new unpublished template and leaves the course unchanged. It counts against the plan's template limit (Basic 1, Early Adopter 25, Starter, Growth, Scale and Enterprise unlimited) and fails with 403 `UPGRADE_REQUIRED` once that is reached.

What the tools cover compared with the dashboard:

- Covered: browsing and previewing templates, creating a course from one, saving a course as a template, sharing a template with the account, and pushing a template's updates into its copies. Saving a template again works as a duplicate.
- Not covered yet: converting a course into a template in place, pulling a subset of template updates into one copy (the dashboard's review sheet), and duplicating a template.

Learning path tools:

- `list_org_learning_paths`
- `get_learning_path`
- `create_learning_path`
- `update_learning_path`
- `update_learning_path_landing_page`
- `delete_learning_path`
- `list_learning_path_available_courses`
- `add_learning_path_courses`
- `reorder_learning_path_courses`
- `remove_learning_path_course`
- `list_learning_path_members`
- `get_learning_path_member`
- `add_learning_path_members`
- `get_learning_path_bulk_enrollment_status`
- `update_learning_path_member_role`
- `remove_learning_path_member`
- `get_learning_path_invite_link`
- `create_learning_path_invite_link`
- `set_learning_path_invite_link_revoked`
- `get_learning_path_analytics`
- `list_learning_path_certificates`
- `download_learning_path_certificate`

They call `/public-api/v1/learning-paths`. Path tools work with UUIDs or 8-character public IDs anywhere a path ID goes.

| Tool | Access | Notes |
| --- | --- | --- |
| `list_org_learning_paths` | read | paged (`page`, `limit`, `search`, `status`, `enrollment`, `completion`, `sort`, `order`); `status` is `published`, `unpublished` or `private`; returns `{ data, pagination }` |
| `get_learning_path` | read | settings, ordered course IDs, curriculum (each course with `isPublished`), student and certificate counts |
| `create_learning_path` | write | always created **unpublished**; publish with `update_learning_path`, which also publishes the courses in it that the key creator teaches or administers when the key has `course:write` |
| `update_learning_path` | write, idempotent | name, description, slug, price and currency, unlock and enrollment settings, welcome email, certificate, cover image, `isPublished`, `isPrivate` (hides the path from the landing page, catalog and Explore, removes its public page and turns self-enrollment off). Publishing an unpublished path also publishes its unpublished courses that the key creator teaches or administers, when the key has `course:write`; templates, compliance courses without a deadline and paid courses without a payment link stay unpublished |
| `update_learning_path_landing_page` | write, idempotent | landing page copy and `heroVideo` (a video link, a media library `assetId`, or `null`); `landingPage` keeps the current hero video when it leaves `heroVideo` out |
| `delete_learning_path` | destructive | revokes the course access the path granted; progress and other enrollments stay |
| `list_learning_path_available_courses` | read | active courses not yet in the path (PUBLIC-type ones are listed but can't be added; a tutor sees only courses they are a member of); paged |
| `add_learning_path_courses` | write | `courseIds`, appended in order; existing students are granted them |
| `reorder_learning_path_courses` | write, idempotent | full ordered course ID list |
| `remove_learning_path_course` | destructive | unlinks the course; members keep their course access and progress, including access the path granted (which opens the course while the path is published) |
| `list_learning_path_members` | read | paged (`search`, `roleId`, `status`); returns `{ data, pagination, enrolledTotal }` |
| `get_learning_path_member` | read | one member with progress in each published course; takes the member id, not the profile id |
| `add_learning_path_members` | write | by `profileId` or `email`, as student (3) or tutor (2); give tutors by `profileId`; more than 50 are normally queued and return `mode: "queued"` with a `jobId`; running out of student seats returns 403 `UPGRADE_REQUIRED`, or, if seats run out while a bulk add runs, the rest are reported in `failed` as `QUOTA_EXCEEDED` |
| `get_learning_path_bulk_enrollment_status` | read | polls a queued add; wait `nextPollMs` between polls |
| `update_learning_path_member_role` | write, idempotent | switches between student and tutor |
| `remove_learning_path_member` | destructive | revokes the course access only the path granted; direct enrollments stay |
| `get_learning_path_invite_link` | read | the student join link, or null |
| `create_learning_path_invite_link` | write, idempotent | creates the join link once; repeat calls return it |
| `set_learning_path_invite_link_revoked` | write, idempotent | disables or re-enables the join link; the URL stays the same |
| `get_learning_path_analytics` | read | summary, per-course funnel, stuck lessons and exercises, students |
| `list_learning_path_certificates` | read | issued certificates, newest first, with the member id for downloading |
| `download_learning_path_certificate` | read | a member's valid certificate as PDF or PNG; needs a plan with certificates |

Scopes: `learning_path:read` for reads, `learning_path:write` for writes, which includes adding and removing members. `get_learning_path_analytics` needs `analytics:read`. `update_learning_path_landing_page` sends `PATCH /public-api/v1/learning-paths/:pathId`, so it is metered as `update_learning_path` (1 credit).

Existing MCP keys that hold the default scope set were given both learning path scopes; a key created with a narrower scope list is left unchanged. Connections made by signing in (OAuth) that were approved with changes allowed were given both, read-only connections were given `learning_path:read`, and connections whose app requested a narrower list are unchanged.

Some MCP clients keep the tool list from when you first connected. If a new tool doesn't appear, disconnect and reconnect the ClassroomIO server in your client.

Who the key acts as:

- Most path tools need the API key creator to be an org admin or a tutor on the path, otherwise 403.
- `get_learning_path` also works for any active member of the path, including an org tutor who is only a student on it; for anyone who is not a tutor on the path or an org admin, `certificatesIssued` is 0 and the courses list only the published ones. While the path is unpublished it returns 404 `LEARNING_PATH_NOT_FOUND` to a student member, as an unpublished course does.
- Creating and deleting a path is org-admin only.
- Adding, promoting, demoting or removing a tutor needs an org admin.
- Listing shows org admins every path and tutors only the paths they are a tutor on.
- Certificate settings on `update_learning_path` and `download_learning_path_certificate` need a plan with certificates, otherwise 403 `UPGRADE_REQUIRED`.

Keys never escalate past their creator's org role.

Not covered, on purpose: certificate previews (UI-only), and a learner's own actions such as self-enrolling or downloading their own certificate. A key acts as its creator, an admin or tutor.

Knowledge Base tools:

- `search_knowledge`
- `list_kb_spaces`
- `get_kb_space`
- `create_kb_space`
- `update_kb_space`
- `reorder_kb_spaces`
- `list_kb_pages`
- `get_kb_page`
- `create_kb_page`
- `update_kb_page`
- `delete_kb_page`
- `restore_kb_page`
- `publish_kb_page`
- `unpublish_kb_page`
- `verify_kb_page`
- `remove_kb_page_verification`
- `set_kb_page_owner`
- `get_kb_site_settings`
- `update_kb_site_settings`
- `detach_kb_page`
- `list_kb_sources`
- `get_kb_source`
- `sync_kb_source`
- `disconnect_kb_source`
- `ask_knowledge`
- `list_kb_page_lessons`
- `confirm_kb_page_lessons`
- `create_lesson_from_kb_page`
- `list_lesson_kb_citations`
- `cite_kb_page_in_lesson`
- `update_lesson_kb_citation`
- `uncite_kb_page_in_lesson`
- `mark_lesson_kb_citation_reviewed`

They call `/public-api/v1/kb/...`. Reads need `kb:read` and are free; writes need `kb:write` and cost one credit each. `ask_knowledge` needs only `kb:read` but costs one credit, because it calls a paid model. It is off unless the API server sets `KB_AI_ENABLED=true`: until then the hosted MCP server does not list it, and a local server gets 403 `KB_AI_DISABLED` with no credit used. MCP keys have both by default.

| Tool | Access | Notes |
| --- | --- | --- |
| `search_knowledge` | read | full-text search over titles and page text, best match first, with a `<mark>`-highlighted `snippet`; `q`, optional `spaceId`, `limit` up to 50 |
| `ask_knowledge` | read | `question` (2–300 characters) answered only from pages the key creator can read, as `answer` with `[n]` markers and the cited `sources`; when nothing answers it, `answered` is false and admins and tutors get `closestPages`. Each question costs 1 MCP credit like a write, uses the organization's AI credits (recorded as AI usage source `kb_ask_team`, attributed to the key creator), fails with 402 `TOKEN_LIMIT_REACHED` when they run out, and is limited to 20 a minute per key and 120 per organization. Unanswered questions are logged for the organization's content gaps. Off, with 403 `KB_AI_DISABLED`, unless the server sets `KB_AI_ENABLED=true` |
| `list_kb_spaces` | read | spaces in sidebar order with `visibility` (`team`, `members` or `anyone`) and `slug`, the space's help center address `/<site path>/s/<slug>`, which stays the same when the space is renamed |
| `get_kb_space` | read | one space; 404 for a space the key creator cannot see |
| `create_kb_space` | write | `name`, `icon`, `visibility` (default `team`) |
| `update_kb_space` | write, idempotent | name, icon or `visibility`; only the fields you send change |
| `reorder_kb_spaces` | write, idempotent | space ids in their new order |
| `list_kb_pages` | read | paged, newest change first, without page content; filters `spaceId`, `status` (`draft` or `published`), `needsReview` (team only) and `inTrash` (the key creator's own trashed pages) |
| `get_kb_page` | read | the page with `blocks` in reading order (each with `type`, `data` and the HTML `content` of text blocks), `headings` in reading order (each with a readable `anchor` for linking to the section as `<help center page URL>#<anchor>`, a stable `id` that survives a rename, `title` and `level`), `plainText`, readable subpages, `publicPageViews` and `readerFeedback` (`helpful` and `notHelpful` answers from help center readers), and `syncedFrom` (`sourceId`, `provider`, `accountName`, `externalUrl`, `externalPath`, `lastSyncedAt`) for a page synced from Notion or Confluence, null otherwise |
| `create_kb_page` | write | a draft with `title`, optional HTML `content`, `icon`, and `spaceId` or `parentId`; without either, an admin or tutor's page goes to the first space when the organization's default page visibility is team, otherwise it stays private |
| `update_kb_page` | write, idempotent | `title`, `icon`, HTML `content`, `spaceId` (null makes it private) or `parentId`, and `sortOrder` (position among its siblings, 0 first); `content` replaces the body of a text-only page and returns 409 `KB_PAGE_HAS_RICH_BLOCKS` for a page with image, video or other blocks; a synced page returns 409 `KB_PAGE_SYNCED` for title and content changes until it is detached |
| `delete_kb_page` | destructive | moves the page to the trash |
| `restore_kb_page` | write, idempotent | brings a page back from the trash; only its owner can |
| `publish_kb_page` / `unpublish_kb_page` | write, idempotent | only pages in a space; publishing shows the page to the space readers, and on the help center when its space is open to members or anyone |
| `verify_kb_page` / `remove_kb_page_verification` | write, idempotent | verified for `30d`, `90d` or `180d` as the key creator; an expired verification puts the page in `needsReview` |
| `set_kb_page_owner` | write, idempotent | hands a page in a space to another admin or tutor |
| `get_kb_site_settings` | read | help center `address` (`path` and `name`), layout, theme, accent, breadcrumbs, home page and `features` (`askAi`, `relatedCourses`, `showUpdated`, `searchIndexing`) |
| `update_kb_site_settings` | write, idempotent | only the fields you send change, `home`, `address` and `features` field by field; `address.path` is lowercased, and a reserved path or one that is not a 1–40 character slug of lowercase letters, digits and hyphens returns 400, and a paid theme on a free plan returns 403 `UPGRADE_REQUIRED`. Who reads each space on the help site is the space `visibility`, set with `update_kb_space` |
| `detach_kb_page` | write, idempotent | stops syncing a page from its source so it can be edited here; 400 `KB_PAGE_NOT_SYNCED` for a page that does not sync, including a repeat call |
| `list_kb_sources` | read | Notion and Confluence connections with `status`, `schedule`, `pageCount`, synced container names and any `activeRun`; admins and tutors only. Credentials are never returned |
| `get_kb_source` | read | one source with its `containers` (Notion pages or Confluence spaces, whether each syncs and its target space) and the 20 most recent `runs` with the pages each created, updated, moved, removed, skipped or failed |
| `sync_kb_source` | write | queues a sync now and returns the source with its `activeRun`; 409 `KB_SOURCE_RUN_ACTIVE` while a run is going; org admins only |
| `disconnect_kb_source` | destructive | removes the connection and its stored credential and returns `detachedPages`; synced pages stay and become editable; org admins only |
| `list_kb_page_lessons` | read | lessons written from a page: `lessons` (with `isOutdated`) in courses the key creator teaches, an org admin sees all; `lessonCount`, `hiddenLessonCount`, `outdatedLessonCount`, `changedBlockIds` and `changedInSource`; admins and tutors only |
| `confirm_kb_page_lessons` | write, idempotent | "lessons are still right": clears drift for the outdated lessons in courses the key creator teaches (all for an org admin) and emails the other teachers of those courses |
| `create_lesson_from_kb_page` | write | drafts a lesson from a copy of the page's blocks in `courseId` (optional `sectionId`) with `title`, and cites the page; the key creator must teach the course, and the key needs `course:write` as well as `kb:write` |
| `list_lesson_kb_citations` | read | pages a lesson cites that the key creator can read, with page card details (`kbPageExcerpt`, `kbPageReadingMinutes`, cover, space), `isRequired`, `anchorBlockId`, `sortOrder`, `note`, `isOutdated`, `changedBlockCount`, `isVisibleToLearners` (false for drafts and private pages), `isTeamOnly` and the key creator's own `read` progress; `hiddenCount` counts the rest |
| `cite_kb_page_in_lesson` | write, idempotent | records that a lesson builds on a page, which learners then see beside the lesson under Go deeper; optional `isRequired`, `anchorBlockId` (the lesson heading's id, or its text in lower case with spaces as dashes), `sortOrder` and `note`; citing a page the lesson already cites resets it to the page's current version |
| `update_lesson_kb_citation` | write, idempotent | changes `isRequired` (learners must read the page to the end before they can complete the lesson), `anchorBlockId` (null for the whole lesson), `sortOrder` or `note`; only the fields you send change |
| `uncite_kb_page_in_lesson` | write | removes a citation, leaving the lesson content unchanged; a repeat call returns 404 |
| `mark_lesson_kb_citation_reviewed` | write, idempotent | marks one lesson as checked against its changed page |

Who the key acts as, with the dashboard's rules checked against the key creator's current role on every call:

- Admins and tutors read every space and every page in a space, drafts included. Students read published pages in member and public spaces. Everyone reads their own private pages; private pages of other people never appear in lists or search, and `get_kb_page` returns one only when its owner shared it with the key creator.
- Creating, updating, reordering spaces, publishing, verifying, changing owners and moving pages between spaces need an admin or tutor. Students can create and edit their own private pages.
- Help center settings: any member can read them; only an org admin can change them.
- Citations: the page-side tools need an admin or tutor and act only on courses the key creator teaches (every course for an org admin). The lesson-side tools call `/public-api/v1/courses/:courseId/lessons/:lessonId/kb-citations`, need `course:read` (`list_lesson_kb_citations`) or `course:write` (cite, uncite, mark reviewed), always with `kb:read`, and a course tutor/admin or org admin.
- Sources: admins and tutors can read them; only an org admin can sync or disconnect one. Connecting an account, choosing what to import and changing the schedule stay in the dashboard.
- Pages a student cannot read, and pages in another organization, return 404.

Existing MCP keys that hold the default scope set were given `kb:read` and `kb:write`; a key created with a narrower scope list is left unchanged. Connections made by signing in (OAuth) that were approved with changes allowed were given both, read-only connections were given `kb:read`.

Not covered yet: page blocks one by one (add, move, edit a media block), cover images, pinning, page order within a space, comments, tags, favourites, sharing a private page, templates, version history, import, convert to course and permanent delete.

## Auth Model

The package expects an existing org-scoped ClassroomIO automation key. New MCP keys can no longer be created, so use the hosted server at `https://mcp.classroomio.com` unless you already have a key. The hosted server uses the permissions you approve when you sign in and your role in the organization instead of key scopes.

The MCP process sends the key as a bearer token on every request.

ClassroomIO API:

1. hashes and verifies the key
2. resolves the owning organization
3. checks the key scopes
4. executes the requested action

The MCP package never decides permissions.

Course member and invite tools call the public API (`/public-api/v1/courses/:id/members`, `/public-api/v1/courses/:id/enrollments` and `/public-api/v1/courses/:id/invites`) and need the key's `course:member:read` / `course:member:write` scopes. The course tools call the public API too: `list_org_courses`, `get_course_structure` and `get_course_settings` need `course:read`, and `create_course`, `publish_course`, `unpublish_course`, `update_course_settings` and `set_course_private` need `course:write`; `set_course_private` sends just `isPrivate` to `PUT /public-api/v1/courses/:id`, so it also needs `course:tag:write` and is metered with `set_course_tags` (1 credit). MCP keys have both scopes by default. `update_course_landing_page` calls an internal endpoint with its own scopes. Both kinds count toward the same MCP rate limits. `list_course_members` takes the dashboard People page's filters and sort (`progress`, `membership`, `enrolledWithin`, `lastLoginBefore`, `certificateEarned`, `sortBy`, `sortOrder`). Without `membership` it lists joined members, then invited people who have not joined yet, like the People page, unless a filter only joined members can match is set.

Course member and invite tools act as the person who created the API key, with the same rule as the dashboard's People and Invites pages: the key creator must be a tutor/admin of the course or an org admin. Adding a member by `profileId` or email requires a joined organization member: a pending member fails with 409 `MEMBER_NOT_JOINED` and someone already in the course with 409 `COURSE_MEMBER_EXISTS`. Adding a member by email, or enrolling one with `enroll_course_student`, fails with 409 `ORG_MEMBER_ARCHIVED` when that email belongs to an archived organization member; restore them in the dashboard first. `enroll_course_student` takes an email instead: it adds a joined student directly; anyone else gets the course on their organization invite (a new email becomes a pending member and takes a student seat). A repeat call changes nothing when the student is already enrolled or the invite already carries the course, except that an invite whose email was never sent is reissued and emailed. If that email can't be queued, the call fails with 500 but the invite is kept, so a retry sends it. It refuses admin and tutor emails with 409. Each new invite it creates counts toward the same 60-per-hour budget as `create_course_invite`. With `activate: true`, which only an org admin may set, it sends no invite email and makes the student active at once so their progress can be recorded: it adds them to the audience, links an existing ClassroomIO account to the organization as a student, or creates an account with no password and an unverified email and accepts their organization invite for them when the email has none, and attaches course memberships added by email before they had an account. It returns `activated` when the call made them active. Pass `name` with `activate` to set the name shown on certificates for a student this call activates; it only fills in a name that is empty or still the part of the email before the @, and is ignored for a student who was already active or whose account also belongs to another organization. Without `name`, the name an admin entered for them in the dashboard's Audience import is used under the same conditions (`POST /public-api/v1/audience` and `add_audience_member` cannot set one), else a new account keeps the part of the email before the @. Sending `name` without `activate` fails with 400 `VALIDATION_ERROR`. The student can sign in later with a password reset. `sendEmail` still controls the course welcome email, sent when the call adds a new course membership. Activating someone new, or someone whose invite expired or was revoked, takes a student seat and fails with 403 `UPGRADE_REQUIRED` when the plan has none left. Activating does not count toward the invite budget. A course set to **Enroll only in Learning Path** refuses `activate` with 400 `VALIDATION_ERROR` for someone not already in it, before anyone is activated or takes a seat; enroll them in the learning path instead.

Cohort tools call the public API (`/public-api/v1/cohorts/...`) and need the key's `cohort:read` (reads) and `cohort:write` (everything else) scopes, which MCP keys have by default. Analytics tools call `/public-api/v1/analytics/...`, `/public-api/v1/courses/{courseId}/analytics/...`, `/public-api/v1/cohorts/{cohortId}/analytics/...`, `/public-api/v1/learning-paths/{pathId}/analytics`, `/public-api/v1/organization/overview` and `/public-api/v1/audience/{profileId}/analytics`, and need `analytics:read`, also on by default. Audience and team tools call `/public-api/v1/audience/...` and `/public-api/v1/team/...` and need `audience:read` / `audience:write` and `team:read` / `team:write`, also on by default. Email template tools call `/public-api/v1/organization/email-templates/...` and need `organization:read` / `organization:write`, also on by default. Academy tools call `/public-api/v1/organization/academies/...` with `organization:read` and `organization:write`. Domain tools call `/public-api/v1/organization/domain/...` and need `organization:read` (reads) and `organization:domain:write` (everything else), also on by default. MCP keys don't get `public_api:*`, so the only public API routes they can reach are the course list and course create (`GET` and `POST /public-api/v1/courses`, with `course:read` and `course:write`), a course's structure (`GET /public-api/v1/courses/:id/structure`), a single course and its related courses (`GET /public-api/v1/courses/:id` and `/related`, with `course:read`), the key creator's own enrolled feed (`GET /public-api/v1/enrolled`, with `course:read`), the identity route (`GET /public-api/v1/me`, no scope needed), publish and unpublish (`POST /public-api/v1/courses/:id/publish` and `/unpublish`, with `course:write`), the cohort, course member and invite, course certificate, course settings (`GET` and `PATCH /public-api/v1/courses/:id/settings`, with `course:read` and `course:write`), course section, lesson and content, course clone, course template, course exercise and exercise template, course submission and marks, student activity, asset (media library list, get, update and delete, plus uploads and thumbnails) and image upload, analytics, audience, team, organization customization, email template, landing page, academies and domain, and tag routes, the learning path routes (`/public-api/v1/learning-paths/...`, with `learning_path:read` and `learning_path:write`, also on by default), the Knowledge Base routes (`/public-api/v1/kb/...`, with `kb:read` and `kb:write`, also on by default), plus a course update that sends only `tagIds` or `addTagIds`, or only `isPrivate` (`set_course_private`, which needs `course:write` and `course:tag:write`). `update_course_landing_page` calls an internal endpoint and uses its own scopes.

Cohort tools act as the person who created the API key and follow the same rules as the dashboard:

- Reads need the key creator to be a cohort member who is not archived in the organization, or an org admin. A cohort student also needs an active organization membership.
- Other writes, including invites, invite links, and goal evaluation, need the key creator to be a cohort tutor/admin or an org admin.
- Posts, comments, and reactions are made as the key creator, so they also need the key creator to be a member of the cohort who is not archived in the organization (a cohort student also needs an active organization membership). A reaction only ever changes the key creator's own reaction.
- A comment can also be deleted by its author.
- `get_org_goals_overview` needs the key creator to be an org admin or tutor.
- `list_my_enrolled_cohorts` and `list_my_cohort_goals` return the key creator's own data in the key's organization.

`list_my_enrollments` returns the key creator's own unfinished courses and learning paths in the key's organization, the same list as their My Learning page. A course inside a published learning path they joined as a student is counted in that path's row (one they also hold on their own that sits in an unpublished path is its own row), and finished items are not listed. Unpublished learning paths are not listed, and neither are courses the creator reaches only through them. It takes `page` and `limit` (default 20, max 100), `status` (`all`, `not_started` or `in_progress`), `kind` (`all`, `course` or `learning_path`), `search`, `sort` (`recent`, `name`, `progress` or `enrolled`; default `recent`) and `order` (default `desc`, or `asc` for `name`), and returns `{ data, pagination, counts }`. It needs the `course:read` scope.

`add_cohort_members` adds tutors and joined students directly; any other student is emailed an organization invite carrying the cohort (a new email takes a seat) and is reported in `invited[]`. A student entry whose email or profile belongs to an admin or tutor fails with `STAFF_CANNOT_ENROLL`, and a `profileId` sent with someone else's `email` fails with `VALIDATION_ERROR`; both are reported in `errors[]`. `invite_students_to_cohort` is the dashboard invite flow (organization invites plus emails); `revoke_cohort_invite` is the dashboard's **Remove from invitation** action, removing only that cohort from a pending student's organization invite and revoking the invite only when nothing else is left on it.

`list_org_courses` takes `search`, `tags`, `type`, `status` (`published`, `unpublished` or `private`), `pricing` (`free` or `paid`), `sort` and `order`; `private` returns every course with the private flag on, published or not, and `published` and `unpublished` filter only on the published state, so a private course also appears under whichever of those matches it. `pricing` follows the course's payment setting: `paid` returns courses with payment turned on, or a price above 0 when the setting was never chosen, and `free` returns the rest.

List tools (`list_org_cohorts`, `list_cohort_members`, `list_cohort_courses`, `list_cohort_goals`, `list_cohort_newsfeed_comments`, `list_my_enrolled_cohorts`, `list_my_cohort_goals`, `get_org_goals_overview`) take `page` and `limit` (default 20, max 100) and return `{ data, pagination }`. `list_cohort_newsfeed` is cursor-based: pass the returned `nextCursor` back as `cursor`. `list_org_cohorts` also takes `search`, `status`, `sortBy` and `sortOrder`; `list_cohort_members` takes `search`, `roleId`, `membership`, `lastLoginBefore`, `sortBy` and `sortOrder`, the same filters as the dashboard. Without `membership` it lists joined members, then invited people (joined only when `lastLoginBefore` is set); invited people are shown only to the cohort's tutors and admins and to org admins.

Audience and team tools act as the key creator:

- Every audience and team tool needs the key creator to be an org admin, the same as the dashboard's Audience and Team settings pages.
- `update_team_member` switches a member between admin and tutor with `roleId` (1 or 2). The key creator cannot change their own role, and the organization must keep at least one admin. Demoting an admin to tutor also revokes the OAuth connections they authorized in the organization, such as Zapier, and deletes the webhook subscriptions those connections created. When the role changes, the member is emailed the previous and new role and who changed it (not when the role is unchanged or the member has not joined yet).
- `update_audience_member` and `update_team_member` take `name`, `username`, `avatarUrl` and `locale` to change a joined member's profile, with the same rules as Settings → Profile, except that `avatarUrl` must be an http or https URL. A taken username is refused. The profile is shared across organizations, so these fields can be changed only for a person who belongs to no other organization (otherwise 403); only they can change their own profile. The key creator's own profile is always allowed. The person is emailed which fields changed. Email and password stay with the person. On a member who has not accepted their invite yet, `update_audience_member` takes `email` to correct the address instead.
- `remove_audience_member` and `remove_team_member` delete the organization membership; the person keeps their account. `remove_audience_member` also deletes the student's course and cohort memberships in the organization. The key creator cannot remove themselves, and the organization must keep at least one admin.
- `set_audience_status` calls `POST /public-api/v1/audience/bulk-status` to archive or unarchive up to 500 students by `memberIds` or `emails`, and needs `confirm: true`. Archived students lose course and cohort access and keep their progress and cohort memberships; archiving also frees their plan seat. Unarchiving takes their seats back, and is refused with `UPGRADE_REQUIRED` when it would go over the plan's student limit. It returns one row per id or email: `changed`, `already_in_state` or `not_found`.
- When a tool call fails in the API, the result has `isError: true` and its text is JSON with the API's `error`, `code` (for example `UPGRADE_REQUIRED`), `status` and, for a validation error, `field`.
- `invite_team_members` sends the same invite emails as Settings → Teams. If an address belongs to a student, nothing is sent and `requiresConfirmation` is true; call again with those addresses in `confirmedStudentEmails` to promote them.
- `get_team_invite_link` and `set_team_invite_link` manage the reusable admin or tutor join link (`roleId` 1 or 2). `set_team_invite_link` with `enabled: true` returns the active link, creating a new one if the role's link is off; `enabled: false` turns it off.

- `list_audience_members` and `list_team_members` take `page` and `limit` (default 20, max 100) and return `{ data, pagination }`.

Organization tools call `GET` and `PATCH /public-api/v1/organization` with the `organization:read` and `organization:write` scopes. The key creator must be an org admin, the same as the dashboard's Organization settings page:

- `get_organization` returns the organization's `id`, `name`, `siteName`, `avatarUrl` (logo) and `theme`.
- `update_organization` takes any of `name` (at least 5 characters), `avatarUrl` (an http(s) image URL) and `theme` (`blue`, `rose`, `green`, `orange`, `purple`, or a `#RRGGBB` / `#RRGGBBAA` color). Omitted fields keep their values. The site name and custom domain can't be changed here.

LMS customization tools call `GET` and `PATCH /public-api/v1/organization/customization` with the same scopes and the same org admin rule, matching the dashboard's Customize LMS page:

- `get_organization_customization` returns `dashboard` (`community`, `exercise`, `bannerImage`, `bannerText`), `course` (`newsfeed`, `grading`), `apps` (`comments`), `auth` (`backgroundImage`) and `catalog` (`hideFreePrice`), with defaults filled in. Unset images are `null`.
- `update_organization_customization` takes any of those fields. Omitted fields keep their values. `catalog.hideFreePrice` hides the price of free courses and learning paths on the academy site. Images must be http(s) URLs, and `null` removes one. Setting `auth.backgroundImage` needs the Starter plan or higher, or a self-hosted install (403 `UPGRADE_REQUIRED`, field `customBranding`, otherwise); removing it doesn't. The language settings on that page aren't included.

Email notification tools call `GET` and `PATCH /public-api/v1/organization/email-notifications` with the `organization:read` and `organization:write` scopes, matching the dashboard's Settings → Notifications page. The key creator must be a member of the organization:

- `get_email_notifications` returns `personal`, the key creator's own switches in this organization, and `organization`, the defaults for everyone, which is `null` unless the key creator is an org admin. `true` means the email is sent. It costs no credits.
- `update_email_notifications` takes any keys of `personal` and, for an org admin, `organization`. Omitted keys keep their values. `false` in `organization` stops that email for the whole organization. `kbComments` covers the new comment, reply and @mention emails on Knowledge Base pages, and `enrollmentWelcome` exists only in `organization`. A key creator who isn't an org admin and sends `organization` gets 403 and nothing is saved.

Transcription tools call `GET` and `PATCH /public-api/v1/organization/transcription`, matching the dashboard's Settings → Video page:

- `get_transcription_settings` returns `enabled` and the account's minutes: `monthlyMinutes` included each month, `monthlyMinutesUsed`, `purchasedMinutes` left, `pendingMinutes` held by queued or running transcriptions and `availableMinutes` (null when unlimited). The API key creator must be an org admin or tutor. It costs no credits.
- `get_transcription_history` lists a page of transcribed videos and bought minute packs, newest first, with minutes used and any refund. `page` and `limit` (1-100, default 20) read older rows, and `hasMoreUsage` and `hasMorePurchases` say whether another page exists. The primary organization sees the whole account; any other organization sees only its own transcribed videos and no packs. The API key creator must be an org admin. It costs no credits.
- `update_transcription_settings` takes `enabled` and turns automatic transcription on or off for the organization. It is off by default. The API key creator must be an org admin. It costs 1 credit per call. Buying minutes happens in the dashboard only.

Email template tools act as the key creator, who must be an org admin, the same as the dashboard's Emails settings page:

- `list_email_templates` returns every student email in one `locale` (default `en`) without its body. `get_email_template` returns the body, the allowed `variables`, and whether the email may link to `{{action_url}}`.
- `update_email_template` takes `content` and an optional `subject` (omit to keep it, `null` for the default). It rejects placeholders the email does not allow and removes unsafe HTML.
- `reset_email_template` deletes the saved version and returns the default. It succeeds even when nothing was saved.
- `send_test_email_template` sends up to 5 addresses a test with sample values. Without `content` or `subject` it tests the current template. The organization gets 5 test sends per 15 minutes, shared with the dashboard.
- Saving, resetting and test sends need a paid plan (403 `UPGRADE_REQUIRED` otherwise). Students only get a saved template on a paid plan, and a non-English one only when the organization enforces that language.

Academy tools call `/public-api/v1/organization/academies` with the `organization:read` (list) and `organization:write` (create, delete) scopes, the same as the dashboard's Add organization action. The key must belong to the account's primary academy (403 `NOT_PRIMARY_ORGANIZATION` for a child academy's key) and its creator must be an admin of it:

- `list_academies` returns every academy of the account (`id`, `name`, `siteName`, `avatarUrl`, `studentLockAt`, `isPrimary`) and `limits` (`used`, `allowance`, `canCreate`, `requiresUpgrade`, `limitReachedAction`).
- `create_academy` takes `name` and `siteName`, and makes the key creator an admin of the new academy. A plan that allows one academy returns 402 `PLAN_UPGRADE_REQUIRED`; reaching the allowance returns 409 `ORGANIZATION_LIMIT_REACHED`. Changing plan or buying an add-on needs a hosted checkout, so do it in the dashboard billing page; there is no tool for it.
- `delete_academy` takes `academyId` and permanently deletes an additional academy with its members, groups, quizzes, contacts and deleted courses. The primary can't be deleted. An academy that still has courses fails with 409 `ORGANIZATION_HAS_COURSES`; delete its courses first.

Domain tools act as the key creator, who must be an org admin, the same as the dashboard's Domains settings page:

- `get_domain` returns the subdomain (`siteName`), the site URL, the favicon and the connected custom domain with its last known `verified` state.
- `update_domain` changes `siteName` and/or `favicon` (`null` falls back to the logo). A new subdomain breaks every link to the old one. Setting a favicon needs the Starter plan or higher (403 `UPGRADE_REQUIRED`, field `customBranding`); clearing it does not.
- `connect_custom_domain` takes `hostname` and returns the DNS records to add. On ClassroomIO Cloud it needs the Growth plan or higher (403 `UPGRADE_REQUIRED`); Early Adopter orgs keep access; self-hosted instances have no plan limit but return 409 `CUSTOM_DOMAIN_UNAVAILABLE` until Approximated is configured. To switch domains, remove the current one first.
- `refresh_custom_domain` checks DNS and SSL again; `remove_custom_domain` disconnects the domain on any plan. Both act only on the organization's own connected domain.

Analytics read tools are read-only, cost no credits, and act as the key creator. They mirror the **Analytics** menu in the dashboard: each tool is named after the page it reads.

Academy tools (**Analytics → Academy** and each course's, cohort's and learning path's Analytics page):

- `get_academy_catalog` lists the sources, metrics, dimensions and filters you can query; the key creator must be an org admin or tutor. Call it first to choose a source, metrics and filters.
- `query_academy_analytics` runs one query for a cohort, course, learning path or organization scope. The key creator must be an org admin, who can read any scope in their org, or a cohort admin or tutor for cohort scope, a course admin or tutor for course scope, or a tutor on the path for path scope. It takes `limit` (1-1000, default 25) and `page` (1-4000, default 1), and returns `{ data: { columns, rows }, meta, pagination }`.
- `get_academy_analytics` returns the organization's Academy dashboard snapshot with the first page of every visible widget; the key creator must be an org admin. `get_course_analytics` and `get_cohort_analytics` return the same snapshot for one course (a course tutor/admin or an org admin) or one cohort (a cohort tutor/admin or an org admin). They take optional `exerciseId`, `range` (`all`, `7d`, `30d` or `90d`) and `breakdown` (`courses` or `cohorts`; cohort scope ignores it); the organization and cohort tools also take `courseId` to focus the per-course widgets. The students table is served by the students tools instead of inside the snapshot.
- `get_learning_path_analytics` returns a path's summary, per-course funnel, stuck lessons and exercises, and students, with the students inside the response; the key creator must be a tutor on the path or an org admin. It takes only the path id and no snapshot filters.
- `list_academy_students`, `list_course_analytics_students` and `list_cohort_analytics_students` list the students of the organization, a course or a cohort with progress, score, status and last login (the last day the student used this organization), with `page` and `limit` (default 20, max 100). They take `sort` (`status`, `name`, `progress`, `score` or `lastLogin`) with an optional `dir`, `search`, `status` and `isOverdue`; the organization and cohort tools also take `courseId`.
- Academy, course and cohort results are cached per scope and spec hash for 30 seconds (60 seconds for the organization), except a query or students search that uses free-text `search`, which always reads fresh. `get_learning_path_analytics` is not cached and always reads fresh. For queries, `meta.generatedAt` says when the result was computed and `meta.cached` says whether it came from the cache. For snapshots, top-level `generatedAt` says when the snapshot was assembled, not when its cached widget results were computed. The students tools return `{ data, pagination }` with no freshness metadata. `meta.range` (queries) and each widget's spec range (snapshots) report the range actually used (the Free and Starter plans see at most the last 7 days).
- `query_academy_analytics` and the snapshot tools count against fixed per-key budgets (60 queries and 20 snapshots per minute) and are refused with 503 when the limit cannot be checked.

Marketing tools (**Analytics → Marketing**):

- `get_marketing_analytics` returns the sections picked with `include` (default `traffic`): `traffic`, `countries`, `funnel`, `courseTypes`, `topCourses`. It takes `days` (7, 30, 90 or 365; default 30) and `limit` (1-20, default 5) for list sections, and returns `{ data, meta }`. The key creator must be an org admin or tutor.
- `get_course_marketing_analytics` returns one course's funnel (course page view, enrollment, completion) over `days`. The key creator must be a course tutor/admin or an org admin.

Compliance tools (**Analytics → Compliance**):

- `get_compliance_analytics` returns compliance status counts, overall and per course. The key creator must be an org admin.
- `list_compliance_students` lists each student's latest status, due date and validity in every compliance course, with `page` and `limit` (default 20, max 100). The key creator must be an org admin.

Other analytics tools:

- `get_org_overview` returns the organization overview (the Dashboard page): the sections picked with `include` (default `summary`): `summary` and `loginActivity`, with `days` and `limit` like the Marketing tool. The key creator must be an org admin or tutor; `loginActivity` needs an org admin and, for a tutor, is left out and listed in `meta.omitted`.
- `get_student_analytics` returns one student's progress and grades across their courses, with per-exercise results. It takes the uuid `profileId` from `list_compliance_students` or the students lists, not the numeric `memberId`. The key creator must be an org admin or tutor.
- Marketing, compliance and overview sections are cached for up to 10 minutes (login activity: 24 hours); `meta.generatedAt` says when the oldest one was computed. (The dashboard server lets any org member read some of these; the tools follow the dashboard UI, where only the roles above reach each page.)

Cohort goal reminder tool (a write):

- `remind_overdue_cohort_goals` emails the students with overdue goal assignments now, optionally narrowed with `courseId` or `profileId`; the key creator must be a cohort tutor/admin or an org admin. It costs 1 credit, and each overdue goal assignment is reminded at most once a day.

## Required Environment Variables

These settings, and the sections below that use them, apply only to this deprecated package.

- `CLASSROOMIO_API_URL`
- `CLASSROOMIO_API_KEY`
- `CLASSROOMIO_USER_AGENT` optional

## Run Locally

From the repo root:

```bash
pnpm build --filter=@classroomio/mcp
CLASSROOMIO_API_URL=http://localhost:3081 \
CLASSROOMIO_API_KEY=<cio_mcp_key> \
node packages/mcp/dist/index.js
```

Published package:

```bash
CLASSROOMIO_API_URL=https://api.classroomio.com \
CLASSROOMIO_API_KEY=<cio_mcp_key> \
npx -y @classroomio/mcp
```

## Client Setup

These examples use the deprecated local package with a key. To connect without a key, follow [Connect an MCP client](https://classroomio.com/docs/developers/mcp/setup).

### Claude Code

```bash
claude mcp add-json classroomio '{
  "command": "npx",
  "args": ["-y", "@classroomio/mcp"],
  "env": {
    "CLASSROOMIO_API_URL": "https://api.classroomio.com",
    "CLASSROOMIO_API_KEY": "<cio_mcp_key>"
  }
}'
```

### Codex

```bash
codex mcp add classroomio \
  --env CLASSROOMIO_API_URL=https://api.classroomio.com \
  --env CLASSROOMIO_API_KEY=<cio_mcp_key> \
  -- npx -y @classroomio/mcp
```

### OpenCode

```json
{
  "$schema": "https://opencode.ai/config.json",
  "mcp": {
    "classroomio": {
      "type": "local",
      "command": ["npx", "-y", "@classroomio/mcp"],
      "enabled": true,
      "environment": {
        "CLASSROOMIO_API_URL": "https://api.classroomio.com",
        "CLASSROOMIO_API_KEY": "<cio_mcp_key>"
      }
    }
  }
}
```

### Cursor

```json
{
  "mcpServers": {
    "classroomio": {
      "command": "npx",
      "args": ["-y", "@classroomio/mcp"],
      "env": {
        "CLASSROOMIO_API_URL": "https://api.classroomio.com",
        "CLASSROOMIO_API_KEY": "<cio_mcp_key>"
      }
    }
  }
}
```

## Authoring Model

Agents build and edit courses directly. `create_course` makes a new course that is unpublished, and every later tool (`create_course_section`, `create_lesson`, `add_lesson_block`, the exercise tools, `update_course_landing_page`) writes straight into that course. Changes to a lesson's content and blocks are saved in the lesson's version history (`list_course_lesson_history`), which is how the team reviews or undoes what an agent wrote there. Title, order and video changes made with `update_lesson` record no revision. Nothing is visible to students until `publish_course` runs, or until `update_learning_path` publishes a path that contains the course.

Lesson authoring rule:

- lesson note content should contain only the lesson body HTML
- do not include the lesson title
- do not use `h1` or `h2` in lesson content
- start headings at `h3`
- ClassroomIO already renders the lesson title in the course UI

### Links to give the user

`create_course`, `publish_course` and `unpublish_course` each return two links (`set_course_private` returns the updated course and its tags, without links):

- `appUrl`: the dashboard page where the team edits the course. Hand this one to the user while the course is unpublished.
- `landingPageUrl`: the public landing page. It is `null` until the course is published, and always `null` for a private course; hand it to the user only once it is not null.

### Course banner

`create_course` adds a banner by default, picked from an Unsplash search on the course title (it needs `UNSPLASH_API_KEY` on the server). Pass `bannerImageUrl` to use your own image (any public image URL works, including Unsplash photo URLs), `bannerImageQuery` to change the search text, or `generateBannerImage: false` for no banner. The `banner` field in the result says whether one was applied (`applied`, `imageUrl`, `source`) and, when not, why (`reason`: `not_requested`, `unsplash_not_configured`, `no_image_found` or `lookup_failed`). A lookup failure never blocks course creation. `update_course_landing_page` takes the same choices as `imageUrl`, `generateImage` and `imageQuery`. To use an image of your own, upload it with `create_image_upload` (purpose `cover`) and pass the returned `url`. Its `heroVideo` sets the video in the landing page hero: `{ "url": "..." }` for a YouTube, Vimeo or other video link, `{ "assetId": "..." }` for a video in the media library, or `null` to remove it. `update_learning_path_landing_page` takes the same `heroVideo`; its `landingPage` replaces the stored page whole but keeps the current hero video when it leaves `heroVideo` out.

### Publishing

`publish_course`, `unpublish_course` and `set_course_private` act as the key creator, who must be a course tutor/admin or an org admin; `create_course` needs an org admin or tutor. `publish_course` runs the go-live readiness check first. A course needs a title, description, landing page overview, description, goals and requirements, a banner, at least one lesson or exercise, content in every lesson, and questions in every exercise (plus a completion deadline for compliance courses). When something is missing the course stays unpublished and the result lists `blockers`, which `update_course_landing_page` and the lesson tools can fix. `published` in the result is the outcome, and `unpublish_course` hides the course again. Publishing a path with `update_learning_path` publishes its courses without this check, so run `publish_course` on each course (or review it) first.

## User Flows

### Flow 1: Create a new course from a prompt

User says:

```text
Create a complete course on exponential functions for high school students.
```

Expected tool sequence:

1. Agent plans the course.
2. Agent calls `create_course`.
3. Agent calls `create_course_section`, `create_lesson`, `add_lesson_block` and the exercise tools to fill it.
4. Agent calls `update_course_landing_page` for the overview, goals and requirements.
5. Agent gives the user the `appUrl` to review the course.
6. When the user asks to publish, agent calls `publish_course` and gives the user the `landingPageUrl`.

Result:

- the course exists and stays unpublished until step 6
- sections, lessons and localized lesson content are written directly into the course
- the course has a banner unless none could be found, as the `banner` field reports

### Flow 2: Update a landing page with AI-generated copy and media

User says:

```text
Rewrite this course landing page to feel more premium, generate a new cover image, and add three believable reviews.
```

Expected tool sequence:

1. Agent calls `list_org_courses` if it needs to resolve the course ID by name first.
2. Agent calls `update_course_landing_page`.

What the landing-page tool can update:

- title
- short description
- overview
- requirements
- goals
- pricing fields
- instructor section
- reviews
- landing page image

The tool can either:

- use an explicit `imageUrl`
- or generate a random Unsplash-based image with `generateImage` and `imageQuery`

### Flow 3: Turn a PDF into a course

User says:

```text
I have my course in a PDF. Extract it and turn it into a ClassroomIO course.
```

Expected tool sequence:

1. Agent reads the PDF itself.
2. Agent calls `create_course`.
3. Agent adds sections, lessons and exercises with `create_course_section`, `create_lesson`, `add_lesson_block` and the exercise tools.
4. User reviews the course through the `appUrl`.
5. Agent revises with the same tools if needed.
6. Agent calls `publish_course` when the user approves.

Important:

- the PDF does not need to be uploaded to MCP
- the agent sends the content as tool input

### Flow 4: Tag courses

User says:

```text
Add tags for algebra, beginner, and exponential growth to this course.
```

Expected tool sequence:

1. Agent calls `tag_courses` with the course id and the tag names.

Result:

- missing tags are created in ClassroomIO
- the tags are added to the course, keeping its existing tags unless `mode` is `replace`

### Flow 5: Update an existing course

User says:

```text
Take my existing Algebra course, reorganize it, and rewrite the lesson content for a beginner audience.
```

Expected tool sequence:

1. Agent calls `list_org_courses` if it needs to resolve the course ID from the course name first.
2. Agent calls `get_course_structure` with the existing `courseId`.
3. Agent changes the course with `reorder_course_content`, `update_lesson`, the lesson block tools and the exercise tools.
4. The team reviews or undoes lesson content and block changes through the lesson version history.

The changes apply to the course as it is, so a published course stays published while the agent edits it.

### Flow 6: Reorder course content

User says:

```text
Move the quiz before lesson 2 and put the recap lesson into the last section.
```

Expected tool sequence:

1. Agent calls `reorder_course_content`.

Courses with grouping enabled can mix sections and standalone lessons or exercises. Sections and standalone items share one top-level `order`; items within a section have their own sibling order. Pass `sectionId: null` to move an item outside its section. Omitted fields retain their current values. Include sections and items in one request to save a mixed reorder atomically.

### Flow 7: Add exercises to a course

User says:

```text
Add a 5-question multiple-choice exercise to lesson 3.
```

Expected tool sequence:

1. Agent calls `list_course_exercises` if it needs current context.
2. Agent calls `create_course_exercise` for a brand new exercise, or with a `templateId` from `list_exercise_templates`.
3. Agent calls `get_course_exercise`, then `update_course_exercise` for later revisions.
4. Agent calls `notify_course_exercise` if the user wants students emailed.

### Flow 8: Create a learning path from existing courses

User says:

```text
Bundle my Python courses into a "Python Pro" learning path.
```

Expected tool sequence:

1. Agent calls `list_org_courses` to resolve the course IDs by name.
2. Agent calls `create_learning_path`.
3. Agent calls `add_learning_path_courses` with the ordered course IDs.
4. Agent calls `get_learning_path` to confirm the curriculum and order.

Result:

- a learning path is created unpublished (publish it with `update_learning_path`; this also publishes the courses in it that the key creator teaches or administers, when the key has `course:write`)
- courses are linked in order

### Flow 9: Add courses to a live learning path

User says:

```text
Add the new Advanced Python course to the Python Pro path and rewrite its landing page.
```

Expected tool sequence:

1. Agent calls `list_org_learning_paths` if it needs to resolve the path ID by name.
2. Agent calls `get_learning_path` to see the current order.
3. Agent calls `add_learning_path_courses` (appends; students in the path are granted the added courses).
4. Agent calls `reorder_learning_path_courses` if the new course belongs earlier in the sequence.
5. Agent calls `update_learning_path_landing_page` for the public copy.

### Flow 10: Enroll a team in a learning path

User says:

```text
Enroll everyone on this list in the Python Pro path and send me the join link for latecomers.
```

Expected tool sequence:

1. Agent calls `list_org_learning_paths` to resolve the path ID by name.
2. Agent calls `add_learning_path_members` with each email and `roleId` 3. People without an account get an invite.
3. If the result has `mode: "queued"` (more than 50 people), agent polls `get_learning_path_bulk_enrollment_status` with the `jobId`, waiting `nextPollMs` between calls.
4. Agent calls `create_learning_path_invite_link`. If the response has `isRevoked: true`, the agent calls `set_learning_path_invite_link_revoked` with `isRevoked: false`, then shares `inviteLink`.

Result:

- students are enrolled and granted the path's courses
- a reusable join link exists for anyone added later

## Input Contract Notes

Tagging tools use:

- `tagNames`: human-readable tag names, not tag IDs
- `mode: "merge" | "replace"`
- `groupName` optional, defaults to `Automation`

Missing tags are created automatically. `tag_courses` uses the public API: it reads tags from `/public-api/v1/tags`, matches them by name ignoring case, creates any that are missing, then calls `PUT /public-api/v1/courses/{courseId}` for each course: with `addTagIds` in merge mode, so the server adds them and calls on the same course cannot drop each other's tags, or with `tagIds` in replace mode. It needs `course:read` and `course:tag:write`, which MCP keys have by default, and the key creator must be an org admin. Each course it tags costs one credit, plus one for each tag or group it has to create. Each course is a separate write, so if one fails (for example on the rate limit), the courses before it keep their tags and the error lists which courses were tagged and which were not.

The other tag tools map one-to-one to the public tag endpoints: `list_tags` (free, needs `course:read` and an org-member key creator), and `create_tag`, `update_tag`, `create_tag_group`, `update_tag_group` and `set_course_tags` (one credit each, need `course:tag:write` and an org-admin key creator). `set_course_tags` replaces a course's tags with the ids you send, so `[]` removes them all.

Exercise tools write directly into the course:

- `list_course_exercises`
- `get_course_exercise`
- `create_course_exercise`
- `update_course_exercise`
- `delete_course_exercise`
- `add_exercise_question`
- `update_exercise_question`
- `delete_exercise_question`
- `add_exercise_section`
- `update_exercise_section`
- `delete_exercise_section`

Supported `questionTypeId` values for exercise payloads:

- `1` `RADIO` - Single answer
- `2` `CHECKBOX` - Multiple answers
- `3` `TEXTAREA` - Paragraph
- `4` `TRUE_FALSE` - True/False (factual statements; options: True, False; auto-graded)
- `5` `SHORT_ANSWER` - Short answer
- `6` `NUMERIC` - Numeric answer
- `7` `FILL_BLANK` - Fill in the blank
- `8` `FILE_UPLOAD` - File upload
- `9` `ORDERING` - Ordering
- `10` `LINK` - Links
- `11` `WORD_BANK` - Word bank
- `12` `STAR` - Star rating
- `13` `VIDEO_RECORDING` - Video recording
- `14` `THUMBS` - Thumbs up/down (open-ended poll with customizable Yes/No labels; no correct answer)

`TRUE_FALSE` is auto-graded with `settings.correctValue` (boolean) and fixed True/False labels for factual statements. `THUMBS` is open-ended (not auto-graded): two customizable Yes/No-style options with thumbs icons for sentiment or poll-style questions — do not set `settings.correctValue`. `MATCHING` and `HOTSPOT` are disabled and must not be used.

## Recommended Agent Behavior

Read the course with `get_course_structure` before editing it, change only the affected items with the direct tools, and leave publishing to `publish_course` when the user asks for it. Treat publishing a learning path the same way, since with `course:write` it also publishes the path's courses. Lesson content and block changes are saved in version history, so a wrong edit to them can be reviewed and undone there.
