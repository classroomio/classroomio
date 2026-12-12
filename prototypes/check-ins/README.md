# Check-ins: Prototype

The whole check-in flow on real ClassroomIO dashboard screens, for [`prd/check-ins`](../../prd/check-ins/README.md). The sample item is a teachback. Open `index.html`.

Each page is a static capture of the running dashboard (its own markup and CSS), with the new parts added by cloning existing components. Dashed outlines mark what is new or changed. The panel at the bottom left steps through the flow, explains each screen, and turns the outlines off. Arrow keys also move between screens.

| # | Who | Screen | What changes |
| --- | --- | --- | --- |
| 1–3 | Course author | `content.html`, `add-content.html`, `add-content-details.html` | A check-in option in the existing Add content dialog |
| 4–5 | Course author | `checkin-editor.html`, `question-types.html` | The exercise editor with the new "Check-in" question type, including the result type (pass or fail, or attendance) |
| 6 | Course author | `checkin-settings.html` | Completion rule Passed; attempts locked to the question |
| 7 | Course author | `course-settings.html` | No change: Sequential progression |
| 8 | Course author | `content-with-checkin.html` | The check-in in the content list and sidebar |
| 9 | Instructor | `availability.html` | New Availability page under Personal settings |
| 10–13 | Learner | `student-path.html`, `student-book.html`, `student-booked.html`, `student-waiting.html` | Booking a time, the booked state, waiting for a result |
| 14–17 | Instructor | `submissions.html`, `grading.html`, `submissions-graded.html`, `grading-attendance.html` | Check-ins on the Submissions board; pass or fail in the grading dialog; the attendance-only result type |
| 18–20 | Learner | `student-passed.html`, `student-not-passed.html`, `student-path-complete.html` | Result, book again, path complete |

Sample data is the seeded Udemy Test org: the course Data Science with Python and Pandas, instructor Elon Gates, learner John Doe, and the learning path Frontend & Data Science Skills. Nothing is saved; only the day and time buttons on the booking screens respond.

## Regenerating

`build/` holds the capture scripts. With the dashboard running on `localhost:5173` and the seed data loaded:

```bash
cd prototypes/check-ins/build
node build.cjs            # every screen; pass file names to rebuild only some
node thumbs.cjs && node index.cjs
```

`screens.cjs` lists the screens in order with their notes. `screens-browser.js` and `domain.js` hold the changes made to each page. `kit.json` holds component markup copied from the dashboard. Run the full build at least once before rebuilding single screens, because `assets/app.css` is assembled from every page visited.
