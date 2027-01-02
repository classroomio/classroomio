import type { HelpTopic } from '../types';

type CalloutKind = 'info' | 'tip' | 'important' | 'warning' | 'highlight';

const callout = (kind: CalloutKind, label: string, body: string) =>
  `<div data-callout="${kind}" class="cio-callout"><div class="cio-callout-mark" aria-hidden="true" contenteditable="false"></div><div class="cio-callout-body"><p><strong>${label}:</strong> ${body}</p></div></div>`;

export const billingTopic: HelpTopic = {
  key: 'billTopic',
  title: 'Billing and payments',
  aliases: ['Billing and payments', 'Billing and refunds'],
  icon: '💳',
  photo: '1563013544-824ae1b704d3',
  owner: 'priya',
  verify: '30d',
  editedDaysAgo: 4,
  tags: ['billing'],
  views: 312,
  space: 'help',
  blocks: [
    {
      type: 'text',
      html: `<p>Everything about paying for your learning at Udemy Test Academy: how to buy a single course, how Pro and Teams plans work, which cards and wallets we accept, where to find receipts, and how refunds work. Billing is looked after by Priya Nair and the Billing &amp; Operations team.</p>
<p>We price in <strong>USD, EUR and GBP</strong> and accept Visa, Mastercard, American Express, PayPal, Apple Pay and Google Pay. Every payment is processed by our secure payment provider; Udemy Test Academy never sees or stores your full card number.</p>
<h2>In this section</h2>
<ul>
<li>[[billPlans|Plans and pricing]]: single courses, Pro monthly, Pro annual and Teams compared.</li>
<li>[[billPaymentMethods|Payment methods]]: what we accept and how to update your card.</li>
<li>[[billInvoices|Invoices and receipts]]: find, download or correct a receipt.</li>
<li>[[billCoupon|Use a coupon]]: apply a discount code at checkout.</li>
<li>[[billFailed|Payment failed]]: why a payment is declined and how to fix it.</li>
<li>[[billRefunds|Refund policy]]: what can be refunded and how long it takes.</li>
<li>[[billTeams|Buying for your team]]: seats, invoicing and adding colleagues.</li>
</ul>`
    },
    {
      type: 'text',
      html: callout(
        'highlight',
        'Most asked',
        'Self-paced courses can be refunded within 30 days of purchase if you have completed less than half of the lessons. The full rules, including cohort courses, are in [[billRefunds|Refund policy]].'
      )
    },
    {
      type: 'chart',
      title: 'Billing questions by type, last 90 days (%)',
      chart: 'donut',
      points: [
        ['Receipts and invoices', 31],
        ['Declined payments', 24],
        ['Refunds', 19],
        ['Changing plans', 14],
        ['Coupons', 8],
        ['Other', 4]
      ]
    }
  ],
  articles: [
    {
      key: 'billPaymentMethods',
      title: 'Payment methods',
      aliases: ['Payment methods', 'Update your payment method'],
      icon: '💳',
      photo: '1556742049-0cfed4f6a45d',
      owner: 'priya',
      verify: '90d',
      editedDaysAgo: 22,
      tags: ['billing'],
      feedback: [64, 3],
      views: 176,
      blocks: [
        {
          type: 'text',
          html: `<p>You can pay for courses and plans with most major cards and digital wallets. This article lists what we accept, what you will see at checkout, and how to switch to a different card for your next renewal.</p>
<h2>What we accept</h2>
<table><tbody>
<tr><th>Method</th><th>Single courses</th><th>Pro monthly and annual</th><th>Teams</th></tr>
<tr><td>Visa, Mastercard</td><td>Yes</td><td>Yes</td><td>Yes</td></tr>
<tr><td>American Express</td><td>Yes</td><td>Yes</td><td>Yes</td></tr>
<tr><td>PayPal</td><td>Yes</td><td>Yes</td><td>Yes</td></tr>
<tr><td>Apple Pay, Google Pay</td><td>Yes, on supported devices and browsers</td><td>Yes</td><td>Yes</td></tr>
<tr><td>Bank transfer</td><td>No</td><td>No</td><td>Annual Teams invoices of 10 seats or more</td></tr>
</tbody></table>
<p>Debit and prepaid cards from Visa and Mastercard work as long as your bank allows online and international payments. We do not accept cryptocurrency, cheques or cash.</p>`
        },
        {
          type: 'text',
          html: `<h2>Currencies</h2>
<p>Prices are shown in <strong>USD, EUR or GBP</strong>, depending on your location. You are charged in the currency shown at checkout. If your card is in another currency, your bank converts the amount and may add a foreign transaction fee; that fee comes from your bank, not from us.</p>
${callout('info', 'Apple Pay and Google Pay', 'The wallet button appears only on a device and browser that supports it: Safari on iPhone, iPad or Mac for Apple Pay, and Chrome on Android or desktop for Google Pay. If you do not see it, pay by card instead.')}
<h2>Update the card for your next renewal</h2>
<p>If you are on Pro or Teams and your card is expiring, or you want to use a different one, change it before your renewal date so your access is not interrupted.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open your latest receipt email',
              body: 'Every Pro and Teams receipt email from billing@udemytest.dev contains a Manage subscription link to our payment provider customer portal. Search your inbox for "Udemy Test Academy receipt".'
            },
            {
              heading: 'Select Manage subscription',
              body: 'The secure portal opens in your browser. It asks for the email address you used to pay and sends a one-time sign-in link.'
            },
            {
              heading: 'Add the new payment method',
              body: 'Under Payment methods, add your new card or connect PayPal, then set it as the default.'
            },
            {
              heading: 'Remove the old card',
              body: 'Once the new method shows as default, you can remove the old card. Your next renewal is charged to the new method.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Frequently asked questions</h2>
<h3>I bought a single course. Do I need to update anything?</h3>
<p>No. Single course purchases are one-off payments, so there is nothing to renew.</p>
<h3>Do you store my card details?</h3>
<p>No. Card details go straight to our payment provider, which is PCI DSS compliant. We only ever see the card brand and its last four digits.</p>
<h3>Can I pay for someone else?</h3>
<p>Yes. To buy for colleagues, see [[billTeams|Buying for your team]]. To give a single course to a friend, email us and we will set up a gift.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and choose Billing. Never post card numbers in Community or in a chat message.</p>`
        }
      ]
    },
    {
      key: 'billPlans',
      title: 'Plans and pricing',
      icon: '📊',
      owner: 'priya',
      verify: '30d',
      editedDaysAgo: 9,
      tags: ['billing', 'getting-started'],
      feedback: [88, 6],
      views: 298,
      blocks: [
        {
          type: 'text',
          html: `<p>There are three ways to learn with Udemy Test Academy: buy individual courses, subscribe to Pro for unlimited access, or buy Teams seats for your colleagues. This page explains what each includes and helps you choose.</p>
<h2>Compare the options</h2>
<table><tbody>
<tr><th></th><th>Single course</th><th>Pro monthly</th><th>Pro annual</th><th>Teams</th></tr>
<tr><td>Price</td><td>$19 to $149 per course</td><td>$29 per month</td><td>$240 per year</td><td>$25 per seat per month</td></tr>
<tr><td>Yearly cost</td><td>Depends on courses</td><td>$348</td><td>$240 (save 31%)</td><td>$300 per seat</td></tr>
<tr><td>Access</td><td>That course, for as long as the academy offers it</td><td>Every self-paced course</td><td>Every self-paced course</td><td>Every self-paced course, per seat</td></tr>
<tr><td>Certificates</td><td>Yes</td><td>Yes</td><td>Yes</td><td>Yes</td></tr>
<tr><td>Cohort courses</td><td>Bought separately</td><td>10% off</td><td>15% off</td><td>15% off</td></tr>
<tr><td>Minimum</td><td>None</td><td>None, cancel any time</td><td>12 months</td><td>5 seats</td></tr>
<tr><td>Progress reports for a manager</td><td>No</td><td>No</td><td>No</td><td>Yes</td></tr>
</tbody></table>
<p>All prices are shown in USD; EUR and GBP prices are set separately and shown at checkout. Prices include VAT where it applies.</p>`
        },
        {
          type: 'chart',
          title: 'Cost for one learner over 12 months (USD)',
          chart: 'bar',
          points: [
            ['Pro monthly (12 × $29)', 348],
            ['Teams, per seat (12 × $25)', 300],
            ['Pro annual', 240]
          ]
        },
        {
          type: 'text',
          html: `<h2>Which should I choose?</h2>
<ul>
<li><strong>You want one specific skill.</strong> Buy the single course. React for Beginners is $49 and Data Analysis with Python is $89.</li>
<li><strong>You plan to take three or more courses this year.</strong> Pro annual usually costs less than buying them one by one, and you can explore anything in <strong>Explore</strong> without paying again.</li>
<li><strong>You are not sure yet.</strong> Start with Pro monthly. You can switch to annual at any time and the unused part of your month is credited.</li>
<li><strong>You are buying for five or more people.</strong> Teams gives each person their own account plus progress reporting for you. See [[billTeams|Buying for your team]].</li>
</ul>
${callout('tip', 'Switching from monthly to annual', 'Reply to any receipt email or write to support@udemytest.dev and ask to switch. We charge the annual price minus the unused days of your current month, and your renewal date moves to one year from the switch.')}`
        },
        {
          type: 'photo',
          photo: '1501504905252-473c47e087f8',
          alt: 'Laptop and notebook on a desk, ready for an evening study session'
        },
        {
          type: 'text',
          html: `<h2>Cancelling Pro</h2>
<p>You can cancel at any time from the <strong>Manage subscription</strong> link in your receipt email. Pro stays active until the end of the period you have paid for, then stops renewing. Your progress, notes and certificates are kept: certificates you have earned remain valid and verifiable, and if you resubscribe later you pick up where you left off.</p>
<h2>Frequently asked questions</h2>
<h3>Does Pro include cohort courses?</h3>
<p>No. Cohort courses have live sessions with a tutor and limited places, so they are bought separately, with a Pro discount.</p>
<h3>Are courses I bought before Pro refunded?</h3>
<p>No, but you keep them for good, even if you cancel Pro later.</p>
<h3>Do prices change?</h3>
<p>We give at least 30 days' email notice before any price change to an existing subscription.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and our billing team will help you pick the right option.</p>`
        }
      ]
    },
    {
      key: 'billRefunds',
      title: 'Refund policy',
      aliases: ['Refund policy'],
      icon: '↩️',
      owner: 'priya',
      verify: '90d',
      editedDaysAgo: 34,
      tags: ['billing', 'policy'],
      feedback: [131, 14],
      views: 264,
      blocks: [
        {
          type: 'text',
          html: `<p>We want you to be happy with what you learn here. If a course is not right for you, this page explains what we can refund, how to ask, and how long the money takes to reach you.</p>
<h2>What can be refunded</h2>
<p><strong>Self-paced courses can be refunded within 30 days of purchase, as long as you have completed less than half of the lessons.</strong> "Completed" means lessons you have marked complete; we check this on your course progress. If you have earned the course certificate, the course is no longer refundable.</p>
<p><strong>Cohort courses</strong> can be refunded in full until the first live session starts. After that we can usually move you to a later cohort instead, once, at no cost.</p>
<p><strong>Pro monthly</strong> is not refunded for partial months; cancel at any time and you keep access until the end of the month. <strong>Pro annual</strong> can be refunded in full within 14 days of purchase or renewal if you have completed fewer than 3 lessons in that period. <strong>Teams</strong> seats follow the terms of your team agreement; see [[billTeams|Buying for your team]].</p>`
        },
        {
          type: 'text',
          html: `<table><tbody>
<tr><th>Purchase</th><th>Refund window</th><th>Condition</th></tr>
<tr><td>Self-paced course</td><td>30 days from purchase</td><td>Less than half of the lessons completed, no certificate earned</td></tr>
<tr><td>Cohort course</td><td>Until the first live session</td><td>None</td></tr>
<tr><td>Pro monthly</td><td>Not refunded</td><td>Cancel to stop renewal</td></tr>
<tr><td>Pro annual</td><td>14 days from purchase or renewal</td><td>Fewer than 3 lessons completed</td></tr>
</tbody></table>
${callout('warning', 'Please note', 'Refunds go back to the payment method you used. If that card has been cancelled, your bank will normally pass the money on to your new card or account. We cannot send refunds to a different card or to PayPal if you paid by card.')}`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Find your order number',
              body: 'It is at the top of your receipt email, in the format UTA-2026-000123. See Invoices and receipts if you cannot find the email.'
            },
            {
              heading: 'Email the billing team',
              body: 'Write to support@udemytest.dev with the subject "Refund request", your order number and the course name. A sentence about why it did not work for you helps us improve, but it is optional.'
            },
            {
              heading: 'We check and confirm',
              body: "Priya Nair's team checks the purchase date and your progress and replies within 2 business days. Once approved, you lose access to the course straight away."
            },
            {
              heading: 'The money arrives',
              body: 'We issue the refund the same day it is approved. How long it takes to appear depends on your payment method; see the times below.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>How long a refund takes to arrive</h2>
<p>We send refunds immediately, but banks and wallets take different amounts of time to show them. These are business days after we approve the refund.</p>
<table><tbody>
<tr><th>Payment method</th><th>Typical arrival</th></tr>
<tr><td>PayPal balance</td><td>Within 1 day</td></tr>
<tr><td>PayPal, funded by card or bank</td><td>3 to 5 days</td></tr>
<tr><td>Visa or Mastercard</td><td>5 to 10 days</td></tr>
<tr><td>American Express</td><td>5 to 10 days</td></tr>
<tr><td>Apple Pay or Google Pay</td><td>Same as the card in your wallet, usually 5 to 10 days</td></tr>
</tbody></table>`
        },
        {
          type: 'chart',
          title: 'Longest typical refund time by payment method (business days)',
          chart: 'bar',
          points: [
            ['PayPal balance', 1],
            ['PayPal (card or bank funded)', 5],
            ['Visa / Mastercard', 10],
            ['American Express', 10],
            ['Apple Pay / Google Pay', 10]
          ]
        },
        {
          type: 'text',
          html: `<h2>Frequently asked questions</h2>
<h3>It has been more than 10 business days and I cannot see my refund.</h3>
<p>Email us. We will send you the refund reference number (sometimes called an ARN), which your bank can use to trace the payment.</p>
<h3>Can I get a refund after 30 days?</h3>
<p>Not normally. If something went wrong on our side, such as a course that would not play for days, write to us and we will look at it fairly.</p>
<h3>Should I open a dispute with my bank?</h3>
<p>Please contact us first. Disputes take 30 to 90 days to resolve, while we can usually refund an eligible purchase within 2 business days.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with your order number.</p>`
        }
      ]
    },
    {
      key: 'billInvoices',
      title: 'Invoices and receipts',
      aliases: ['Invoices and receipts'],
      icon: '🧾',
      photo: '1554224155-6726b3ff858f',
      owner: 'priya',
      verify: null,
      editedDaysAgo: 57,
      tags: ['billing'],
      feedback: [45, 2],
      views: 149,
      blocks: [
        {
          type: 'text',
          html: `<p>We email a receipt for every payment, whether it is a single course, a Pro renewal or a Teams invoice. Many employers reimburse learning, so this article also covers how to get a VAT invoice and how to correct the details on one.</p>
<h2>Where your receipt goes</h2>
<p>Receipts are sent from <strong>billing@udemytest.dev</strong> to the email address you entered at checkout, usually within a few minutes of payment. The subject line is "Your Udemy Test Academy receipt" followed by the order number, for example <code>UTA-2026-000123</code>.</p>
<p>Each receipt shows:</p>
<ul>
<li>the order number and date</li>
<li>what you bought, such as "Product Management Foundations" or "Pro annual"</li>
<li>the amount, currency and any discount</li>
<li>VAT or sales tax, where it applies</li>
<li>the card brand and last four digits, or PayPal</li>
</ul>`
        },
        {
          type: 'text',
          html: `<h2>Cannot find a receipt?</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>Search your inbox, including spam and promotions folders, for <code>billing@udemytest.dev</code>.</p></li>
<li data-type="taskItem" data-checked="false"><p>Check whether you paid with a different email address, for example a work address.</p></li>
<li data-type="taskItem" data-checked="false"><p>If you paid with PayPal, PayPal also sends its own confirmation to your PayPal email.</p></li>
<li data-type="taskItem" data-checked="false"><p>For Pro and Teams, open the <strong>Manage subscription</strong> link in any earlier receipt; the portal lists every past invoice with a download button.</p></li>
</ul>
<p>Still missing? Email us with the date, amount and the last four digits of the card, and we will resend it.</p>`
        },
        {
          type: 'text',
          html: `<h2>Getting a business or VAT invoice</h2>
<p>If your employer needs a company name, address or VAT number on the invoice, you can add them yourself for subscriptions, or ask us for a single course.</p>
${callout('tip', 'Tip', 'Add your company details before you pay. For Pro and Teams, the payment provider checkout has an option to add a business name and tax ID, and it prints them on every future invoice.')}
<table><tbody>
<tr><th>You need to</th><th>Single course</th><th>Pro or Teams</th></tr>
<tr><td>Add a company name or address</td><td>Email us within 90 days of purchase</td><td>Manage subscription, then Billing information</td></tr>
<tr><td>Add an EU or UK VAT number</td><td>Email us within 90 days of purchase</td><td>Manage subscription, then Tax ID</td></tr>
<tr><td>Change the email receipts go to</td><td>Not possible after purchase</td><td>Manage subscription, then Billing email</td></tr>
<tr><td>Get a PDF of an old invoice</td><td>Email us</td><td>Manage subscription, then Invoice history</td></tr>
</tbody></table>
<p>We cannot change the amount or date on an issued invoice, because they are legal records. If the amount was wrong, we issue a credit note and a corrected invoice instead.</p>`
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Gather your details',
              body: 'Have your order number (for example UTA-2026-000123), the company name and address exactly as they should appear, and your VAT number if you have one.'
            },
            {
              heading: 'Email the billing team',
              body: 'Send them to support@udemytest.dev with the subject "Invoice details". For a single course, this must be within 90 days of purchase.'
            },
            {
              heading: 'Receive the updated invoice',
              body: 'We reissue the invoice with your company details within 2 business days. The order number, date and amount stay the same.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Reverse charge VAT</h2>
<p>For businesses in the EU or UK with a valid VAT number, invoices are issued without VAT under the reverse charge rules, and your business accounts for the VAT. Individuals pay VAT at the rate for their country.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with your order number and the details you need changed.</p>`
        }
      ]
    },
    {
      key: 'billCoupon',
      title: 'Use a coupon',
      aliases: ['Use a coupon'],
      icon: '🏷️',
      owner: 'priya',
      verify: 'expired',
      editedDaysAgo: 131,
      tags: ['billing'],
      feedback: [29, 6],
      views: 88,
      blocks: [
        {
          type: 'text',
          html: `<p>We run occasional promotions, such as a launch discount on a new course or a code shared at a community event. Some discounts are applied automatically; others need a coupon code at checkout. This article covers both.</p>
<h2>Discounts that apply automatically</h2>
<p>When a course is on sale, its course page shows the discounted price next to the original price, crossed out. Select <strong>Buy Now</strong> and the discounted price carries through to checkout. You do not need a code.</p>`
        },
        {
          type: 'screenshot',
          screenshot: 'course-landing',
          alt: 'Course landing page showing the price, a crossed-out original price and the Buy Now button'
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Open the course or plan',
              body: 'Find the course in Explore or on the academy home page, then select Buy Now. For Pro, select the plan on our pricing page.'
            },
            {
              heading: 'Find the discount code field',
              body: 'On the secure checkout page, look under the order summary for a link such as "Add promotion code" or "Have a coupon?". Select it to show the field.'
            },
            {
              heading: 'Enter the code and apply',
              body: 'Type or paste the code, for example SPRINGDATA20, and select Apply. Codes are not case-sensitive, but they must not contain spaces.'
            },
            {
              heading: 'Check the total before paying',
              body: 'The discount appears as its own line in the order summary and the total updates. Finish paying as usual; your receipt shows the discount.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>If the code does not work</h2>
<table><tbody>
<tr><th>Message or problem</th><th>Likely reason</th></tr>
<tr><td>Code is invalid</td><td>A typo or an extra space, often from copying. Type it by hand.</td></tr>
<tr><td>Code has expired</td><td>Most promotions run for 7 to 14 days. The end date is in the email or post where you found it.</td></tr>
<tr><td>Code does not apply to this product</td><td>The code is for a different course or plan, for example a Pro-only code used on a single course.</td></tr>
<tr><td>Code has already been used</td><td>Most codes work once per person. Some have a limited number of uses in total.</td></tr>
<tr><td>No field to enter a code</td><td>The item is already discounted. Coupons cannot be combined with a sale price.</td></tr>
</tbody></table>
${callout('important', 'Forgot to add the code?', 'If you paid without the code and the promotion was still running, email us within 7 days with your order number and the code. We refund the difference to your original payment method.')}
<h2>Frequently asked questions</h2>
<h3>Can I use two codes at once?</h3>
<p>No, one code per order.</p>
<h3>Do coupons work on renewals?</h3>
<p>Only if the promotion says so, for example "50% off your first 3 months of Pro". After that, the normal price applies.</p>
<h3>Do you offer student or non-profit discounts?</h3>
<p>Yes: 40% off Pro annual for full-time students and registered non-profits. Email us from your school or organisation address to get a code.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the code and a screenshot of the message you see.</p>`
        }
      ]
    },
    {
      key: 'billFailed',
      title: 'Payment failed',
      aliases: ['Payment failed'],
      icon: '⚠️',
      owner: 'priya',
      verify: null,
      editedDaysAgo: 15,
      tags: ['billing', 'troubleshooting'],
      feedback: [58, 8],
      views: 221,
      blocks: [
        {
          type: 'text',
          html: `<p>A failed payment is almost always fixable in a few minutes, and nearly all declines come from the bank or card rather than from the academy. Work through the checks below in order.</p>
${callout('info', 'Your access is safe for now', 'If a Pro or Teams renewal fails, you keep access for 7 days while we retry the payment. We email you after each failed attempt.')}
<h2>Quick checks</h2>
<ul data-type="taskList">
<li data-type="taskItem" data-checked="false"><p>The card number, expiry date and security code are correct. Amex codes are 4 digits on the front.</p></li>
<li data-type="taskItem" data-checked="false"><p>The billing postcode or ZIP matches the address your bank has on file.</p></li>
<li data-type="taskItem" data-checked="false"><p>The card has not expired and has enough available balance or credit.</p></li>
<li data-type="taskItem" data-checked="false"><p>Your card allows online and international payments. Some debit cards have these turned off by default in the banking app.</p></li>
<li data-type="taskItem" data-checked="false"><p>You completed the bank's security check (3-D Secure). This is the screen or banking app notification asking you to approve the payment; if it times out, the payment fails.</p></li>
</ul>`
        },
        {
          type: 'chart',
          title: 'Why payments were declined last quarter (%)',
          chart: 'pie',
          points: [
            ['Security check not completed', 34],
            ['Insufficient funds', 22],
            ['Card expired', 17],
            ['Blocked by bank fraud rules', 15],
            ['Incorrect card details', 9],
            ['Other', 3]
          ]
        },
        {
          type: 'text',
          html: `<h2>What the message means</h2>
<table><tbody>
<tr><th>You see</th><th>What to do</th></tr>
<tr><td>Your card was declined</td><td>Your bank refused the payment without a reason. Call the number on the back of the card or check your banking app, then try again.</td></tr>
<tr><td>Authentication failed</td><td>The 3-D Secure check was not completed. Try again and keep your banking app open to approve it.</td></tr>
<tr><td>Insufficient funds</td><td>Top up the card or use a different one.</td></tr>
<tr><td>Incorrect CVC or expired card</td><td>Re-enter the details carefully, or use a newer card.</td></tr>
<tr><td>Something went wrong, please try again</td><td>A temporary connection problem. Wait 5 minutes and try again; you have not been charged.</td></tr>
</tbody></table>
<h2>Still failing?</h2>
<ol>
<li>Try a different payment method. PayPal, Apple Pay and Google Pay often work when a card is blocked by fraud rules, because they use their own security check.</li>
<li>Try a different browser, or turn off ad blockers and privacy extensions for the checkout page; they can block the bank's security window.</li>
<li>For a failed renewal, update your card from the <strong>Manage subscription</strong> link in your receipt or in the failed payment email. We retry automatically. See [[billPaymentMethods|Payment methods]].</li>
</ol>
${callout('warning', 'Charged but no access?', 'Sometimes a bank shows a pending authorisation even though the payment failed. It disappears within 3 to 5 business days and you are not charged. If the payment shows as completed and you still cannot see the course in My Learning, email us with your receipt.')}
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] with the exact error message, the time you tried, and the last four digits of the card. Do not send the full card number.</p>`
        }
      ]
    },
    {
      key: 'billTeams',
      title: 'Buying for your team',
      icon: '👥',
      photo: '1522202176988-66273c2fd55f',
      owner: 'priya',
      verify: '180d',
      editedDaysAgo: 73,
      tags: ['billing', 'teams'],
      feedback: [33, 1],
      views: 67,
      blocks: [
        {
          type: 'text',
          html: `<p>Teams lets managers and L&amp;D leads give colleagues full access to Udemy Test Academy under one invoice. Customer support teams use it for Customer Support Academy, product teams for Product Management Foundations, and engineering teams for our React and Python tracks.</p>
<h2>How Teams works</h2>
<ul>
<li><strong>$25 per seat per month</strong>, billed monthly or annually, with a minimum of 5 seats ($125 per month).</li>
<li>Each seat is one named learner with their own account, progress and certificates.</li>
<li>Every seat includes all self-paced courses and 15% off cohort courses.</li>
<li>You get a monthly progress report showing who has enrolled, completed courses and earned certificates.</li>
<li>Annual Teams plans of 10 seats or more can pay by bank transfer against an invoice, on 30-day terms.</li>
</ul>`
        },
        {
          type: 'chart',
          title: 'Teams cost per month by number of seats (USD)',
          chart: 'line',
          points: [
            ['5 seats', 125],
            ['10 seats', 250],
            ['15 seats', 375],
            ['20 seats', 500],
            ['30 seats', 750],
            ['50 seats', 1250]
          ]
        },
        {
          type: 'process',
          steps: [
            {
              heading: 'Tell us about your team',
              body: 'Email support@udemytest.dev with the subject "Teams", your company name, the number of seats, monthly or annual billing, and the billing contact. For 50 seats or more, ask about volume pricing.'
            },
            {
              heading: 'Pay the first invoice',
              body: "Priya Nair's team sends a payment link or, for annual plans of 10 seats or more, an invoice. Add your company VAT number so it prints on the invoice."
            },
            {
              heading: 'Send us the learner list',
              body: "Reply with each learner's name and work email. We send each person an invitation to the academy, usually within 1 business day."
            },
            {
              heading: 'Learners accept and start',
              body: 'Each colleague accepts the invitation, sets a password or signs in with Google, and finds their courses in Explore and My Learning.'
            }
          ]
        },
        {
          type: 'text',
          html: `<h2>Adding, removing and swapping seats</h2>
<table><tbody>
<tr><th>Change</th><th>When it takes effect</th><th>Billing</th></tr>
<tr><td>Add a seat</td><td>Same business day</td><td>Charged pro rata for the rest of the period</td></tr>
<tr><td>Remove a seat</td><td>End of the current period</td><td>Seat stops renewing; minimum of 5 still applies</td></tr>
<tr><td>Reassign a seat to a new colleague</td><td>Same business day</td><td>No charge</td></tr>
</tbody></table>
${callout('tip', 'When someone leaves', 'Reassigning a seat moves the licence, not the learning. The person who leaves keeps the certificates they earned, and their verification links keep working. Their course progress stays on their own account.')}
<h2>Frequently asked questions</h2>
<h3>Can a learner who already has Pro join our team?</h3>
<p>Yes. We move them to the team seat and refund the unused part of their Pro subscription to their own payment method.</p>
<h3>Can we choose which courses the team sees?</h3>
<p>Teams includes the whole self-paced catalogue. If you need a private, custom course for your company, ask us about a tailored programme.</p>
<h3>Is there a free trial?</h3>
<p>We offer a 14-day pilot for up to 5 seats so you can check fit before buying.</p>
<p><strong>If this didn't help:</strong> [[tsContact|contact support]] and mention Teams in the subject line; Priya Nair replies to team enquiries personally.</p>`
        }
      ]
    }
  ]
};
