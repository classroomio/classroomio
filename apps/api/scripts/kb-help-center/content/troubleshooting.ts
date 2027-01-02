import type { HelpTopic } from '../types';

const callout = (kind: 'info' | 'tip' | 'important' | 'warning' | 'highlight', label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}:</strong> ${body}</p></div></div>`;

export const troubleshootingTopic: HelpTopic = {
  key: 'troubleshooting',
  title: 'Troubleshooting',
  aliases: ['Troubleshooting'],
  icon: '🛠️',
  photo: '1517694712202-14dd9538aa97',
  owner: 'daniel',
  verify: '30d',
  editedDaysAgo: 4,
  tags: ['troubleshooting', 'support'],
  views: 274,
  space: 'help',
  blocks: [
    {
      type: 'text',
      html: `<p>Something not working the way it should? Most problems on Udemy Test Academy come down to a handful of causes: an outdated browser, a blocked cookie, an email caught by a filter, or signing in with a different method than last time. The guides in this section walk you through the fixes our support team uses every day, in the order that solves the problem fastest.</p>
<h2>In this section</h2>
<ul>
<li>[[tsVideo|Video won't play]]: black screens, endless buffering and missing captions.</li>
<li>[[tsSignIn|Can't sign in]]: wrong method, wrong address, or a password that no longer works.</li>
<li>[[tsBrowsers|Supported browsers and devices]]: what we test on and how to check your version.</li>
<li>[[tsProgress|Progress isn't saving]]: lessons that won't stay complete and exercises that seem lost.</li>
<li>[[tsEmails|Emails aren't arriving]]: allow-list our sender in Gmail and Outlook.</li>
<li>[[tsAccessibility|Accessibility on the academy]]: keyboard navigation, captions, zoom and screen readers.</li>
<li>[[tsContact|Contact support]]: hours, channels and what to include so we can help on the first reply.</li>
</ul>
${callout('tip', 'The two-minute fix', 'Before anything else, reload the page, then try a private window. If the problem disappears in a private window, a browser extension or old cached data is the cause, and [[tsBrowsers|Supported browsers and devices]] explains how to clear it.')}
<p>New to the academy? This short tour of the ClassroomIO platform our academy runs on shows where everything lives, which makes the troubleshooting steps easier to follow.</p>`
    },
    { type: 'video', youtubeId: 'KrnMm5CRBK4' },
    {
      type: 'text',
      html: `<p>Still stuck after the guides? Our Learner Success team, led by Maya Chen, is on live chat Monday to Friday, 08:00–18:00 UTC.</p>`
    }
  ],
  articles: [
    {
      key: 'tsVideo',
      title: "Video won't play",
      aliases: ["Video won't play"],
      icon: '🎬',
      photo: '1611162617474-5b21e879e113',
      owner: 'daniel',
      verify: '30d',
      editedDaysAgo: 9,
      tags: ['troubleshooting', 'video'],
      feedback: [96, 11],
      views: 352,
      blocks: [
        {
          type: 'text',
          html: `<p>Lesson videos on Udemy Test Academy are either uploaded directly to the academy or embedded from YouTube, Vimeo or Google Drive. Either way, when a video shows a black box, a spinning wheel or an error, the cause is almost always on the path between the video and your screen: the browser, the network, or a privacy setting. Work through the steps below in order; most learners are watching again by step three.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Reload the lesson',
              body: 'Refresh the page (Ctrl+R on Windows, Cmd+R on Mac). A video link that has been open for many hours can expire, and a refresh fetches a fresh one. Your lesson progress is saved, so you will not lose your place in the course.'
            },
            {
              heading: 'Check whether it is one video or all of them',
              body: 'Open another lesson in the same course. If other videos play, the problem is with that one video: report it to us with the course and lesson name and we will fix it. If none play, carry on with the steps below.'
            },
            {
              heading: 'Try a private window',
              body: 'Open a private or incognito window, sign in, and open the lesson. If it plays there, an extension such as an ad or tracker blocker is interfering. Allow the academy site in that extension, or turn it off while you study.'
            },
            {
              heading: 'Update your browser',
              body: 'Use the latest version of Chrome, Edge, Firefox or Safari. See Supported browsers and devices for how to check your version. Older browsers may not support the video formats we use.'
            },
            {
              heading: 'Test another network',
              body: "Office, school and hotel networks sometimes block YouTube or Vimeo. Try your phone's hotspot for a minute. If the video plays there, ask your IT team to allow youtube.com, vimeo.com and the academy address."
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'lesson-video',
          alt: 'Lesson page with an embedded video player above the lesson notes'
        },
        {
          type: 'text',
          html: `<h2>Common symptoms and what they mean</h2>
<table><tbody>
<tr><th>What you see</th><th>Likely cause</th><th>What to do</th></tr>
<tr><td>"Video unavailable" or "This video is private"</td><td>The embedded YouTube or Vimeo video's permissions changed</td><td>Report the lesson to us; the tutor needs to update the video link.</td></tr>
<tr><td>Endless buffering</td><td>Slow or unstable connection</td><td>Lower the quality in the player's settings, or pause for 30 seconds to let it load ahead. See [[tcSpeed|Change playback speed and captions]].</td></tr>
<tr><td>Sound but no picture</td><td>Hardware acceleration problem in the browser</td><td>Turn hardware acceleration off in your browser settings and restart it.</td></tr>
<tr><td>Video plays on your phone but not your laptop</td><td>Browser extension or outdated browser</td><td>Repeat steps 3 and 4 on the laptop.</td></tr>
<tr><td>Live session recording missing</td><td>The recording is still processing</td><td>Recordings appear within 24 hours of the session ending.</td></tr>
</tbody></table>
<h2>Live session recordings</h2>
<p>For cohort courses, recordings of live sessions are shared in the course after each session. This short changelog video shows where recordings appear, so you know where to look.</p>`
        },
        { type: 'video', youtubeId: 'EU9J2TeLoVY' },
        {
          type: 'text',
          html: `${callout('info', 'Lesson completion and video', "Some lessons only count as complete once you have watched the video. If the video will not play, you can still read the lesson notes while we fix it, and we will make sure your progress is not held back. More on progress in [[tsProgress|Progress isn't saving]].")}
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the course and lesson name, your browser and device, and a screenshot of any error. You can also read [[tcWatching|Watching lessons]] for player tips.</p>`
        }
      ]
    },
    {
      key: 'tsSignIn',
      title: "Can't sign in",
      aliases: ["Can't sign in", 'Trouble signing in'],
      icon: '🚪',
      owner: 'daniel',
      verify: '90d',
      editedDaysAgo: 22,
      tags: ['troubleshooting', 'account'],
      feedback: [143, 9],
      views: 398,
      blocks: [
        {
          type: 'text',
          html: `<p>When sign-in fails, it is rarely because the account has gone. Nine times out of ten, one of three things has happened: you are using a different sign-in method than when you joined, a different email address, or a different academy address. Find the message you see in the table below and follow the fix.</p>
<table><tbody>
<tr><th>What happens</th><th>Most likely reason</th><th>Fix</th></tr>
<tr><td>"Invalid login credentials"</td><td>Wrong password, or the account was created with Google</td><td>Try <strong>Login with Google</strong>. If you did use a password, follow [[accReset|Reset your password]].</td></tr>
<tr><td>You sign in but see no courses</td><td>You signed in with a second email address, creating a new empty account</td><td>Sign out and sign in with the address your receipt or invitation was sent to.</td></tr>
<tr><td>"Google authentication is disabled."</td><td>You are on a page that does not allow Google sign-in</td><td>Open the academy from its main address and select <strong>Log In</strong> there.</td></tr>
<tr><td>The page reloads and returns to Log In</td><td>Cookies are blocked for the academy</td><td>Allow cookies for the academy site, or try a private window. See [[tsBrowsers|Supported browsers and devices]].</td></tr>
<tr><td>No reset email arrives</td><td>Filtered as spam, or a different address</td><td>See [[tsEmails|Emails aren't arriving]].</td></tr>
</tbody></table>`
        },
        {
          type: 'screenshot',
          screenshot: 'login',
          alt: 'Log In page with email and password fields, the Forgot password? link, and the Login with Google option'
        },
        {
          type: 'text',
          html: `<h2>Check these three things first</h2>
<h3>1. The academy address</h3>
<p>Always start from the Udemy Test Academy site (udemy-test) or the link in your invitation email. Another ClassroomIO academy uses a different account list, so your email will not work there, even though the sign-in page looks similar.</p>
<h3>2. The email address</h3>
<p>Search your inbox for your enrolment receipt or invitation. The address it was sent to is the one your courses are attached to. Watch for small differences, such as a work address versus a personal one, or a dot or plus sign in a Gmail address.</p>
<h3>3. The sign-in method</h3>
<p>If you joined with <strong>Sign up with Google</strong>, always use <strong>Login with Google</strong>. Typing the same email into the password field will not work, because the account has no academy password. If you joined with a password, use the email and password fields, and choose <strong>Forgot password?</strong> if you have forgotten it.</p>
${callout('warning', "Please don't create a second account", 'Signing up again with another address gives you an empty account without your courses or certificates. If it has already happened, tell us both addresses and we will move everything to the one you want to keep.')}
<h2>Signing in on a phone</h2>
<p>If you opened the academy from a link inside an email or social app, it may have opened in that app's built-in browser, which often blocks Google sign-in. Copy the link into Safari or Chrome instead. If you have installed the academy to your home screen, see [[gsPhone|Learn on your phone]].</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the email address you're trying, the method (password or Google), and the exact error text. Never include your password.</p>`
        }
      ]
    },
    {
      key: 'tsBrowsers',
      title: 'Supported browsers and devices',
      aliases: ['Supported browsers and devices'],
      icon: '🌐',
      photo: '1573164713988-8665fc963095',
      owner: 'daniel',
      verify: 'expired',
      editedDaysAgo: 131,
      tags: ['troubleshooting', 'mobile'],
      feedback: [48, 6],
      views: 167,
      blocks: [
        {
          type: 'text',
          html: `<p>Udemy Test Academy runs entirely in your web browser, on desktop, tablet and phone. There is nothing to download, and no app store app: on a phone you can install the academy to your home screen so it opens like an app. For the smoothest experience, use a current version of a mainstream browser with JavaScript and cookies turned on.</p>
<h2>What we test on</h2>
<p>Our team tests every course release on the latest two major versions of these browsers.</p>
<table><tbody>
<tr><th>Browser</th><th>Platforms</th><th>Tested versions</th><th>Notes</th></tr>
<tr><td>Google Chrome</td><td>Windows, macOS, ChromeOS, Android</td><td>Latest two</td><td>Recommended for live sessions</td></tr>
<tr><td>Microsoft Edge</td><td>Windows, macOS</td><td>Latest two</td><td>Fully supported</td></tr>
<tr><td>Safari</td><td>macOS, iOS and iPadOS 17 or later</td><td>Latest two</td><td>Use Safari to add the academy to your iPhone home screen</td></tr>
<tr><td>Mozilla Firefox</td><td>Windows, macOS, Linux</td><td>Latest two</td><td>Fully supported</td></tr>
<tr><td>Samsung Internet</td><td>Android</td><td>Latest</td><td>Supported; Chrome recommended for installing to the home screen</td></tr>
<tr><td>Internet Explorer</td><td>Windows</td><td>Not supported</td><td>Please switch to Edge</td></tr>
</tbody></table>`
        },
        {
          type: 'chart',
          title: 'Learners by browser, last 90 days (%)',
          chart: 'pie',
          points: [
            ['Chrome', 61],
            ['Safari', 21],
            ['Edge', 9],
            ['Firefox', 5],
            ['Samsung Internet', 3],
            ['Other', 1]
          ]
        },
        {
          type: 'text',
          html: `<h2>Check your browser version</h2>
<ul>
<li><strong>Chrome:</strong> menu (three dots) → Help → About Google Chrome. Chrome updates itself and asks you to relaunch.</li>
<li><strong>Edge:</strong> menu (three dots) → Help and feedback → About Microsoft Edge.</li>
<li><strong>Firefox:</strong> menu (three lines) → Help → About Firefox.</li>
<li><strong>Safari:</strong> Safari updates with macOS or iOS. On a Mac, open Safari → About Safari; on iPhone, check Settings → General → Software Update.</li>
</ul>
<h2>Settings the academy needs</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>JavaScript turned on.</p></li>
<li data-type="taskItem" data-checked="false"><p>Cookies allowed for the academy site, so you stay signed in and your progress saves.</p></li>
<li data-type="taskItem" data-checked="false"><p>Pop-ups allowed for the academy if you use <strong>Login with Google</strong>.</p></li>
<li data-type="taskItem" data-checked="false"><p>Camera and microphone access allowed, if you join live sessions.</p></li>
</ul>
${callout('tip', 'Clearing cached data', 'If pages look broken or out of date, clear cached images and files for the academy site only, rather than your whole browser history. In Chrome, select the icon to the left of the address bar, then Site settings → Delete data. You will need to sign in again afterwards.')}`
        },
        {
          type: 'screenshot',
          screenshot: 'mobile-dashboard',
          alt: 'Student dashboard on a phone, with the navigation collapsed into a menu'
        },
        {
          type: 'text',
          html: `<h2>Phones and tablets</h2>
<p>Every lesson, exercise and certificate page adapts to small screens. For long coding exercises in courses such as React for Beginners or Data Analysis with Python, a laptop is still more comfortable, but you can read lessons, watch videos and take quizzes on your phone. See [[gsPhone|Learn on your phone]] to install it to your home screen.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with your device, operating system, browser and version. You can find all of these at once by visiting whatismybrowser.com and copying the summary.</p>`
        }
      ]
    },
    {
      key: 'tsProgress',
      title: "Progress isn't saving",
      icon: '📈',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 34,
      tags: ['troubleshooting', 'courses'],
      feedback: [61, 8],
      views: 189,
      blocks: [
        {
          type: 'text',
          html: `<p>Your progress is saved to your account on our servers, not to your device, so it should follow you from laptop to phone. When a lesson will not stay complete or your course progress looks lower than expected, it is usually one of the causes below. Your work is very rarely lost; it is almost always waiting under a different account or blocked by a rule you have not met yet.</p>
<h2>Find your situation</h2>
<h3>A lesson won't mark as complete</h3>
<p>Some lessons have a completion rule. You may need to watch the whole video, or finish the lesson's exercises first; if so, you will see a message such as "Complete all exercises to mark as complete". Scroll to the end of the lesson and check for an unfinished exercise.</p>
<h3>The next lesson is locked</h3>
<p>Many of our courses unlock lessons in order. A padlock means the previous lesson or exercise is not yet complete. Open the course outline and look for the first item without a tick.</p>
<h3>Progress shows on one device but not another</h3>
<p>You are probably signed in with a different email address on the second device. Open <strong>Settings</strong> → <strong>Profile</strong> on both and compare the <strong>Email</strong> field.</p>
<h3>An exercise submission seems to have vanished</h3>
<p>Submitted exercises appear under <strong>Exercises</strong> in the left-hand navigation. If yours shows as submitted but not graded, a tutor has not reviewed it yet. Daniel Osei's tutors grade engineering exercises within 3 business days.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'course-outline',
          alt: 'Course outline with completed lessons ticked and later lessons locked'
        },
        {
          type: 'text',
          html: `<h2>Fix a progress problem</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Refresh the course page',
              body: 'Progress is saved as you go, but the outline can show an older state if the page has been open for a long time. Refresh to load the latest.'
            },
            {
              heading: 'Confirm you are signed in with the right account',
              body: 'Check the Email field on Settings → Profile. If it is not the address your course was bought or assigned with, sign out and sign in with the correct one.'
            },
            {
              heading: 'Check your connection',
              body: 'If your connection dropped while you answered an exercise, your answers may not have reached us. Reconnect and submit again. Avoid answering long exercises in several tabs at once.'
            },
            {
              heading: 'Allow cookies for the academy',
              body: 'Blocked cookies can sign you out silently between lessons, so progress is not recorded. See Supported browsers and devices for the settings we need.'
            },
            {
              heading: 'Open My Learning',
              body: 'Go to My Learning and check the progress bar on the course card. This is the figure we use for certificates.'
            }
          ]
        },
        {
          type: 'chart',
          title: 'Causes of "progress not saving" tickets, last quarter (%)',
          chart: 'bar',
          points: [
            ['Completion rule not met yet', 44],
            ['Signed in with a different account', 27],
            ['Connection dropped during an exercise', 14],
            ['Cookies blocked', 9],
            ['Genuine fault on our side', 6]
          ]
        },
        {
          type: 'text',
          html: `${callout('important', 'Close to a certificate?', 'Certificates need every required lesson and exercise complete and 70% or more on graded exercises. If a progress problem is holding up your certificate, tell us and we will check your record by hand. See [[certDownload|Download and share your certificate]].')}
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the course name, the lesson or exercise, and roughly when you completed it. We can see your progress history and restore anything that went missing.</p>`
        }
      ]
    },
    {
      key: 'tsEmails',
      title: "Emails aren't arriving",
      icon: '📭',
      photo: '1596526131083-e8c633c948d2',
      owner: 'maya',
      verify: '90d',
      editedDaysAgo: 15,
      tags: ['troubleshooting', 'account', 'support'],
      feedback: [72, 5],
      views: 231,
      blocks: [
        {
          type: 'text',
          html: `<p>Password resets, receipts, grading results, live session reminders and certificates all reach you by email. If one does not arrive within five minutes, it has usually been filtered rather than lost. This guide shows you where to look and how to make sure future emails reach your inbox.</p>
<h2>Who our emails come from</h2>
<table><tbody>
<tr><th>Sender</th><th>What it sends</th></tr>
<tr><td><code>notify@udemytest.dev</code></td><td>Password resets, email verification, grading results, reminders and certificates</td></tr>
<tr><td><code>support@udemytest.dev</code></td><td>Replies from our support team</td></tr>
<tr><td><code>billing@udemytest.dev</code></td><td>Receipts, invoices and payment notices</td></tr>
</tbody></table>
${callout('warning', 'Look-alike addresses', 'We only send from <code>@udemytest.dev</code>. An email from a similar domain, such as udemytest-support.com, is not from us. See [[accSecurity|Keep your account secure]].')}
<h2>Quick checks</h2>
<ol>
<li>Check spam, junk, Promotions and Updates folders, and search your mailbox for <code>udemytest.dev</code>.</li>
<li>Confirm the address on <strong>Settings</strong> → <strong>Profile</strong> is the inbox you are checking.</li>
<li>For course emails such as grading results or reminders, check that the switch is on under <strong>Settings</strong> → <strong>Notifications</strong>. See [[accNotifications|Manage email notifications]].</li>
<li>Request the email again, then wait five minutes. Use only the newest link.</li>
</ol>`
        },
        {
          type: 'text',
          html: `<h2>Allow our emails in Gmail</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Rescue any filtered email',
              body: 'Open Spam, find the message from notify@udemytest.dev, and select "Report not spam". If it is in Promotions, drag it to Primary and choose to do this for future messages.'
            },
            {
              heading: 'Add us to your contacts',
              body: 'Open the message, hover over the sender name and select "Add to contacts". Gmail trusts mail from contacts.'
            },
            {
              heading: 'Create a filter',
              body: 'Select the search options icon in the search bar, enter udemytest.dev in the From field, select Create filter, then tick "Never send it to Spam" and select Create filter again.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Allow our emails in Outlook</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Check Junk Email and Other',
              body: 'Look in Junk Email, and in the Other tab if your inbox uses Focused Inbox. Mark any message from us as "Not junk" and move it to Focused.'
            },
            {
              heading: 'Add a safe sender',
              body: 'In Outlook on the web or the new Outlook, open Settings → Mail → Junk email. Under Safe senders and domains, select Add, enter udemytest.dev, and save.'
            },
            {
              heading: 'Work or school accounts',
              body: 'If your employer manages your mailbox, messages may be held in quarantine before they reach you. Ask your IT team to release messages from udemytest.dev and add the domain to the organisation allow list.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Frequently asked questions</h2>
<h3>Can you resend a receipt?</h3>
<p>Yes. Priya Nair's billing team can resend any receipt; contact support with the course name and purchase date.</p>
<h3>My certificate email never came. Is my certificate missing?</h3>
<p>No. Certificates always appear under <strong>Certificates</strong> in the left-hand navigation, whether or not the email arrived.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the address you're checking, the type of email and roughly when you expected it. We can see whether a message was delivered, bounced or blocked.</p>`
        }
      ]
    },
    {
      key: 'tsAccessibility',
      title: 'Accessibility on the academy',
      aliases: ['Accessibility on the academy'],
      icon: '♿',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 88,
      tags: ['troubleshooting', 'courses'],
      feedback: [27, 1],
      views: 58,
      blocks: [
        {
          type: 'text',
          html: `<p>Everyone should be able to learn at Udemy Test Academy, whatever device, input method or assistive technology they use. The academy works with keyboard navigation, screen readers, browser zoom and system text-size settings. Where something falls short, we want to hear about it and will help you complete your course in the meantime.</p>
<h2>Keyboard navigation</h2>
<p>You can move through the academy without a mouse. These shortcuts work across the academy and in lesson video players.</p>
<table><tbody>
<tr><th>Action</th><th>Windows and Linux</th><th>Mac</th></tr>
<tr><td>Move to the next link, button or field</td><td>Tab</td><td>Tab</td></tr>
<tr><td>Move to the previous item</td><td>Shift + Tab</td><td>Shift + Tab</td></tr>
<tr><td>Open a link or press a button</td><td>Enter</td><td>Return</td></tr>
<tr><td>Tick a checkbox or toggle a switch</td><td>Space</td><td>Space</td></tr>
<tr><td>Close a dialog or menu</td><td>Esc</td><td>Esc</td></tr>
<tr><td>Search this help center</td><td>Ctrl + K</td><td>Cmd + K</td></tr>
<tr><td>Zoom in or out</td><td>Ctrl + plus / Ctrl + minus</td><td>Cmd + plus / Cmd + minus</td></tr>
<tr><td>Play or pause a video</td><td>Space (or K on YouTube videos)</td><td>Space (or K on YouTube videos)</td></tr>
<tr><td>Skip back or forward 5 seconds</td><td>Left or right arrow</td><td>Left or right arrow</td></tr>
<tr><td>Turn captions on or off (YouTube videos)</td><td>C</td><td>C</td></tr>
<tr><td>Full screen video</td><td>F</td><td>F</td></tr>
</tbody></table>
${callout('tip', 'Tip', 'Video shortcuts only work once the player has focus. Press Tab until the player is highlighted, or select it once.')}`
        },
        {
          type: 'screenshot',
          screenshot: 'lesson-view',
          alt: 'Lesson page with the course outline on the left and lesson content on the right'
        },
        {
          type: 'text',
          html: `<h2>Captions and transcripts</h2>
<p>Every new video in our engineering and data courses has captions, and the lesson notes below each video cover the same material in text. For older videos without captions, contact us and we will send a transcript within 3 business days.</p>
<h2>Screen readers</h2>
<p>We test the academy with VoiceOver on macOS and iOS and with NVDA on Windows. Headings and landmarks let you jump between the navigation, course outline and lesson content. Exercise questions are read with their answer options, and results announce your score.</p>
<h2>Reading and visual comfort</h2>
<ul>
<li>Use browser zoom up to 200%; layouts reflow so you will not need to scroll sideways.</li>
<li>Increase your operating system's text size; the academy respects it.</li>
<li>Turn on your system's reduced-motion setting to minimise animations.</li>
</ul>
<h2>Adjustments for exercises</h2>
<p>If you need extra time on timed exercises, an alternative format, or a deadline extension in a cohort course, email support@udemytest.dev with the subject "Accessibility". You do not need to share medical details. Maya Chen's team arranges adjustments within 2 business days.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and describe the page, the assistive technology you use and what happened. Accessibility reports are always prioritised.</p>`
        }
      ]
    },
    {
      key: 'tsContact',
      title: 'Contact support',
      aliases: ['Contact support'],
      icon: '💬',
      photo: '1553877522-43269d4ea984',
      owner: 'maya',
      verify: '30d',
      editedDaysAgo: 2,
      tags: ['support', 'getting-started'],
      feedback: [118, 4],
      views: 297,
      blocks: [
        {
          type: 'text',
          html: `<p>Our Learner Success team, led by Maya Chen, answers every message from a real person. Whether you are stuck on a lesson, have a billing question for Priya Nair's team, or need a tutor's help on an exercise, here is how to reach us and how to get the quickest answer.</p>
<h2>Ways to reach us</h2>
<table><tbody>
<tr><th>Channel</th><th>Hours</th><th>Best for</th><th>Typical first reply</th></tr>
<tr><td>Live chat (Help button in the academy)</td><td>Mon–Fri, 08:00–18:00 UTC</td><td>Sign-in problems, quick questions, urgent issues</td><td>Under 5 minutes</td></tr>
<tr><td>Email: support@udemytest.dev</td><td>Monitored Mon–Fri, 08:00–18:00 UTC</td><td>Billing, refunds, data and deletion requests, anything needing attachments</td><td>Within 4 business hours</td></tr>
<tr><td>Community</td><td>Any time</td><td>Course content questions other learners can answer too</td><td>Usually within a day</td></tr>
<tr><td>Tutor feedback on exercises</td><td>Business days</td><td>Questions about a mark or a specific exercise</td><td>Within 3 business days</td></tr>
</tbody></table>
<p>Messages sent at the weekend or outside these hours are answered first thing on the next business day.</p>`
        },
        {
          type: 'chart',
          title: 'Average first reply time by channel, last 30 days (minutes)',
          chart: 'bar',
          points: [
            ['Live chat', 3],
            ['Email', 142],
            ['Community', 420],
            ['Tutor feedback', 1310]
          ]
        },
        {
          type: 'text',
          html: `<h2>What to include</h2>
<p>A complete first message usually means a complete first answer. Include as much of this as applies:</p>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>The email address on your account.</p></li>
<li data-type="taskItem" data-checked="false"><p>The course and lesson or exercise name, for example "Data Analysis with Python, Lesson 4: Cleaning data with pandas".</p></li>
<li data-type="taskItem" data-checked="false"><p>What you expected to happen and what happened instead.</p></li>
<li data-type="taskItem" data-checked="false"><p>The exact error text, or a screenshot with personal details hidden.</p></li>
<li data-type="taskItem" data-checked="false"><p>Your device, operating system, browser and version.</p></li>
<li data-type="taskItem" data-checked="false"><p>For billing questions, the purchase date and the last four digits of the card or the PayPal email.</p></li>
</ul>
${callout('warning', 'Never send', 'Your password, a reset link, a one-time code, or a full card number. We will never ask for them.')}`
        },
        {
          type: 'screenshot',
          screenshot: 'help-center-search',
          alt: 'Help center search showing suggested articles for a typed question'
        },
        {
          type: 'text',
          html: `<h2>Before you write</h2>
<p>Searching this help center often gets you an answer faster than waiting for a reply. Press Cmd + K on a Mac or Ctrl + K on Windows to search, or start with these guides:</p>
<ul>
<li>[[tsSignIn|Can't sign in]]</li>
<li>[[tsVideo|Video won't play]]</li>
<li>[[billFailed|Payment failed]]</li>
<li>[[billRefunds|Refund policy]]</li>
<li>[[certDownload|Download and share your certificate]]</li>
</ul>
<h2>Frequently asked questions</h2>
<h3>Do you offer phone support?</h3>
<p>Not at the moment. Live chat is our fastest channel, and we can arrange a video call for Teams plan admins.</p>
<h3>Can I ask for a specific tutor?</h3>
<p>Yes. Mention the tutor's name, such as Daniel Osei for engineering courses, and we will route your question to them.</p>
<h3>How do I give feedback or report a mistake in a course?</h3>
<p>Email us with the course and lesson name. Corrections are usually live within a week, and we will tell you when it is fixed.</p>`
        }
      ]
    }
  ]
};
