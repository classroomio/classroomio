import type { HelpTopic } from '../types';

type CalloutKind = 'info' | 'tip' | 'important' | 'warning' | 'highlight';

const callout = (kind: CalloutKind, label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}:</strong> ${body}</p></div></div>`;

export const certificatesTopic: HelpTopic = {
  key: 'certTopic',
  title: 'Certificates',
  aliases: ['Certificates'],
  icon: '🏅',
  photo: '1523240795612-9a054b0db644',
  owner: 'maya',
  verify: '90d',
  editedDaysAgo: 12,
  tags: ['certificates'],
  views: 386,
  space: 'help',
  blocks: [
    {
      type: 'text',
      html: `<p>Every course at Udemy Test Academy ends with something you can keep: a certificate with your name, the course title, the date you finished and a unique verification code. Employers, clients and universities can check that code on our public verification page in a few seconds, without creating an account.</p>
<p>To earn one, complete every required lesson and exercise in the course and score <strong>70% or higher</strong> on each graded exercise. Your certificate then appears under <strong>Certificates</strong> in the student area, ready to download and share.</p>
<h2>In this section</h2>
<ul>
<li>[[certEarn|Earn a certificate]]: the exact rules, and how to see what is left to finish.</li>
<li>[[certDownload|Download and share your certificate]]: get the file, print it, or send the verification link.</li>
<li>[[certLinkedIn|Add your certificate to LinkedIn]]: a field-by-field guide to the "Add license or certification" form.</li>
<li>[[certVerify|Verify a certificate]]: for employers and recruiters checking a candidate's credential.</li>
<li>[[certName|Fix the name on a certificate]]: correct a typo or show your full legal name.</li>
<li>[[certFaq|Certificate FAQ]]: expiry, revoked certificates, learning paths and more.</li>
</ul>`
    },
    {
      type: 'text',
      html: callout(
        'highlight',
        'Most asked',
        'I finished the course but there is no certificate. Nine times out of ten an exercise is still waiting for a grade or scored under 70%. Open the course and check the progress bar first, then see [[certEarn|Earn a certificate]].'
      )
    },
    {
      type: 'text',
      html: '<p>This short video from the ClassroomIO team shows what a course certificate looks like and where it appears once you complete a course.</p>'
    },
    { type: 'video', youtubeId: '26SAFU4LLog' },
    {
      type: 'screenshot',
      screenshot: 'certificate',
      alt: 'A completed course certificate with the learner name, course title, issue date and verification QR code'
    }
  ],
  articles: [
    {
      key: 'certEarn',
      title: 'Earn a certificate',
      aliases: ['Earn a certificate'],
      icon: '🎯',
      photo: '1434030216411-0b793f4b4173',
      owner: 'maya',
      verify: '30d',
      editedDaysAgo: 6,
      tags: ['certificates', 'courses'],
      feedback: [118, 7],
      views: 342,
      blocks: [
        {
          type: 'text',
          html: `<p>A certificate is issued automatically the moment you meet a course's completion rules. You do not need to apply for it or wait for a tutor to approve it. This article explains the rules, how to see exactly what is left, and what to do when the numbers look right but nothing appears.</p>
