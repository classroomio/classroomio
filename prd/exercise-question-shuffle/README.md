# Exercise Question Shuffle PRD

## Status

- Implemented for [issue #1745](https://github.com/classroomio/classroomio/issues/1745). The clickable HTML prototype stays in `prototypes/exercise-question-shuffle/`. See "How it was built" for where the code lives and where it differs from the plan below.

## Date

- December 8, 2026

## Decisions

Confirmed by Rotimi on December 8, 2026:

1. A new random order on every attempt. The shuffle happens on the server, not in the browser.
2. No section-level control. Control stays at question level, and the visible pin is dropped (see "Keeping questions together").
3. Strip correct answers from the student payload in this change.
4. Teachers see the order a student saw, with a "Seen as #n" chip and tabs for Original order and Shuffled order, on the exercise Submissions tab and in the grading modal on the course Submissions page.
5. The order taken is also available for comparison across students (Summary tab table) and through the API.

## Purpose

Show each student the questions, and the answer options, in a different order, so neighbours and retakes do not see the same layout. Shuffling changes what is displayed, never what is scored.

## Prototype

Clickable HTML in [`prototypes/exercise-question-shuffle/`](../../prototypes/exercise-question-shuffle/index.html), using the app's design tokens. Where prose and the prototype disagree on a UI detail, the prototype wins.

| Surface | Persona | Prototype |
| --- | --- | --- |
| Exercise Settings tab: "Shuffle questions" and "Shuffle answer options" cards under Allow multiple attempts | Teacher | `prototypes/exercise-question-shuffle/settings.html` |
| Exercise Submissions, Summary: "Question order by student" table | Teacher | `prototypes/exercise-question-shuffle/submissions.html` |
| Exercise Submissions, Individual: Original order / Shuffled order tabs at the right end of the badges row, "Seen as #n" chip on each question in the Original order tab | Teacher | `prototypes/exercise-question-shuffle/submissions.html` |
| Course Submissions grading modal: "Order:" label over Original / Shuffled tabs in the Details panel, same chip | Teacher | `prototypes/exercise-question-shuffle/submissions.html` (Individual, "Open grading modal") |

The order tabs and chips appear only for submissions that have a recorded `presentedOrder`. The prototype's switches toggle but nothing is saved, and the data is sample data.

## What the UI shows, surface by surface

| Surface | Change |
| --- | --- |
| Exercise Settings tab | Two new cards. |
| Question editor, option editors, reorder modal, sections | None. |
| Teacher Preview | None. Shows the written order. |
| Take mode (view-mode, section overview, sidebar) | None. Numbering and progress follow the order of the array they are given. |
| Submissions tab, Individual | Order tabs and "Seen as #n" chip. Shown only for submissions that have a recorded order. |
| Submissions tab, Summary | "Question order by student" table. |
| Course Submissions page, grading modal | Same tabs (Details panel) and chip. |
| Student results screen | Should show the order the student took. Apply `applyPresentedOrder` to the student's own submission. Not prototyped. |

## Behaviour

1. Two exercise-level booleans, both off by default: `randomizeQuestionOrder`, `randomizeOptionOrder`.
2. Questions shuffle inside their own section. A flat exercise is one group. Section order never changes, so `go_to_section` branching and subtotals keep working.
3. Option shuffling applies to RADIO and CHECKBOX only. TRUE_FALSE, STAR and THUMBS never shuffle.
4. Automatic safety, no UI. A set containing a position-referential option ("All of the above", "None of the above", "Both A and B", "All of these") is not shuffled. A set whose labels lead with numbers in order ("0-10, 11-20") is not shuffled. Reuse `isShuffleSafe` from `packages/core/src/services/agent/balance-answer-positions.ts` as is, after exporting it from a shared package. Keeping such options last while the rest shuffle would be new logic, and "Other" is not in the helper's pattern list.
5. ORDERING questions always start scrambled, independent of the switches, and never in the correct order.
6. Word bank chips come from the same server shuffle instead of `Math.random` in the browser.

### Keeping questions together (replaces the pin)

A pin was prototyped and removed. It only existed for questions that depend on where they sit:

- "Using your answer to the previous question, explain..." only makes sense right after that question.
- Several questions about one reading passage.
- A rating scale ("Never ... Always") where the order is the meaning.

Without a pin, handle the first case automatically: a question whose text points at another question ("previous question", "above", "question 3") stays glued directly after the question that precedes it in the written order, and the pair shuffles as one block. Passages and scales are not supported in v1. For those, leave the relevant shuffle switch off or put them in their own exercise. A passage block is a follow-up. If real teachers hit this, the pin can come back as a setting inside the question's existing menu, without adding visible UI.

### How the order is chosen and kept

Student answers already autosave in the browser (`localStorage` key `autosave-exercise-<exerciseId>`, holding the whole `questionnaireMetaData`, including `answers` and `currentQuestionIndex`; written when the student submits an answer and moves on). A refresh restores them. So the order must not change on refresh, or the saved index would point at a different question.

1. `GET /course/:courseId/exercise/:exerciseId` for an enrolled student returns the questions already in a fresh random order, with each question's options shuffled when that switch is on, plus a `presentedOrder` object: `{ questions: number[], options: Record<questionId, number[]> }`. Tutors, admins, automation keys and public-API callers get the written order and `presentedOrder: null`.
2. The client keeps `presentedOrder` in the same autosave record. On resume it re-applies the saved order to the fresh payload by id and ignores the new random one.
3. Submit sends `presentedOrder` back. The server never trusts it for grading. It checks every id belongs to the exercise, drops unknown ids, appends missing ones in written order, and stores the result on `submission.presented_order` (`jsonb`, nullable).
4. Retake: a new GET, a new random order.

Alternative if you want resume across devices: persist an in-progress attempt row on the server when the student opens the exercise (a `POST` to start, since a `GET` should not write), return the same order until submit, and link the submission to it. More robust, one more table and endpoint. The recorded-on-submit design above needs no new table.

## Strip correct answers from the student payload (this change)

`getExercise` is shared by teachers and students and returns the answer key. Shuffling is only a deterrent while that is true. For an enrolled student the server returns a student-safe copy:

| Data | Where | Student copy |
| --- | --- | --- |
| `option.isCorrect` | RADIO, CHECKBOX, TRUE_FALSE | `false` |
| `settings.correctValue` | TRUE_FALSE, NUMERIC | removed |
| `settings.tolerance` | NUMERIC | removed |
| `settings.acceptedAnswers` | SHORT_ANSWER | removed |
| `settings.correctAnswers` | WORD_BANK, in blank order | replaced by a pre-shuffled chip list; the take UI builds chips from this today |
| Option order and `settings.items` | ORDERING, where the stored order is the answer | scrambled (the shuffle above) |
| `settings.pairs`, `settings.hotspots` | MATCHING, HOTSPOT (disabled today) | removed when enabled |

The results screen after submit currently renders from the same payload. It needs the answer key returned with the submission response (and with the student's own submissions list), only when the exercise shows answers to students. Verify what the results screen shows today before changing it. Each question type's take renderer needs a check that it still works without the key.

## Edge cases

| Case | Handling |
| --- | --- |
| Question refers to another question | Glued after its predecessor (see above). |
| Reading passage, or a scale in a RADIO | Not supported in v1. Leave the switch off. |
| Options typed as "A. Paris" | Letters stop being alphabetical. Documented in the help article. |
| "All of the above" or "Both A and B" | The whole question is left unshuffled. |
| Numeric ranges as options | Kept in order automatically. |
| Ordering question | Always scrambled, never the answer. |
| True or false, star, thumbs | Options never shuffle. |
| Image options | Image moves with its option. |
| One question in a section | Nothing to shuffle, no error. |
| Sections with `go_to_section` | Safe, sections do not move. |
| `one_question` and `all_questions` modes | Both follow the given order. |
| Validation text | The required-answer message ("Please answer this question before proceeding.") names no number, so nothing changes. |
| Refresh or closing the tab mid-attempt | Autosave restores answers and the saved order once the student has answered a question and moved to the next question in the same section in one-question-at-a-time mode. Before that, and in sections that show all questions at once, nothing is saved yet in that section, so the student gets a new order there — unless an autosave from an earlier section is still in the browser, which restores its saved order instead. A fresh order is shown only when no earlier autosave exists. |
| Same student on a second device mid-attempt | New random order. Answers do not travel between devices today either. |
| Retake | New random order. |
| Teacher adds or removes a question mid-attempt | The student sees the change only after a reload; no notice is shown. On reload the saved order is re-applied by id: removed questions drop out, new questions go last in the fresh random order, and the order sent on submit lists what was displayed. Without a reload the student submits the old copy, and the server appends the new question ids to the stored order in written order. |
| Teacher flips a switch mid-attempt | Takes effect on the next load. A resumed attempt with a saved order keeps it while either switch is on; with both off it also keeps its saved order until submitted, so the saved cursor still matches, and new attempts after that see the written order. An attempt saved before shuffling was turned on has no saved order, so a reload shuffles it fresh while its saved answers and `currentQuestionIndex` are restored. Options for questions with no saved option order come from the fresh payload. |
| Past submissions when turned on | No recorded order. Tabs and chips are hidden. |
| Teacher edits questions after submissions exist | The recorded order is the record. Unknown ids skipped, new questions appended. |
| Tutor or admin takes the exercise | Written order. |
| Anonymous or public-course reader | Written order. Public course pages never run the presenter, so Ordering questions there are not scrambled and the answer key is still in the payload. |
| Client sends a forged `presentedOrder` | Validated against the exercise. Not used for grading. |
| Course clone, template sync, exercise templates | Course clone and template sync copy both flags. Exercise templates carry no settings, so an exercise created from one starts with both off. |
| AI authoring (MCP, agent prompt) | Document the flags in the tool guides. |
| Screen reader | The visible counter ("3/8") and the question number badges use the displayed position. There is no separate screen-reader announcement. |
| Fairness | Students meet harder questions at different points. State it in the help article. |
| Sectioned exercises in the Summary table | Cells show the written question number across the whole exercise. The Individual view numbers per section. |

## Findings from reading the code

1. **Ordering questions may start in the correct order.** `scoreOrdering` compares against the stored option order and `ordering/take.svelte` initialises from `getOrderingItemsFromQuestion` with no shuffle that I found. Confirm in a browser.
2. **The student payload includes the answer key** (see above). Confirm in the network tab.
3. **Word bank** re-shuffles with `Math.random` on every mount.
4. **Correction to an earlier note:** student answers do survive a refresh. `view-mode.svelte` autosaves them to `localStorage`. That is why the order has to be stable.

## Implementation checklist

`allowMultipleAttempts` is the closest existing exercise-level boolean. Follow it through every file it appears in.

- Schema and migration, one file: two booleans on `exercise`, one nullable `jsonb` `presented_order` on `submission`. The migration `when` must be later than `main`'s last entry.
- Validation: `packages/utils/src/validation/exercise/exercise.ts`, `public-api/course-exercise.ts`, `public-api/course-exercise-responses.ts`, and the submission create schemas (accept `presentedOrder`).
- Services: `packages/core/src/services/exercise/utils.ts` (and the copy in `apps/api/src/services/exercise/utils.ts`), `apps/api/src/services/v1/courses/exercises.ts`, `clone.ts`, `template-sync.ts`, `createSubmissionService` (validate and store the order), submission read services (return `presentedOrder`).
- Student payload: one pure `presentExercise(exercise, flags)` in a shared package that shuffles and strips, called from `getExercise` for an enrolled student; unit tests for determinism of structure, ordering never identical, safety rules, reference glue and each stripped field.
- Public API and MCP, same PR: exercise flags, submission `presentedOrder` on reads, `packages/mcp/src/tools/course-exercises.ts` and `course-submissions.ts`, `apps/api/src/middlewares/v1-mcp-usage.ts`, agent tool schemas (`agent-tool-schemas.ts`, `chat-tools.ts`), docs under `apps/docs/content/docs/api/`.
- Webhooks: `packages/utils/src/validation/webhook/events.ts` and `examples.ts`, and `packages/core/src/services/webhook/enrich.ts` (flags; `presentedOrder` on submission events if you want it).
- Dashboard UI to match the prototype: the two Settings cards, order tabs (full wording in the Individual view, short wording with an "Order:" label in the grading modal), "Seen as #n" chip, and the Summary table. The chip needs optional `questionBadge` / `questionBadges` props on `packages/ui` `question-renderer.svelte` and `question-list.svelte`, with a Storybook story. A small `presented-order-utils.ts` (`getPresentedOrder`, `applyPresentedOrder`, `getSeenPositions`) re-sorts questions and options for the "Shuffled order" tab.
- Dashboard: hydrate and save the flags (`exercise-page-utils.ts`, `exercise-state-merge.ts`, `pages/exercise.svelte`, settings tab save), autosave and re-apply `presentedOrder` in `view-mode.svelte`, send it on submit, apply the order on the student results screen, take renderers without the answer key, results screen with the returned answer key.
- Translations: `cd apps/dashboard && pnpm translate`, then check `{}` placeholders. Storybook: extend the exercise-question story for `questionBadge`.
- Help article with framed screenshots (`skills/add-docs-image`).

## How it was built

- **Presenter.** `presentExercise`, `extractExerciseAnswerKey` and `applyExerciseAnswerKey` live in `packages/question-types/src/exercise-presentation.ts`. `isShuffleSafe` moved to `option-shuffle-safety.ts` in the same package, and the agent's `balance-answer-positions.ts` imports it from there. `presented-order.ts` holds `parsePresentedOrder`, `normalizePresentedOrder`, `applyPresentedOrder` and `getSeenPositions`, used by the API and the dashboard.
- **Who gets the student copy.** `getExerciseForViewer` in `packages/core/src/services/exercise/student-view.ts` runs the presenter only when the caller's course role is Student. It also strips the answer key when both switches are off, so every student payload is key-free. The student AI tutor's `read_exercise` tool runs the presenter with both switches off, so it never sees the key either.
- **`presentedOrder` on the GET.** Returned only when a switch is on, otherwise `null`. `options` records every RADIO and CHECKBOX question whose options were shuffled, including one that came out in the written order, so a resumed attempt shows the same options. ORDERING scrambles are not recorded: the order the student arranged is the answer and is saved with it.
- **Stored order.** `createSubmissionService` stores the normalized order whenever the submitted `presentedOrder` matches at least one question, whether or not either switch is on. It stores `null` when none of the sent ids belong to the exercise or no order is sent.
- **Answer key for the results screen.** There is no exercise setting that hides answers from students; the results screen has always shown them. The key comes back as `answerKey` on the submit response and as `myAnswerKey` on the exercise's submissions overview when the caller has submissions of their own. A student who has not submitted never receives it. Each key entry carries the question's written option order, so the results screen shows an attempt with a recorded order as it was taken, and one without a recorded order in the written order.
- **Public API and MCP.** `PUT /public-api/v1/courses/:courseId/exercises/:exerciseId` and `update_course_exercise` accept both switches. Exercise reads return them, submission reads return `presentedOrder`, and the student submit route accepts it. The `exercise` object in `course.submission.created` and `course.submission.status_changed` webhooks carries both switches, and those events carry `presentedOrder`. `exercise.completion.updated` does not.

## Open questions

1. Is the table on the Summary tab the comparison you want, or do you want two students side by side? The table covers "this person versus that person" by reading two rows.
2. If real teachers need passage or scale support, bring back a question-level setting in the existing question menu.
