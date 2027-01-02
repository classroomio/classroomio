import type { HelpTopic } from '../types';

const callout = (kind: 'info' | 'tip' | 'important' | 'warning' | 'highlight', label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}:</strong> ${body}</p></div></div>`;

export const accountSecurityTopic: HelpTopic = {
  key: 'accountSecurity',
  title: 'Account and security',
  aliases: ['Account and security'],
  icon: '🔐',
  photo: '1614064641938-3bbee52942c7',
  owner: 'daniel',
  verify: '90d',
  editedDaysAgo: 12,
  tags: ['account', 'security'],
  views: 310,
  space: 'help',
  blocks: [
    {
      type: 'text',
      html: `<p>Your Udemy Test Academy account holds your enrolled courses, exercise submissions, certificates and receipts, so it is worth a few minutes to keep it in good shape. This section explains how to get back in when you forget your password, how to change the email address on your account, which emails we send you, what data we keep, and how to close your account for good.</p>
<h2>In this section</h2>
<ul>
<li>[[accReset|Reset your password]]: get a fresh link and choose a new password in under two minutes.</li>
<li>[[accEmail|Change your email address]]: move your account to a new inbox without losing progress.</li>
<li>[[accSecurity|Keep your account secure]]: a short checklist, plus how to spot phishing emails that pretend to be us.</li>
<li>[[accNotifications|Manage email notifications]]: choose which course and cohort emails reach you.</li>
<li>[[accPrivacy|Privacy and your data]]: what we store, why, and for how long.</li>
<li>[[accDelete|Delete your account]]: what happens to your certificates and purchases before you go.</li>
</ul>
${callout('highlight', 'Most asked', "Locked out right now? Start with [[accReset|Reset your password]]. If you usually click <strong>Login with Google</strong>, you do not have an academy password to reset; see [[tsSignIn|Can't sign in]] instead.")}`
    },
    {
      type: 'screenshot',
      screenshot: 'profile-settings',
      alt: 'Settings page in the student area with the Profile tab open, showing photo, full name, username, email and language fields'
    },
    {
      type: 'text',
      html: `<p>All personal settings live under <strong>Settings</strong> in the left-hand navigation of the student area: the <strong>Profile</strong> tab for your name, photo, username, email and language, and the <strong>Notifications</strong> tab for email preferences. Account security questions are owned by Daniel Osei and reviewed every quarter.</p>`
    }
  ],
  articles: [
    {
      key: 'accReset',
      title: 'Reset your password',
      aliases: ['Reset your password'],
      icon: '🔑',
      photo: '1563986768609-322da13575f3',
      owner: 'daniel',
      verify: '30d',
      editedDaysAgo: 6,
      tags: ['account', 'security', 'getting-started'],
      feedback: [128, 7],
      views: 386,
      blocks: [
        {
          type: 'text',
          html: `<p>If you signed up with an email address and password, you can reset your password yourself at any time from the sign-in page. The whole flow usually takes less than two minutes, and nothing in your account changes except the password: your courses, progress, exercise marks and certificates stay exactly where they were.</p>
