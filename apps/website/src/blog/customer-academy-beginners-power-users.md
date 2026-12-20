---
title: 'How to Build a Customer Academy for Beginners and Power Users (7 Tips)'
description: 'Teach new customers and power users in one customer academy. Seven tips to map learners, define terms once, add optional deep dives and use learning paths.'
imageUrl: 'https://classroomio.com/blog/customer-academy-beginners-power-users.png'
date: '2026-12-20'
author: Rotimi-Ibitoye Faith
avatar: https://assets.cdn.clsrio.com/www/team/faith/faith-192x192.png
role: Growth Marketer
tags: ['Customer Education', 'Guides']
published: true
---

![Teach beginners and power users in one academy: an admin onboarding path that unlocks in order next to an advanced workflows path that is open to a four-year power user](/blog/customer-academy-beginners-power-users.png)

Picture two customers opening your academy on the same morning. One signed the contract last week and still isn't sure where the settings page is. The other has been with you for four years and has found features your own support team forgets exist.

Both expect the academy to make sense to them, and that's hard to pull off. Pitch a lesson at the newcomer and the veteran is bored by the second paragraph. Pitch it at the veteran and the newcomer gives up, then emails support with the exact question the lesson was meant to answer.

There's research behind that feeling. Learning scientists call it the expertise reversal effect: help that beginners need can get in the way of people who already know the material. A [2025 meta-analysis in Learning and Instruction](https://doi.org/10.1016/j.learninstruc.2025.102142) pulled together 60 studies with nearly 6,000 learners and found it held up. Extra help lifted beginners and held back the people who already knew the topic.

You don't need two academies to fix this. You need one that lets each person find their own level. If you're still working out what goes in an academy at all, read [what a customer academy is](/blog/what-is-a-customer-academy) first. Here's how we'd approach the rest.

## 1. Know who you are teaching before you write

It's tempting to write for an average customer. The trouble is, nobody on your account list is average.

So before you outline anything, look at who actually logs in. Two things usually separate them. The first is role. The admin who sets up the account needs different lessons from the person using the product every day, and both need different ones from the developer connecting your API. The second is time. Someone in their first month needs the basics, while someone in their third year wants to know what changed and what they still haven't tried.

Sketch that as a grid, with roles down the side and time across the top. Every box with real people in it is an audience you're writing for. For most products that's a handful, not dozens. If you're starting from scratch, our [30-day launch plan](/blog/customer-academy-launch-plan) shows where this step fits.

![A grid of who logs in, with admin, everyday user and developer roles down the side and the first 30 days and year two and up across the top, giving five audiences to write for](/blog/customer-academy-beginners-power-users-audience-grid.png)

## 2. Define terms once, and link to them everywhere

