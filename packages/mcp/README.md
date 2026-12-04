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

- **Authentication.** A request carries `Authorization: Bearer <credential>`, either an OAuth access token issued for the MCP resource or a `cio_mcp_...` automation key. A missing or invalid credential gets `401` with a `WWW-Authenticate` header that points at `/.well-known/oauth-protected-resource`, which starts the OAuth flow in the client. A credential that was not issued for MCP gets `403`.
- **Per-request identity.** Tool calls run in-process against the real `/public-api/v1` routes with the caller's own credential, so scopes, rate limits, plan limits and usage metering apply exactly as for a direct API call. There is no shared client.
- **Tools.** The same tools as stdio, without `upload_video`, `upload_document` and `upload_scorm_package`.
- **Accept header.** A missing or partial `Accept` header is treated as `application/json, text/event-stream`. Rejected requests (status 400 or above) are logged on the server.
- **Methods.** Only `POST` is accepted. `GET` and `DELETE` return `405` because the server never opens a stream or session.

The API imports `createMcpServer` and `ClassroomIoApiClient` from `@classroomio/mcp/server`. Importing the package root starts the stdio server, so never do that from another process.

## Principles

1. The agent owns reasoning.
2. The MCP package owns transport and input validation.
3. ClassroomIO API remains the trust boundary for auth, validation, and persistence.
4. New courses start unpublished, and only `publish_course` makes a course visible to students.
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
- `invite_students_to_cohort`
- `assign_students_to_cohort`
- `get_cohort_invite_link`
- `create_cohort_invite_link`
- `set_cohort_invite_link_revoked`
- Academy analytics (**Analytics → Academy**, plus each course's and cohort's Analytics page):
  - `get_academy_analytics`
  - `list_academy_students`
  - `get_academy_catalog`
  - `query_academy_analytics`
  - `get_course_analytics`
  - `list_course_analytics_students`
  - `get_cohort_analytics`
  - `list_cohort_analytics_students`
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
- `get_organization`
- `update_organization`
- `get_organization_customization`
- `update_organization_customization`
- `list_email_templates`
- `get_email_template`
- `update_email_template`
- `reset_email_template`
- `send_test_email_template`
- `get_domain`
- `update_domain`
- `connect_custom_domain`
- `refresh_custom_domain`
- `remove_custom_domain`

Course certificate tools:

- `get_course_certificate`
- `update_course_certificate`
- `list_course_certificates`
- `download_course_certificate`
- `verify_certificate`
- `get_course_certificate_details`
- `revoke_course_certificate`
- `reinstate_course_certificate`
- `update_certificate_metadata`

Certificate tools call the public API certificate endpoints. MCP keys get the `course:certificate:read` and `course:certificate:write` scopes by default. Existing MCP keys that still have the default scope set were given them too; a key created with a narrower scope list is left unchanged, so create a new key to use these tools. These scopes open only the certificate endpoints.

The tools act as the person who created the key, with the same permissions that person has in the dashboard. That role is checked on every call, so if the creator loses access, the key loses it too:

- Reading the certificate settings and design needs them to be a member of the course (including access through a program) or an org admin.
- Changing the settings or design, listing who earned the certificate, and downloading a certificate need them to be a course tutor/admin or an org admin.

`get_course_certificate` and `update_course_certificate` return effective settings: stored values with the dashboard's defaults filled in where nothing is stored (`isDownloadable` false, the default design, and so on).

`update_course_certificate` is a partial update: fields you leave out keep their values, and `null` clears `deadline` or `emailMessage`. `design` is replaced as a whole object, so read it first and send the full design. `deadline` must be an ISO 8601 datetime with a timezone, for example `2026-12-31T23:59:59Z`. Like the dashboard, it needs a paid plan: on the Basic (free) plan it fails with 403 `UPGRADE_REQUIRED`.

`list_course_certificates` lists the students who earned the course certificate, with when they earned it and when the certificate email was sent. It takes `page` and `limit` (default 20, max 100) and an optional `search` on name or email. `download_course_certificate` takes a `memberId` from that list and a `format` of `pdf` (default) or `png`.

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

The activity tools call `/public-api/v1/courses/:id/activities/**` and the package tools `/public-api/v1/scorm-packages/**`, with the key's `course:read` (reads) and `course:write` (everything else) scopes; the results tools use `course:member:read` and `course:member:write` because they return student names and emails. Authoring needs a paid plan; reads, results, reset and delete do not. `create_course` with `format: "single_activity"` starts a SCORM course. Launching and playing a package is interactive and has no tool.

- Upload a package with `create_scorm_package_upload`, PUT the ZIP to the returned URL, call `process_scorm_package_version`, then poll `get_scorm_package` until the version is `ready`.
- `update_course_activity_settings` replaces every setting; a field left out returns to its default.
- `set_scorm_package_current_version` also restores an older version; `closeOpenAttempts` restarts open attempts on it.
- `reset_course_activity_student`, `delete_course_activity` and `convert_course_to_standard` cannot be undone; ask the user first.

They call `/public-api/v1/courses/:id/{sections,lessons,content}` with the key's `course:read` (reads) and `course:write` (everything else) scopes, which MCP keys have by default. Every tool, reads included, needs the key creator to be a course tutor/admin or an org admin.

- `create_course_section` with `moveUngrouped: true` moves every lesson and exercise without a section into the new section.
- `delete_course_section`, `delete_course_lesson` and `delete_course_content` are hard deletes. Deleting a section also deletes its lessons and exercises. If students have submissions or lesson completions in what you delete, they fail with 409 unless `force` is true, which deletes that work too.
- `reorder_course_content`, `set_course_content_released` and `delete_course_content` are all or nothing: one id outside the course fails the whole call with 404.
- Comments are posted as the key creator. Only the author can edit a comment; the author or the course team can delete it.
- Lesson content is a list of blocks: note, video, slides, image, document, html, chart, flashcards, tabs, multiple_choice and process. A block can be reused in several lessons and editing it changes all of them; send the `version` you last read as `expectedVersion` so concurrent edits fail with 409 instead of overwriting each other. `required` and the watch threshold belong to a lesson's use of a block, not to the block.
- Creating and editing lessons and uploading videos use `create_lesson`, `update_lesson` and `upload_video`; the `videos` they take are video blocks. `upload_video` fails with 403 `STORAGE_LIMIT_REACHED` when the video would take the organization past its plan's storage. Restoring a lesson version is not covered.