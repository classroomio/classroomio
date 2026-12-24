# Course Review prototype

Course Review adds a pull-request style review to a course. You ask teammates to review it. They comment on the content, then approve it or request changes. You fix things, ask them to look again, and publish once it's approved.

Serve the folder and open `index.html`, for example `python3 -m http.server` and then `http://localhost:8000`. The top bar has two switches:

- **Scenario:** _Review in progress_ (seeded history) or _Not requested yet_ (a brand-new course).
- **Viewing as:** the person who asked for the review (Ellena) or a teammate (Ada, Tunde, Sam).

## Where it lives

Review is its own page in the course's left navigation, under Content. It is not a side panel: a review needs room for a readable history and for showing what changed.

Comments are still written on the lesson itself. Select text and press **Comment**. The comment appears in the Review history, and clicking highlighted text on the lesson opens that comment in Review.

## The page

| Part | What it does |
| --- | --- |
| Title, status badge and one sentence | The status (Draft, In review, Changes requested, Approved) and what happens next, written for the person looking at it. |
| One primary button | Changes with who you are: **Request review** for the person asking (or anyone, on a draft), **Submit review** for teammates, **Publish** for the person asking once everyone approved. Everything else is in **⋯**. |
| Activity tab | One history in time order: requests, comments with the quoted text and the lesson they're on, edits (“Ellena edited Why pricing matters · View changes”), approvals and requested changes. Replies and **Resolve** open inside each comment. |
| Changes tab | What changed in the lessons, as a word diff. Reviewers see **Since your last review** by default and can switch to **Since review was requested**. Unchanged paragraphs collapse to one line. |
| Reviewers | Names and their status in plain text. |

Apart from avatars, colour is used only for the status badge and the diff's green and red. The cards, quotes and timeline are neutral.

## The three jobs to try

1. **Ask for a review.** Switch Scenario to _Not requested yet_. The page shows one explanation and **Request review**. Pick Ada and Tunde, then **Send request**.
2. **Respond to requested changes.** Switch back to _Review in progress_ as Ellena. The sentence under the title says Tunde requested changes and what to do next. Ellena already fixed one comment and edited the lesson. **Request review** opens with Tunde already ticked, so asking him again is one click: press **Send request**.
3. **Review again.** Switch to Tunde. The sentence says Ellena asked him to review again and that one lesson changed since his last review. **Changes** shows exactly that edit. Back on **Activity**, open the remaining comment, reply, **Resolve**, then **Submit review** → Approve.

Then switch to Ellena: the course is **Approved** and the button is **Publish**. Publishing warns first when the course isn't approved yet (from **⋯ → Publish course**) or still has unresolved comments, and you can still **Publish anyway**.

## Decisions the prototype shows

- **One request flow.** Adding a reviewer and asking someone to look again are the same popover. People who requested changes are ticked by default; people already waiting can't be picked twice.
- **Once a review has been requested, anyone on the course team can submit one,** even if they weren't asked. The person who asked for the review can't approve it.
- **Draft means nobody has been asked yet.** **⋯ → Mark as draft** (only for the person who asked) withdraws the requests. The history stays.
- **Comments are posted straight away,** not held until the review is submitted.
- **Approval never blocks publishing.** It warns. This one course-level warning is proposed to replace the per-page "open comments" publish warning in the collaborative comments PRD, which still describes that warning.
- **Approval is advice on a live course.** Lesson edits go live when saved, so there is no draft copy for a review to hold back. Before the first publish, the review is the check the team makes before launch, but it still only warns.
- **Changes reuse lesson version history.** The diff is the same idea as `renderHtmlDiff` in `features/course/utils/lesson-version-diff`, compared at the time of your last review or of the first request. History is stored per text block and language (`block_locale_history`). Collapsing unchanged paragraphs would be new work.

## Not in v1

- **Agents as reviewers.** Later, a ClassroomIO agent could be asked to review like a teammate: fact-check every lesson, comment on the exact sentences, and approve or request changes. A second agent could pick up those comments, fix the content and resolve them. To leave room for this, a reviewer should point at a reviewer (a person or an agent), not at a course team membership.
- Holding comments as "pending" until the review is submitted.
- Requiring approval before publishing, or a minimum number of approvals.
- Marking an approval out of date when the content changes after it.

## Where each part would live

| In the prototype | Real place |
| --- | --- |
| **Review** in the course navigation | `features/course/components/sidebar/course-sidebar-navigation.svelte`, a new route `routes/(app)/courses/[id]/review`, plus a `course.navItems.nav_review` translation |
| Comment on selected text in a lesson | The collaborative comments work on `feat/collaborative-comments` (`features/course-comments`) |
| Changes tab diff | `features/course/utils/lesson-version-diff` and the block history queries in `packages/db/src/queries/block/version.ts` |
| Publish and its warning | `features/course/pages/settings.svelte` (`onPublishToggle`, next to the existing certificate-deadline dialog). `course-context-menu-content.svelte` only links to it. |
| Reviewer rows and history | A new `course_review` table (course, reviewer, requested by, status `pending` / `approved` / `changes_requested`, note, timestamps) plus the `course_comment_thread` / `course_comment` tables from `feat/collaborative-comments` |

## Files

- `review.js` and `review.css` are this feature.
- `app-theme.css`, `shell.css`, `icons.js` and `comments.css` are copied from [`collaborative-comments`](../collaborative-comments/README.md), which copies its shell from [`lesson-reader`](../lesson-reader/README.md). `comments.css` provides the lesson editor, highlight, toast and dialog styles.
- Theme is the `.dark` class on `<html>`, as in the app. The choice is saved in `localStorage`.
- This folder is not wired into the dashboard.
