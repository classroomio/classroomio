# Exercise Question Shuffle: Prototype

Clickable UX for shuffling exercise questions and answer options per student. The spec is [`prd/exercise-question-shuffle/README.md`](../../prd/exercise-question-shuffle/README.md).
Start at `index.html`.

- `settings.html`: exercise Settings tab with the two new switches. The switches toggle but nothing is saved.
- `submissions.html`: exercise Submissions. Summary has the "Question order by student" table. Individual has the Original order / Shuffled order tabs and "Seen as #n" chips, and "Open grading modal" shows the same tabs as Original / Shuffled under an "Order:" label.

`app-theme.css` mirrors the tokens in `packages/ui/src/index.css` (copied from the Data Query prototype). `shuffle.css` holds the page layout and `sample-data.js` the five sample questions and four attempts.
