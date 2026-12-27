import type { HelpTopic } from '../types';

type CalloutKind = 'info' | 'tip' | 'important' | 'warning' | 'highlight';

const callout = (kind: CalloutKind, label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}</strong> ${body}</p></div></div>`;

export const teamHandbookTopic: HelpTopic = {
  key: 'opsTopic',
  title: 'Support operations',
  space: 'team',
  icon: '🎧',
  photo: '1556745757-8d76bdb6984b',
  owner: 'admin',
  verify: '30d',
  editedDaysAgo: 4,
  tags: ['support', 'policy'],
  views: 96,
  blocks: [
    {
      type: 'text',
      html: `<p>This is the internal handbook for everyone who answers learners at Udemy Test Academy: support agents, tutors on support rotation, and the billing desk. It describes how we work today, not how we wish we worked. If a page here is wrong, fix it or tell the owner shown at the top of the page; out-of-date guidance is worse than none.</p>
<p>Our promise to learners is public: live chat Monday to Friday, 08:00 to 18:00 UTC, and a first reply to every email at <code>support@udemytest.dev</code> within 4 business hours. Everything in this section exists to keep that promise without burning anyone out.</p>
<h2>In this section</h2>
<table><tbody><tr><th>Page</th><th>Read it when</th></tr><tr><td>[[opsEscalation|Support escalation process]]</td><td>A ticket is beyond Tier 1 or a learner is upset</td></tr><tr><td>[[opsTier2|Tier 2 handoff checklist]]</td><td>Before you move any ticket up a tier</td></tr><tr><td>[[opsRefundSop|Refund handling SOP]]</td><td>Any refund, chargeback or billing dispute</td></tr><tr><td>[[opsMacros|Saved replies library]]</td><td>Daily: start here, then personalise</td></tr><tr><td>[[opsVoice|Brand voice and tone]]</td><td>Before your first shift, and whenever a reply feels hard to write</td></tr><tr><td>[[opsTutorOnboarding|Onboarding new tutors]]</td><td>You are a new tutor or are mentoring one</td></tr><tr><td>[[opsFirstWeek|First week checklist]]</td><td>Your first five days on the team</td></tr><tr><td>[[opsMetrics|Weekly support metrics review]]</td><td>Every Monday at 10:00 UTC</td></tr></tbody></table>
${callout('important', 'Owners:', 'Elon Gates (academy admin) owns this section. Maya Chen owns escalation and voice, Priya Nair owns refunds and billing, and Daniel Osei owns tutor onboarding.')}`
    },
    {
      type: 'screenshot',
      screenshot: 'admin-kb-editor',
      alt: 'Knowledge Base editor showing the Support operations handbook pages in the team space'
    }
  ],
  articles: [
    {
      key: 'opsEscalation',
      title: 'Support escalation process',
      icon: '🚦',
      photo: '1534536281715-e28d76689b4d',
      owner: 'maya',
      verify: '30d',
      editedDaysAgo: 4,
      tags: ['support', 'policy'],
      feedback: [18, 1],
      views: 74,
      blocks: [
        {
          type: 'text',
          html: `<p>Most tickets are solved at Tier 1 in a single reply. Escalation is for the rest: problems that need access, expertise or authority you do not have. Escalating is not a failure; holding a ticket you cannot solve is. The rule of thumb is simple: if you cannot give the learner a real answer or a clear next step within your tier's target time, move it up.</p>
