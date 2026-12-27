import type { HelpTopic } from '../types';

type CalloutKind = 'info' | 'tip' | 'important' | 'warning' | 'highlight';

const callout = (kind: CalloutKind, label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}</strong> ${body}</p></div></div>`;

export const learningWithYourTeamTopic: HelpTopic = {
  key: 'teamTopic',
  title: 'Learning with your team',
  space: 'help',
  icon: '👥',
  photo: '1522202176988-66273c2fd55f',
  owner: 'priya',
  verify: '90d',
  editedDaysAgo: 12,
  tags: ['teams', 'getting-started'],
  views: 210,
  blocks: [
    {
      type: 'text',
      html: `<p>Many people at Udemy Test Academy learn through their employer. When your company buys a <strong>Teams</strong> plan, an administrator at your company invites you, assigns the courses and learning paths that matter for your role, and follows your progress so they can support you. Everything else works the same as for any other learner: you still study from <strong>Home</strong> and <strong>My Learning</strong>, and you still earn your own certificates, which stay verifiable if you change jobs.</p>
<h2>In this section</h2>
<ul>
<li>[[teamInvite|Join your company's academy from an invite]]: accept the email, pick the right account and find your first course.</li>
<li>[[teamPaths|Learning paths assigned to you]]: how ordered tracks unlock and where to see what is up next.</li>
<li>[[teamCohorts|Cohorts and due dates]]: goals, deadlines, reminder emails and live sessions for your group.</li>
<li>[[teamManager|What your manager can see]]: exactly which learning data your company's admins can view, and what stays private.</li>
<li>[[teamSso|Single sign-on]]: signing in with your work account instead of a password.</li>
</ul>
${callout('highlight', 'Most asked:', "“I accepted the invite but don't see any courses.” An academy invitation can give you an account before your admin assigns a course. Open <strong>My Learning</strong>, select <strong>Review invitations</strong> to accept anything still pending, then ask your admin to confirm the assignment.")}
<p>The short video below shows how companies use an academy like ours to make sure their teams know the product. It is a quick overview of why your admin set things up the way they did.</p>`
    },
    { type: 'video', youtubeId: 'gHaFFah-pWw' },
    {
      type: 'text',
      html: '<p>Questions about seats, invoices or adding colleagues go to your company admin first, because your company manages its Teams plan ($25 per seat per month, minimum 5 seats). For anything else, our team is happy to help: see [[tsContact|Contact support]].</p>'
    }
  ],
  articles: [
    {
      key: 'teamInvite',
      title: "Join your company's academy from an invite",
      icon: '✉️',
      photo: '1531482615713-2afd69097998',
      owner: 'priya',
      verify: '30d',
      editedDaysAgo: 6,
      tags: ['teams', 'onboarding', 'getting-started'],
      feedback: [58, 4],
      views: 340,
      blocks: [
        {
          type: 'text',
          html: `<p>When your company adds you to its Teams plan, you receive an email from Udemy Test Academy with an invitation link. The email names the academy and, usually, the first course or cohort your admin picked for you. Accepting it takes about two minutes. Your company pays for your seat, so there is nothing to buy and you will never be asked for a card.</p>
<p>There are two kinds of invitation, and they behave slightly differently:</p>
<table><tbody><tr><th>Invitation type</th><th>How you recognise it</th><th>Which account to use</th></tr><tr><td>Email invitation</td><td>Sent to your work address by name, with an <strong>Accept invitation</strong> button</td><td>Must be the exact email address it was sent to</td></tr><tr><td>Reusable invite link</td><td>Shared in Slack, Teams or an intranet page; opens a page with <strong>Join course</strong> or <strong>Join learning path</strong></td><td>Any account you want to learn with, ideally your work email</td></tr></tbody></table>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the invitation',
              body: 'Select the link in the email or the message your admin shared. Check that the page names Udemy Test Academy and the course or cohort you expected before you continue.'
            },
            {
              heading: 'Sign in or create your account',
              body: 'If you are new, create an account with your work email address. If you already learn with us personally, sign in. For an email invitation, the address must match the one it was sent to. If your company uses single sign-on, choose the Sign in with button for your provider instead of typing a password.'
            },
            {
              heading: 'Accept',
              body: 'After sign-in you return to the invitation. Select Accept invitation for an emailed invite, or Join course or Join learning path for a shared link.'
            },
            {
              heading: 'Find your first course',
              body: 'Open Home or My Learning. Courses your admin assigned appear as cards. A course your admin has not published yet appears as soon as it goes live.'
            },
            {
              heading: 'Verify your email',
              body: 'If you signed up with a password, open the verification email we send. Some invitations and enrollments wait until your address is verified.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'student-dashboard',
          alt: 'Student Home page showing newly assigned company courses with progress bars'
        },
        {
          type: 'text',
          html: `<h2>Already signed in? You may not need the link</h2>
<p>If your email is verified and your admin invited that address, a dialog titled <strong>You've been invited</strong> appears when you open the academy. It lists invitations grouped by academy, with the courses and cohorts each one includes. Select the Join button to accept everything from your company at once, or <strong>Later</strong> to decide afterwards. You can return to pending invitations from the bell icon in the top bar or from <strong>Review invitations</strong> on the <strong>My Learning</strong> page.</p>
${callout('warning', 'Signed in with your personal email?', 'The page shows <strong>Switch accounts to accept</strong> with both addresses. Choose <strong>Switch account</strong> to sign in with your work address and come back to the invitation. If you would rather keep one account, ask your admin to resend the invitation to the address you use. Progress cannot be merged between two accounts later, so it is worth getting this right on day one.')}
<h2>Frequently asked questions</h2>
<h3>The link says it has expired or reached its limit.</h3><p>Invite links can expire, reach a use limit or be revoked when an admin sends a newer one. If a newer invitation exists, the old link opens it automatically. Otherwise ask your admin for a fresh link; it takes them seconds.</p>
<h3>Can I forward my invitation to a colleague?</h3><p>Please don't. An email invitation is tied to your address and uses one of your company's paid seats. Ask your admin to invite your colleague directly.</p>
<h3>Will my personal courses be visible to my company?</h3><p>No. Courses you bought yourself stay in your personal library. See [[teamManager|What your manager can see]] for the full picture.</p>
<h3>I joined but the page did not update.</h3><p>Reload the page. If you see a message saying you joined but the page could not refresh, your membership was saved and appears after reloading.</p>
<p>If this didn't help, write to <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> with the email address the invitation was sent to and your company name, or see [[tsContact|Contact support]].</p>`
        }
      ]
    },
    {
      key: 'teamPaths',
      title: 'Learning paths assigned to you',
      icon: '🧭',
      owner: 'priya',
      verify: null,
      editedDaysAgo: 34,
      tags: ['teams', 'courses'],
      feedback: [37, 2],
      views: 185,
      blocks: [
        {
          type: 'text',
          html: `<p>A learning path is a set of courses you take in a fixed order, such as the <em>New Support Agent</em> track (Customer Support Academy, then Product Management Foundations, then your company's own product course) or the <em>Junior Frontend</em> track that starts with React for Beginners. When your admin assigns a path, you are enrolled in every course in it at once, and the path tells you what to do next.</p>
<h2>Where to find your path</h2>
<p>Select <strong>My Learning</strong> and open the card marked <strong>Learning path</strong>. Paths you are working on also appear on <strong>Home</strong> when they are among your three most recently used paths and courses. The path page shows:</p>
<ul>
<li>How many of its courses you have completed.</li>
<li>The course that is <strong>Up next</strong>.</li>
<li>Every course in order under <strong>Path courses</strong>, with your progress in each.</li>
</ul>
<p>Select <strong>Start learning</strong> the first time, and <strong>Continue learning</strong> after that, to jump straight to where you left off.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'course-progress',
          alt: 'Learning path page showing completed courses, the Up next course and the ordered Path courses list'
        },
        {
          type: 'text',
          html: `<h2>Why a course looks locked</h2>
<p>Paths usually unlock one course at a time. A course the path still locks shows its outline with each item locked and a notice naming the course you need to finish first. It stays locked whichever way you open it, until you complete the courses before it. The one exception is a course you were also enrolled in directly, for example because your manager added it on its own; that enrollment opens normally and your progress still counts toward the path.</p>
${callout('tip', 'Tip:', 'Open courses from the path page rather than from a bookmark. On a laptop you then get the path bar at the top of the lesson and, under each lesson, a link to the next unfinished course. The path bar is hidden on phones to save space, but your progress counts either way.')}
<h2>How long a path takes</h2>
<p>Our most assigned team paths, with the time a typical learner needs at three to four hours a week:</p>`
        },
        {
          type: 'chart',
          title: 'Typical weeks to complete popular team paths',
          chart: 'bar',
          points: [
            ['New Support Agent', 3],
            ['Junior Frontend (React)', 8],
            ['Data Analyst Starter', 10],
            ['Product Management track', 6],
            ['People Manager Essentials', 4]
          ]
        },
        {
          type: 'text',
          html: `<h2>When you finish</h2>
<p>When you complete the last course, the path leaves My Learning and moves to <strong>Certificates</strong>, where you can download the path certificate if your company's path offers one. Each course certificate is earned separately under the usual rules: every required lesson and exercise complete and 70% or more on graded exercises. See [[certEarn|How to earn a certificate]].</p>
<h2>Frequently asked questions</h2>
<h3>A path my manager mentioned isn't in My Learning.</h3><p>Your admin may not have published it yet. A path you were assigned appears once it is published, along with any courses you can reach only through it.</p>
<h3>Can I skip a course I already know?</h3><p>Not on your own. Ask your admin, who can enroll you in the later course directly so it opens straight away.</p>
<h3>Can I join other paths myself?</h3><p>Yes. Published paths you have not joined are listed in <strong>Explore</strong> under <strong>Learning Paths</strong>. Free ones show <strong>Enroll</strong>; paid ones are billed to you, not your company, unless your admin enrolls you.</p>
<p>If this didn't help, ask your company admin to check the path's enrollment, or see [[tsContact|Contact support]].</p>`
        }
      ]
    },
    {
      key: 'teamCohorts',
      title: 'Cohorts and due dates',
      icon: '📅',
      photo: '1506784983877-45594efa4cbe',
      owner: 'priya',
      verify: 'expired',
      editedDaysAgo: 141,
      tags: ['teams', 'courses'],
      feedback: [29, 5],
      views: 160,
      blocks: [
        {
          type: 'text',
          html: `<p>A cohort is a group of learners who work through the same courses on a shared plan, for example everyone who joined the support team in March, or a client's 40 account managers taking Customer Support Academy together. Cohorts are how your company sets goals and deadlines. Select <strong>Cohorts</strong> in the sidebar to see the groups you belong to, then open one to see its linked courses, its news feed and its goals.</p>
<h2>Kinds of goals you may see</h2>
<table><tbody><tr><th>Goal type</th><th>What you need to do</th></tr><tr><td>Complete all selected courses</td><td>Finish every course the goal lists</td></tr><tr><td>Complete N of M selected courses</td><td>Finish a set number, for example any 2 of 4 electives</td></tr><tr><td>Score above threshold on every course</td><td>Reach a pass score, such as 80%, in each course</td></tr><tr><td>Team pass-rate threshold</td><td>Reach the pass score yourself; the goal is met when enough of the group does</td></tr><tr><td>Readiness (no deadline)</td><td>Work toward readiness at your own pace; there is no due date</td></tr></tbody></table>
<p>A goal measures progress across courses, so finishing a single lesson rarely completes it. Open each linked course to see what remains.</p>
<h2>How due dates work</h2>
<p>Your admin chooses one of four timing options for each goal: no deadline, a fixed date, a number of days after you join (common for onboarding, such as 30 days), or a recurring deadline for training that renews every few months. Deadlines relative to your join date are personal, so two colleagues in the same cohort can have different due dates.</p>
<p>Before a deadline, you get reminder emails on the days your admin chose. Most companies at our academy use 7, 3 and 1 days before the due date. If you are already overdue, your admin can also send a reminder on demand. Here is when learners in our spring cohorts finished their goals relative to the deadline:</p>`
        },
        {
          type: 'chart',
          title: 'Spring 2026 cohorts: when goals were completed (%)',
          chart: 'donut',
          points: [
            ['More than 7 days early', 38],
            ['In the last 7 days', 34],
            ['On the due date', 9],
            ['Up to 7 days late', 12],
            ['More than 7 days late', 7]
          ]
        },
        {
          type: 'text',
          html: `<h2>Live sessions in a cohort</h2>
<p>Some cohort courses include live classes with a tutor. You get a calendar invite when you enrol and reminder emails about 24 hours and 1 hour before each session. On the lesson, a <strong>Live Session</strong> card counts down with <strong>Starts in</strong>, shows <strong>Join now</strong> while the session runs, and offers <strong>Watch recording</strong> afterwards if the tutor added one. In this short changelog video, watch the second half to see how a recording appears on the lesson.</p>`
        },
        { type: 'video', youtubeId: 'EU9J2TeLoVY' },
        {
          type: 'text',
          html: `${callout('important', "Can't make a deadline?", 'Tell your manager before the due date, not after. Deadlines belong to your company, so only your company admin can move them. Our support team cannot change a cohort goal on your behalf.')}
<p>If a cohort is missing or shows <strong>You don't have access to this cohort</strong>, check that you are signed in with your work account, then ask your admin to confirm your membership. If a goal looks wrong after you finished the coursework, refresh the page first. Still stuck? See [[tsContact|Contact support]].</p>`
        }
      ]
    },
    {
      key: 'teamManager',
      title: 'What your manager can see',
      icon: '👀',
      owner: 'priya',
      verify: '30d',
      editedDaysAgo: 9,
      tags: ['teams', 'account', 'policy'],
      feedback: [71, 3],
      views: 290,
      blocks: [
        {
          type: 'text',
          html: `<p>It is reasonable to want to know what your employer sees when you learn on a company seat. The short answer: your company admins can see your <strong>learning record in the courses, paths and cohorts they manage</strong>, so they can support you and report on training. They cannot see your password, your payment details, or courses you bought for yourself. Here is the full list.</p>
<table><tbody><tr><th>Information</th><th>Visible to your company admins?</th><th>Notes</th></tr><tr><td>Name, email and profile photo</td><td>Yes</td><td>As set in <strong>Settings</strong></td></tr><tr><td>Courses, paths and cohorts they assigned</td><td>Yes</td><td>Including enrollment date</td></tr><tr><td>Progress percentage and learning stage</td><td>Yes</td><td>Per course and per path</td></tr><tr><td>Lessons completed and lesson videos watched</td><td>Yes</td><td>Videos appear as video attendance</td></tr><tr><td>Exercise submissions, scores and feedback</td><td>Yes</td><td>Including your answers, so they can be graded</td></tr><tr><td>Certificates earned</td><td>Yes</td><td>For their courses</td></tr><tr><td>Last login date</td><td>Yes</td><td>A date, not a minute-by-minute log</td></tr><tr><td>Cohort goal and due-date status</td><td>Yes</td><td>On time, overdue or completed</td></tr><tr><td>Posts in Community and cohort news feeds</td><td>Yes</td><td>Visible to everyone in that space</td></tr><tr><td>Notes in <strong>My Notes</strong></td><td>No</td><td>Personal to you</td></tr><tr><td>Unsubmitted exercise drafts</td><td>No</td><td>Saved only in your browser</td></tr><tr><td>Courses you bought yourself</td><td>No</td><td>Stay in your personal library</td></tr><tr><td>Password, card or PayPal details</td><td>No</td><td>Never visible to anyone at your company</td></tr></tbody></table>`
        },
        {
          type: 'screenshot',
          screenshot: 'admin-students',
          alt: 'Admin People roster listing learners with progress percentage, learning stage and certificate badges'
        },
        {
          type: 'text',
          html: `<h2>Where admins see it</h2>
<p>Admins review a course's <strong>People</strong> page for progress and submissions, the course <strong>Analytics</strong> page for scores and last login, and each learner's profile in <strong>Audience</strong>, which shows courses and grades across everything the company manages. From the profile they can select <strong>Export</strong> to download a course-by-course file with lessons completed, exercises completed, progress and average grade. Companies that track mandatory training also see a compliance report with due and expiry dates.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'admin-analytics',
          alt: 'Course Analytics dashboard with completion rate, average score and students needing attention'
        },
        {
          type: 'text',
          html: `${callout('info', 'Good to know:', 'Tutors at Udemy Test Academy, such as Daniel Osei on the engineering courses, see your submissions for the courses they teach so they can grade them. They do not share anything with your employer beyond what the table above already shows.')}
<h2>Frequently asked questions</h2>
<h3>Can my manager see how long I spent on each lesson?</h3><p>No. Admins see whether a lesson is complete and whether its video was watched, not a timer.</p>
<h3>What happens to my record if I leave the company?</h3><p>Your company admin can remove you from their organization. Certificates you earned stay verifiable through their unique link, and you can keep using your account for personal learning.</p>
<h3>Can I see my own data the way my manager does?</h3><p>Mostly, yes: your progress is on each course and path page, and your marks and tutor feedback are in <strong>Exercises</strong>.</p>
<p>For a copy of your data or a privacy question, email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> and Priya Nair's team will reply within 4 business hours, or see [[tsContact|Contact support]].</p>`
        }
      ]
    },
    {
      key: 'teamSso',
      title: 'Single sign-on',
      icon: '🔐',
      photo: '1563986768609-322da13575f3',
      owner: 'priya',
      verify: null,
      editedDaysAgo: 57,
      tags: ['teams', 'security', 'account'],
      feedback: [22, 6],
      views: 120,
      blocks: [
        {
          type: 'text',
          html: `<p>Single sign-on (SSO) lets you sign in to Udemy Test Academy with the same work account you use for email and other company tools, such as Okta, Microsoft Entra ID or Google Workspace. Your company's IT team sets it up, and once it is on you have one less password to remember. When you leave the company, your access ends with your work account.</p>
<h2>How to tell whether your company uses SSO</h2>
<p>Go to the sign-in page. If SSO is set up for your company, it shows a message such as <em>Okta is enabled for this organization</em> and a <strong>Sign in with Okta</strong> button (the provider name matches your company's). Below it you may see <em>Or continue with email and password</em>, unless your company has switched passwords off.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'login',
          alt: 'Academy sign-in page with a Sign in with provider button above the email and password fields'
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the academy sign-in page',
              body: 'Use the link from your invitation or your company intranet so you land on the right academy.'
            },
            {
              heading: 'Choose Sign in with your provider',
              body: 'Select the Sign in with button. You are sent to your company sign-in page.'
            },
            {
              heading: 'Sign in at your company',
              body: 'Enter your work credentials and complete any multi-factor prompt your company uses. If you are already signed in to your work account in this browser, this step may be skipped.'
            },
            {
              heading: 'Return to the academy',
              body: 'You come back signed in. On your first visit, your company may add you to its academy automatically if your email domain is approved for auto-join.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Common messages and what they mean</h2>
<table><tbody><tr><th>Message</th><th>What to do</th></tr><tr><td>Please sign in with SSO. Password login is disabled.</td><td>Your company enforces SSO. Use the Sign in with button, not a password.</td></tr><tr><td>Email/password login is disabled for this organization.</td><td>Same as above. A password reset will not help here.</td></tr><tr><td>Signup is disabled for this organization. Please contact your administrator.</td><td>New accounts need an invitation. Ask your company admin to invite your work email.</td></tr><tr><td>SSO sign-in is misconfigured.</td><td>A setup issue on the academy side. Contact us with the time you saw it.</td></tr></tbody></table>
${callout('warning', 'Already have a password account?', 'If you created an account with your work email before SSO was switched on, signing in with SSO uses that same email, so your progress is kept. If you used a personal email, that account stays separate; ask your admin to invite your work address.')}
<h2>Frequently asked questions</h2>
<h3>Can I still reset my password?</h3><p>Only if your company allows email and password sign-in. When SSO is enforced, your credentials are managed by your company's IT team.</p>
<h3>Does SSO work on my phone?</h3><p>Yes. The academy works in mobile browsers and as a home screen app, and the same Sign in with button appears there.</p>
<p>If this didn't help, contact your IT team for errors on your company's sign-in page, or our team for anything on the academy side via [[tsContact|Contact support]].</p>`
        }
      ]
    }
  ]
};
