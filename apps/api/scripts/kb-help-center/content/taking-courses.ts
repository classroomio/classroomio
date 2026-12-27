import type { HelpTopic } from '../types';

const callout = (kind: 'info' | 'tip' | 'important' | 'warning' | 'highlight', label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}:</strong> ${body}</p></div></div>`;

export const takingCoursesTopic: HelpTopic = {
  key: 'tcTopic',
  title: 'Taking courses',
  aliases: ['Taking courses'],
  icon: '📚',
  photo: '1513258496099-48168024aec0',
  space: 'help',
  owner: 'daniel',
  verify: '90d',
  editedDaysAgo: 12,
  tags: ['courses', 'video'],
  views: 312,
  blocks: [
    {
      type: 'text',
      html: `<p>Every Udemy Test Academy course is a mix of <strong>lessons</strong> (videos, notes, slides and downloads) and <strong>exercises</strong> (quizzes, written answers, file uploads and coding tasks). Some courses add live classes with a tutor. This section explains how each part works, how your work is graded and how to get help when you are stuck.</p>
<h2>In this section</h2>
<ul>
<li><strong>Watching</strong>: [[tcWatching|Watching lessons]], [[tcSpeed|playback speed and captions]] and [[tcDataUsage|video quality and data usage]].</li>
<li><strong>Exercises</strong>: [[tcExercise|Submit an exercise]], [[tcRetake|retake a quiz]] and [[tcGrading|how grading works]].</li>
<li><strong>Staying on track</strong>: [[tcProgress|Track your progress]].</li>
<li><strong>Getting help</strong>: [[tcDiscussions|Ask questions in discussions]] and [[tcLiveClass|join a live class]].</li>
</ul>`
    },
    {
      type: 'chart',
      title: 'Where learners spend their study time (all courses, last 90 days)',
      chart: 'donut',
      points: [
        ['Video lessons', 46],
        ['Exercises and quizzes', 28],
        ['Reading notes and slides', 14],
        ['Live classes', 7],
        ['Community discussions', 5]
      ]
    },
    {
      type: 'text',
      html: `${callout('highlight', 'Most asked', 'To earn a certificate you need to complete every required lesson and exercise and score 70% or more on graded exercises. [[tcGrading|How grading works]] explains the details, and [[certEarn|Earn a certificate]] covers the rest.')}