<h2>The three rules</h2>
<p>Every certificate course at Udemy Test Academy uses the same requirements:</p>
<ol>
<li><strong>Complete every required lesson.</strong> Most lessons count as complete when you mark them as complete. Some video lessons complete on their own and say "This lesson completes when you watch enough of the video", so skipping through the video will not count.</li>
<li><strong>Submit every required exercise.</strong> Optional items, such as bonus reading or practice quizzes, do not count towards the certificate.</li>
<li><strong>Score 70% or higher on each graded exercise.</strong> If you score lower, you can retake the exercise; your best graded attempt is the one that counts.</li>
</ol>
<p>Some courses also have a <strong>course completion deadline</strong>, which is shown on the course page. Work finished after that date does not count towards the certificate, so plan ahead if your course has one.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the course from My Learning',
              body: 'Go to My Learning in the sidebar and select the course card. The course opens on its first unfinished lesson.'
            },
            {
              heading: 'Check your progress',
              body: 'The course outline lists every lesson and exercise. Finished items show a check mark. Anything without one, or showing a lock, still needs your attention.'
            },
            {
              heading: 'Look at your exercise marks',
              body: 'Open Exercises in the sidebar to see every exercise across your courses with its status and score. Anything under 70% on a graded exercise needs another attempt.'
            },
            {
              heading: 'Open the Certificate tab',
              body: 'When everything is complete and passed, the course Certificate tab shows "Congrats! your certificate is ready" with a Download Certificate button.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'course-progress',
          alt: 'Course page with the progress bar and outline showing completed and remaining lessons'
        },
        {
          type: 'text',
          html: `<h2>Exercises waiting for a grade</h2>
<p>Multiple-choice and checkbox questions are graded instantly. Written answers and file uploads are graded by a tutor, and until they are, the exercise shows as submitted but not graded. It cannot count towards your certificate yet.</p>
<p>Our tutors grade within <strong>3 business days</strong> of submission. Engineering courses such as React for Beginners are graded by Daniel Osei's tutor team, who usually return marks within 48 hours. You get an email when your mark and feedback are ready. See [[tcGrading|how exercises are graded]] for more detail.</p>
${callout('tip', 'Tip', 'If your course uses sequential progression, later lessons stay locked until you finish the earlier ones. Work through the outline in order and the locks open as you go.')}
<h2>Typical time to a certificate</h2>
<p>Most learners study a few evenings a week. Here is the median number of days between enrolling and earning a certificate on our most popular courses over the last quarter.</p>`
        },
        {
          type: 'chart',
          title: 'Median days from enrollment to certificate',
          chart: 'bar',
          points: [
            ['Customer Support Academy', 12],
            ['React for Beginners', 21],
            ['Product Management Foundations', 28],
            ['Data Analysis with Python', 34]
          ]
        },
        {
          type: 'text',
          html: `<h2>When the Certificate tab says "Certificates not available"</h2>
<p>A small number of courses, mostly free taster courses, do not include a certificate. The Certificate tab then shows <strong>Certificates not available</strong> with a <strong>Request certificate</strong> button. Selecting it lets our academy team know you would like one; the button changes to <strong>Requested</strong> and you only need to ask once per course.</p>
<h2>Frequently asked questions</h2>
<h3>Do I need to finish the course in one go?</h3>
<p>No. Your progress is saved after every lesson, on any device, so you can stop and continue whenever you like.</p>
<h3>I retook an exercise and scored lower. Do I lose my pass?</h3>
<p>No. Your best graded attempt is the one that counts.</p>
<h3>Can I get a certificate for a cohort course?</h3>
<p>Yes. Cohort courses follow the same rules, plus any live sessions your tutor marks as required.</p>
<hr>
<p><strong>If this didn't help:</strong> if you believe you met every rule and still see no certificate, [[tsContact|contact support]] with the course name. Maya Chen's Learner Success team will check your completion record, usually within 4 business hours.</p>`
        }
      ]
    },
    {
      key: 'certDownload',
      title: 'Download and share your certificate',
      aliases: ['Download and share your certificate', 'Download your certificate'],
      icon: '📥',
      owner: 'maya',
      verify: '90d',
      editedDaysAgo: 19,
      tags: ['certificates'],
      feedback: [96, 4],
      views: 288,
      blocks: [
        {
          type: 'text',
          html: `<p>Once you have earned a certificate, you can download it as often as you like, print it, and share it with anyone. Each certificate carries a QR code and an 8-character verification code so whoever receives it can confirm it is genuine.</p>
<h2>Find your certificates</h2>
<p>There are two ways in:</p>
<ul>
<li>Select <strong>Certificates</strong> in the student sidebar to see every course and learning path you have completed, each with an <strong>Earned on</strong> date. Use the search box if your list is long.</li>
<li>Or open <strong>My Learning</strong> and select <strong>View Completed Courses</strong> at the top of the page.</li>
</ul>
<p>Select a card to open that course's certificate.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'certificate',
          alt: 'Course Certificate tab with a completed certificate preview and the Download Certificate button'
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the course certificate',
              body: 'From Certificates, select the course card. You land on the course Certificate tab with a preview of your certificate.'
            },
            {
              heading: 'Select Download Certificate',
              body: 'The certificate downloads as a PDF. Learning path certificates can be downloaded as a PDF or a PNG image.'
            },
            {
              heading: 'Find the file',
              body: 'Check your browser Downloads folder. On an iPhone, open the Files app and look in Downloads; on Android, open Files by Google or your Downloads app.'
            },
            {
              heading: 'Share or print it',
              body: 'Attach the PDF to an email or job application, upload it to LinkedIn, or print it on A4 or US Letter paper in landscape orientation.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Share a verification link instead of a file</h2>
<p>Files can be edited; verification links cannot. When you apply for a job, the most convincing thing you can share is the link to your certificate's verification page:</p>
<p><code>https://udemy-test.classroomio.com/verify?code=7KQM-4XH2</code></p>
<p>Replace <code>7KQM-4XH2</code> with the code printed under the QR code on your certificate. The page shows your name, the course, the issue date and a <strong>Valid certificate</strong> status, and anyone can open it without signing in. See [[certVerify|Verify a certificate]] for what the recipient sees.</p>
${callout('tip', 'Tip', 'Put the verification link in the "Credential URL" field on LinkedIn. Recruiters can then confirm your certificate with one click. The full walkthrough is in [[certLinkedIn|Add your certificate to LinkedIn]].')}
<h2>Printing tips</h2>
<table><tbody>
<tr><th>Setting</th><th>Recommended value</th></tr>
<tr><td>Orientation</td><td>Landscape</td></tr>
<tr><td>Paper</td><td>A4 or US Letter, 160 gsm or heavier for framing</td></tr>
<tr><td>Scale</td><td>Fit to page (100% can crop the border on some printers)</td></tr>
<tr><td>Colour</td><td>Colour, best quality, so the QR code scans reliably</td></tr>
</tbody></table>`
        },
        {
          type: 'text',
          html: `<h2>If the download button is missing or does nothing</h2>
<ul>
<li><strong>No button at all:</strong> you may not have met every requirement yet. Check [[certEarn|Earn a certificate]].</li>
<li><strong>The button spins but no file appears:</strong> your browser may be blocking downloads from the site. Allow downloads for <code>udemy-test.classroomio.com</code> and try again, or try a different browser.</li>
<li><strong>The certificate shows "Revoked":</strong> a revoked certificate cannot be downloaded. This is rare and usually follows an academic integrity review; contact us if you think it is a mistake.</li>
<li><strong>The certificate shows "Expired":</strong> you can still download it. A small number of compliance-style courses issue certificates that are valid for a fixed period.</li>
</ul>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the course name and the browser and device you are using.</p>`
        }
      ]
    },
    {
      key: 'certLinkedIn',
      title: 'Add your certificate to LinkedIn',
      icon: '💼',
      photo: '1517245386807-bb43f82c33c4',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 41,
      tags: ['certificates'],
      feedback: [154, 6],
      views: 231,
      blocks: [
        {
          type: 'text',
          html: `<p>Adding your certificate to the <strong>Licenses &amp; certifications</strong> section of your LinkedIn profile is one of the best ways to show what you have learned. Learners who add one tell us it comes up regularly in interviews, especially for React for Beginners and Data Analysis with Python.</p>
<p>Before you start, open your certificate from <strong>Certificates</strong> in the student area and keep it on screen. You will copy the verification code and the issue date from it.</p>
<h2>Open the LinkedIn form</h2>
<ol>
<li>On LinkedIn, go to your profile.</li>
<li>Select <strong>Add profile section</strong>, then <strong>Recommended</strong>, then <strong>Add licenses &amp; certifications</strong>.</li>
<li>If you already have the section, select the <strong>+</strong> icon next to <strong>Licenses &amp; certifications</strong> instead.</li>
</ol>
<p>LinkedIn moves these menus around from time to time; if the wording differs, look for "licenses" in the profile section list.</p>
<h2>What to enter in each field</h2>`
        },
        {
          type: 'text',
          html: `<table><tbody>
<tr><th>LinkedIn field</th><th>What to enter</th><th>Example</th></tr>
<tr><td>Name</td><td>The course title exactly as printed on your certificate</td><td>Data Analysis with Python</td></tr>
<tr><td>Issuing organization</td><td>Type the academy name and pick it if LinkedIn suggests it; otherwise leave it as plain text</td><td>Udemy Test Academy</td></tr>
<tr><td>Issue date</td><td>The month and year from the certificate (also shown as "Earned on" in Certificates)</td><td>November 2026</td></tr>
<tr><td>Expiration date</td><td>Leave empty. Our course certificates do not expire, unless your certificate shows an expiry date</td><td>(empty)</td></tr>
<tr><td>Credential ID</td><td>The 8-character verification code printed under the QR code</td><td>7KQM-4XH2</td></tr>
<tr><td>Credential URL</td><td>Your verification link, with your own code at the end</td><td>https://udemy-test.classroomio.com/verify?code=7KQM-4XH2</td></tr>
<tr><td>Skills</td><td>Up to five skills the course taught. Pick ones that match the course outline</td><td>Python, pandas, Data visualization</td></tr>
<tr><td>Media</td><td>Optional. Upload the PDF or PNG you downloaded so it shows as a thumbnail</td><td>certificate.pdf</td></tr>
</tbody></table>
${callout('important', 'Important', 'Use the verification code, not the certificate ID. Course certificates print both; only the 8-character code in the format XXXX-XXXX works on our verification page.')}`
        },
        {
          type: 'screenshot',
          screenshot: 'certificate',
          alt: 'Certificate with the verification code and QR code visible in the corner'
        },
        {
          type: 'text',
          html: `<h2>Save and share</h2>
<p>Select <strong>Save</strong>. LinkedIn then asks whether you want to share the update with your network. A short post works well: say what you learned, what you built along the way, and thank your tutor if they helped. Daniel Osei and the engineering tutors are always happy to be tagged.</p>
<h2>Check that it worked</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>The certificate appears under Licenses &amp; certifications on your profile.</p></li>
<li data-type="taskItem" data-checked="false"><p>A <strong>Show credential</strong> button appears under it.</p></li>
<li data-type="taskItem" data-checked="false"><p>Selecting Show credential opens our verification page with a <strong>Valid certificate</strong> status and your name.</p></li>
</ul>
<h2>Frequently asked questions</h2>
<h3>Show credential opens "We couldn't find that certificate".</h3>
<p>The code in the Credential URL is mistyped. Codes have 8 characters, are not case-sensitive and never contain the letters I, L or O or the digits 0 and 1, so if your URL contains any of those, a character was misread. Copy the code again from the certificate, then edit the LinkedIn entry and save.</p>
<h3>Should I add a learning path certificate too?</h3>
<p>Yes. Add the path as its own entry and use its name, for example "Frontend Developer Path". Learning path certificates do not work on the verification page yet, so leave Credential URL empty and upload the certificate file under Media instead.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and include a screenshot of the LinkedIn form.</p>`
        }
      ]
    },
    {
      key: 'certVerify',
      title: 'Verify a certificate',
      aliases: ['Verify a certificate'],
      icon: '🔎',
      photo: '1450101499163-c8848c66ca85',
      owner: 'admin',
      verify: '180d',
      editedDaysAgo: 63,
      tags: ['certificates', 'policy'],
      feedback: [37, 2],
      views: 94,
      blocks: [
        {
          type: 'text',
          html: `<p>This page is for employers, recruiters, admissions teams and anyone else who has received a Udemy Test Academy certificate and wants to confirm it is genuine. Verification is free, public and takes under a minute. You do not need an account.</p>
<h2>Two ways to verify</h2>
<h3>Scan the QR code</h3>
<p>Every course certificate has a QR code. Scan it with your phone camera and it opens the certificate's verification page directly.</p>
<h3>Enter the code</h3>
<p>Under the QR code is an 8-character code in the format <code>XXXX-XXXX</code>, for example <code>7KQM-4XH2</code>.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the verification page',
              body: 'Go to https://udemy-test.classroomio.com/verify. The page is titled "Verify a certificate".'
            },
            {
              heading: 'Enter the code',
              body: 'Type the 8-character code from the certificate into the Certificate code box. Codes are not case-sensitive, and the hyphen is optional.'
            },
            {
              heading: 'Select Verify',
              body: 'The page shows the certificate status, the name of the person it was issued to, the course title, the issue date and the expiry date if there is one.'
            },
            {
              heading: 'Compare with what you were given',
              body: 'Check that the name and course on the page match the certificate or CV in front of you. The verification page is the source of truth; a PDF can be altered, the page cannot.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>What each result means</h2>
<table><tbody>
<tr><th>Result</th><th>What it means</th><th>What to do</th></tr>
<tr><td>Valid certificate</td><td>We issued this certificate and it is currently valid.</td><td>Nothing; the credential is genuine.</td></tr>
<tr><td>Expired on (date)</td><td>The certificate was genuine, but its validity period has ended. This only applies to the few courses with time-limited certificates.</td><td>Ask the holder whether they have renewed it.</td></tr>
<tr><td>Revoked on (date)</td><td>We have withdrawn this certificate. It should no longer be relied on.</td><td>Treat the credential as invalid.</td></tr>
<tr><td>We couldn't find that certificate</td><td>The code does not match any certificate we issued.</td><td>Check for typos, then ask the holder for their verification link.</td></tr>
</tbody></table>
${callout('info', 'Good to know', 'Codes never contain the letters I, L or O or the digits 0 and 1, which removes the most common reading mistakes. If a code seems to contain one of these, it has been mistyped.')}`
        },
        {
          type: 'text',
          html: `<h2>What a certificate does and does not tell you</h2>
<p>A valid certificate confirms that the named person completed every required lesson and exercise in the course and scored at least 70% on each graded exercise. It does not mean the course is accredited by a university or an outside professional body; the verification page says so too.</p>
<p>The certificate ID printed elsewhere on a course certificate is an internal reference number and does not work on the verification page. Learning path certificates carry a long ID, such as <code>N° 3F9A1C0B7D2E4F6A81B3</code>, which cannot be checked on this page yet; for those, email us and we will confirm by reply.</p>
<h2>Confirming in writing</h2>
<p>Some background-check providers need written confirmation. Email <a href="mailto:support@udemytest.dev">support@udemytest.dev</a> with the verification code and the holder's written consent, and Elon Gates, our academy admin, will confirm within 2 business days. We never share a learner's grades or other records without their permission.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and mention that you are verifying a certificate.</p>`
        }
      ]
    },
    {
      key: 'certName',
      title: 'Fix the name on a certificate',
      aliases: ['Fix the name on a certificate'],
      icon: '✏️',
      owner: 'maya',
      verify: 'expired',
      editedDaysAgo: 148,
      tags: ['certificates', 'account'],
      feedback: [52, 9],
      views: 117,
      blocks: [
        {
          type: 'text',
          html: `<p>The name on your certificate comes from the <strong>Full name</strong> on your profile. If it has a typo, uses a nickname, or is missing a middle name you want employers to see, you can fix it yourself in about a minute. There is no need to retake the course or ask us to reissue anything.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open Settings',
              body: 'In the student area, select Settings in the sidebar, then the Profile tab.'
            },
            {
              heading: 'Edit Full name',
              body: 'Type your name exactly as you want it printed, including capital letters and accents, for example "Ana María López". Avoid all caps; the certificate design already styles the name.'
            },
            {
              heading: 'Save changes',
              body: 'Select Save changes in the save bar at the bottom of the page. Select Discard if you want to undo your edit.'
            },
            {
              heading: 'Download the certificate again',
              body: 'Open Certificates, select the course and choose Download Certificate. The new file shows the updated name, and so does the verification page.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'profile-settings',
          alt: 'Student Settings Profile tab with the Full name field and the Save changes bar'
        },
        {
          type: 'text',
          html: `${callout('warning', 'Before you change it', 'Your Full name also appears on your Community posts and comments, and tutors see it when they grade your work. Use the name you are happy for classmates to see.')}
<h2>Things to know</h2>
<ul>
<li><strong>Files you downloaded earlier do not change.</strong> Download the certificate again after saving and replace any copies you have shared or uploaded to LinkedIn.</li>
<li><strong>Your verification link stays the same.</strong> The code does not change when your name does, so links you have already shared keep working and simply show the new name.</li>
<li><strong>Your email address is separate.</strong> Changing your name does not affect how you sign in. To change your email, see [[accEmail|Change your email address]].</li>
<li><strong>Single sign-on accounts.</strong> If you sign in through your employer, your name may be managed by their identity system and the field may be read-only. Ask your company IT team to update it, or contact us.</li>
</ul>
<h2>Legal name changes</h2>
<p>If you have changed your name since completing a course, for example after marriage, update your profile as above. Every certificate you have earned picks up the new name. If an employer needs proof that an older certificate and your new name belong to the same person, email us and we will confirm it in writing.</p>
<p><strong>If this didn't help:</strong> if the field will not save, or the certificate still shows the old name after you download it again, [[tsContact|contact support]] with the course name and a screenshot.</p>`
        }
      ]
    },
    {
      key: 'certFaq',
      title: 'Certificate FAQ',
      icon: '❓',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 27,
      tags: ['certificates', 'support'],
      feedback: [71, 5],
      views: 203,
      blocks: [
        {
          type: 'text',
          html: `<p>Quick answers to the certificate questions our Learner Success team hears most often. For step-by-step guides, start with [[certEarn|Earn a certificate]] and [[certDownload|Download and share your certificate]].</p>
<h2>Earning</h2>
<h3>What score do I need?</h3>
<p>70% or higher on every graded exercise, plus completing every required lesson and exercise. Your best attempt counts.</p>
<h3>How long does it take to get my certificate after I finish?</h3>
<p>It is instant once your last required item is complete and graded. If your final exercise needs a tutor to grade it, allow up to 3 business days.</p>
<h3>Do free courses include a certificate?</h3>
<p>Most paid courses and all Pro courses include one. Some free taster courses do not; their Certificate tab shows <strong>Certificates not available</strong>.</p>
<h3>Do I keep my certificate if I cancel Pro?</h3>
<p>Yes. A certificate you have earned stays yours, and its verification link keeps working, even if your subscription ends.</p>`
        },
        {
          type: 'text',
          html: '<p>Curious how certificates are designed? This walkthrough shows how academies like ours create and award branded certificates in ClassroomIO, including where the QR code and signatures go.</p>'
        },
        { type: 'video', youtubeId: '1QXNjkc6KUk' },
        {
          type: 'text',
          html: `<h2>Validity and status</h2>
<h3>Do certificates expire?</h3>
<p>Course certificates do not expire. A few compliance-style trainings, such as the data protection module in Customer Support Academy, issue certificates valid for 12 months and show an expiry date. An expired certificate can still be downloaded but displays <strong>Expired</strong>.</p>
<h3>Why would a certificate be revoked?</h3>
<p>Very rarely, after an academic integrity review, for example when submitted work was copied. Revoked certificates show <strong>Revoked</strong> on the verification page and can no longer be downloaded. If yours was revoked by mistake, we can reinstate it immediately.</p>
<h3>What if a course is updated after I finish?</h3>
<p>Your certificate stays valid. Changes we make to a course after you complete it do not take your certificate away.</p>
<h2>Learning paths and cohorts</h2>
<h3>Do learning paths have their own certificate?</h3>
<p>Yes. Complete every course in the path to earn a path certificate, downloadable as a PDF or PNG. You also keep each individual course certificate.</p>
<h3>Do cohort courses have certificates?</h3>
<p>Yes, with the same rules. Your tutor may also mark some live sessions as required.</p>
<h2>Sharing</h2>
<h3>Can I get a printed, posted certificate?</h3>
<p>We do not post paper certificates. Download the PDF and print it; see the printing table in [[certDownload|Download and share your certificate]].</p>
<h3>Is my certificate accredited?</h3>
<p>Our certificates confirm you completed the course and passed its assessments. They are not accredited by a university or outside professional body.</p>
${callout('tip', 'Still stuck?', 'Email support@udemytest.dev or use live chat, Monday to Friday 08:00 to 18:00 UTC. Include the course name and we will check your record, usually within 4 business hours. See [[tsContact|Contact support]].')}`
        }
      ]
    }
  ]
};
