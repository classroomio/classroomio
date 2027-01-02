import type { HelpTopic } from '../types';

type CalloutKind = 'info' | 'tip' | 'important' | 'warning' | 'highlight';

const callout = (kind: CalloutKind, label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}</strong> ${body}</p></div></div>`;

export const studentHandbookTopic: HelpTopic = {
  key: 'stuTopic',
  title: 'Student handbook essentials',
  space: 'members',
  icon: '🎓',
  photo: '1523240795612-9a054b0db644',
  owner: 'admin',
  verify: '90d',
  editedDaysAgo: 18,
  tags: ['policy', 'courses'],
  views: 175,
  blocks: [
    {
      type: 'text',
      html: `<p>Welcome to Udemy Test Academy. This handbook sets out what you can expect from us and what we ask of you while you study. It applies to every enrolled student, whether you bought a single course, learn on Pro, or study on a seat from your employer. It is short on purpose: read it once at the start of your first course and come back when a question comes up.</p>
<h2>In this section</h2>
<ul>
<li>[[stuConduct|Code of conduct]]: how we treat each other in Community, live sessions and cohort feeds.</li>
<li>[[stuAssignments|Submitting assignments]]: how to submit exercises, what each status means, and what to do if something goes wrong.</li>
<li>[[stuGrading|Grading policy]]: how marks are weighted, the 70% certificate threshold and how to ask for a regrade.</li>
<li>[[stuOfficeHours|Office hours schedule]]: when tutors are live and how to join.</li>
<li>[[stuIntegrity|Academic integrity and AI use]]: what counts as your own work and how to use AI tools honestly.</li>
<li>[[stuExtensions|Extensions and deferrals]]: what to do when life gets in the way of a deadline.</li>
</ul>
${callout('highlight', 'Most asked:', 'You need to complete every required lesson and exercise and score <strong>70% or more</strong> on graded exercises to earn a certificate. The full rules are in [[stuGrading|Grading policy]] and [[certEarn|How to earn a certificate]].')}
<p>This short welcome video gives a tour of the platform your courses run on, including where lessons, exercises and your progress live.</p>`
    },
    { type: 'video', youtubeId: 'KrnMm5CRBK4' },
    {
      type: 'text',
      html: '<p>Elon Gates, our academy admin, reviews this handbook every term. Questions about any policy here go to <a href="mailto:support@udemytest.dev">support@udemytest.dev</a>, or see [[tsContact|Contact support]].</p>'
    }
  ],
  articles: [
    {
      key: 'stuConduct',
      title: 'Code of conduct',
      aliases: ['Code of conduct'],
      icon: '🤝',
      photo: '1529156069898-49953e39b3ac',
      owner: 'maya',
      verify: '180d',
      editedDaysAgo: 72,
      tags: ['policy'],
      feedback: [44, 2],
      views: 150,
      blocks: [
        {
          type: 'text',
          html: `<p>Udemy Test Academy brings together career changers, working engineers, support teams and first-time founders from more than 60 countries. People learn best when they feel safe asking a question that might sound basic. This code applies everywhere you interact with other people here: <strong>Community</strong>, cohort news feeds, live sessions, comments on lessons and any email with our staff.</p>