${callout('important', 'Before you start', 'If you normally sign in with <strong>Login with Google</strong>, your academy account does not have its own password. Resetting it here will not change your Google password. Use the Google button instead, or manage your password at myaccount.google.com.')}
<h2>Reset your password</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the academy sign-in page',
              body: 'Go to the Udemy Test Academy site (udemy-test) and select Log In in the top right. Use the same academy address you used when you joined, so you reach the right account.'
            },
            {
              heading: 'Select "Forgot password?"',
              body: 'The link sits just under the password field. Enter the email address you registered with and submit the form. For privacy, the page shows the same confirmation whether or not that address has an account.'
            },
            {
              heading: 'Open the newest reset email',
              body: 'Look for an email from Udemy Test Academy with the subject about resetting your password. It normally arrives within a minute. If you requested more than one, use only the most recent message; earlier links stop working.'
            },
            {
              heading: 'Choose a new password',
              body: 'The link opens a form for your new password. It must be at least 8 characters and no more than 72 bytes. A passphrase of four or five unrelated words is easy to remember and hard to guess. Avoid reusing a password from another site.'
            },
            {
              heading: 'Log in with the new password',
              body: 'Return to Log In and sign in with your email and the new password. If your password manager offers to update the saved entry, accept it so it does not autofill the old one next time.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'forgot-password',
          alt: 'Forgot password form asking for the email address linked to the account'
        },
        {
          type: 'text',
          html: `<h2>If the reset email does not arrive</h2>
<ul>
<li>Wait two or three minutes, then check your spam, junk and Promotions folders.</li>
<li>Make sure you typed the address you registered with. Many learners have a work and a personal address; try the other one.</li>
<li>Add <code>notify@udemytest.dev</code> to your contacts or safe senders list, then request a new link. Step-by-step instructions for Gmail and Outlook are in [[tsEmails|Emails aren't arriving]].</li>
<li>If your company enrolled you through a Teams plan, its mail filters may quarantine external messages. Ask your IT team to release messages from <code>udemytest.dev</code>.</li>
</ul>
<h2>Frequently asked questions</h2>
<h3>How long is a reset link valid?</h3>
<p>Reset links expire after one hour and can be used once. If yours has expired or says it is invalid, simply request a new one.</p>
<h3>I reset my password but still can't log in. What now?</h3>
<p>Clear the saved password in your browser or password manager, then type the new password manually. If you see a message that email-and-password sign-in is unavailable, the account was created with Google; use <strong>Login with Google</strong>.</p>
<h3>Can support reset my password for me?</h3>
<p>No. For your security, nobody at the academy can see or set your password, and we will never ask you to send it to us. We can confirm which email address your account uses and whether it was created with Google.</p>
<hr>
<p><strong>If this didn't help:</strong> see [[tsSignIn|Can't sign in]] for other sign-in problems, or [[tsContact|contact support]] with the email address you tried and the time you requested the link.</p>`
        }
      ]
    },
    {
      key: 'accEmail',
      title: 'Change your email address',
      aliases: ['Change your email address'],
      icon: '📧',
      owner: 'daniel',
      verify: null,
      editedDaysAgo: 41,
      tags: ['account'],
      feedback: [54, 4],
      views: 142,
      blocks: [
        {
          type: 'text',
          html: `<p>You can move your Udemy Test Academy account to a new email address without losing anything. Your enrolments, progress, exercise marks, certificates and purchase history all follow the account, not the address. Certificates you already earned keep the same verification link.</p>
<h2>Change your email in Settings</h2>
<ol>
<li>Sign in and open <strong>Settings</strong> from the left-hand navigation. The <strong>Profile</strong> tab opens first.</li>
<li>In the <strong>Email</strong> field, replace your current address with the new one.</li>
<li>Use the email-change action next to the field. Saving your other profile fields with <strong>Save changes</strong> does not change your email on its own.</li>
<li>Open the verification message we send to the <em>new</em> address and follow the link inside. The change takes effect only after you confirm it.</li>
<li>Sign out and sign back in with the new address to check that everything works.</li>
</ol>`
        },
        {
          type: 'screenshot',
          screenshot: 'profile-settings',
          alt: 'Profile tab in Settings with the Email field and the email-change action beside it'
        },
        {
          type: 'text',
          html: `${callout('tip', 'Tip', 'Change your address <strong>before</strong> you lose access to the old inbox, for example before leaving a job. If the old address is already gone, contact support from the new address and we will help you verify ownership.')}
<h2>Things to know</h2>
<table><tbody>
<tr><th>Situation</th><th>What happens</th></tr>
<tr><td>You signed up with Google</td><td>Your academy email follows your Google account. To use another address, sign up again with that address and ask support to move your enrolments across.</td></tr>
<tr><td>Your employer enrolled you on a Teams plan</td><td>Your team admin may need to update the seat as well. Tell them your new address so cohort reminders and reports keep reaching you.</td></tr>
<tr><td>The new address already has an account</td><td>The change is refused, because each address can belong to one account. Contact support if you want two accounts merged.</td></tr>
<tr><td>You don't receive the verification email</td><td>Check spam and allow <code>notify@udemytest.dev</code>, then try again. See [[tsEmails|Emails aren't arriving]].</td></tr>
</tbody></table>
<h2>Will my receipts and certificates change?</h2>
<p>Future receipts go to the new address. Past receipts are not re-sent automatically, but Priya Nair's billing team can resend any of them on request. Certificates show your <strong>Full Name</strong>, not your email, so they are unaffected.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] from the address you want to use, and include the old address so we can find your account.</p>`
        }
      ]
    },
    {
      key: 'accSecurity',
      title: 'Keep your account secure',
      icon: '🛡️',
      photo: '1550751827-4bd374c3f58b',
      owner: 'daniel',
      verify: '90d',
      editedDaysAgo: 19,
      tags: ['security', 'account'],
      feedback: [87, 2],
      views: 205,
      blocks: [
        {
          type: 'text',
          html: `<p>Most account problems we see are not clever attacks. They are reused passwords and convincing fake emails. A few habits close almost all of those gaps. Work through this checklist once, and you will rarely have to think about it again.</p>
<h2>Security checklist</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Use a password you don't use anywhere else, at least 12 characters long.</p></li>
<li data-type="taskItem" data-checked="false"><p>Save it in a password manager instead of a notes app or spreadsheet.</p></li>
<li data-type="taskItem" data-checked="false"><p>Or skip passwords entirely with <strong>Login with Google</strong>, and turn on 2-Step Verification in your Google account.</p></li>
<li data-type="taskItem" data-checked="false"><p>Check that the email on your <strong>Profile</strong> tab is one you still control.</p></li>
<li data-type="taskItem" data-checked="false"><p>Sign out when you finish on a shared or library computer.</p></li>
<li data-type="taskItem" data-checked="false"><p>Keep your browser and operating system up to date.</p></li>
</ul>
<p>The chart below shows why this matters: almost six in ten account takeovers we handled this year started with a password that had already leaked from another site.</p>
<h2>Use a password manager</h2>
<p>A password manager creates long random passwords and fills them in for you, so you only remember one main password. The managers built into Chrome, Safari (iCloud Keychain), Edge and Firefox are all good choices, as are standalone apps such as 1Password or Bitwarden. A useful side effect: a password manager only autofills on the real academy address, so it quietly refuses to fill your password on a look-alike phishing site.</p>`
        },
        {
          type: 'chart',
          title: 'Causes of account takeovers reported to us in 2026 (%)',
          chart: 'donut',
          points: [
            ['Password reused from another site', 58],
            ['Clicked a phishing link', 24],
            ['Left signed in on a shared computer', 12],
            ['Other', 6]
          ]
        },
        {
          type: 'text',
          html: `<h2>Sign in with Google</h2>
<p>If you prefer not to manage another password, choose <strong>Sign up with Google</strong> when you create your account, or <strong>Login with Google</strong> afterwards. Your Google account then protects your academy account, including any 2-Step Verification you have set up there. The academy never sees your Google password. To turn on 2-Step Verification, open myaccount.google.com, go to the security section and follow the steps under "How you sign in to Google".</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'login',
          alt: 'Academy Log In page with email and password fields, the Forgot password? link and the Login with Google button'
        },
        {
          type: 'text',
          html: `<p>Once it is on, Google asks for a second step, such as a prompt on your phone, when someone signs in from a new device. That second step protects your academy account too.</p>
<h2>Spot phishing emails</h2>
<p>We only send email from <code>udemytest.dev</code> addresses, and we never ask for your password, a one-time code or card details by email or chat. Here is how real messages compare with common fakes we have seen reported by learners.</p>
<table><tbody>
<tr><th>What you see</th><th>Real or fake?</th><th>Why</th></tr>
<tr><td>"Your certificate for React for Beginners is ready" from notify@udemytest.dev</td><td>Real</td><td>Correct sender domain, and the link opens your <strong>Certificates</strong> page after sign-in.</td></tr>
<tr><td>"Your Pro plan was suspended, confirm your card within 24 hours" from billing@udemytest-support.com</td><td>Fake</td><td>Wrong domain and false urgency. Billing problems appear in your account and are handled by Priya Nair's team, never by a card-entry link.</td></tr>
<tr><td>"Reply with your password so Maya can restore your progress"</td><td>Fake</td><td>No one at the academy will ever ask for your password.</td></tr>
<tr><td>A reset email you didn't request</td><td>Real, but not from you</td><td>Someone typed your address. Ignore it; your password stays the same unless the link is used.</td></tr>
<tr><td>"You've won a free Teams plan, download the attached invoice.zip"</td><td>Fake</td><td>We never send attachments that need to be opened or unzipped.</td></tr>
</tbody></table>
${callout('warning', 'If you clicked a suspicious link', 'Reset your password straight away using [[accReset|Reset your password]], change it anywhere else you reused it, and forward the email to support@udemytest.dev so we can warn other learners.')}
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|Contact support]] and mention "security" in the subject; Daniel Osei's team prioritises these.</p>`
        }
      ]
    },
    {
      key: 'accNotifications',
      title: 'Manage email notifications',
      icon: '🔔',
      owner: 'maya',
      verify: '180d',
      editedDaysAgo: 58,
      tags: ['account', 'support'],
      feedback: [33, 5],
      views: 118,
      blocks: [
        {
          type: 'text',
          html: `<p>The academy sends emails when something needs your attention: an exercise is graded, a live session is about to start, a cohort goal is due, or you earn a certificate. You decide which of these optional emails you receive. Account and security emails, such as password resets, email-change verification and receipts, always go out because you need them to use your account.</p>
<h2>Change your email preferences</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open Settings',
              body: 'Sign in and select Settings in the left-hand navigation of the student area.'
            },
            {
              heading: 'Go to the Notifications tab',
              body: 'The tab sits next to Profile. The page is titled "Your email preferences" and applies to emails sent to you by Udemy Test Academy.'
            },
            {
              heading: 'Turn categories on or off',
              body: 'Switches are grouped under Course and Cohort. Turn off anything you do not want to receive by email.'
            },
            {
              heading: 'Save your choices',
              body: 'Select Save personal preferences. A confirmation appears when your preferences are saved. Changes apply to the next email we send.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>What each switch controls</h2>
<table><tbody>
<tr><th>Switch</th><th>Section</th><th>You get an email when</th><th>Our advice</th></tr>
<tr><td>Grading results</td><td>Course</td><td>A tutor grades or updates one of your exercise submissions.</td><td>Keep on, so you see feedback while the lesson is fresh.</td></tr>
<tr><td>Course announcements and comments</td><td>Course</td><td>Someone posts or comments on a course newsfeed.</td><td>Turn off if you're in many courses and check them weekly instead.</td></tr>
<tr><td>Exercise assigned</td><td>Course</td><td>An exercise is assigned to you or a tutor sends a reminder.</td><td>Keep on.</td></tr>
<tr><td>Live session reminders and updates</td><td>Course</td><td>A live session is coming up or its time or link changes.</td><td>Keep on for cohort courses.</td></tr>
<tr><td>Course completion and certificates</td><td>Course</td><td>You complete a course and earn a certificate.</td><td>Keep on; the email includes your verification link.</td></tr>
<tr><td>Cohort goal reminders</td><td>Cohort</td><td>A cohort learning goal is coming up or overdue.</td><td>Keep on if you're in a cohort with deadlines.</td></tr>
</tbody></table>
${callout('info', 'Good to know', "The academy can also switch an email off for everyone. If a switch is on for you but the email never arrives, the academy may have disabled that category, or the message may be filtered. See [[tsEmails|Emails aren't arriving]].")}
<h2>Frequently asked questions</h2>
<h3>Can I stop all emails?</h3>
<p>You can turn off every optional switch. Required emails, such as receipts and password resets, cannot be turned off while you have an account.</p>
<h3>Do these switches affect notifications inside the academy?</h3>
<p>No. They only control email. Announcements, comments and grades still appear in your courses.</p>
<h3>I'm on a Teams plan. Can my manager see my preferences?</h3>
<p>No. Your team admin sees your progress and completions, not your email settings.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and tell us which email you expected and roughly when.</p>`
        }
      ]
    },
    {
      key: 'accPrivacy',
      title: 'Privacy and your data',
      aliases: ['Privacy and your data'],
      icon: '🗂️',
      photo: '1526374965328-7f61d4dc18c5',
      owner: 'admin',
      verify: 'expired',
      editedDaysAgo: 147,
      tags: ['policy', 'account', 'security'],
      feedback: [41, 6],
      views: 96,
      blocks: [
        {
          type: 'text',
          html: `<p>We collect only what we need to teach you, issue your certificates, take payments and keep the academy safe. This page summarises what we store and for how long, in plain language. It sits alongside our full privacy policy, which is the legal reference if the two ever differ.</p>
<h2>What we store and for how long</h2>
<table><tbody>
<tr><th>Data</th><th>Why we keep it</th><th>Retention</th></tr>
<tr><td>Name, email, username, profile photo, language</td><td>To run your account and show your name on certificates and Community posts</td><td>While your account is open; deleted within 30 days of account deletion</td></tr>
<tr><td>Enrolments, lesson progress, exercise answers and marks</td><td>To track progress, award certificates and let tutors give feedback</td><td>While your account is open; deleted within 30 days of account deletion</td></tr>
<tr><td>Certificates and verification records</td><td>So employers can verify a certificate you share</td><td>Kept for 7 years, unless you ask us to revoke them when you delete your account</td></tr>
<tr><td>Community posts and comments</td><td>To keep discussions readable for other learners</td><td>Until you delete them; anonymised when you delete your account</td></tr>
<tr><td>Purchase records and invoices</td><td>Tax and accounting law</td><td>7 years after the purchase, even if you delete your account</td></tr>
<tr><td>Card details</td><td>Payments</td><td>Never stored by us; held by our payment provider</td></tr>
<tr><td>Sign-in logs (time, IP address, browser)</td><td>Security and fraud prevention</td><td>90 days</td></tr>
<tr><td>Support conversations</td><td>To help with follow-up questions</td><td>24 months after the conversation closes</td></tr>
</tbody></table>`
        },
        {
          type: 'chart',
          title: 'Data requests completed in 2026, by type',
          chart: 'donut',
          points: [
            ['Copy of my data', 64],
            ['Account deletion', 41],
            ['Correct my details', 23],
            ['Revoke a certificate', 5]
          ]
        },
        {
          type: 'text',
          html: `<p>The chart above shows the data requests learners sent us this year; the median request was completed in 3 days.</p>
<h2>Who can see your information</h2>
<ul>
<li><strong>Tutors</strong> in your courses see your name, progress and exercise submissions so they can grade and support you.</li>
<li><strong>Other learners</strong> see your name and photo only where you post, for example in <strong>Community</strong>.</li>
<li><strong>Your team admin</strong>, if your employer bought a Teams plan, sees your enrolments, progress and completions for courses on that plan.</li>
<li><strong>Service providers</strong> that host the academy, deliver email and process payments, under contracts that limit use to providing the service.</li>
</ul>
<p>We do not sell your personal data and do not use it for third-party advertising.</p>
${callout('tip', 'Your rights', 'You can ask for a copy of your data, ask us to correct it, or ask us to delete it. Email support@udemytest.dev with the subject "Data request". We reply within 4 business hours and complete requests within 30 days.')}
<h2>Frequently asked questions</h2>
<h3>Can I download my data?</h3>
<p>Yes. Send a data request and we will email you a download link containing your profile, enrolments, progress, exercise submissions and certificate list.</p>
<h3>Where is my data stored?</h3>
<p>The academy is hosted on ClassroomIO's infrastructure. Our full privacy policy lists the regions and sub-processors.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]]; privacy questions are answered by Elon Gates, our academy admin.</p>`
        }
      ]
    },
    {
      key: 'accDelete',
      title: 'Delete your account',
      aliases: ['Delete your account'],
      icon: '🗑️',
      owner: 'admin',
      verify: null,
      editedDaysAgo: 73,
      tags: ['account', 'policy'],
      feedback: [19, 3],
      views: 64,
      blocks: [
        {
          type: 'text',
          html: `<p>You can ask us to delete your Udemy Test Academy account at any time. Because deletion is permanent and affects certificates and purchases, we handle it through a short, confirmed request rather than a single button.</p>
${callout('warning', 'This cannot be undone', 'Deleting your account permanently removes your enrolments, progress, exercise submissions and marks. Paid courses are not refunded on deletion and cannot be restored later. If you only want fewer emails, change your [[accNotifications|email notifications]] instead.')}
<h2>Before you delete</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Download every certificate you want to keep from <strong>Certificates</strong>. See [[certDownload|Download and share your certificate]].</p></li>
<li data-type="taskItem" data-checked="false"><p>Cancel any Pro subscription so you are not charged again.</p></li>
<li data-type="taskItem" data-checked="false"><p>Save any receipts you need for expenses.</p></li>
<li data-type="taskItem" data-checked="false"><p>If you're on a Teams plan, tell your team admin; they can free your seat for a colleague.</p></li>
<li data-type="taskItem" data-checked="false"><p>If you bought a course recently, check whether a refund applies first: see [[billRefunds|Refund policy]].</p></li>
</ul>
<h2>How to request deletion</h2>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Email us from your account address',
              body: 'Send an email to support@udemytest.dev from the address on your account, with the subject "Delete my account". Sending from that address is how we confirm the request is yours.'
            },
            {
              heading: 'Tell us about certificates',
              body: 'Say whether you want your certificates kept verifiable (so employers can still check them) or revoked. If you do not say, we keep them verifiable.'
            },
            {
              heading: 'Confirm the request',
              body: 'We reply within 4 business hours with a summary of what will be deleted and ask you to confirm. Nothing is deleted until you reply.'
            },
            {
              heading: 'We delete your account',
              body: 'Your account is closed immediately after you confirm, and your personal data is erased from our systems within 30 days. We send a final email when it is done.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>What stays after deletion</h2>
<p>Purchase records stay for 7 years because tax law requires it. Community posts remain so threads still make sense, but your name and photo are replaced with "Former learner". Full details are in [[accPrivacy|Privacy and your data]].</p>
<h2>Frequently asked questions</h2>
<h3>Can I come back later?</h3>
<p>Yes, you can sign up again with the same email, but you start with a new, empty account.</p>
<h3>I changed my mind during the 30 days. Can you restore my account?</h3>
<p>No. Once you confirm, access is removed straight away and we cannot restore courses or progress.</p>
<hr>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]]; Elon Gates handles every deletion request personally.</p>`
        }
      ]
    }
  ]
};
