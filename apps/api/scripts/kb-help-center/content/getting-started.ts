import type { HelpTopic } from '../types';

const callout = (kind: 'info' | 'tip' | 'important' | 'warning' | 'highlight', label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}:</strong> ${body}</p></div></div>`;

export const gettingStartedTopic: HelpTopic = {
  key: 'gsTopic',
  title: 'Getting started',
  icon: '🚀',
  photo: '1522202176988-66273c2fd55f',
  space: 'help',
  owner: 'maya',
  verify: '30d',
  editedDaysAgo: 4,
  tags: ['getting-started', 'onboarding'],
  views: 386,
  blocks: [
    {
      type: 'text',
      html: `<p>Welcome to Udemy Test Academy. Whether you are here for <strong>React for Beginners</strong>, <strong>Data Analysis with Python</strong> or <strong>Product Management Foundations</strong>, this section gets you from your first visit to your first finished lesson. Most learners are set up in under ten minutes.</p>
<p>Everything happens in your web browser, on a laptop, tablet or phone. There is nothing to download, and your progress follows you from one device to the next as long as you sign in with the same email address.</p>
<h2>In this section</h2>
<ul>
<li>[[gsCreateAccount|Create your account]] with email and password or with Google.</li>
<li>[[gsExplore|Find courses in Explore]] and [[gsEnroll|enroll in a course]], free or paid.</li>
<li>[[gsInvite|Accept an invitation]] your company or tutor sent you.</li>
<li>[[gsDashboard|Navigate your dashboard]] so you always know where to pick up.</li>
<li>[[gsProfile|Set up your profile]] with your name, photo and language.</li>
<li>[[gsPhone|Learn on your phone]] and add the academy to your home screen.</li>
</ul>`
    },
    {
      type: 'video',
      youtubeId: 'KrnMm5CRBK4'
    },
    {
      type: 'text',
      html: `<p>The short video above is a tour of the platform the academy runs on. Watch for the student dashboard near the start: that is where you land every time you sign in.</p>
${callout('highlight', 'Most asked', 'Learners who were invited by their employer should not create a separate account first. Open the invitation email and follow [[gsInvite|Accept an invitation to a course]] so the courses your team assigned appear straight away.')}
<p>Stuck at any step? Our Learner Success team, led by Maya Chen, answers at <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> and on live chat Monday to Friday, 08:00–18:00 UTC.</p>`
    }
  ],
  articles: [
    {
      key: 'gsCreateAccount',
      title: 'Create your account',
      aliases: ['Create your account'],
      icon: '👋',
      photo: '1516321318423-f06f85e504b3',
      owner: 'maya',
      verify: '30d',
      editedDaysAgo: 6,
      tags: ['getting-started', 'account'],
      feedback: [128, 6],
      views: 342,
      blocks: [
        {
          type: 'text',
          html: `<p>Your Udemy Test Academy account is free. It holds your enrolled courses, your progress, your exercise results and your certificates in one place. You only ever need one account, even if you take courses for work and for yourself.</p>