<p>Daniel Osei, our Lead Tutor for engineering courses, reviews this section every quarter. Spot something out of date? Tell us at <a href="mailto:support@udemytest.dev">support@udemytest.dev</a>.</p>`
    }
  ],
  articles: [
    {
      key: 'tcWatching',
      title: 'Watching lessons',
      aliases: ['Watching lessons', 'Watching video lessons'],
      icon: '▶️',
      photo: '1611162617474-5b21e879e113',
      owner: 'daniel',
      verify: '30d',
      editedDaysAgo: 8,
      tags: ['courses', 'video'],
      feedback: [142, 8],
      views: 356,
      blocks: [
        {
          type: 'text',
          html: `<p>Lessons are where you learn the material. A lesson can contain videos, written notes, slides, code samples and files to download, often all on one page. Open a course from your Dashboard or <strong>My Learning</strong> and select a lesson in the outline on the left.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'lesson-video',
          alt: 'A lesson in React for Beginners with the video player at the top, lesson notes below and the course outline in the sidebar'
        },
        {
          type: 'text',
          html: `<h2>What a lesson can contain</h2>
<p>Lessons are built from blocks, so one page might open with a video, continue with notes and a code sample, and end with a downloadable cheat sheet or a short check-in question. This two-minute video shows the kinds of blocks you will meet. Scroll to the end of every lesson: resources are often at the bottom.</p>`
        },
        {
          type: 'video',
          youtubeId: '9hpGCqzypLk'
        },
        {
          type: 'text',
          html: `<h2>Moving through a course</h2>
<ul>
<li>Use <strong>Next</strong> and <strong>Prev</strong> at the bottom of the page, or select any lesson in the outline.</li>
<li>On a computer, press the Left and Right arrow keys to move to the previous or next item. They do not work while you are typing in a field.</li>
<li>On a phone, tap the bar at the bottom of the lesson to open a compact outline.</li>
</ul>
<h2>Finishing a lesson</h2>
<p>How a lesson counts as complete depends on how the tutor set it up. You will see one of these:</p>
<table><tbody>
<tr><th>What you see</th><th>How it completes</th></tr>
<tr><td>A <strong>Mark as</strong> control with <em>Complete</em></td><td>Select it when you have finished the lesson. You can switch it back to <em>Incomplete</em> later.</td></tr>
<tr><td>"This lesson completes when you watch enough of the video"</td><td>It completes automatically once you have watched the required share of the video, shown as "Watched 85% of the video content".</td></tr>
<tr><td>No completion control</td><td>The lesson is optional and does not block your progress.</td></tr>
</tbody></table>
${callout('info', 'Why can I not skip ahead?', 'Some lessons in certificate courses require you to watch the video. If you try to jump forward you will see "You cannot skip ahead on this video". You can always rewind and rewatch.')}
<h2>Locked lessons</h2>
<p>A lock icon in the outline means you cannot open that item yet. Hover the lock to see why:</p>
<ul>
<li><strong>Complete previous content first</strong>: the course runs in order. Finish the item named on the page, then come back.</li>
<li><strong>Not released yet</strong>: the tutor releases this lesson later, usually weekly in cohort courses.</li>
<li><strong>Complete the previous course first</strong>: the course is part of a learning path that opens courses in order.</li>
</ul>
<h2>Take notes as you go</h2>
<p>Notes you write while studying are collected in <strong>My Notes</strong> in the sidebar, so you can review them before an exercise. Where a video has a transcript, select <strong>Show transcript</strong> to read along or search for a term you heard.</p>
<h2>Frequently asked questions</h2>
<h3>The video will not play.</h3>
<p>Reload the page first. If you see "Your session expired. Please sign in again to watch this video.", sign in again. For anything else, follow [[tsVideo|Video won't play]].</p>
<h3>I marked a lesson complete by mistake.</h3>
<p>Open the lesson and switch <strong>Mark as</strong> back to <em>Incomplete</em>.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with the course and lesson name.</p>`
        }
      ]
    },
    {
      key: 'tcSpeed',
      title: 'Change playback speed and captions',
      aliases: ['Change playback speed and captions'],
      icon: '⏩',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 33,
      tags: ['video', 'courses'],
      feedback: [88, 5],
      views: 204,
      blocks: [
        {
          type: 'text',
          html: `<p>You can speed lessons up to review material you already know, slow them down for a tricky part of a coding demo, and turn on captions to read along. All of this is done from the video player's controls, which appear when you move your mouse over the video or tap it.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the settings menu',
              body: 'Select the gear icon in the bottom-right of the player, next to the full-screen button.'
            },
            {
              heading: 'Choose Speed',
              body: 'Select Speed and pick a value. Options run from 0.5× to 2×, with Normal in the middle. The new speed applies straight away and the pitch of the voice is preserved.'
            },
            {
              heading: 'Turn on captions',
              body: 'Select the CC button in the player to show captions. If a lesson has captions in more than one language, choose the language from Captions in the gear menu.'
            },
            {
              heading: 'Read the full transcript',
              body: 'Below the lesson, select Show transcript to open the whole transcript in a side panel. It is handy for searching for a term you heard or reviewing a lesson without replaying it.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'lesson-video',
          alt: 'The lesson video player with its control bar showing play, progress, volume, captions, the gear settings menu and full screen'
        },
        {
          type: 'text',
          html: `<h2>Which speed should I use?</h2>
<p>Our tutors suggest these as a starting point:</p>
<table><tbody>
<tr><th>Content</th><th>Suggested speed</th></tr>
<tr><td>Introductions and recaps</td><td>1.5× to 2×</td></tr>
<tr><td>Concept explanations (Product Management Foundations)</td><td>1.25×</td></tr>
<tr><td>Live coding demos (React, Python)</td><td>Normal, pausing to type along</td></tr>
<tr><td>Learning in a second language</td><td>0.75× with captions on</td></tr>
</tbody></table>
<h2>Keyboard shortcuts</h2>
<p>Select the video once so the player has focus, then use:</p>
<ul>
<li><code>Space</code> or <code>K</code> to play and pause</li>
<li><code>M</code> to mute</li>
<li><code>F</code> to go full screen</li>
<li><code>C</code> to turn captions on and off</li>
</ul>
${callout('tip', 'Tip', 'Picture-in-picture, the small-window button in the player, keeps the video visible while you code in another window. It is ideal for React for Beginners exercises.')}
<h2>Frequently asked questions</h2>
<h3>There is no CC button on a video.</h3>
<p>Captions are generated from the lesson transcript. If a video has none yet, the transcript may still be processing; check again later or let us know and we will add them.</p>
<h3>A video looks like YouTube and has different controls.</h3>
<p>A few lessons embed videos from YouTube. Use YouTube's own gear icon, then Playback speed and Subtitles/CC.</p>
<h3>My speed resets on every lesson.</h3>
<p>Speed is set per video. Choose it again when you open a new lesson.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]].</p>`
        }
      ]
    },
    {
      key: 'tcDataUsage',
      title: 'Video quality and data usage',
      aliases: ['Video quality and data usage'],
      icon: '📶',
      photo: '1554774853-719586f82d77',
      owner: 'daniel',
      verify: 'expired',
      editedDaysAgo: 128,
      tags: ['video', 'mobile'],
      feedback: [53, 6],
      views: 131,
      blocks: [
        {
          type: 'text',
          html: `<p>Video lessons are uploaded once and streamed to you at several quality levels. The player measures your connection while you watch and switches between levels automatically, so a video keeps playing on a train or a busy café network instead of stopping to buffer. On a fast connection you get sharp, high-definition video; on a slow one it drops to a lower level until the connection recovers.</p>
<h2>How much data does a lesson use?</h2>
<p>Most of our lessons are 6 to 15 minutes long. The table and chart show approximate data per hour of video at each quality level. Actual use varies with how much is happening on screen: slide-based lessons use less, fast-moving coding demos use more.</p>
<table><tbody>
<tr><th>Quality</th><th>Approx. data per hour</th><th>A 10-minute lesson</th></tr>
<tr><td>360p</td><td>0.3 GB</td><td>50 MB</td></tr>
<tr><td>480p</td><td>0.6 GB</td><td>100 MB</td></tr>
<tr><td>720p (HD)</td><td>1.2 GB</td><td>200 MB</td></tr>
<tr><td>1080p (Full HD)</td><td>2.5 GB</td><td>420 MB</td></tr>
</tbody></table>`
        },
        {
          type: 'chart',
          title: 'Approximate data per hour of video (GB)',
          chart: 'bar',
          points: [
            ['360p', 0.3],
            ['480p', 0.6],
            ['720p (HD)', 1.2],
            ['1080p (Full HD)', 2.5]
          ]
        },
        {
          type: 'text',
          html: `<h2>Saving mobile data</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Watch video-heavy lessons on Wi-Fi and use mobile data for quizzes and reading.</p></li>
<li data-type="taskItem" data-checked="false"><p>Use <strong>Show transcript</strong> to read a lesson instead of watching it when you only need a reminder.</p></li>
<li data-type="taskItem" data-checked="false"><p>Download PDFs and slide decks once on Wi-Fi; they open offline afterwards.</p></li>
<li data-type="taskItem" data-checked="false"><p>Watch at a higher playback speed for recaps: a 10-minute lesson at 1.5× streams for under 7 minutes. See [[tcSpeed|Change playback speed and captions]].</p></li>
</ul>
${callout('info', 'Lessons that embed YouTube', "A few lessons play videos from YouTube. Those follow YouTube's own quality setting: select the gear icon, then Quality, to choose a fixed level such as 480p.")}
<h2>Why does the video look blurry at first?</h2>
<p>The player starts at a modest level so the video begins quickly, then steps up within a few seconds once it has measured your connection. If a video stays blurry on a fast connection, close other tabs that are streaming or downloading, and see [[tsVideo|Video won't play]] for further checks.</p>
<h2>Frequently asked questions</h2>
<h3>Can I download videos to watch offline?</h3>
<p>No. Videos stream only, to protect our tutors' work. Lesson notes and attached files can be downloaded.</p>
<h3>Can I choose a fixed quality for uploaded videos?</h3>
<p>Not at the moment. Uploaded videos always adapt to your connection, which gives the fewest interruptions on changing networks.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with your device, browser and the lesson you were watching.</p>`
        }
      ]
    },
    {
      key: 'tcExercise',
      title: 'Submit an exercise',
      aliases: ['Submit an exercise', 'Exercises and quizzes'],
      icon: '📝',
      photo: '1434030216411-0b793f4b4173',
      owner: 'daniel',
      verify: '30d',
      editedDaysAgo: 15,
      tags: ['courses'],
      feedback: [119, 9],
      views: 301,
      blocks: [
        {
          type: 'text',
          html: `<p>Exercises are how you practise and how we check what you have learned. They sit in the course outline alongside lessons. An exercise can mix several question types:</p>
<ul>
<li><strong>Single or multiple choice</strong>, marked automatically the moment you submit.</li>
<li><strong>Short and long text answers</strong>, such as explaining a product trade-off in Product Management Foundations.</li>
<li><strong>File uploads</strong>, such as a Jupyter notebook in Data Analysis with Python or a support macro in Customer Support Academy.</li>
<li><strong>Coding tasks</strong>, where you paste a link to your code or upload your project files.</li>
</ul>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the exercise',
              body: 'Select it in the course outline, or open Exercise in the sidebar to see every exercise across your courses by status: Not Submitted, In Progress, Submitted or Graded.'
            },
            {
              heading: 'Read the instructions and due date',
              body: 'The top of the exercise explains what is expected and, in cohort courses, when it is due. Overdue exercises are flagged on your Dashboard under Upcoming Exercises.'
            },
            {
              heading: 'Answer each question',
              body: 'Work through the questions. Your answers are saved as a draft in this browser as you go, so you can leave and come back. Do not rely on the draft if you switch devices or clear your browser data.'
            },
            {
              heading: 'Review and select Finish',
              body: 'Check your answers, then select Finish. If a required answer is missing or invalid, the form highlights it; complete it and select Finish again.'
            },
            {
              heading: 'Check the status',
              body: 'The exercise now shows Submitted. Multiple-choice questions show a result straight away. Written answers and uploads wait for a tutor and show Graded once marked, usually within 3 business days.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'exercise',
          alt: 'An exercise in Data Analysis with Python with multiple-choice questions, a file upload question and the Finish button'
        },
        {
          type: 'text',
          html: `${callout('warning', 'Before you select Finish', 'Most graded exercises in our certificate courses accept one submission. Read [[tcRetake|Retake a quiz]] to see which exercises allow another attempt.')}
<h2>File upload tips</h2>
<ul>
<li>Name files clearly, for example <code>week3-sales-analysis.ipynb</code>.</li>
<li>Export documents as PDF so tutors see the same layout you do.</li>
<li>For code projects, a public GitHub or CodeSandbox link is often easier for tutors to review than a zip file.</li>
</ul>
<h2>Frequently asked questions</h2>
<h3>Submission failed or the page froze.</h3>
<p>Stay on the page, check your connection and select <strong>Finish</strong> once more. Then open the <strong>Exercise</strong> page in the sidebar and confirm the status says Submitted. Do not assume it went through until you see that.</p>
<h3>I submitted, but the next lesson is still locked.</h3>
<p>Some exercises need a passing grade, not just a submission, before the course continues. If a tutor still has to mark it, the next item unlocks after grading. See [[tcGrading|How grading works]].</p>
<h3>Where do I see my marks and feedback?</h3>
<p>Open the exercise again once it shows Graded. You will see your score, per-question results and comments from your tutor.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with the course and exercise name.</p>`
        }
      ]
    },
    {
      key: 'tcRetake',
      title: 'Retake a quiz',
      aliases: ['Retake a quiz'],
      icon: '🔁',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 64,
      tags: ['courses', 'certificates'],
      views: 172,
      blocks: [
        {
          type: 'text',
          html: `<p>Whether you can take a quiz again is set per exercise by the course tutor. Practice quizzes are built for repetition; final assessments in certificate courses are designed to be taken once.</p>
<table><tbody>
<tr><th>Exercise type</th><th>Attempts</th><th>Counts towards certificate</th></tr>
<tr><td>Lesson check-ins (practice)</td><td>Unlimited</td><td>No</td></tr>
<tr><td>Weekly quizzes</td><td>Unlimited, best attempt counts</td><td>Yes, 70% to pass</td></tr>
<tr><td>Projects and written assignments</td><td>One, with tutor feedback</td><td>Yes, 70% to pass</td></tr>
<tr><td>Final assessment</td><td>One</td><td>Yes, 70% to pass</td></tr>
</tbody></table>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open your result',
              body: 'Open the exercise from the course outline or from Exercise in the sidebar. Your score and per-question results appear on the results screen.'
            },
            {
              heading: 'Review what you missed',
              body: 'Go through each incorrect answer and the lesson it relates to before trying again. Retaking straight away rarely improves the score.'
            },
            {
              heading: 'Start another attempt',
              body: 'If the exercise allows multiple attempts, start a new attempt from the results screen and submit it with Finish as before.'
            },
            {
              heading: 'Compare your attempts',
              body: 'Use the Your attempts menu on the results screen to switch between earlier attempts, shown as "Attempt 2 - 8/10".'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'exercise-result',
          alt: 'An exercise results screen showing the score, correct and incorrect answers and the Your attempts menu'
        },
        {
          type: 'text',
          html: `${callout('important', 'Failed a one-attempt exercise?', 'You are not stuck. With a single attempt, a tutor has to reopen the exercise before you can continue. Email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> with the course and exercise name, and Daniel Osei\'s team will review it within 2 business days.')}
<h2>Frequently asked questions</h2>
<h3>Is there a waiting time between attempts?</h3>
<p>No. You can start a new attempt as soon as the previous one is submitted, but we recommend reviewing the related lesson first. Learners who wait a day and revisit the material score on average 12 points higher on their second attempt.</p>
<h3>Which attempt counts?</h3>
<p>For weekly quizzes that allow several attempts, the best attempt counts towards completion and your certificate.</p>
<h3>Can I practise again after finishing a course?</h3>
<p>Yes. While you stay enrolled, you can reopen lessons and practice check-ins at any time to refresh your memory, and your certificate is not affected.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]].</p>`
        }
      ]
    },
    {
      key: 'tcGrading',
      title: 'How grading works',
      aliases: ['How grading works'],
      icon: '🎯',
      photo: '1460925895917-afdab827c52f',
      owner: 'daniel',
      verify: '90d',
      editedDaysAgo: 22,
      tags: ['courses', 'certificates', 'policy'],
      feedback: [104, 12],
      views: 263,
      blocks: [
        {
          type: 'text',
          html: `<p>Grading at Udemy Test Academy has one purpose: to show you, and anyone checking your certificate, that you can do what the course teaches. Here is how marks are given, how long they take and what you need to pass.</p>
<h2>The pass mark</h2>
<p>Every graded exercise has a pass mark of <strong>70%</strong>. To earn a certificate you must complete every required lesson and exercise and score at least 70% on each graded exercise. Items without the red <code>*</code> on the course <strong>Content</strong> page are optional and never count against you.</p>
<h2>Completion rules</h2>
<p>Each exercise follows one of three rules, set by the tutor:</p>
<ul>
<li><strong>Submitted</strong>: any submission counts as complete. Used for reflections and practice.</li>
<li><strong>Passed</strong>: you must reach the 70% pass mark before the exercise counts as complete.</li>
<li><strong>None</strong>: the exercise is optional and does not affect progress or certificates.</li>
</ul>`
        },
        {
          type: 'text',
          html: `<h2>How work is marked</h2>
<table><tbody>
<tr><th>Work</th><th>Marked by</th><th>Typical share of course points</th><th>Turnaround</th></tr>
<tr><td>Weekly quizzes</td><td>Automatically</td><td>30%</td><td>Instant</td></tr>
<tr><td>Coding and data exercises</td><td>Tutor</td><td>40%</td><td>Within 3 business days</td></tr>
<tr><td>Final project</td><td>Tutor, second marker for borderline scores</td><td>30%</td><td>Within 5 business days</td></tr>
</tbody></table>
<p>The chart shows how points are split in Data Analysis with Python. Other courses differ slightly; each course lists its graded exercises and points on its Content page.</p>`
        },
        {
          type: 'chart',
          title: 'Where points come from in Data Analysis with Python',
          chart: 'donut',
          points: [
            ['Weekly quizzes', 30],
            ['Coding and data exercises', 40],
            ['Final project', 30]
          ]
        },
        {
          type: 'text',
          html: `${callout('info', 'Waiting on a tutor', 'An exercise with the Passed rule only counts once it is graded. If a tutor has not marked it yet, the next item may stay locked and your certificate will not appear. That is expected; it is not an error.')}
<h2>From grades to your certificate</h2>
<p>Once your last required item is complete and every graded exercise is at 70% or above, your certificate is issued automatically, with a unique verification link employers can open. In this video, watch the part where the course reaches 100% and the certificate becomes available to download.</p>`
        },
        {
          type: 'video',
          youtubeId: '26SAFU4LLog'
        },
        {
          type: 'text',
          html: `<h2>Reading your feedback</h2>
<p>When a submission is graded you get a <em>Submission graded</em> email (unless you turned it off in <strong>Settings → Notifications</strong>). Open the exercise to see your score, per-question results and your tutor's comments. Tutors on engineering courses aim to leave at least one specific suggestion on every project, even when you pass.</p>
<h2>Questioning a mark</h2>
<p>If you think a mark is wrong, email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> within 14 days of grading with the course, exercise and the part you would like reviewed. A different tutor re-marks it within 5 business days, and the higher mark stands. Please do not post private feedback in Community.</p>
<h2>Frequently asked questions</h2>
<h3>Is 69.5% rounded up?</h3>
<p>No. Scores are compared to 70% exactly as shown.</p>
<h3>I passed everything but have no certificate.</h3>
<p>Check that no required item is unfinished or still waiting to be graded, then see [[certEarn|Earn a certificate]].</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]].</p>`
        }
      ]
    },
    {
      key: 'tcProgress',
      title: 'Track your progress',
      aliases: ['Track your progress'],
      icon: '📈',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 46,
      tags: ['courses', 'certificates'],
      feedback: [61, 3],
      views: 189,
      blocks: [
        {
          type: 'text',
          html: `<p>You can check how far along you are at three levels: across all your learning on the Dashboard, per course on its Content page, and per lesson in the course outline.</p>
