---
title: 'How to Turn Your Product Docs into a Course with AI'
description: 'Connect ClassroomIO to Claude, ChatGPT or another AI tool with MCP, give it your docs, and get a full course with sections, lessons and quizzes in a few minutes.'
imageUrl: '/blog/how-to-turn-your-product-docs-into-a-course-with-ai.png'
date: '2026-12-04'
author: Hamzat Abdul-muizz
avatar: /blog/hamza.jpg
role: QA/Developer Relations Engineer
tags: ['AI', 'Developers']
published: true
---

![how-to-turn-your-product-docs-into-a-course-with-ai](/blog/how-to-turn-your-product-docs-into-a-course-with-ai.png)
_How to Turn Your Product Docs into a Course with AI_

[ClassroomIO](https://classroomio.com) is an LMS for companies that train people on their product: their customers, their partners and their own staff. It answers one question: how do I spend less time and money teaching customers how to use what I sell?

ClassroomIO is also a programmable LMS. You can run your academy three ways:

- **The dashboard**, when you want to click through it yourself.
- **The [public API](https://classroomio.com/docs/api)**, for your own code and tools like Zapier.
- **MCP**, so AI tools like Claude, ChatGPT, Cursor and VS Code can build and manage courses for you, with the same permissions you have in the dashboard.

This guide is about the third. There's no code: a few clicks, then a chat.

## What you'll have at the end

- Claude connected to your ClassroomIO workspace
- A full course built from docs you already have: sections, lessons and quizzes
- The course published on your academy, ready for learners

## Why use MCP for this

Most companies already have the content for a course. It sits in a help center, product docs, an onboarding PDF or a partner playbook. Turning it into a course by hand means copying pages into lessons one at a time, then writing the quizzes.

With Claude connected, that becomes one conversation:

- **Customer academy:** turn your help center into an onboarding course for new customers.
- **Partner certification:** turn your partner playbook into a course with a graded quiz at the end.
- **Employee training:** turn internal SOPs or policies into training for new hires.
- **Keeping it current:** when a docs page changes, ask Claude to rewrite the matching lesson.

In my test, Claude read 15 help-center pages and built 3 sections, 14 lessons and 3 quizzes in a few minutes. By hand, you'd copy 14 pages into lessons and write 15 quiz questions yourself.

## Before you start

- You're an admin of the ClassroomIO workspace you want to connect. Try it on a test workspace first.
- Your Claude plan lets you add custom connectors.
- Not on Claude? ChatGPT connects the same way through its connector settings, and coding tools like Claude Code, Cursor, VS Code and Gemini CLI connect too: [Connect an MCP client](https://classroomio.com/docs/developers/mcp/setup).
- Full setup reference: [Connect from Claude or ChatGPT](https://classroomio.com/docs/developers/mcp/remote).

## Step 1: Add ClassroomIO as a connector

In Claude, open the [Plugins page](https://claude.ai/plugins), choose **Add**, then **Add custom connector**. Name it ClassroomIO, enter `https://mcp.classroomio.com` and choose **Continue**.

![Adding ClassroomIO as a custom connector in Claude](/blog/docs-to-course-with-ai-add-connector.png)

Claude then shows the sign-in settings it found. Choose **Add**. If the default doesn't work, pick the **Register automatically** OAuth client option.

## Step 2: Pick your workspace and approve

Claude sends you to ClassroomIO. Sign in if asked, pick the workspace Claude can use, and read what it will be able to do.

Leave **Allow Claude to make changes** on, because building a course needs it. Turn it off when you only want Claude to read data. Then choose **Allow access**.

![Picking a workspace and approving Claude's access in ClassroomIO](/blog/docs-to-course-with-ai-approve-access.png)

Only workspace admins can connect, and access ends if you stop being an admin.

## Step 3: Check you're connected

You land back in Claude, which shows ClassroomIO as connected and lists the tools it can now use.

![ClassroomIO shown as connected in Claude, with its tools listed](/blog/docs-to-course-with-ai-connected.png)

To use it in a chat, choose **+**, then **Connectors**, and turn ClassroomIO on.

## Step 4: Ask Claude to build the course

Start a new chat and give Claude the docs you want turned into a course: paste the text, attach a file or share a link. I pointed it at the Get started section of our help center:

> I need you to create a new course using the Get started section of the ClassroomIO help desk: https://classroomio.com/help

![Claude building the Getting Started course from the help center](/blog/docs-to-course-with-ai-chat-build-course.png)

Claude read the pages, built the course in my workspace and left it unpublished so I could check it first. It kept the help center's own grouping: three sections and 14 lessons, each ending with a link back to its article.

Tip: if Claude can't open a link, paste the page text instead. For a bigger course, add "show me the outline first and wait for my approval".

## Step 5: Add quizzes and publish

Claude offered to add a quiz to each section and publish the course. I said yes.

![Claude adding a quiz to each section and publishing the course](/blog/docs-to-course-with-ai-chat-add-quizzes.png)

Each quiz has five questions (single choice, true/false and select-all), graded automatically. Claude then published the course on my academy's own domain. If you want to review before it goes live, say "leave it unpublished".

## Step 6: Review it like a learner

Open the link Claude gives you. Here's the course page on the academy:

![The published course page on the academy](/blog/docs-to-course-with-ai-course-landing-page.png)

And one of the quizzes in the dashboard, where you can edit anything Claude wrote:

![A Claude-written quiz open in the ClassroomIO dashboard](/blog/docs-to-course-with-ai-quiz-in-dashboard.png)

## Stay in control

- Claude goes through the same checks as the public API: the permissions you approved, your role and your plan's limits.
- Changes to a lesson's content are saved in its version history, so you can restore an earlier version.
- To disconnect, open **Automation → MCP → Connected apps** and remove Claude. It stops working at once.

## What's next

Try it with your own docs: a product guide for customers, a playbook for partners or a policy for staff. Then ask Claude to update the course when the docs change.

If you're interested in learning more about how ClassroomIO helps you run training for your company or organization, check out [classroomio.com/help](https://classroomio.com/help).

If you found this helpful, don't forget to drop a like or a comment. See you in the next one!