<h2>Tiers and who owns them</h2>
<table><tbody><tr><th>Tier</th><th>Who</th><th>Handles</th><th>First response target</th><th>Resolution target</th></tr><tr><td>Tier 1</td><td>Support agents</td><td>Sign-in, invitations, finding courses, certificates, how-to questions, standard refunds</td><td>4 business hours (chat: 2 minutes)</td><td>1 business day</td></tr><tr><td>Tier 2</td><td>Senior agents and Priya Nair (billing)</td><td>Payment disputes, refunds outside policy, account merges, Teams seat issues, SSO problems</td><td>4 business hours after handoff</td><td>2 business days</td></tr><tr><td>Tier 3</td><td>Daniel Osei (content), Elon Gates (platform admin)</td><td>Broken course content, grading errors, suspected platform bugs, data or privacy requests</td><td>1 business day</td><td>5 business days, or a dated plan</td></tr><tr><td>Incident</td><td>Maya Chen, on call</td><td>Anything affecting many learners at once: video not playing, sign-in down, payment page failing</td><td>15 minutes</td><td>Status update every hour</td></tr></tbody></table>`
        },
        {
          type: 'chart',
          title: 'Q4 2026 median first response by tier (hours)',
          chart: 'bar',
          points: [
            ['Live chat', 0.03],
            ['Tier 1 email', 2.1],
            ['Tier 2', 3.4],
            ['Tier 3', 6.8],
            ['Incident', 0.2]
          ]
        },
        {
          type: 'text',
          html: `<h2>When to escalate immediately</h2>
