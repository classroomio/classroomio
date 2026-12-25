# Changelog

Zapier publishes the section for a version as its public changelog. Add a section headed with each version before promoting it: one short line per change, written for people who build Zaps. Start a line with `New`, `Update` or `Fix`, then the action as `trigger/<key>` or `create/<key>`, so Zapier labels that trigger or action as changed.

## 1.1.0

Two new actions for lessons and videos, and fewer failed Zaps.

- New create/create_lesson: **Create Lesson** adds a lesson to the end of a course, with optional content and video.
- New create/upload_video: **Upload Video to Media Library** adds a video from a file or a link, including long Zoom and Google Drive recordings.
- Update trigger/live_session_scheduled: **Live Session Scheduled** includes **Duration Minutes** and **Ends At**, and also runs when a session's length changes.
- Update trigger/compliance_status_changed: **Compliance Status Changed** has an optional **Status** filter.
- Update trigger/new_certificate: **New Certificate** lists **Certificate File** before your first certificate, and **Certificate Download URL** is now **Certificate Page URL**, because it opens a page, not a file. Zaps that use it keep working.
- Update trigger/new_payment_request: **New Payment Request** labels the details typed on the request **Name on Request** and **Email on Request**.
- Fix create/post_cohort_announcement: **Post to Cohort Feed** keeps the line breaks you type in **Message**.
- Fix create/remove_course_member: **Remove Student From Course** cancels a pending invite, and no longer fails when the student isn't in the course.
- Fix create/send_course_invite: **Send Course Invite** skips admins and tutors instead of failing.

Connections that allow changes can use the new actions right away. Reconnect a read-only connection to use them.

## 1.0.0

Initial release: 14 instant triggers and 11 actions, with OAuth that lets admins pick a workspace and grant read-only access.
