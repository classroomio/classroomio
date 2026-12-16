# E2E test hooks

Playwright specs and helpers for PR demos and future end-to-end tests.

## Locator priority

1. `getByRole` / `getByLabel` when the control is accessible
2. Existing `#id` attributes (e.g. legacy login fields)
3. `getByTestId` for stable, locale-independent hooks
4. State attributes that `@cio/ui` components and their libraries set, such as `[data-slot="sidebar"][data-state]` or `[data-sonner-toast]`, when no test id exposes that state

Do not select by CSS class, Tailwind utility, or translated copy in CI.

## Fixed test ids (infrastructure)

These ship in the app shell or shared UI and do not require call-site props.

| Test id | Surface |
|---|---|
| `auth-login-email` | Login email input |
| `auth-login-password` | Login password input |
| `auth-login-submit` | Login submit button |
| `org-nav-{path}` | Org sidebar links (derived from route path, e.g. `org-nav-courses`) |
| `org-switcher-trigger` | Org / workspace switcher |
| `app-sidebar-trigger` | Toggle sidebar: collapse or expand it on desktop, open or close the sheet below 768px (Cmd/Ctrl+B does the same outside text fields) |
| `app-notifications-trigger` | Header notifications |
| `app-user-menu-trigger` | Footer profile menu |
| `page-settings-actions` | Sticky settings save bar container |
| `page-settings-save` | Settings save button |
| `page-settings-discard` | Settings discard button |

Org nav ids are built by `orgNavTestId()` in `apps/dashboard/src/lib/features/ui/navigation/org-navigation.ts`.

## Call-site test ids

Pass `testId` on `@cio/ui` field wrappers and buttons when a feature needs a stable hook:

```svelte
<InputField testId="course-settings-title" label={...} bind:value={...} />
<Button testId="course-create-submit">Create</Button>
```

Naming: kebab-case, feature-scoped — `{area}-{element}` or `{area}-{element}-{action}`.

| Test id | Surface |
|---|---|
| `course-settings-people-link` | Self-enrollment description link to the course People page |
| `customize-lms-student-home` | Customize LMS student-home combobox trigger |
| `lesson-settings-open` | Lesson page header button that opens **Lesson settings** |
| `lesson-completion-manual` | **Manual** option of a lesson's **Completion rule** |
| `lesson-completion-none` | **None** option of a lesson's **Completion rule** |
| `lms-dashboard-hero-action` | Student dashboard hero button (**Continue Learning**, **My Certificate** or **View courses**) |
| `lessons-content-menu` | Content page `⋮` options menu trigger |
| `lessons-requirement-toggle` | Icon button on a Content page row that flips required/optional (teacher view) |
| `lessons-requirement-all-required` | **Make everything required** item in the content options menu |
| `lessons-requirement-all-optional` | **Make everything optional** item in the content options menu |
| `lessons-requirement-marker` | Red `*` after a required item's title on the Content page; hover shows **Required** |
| `lessons-requirement-summary` | One-line required/optional counts (teacher) or required progress (student) above the Content list |
| `sidebar-optional-marker` | Muted dot beside an optional item in the course sidebar; hover shows **Optional** |
| `team-members-role-filter` | **All roles** filter above the Settings → Teams members table |
| `originality-settings` | Settings → **Originality** form, rendered once the settings load |
| `submissions-board-originality` | Similarity chip link on a Submissions board card |
| `originality-report` | Originality report body |
| `originality-overall-score` | Overall similarity in the report header, shown once a check completed |
| `originality-document-text` | Submitted text column of the report |
| `originality-sources` | **Sources** panel of the report |
| `originality-review-save` | **Save review** button of the report's **Review** panel |
| `originality-summary` | Originality summary card in the grading view |
| `exercise-submissions-originality-tab` | **Originality** tab of an exercise's **Submissions** |
| `student-originality-card` | **Similarity check** card a student sees on their submitted exercise |
| `student-originality-score` | Similarity score chip on the student's **Similarity check** card |
| `team-members-tab-{all\|active\|pending}` | Status tabs (with counts) above the Settings → Teams members table |
| `team-member-row-{memberId}` | A row in the Settings → Teams members table |
| `team-member-actions-{memberId}` | Row `⋮` menu trigger (**Remove** / **Revoke invite**) in the Teams members table |
| `team-members-bulk-remove` | **Remove selected** button in the Teams members selection bar |
| `team-members-remove-confirm` | **Remove** button in the Teams remove-members confirmation dialog |
| `team-member-pending-{memberId}` | **Pending** badge beside the email in a Teams members row |
| `lesson-video-edit` | **Edit** item in a lesson video block's options menu |
| `media-upload` | Media page **Upload files** button |
| `media-upload-menu` | Media page upload-options menu (**Add a video link**) |
| `media-upload-dialog` | Media upload dialog |
| `media-upload-minimize` | Minimize button in the media upload dialog |
| `media-upload-done` | **Done** button in the media upload dialog |
| `media-upload-list` | List of files in the media upload dialog and the minimized uploader |
| `media-upload-tray` | Minimized media uploader (bottom-right, every `(app)` route) |
| `media-upload-tray-title` | Minimized uploader status line |
| `media-upload-tray-toggle` | Show or hide the files in the minimized uploader |
| `media-upload-tray-maximize` | Reopen the upload dialog from the minimized uploader |
| `media-upload-tray-close` | Dismiss the minimized uploader once nothing is uploading |

## Helpers

- `e2e/helpers/login.ts` — `loginAsAdmin`, `openOrgCatalog`
- `e2e/helpers/nav.ts` — `clickOrgNav`, `goToOrgCourses`

## Running locally

Requires dashboard preview + API (see root `README.md`). Then:

```bash
pnpm exec playwright install chromium
DEMO_BASE_URL=http://localhost:4173 pnpm demo:playwright
```
