# Question Time Tracking: Prototype

Clickable UX for [`prd/question-time-tracking`](../../prd/question-time-tracking/README.md). Every screen is an existing one with a single small addition, outlined in the prototype. The Submissions tab layout follows `apps/dashboard/src/lib/features/course/pages/exercise.svelte` (Questions / Settings / Submissions) and `submissions/submissions.svelte` (Summary / Individual). Start at `index.html`.

| File | Existing screen | The only change |
| --- | --- | --- |
| `exercise-individual.html` | Submissions → Individual | Muted time in each question card header |
| `exercise-summary.html` | Submissions → Summary | Muted median in each chart card header |
| `analytics-hardest.html` | Analytics → Hardest questions | `median time` added to the existing hint line |
| `student-start.html` | Student exercise start | One muted line saying time is recorded |
