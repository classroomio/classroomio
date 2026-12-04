# Onboarding PRD

## Status
- Shipped on `feat/onboarding-v2` and replaces the old six-question onboarding for new creators. Built from [#1340](https://github.com/classroomio/classroomio/issues/1340) and the two PRDs it merged (AI bootstrap, platform showcase).
- This file is the **product** spec: what a new user goes through, what they see, and what is created. The implementation record — routes, tables, services, tests, and the parts that were planned but not built — is [`prd/onboarding-v2/implementation-plan.md`](../onboarding-v2/implementation-plan.md).

## Date
- November 28, 2026

## Purpose
A new creator should finish onboarding inside a branded academy that already has courses in it, and should see what a good course looks like without building one first.

The old onboarding asked for an organisation and five details, then dropped the person on an empty dashboard. They had no reference for what a course should look like, never saw the landing page themes (which live in Settings), and had to design branding and a first course by hand. For a creator who already has product content on a website, that was the moment they left.

## Who it is for
1. SaaS founders launching a product academy.
2. Customer-success and enablement teams running customer education.
3. Operations teams running employee and compliance training.
4. Independent creators selling self-paced courses.

What they are trying to get done: turn what they already know about their product into structured training, launch something branded without setting everything up themselves, see a good course before writing one, and reach a publishable state in one sitting.

## What a new user goes through
Three screens, each its own address so a refresh and the browser Back button work:

1. **Your business** (`/onboarding/business`) — who they are, what they teach, and what they know about their product.
2. **Preparing your workspace** (`/onboarding/preparing`) — the courses are made while they watch.
3. **Customise** (`/onboarding/customise`) — academy name, logo, brand colour and a landing-page theme, previewed live.

**Continue** on Customise finishes setup and opens the organisation's Courses page, where the new courses are waiting and the welcome dialog and tour follow.

There is no separate account screen, no verify email screen, no separate workspace screen and no "build your first course" step. Sign-up stays the existing page, and the organisation is created on the business screen. No screen shows a progress bar.

---

## 1. Your business

One screen, six numbered cards in an accordion. The first card is open when the screen loads; everything is saved as they go, so a refresh never loses an answer.

**Header:** "About your business", then "Tell us about **your team**", then "We use your answers to draft your starter courses.", with "You can change any of this later." under the cards.

### The six cards

| # | Card | What it asks | Required |
| --- | --- | --- | --- |
| 01 | Your academy | Full name, organisation name, academy subdomain | Yes |
| 02 | First outcome | What they want their academy to do first | Yes |
| 03 | Your business | A website address, or a short description | Yes |
| 04 | Your team | Their role and the company size | Yes |
| 05 | How customers learn today | How customers learn the product now | Yes |
| 06 | How did you hear about us? | Where they found ClassroomIO, optionally which AI assistant recommended it | No |

### How the cards behave
- A card can be opened once every required card before it is answered. A locked card is dimmed, outlined in dashes, marked with a lock, and says "Answer the cards above to open this one. Locked." to screen readers. They can always go back to an answered card and change it.
- The open card has a blue outline. An answered card folds with a check and a one-line summary of the answer.
- Choosing a single answer closes the card and opens the next one that still needs an answer after a short pause.
- **Continue** moves through the cards one at a time. On a card that is not answered it stays there, opens that card and shows its message instead of moving on. It only submits once every required card is answered, and then keeps its loading state from the click until the next screen is there.

The messages shown for an unanswered card:

| Card | Message |
| --- | --- |
| 02 | Choose a first outcome. |
| 03 | Add your website or describe what you offer. |
| 04 | Choose your role and company size. |
| 05 | Choose how customers learn today. |

### 01 Your academy
A monospace greeting applies their name as they type it. Three fields:

| Field | Rules |
| --- | --- |
| What's your full name? | Prefilled from their profile. At least 5 characters. Hint: "This is how teammates and learners will see you." Error: "Enter your full name (at least 5 characters)." |
| What's the name of your organization? | At least 5 characters, no leading or trailing hyphen. Errors: "Organization must contain 5 or more characters", "Organization name cannot start or end with a hyphen". |
| Academy subdomain | The address customers will see, with the academy's own domain after it. Follows the organisation name until they edit it. At least 5 characters, letters, numbers and hyphens only, no leading or trailing hyphen. |

The subdomain is checked while they type: "Checking availability", then "Subdomain available" or the reason it cannot be used — "This subdomain is already taken. Try another one.", "This subdomain is reserved. Try another one.", or the character and length rules. The check never blocks typing, and the server checks again when they continue, so a name taken in the meantime still comes back as an error on this field.

This card is why there is no separate workspace screen: the organisation is created from here, on Continue.

### 02 First outcome
Four numbered cards in a 2×2 grid; the chosen card fills with the brand colour.

| Option | Hint |
| --- | --- |
| Onboard new customers | A new customer onboarding path |
| Explain our product | Core how-to courses |
| Increase adoption | A path past go-live |
| Cut repetitive tickets | A most-asked-questions course |

The answer also records what the person says they are training for, which shapes the starter courses.

### 03 Your business
A toggle between **Website URL** and **Describe your business**.

- **Website URL:** one field, bare domains accepted (the product adds `https://`). If the link does not look like a public website, they see "That link doesn't look right. Check the spelling, or describe your business instead." with a one-click switch to the description.
- **Describe your business:** up to 1,000 characters with a counter; fewer than 20 characters does not count as answered. Placeholder "What do you offer and who uses it?", hint "Add a sentence or two so we can draft relevant courses."
- **Skip website analysis** is always available. It uses sample courses instead and records no website.

The hint under the toggle says "Used to pick and draft your starter courses." When AI is not configured on the installation, it says "We'll start you with sample courses you can edit."

A website is what makes the difference between courses written from the person's own product material and sample courses. It is read only for this purpose, and only when they continue.

### 04 Your team
Two rows of pills.

- **You are:** Founder or CEO, Customer Success, Customer Education, Product, and a **More** menu holding Marketing or Growth, Support, Operations and Something else.
- **Company size:** Just me, 2-9 people, 10-50 people, 51-200 people, 200+ people.

### 05 How customers learn today
Pills: They figure it out on their own; Live onboarding sessions or calls; Help docs and support; We don't have training yet.

### 06 How did you hear about us?
Optional. Nine sources, including "Other" (which asks "Where did you find us?"). Choosing **AI assistant** asks "Which one recommended us?" with ChatGPT, Claude, Gemini, Grok, Perplexity and Other. **Skip** closes the card without an answer.

---

## 2. Preparing your workspace

A full-screen wait with the academy logo, a four-row checklist on the left and a stack of course blocks on the right. It is not a counted step in any progress bar.

### The checklist
Rows read "Understanding your product", "Preparing your customer education content", "Organising your starter courses" and "Setting up your workspace". Each is waiting, working (a spinning ring and "Working") or done (a check and "Done"). The heading above changes with the row: "Reading your **business**", "Drafting your **courses**", "Organising your **courses**", "Setting up your **workspace**". A small line under the text says what is happening ("Step 2 of 4: Preparing your customer education content", or "{ready} of {total} courses ready" once courses exist) and reads it out for screen readers.

### With a website
The screen shows the site being read, then the courses being planned, then written. Under the first row they see what is being read, such as "Help center · 140 pages"; under "Organising your starter courses" they see the planned course titles. The stack on the right fills with one block per course — planned, writing, ready, or couldn't build — with a workspace block once the last row is reached. Muted, dashed placeholder blocks stand in for courses until the first one exists.

- **Continue — we'll keep building** is available from the start. It goes to Customise and the courses keep building in the background; they appear on the Courses page as they finish, and an email arrives when they are all done. The screen says so.
- **Continue** appears once the first course is ready or the build ends. They are never moved on automatically.

### Sample courses (skipped, or no AI on the install)
A short sample sequence plays — about 400 ms per row — while four sample courses are added, so the wait matches what a website would look like. "Continue" appears when the sequence ends. The sub-line reads "Setting up sample courses you can edit."

### With an AI model and no website, or a website on an install without one
The four starter courses are drafted by a model from the description or the site, and a course that is not ready in time is replaced by a sample one. Continue appears when drafting ends, or after 60 seconds from the start, whichever comes first. A secondary "Continue — we'll keep building" lets them leave earlier.

### When something goes wrong
Every failure has a way forward, and the workspace is never lost:

| What happened | What they see |
| --- | --- |
| The website could not be read | "We couldn't read your website" / "We used sample courses instead. You can edit them or regenerate after you finish.", and Continue is available at once |
| Drafting did not finish, but some courses exist | "We couldn't finish drafting your courses" and the same advice |
| Nothing was created at all | "We couldn't prepare your courses" / "Your workspace is safe. Only the starter courses failed.", with **Try again** (while they have tries left) and **Continue without them** |
| The site had nothing worth teaching, or the build stopped | The reason in plain words, with **Continue without them** and, while they have tries left, **Try again** |
| A newer attempt replaced this one | "This course build was stopped", and Continue |

Up to three more attempts at preparing courses are allowed; past that, **Try again** is replaced by advice to create the courses from the Courses page.

### The starter courses
Four fixed courses, the same for every new workspace:

1. Getting Started with {Product}
2. Core Workflows, Step by Step
3. Collaborating with Your Team
4. Getting Help and Next Steps

Each has three sections of three lessons. They are created as unpublished drafts, each with its own banner, and nothing is published on the person's behalf. When the courses come from a website build they are written from that site, and each says what it was built from — the documentation, the product pages, articles about the field, or a draft outline when nothing could be read.

---

## 3. Customise

A live preview of the person's own academy with their content in it, a floating pill over it for identity and colour, and a strip of landing-page themes below.

**Top bar:** the logo, "Preview · {Theme}" with a **Free** or **Premium** tag (or "Previewing · {Theme}" while trying another theme), **Back** to the business screen, and **Continue**.

### The preview
The frame shows the real public landing page for the selected theme — the same components a visitor sees — at the academy's address, with the person's name, logo, brand colour and their starter courses already listed. It changes as they change the name, logo, colour or theme. It is a preview only: links inside it do not work.

To look at a theme without applying it, they choose it from the strip: the bar above says "Previewing · {Theme}" and **Apply theme** appears. A theme the plan does not include shows **Use this theme**, which opens the upgrade prompt instead.

### Name and logo
The pill shows the logo (or initials), the academy name and a pencil. Opening it allows:

- editing the **Academy name** (the same rules as the organisation name);
- uploading a logo — "Drop your logo here" or "or click to choose · PNG, JPG or SVG", with "That file is not an image." for anything else, and a **Remove** action;
- **Use the logo from your website** when the site had one.

### Brand colour
Five presets — Blue, Rose, Green, Orange, Purple — plus **Custom** (HEX or RGB) and a sixth "From your website" swatch when the site suggested a colour. The default is the colour found on their website, or Blue. **Reset** brings that back and says "Brand colour reset."

Invalid custom colours keep the last valid one and read "Use a HEX value like #5B5FEF or RGB like rgb(91, 95, 239)." A colour that would make white text hard to read shows "Low contrast." / "Links on your academy will be hard to read." without blocking it. If the colour came from the website and had to be darkened, they are told: "We darkened your website colour slightly so text stays readable."

The brand colour drives buttons and links across the academy.

### Themes
Eleven themes, scrolled sideways, each with a thumbnail, name, a preview action and a tag.

- **Quartz is free and is the default.** Minimal, Bold, Classic, SaaS, Tech, Studio, Corporate, Terminal, Editorial and Vibrant need a paid plan: their tag reads **Premium** on the free plan and **Included** when the plan covers them.
- Choosing a theme the plan does not cover opens the upgrade prompt. If they go through with checkout, the customisation they had made is kept and comes back with them. The plan is checked on the server as well, so a theme is never saved without the plan.
- Self-hosted installations include every theme.

### Finishing
**Continue** saves the name, logo, brand colour and theme, creates the starter courses from what was drafted (a website build may already have created them), and finishes onboarding onto the organisation's Courses page. **Back** returns to the business screen with every answer intact.

---

## 4. After onboarding

### The Courses page
The organisation's Courses page opens with the starter courses in it, in the usual course card: its own banner, the "Self paced" tag, an Unpublished label, and lesson and student counts. Nothing is published.

While a website build is still running, an admin also sees a card on this page with its progress, and the list refreshes as courses arrive. The person can start editing any course straight away.

### The welcome dialog
Once onboarding is complete and the email is verified, a dialog greets them on the Courses page:

- **Welcome to your workspace**
- "We added a few sample courses to get you started. Feel free to edit, publish or delete them." when there are courses, or "Your workspace is ready. Create a course whenever you like." when there are none.
- **Later** and **Take the tour**.

Closing it, Escape, or clicking outside counts as **Later**.

### The tour
Six steps over the dashboard, each a small card with "n of m", **Next**, **Back** from step 2, and **Skip tour**. A soft spotlight with a blue ring shows what each step is about; steps whose target is not on screen are skipped, and on a phone the card becomes a bottom sheet.

| # | Title | What it says | Click to continue |
| --- | --- | --- | --- |
| 1 | Explore your courses | Your starter courses live here. They stay as drafts until you publish them. | No |
| 2 | Open a course | Open the first course to see its lessons and edit them. | Yes |
| 3 | Create another course | Start from a blank course or pick a template from the gallery. | No |
| 4 | Design your landing page | Choose a theme, edit the sections and see the preview change as you type. | Yes |
| 5 | Invite your learners | Add students and tutors, and see who has joined. | Yes |
| 6 | Preview your academy | Open your academy to see what learners see. | Yes |

Progress is kept with the account, not in the browser, so the tour resumes where they left off on any device. Escape ends it.

---

## 5. Owner edit bar on the public academy

Not part of onboarding, but shipped with it. When an admin or tutor of the academy views the academy's own public pages, a floating pill at the bottom centre says "Viewing as owner" and links to the right dashboard screen. Learners and signed-out visitors never see it — it is not rendered for them at all.

| Page | Links |
| --- | --- |
| Catalog | **Edit courses** (primary) and **Edit page design** |
| Course | **Edit landing page** (primary), **Edit lessons**, **Settings** |

Links go to the admin app, never to the academy's own domain. On a narrow window the "Powered by ClassroomIO" badge moves up to sit above the bar.

---

## 6. What is not in this version

These were planned and are **not built**. Where a feature was dropped from the flow, what happens instead is noted.

| Not built | What happens instead |
| --- | --- |
| A Sample badge on starter courses | Starter courses are ordinary unpublished drafts. The welcome dialog tells the person they are samples, and the course list does not distinguish them. |
| Renaming or removing starter courses from Customise | Courses are created as they were drafted and are renamed, published or deleted from the course editor after onboarding, or the Courses page. |
| **Skip to academy** and **Skip to my courses** | Customise has one exit, Continue, which finishes onboarding onto the Courses page. |
| The welcome video | No video plays; the tour introduces the dashboard instead. |
| The AI course-builder step | There is no builder step. A first course is created from the organisation home page or the Courses page, with the dashboard assistant, after onboarding. |
| A progress bar and step counter | The three screens are titled and, where it helps, the preparing checklist counts its own four rows. |
| A feature flag or percentage rollout | This is the only onboarding for new creators; the old flow was removed. |
| A "trusted by" logo wall and approved-testimonial carousel | The business screen shows the existing customer testimonial widget. |
| Persona paths (SaaS academy, customer enablement, compliance) | The first outcome plays that role: it shapes what the starter courses emphasise. |

## 7. What we do not do

- Publish anything on the person's behalf. Every course stays a draft until they publish it.
- Clone or migrate a documentation site. A website is read to write courses from it, not imported wholesale.
- Offer branded or custom domain setup inside onboarding. That stays in Settings.
- Write starter content in the person's language. AI-written courses follow the account's language; the static sample courses are English, and they are told after onboarding that they can edit them.
- Replace the import providers (Teachable, Thinkific, SCORM, CSV) for people with existing course libraries.

## 8. Decisions

1. **The same four starter courses for everyone.** No goal-matched variants: the four fixed courses are good enough for every new workspace and keep the product simple. If variants are ever wanted, the first outcome is the field to key on.
2. **The organisation is created on the business screen.** One screen, one Continue, one chance for the subdomain check to fail in front of the person who chose the name. There is no separate "your academy" screen and no separate verify step before it.
3. **Premium themes need a paid plan.** They can be previewed, but never applied or saved on the free plan, and the server refuses them even when the UI is bypassed.
4. **The website is the only thing that changes what the courses are.** With a website, the courses are written from the person's own product material; without one, they are sample courses. A description gives the model context but not material.
5. **Never strand the person.** Every failure on the preparing screen has Continue; the workspace itself is created before any course is.
6. **Courses are drafts and carry their source.** Nothing is published, and each course knows what it was written from, so the person can judge how much to trust it.
7. **No builder step.** The old plan built a first course inside onboarding. It shipped without it: the assistant is available right after onboarding, and a first course is a normal course the person creates with it.

**Still open**
- Should starter courses get an explicit Sample badge on the Courses page and in the list view? The old plan asked for one; no code renders it today.
- Should there be a "skip to my academy" exit for people who only want the branded academy and not the courses page?
- Should non-English accounts see a note that the sample courses are in English?
- How many tries at preparing courses should a person get beyond the current three?

## 9. What we measure

- **Completion:** accounts that finish onboarding divided by accounts that reach the business screen.
- **Time:** median time from starting onboarding to finishing it, from the completion event.
- **Website analysis failure:** the share of jobs that end unreadable or with no courses, kept under 5%.
- **First course in the same session:** how many people open or edit a starter course, or create one, in the same session as onboarding.

The events that carry these numbers are listed in the implementation plan (§12.2).

## 10. Screens and states

- **Mobile:** every screen works at 390 px. The business screen is one column, preparing stacks, and Customise keeps its theme strip as a sideways scroller.
- **Reduced motion:** nothing depends on animation. The block stack, the sample sequence, the caret, spinners and the tour spotlight all show their end state.
- **Keyboard and screen readers:** the accordion, pills and colour swatches are operable and labelled; the preparing screen announces its progress and the tour keeps focus in its card.
- **Errors:** every error names what to do next, and no error leaves the person without a way to continue.