<ul>
<li>A learner mentions a chargeback, a lawyer, a regulator or a journalist.</li>
<li>Three or more tickets in an hour describe the same fault. Declare an incident in <code>#support-incidents</code> and tag Maya.</li>
<li>Anything involving a minor, harassment in Community, or a safety concern.</li>
<li>A request to delete an account or export personal data.</li>
<li>A Teams admin asks about contract terms, invoices over $5,000, or cancelling seats.</li>
</ul>
${callout('warning', 'Never promise an outcome you cannot deliver:', 'When you escalate, tell the learner who will pick it up and when they will hear back, not what the answer will be. “Our billing lead will reply by 14:00 UTC tomorrow” is a promise you can keep. “You will get a refund” is not yours to make above Tier 1.')}
<h2>How to escalate</h2>
<ol>
<li>Complete the [[opsTier2|Tier 2 handoff checklist]]. Tickets without it are sent back.</li>
<li>Change the ticket's tier field and assign the owner from the table above.</li>
<li>Reply to the learner with the <em>Escalated, with timeframe</em> saved reply from the [[opsMacros|Saved replies library]].</li>
<li>Stay subscribed. You own the relationship until the next tier replies.</li>
</ol>
<h2>De-escalating an upset learner</h2>
<p>Most anger is about time: a deadline from their employer, a certificate needed for a job application, a payment taken twice. Name the impact before the process: “You need this certificate for Friday's interview, so let's get it sorted today.” Then give one concrete next step. Read [[opsVoice|Brand voice and tone]] for phrasing.</p>
<p>Questions about this process go to Maya Chen in <code>#support-team</code>.</p>`
        }
      ]
    },
    {
      key: 'opsRefundSop',
      title: 'Refund handling SOP',
      aliases: ['Refund handling SOP'],
      icon: '💸',
      owner: 'priya',
      verify: '90d',
      editedDaysAgo: 22,
      tags: ['billing', 'policy', 'support'],
      feedback: [14, 2],
      views: 61,
      blocks: [
        {
          type: 'text',
          html: `<p>This is how we process refund requests. The public policy learners see is in [[billRefunds|Refunds]]; this page is the internal version with the checks behind it. In short: a single self-paced course is refundable within <strong>30 days of purchase</strong> if the learner has completed <strong>less than half of the lessons</strong>. Cohort courses are refundable until the <strong>first live session</strong> starts. <strong>Pro monthly</strong> is never refunded for a partial month; the learner cancels and keeps access to the end of the month. <strong>Pro annual</strong> is refundable in full within <strong>14 days</strong> of the purchase or renewal if fewer than <strong>3 lessons</strong> were completed in that period. Tier 1 can approve anything inside policy. Anything outside it goes to Priya Nair.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Confirm identity and purchase',
              body: 'Match the requester email to the account and the receipt. If they write from a different address, ask them to reply from the purchase email or forward the receipt. Never refund to a different person than the payer.'
            },
            {
              heading: 'Check the purchase date',
              body: 'Use the date on the receipt, not the enrollment date. Day 30 counts as inside the window for a course. For Pro annual, the 14 days run from the latest annual charge, not the original sign-up. Pro monthly charges are not refunded.'
            },
            {
              heading: 'Check progress',
              body: 'Open the course, go to People, find the learner and read their Progress and lessons completed. Under half the lessons complete is inside policy for a course; for Pro annual, fewer than 3 lessons completed since the charge. For a cohort course, check the date of the first live session instead.'
            },
            {
              heading: 'Check for a certificate',
              body: 'If a certificate has been issued, the refund is outside policy regardless of progress. Escalate to Tier 2.'
            },
            {
              heading: 'Issue the refund',
              body: 'Refund the full amount in the original currency (USD, EUR or GBP) through the payment dashboard, to the original payment method. Do not offer store credit unless the learner asks for it.'
            },
            {
              heading: 'Remove access',
              body: 'In the course People page, remove the learner from the course. For Pro, cancel the subscription so it does not renew. Leave their account in place.'
            },
            {
              heading: 'Confirm and tag',
              body: 'Send the Refund approved saved reply, which includes typical bank timings. Tag the ticket refund-approved plus the reason category so it shows up in the Monday metrics review.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>How long refunds take to arrive</h2>
<p>Learners almost always ask. Quote these ranges, which come from our last two quarters of refunds:</p>`
        },
        {
          type: 'chart',
          title: 'Typical days until a refund reaches the learner',
          chart: 'bar',
          points: [
            ['PayPal', 1],
            ['Apple Pay / Google Pay', 5],
            ['Visa', 7],
            ['Mastercard', 7],
            ['American Express', 10]
          ]
        },
        {
          type: 'text',
          html: `<h2>Edge cases</h2>
<table><tbody><tr><th>Situation</th><th>What to do</th></tr><tr><td>Charged twice for the same course</td><td>Refund the duplicate immediately at Tier 1, whatever the progress</td></tr><tr><td>Day 31 to 45, low progress, polite request</td><td>Escalate to Priya with a recommendation; she approves most of these once</td></tr><tr><td>More than half complete, course content was broken</td><td>Escalate to Tier 3 (Daniel) to confirm the fault, then Priya decides</td></tr><tr><td>Teams seat refund</td><td>Never at Tier 1. Seats are billed to the company; route to Priya</td></tr><tr><td>Chargeback already opened</td><td>Do not refund. Escalate to Priya the same day; a refund on top of a chargeback pays twice</td></tr><tr><td>Third refund request from the same person this year</td><td>Escalate, even if inside policy</td></tr></tbody></table>
${callout('tip', 'Tip:', 'If a learner asks for a refund because a course is harder than expected, offer to switch them to a better-fitting course of the same or lower price first. About a third accept, and they usually finish.')}`
        }
      ]
    },
    {
      key: 'opsTier2',
      title: 'Tier 2 handoff checklist',
      aliases: ['Tier 2 handoff checklist'],
      icon: '✅',
      owner: 'maya',
      verify: 'expired',
      editedDaysAgo: 118,
      tags: ['support'],
      feedback: [11, 3],
      views: 48,
      blocks: [
        {
          type: 'text',
          html: `<p>A good handoff means the next person can act without asking the learner anything again. Learners hate repeating themselves, and every round trip costs a business day. Copy this checklist into the internal note on the ticket and tick each item before you change the tier.</p>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>One-line summary at the top: who, what is broken, what they need, by when.</p></li>
<li data-type="taskItem" data-checked="false"><p>Learner's account email, and the email they wrote from if different.</p></li>
<li data-type="taskItem" data-checked="false"><p>Course, learning path or cohort name, and whether they are on a personal, Pro or Teams seat.</p></li>
<li data-type="taskItem" data-checked="false"><p>Exact error message, copied as text, plus a screenshot if they sent one.</p></li>
<li data-type="taskItem" data-checked="false"><p>Device, browser and whether they use the home screen app.</p></li>
<li data-type="taskItem" data-checked="false"><p>What you already tried, and what happened each time.</p></li>
<li data-type="taskItem" data-checked="false"><p>For billing: receipt number, amount, currency, payment method and purchase date.</p></li>
<li data-type="taskItem" data-checked="false"><p>For grading: exercise name, submission date and the score they expected.</p></li>
<li data-type="taskItem" data-checked="false"><p>Any deadline that matters to the learner (employer due date, interview, visa).</p></li>
<li data-type="taskItem" data-checked="false"><p>What you have told the learner, word for word, including any timeframe.</p></li>
<li data-type="taskItem" data-checked="false"><p>Your recommendation, if you have one.</p></li>
</ul>
${callout('info', 'Why the recommendation matters:', 'Tier 2 approves agent recommendations about 80% of the time. Saying what you would do, and why, saves a full review and trains your judgement for the day you move up.')}`
        },
        {
          type: 'screenshot',
          screenshot: 'admin-students',
          alt: "Course People page where agents copy a learner's progress, learning stage and enrollment details into the handoff note"
        },
        {
          type: 'text',
          html: `<h2>Example of a good summary line</h2>
<blockquote><p>Teams learner (Northwind, 12 seats) can't open React for Beginners module 3 after SSO change; employer deadline 15 Jan; cleared cache and tried two browsers; recommend checking duplicate account from pre-SSO sign-up.</p></blockquote>
<h2>Example of a summary that gets sent back</h2>
<blockquote><p>User has login issue, please check.</p></blockquote>
<p>Once handed off, stay on the ticket as a follower and keep the learner warm if Tier 2 is approaching its target. See [[opsEscalation|Support escalation process]] for targets.</p>`
        }
      ]
    },
    {
      key: 'opsMacros',
      title: 'Saved replies library',
      icon: '💬',
      photo: '1588196749597-9ff075ee6b5b',
      owner: 'maya',
      verify: null,
      editedDaysAgo: 15,
      tags: ['support'],
      feedback: [26, 1],
      views: 132,
      blocks: [
        {
          type: 'text',
          html: `<p>These are our most used saved replies. They are a starting point, not a script. Always change the first sentence so it responds to what the learner actually wrote, fill in every bracket, and delete any paragraph that does not apply. A reply that is obviously canned undoes the time it saves.</p>
${callout('warning', 'Before sending:', 'Search the reply for “[” to make sure no bracket is left. Learners notice.')}
<p>Where a help center article covers the question, link it rather than pasting the steps. Search the public help center first; learners who get a link come back to it next time instead of opening a ticket.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'help-center-search',
          alt: 'Public help center search showing matching articles for a learner question'
        },
        {
          type: 'text',
          html: `
<h2>Invitation not received</h2>
<blockquote><p>Hi [first name], thanks for letting us know. I have checked and an invitation to [academy or course] was sent to [email] on [date]. It sometimes lands in spam or a “Promotions” tab, so it is worth a quick look there. If you are already signed in with that address, you can also accept it from <strong>Review invitations</strong> on your <strong>My Learning</strong> page, without the email. If neither works, reply here and I will ask your admin to send a fresh link.</p></blockquote>
<h2>Certificate not showing</h2>
<blockquote><p>Hi [first name], congratulations on finishing [course]. A certificate is issued once every required lesson and exercise is complete and your graded exercises average 70% or more. Looking at your record, [the remaining item / your score on exercise X is Y%]. Once that is done, your certificate appears under <strong>Certificates</strong> with its own verification link that you can share with employers.</p></blockquote>
<h2>Password reset email missing</h2>
<blockquote><p>Hi [first name], sorry for the trouble signing in. Reset emails usually arrive within two minutes. Please check spam, and make sure you are using the address you signed up with: your account is under [email]. If your company uses single sign-on, use the <strong>Sign in with</strong> button on the sign-in page instead, because passwords are managed by your IT team.</p></blockquote>`
        },
        {
          type: 'text',
          html: `<h2>Refund approved</h2>
<blockquote><p>Hi [first name], I have processed a full refund of [amount and currency] to your [payment method]. You will receive a confirmation email shortly. Depending on your bank, it usually appears within [1 day for PayPal / 5 to 10 days for cards]. Your access to [course] has ended, but your account stays open if you would like to learn with us again.</p></blockquote>
<h2>Refund outside policy, escalated</h2>
<blockquote><p>Hi [first name], thank you for explaining what happened. Your purchase is outside our standard 30-day window, so I have passed your request, with the details you shared, to Priya Nair on our billing team. She will reply by [day and time UTC]. You do not need to do anything else in the meantime.</p></blockquote>
<h2>Escalated, with timeframe</h2>
<blockquote><p>Hi [first name], this needs someone with more access than I have, so I have handed it to [name, role] with everything you have told me. You will hear back by [day and time UTC]. I am still following the ticket, so feel free to reply here if anything changes.</p></blockquote>
<h2>Out of hours chat follow-up</h2>
<blockquote><p>Hi [first name], sorry we missed you on chat. Our live chat runs Monday to Friday, 08:00 to 18:00 UTC. I have picked up your message here instead: [answer].</p></blockquote>
<h2>Closing a quiet ticket</h2>
<blockquote><p>Hi [first name], I have not heard back so I will close this for now. Replying to this email reopens it straight away, so nothing is lost.</p></blockquote>
<p>To propose a new saved reply, post a draft in <code>#support-team</code> with three ticket links where you would have used it. Maya reviews proposals on Fridays.</p>`
        }
      ]
    },
    {
      key: 'opsVoice',
      title: 'Brand voice and tone',
      aliases: ['Brand voice and tone'],
      icon: '🗣️',
      owner: 'maya',
      verify: '180d',
      editedDaysAgo: 63,
      tags: ['support', 'policy'],
      feedback: [19, 0],
      views: 57,
      blocks: [
        {
          type: 'text',
          html: `<p>We sound like a patient, knowledgeable teacher: calm, clear and on the learner's side. Many people who write to us are learning something hard, often alongside a job, and some are worried about a deadline or money. Our voice stays the same with everyone; our tone adjusts to how the person is feeling.</p>
<h2>Three principles</h2>
<ol>
<li><strong>Clear before clever.</strong> Short sentences, plain words, real UI names in bold (<strong>My Learning</strong>, <strong>Certificates</strong>, <strong>Exercises</strong>).</li>
<li><strong>Answer first.</strong> The first sentence after the greeting should answer the question or say what happens next.</li>
<li><strong>Respect their time.</strong> One reply should be enough. Anticipate the obvious follow-up and answer it too.</li>
</ol>`
        },
        {
          type: 'photo',
          photo: '1573497019940-1c28c88b4f3e',
          alt: 'A support agent smiling while speaking with a learner'
        },
        {
          type: 'text',
          html: `<h2>Do and don't</h2>
<table><tbody><tr><th>Do</th><th>Don't</th></tr><tr><td>“Your certificate is ready under <strong>Certificates</strong>.”</td><td>“Please be advised that your certificate has been generated.”</td></tr><tr><td>“I've refunded $49 to your Visa card.”</td><td>“A refund has been initiated per our policy.”</td></tr><tr><td>“That's frustrating, especially with your deadline on Friday.”</td><td>“We apologise for any inconvenience caused.”</td></tr><tr><td>“I don't know yet. I'll find out and reply by 15:00 UTC.”</td><td>Guessing, or saying nothing until you know</td></tr><tr><td>Use the learner's first name once, in the greeting</td><td>Repeat their name in every paragraph</td></tr><tr><td>Explain why a rule exists when you say no</td><td>“Unfortunately that's against policy.”</td></tr><tr><td>Sentence case, no exclamation marks, no emoji in email</td><td>“Great question!!! 🎉”</td></tr><tr><td>Use “we” for the academy, “I” for what you personally did</td><td>Blame “the system” or another team</td></tr></tbody></table>
<h2>Adjusting tone</h2>
<table><tbody><tr><th>Learner is</th><th>Tone</th><th>Example opening</th></tr><tr><td>Curious</td><td>Warm, a little more detail</td><td>“Good thinking to check before you start.”</td></tr><tr><td>Confused</td><td>Slower, numbered steps, one idea per sentence</td><td>“Let's walk through it together.”</td></tr><tr><td>Frustrated</td><td>Name the impact, then act</td><td>“You've lost an evening to this, and I'm sorry.”</td></tr><tr><td>Angry</td><td>Brief, factual, no defensiveness</td><td>“You're right that we charged you twice. I've refunded the second payment.”</td></tr></tbody></table>
${callout('highlight', 'The test:', 'Read your reply aloud. If you would not say it to a learner sitting across the desk from you, rewrite it.')}
<p>For ready-made wording, see the [[opsMacros|Saved replies library]].</p>`
        }
      ]
    },
    {
      key: 'opsTutorOnboarding',
      title: 'Onboarding new tutors',
      aliases: ['Onboarding new tutors'],
      icon: '🧑‍🏫',
      photo: '1517245386807-bb43f82c33c4',
      owner: 'daniel',
      verify: '90d',
      editedDaysAgo: 41,
      tags: ['onboarding', 'courses'],
      feedback: [9, 1],
      views: 38,
      blocks: [
        {
          type: 'text',
          html: `<p>Tutors grade exercises, answer course questions in <strong>Community</strong>, run live sessions for cohort courses and cover the support rotation one afternoon a week. This plan gets a new tutor from first login to grading independently in four weeks. Daniel Osei assigns every new tutor a buddy from the same subject area, and the buddy signs off each week.</p>
<h2>Before day one</h2>
<p>Elon Gates invites the tutor to the organization as a tutor (not admin) from <strong>Settings</strong>, then adds them to their courses from each course's <strong>People</strong> page. The tutor also gets the support inbox, <code>#support-team</code> and the shared calendar.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Week 1: learn the academy as a learner',
              body: 'Take the first two sections of React for Beginners or Customer Support Academy as a student: submit exercises, post in Community, earn nothing for free. Read this handbook end to end. Shadow two support shifts. Buddy check-in: 30 minutes on Friday.'
            },
            {
              heading: 'Week 2: learn your courses as staff',
              body: 'Walk through each assigned course in the admin view: lessons, sections, exercises and progression rules. Review 20 already-graded submissions and compare your marks with the original. Aim to be within 5 percentage points on at least 16 of them.'
            },
            {
              heading: 'Week 3: grade with review',
              body: 'Grade live submissions; your buddy reviews every one before it is released. Answer Community questions in your subject. Co-host one live session with your buddy leading.'
            },
            {
              heading: 'Week 4: independent with spot checks',
              body: 'Grade independently. Your buddy spot-checks 1 in 5. Lead a live session with your buddy as co-host. Take your first solo support rotation afternoon.'
            },
            {
              heading: 'Sign-off',
              body: 'Daniel reviews grading consistency, Community answers and learner feedback from the live session, then removes the review requirement. Most tutors sign off at the end of week 4; extending to week 6 is normal and not a concern.'
            }
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'admin-course-lessons',
          alt: 'Admin course view listing sections, lessons and exercises for React for Beginners'
        },
        {
          type: 'text',
          html: `<h2>Finding your learners</h2>
<p>Each course's <strong>People</strong> page lists enrolled learners with their progress and learning stage. Use <strong>Filter</strong> to find people who have never logged in or are stuck, and open a learner to see their lessons and exercise submissions. This is where most grading starts.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'admin-students',
          alt: 'Course People page with learner progress, learning stage and a filter for inactive learners'
        },
        {
          type: 'text',
          html: `<h2>Grading standards</h2>
<ul>
<li>Grade within <strong>3 business days</strong> of submission. Learners waiting on a mark for a certificate are prioritised.</li>
<li>Every score below 70% gets written feedback naming what to change, so the learner can pass next time. See [[stuGrading|Grading policy]] for the rules learners see.</li>
<li>Never discuss one learner's work with another, including in Community.</li>
<li>Possible plagiarism or undisclosed AI use goes to Daniel before you grade. See [[stuIntegrity|Academic integrity and AI use]].</li>
</ul>
<p>For week 2, watch this short introduction to lesson blocks. Every lesson in our courses is built from blocks, so knowing them helps you spot when content is broken and explain it to Daniel precisely.</p>`
        },
        { type: 'video', youtubeId: '9hpGCqzypLk' }
      ]
    },
    {
      key: 'opsFirstWeek',
      title: 'First week checklist',
      aliases: ['First week checklist'],
      icon: '🗓️',
      owner: 'admin',
      verify: null,
      editedDaysAgo: 88,
      tags: ['onboarding', 'support'],
      feedback: [12, 0],
      views: 33,
      blocks: [
        {
          type: 'text',
          html: `<p>Welcome to the team. This list covers your first five days as a support agent. Nobody expects you to answer tickets alone this week; the goal is to know where things live, who to ask, and what good looks like. Tick items off as you go and share the list with Maya Chen on Friday.</p>
<h3>Day 1: access and orientation</h3>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Sign in to the academy with your staff account and confirm you can see the admin dashboard.</p></li>
<li data-type="taskItem" data-checked="false"><p>Get access to the support inbox, live chat, <code>#support-team</code> and <code>#support-incidents</code>.</p></li>
<li data-type="taskItem" data-checked="false"><p>Turn on two-step verification on every work account.</p></li>
<li data-type="taskItem" data-checked="false"><p>Meet Maya (30 minutes) and your buddy (30 minutes).</p></li>
<li data-type="taskItem" data-checked="false"><p>Read [[opsVoice|Brand voice and tone]].</p></li>
</ul>
<h3>Day 2: the product, as a learner</h3>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Create a test learner account and accept an invitation to the sandbox course.</p></li>
<li data-type="taskItem" data-checked="false"><p>Visit <strong>Home</strong>, <strong>My Learning</strong>, <strong>Explore</strong>, <strong>Cohorts</strong>, <strong>Community</strong>, <strong>Exercises</strong>, <strong>Certificates</strong> and <strong>Settings</strong>.</p></li>
<li data-type="taskItem" data-checked="false"><p>Complete the sandbox course and earn its certificate, then open its verification link.</p></li>
<li data-type="taskItem" data-checked="false"><p>Install the academy to your phone's home screen and complete one lesson there.</p></li>
</ul>
<h3>Day 3: how we work</h3>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Read [[opsEscalation|Support escalation process]] and [[opsTier2|Tier 2 handoff checklist]].</p></li>
<li data-type="taskItem" data-checked="false"><p>Read [[opsRefundSop|Refund handling SOP]] and walk through two past refunds with your buddy.</p></li>
<li data-type="taskItem" data-checked="false"><p>Shadow a full chat shift.</p></li>
</ul>
<h3>Day 4: draft replies</h3>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Draft replies to 10 real tickets using the [[opsMacros|Saved replies library]]; your buddy sends them after review.</p></li>
<li data-type="taskItem" data-checked="false"><p>Read the public help center sections on accounts, certificates and billing.</p></li>
</ul>
<h3>Day 5: first solo replies</h3>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Answer 5 Tier 1 tickets on your own; your buddy reviews after sending.</p></li>
<li data-type="taskItem" data-checked="false"><p>Join the Friday retro at 15:00 UTC.</p></li>
<li data-type="taskItem" data-checked="false"><p>Share one thing in this handbook that confused you, so we can fix it.</p></li>
</ul>`
        },
        {
          type: 'photo',
          photo: '1553877522-43269d4ea984',
          alt: 'A tidy desk with a laptop and notebook, ready for a first day'
        },
        {
          type: 'text',
          html: `${callout('tip', 'Tip:', 'Keep a running “things I had to ask” note this week. Those questions are exactly what the next new starter will ask, and the best of them become handbook updates.')}`
        }
      ]
    },
    {
      key: 'opsMetrics',
      title: 'Weekly support metrics review',
      icon: '📈',
      photo: '1551288049-bebda4e38f71',
      owner: 'maya',
      verify: '30d',
      editedDaysAgo: 2,
      tags: ['support'],
      views: 52,
      blocks: [
        {
          type: 'text',
          html: `<p>Every Monday at 10:00 UTC the support team spends 30 minutes on last week's numbers. The aim is not to grade individuals; it is to spot what is changing and decide one thing to do about it. Maya Chen runs the meeting and posts the summary in <code>#support-team</code> by noon.</p>
<h2>What we track</h2>
<table><tbody><tr><th>Metric</th><th>Target</th><th>Last week</th></tr><tr><td>Median first response (email)</td><td>Under 4 business hours</td><td>2.3 hours</td></tr><tr><td>Chat first response</td><td>Under 2 minutes</td><td>1 min 40 s</td></tr><tr><td>Resolved in one reply</td><td>65% or more</td><td>68%</td></tr><tr><td>Satisfaction (CSAT)</td><td>90% or more</td><td>93%</td></tr><tr><td>Tickets older than 3 days</td><td>Fewer than 10</td><td>6</td></tr><tr><td>Refund rate (refunds per 100 purchases)</td><td>Under 4</td><td>3.1</td></tr></tbody></table>`
        },
        {
          type: 'chart',
          title: 'Median first response, business hours (last 8 weeks)',
          chart: 'line',
          points: [
            ['Wk 44', 3.6],
            ['Wk 45', 3.9],
            ['Wk 46', 4.4],
            ['Wk 47', 3.2],
            ['Wk 48', 2.8],
            ['Wk 49', 2.6],
            ['Wk 50', 2.5],
            ['Wk 51', 2.3]
          ]
        },
        {
          type: 'text',
          html: `<p>Week 46 breached target because Black Friday pricing tripled billing tickets while two agents were on leave. The fix was the <em>Refund approved</em> saved reply and a temporary second chat seat, which is why the line has fallen since.</p>
<h2>Where tickets come from</h2>`
        },
        {
          type: 'chart',
          title: 'Tickets by category, week 51',
          chart: 'bar',
          points: [
            ['Sign-in and invitations', 84],
            ['Billing and refunds', 61],
            ['Certificates', 47],
            ['Course content questions', 39],
            ['Video playback', 22],
            ['Teams and SSO', 18],
            ['Mobile and home screen app', 11],
            ['Other', 9]
          ]
        },
        {
          type: 'screenshot',
          screenshot: 'admin-analytics',
          alt: 'Academy analytics dashboard with enrollments, completions and course performance used alongside support metrics'
        },
        {
          type: 'text',
          html: `<h2>Meeting agenda</h2>
<ol>
<li><strong>Numbers (10 min):</strong> anything off target, and anything that moved more than 20% week on week.</li>
<li><strong>Top category (10 min):</strong> pick the largest category and read three tickets aloud. Is there a help center article, a product fix or a saved reply that would have prevented them?</li>
<li><strong>One action (5 min):</strong> agree a single owner and due date. Write it in the summary.</li>
<li><strong>Shout-outs (5 min):</strong> one great reply from last week, read aloud.</li>
</ol>
${callout('info', 'Cross-check with learning data:', 'Spikes in certificate tickets often follow a course change. Check the academy <strong>Analytics</strong> page for completion and score changes on the same course before assuming it is a support problem.')}`
        }
      ]
    }
  ]
};