Jargon loses beginners faster than anything, and the people writing the lessons almost never notice it. Researchers call this the curse of knowledge. In a [2023 study in Memory & Cognition](https://doi.org/10.3758/s13421-022-01382-3), people who had just learned a set of facts got worse at judging what novices knew, and trying to correct for it didn't help.

The obvious fix, explaining every term in every lesson, is exactly the kind of extra help that wears out power users. A lighter approach works better. Write one short glossary lesson in plain words, and the first time a lesson uses a term, link it there. When a feature gets renamed, you update one page instead of twenty.

Beginners click through when they're lost, and power users barely notice the link. If your help docs already have a glossary, point to that instead. We wrote about what belongs in your docs and what belongs in your academy in [docs vs company academy](/docs-vs-company-academy).

## 3. Make the basics required and the deep dives optional

Not everyone has to finish everything. Pick the lessons every customer must complete and make the rest optional.

Designers call this progressive disclosure. In a [2026 article on progressive disclosure](https://jakobnielsenphd.substack.com/p/progressive-disclosure), Jakob Nielsen describes it as putting the few things most people need up front and the rest one clearly labeled step away. Two parts of his advice carry over well to courses. Stop at two levels. And name the door plainly, because a lesson called "Advanced reporting" gets opened and one called "More" gets ignored.

As a rule of thumb, make setup, the core workflow and anything that causes support tickets when skipped required. Advanced settings, edge cases, integrations only some customers use and the backstory of a feature can be optional. New customers get a short route to their first result, and experienced ones go straight to the material they came for.

In ClassroomIO, you do this by setting a lesson's [completion rule](/help/deliver-and-engage/set-lesson-completion-rules) to None. The lesson stops blocking the next one and no longer counts toward completion or certificates. Required lessons carry a red asterisk, so learners can see what's expected of them.

## 4. Give each audience its own learning path

A single course for everyone makes you choose who to disappoint. Learning paths get you out of that choice. A path is an ordered set of courses for one of the audiences on your grid.

For a product with admins and everyday users, three paths often cover it. Admin onboarding handles account setup, permissions, integrations and the first report. Everyday basics walks through the core workflow, from first login to first result. Advanced workflows covers automation, power features and whatever shipped this quarter.

Paths can share courses, so you don't write anything twice. A "Core concepts" course can sit in both the admin path and the everyday path.

![Three learning paths, written once: admin onboarding and everyday basics both start with the same core concepts course and unlock in order, while advanced workflows is open in any order](/blog/customer-academy-beginners-power-users-learning-paths.png)

This is a big part of what we mean by [guided customer education](/blog/customer-education-platform-guided-training): every customer sees a route that fits who they are. It gets even better when nobody has to sort learners by hand. You can [enroll each new account automatically](/blog/customer-education-automation) from your CRM, using the role or plan you already keep there.

## 5. Let experts move freely and keep beginners in order

Beginners need an order. Setup has to come before the first workflow, or nothing works. Experts usually know exactly what they're after, and they don't enjoy being walked past things they've used for years.

So set the order per audience rather than for the whole academy. On a beginner path, each lesson opens only after the required one before it is done. On a power user path, open everything and let people jump around.

There's a side benefit. Your completion numbers start to mean something, because a beginner can't "finish" by clicking straight to the end. And an expert doesn't have to sit through a lesson on a feature they built their workflow around just to reach the one they need.

ClassroomIO handles this with the [Student progression](/help/deliver-and-engage/choose-free-or-sequential-progression) setting on each course, which you set to Free or Sequential. Learning paths have their own [Unlock courses in order](/help/learning-paths/understand-learning-paths) switch, so a path can unlock its courses one at a time while the lessons inside each course stay open, or the other way around.

## 6. Put the point first and the detail after

Write lessons the way journalists write news, with the most important part first. The opening lines should tell learners what they'll be able to do and the quickest way to do it. Exceptions, background and detail can wait.

The structure we like has three parts. Open with the outcome in one sentence, something like "By the end, you'll be able to schedule a report that goes out every Monday." Then give the steps, kept short, with one screenshot or a short video. Finish with a "Going further" part that holds advanced options, edge cases and links to the optional lessons from tip 3.

A new customer can stop after the steps with a working report. A power user reads the first line, realizes they already know it, and skips to the end.

![One lesson, two ways to read it: a schedule a weekly report lesson with the outcome first, short steps second and going further last, where power users read the first line and skip ahead and new customers stop after the steps](/blog/customer-academy-beginners-power-users-lesson-structure.png)

Lessons in ClassroomIO are built from blocks, like notes, videos, slides, documents and images, which makes this easy to follow. Put the block that delivers the outcome at the top and stack the deeper material underneath.

## 7. Test with both groups, then watch the data

You'll only know the academy works for both groups by watching both groups use it. Before launch, ask two or three new customers and two or three long-time users to go through their paths while you watch. Beginners will show you where they get lost. Experts will show you, sometimes loudly, where they get bored.

After launch, the data takes over. If a lesson stops a lot of beginners, it probably needs simpler words or a glossary link. A big drop between two courses usually means the second one assumes something the first never taught. And if power users keep skipping a required lesson, ask whether it should be optional.

None of that is easy to spot in [a spreadsheet tracker](/blog/customer-education-tracker). You need progress per learner and per lesson, updated without anyone exporting anything.

In ClassroomIO, every learning path has an [Analytics page](/help/analytics-and-reporting/track-a-learning-path-with-analytics) with a course funnel and a Where students are stuck card. Optional lessons are left out of the stuck list, so experts skipping them won't show up as a problem.

## Build one academy for every level with ClassroomIO

We built ClassroomIO for companies whose products need guided onboarding, so every tip above has a home in the product:

| Tip                                         | What to set up in ClassroomIO                                              |
| ------------------------------------------- | -------------------------------------------------------------------------- |
| 2. Define terms once                        | A glossary lesson, linked from other lessons                               |
| 3. Required basics, optional deep dives     | Completion rule None on optional lessons                                   |
| 4. A path per audience                      | One learning path per role or stage, sharing courses                       |
| 5. Order for beginners, freedom for experts | Student progression set to Sequential or Free, per course and per path     |
| 6. Point first, detail after                | Lesson blocks ordered from outcome to deep dive                            |
| 7. Test and watch the data                  | Learning path analytics: course funnel and where students are stuck        |

SensorHubb used ClassroomIO to build a self-paced program that teaches its customers the product. The customization options and edge-case support were what stood out to them compared with other learning platforms.

See how it fits your product on our [customer academy software](/customer-education) page. If you are still comparing tools, our ranking of the [8 best customer education platforms](/blog/best-customer-education-platforms-automation) covers the main options and what each one automates.

## FAQ

### How do you teach beginners and power users in the same customer academy?

Sort your learners by role and by how long they've used the product, then give each group its own learning path. Make the basics required and the advanced material optional. Beginners get a short route, and experts can skip ahead.

### Should beginners and experts take separate courses?

Only where they need different things. Write shared material once and reuse the same course in several paths. Keep separate courses for the parts that really differ, like setup for new customers and advanced workflows for power users.

### What is the expertise reversal effect?

It's a finding from learning research: help that beginners need can slow down people who already know the material. For a customer academy, it means extra explanations should be easy for beginners to open and easy for experts to skip.

### How many learning paths should a customer academy have?

There's no fixed number. Start with one path for each of your two or three biggest groups of customers, then add more when your data shows a group that doesn't fit any of them.

### How do you know what a customer already knows?

Start with what you already store, like their role and how long the account has been open. After launch, watch the data. The lessons experts skip and the lessons where beginners get stuck show you where each group really is.

### Can power users skip lessons they already know?

Yes, if you set it up that way. Make advanced and background lessons optional and let experts' paths open in any order. Keep required lessons for what every customer has to know to use the product safely.

## Sources

- Tetzlaff, L., Simonsmeier, B., Peters, T. and Brod, G. (2025). [A cornerstone of adaptivity: A meta-analysis of the expertise reversal effect](https://doi.org/10.1016/j.learninstruc.2025.102142). Learning and Instruction, 98, 102142.
- Tullis, J. G. and Feder, B. (2023). [The "curse of knowledge" when predicting others' knowledge](https://doi.org/10.3758/s13421-022-01382-3). Memory & Cognition, 51, 1214 to 1234.
- Nielsen, J. (2026). [Progressive Disclosure: From Training Wheels to Week-Long AI Agents](https://jakobnielsenphd.substack.com/p/progressive-disclosure). Jakob Nielsen on UX, July 9, 2026.
- ClassroomIO help center: [Choose free or sequential progression](/help/deliver-and-engage/choose-free-or-sequential-progression), [Set lesson completion rules](/help/deliver-and-engage/set-lesson-completion-rules), [Understand learning paths](/help/learning-paths/understand-learning-paths) and [Track a learning path with analytics](/help/analytics-and-reporting/track-a-learning-path-with-analytics), for the product settings named in the post.