<h2>On your Dashboard</h2>
<p><strong>Your Progress</strong> summarises your unfinished courses, for example "You're 64% through your learning - every step counts." Next to it, <strong>Streak</strong> counts your days active and <strong>Upcoming Exercises</strong> lists what is due. Each course card shows a progress bar and how many lessons are done, such as "7 of 12 lessons done".</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'course-progress',
          alt: 'A course Content page showing the progress summary, required items marked with a red asterisk and completed items ticked'
        },
        {
          type: 'text',
          html: `<h2>Inside a course</h2>
<p>Open a course and select <strong>Content</strong>. The line above the list shows how many required items you have finished, for example <em>"3 of 5 required done"</em>. Required items have a red <code>*</code> after their title. Optional items have none on this page, and in the course sidebar they show a small grey dot; hover it to see <strong>Optional</strong>.</p>
<p>Only required items count towards your course progress and certificate. Optional deep dives, like the bonus "Hooks under the hood" lesson in React for Beginners, are there for curiosity.</p>
<h2>In My Learning</h2>
<p>Use <strong>Filter</strong> in My Learning to sort by <strong>Progress</strong> or limit the list to <strong>Not started</strong> or <strong>In progress</strong>. When you finish a course it moves to <strong>Certificates</strong>.</p>`
        },
        {
          type: 'chart',
          title: 'Learners who finish React for Beginners, by weekly study time',
          chart: 'line',
          points: [
            ['Under 1 hour/week', 18],
            ['1–2 hours/week', 41],
            ['2–3 hours/week', 63],
            ['3–5 hours/week', 79],
            ['5+ hours/week', 86]
          ]
        },
        {
          type: 'text',
          html: `<p>Finish rates climb steeply up to about three hours a week. Two or three short sessions beat one long one: learners who studied on three or more days a week were twice as likely to finish as those who studied once.</p>
${callout('tip', 'Tip', "Pick two fixed slots a week, put them in your calendar and protect your streak. Maya Chen's team sees the biggest jump in completion from learners who do exactly this.")}
<h2>Frequently asked questions</h2>
<h3>My progress did not update after a lesson.</h3>
<p>Check that the lesson is marked <em>Complete</em>, or that you watched enough of the video if it completes by watching. Then refresh the course. Exercises count once submitted, or once graded if they need a passing mark.</p>
<h3>Progress went down after the course was updated.</h3>
<p>When a tutor adds a new required lesson, your percentage is recalculated. Completed items stay completed.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with the course name and a screenshot of the Content page.</p>`
        }
      ]
    },
    {
      key: 'tcDiscussions',
      title: 'Ask questions in discussions',
      aliases: ['Ask questions in discussions'],
      icon: '💬',
      photo: '1543269865-cbf427effbad',
      owner: 'daniel',
      verify: '180d',
      editedDaysAgo: 71,
      tags: ['courses', 'support'],
      views: 142,
      blocks: [
        {
          type: 'text',
          html: `<p>Stuck on a concept or an exercise? There are three places to ask, and picking the right one gets you a faster answer.</p>
<table><tbody>
<tr><th>Where</th><th>Best for</th><th>Who answers</th></tr>
<tr><td><strong>Community</strong></td><td>Questions about course material that others may share</td><td>Tutors and fellow learners, usually within a day</td></tr>
<tr><td><strong>Lesson comments</strong></td><td>A quick question about one specific lesson</td><td>The course tutor</td></tr>
<tr><td><strong>News Feed</strong> in a course</td><td>Replying to announcements from your tutor</td><td>The course team</td></tr>
<tr><td><strong>Support</strong> (email or chat)</td><td>Account, billing or anything private</td><td>Learner Success, first reply within 4 business hours</td></tr>
</tbody></table>`
        },
        {
          type: 'text',
          html: `<h2>Ask a question in Community</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open Community',
              body: 'Select Community in the sidebar. Search first: someone may already have asked the same thing.'
            },
            {
              heading: 'Select Ask Community',
              body: 'Write a short, specific title, such as "useEffect runs twice in development: is that expected?"'
            },
            {
              heading: 'Describe the problem',
              body: "Say what you tried, what you expected and what happened instead. Paste the relevant code or error message. Leave out passwords, personal details and anyone else's marks."
            },
            {
              heading: 'Pick the course and Publish',
              body: 'Choose the course the question is about from the dropdown so the right tutor sees it, then select Publish. You can edit your question later with the Edit button on its page.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'community',
          alt: 'Community showing a list of questions with course labels, answer counts and the Ask Community button'
        },
        {
          type: 'text',
          html: `${callout('info', 'Answers cannot be edited', 'You can edit your own questions, but answers and comments cannot be edited after posting. To fix a mistake, delete your answer with the trash icon and post a corrected one.')}
<h2>Community guidelines</h2>
<ul>
<li>Be kind. Everyone was a beginner once.</li>
<li>Help others with hints and explanations rather than posting full exercise solutions.</li>
<li>Keep billing, refund and account questions out of Community; email us instead.</li>
<li>Admins remove posts that break these rules, without editing them.</li>
</ul>
<p>Daniel Osei and the engineering tutors check Community every weekday morning and afternoon (UTC). The most helpful learner answers each month are highlighted in the course News Feed.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]].</p>`
        }
      ]
    },
    {
      key: 'tcLiveClass',
      title: 'Join a live class',
      icon: '🎥',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 3,
      tags: ['courses', 'video'],
      views: 97,
      blocks: [
        {
          type: 'text',
          html: `<p>Cohort courses, such as the six-week Customer Support Academy and the Product Management Foundations cohort, include live classes with a tutor. Sessions run on Zoom or Google Meet and usually last 60 minutes. You never need to hunt for the link: the academy sends it to you and puts it on the lesson.</p>
<h2>What you get automatically</h2>
<ul>
<li><strong>A calendar invite when you enroll.</strong> Your welcome email includes a calendar file (<code>.ics</code>) for the next session.</li>
<li><strong>Two reminders</strong>, about 24 hours and about 1 hour before each session, each with the join link.</li>
<li><strong>Live Sessions on your Dashboard</strong>, listing what is coming up.</li>
<li><strong>A Live Session card on the lesson.</strong> In the course outline, live lessons have a red live icon.</li>
</ul>`
        },
        {
          type: 'photo',
          photo: '1588196749597-9ff075ee6b5b',
          alt: 'A laptop showing a video call with a grid of participants, next to a cup of coffee'
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Before the session',
              body: "Open the session's lesson. The Live Session card shows the date, time and video tool, with a Starts in countdown. Use Add to calendar or Copy link if you need them."
            },
            {
              heading: 'Join',
              body: 'When the session begins, the card shows Live now with a Join now button. Select it to open the meeting. Join a few minutes early to test your microphone and camera.'
            },
            {
              heading: 'After the session',
              body: 'The card shows Session ended. When the tutor shares the recording, a Watch button appears on the same card, usually within 24 hours.'
            }
          ]
        },
        {
          type: 'video',
          youtubeId: 'EU9J2TeLoVY'
        },
        {
          type: 'text',
          html: `<p>In this short changelog video, watch the last part to see how a session recording appears on the lesson after a live class has ended.</p>
${callout('warning', 'Card says Session ended but the class is still running?', 'The card switches after the scheduled length, normally one hour. If the class overruns, use the join link in your reminder email or calendar invite to get back in.')}
<h2>Frequently asked questions</h2>
<h3>The time of a session changed.</h3>
<p>You get an email and an updated calendar invite that replaces the existing event, so you will not end up with duplicates.</p>
<h3>I cannot open the lesson with the live session.</h3>
<p>The course may run in order. Finish the earlier lessons and exercises first. If the lesson says Not released yet, the tutor releases it closer to the date.</p>
<h3>Can I get a refund if I miss the first session?</h3>
<p>Cohort courses can be refunded until the first live session starts. After that, recordings let you catch up. See [[billRefunds|Refunds]].</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with the course name and session date.</p>`
        }
      ]
    }
  ]
};
