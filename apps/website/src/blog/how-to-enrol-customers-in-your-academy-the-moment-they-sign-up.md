---
title: 'How to Enrol Customers in Your Academy the Moment They Sign Up'
description: 'Connect your sign-up flow to ClassroomIO with one API call and one webhook, so every new customer lands in your onboarding course and your product knows when they finish.'
imageUrl: '/blog/how-to-enrol-customers-in-your-academy-the-moment-they-sign-up.png'
date: '2026-12-11'
author: Hamzat Abdul-muizz
avatar: /blog/hamza.jpg
role: QA/Developer Relations Engineer
tags: ['API', 'Developers']
published: true
---

![how-to-enrol-customers-in-your-academy-the-moment-they-sign-up](/blog/how-to-enrol-customers-in-your-academy-the-moment-they-sign-up.png)
_How to Enrol Customers in Your Academy the Moment They Sign Up_

[ClassroomIO](https://classroomio.com) is an LMS for companies that train people on their product: their customers, their partners and their own staff. It answers one question: how do I spend less time and money teaching customers how to use what I sell?

This guide shows you how to connect ClassroomIO to a system you already have, using the public API. When a customer signs up for your product, your code enrols them in your onboarding course. When they finish the course, ClassroomIO tells your product, and your product marks them as onboarded. Nobody on your team has to do it by hand.

The same pattern works for more than customer onboarding:

- **Customer academy:** every new customer gets the onboarding course the moment they sign up.
- **Partner certification:** a new reseller joins your partner portal and is enrolled in the certification course. When they pass, your portal lists them as certified.
- **Employee training:** a new hire is added to your HR system and gets the compliance course on day one.
- **Feature unlocks:** a customer finishes the advanced course, and your product turns on the advanced feature for them.

The full code is on GitHub: [classroomio-enrol-on-signup-demo](https://github.com/buildwithhamzat/classroomio-enrol-on-signup-demo). It has two commits, before and after, so you can see exactly what changed.

Not into the technical details? Our [help docs](https://classroomio.com/help) explain how to enrol students and set up automations from the dashboard.

## Three ways to use ClassroomIO

ClassroomIO is a programmable LMS. You can run your academy three ways:

- **The dashboard**, when you want to click through it yourself.
- **The [public API](https://classroomio.com/docs/api)**, for your own code and tools like Zapier.
- **MCP**, so AI tools like Claude, ChatGPT, Cursor and VS Code can build and manage courses for you.

This guide is about the second: one API call to enrol a customer, and a webhook so ClassroomIO can tell you what happened next.

## Before you start

- **A ClassroomIO account.** [Sign up here](https://classroomio.com/signup) if you don't have one.
- **The Growth, Scale or Enterprise plan.** The API and webhooks come with these plans. See [pricing](https://classroomio.com/pricing).
- **A published onboarding course.** Open it in the dashboard and copy its id from the URL, the part after `/courses/`.
- **An API key.** Create one in **Automation → API**. Copy it straight away, you won't see it again.
- **Node.js 22.9 or later and Docker**, if you want to run the demo app.

![The onboarding course, published, in the ClassroomIO dashboard](/blog/enrol-on-signup-courses.png)

![The course id in the dashboard URL, after /courses/](/blog/enrol-on-signup-course-id.png)

![API keys under Automation → API](/blog/enrol-on-signup-api-key.png)

The demo app reads these from `.env`:

```bash
CLASSROOMIO_API_URL=https://api.classroomio.com/public-api/v1
CLASSROOMIO_API_KEY=
CLASSROOMIO_COURSE_ID=
CLASSROOMIO_WEBHOOK_SECRET=
```

## Before and after

To show this, I built a small app for **Acme Solar**, a made-up company that sells software to monitor solar panels. Every new customer should take its onboarding course.

**Before**, onboarding was manual. A customer signs up, then someone on the team adds them to the course in ClassroomIO by hand. When the customer finishes, the same person opens the team view and clicks **Mark onboarded**. That means one person whose job includes watching for new sign-ups every day. When they're busy or on leave, customers get missed and never take the course.

![The Acme Solar team view before: someone clicks Mark onboarded for each customer](/blog/enrol-on-signup-before.png)

**After**, nobody has to do anything. Sign-up enrols the customer, and the team view updates itself as they join and finish the course.

![The Acme Solar team view after: each customer is Invited, In the course or Done on their own](/blog/enrol-on-signup-after.png)

In code, the whole change to sign-up is one line in `services/customer.service.ts`:

```diff
 async signUp(input: NewCustomer): Promise<Customer> {
   const existing = await customerRepository.findByEmail(input.email);
   if (existing) return existing;

   const customer = await customerRepository.create(input);
   console.log(`New customer signed up: ${customer.email}`);

+  await onboardingService.enrol(customer);
+
   return customer;
 },
```

The rest of this guide is what sits behind that line, and the webhook that closes the loop.

## Step 1: Enrol the customer when they sign up

Enrolling is one request: send the customer's email to the course's `enrollments` endpoint. In the demo app, that's `integrations/classroomio/client.ts`:

```ts
export const classroomioClient = {
  async enrol(email: string): Promise<EnrolmentResult> {
    const { apiUrl, apiKey, courseId } = classroomioConfig;

    const response = await fetch(`${apiUrl}/courses/${courseId}/enrollments`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json'
      },
      body: JSON.stringify({ email }),
      signal: AbortSignal.timeout(10_000)
    });

    const body = (await response.json().catch(() => null)) as ApiResponse<EnrolmentResult> | null;

    if (!body?.success) {
      throw new ClassroomIOError(body?.error ?? `ClassroomIO answered ${response.status}`, response.status, body?.code);
    }

    return body.data;
  }
};
```

`AbortSignal.timeout(10_000)` gives up after 10 seconds, so a slow answer never keeps a new customer waiting on the sign-up page.

ClassroomIO answers with what it did:

```json
{
  "success": true,
  "data": {
    "status": "invited",
    "memberId": null,
    "inviteId": "6f1c2a9e-3b4d-4e8f-9a1b-2c3d4e5f6a7b",
    "inviteLink": "https://acme.myclassroomio.com/course/acme-solar-onboarding/enroll?invite_token=…",
    "email": "ada@example.com"
  }
}
```

The `status` field tells you which case you hit:

| `status`           | What it means                                                         |
| ------------------ | --------------------------------------------------------------------- |
| `enrolled`         | They already had an account in your academy, so they're in the course |
| `invited`          | They're new, so ClassroomIO emailed them an invite to the course      |
| `already_enrolled` | They were already in the course. Nothing changed                      |
| `already_invited`  | They already had an invite. Nothing changed                           |

![The email a customer gets when they already have an account and are enrolled straight away](/blog/enrol-on-signup-email.png)

## Step 2: Save the status, and plan for failures

Save the status on the customer, so your team can see where each one is. In `services/onboarding.service.ts`, the demo app turns the four answers into two of its own:

```ts
function toEnrolmentStatus(result: EnrolmentResult): EnrolmentStatus {
  const isEnrolled = result.status === 'enrolled' || result.status === 'already_enrolled';

  return isEnrolled ? 'enrolled' : 'invited';
}
```

Then it saves the status, and catches any failure:

```ts
async enrol(customer: Customer): Promise<void> {
  try {
    const result = await classroomioClient.enrol(customer.email);

    await customerRepository.updateEnrolmentStatus(customer.email, toEnrolmentStatus(result));
    console.log(`ClassroomIO: ${customer.email} is ${result.status}`);
  } catch (error) {
    // Sign-up still succeeds. The team view shows a Retry button for this customer.
    console.error(`ClassroomIO: could not enrol ${customer.email}:`, error instanceof Error ? error.message : error);
  }
},
```

Sign-up should never fail because the call failed. Three cases are worth knowing:

- **Retrying is safe.** Calling the endpoint again for the same email changes nothing; you get `already_enrolled` or `already_invited` back. That's why the demo can show a **Retry** button.
- **Staff can't be enrolled as students.** If the email belongs to an admin or tutor in your organization, you get `409` with the code `STAFF_CANNOT_ENROLL`.
- **New invites have an hourly limit.** One API key's creator can send 60 new invites per course per hour. A big burst of sign-ups can get `429`. Retry those later.

## Step 3: Listen for webhooks

Enrolling is half the job. To mark a customer as onboarded, your product needs to know when they join and when they finish. ClassroomIO tells you with webhooks.

In ClassroomIO, open **Automation → Webhooks** and create one:

- **Payload URL:** your app's address plus `/webhooks/classroomio`.
- **Events:** `course.member.added` and `course.completed`.

Copy the signing secret into `CLASSROOMIO_WEBHOOK_SECRET`.

ClassroomIO only sends webhooks to a public HTTPS address. While you develop on your laptop, open a tunnel with `cloudflared tunnel --url http://localhost:3000` or `ngrok http 3000`, and use the address it gives you.

![Creating a webhook under Automation → Webhooks](/blog/enrol-on-signup-create-webhook.png)

When a customer finishes the course, ClassroomIO sends a `POST` like this (shortened):

```http
POST /webhooks/classroomio
Content-Type: application/json
X-Cio-Event: course.completed
X-Cio-Timestamp: 1765450530
X-Cio-Signature-256: sha256=…

{
  "id": "evt_01c9f0a8e2b14d7f9a3b5c6d7e8f9012",
  "type": "course.completed",
  "createdAt": "2026-12-11T12:15:30.000Z",
  "data": {
    "courseId": "98e6e798-f0bd-4f9d-a6f5-ce0816a4f97e",
    "completedAt": "2026-12-11T12:15:30.000Z",
    "student": { "name": "Ada Lovelace", "email": "ada@example.com" }
  }
}
```

### Check the signature first

Anyone can send a `POST` to your webhook URL, so check that it really came from ClassroomIO before you trust it. ClassroomIO signs the text `<timestamp>.<body>` with your webhook secret and sends the result in `X-Cio-Signature-256`. You sign the same text with your copy of the secret. If the two match, the request came from ClassroomIO and nobody changed it.

That's all of `integrations/classroomio/signature.ts`:

```ts
import { createHmac, timingSafeEqual } from 'node:crypto';

import { classroomioConfig } from './config';

const MAX_AGE_SECONDS = 5 * 60;

type SignedRequest = {
  rawBody: string;
  timestamp: string | undefined;
  signature: string | undefined;
};

export function isValidWebhookSignature({ rawBody, timestamp, signature }: SignedRequest): boolean {
  if (!timestamp || !signature) return false;
  if (isTooOld(timestamp)) return false;

  const expected = sign(`${timestamp}.${rawBody}`);

  return isSameText(signature, expected);
}

function isTooOld(timestamp: string): boolean {
  const ageInSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));

  return !Number.isFinite(ageInSeconds) || ageInSeconds > MAX_AGE_SECONDS;
}

function sign(payload: string): string {
  const hash = createHmac('sha256', classroomioConfig.webhookSecret).update(payload).digest('hex');

  return `sha256=${hash}`;
}

function isSameText(a: string, b: string): boolean {
  const first = Buffer.from(a);
  const second = Buffer.from(b);

  return first.length === second.length && timingSafeEqual(first, second);
}
```

Two details matter here:

- **Use the raw body.** The signature is made from the exact bytes ClassroomIO sent. Check it before you parse the JSON, because parsing and re-encoding can change the text.
- **Reject old requests.** `isTooOld` stops someone from saving a real request and sending it again later.

The route in `routes/webhook.routes.ts` reads the raw body, checks the signature, then hands the event on:

```ts
webhookRoutes.post('/classroomio', express.raw({ type: 'application/json' }), async (req, res) => {
  const rawBody = Buffer.isBuffer(req.body) ? req.body.toString('utf8') : '';

  const isFromClassroomIO = isValidWebhookSignature({
    rawBody,
    timestamp: req.get('X-Cio-Timestamp'),
    signature: req.get('X-Cio-Signature-256')
  });

  if (!isFromClassroomIO) {
    res.status(401).send('Invalid signature');
    return;
  }

  const event = JSON.parse(rawBody) as WebhookEvent;
  console.log(`ClassroomIO webhook: ${event.type} (${event.id})`);

  await onboardingService.handleWebhook(event);

  res.sendStatus(200);
});
```

## Step 4: Close the loop

Now update the customer from the event. Back in `services/onboarding.service.ts`, the demo ignores events from other courses, then:

- `course.member.added` means the customer accepted the invite, so they're **In the course**.
- `course.completed` means they finished, so they're marked **Done**.

```ts
async handleWebhook(event: WebhookEvent): Promise<void> {
  if (event.data.courseId !== classroomioConfig.courseId) return;

  if (event.type === 'course.member.added') {
    await onMemberAdded(event.data as CourseMemberAddedData);
  }

  if (event.type === 'course.completed') {
    await onCourseCompleted(event.data as CourseCompletedData);
  }
}
```

```ts
async function onMemberAdded(data: CourseMemberAddedData): Promise<void> {
  const email = data.email ?? data.student?.email;

  if (email) await customerRepository.updateEnrolmentStatus(email, 'enrolled');
}

async function onCourseCompleted(data: CourseCompletedData): Promise<void> {
  const email = data.student?.email;

  if (email) await customerRepository.markOnboarded(email);
}
```

Answer `200` quickly. If ClassroomIO gets anything else, or no answer within 10 seconds, it tries again, so the same event can arrive twice. That's fine here: each event only sets a value, and setting it twice gives the same result.

`onCourseCompleted` is also where you'd unlock a feature, send a "you're all set" email, or tell your customer success team.

After a test sign-up, the webhook shows as **Healthy** in the list:

![The webhook showing as Healthy after a test sign-up](/blog/enrol-on-signup-webhook-healthy.png)

## Demo video

<!-- YouTube video: walkthrough of the integration code and a live sign-up → invite → complete run -->

## What's next

Right now, a new customer gets an invite email and creates a ClassroomIO login. In a later guide, we'll use **Token Auth** so customers open the academy straight from your product, without a second login.

If you're interested in learning more about how ClassroomIO helps you run training for your company or organization, check out [classroomio.com/help](https://classroomio.com/help).

If you found this helpful, don't forget to drop a like or a comment. See you in the next one!
