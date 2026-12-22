# Question Time Tracking PRD

## Status

- Implemented ([#1730](https://github.com/classroomio/classroomio/issues/1730)). The open questions below are still open; v1 ships with the disclosure line only and a median only.

## Prototype

[`prototypes/question-time-tracking/index.html`](../../prototypes/question-time-tracking/index.html). Each screen is an existing one with a single small addition, outlined in the prototype. When this document and the prototype disagree on a UI detail, the prototype wins.

## Purpose

Let a teacher see roughly how long students spend on a question, as a quiet hint for fixing weak questions. It is a hint, not a feature with its own pages, and not a score for students.

## Principle

Add the least possible to screens that already exist. No new tabs, sections, tables, charts, flags or settings pages. Where a time could appear but none is available, a small dashed slot with a timer icon stands in for it and its tooltip says why. An exercise made only of all-at-once sections shows no slot. The only other addition is the start-screen notice, which shows only when the exercise has at least one timed question (an exercise made entirely of all-at-once sections has none, so it shows no notice).

## What changes

| Screen | Change |
| --- | --- |
| Student exercise start | One muted line, shown only when at least one question is timed: time per question is recorded and never affects the grade. No timer, no countdown, nothing during the quiz. |
| Submissions → Individual | A muted time in each question card header (for example `48s`). |
| Submissions → Summary | A muted median in each existing chart card header (for example `Median 45s`). The separate "Time per question" section from the first slice is removed. |
| Analytics → Hardest questions | `median time 9s` added to the existing hint line that already shows the most common wrong answer. |

## The Rule

1. Time counts only while the question is on screen and the tab is visible, cumulative across revisits, capped at 1 hour per question (client and server).
2. It is analytics only. It never feeds grading, pass or fail, completion or certificates.
3. No data is `null`, never `0`. A question with no recorded time shows the empty slot in Individual, Summary, the grading modal and Hardest questions, never `0s`. The copy says the time was not recorded, because an old attempt can never gain one. Hardest questions cannot tell all-at-once questions apart, so its tooltip says they are not timed.
4. Teacher-facing numbers are medians, not means. The analytics metric already supports a median aggregation.
5. Summary and Analytics both read each student's best graded attempt. Individual shows the selected attempt.
6. Summary and Analytics show a median only once at least 5 students have timing for that question (Analytics counts them with the `is_timed` metric).
7. Sections shown all at once have no per-question focus and are not timed.

## Corrections to the first slice

- The Summary tab rebuilds each answer through `normalizeSubmissions` in `submissions/submissions.svelte`, which drops `timeSpentSeconds`. It must be passed through, or Summary can never show time.
- Remove the separate "Time per question" block from `summary.svelte`; show the median inside the existing chart card instead. The card header in `packages/ui` takes a generic `meta` label (`QuestionRenderer` `meta`, `QuestionList` `metaByKey`), and the dashboard computes the median and its copy, so the UI package holds no product rules.
- Switch the Hardest questions metric from `avg` to `median`.
- Individual's time moves from a line above the card into the card header.

## Parity

Per `AGENTS.md`, the implementation shipped all of this together: `timeSpentSeconds` accepted on the student submit endpoint and returned on submission answers (public API and MCP `get_course_submission`); the `time_spent_seconds` and `is_timed` analytics metrics in the catalog and query endpoint; and updated API reference and MCP docs. The help-center submissions page gets one sentence.

## Privacy

Time is behavioural data, so students are told (the start-screen line). It follows the same retention, export and deletion paths as `question_answer`. Students never see other students' times.

## Non-Goals

- Any settings, toggles or overrides in v1.
- New analytics widgets, columns, quadrants, "rushed" flags or labels interpreting the numbers.
- Timed quizzes, countdowns, idle detection beyond tab visibility.
- Showing students "typical time" or comparing them with classmates.

## Open Questions

1. Is a tracking on/off setting needed for some orgs (for example compliance training), or is the disclosure line enough for v1?
2. Should Summary show the median only, or also a spread?