<p>You can sign up with an email address and password, or with your Google account. Pick the one you will remember: you must use the same method every time you sign in.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the academy sign-up page',
              body: 'Go to the academy home page and select Sign Up in the top-right corner. If you followed a link to a specific course, select Enroll Now on the course page instead; you will be asked to create an account on the way.'
            },
            {
              heading: 'Choose how to sign up',
              body: 'Select Sign up with Google to use your Google account, or fill in the form: Full Name, Your Email, Your Password and Confirm Password. Your password must be 8 or more characters. A short phrase such as "blue-river-tuesday-42" is easier to remember and harder to guess than a single word.'
            },
            {
              heading: 'Select Create Account',
              body: 'The academy creates your account and signs you in. You land on your Dashboard, which will be empty until you join your first course.'
            },
            {
              heading: 'Verify your email address',
              body: 'We send a verification email straight away. Open it and select the link inside. Some courses, and every invitation, need a verified address before you can open lessons. The email usually arrives within two minutes.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'signup',
          alt: 'The academy sign-up form with Full Name, Your Email, Your Password and Confirm Password fields, a Create Account button and a Sign up with Google option'
        },
        {
          type: 'text',
          html: `<h2>Which email address should I use?</h2>
<p>If your company pays for your learning through a Teams plan, use your <strong>work email</strong>. Invitations are tied to the exact address they were sent to, and courses assigned to you will only appear on that account. For personal learning, any address you check regularly works.</p>
${callout('warning', 'Avoid duplicate accounts', 'Signing up twice with two different emails splits your progress and certificates across two accounts. We cannot merge accounts automatically, so if you think you already have one, try [[accReset|resetting your password]] before creating another.')}
<h2>Frequently asked questions</h2>
<h3>The verification email never arrived. What now?</h3>
<p>Check your spam, promotions and "Other" folders, and search your inbox for "Udemy Test Academy". Company mail filters sometimes hold messages for a few minutes. If nothing arrives within 15 minutes, sign in and use the option to resend the verification email, or see [[tsSignIn|Trouble signing in]].</p>
<h3>I see "An account with this email already exists."</h3>
<p>You, or someone at your company, already created an account with that address. Select <strong>Log In</strong> instead, and use <strong>Forgot password?</strong> if you do not remember the password.</p>
<h3>I see "Signup is invite-only."</h3>
<p>Some corporate academies only accept invited learners. Ask your training manager to send you an invitation, then follow [[gsInvite|Accept an invitation to a course]].</p>
<h3>Can I change my email later?</h3>
<p>Yes. Open <strong>Settings → Profile</strong> and change your email. We send a verification message to the new address before the change takes effect. See [[gsProfile|Set up your profile]].</p>
<hr>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] and tell us the email address you tried to sign up with. Never send your password.</p>`
        }
      ]
    },
    {
      key: 'gsEnroll',
      title: 'Enroll in a course',
      aliases: ['Enroll in a course'],
      icon: '🎟️',
      owner: 'maya',
      verify: '90d',
      editedDaysAgo: 18,
      tags: ['getting-started', 'courses', 'billing'],
      feedback: [96, 7],
      views: 298,
      blocks: [
        {
          type: 'text',
          html: `<p>Enrolling adds a course to your learning library so you can open its lessons, submit exercises and earn a certificate. How you enroll depends on whether the course is free, paid or run as a live cohort.</p>
<table><tbody>
<tr><th>Course type</th><th>Button you will see</th><th>What happens next</th></tr>
<tr><td>Free course</td><td>Enroll Now</td><td>You join straight away and the first lesson opens.</td></tr>
<tr><td>Paid course ($19–$149)</td><td>Buy Now</td><td>You complete checkout, then the course appears in My Learning.</td></tr>
<tr><td>Included with Pro or Teams</td><td>Enroll Now</td><td>No extra charge while your plan is active.</td></tr>
<tr><td>Live cohort course</td><td>Buy Now or an invitation</td><td>You get a calendar invite for the first live session.</td></tr>
</tbody></table>`
        },
        {
          type: 'screenshot',
          screenshot: 'course-landing',
          alt: 'The Data Analysis with Python course page showing the description, lesson and exercise counts, price and the Buy Now button'
        },
        {
          type: 'text',
          html: `<h2>Enroll in a free course</h2>
<ol>
<li>Open <strong>Explore</strong> from the sidebar, or the course link you were given.</li>
<li>Select the course card to preview its description, number of lessons and exercises, and requirements.</li>
<li>Select <strong>Enroll Now</strong>. Sign in or create an account if prompted.</li>
<li>If the enrollment page shows <strong>Join Course</strong>, select it. You are taken into the course.</li>
</ol>
<h2>Buy a paid course</h2>
<ol>
<li>Select <strong>Buy Now</strong> on the course preview to open the full course page.</li>
<li>Check the price and currency. We charge in USD, EUR or GBP depending on your region.</li>
<li>Complete checkout with Visa, Mastercard, Amex, PayPal, Apple Pay or Google Pay. See [[billPaymentMethods|Payment methods]].</li>
<li>Return to the academy. The course appears on your Dashboard and in <strong>My Learning</strong>, and a receipt is emailed to you.</li>
</ol>
${callout('tip', 'Tip', 'If you plan to take three or more courses this year, Pro annual at $240 (about $20 a month) usually works out cheaper than buying courses one by one.')}
<h2>When enrollment is not possible</h2>
<p>A course might say <em>"This course is currently not accepting new students."</em> or have a disabled button. That means the course is invite-only or a cohort has filled up. Email us and we will tell you when the next cohort opens.</p>
<p>If the academy has already invited your email address and you have not verified it yet, you will see <em>"Verify your email address to accept this invitation."</em> Open the verification email, then return to the course page.</p>
<h2>Frequently asked questions</h2>
<h3>I paid but the course is not in My Learning.</h3>
<p>Refresh the page and check you are signed in with the email you used at checkout. If it is still missing after 10 minutes, keep your receipt and contact Priya Nair's billing team at <a href="mailto:support@udemytest.dev">support@udemytest.dev</a>.</p>
<h3>Can I get my money back if the course is not right for me?</h3>
<p>Yes, within 30 days of purchase if you have completed under half of the lessons. Cohort courses can be refunded until the first live session. See [[billRefunds|Refunds]].</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with the course name and the email on your account.</p>`
        }
      ]
    },
    {
      key: 'gsDashboard',
      title: 'Navigate your dashboard',
      aliases: ['Navigate your dashboard', 'Navigating your dashboard'],
      icon: '🧭',
      photo: '1501504905252-473c47e087f8',
      owner: 'maya',
      verify: 'expired',
      editedDaysAgo: 142,
      tags: ['getting-started', 'courses'],
      feedback: [74, 9],
      views: 211,
      blocks: [
        {
          type: 'text',
          html: `<p>Every time you sign in you land on your <strong>Dashboard</strong>. It is built to answer one question quickly: what should I do next? The sidebar on the left takes you to every other part of the academy.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'student-dashboard',
          alt: 'The student Dashboard with a Continue Learning card, Your Progress, a Streak counter, Upcoming Exercises and Live Sessions'
        },
        {
          type: 'text',
          html: `<h2>What is on the Dashboard</h2>
<ul>
<li><strong>Continue Learning</strong> reopens the lesson you were on most recently, so you can pick up where you left off.</li>
<li><strong>Your Progress</strong> shows how far through your current courses you are, for example "You're 42% through your learning - every step counts."</li>
<li><strong>Streak</strong> counts the days you have been active. Even ten minutes keeps it going.</li>
<li><strong>Upcoming Exercises</strong> lists exercises you still need to submit, with <em>Overdue</em> or <em>Not Submitted</em> labels.</li>
<li><strong>Live Sessions</strong> lists live classes coming up in your cohort courses.</li>
</ul>
<p>The Dashboard shows up to three unfinished courses or learning paths, the ones you worked on most recently first. Select <strong>View more</strong> to see them all in My Learning.</p>
<h2>The sidebar</h2>
<table><tbody>
<tr><th>Item</th><th>Use it to</th></tr>
<tr><td>Dashboard</td><td>See what to do next and your progress at a glance.</td></tr>
<tr><td>My Learning</td><td>Search, sort and filter every course and learning path you have not finished.</td></tr>
<tr><td>Explore</td><td>Browse courses and learning paths you have not joined yet.</td></tr>
<tr><td>Cohorts</td><td>Open the groups you belong to, such as the Customer Support Academy spring cohort.</td></tr>
<tr><td>Exercise</td><td>See every exercise by status: not submitted, in progress, submitted or graded.</td></tr>
<tr><td>My Notes</td><td>Review the notes you took while studying.</td></tr>
<tr><td>Certificates</td><td>Find finished courses and download your certificates.</td></tr>
<tr><td>Community</td><td>Ask questions and help other learners.</td></tr>
<tr><td>Settings</td><td>Update your profile, notifications and integrations.</td></tr>
</tbody></table>`
        },
        {
          type: 'video',
          youtubeId: 'ZkXOwDaVmdw'
        },
        {
          type: 'text',
          html: `<p>This walkthrough was made for academy teams, but the second half shows the student homepage exactly as you see it. Watch how the course cards and progress bars update after a lesson is finished.</p>
${callout('info', 'Where did my finished course go?', 'Courses leave My Learning when you complete them. You will find them under <strong>Certificates</strong>, together with the certificate if the course offers one. See [[certDownload|Download your certificate]].')}
<h2>Frequently asked questions</h2>
<h3>My Dashboard is empty.</h3>
<p>You have not joined a course yet, or the course you were added to has not been published. Open <strong>Explore</strong> to find one, or check your inbox for an invitation.</p>
<h3>I cannot see Community or Cohorts in the sidebar.</h3>
<p>Those items appear only when they apply to you. Cohorts shows once you are added to a cohort.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with a screenshot of your sidebar.</p>`
        }
      ]
    },
    {
      key: 'gsProfile',
      title: 'Set up your profile',
      aliases: ['Set up your profile'],
      icon: '🪪',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 37,
      tags: ['account', 'getting-started'],
      views: 118,
      blocks: [
        {
          type: 'text',
          html: `<p>Your profile is how tutors and other learners recognise you. Your full name also appears on every certificate you earn, so it is worth getting right before you finish your first course.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open Settings',
              body: 'Select Settings at the bottom of the sidebar. The Profile tab opens first.'
            },
            {
              heading: 'Add a photo',
              body: 'Upload a square image of at least 200 × 200 pixels. A clear photo of your face helps tutors like Daniel Osei put a name to your questions in live classes and Community.'
            },
            {
              heading: 'Check your full name and username',
              body: 'Use the name you want printed on certificates, exactly as you would like it to appear, including accents and capital letters. Your username is shown next to your posts in Community.'
            },
            {
              heading: 'Pick your preferred language',
              body: 'Choose the language for menus and buttons. Course content stays in the language the course was written in.'
            },
            {
              heading: 'Save your changes',
              body: 'Select Save changes in the save bar at the bottom of the page. Use Discard to undo edits you have not saved yet.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'profile-settings',
          alt: 'Settings → Profile with fields for photo, full name, username, email and preferred language, and a save bar at the bottom'
        },
        {
          type: 'text',
          html: `${callout('important', 'Important', 'Certificates use the name on your profile at the moment they are issued. Update your full name before you complete a course if you want the change to appear on its certificate.')}
<h2>Choose which emails you get</h2>
<p>Open <strong>Settings → Notifications</strong> to turn optional emails on or off, such as News Feed posts and graded submissions. Security emails, like password resets, are always sent.</p>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="true"><p>Keep "Submission graded" emails on so you know when a tutor has marked your work.</p></li>
<li data-type="taskItem" data-checked="true"><p>Keep live session reminders on if you are in a cohort course.</p></li>
<li data-type="taskItem" data-checked="false"><p>Turn off News Feed emails if you prefer to check the course yourself.</p></li>
</ul>
<h2>Changing your email address</h2>
<p>Enter the new address in the Email field and follow the prompt. We send a verification link to the new address, and nothing changes until you open it. If you sign in with Google, use the Google account that matches the new email afterwards.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]].</p>`
        }
      ]
    },
    {
      key: 'gsPhone',
      title: 'Learn on your phone',
      aliases: ['Learn on your phone'],
      icon: '📱',
      photo: '1512941937669-90a1b58e7e9c',
      owner: 'maya',
      verify: '30d',
      editedDaysAgo: 9,
      tags: ['mobile', 'getting-started'],
      feedback: [167, 11],
      views: 274,
      blocks: [
        {
          type: 'text',
          html: `<p>Udemy Test Academy works in the browser on your phone or tablet, with the same courses, progress and certificates as on your computer. There is no app in the App Store or Google Play. Instead, you can install the academy to your home screen so it opens full screen with its own icon, just like an app.</p>
${callout('warning', 'Watch out for look-alike apps', 'We do not publish an app in any app store. If you see a "Udemy Test Academy" app there, it is not ours. Never enter your password into it.')}
<h2>Install the academy on your home screen</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'iPhone or iPad (Safari)',
              body: 'Open the academy in Safari and sign in. Tap the Share button (the square with an arrow pointing up) in the toolbar. Scroll down and tap Add to Home Screen. Keep the name "Udemy Test Academy" or shorten it, then tap Add. The icon appears on your home screen. This must be done in Safari: other browsers on older iOS versions do not offer the option.'
            },
            {
              heading: 'Android (Chrome)',
              body: 'Open the academy in Chrome and sign in. Tap the three-dot menu in the top-right corner. Tap Add to Home screen, or Install app if Chrome offers it. Confirm with Install or Add. The icon appears on your home screen and in your app drawer.'
            },
            {
              heading: 'Open it from the icon',
              body: 'Tap the new icon. The academy opens without the browser address bar. You stay signed in, and your Dashboard shows the same progress as on your computer.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'mobile-dashboard',
          alt: 'The academy Dashboard on a phone, showing Continue Learning and the course progress cards'
        },
        {
          type: 'text',
          html: `<h2>What works on a phone</h2>
<table><tbody>
<tr><th>Feature</th><th>Phone</th><th>Notes</th></tr>
<tr><td>Video and text lessons</td><td>Yes</td><td>Rotate your phone for full-screen video.</td></tr>
<tr><td>Quizzes and short exercises</td><td>Yes</td><td>Answers are submitted the same way as on a computer.</td></tr>
<tr><td>Coding projects (React, Python)</td><td>Partly</td><td>Read and watch on the phone; write code on a computer.</td></tr>
<tr><td>File-upload exercises</td><td>Yes</td><td>Upload from Photos, Files or Google Drive.</td></tr>
<tr><td>Live classes</td><td>Yes</td><td>The join link opens your video app, such as Zoom or Google Meet.</td></tr>
<tr><td>Certificates</td><td>Yes</td><td>Download to Files or share the verification link.</td></tr>
</tbody></table>`
        },
        {
          type: 'photo',
          photo: '1511707171634-5f897ff02aa9',
          alt: 'A smartphone resting on a desk next to a laptop keyboard'
        },
        {
          type: 'text',
          html: `<h2>Tips for learning on the go</h2>
<ul>
<li>On lesson pages, the bar at the bottom opens a compact course outline. Use it to jump between lessons without scrolling back to the top.</li>
<li>On mobile data, videos lower their quality automatically to keep playing smoothly. Download lesson resources such as PDFs on Wi-Fi first. See [[tcDataUsage|Video quality and data usage]].</li>
<li>To see which items are required, open the course <strong>Content</strong> page. Required items have a red <code>*</code>.</li>
</ul>
<h2>Frequently asked questions</h2>
<h3>I do not see Add to Home Screen on my iPhone.</h3>
<p>Make sure you are in Safari, not a browser inside another app such as Gmail or LinkedIn. Copy the link into Safari and try again.</p>
<h3>Does the home screen icon work offline?</h3>
<p>No. Lessons stream from our servers, so you need a connection. Downloadable resources, such as PDFs, can be saved to your phone for offline reading.</p>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] and tell us your phone model and browser.</p>`
        }
      ]
    },
    {
      key: 'gsExplore',
      title: 'Find courses in Explore',
      icon: '🔎',
      photo: '1498050108023-c5249f4df085',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 51,
      tags: ['courses', 'getting-started'],
      views: 163,
      blocks: [
        {
          type: 'text',
          html: `<p><strong>Explore</strong> is the academy catalog. It lists the published courses and learning paths you can join yourself and have not joined yet. Open it from the sidebar at any time.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'student-courses',
          alt: 'Explore with a Courses section and a Learning Paths section, each showing course cards with a search box and Filter button'
        },
        {
          type: 'text',
          html: `<h2>How Explore is organised</h2>
<p>Explore has two sections, each with a count next to its heading:</p>
<ul>
<li><strong>Courses</strong>, six per page. Each card shows the title, number of lessons and price.</li>
<li><strong>Learning Paths</strong>, six per page. A learning path is a set of courses taken in order, such as <em>Frontend Developer Track</em>, which starts with React for Beginners.</li>
</ul>
<h2>Search and filter</h2>
<ul>
<li><strong>Search</strong> matches course titles on the page you are viewing, so check the other pages if a course does not appear. For learning paths, search covers names and descriptions across all pages.</li>
<li><strong>Filter</strong> lets you sort courses and set <strong>Content type</strong> to All, Learning Path or Course. Select <strong>Clear all</strong> to reset.</li>
</ul>
${callout('tip', 'Tip', 'Not sure where to start? Customer Support Academy and Product Management Foundations have no prerequisites. React for Beginners assumes basic HTML and CSS, and Data Analysis with Python starts from zero.')}`
        },
        {
          type: 'chart',
          title: 'Most joined courses this quarter (learners)',
          chart: 'bar',
          points: [
            ['React for Beginners', 1840],
            ['Data Analysis with Python', 1525],
            ['Customer Support Academy', 1190],
            ['Product Management Foundations', 960],
            ['SQL Essentials', 720],
            ['Writing for the Web', 410]
          ]
        },
        {
          type: 'text',
          html: `<h2>Start from the academy home page</h2>
<p>You do not have to be signed in to browse. The academy home page at the top of our site shows featured courses with their prices, and selecting one opens its public course page. In this short video, watch how a visitor moves from the landing page to a course page and its enroll button: that is the same path you take before creating an account.</p>`
        },
        {
          type: 'video',
          youtubeId: 'RYWPH0bTXiI'
        },
        {
          type: 'text',
          html: `<h2>Preview before you join</h2>
<p>Select any card to open a preview with the description, lesson and exercise counts, requirements and price. Free courses show <strong>Enroll Now</strong>; paid courses show <strong>Buy Now</strong>. Then follow [[gsEnroll|Enroll in a course]].</p>
<h2>Why can't I find a course?</h2>
<ul>
<li>You have already joined it. It is in <strong>My Learning</strong> instead, or under <strong>Certificates</strong> if you finished it.</li>
<li>It is a private or invite-only course, such as company onboarding programs. These never appear in Explore. Ask your training manager for an invitation.</li>
<li>It has not been published yet. Upcoming courses are announced in Community.</li>
</ul>
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] with the course name you are looking for.</p>`
        }
      ]
    },
    {
      key: 'gsInvite',
      title: 'Accept an invitation to a course',
      icon: '✉️',
      owner: 'maya',
      verify: '90d',
      editedDaysAgo: 27,
      tags: ['onboarding', 'teams', 'getting-started'],
      feedback: [58, 4],
      views: 147,
      blocks: [
        {
          type: 'text',
          html: `<p>If your company is on a Teams plan, or a tutor added you to a cohort, you will receive an invitation instead of buying courses yourself. Invitations can include the academy, one or more courses, and a cohort, all accepted in one step.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the invitation email',
              body: 'Look for an email from Udemy Test Academy that names the academy or course. Check that it is what you expected before continuing.'
            },
            {
              heading: 'Sign in or create an account with the invited email',
              body: 'An emailed invitation belongs to the exact address it was sent to. If you do not have an account yet, create one with that address. If you already have one, sign in with it.'
            },
            {
              heading: 'Select Accept invitation',
              body: 'After signing in you return to the invitation. Select Accept invitation. For a shared course link (one link for a whole team), select Join Course instead.'
            },
            {
              heading: 'Find your courses',
              body: 'Open the Dashboard or My Learning. Your new courses are there, and cohorts appear under Cohorts. A course that has not been published yet appears as soon as the academy publishes it.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Already signed in?</h2>
<p>If the invitation went to your verified email address, you do not need the link at all. When you open the academy, a dialog titled <strong>You've been invited</strong> lists your invitations grouped by academy. Select the <strong>Join</strong> button to accept everything at once. You can also accept from the bell icon or the banner on My Learning.</p>
${callout('info', 'Signed in with a different email?', 'The page shows <strong>Switch accounts to accept</strong> with both addresses. Choose Switch accounts and sign in with the invited email, or ask the person who invited you to resend it to the address you use.')}
<h2>Invitation problems</h2>
<table><tbody>
<tr><th>What you see</th><th>What it means</th><th>What to do</th></tr>
<tr><td>The link no longer works</td><td>It expired, reached its use limit or was revoked</td><td>Ask the inviter for a new link</td></tr>
<tr><td>"Verify your email address to accept this invitation."</td><td>Your email is not verified yet</td><td>Open the verification email, or select Resend Verification Code</td></tr>
<tr><td>Accepted, but no course appears</td><td>The course is not published yet</td><td>It appears automatically once published</td></tr>
</tbody></table>
${callout('warning', 'Keep invitations personal', 'Do not forward an emailed invitation to a colleague. It is tied to your address and will not work for them. Ask your training manager to invite them directly.')}
<p><strong>If this didn't help</strong>, [[tsContact|contact support]] and include the email the invitation was sent to and the name of your company.</p>`
        }
      ]
    }
  ]
};
