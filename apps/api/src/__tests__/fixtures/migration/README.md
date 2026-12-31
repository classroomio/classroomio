# Migration fixtures

No third-party export fixtures are committed. Tests build migration archives in code
(`apps/api/src/__tests__/migration-common-cartridge.test.ts`, `apps/api/src/__tests__/fixtures/moodle-backup.ts`,
`apps/api/src/__tests__/fixtures/migration-archives.ts`).

When a real, licence-clean export is added for regression coverage, record it here:

| File | Made by | Exported from | Source | Licence |
|---|---|---|---|---|
| `moodle-4.5-course.tar.gz`, `moodle-4.5-course.zip` | ClassroomIO contributors (test fixture) | Moodle 4.5.3 (`bitnamilegacy/moodle:4.5.3`) running locally in Docker; backed up with Moodle CLI (`admin/cli/backup.php`) without user data; the `.zip` is the same backup repackaged for zip-format coverage | Self-authored course content created for migration tests (page, label, URL, file, book, quiz with multichoice/true-false/short-answer/essay and a random question from the course category) | Self-authored test fixture; no third-party course content; no user data |