<h2>What we expect</h2>
<ul>
<li><strong>Be kind and assume good intent.</strong> Correct the idea, not the person. “That approach mutates state; here's why that bites in React” helps. “Obviously wrong” does not.</li>
<li><strong>Keep it on topic.</strong> Community is for course questions and learning. Job ads, crypto tips and self-promotion are removed.</li>
<li><strong>Respect privacy.</strong> Do not share other students' names, work, scores or contact details, and do not record live sessions yourself. Tutors share recordings when they are available.</li>
<li><strong>Share help, not answers.</strong> Explain how you solved a graded exercise; do not post the solution. See [[stuIntegrity|Academic integrity and AI use]].</li>
<li><strong>Use names people choose.</strong> Address people by the name on their profile and respect their pronouns.</li>
</ul>
<h2>What is never acceptable</h2>
<p>Harassment, threats, hate speech, sexual content, doxxing, impersonating staff, and repeated unwanted contact, in public or in private messages. These lead straight to removal without a warning.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'community',
          alt: 'Community page listing course questions with answers, votes and course tags'
        },
        {
          type: 'text',
          html: `<h2>How we respond</h2>
<table><tbody><tr><th>Step</th><th>When</th><th>What happens</th></tr><tr><td>Reminder</td><td>A first, minor issue such as an off-topic post</td><td>A moderator edits or removes the post and sends you a private note</td></tr><tr><td>Formal warning</td><td>A repeat, or a more serious first issue</td><td>Written warning from Maya Chen, recorded on your account</td></tr><tr><td>Suspension</td><td>Continued issues after a warning</td><td>Community and live sessions paused for 14 days; lessons stay available</td></tr><tr><td>Removal</td><td>Serious harm, or repeated suspension</td><td>Removed from the academy, without a refund for courses in progress</td></tr></tbody></table>
${callout('important', 'See something, say something:', 'Email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> with “Conduct report” in the subject and a link or screenshot. Reports are read within 4 business hours, handled by Maya Chen\'s team, and kept confidential. You will never be identified to the person you report.')}
<h2>Frequently asked questions</h2>
<h3>Can I appeal a decision?</h3><p>Yes. Reply to the email that told you about it within 14 days. Someone who was not involved in the original decision reviews it.</p>
<h3>Does this apply to company cohorts?</h3><p>Yes. Your employer's own policies may apply as well, and serious issues in a company cohort are shared with your company admin.</p>`
        }
      ]
    },
    {
      key: 'stuAssignments',
      title: 'Submitting assignments',
      aliases: ['Submitting assignments'],
      icon: '📝',
      owner: 'daniel',
      verify: '30d',
      editedDaysAgo: 11,
      tags: ['courses'],
      feedback: [63, 7],
      views: 320,
      blocks: [
        {
          type: 'text',
          html: `<p>Assignments at Udemy Test Academy are <strong>exercises</strong> inside your course. They range from a five-question quiz at the end of a React section to a full data cleaning notebook in Data Analysis with Python, uploaded as a file. Some are marked automatically the moment you submit; others are graded by a tutor such as Daniel Osei within 3 business days.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the exercise',
              body: 'Open it from the course outline, or select Exercises in the sidebar to see every exercise across your courses grouped by status. If it is locked, finish the lesson or exercise named in the notice first.'
            },
            {
              heading: 'Read every question first',
              body: 'Skim the whole exercise before answering. Check the question types: choices, written answers or file uploads. File questions say which formats they accept.'
            },
            {
              heading: 'Answer and review',
              body: 'Work through each question. Your in-progress answers are saved as a draft in this browser only, so finish on the same device and avoid clearing browser data until you have submitted.'
            },
            {
              heading: 'Select Finish',
              body: 'If a required answer is missing or invalid, the form highlights it. Fix it and select Finish again.'
            },
            {
              heading: 'Check the status',
              body: 'Look for Submitted on the exercise. Automatically marked questions show a result straight away; tutor-graded ones move to Graded when the tutor finishes.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'exercise',
          alt: 'Exercise page with a multiple choice question, a written answer box and the Finish button'
        },
        {
          type: 'text',
          html: `<h2>What each status means</h2>
<table><tbody><tr><th>Status</th><th>Meaning</th><th>What to do</th></tr><tr><td>Not submitted</td><td>You have not started or have not finished</td><td>Open it and complete it</td></tr><tr><td>In progress</td><td>You have a draft in this browser</td><td>Finish on the same device</td></tr><tr><td>Submitted</td><td>We received your attempt; it may still need grading</td><td>Nothing; wait up to 3 business days for tutor-graded work</td></tr><tr><td>Graded</td><td>Your score and any feedback are ready</td><td>Read the feedback before your next attempt</td></tr></tbody></table>
${callout('warning', 'Submission failed?', 'Stay on the page, check your connection and select <strong>Finish</strong> once more. Do not refresh first, or you may lose answers that have not been saved. If it still fails, copy your written answers into a document and email us.')}
<h2>House rules for assignments</h2>
<ul>
<li>Submit your own work. Read [[stuIntegrity|Academic integrity and AI use]] before your first written assignment.</li>
<li>For file uploads, name the file with your name and the exercise, for example <code>amara-osei-week3-cleaning.ipynb</code>.</li>
<li>Cohort courses show due dates. Late work is accepted for up to 5 days with a 5% deduction per day; after that you need an extension. See [[stuExtensions|Extensions and deferrals]].</li>
<li>A second attempt is available only if the exercise allows it. Read your feedback before resubmitting.</li>
</ul>`
        },
        {
          type: 'screenshot',
          screenshot: 'exercise-result',
          alt: 'Graded exercise showing the score, per-question results and tutor feedback'
        },
        {
          type: 'text',
          html: '<p>If this didn\'t help, email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> with the course, exercise name and the time you tried to submit, or see [[tsContact|Contact support]].</p>'
        }
      ]
    },
    {
      key: 'stuGrading',
      title: 'Grading policy',
      aliases: ['Grading policy'],
      icon: '📊',
      photo: '1434030216411-0b793f4b4173',
      owner: 'daniel',
      verify: 'expired',
      editedDaysAgo: 133,
      tags: ['courses', 'certificates', 'policy'],
      feedback: [51, 9],
      views: 260,
      blocks: [
        {
          type: 'text',
          html: `<p>We grade to help you learn, not to rank you against other students. Every graded course has the same structure, so you always know where you stand. Your course grade is the weighted average of your graded exercises, and it decides whether you earn the course certificate.</p>
<h2>How a course grade is weighted</h2>
<p>Most of our courses, including React for Beginners and Data Analysis with Python, use this weighting. A course that differs says so in its first lesson.</p>`
        },
        {
          type: 'chart',
          title: 'Course grade weighting (%)',
          chart: 'donut',
          points: [
            ['Section quizzes', 30],
            ['Practical assignments', 40],
            ['Capstone project', 25],
            ['Live session participation', 5]
          ]
        },
        {
          type: 'text',
          html: `<p>Live session participation applies only to cohort courses. In self-paced courses its 5% moves to practical assignments.</p>
<h2>Grade bands</h2>
<table><tbody><tr><th>Band</th><th>Score</th><th>What it means</th></tr><tr><td>Distinction</td><td>90% and above</td><td>Certificate, marked “with distinction”</td></tr><tr><td>Merit</td><td>80% to 89%</td><td>Certificate</td></tr><tr><td>Pass</td><td>70% to 79%</td><td>Certificate</td></tr><tr><td>Not yet</td><td>Below 70%</td><td>No certificate yet; retake eligible exercises to raise your grade</td></tr></tbody></table>
${callout('important', 'Certificate rule:', 'You earn the certificate when you complete <strong>every required lesson and exercise</strong> and your graded exercises reach <strong>70% or more</strong>. Each certificate has a unique verification link. See [[certEarn|How to earn a certificate]].')}
<h2>Where to see your marks</h2>
<p>Select <strong>Exercises</strong> in the sidebar and open any exercise marked <strong>Graded</strong> to see your score, per-question results and the tutor's feedback. Your overall progress is on the course page.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'exercise-result',
          alt: 'Graded exercise result with score, per-question marks and tutor comments'
        },
        {
          type: 'text',
          html: `<h2>Regrade requests</h2>
<p>If you think a mark is wrong, ask within <strong>7 days</strong> of it being released. Email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> with the course, the exercise name and which answer you think was marked incorrectly, and why. A different tutor reviews it within 5 business days. A regrade can raise or lower the mark, and the second decision is final. For how tutors mark, see [[tcGrading|How tutors grade exercises]].</p>
<h2>Frequently asked questions</h2>
<h3>Does a late penalty count toward the 70%?</h3><p>Yes. Late deductions are applied to the exercise score, so they can affect your certificate.</p>
<h3>Can I retake a quiz to improve my grade?</h3><p>If the exercise allows another attempt, your highest score counts. Capstone projects allow one resubmission after feedback.</p>`
        }
      ]
    },
    {
      key: 'stuOfficeHours',
      title: 'Office hours schedule',
      aliases: ['Office hours schedule'],
      icon: '🕐',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 5,
      tags: ['courses', 'support'],
      feedback: [33, 1],
      views: 210,
      blocks: [
        {
          type: 'text',
          html: `<p>Office hours are open video sessions where you can ask a tutor anything about your course: a bug you cannot find, a concept that has not clicked, or feedback on a draft before you submit it. They are free for every enrolled student and you do not need to book. All times are in <strong>UTC</strong>; your calendar invite converts them to your time zone.</p>
<h2>Timetable (January to March 2027)</h2>
<table><tbody><tr><th>Day</th><th>Time (UTC)</th><th>Course area</th><th>Tutor</th></tr><tr><td>Monday</td><td>09:00 to 10:00</td><td>React for Beginners</td><td>Daniel Osei</td></tr><tr><td>Monday</td><td>16:00 to 17:00</td><td>Data Analysis with Python</td><td>Daniel Osei</td></tr><tr><td>Tuesday</td><td>13:00 to 14:00</td><td>Customer Support Academy</td><td>Maya Chen</td></tr><tr><td>Wednesday</td><td>18:00 to 19:00</td><td>React for Beginners (evening)</td><td>Daniel Osei</td></tr><tr><td>Thursday</td><td>12:00 to 13:00</td><td>Product Management Foundations</td><td>Guest tutor rota</td></tr><tr><td>Friday</td><td>10:00 to 11:00</td><td>Open session: any course, careers, study skills</td><td>Maya Chen</td></tr></tbody></table>
<p>No office hours run on UK bank holidays or between 24 December and 1 January.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the Office hours lesson',
              body: 'Each course has an Office hours lesson in its first section. Open it from the course outline.'
            },
            {
              heading: 'Add it to your calendar',
              body: 'The Live Session card shows the next session with a Starts in countdown. Select Add to calendar to get the invite, or Copy link to save the join link.'
            },
            {
              heading: 'Join',
              body: 'When the session starts the card shows Live now. Select Join now. Arrive with your question written down and, for code, a link to the relevant file or a screenshot of the error.'
            },
            {
              heading: 'Catch up later',
              body: 'If you miss a session, the card shows Session ended and, once the tutor has added it, Watch recording.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'lesson-view',
          alt: 'Office hours lesson with a Live Session card showing the next session time and Add to calendar'
        },
        {
          type: 'text',
          html: `<h2>When it gets busy</h2>
<p>Sessions in the week before a cohort deadline are the busiest. Average attendance last term:</p>`
        },
        {
          type: 'chart',
          title: 'Average students per office hours session, autumn 2026',
          chart: 'bar',
          points: [
            ['Mon React', 14],
            ['Mon Python', 19],
            ['Tue Support', 9],
            ['Wed React (evening)', 23],
            ['Thu Product', 11],
            ['Fri Open', 16]
          ]
        },
        {
          type: 'text',
          html: `${callout('tip', 'Tip:', 'Cannot make any of these times? Post your question in <strong>Community</strong> with the course tag. Tutors answer there within one business day, and your question often helps someone else.')}
<p>Office hours are not the place to discuss your grade; use a regrade request as described in [[stuGrading|Grading policy]]. Recorded sessions follow the [[stuConduct|Code of conduct]].</p>`
        }
      ]
    },
    {
      key: 'stuIntegrity',
      title: 'Academic integrity and AI use',
      icon: '⚖️',
      owner: 'daniel',
      verify: '90d',
      editedDaysAgo: 27,
      tags: ['policy', 'courses'],
      feedback: [48, 6],
      views: 240,
      blocks: [
        {
          type: 'text',
          html: `<p>A certificate from Udemy Test Academy tells an employer that <em>you</em> can do the work. That only means something if the work you submit is your own. This page explains what that looks like in practice, including how to use AI assistants such as ChatGPT, Claude or Copilot honestly.</p>
<h2>Your own work</h2>
<p>Submitted work must be written by you. You may learn from anything, including other students, documentation, Stack Overflow and AI tools, but the answer you submit should be produced by you and you should be able to explain every line of it. Group work is allowed only when an exercise says it is.</p>
<h2>Using AI tools</h2>
<table><tbody><tr><th>Use</th><th>Allowed?</th></tr><tr><td>Asking an AI to explain a concept, an error message or a lesson you found confusing</td><td>Yes</td></tr><tr><td>Generating practice questions or flashcards for yourself</td><td>Yes</td></tr><tr><td>Getting feedback on a draft you wrote, then revising it yourself</td><td>Yes, with a one-line disclosure</td></tr><tr><td>Autocomplete suggestions in your editor for routine code</td><td>Yes, with a one-line disclosure</td></tr><tr><td>Pasting a graded question into an AI and submitting its answer</td><td>No</td></tr><tr><td>Having an AI write a capstone project, essay or notebook</td><td>No</td></tr><tr><td>Using AI during a quiz marked “closed book”</td><td>No</td></tr></tbody></table>`
        },
        {
          type: 'text',
          html: `<h2>How to disclose</h2>
<p>Add one line at the end of a written answer or in a code comment at the top of your file, for example:</p>
<blockquote><p>AI use: I asked Claude to explain why my useEffect ran twice, then rewrote the hook myself.</p></blockquote>
<p>Disclosed, allowed use never lowers your grade. Undisclosed use is treated as a breach.</p>
${callout('warning', 'What counts as a breach:', "Submitting someone else's work or an AI's output as your own, sharing graded solutions in Community or elsewhere, letting someone else take a quiz for you, and buying or selling answers.")}
<h2>What happens if we suspect a breach</h2>
<ol>
<li>The tutor pauses grading and refers the submission to Daniel Osei.</li>
<li>You receive an email describing the concern and are invited to explain your work, usually in a 15-minute call.</li>
<li>If there is no breach, grading continues and nothing is recorded.</li>
<li>A first confirmed breach scores 0 on that exercise; you may resubmit once with new work. A second confirmed breach removes certificate eligibility for that course. Serious or repeated cases follow the [[stuConduct|Code of conduct]].</li>
</ol>
<p>Certificates found to have been earned dishonestly are revoked, and their verification link shows that they are no longer valid.</p>`
        },
        {
          type: 'photo',
          photo: '1516321318423-f06f85e504b3',
          alt: 'A student working through an online course on a laptop with notes beside them'
        },
        {
          type: 'text',
          html: '<p>Unsure whether something is allowed? Ask before you submit: email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> or ask in office hours. Asking never counts against you.</p>'
        }
      ]
    },
    {
      key: 'stuExtensions',
      title: 'Extensions and deferrals',
      icon: '⏳',
      photo: '1501504905252-473c47e087f8',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 46,
      tags: ['policy', 'courses'],
      feedback: [27, 4],
      views: 135,
      blocks: [
        {
          type: 'text',
          html: `<p>Most of our courses are self-paced and have no deadlines at all: you can take as long as you need, and your progress is saved. Deadlines apply to <strong>cohort courses</strong>, which run on a timetable with live sessions, and to training your employer assigned with due dates. If something gets in the way, we would much rather hear from you early than have you fall behind quietly.</p>
<h2>Options at a glance</h2>
<table><tbody><tr><th>Option</th><th>What it does</th><th>How to ask</th></tr><tr><td>Short extension</td><td>Moves one assignment due date by up to 7 days</td><td>Email at least 48 hours before the due date; granted once per course without questions</td></tr><tr><td>Extended extension</td><td>Moves one or more due dates by up to 21 days</td><td>Email with a brief reason, such as illness, caring duties or a work crunch</td></tr><tr><td>Deferral</td><td>Moves you to the next cohort of the same course, keeping your completed work</td><td>Email before the cohort's halfway point</td></tr><tr><td>Withdrawal with refund</td><td>Leaves the cohort and refunds you</td><td>Only before the first live session; see [[billRefunds|Refunds]]</td></tr></tbody></table>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Write to us early',
              body: 'Email support@udemytest.dev with “Extension” or “Deferral” in the subject. Include the course name, the assignment or cohort, and the new date you need.'
            },
            {
              heading: 'Tell us only what we need',
              body: 'A sentence is enough. You never have to share medical details; “I have been unwell” is a complete reason.'
            },
            {
              heading: 'Get a decision',
              body: 'We reply within 4 business hours on weekdays. Short extensions are confirmed straight away; longer ones and deferrals are confirmed by Maya Chen within 2 business days.'
            },
            {
              heading: 'Check your new date',
              body: 'Your tutor is told the new due date, and late deductions do not apply up to it. For a deferral, you get an invitation to the next cohort and keep access to your current course materials.'
            }
          ]
        },
        {
          type: 'text',
          html: `${callout('info', 'Learning through your employer?', 'Due dates on company cohorts belong to your employer. We cannot move them, but your company admin can. See [[teamCohorts|Cohorts and due dates]] for how those deadlines work.')}
<h2>Frequently asked questions</h2>
<h3>What if the deadline has already passed?</h3><p>Write to us anyway. Late work is accepted for up to 5 days with a 5% deduction per day. After that, we can still grant an extension when there was a good reason you could not ask in time.</p>
<h3>Can I defer more than once?</h3><p>One deferral per course is standard. A second one is possible for serious circumstances and is decided by Maya Chen.</p>
<h3>Does a deferral cost anything?</h3><p>No. Your place in the next cohort is included in what you already paid.</p>
<h3>Will an extension affect my certificate?</h3><p>No. Certificates do not show how long you took. The same 70% threshold applies; see [[stuGrading|Grading policy]].</p>
<p>If this didn't help, see [[tsContact|Contact support]].</p>`
        }
      ]
    }
  ]
};
