---
title: 'How the ClassroomIO API Server Works'
description: 'What happens when the ClassroomIO API server starts, how it decides which errors to survive, and the middleware every request passes through.'
imageUrl: '/blog/how-the-classroomio-api-server-works.png'
date: '2026-12-09'
author: Hamzat Abdul-muizz
avatar: /blog/hamza.jpg
role: QA/Developer Relations Engineer
tags: ['API', 'Developers']
published: true
---

![how-the-classroomio-api-server-works](/blog/how-the-classroomio-api-server-works.png)
_How the ClassroomIO API Server Works_

[ClassroomIO](https://classroomio.com) is a programmable LMS for companies that run customer training. It answers one question: how can I run my customer training well without wasting time and people on it?

You can reach ClassroomIO in three ways: through the dashboard, through the public API, and through MCP, which is how AI tools like Claude and ChatGPT connect to it. All three end up on the same server. This post is an overview of how that server works: what happens when it starts, and what every request passes through.

Not interested in the technical side? The [help center](https://classroomio.com/help) shows how to use ClassroomIO without writing code.

## Where it all starts: index.ts

The API's entry point is `apps/api/src/index.ts`. It's short, and every line in it is a decision:

```ts
registerProcessErrorGuards();

async function startServer() {
  await connectRedis();

  preloadVerifiedCustomDomainOriginsRegistry().then(() => {
    console.log('Verified custom domain origins preloaded');
  });

  serve({ fetch: app.fetch, port: API_PORT });
}
```

Four steps: decide which crashes are fatal, connect to Redis, load the trusted custom domains, then start listening. Let's take them one at a time.

## 1. Process error guards: the last line of defence

<img src="/blog/how-the-api-server-works-three-error-layers.svg" alt="Errors fall onto three layers. A missing course is caught by try/catch and answered with a 404. An error no route caught reaches the global handler and is answered with a 500. A dropped Redis connection is survived by the process guard. An unknown error stops the server so it can restart cleanly." loading="lazy" style="display:block;width:100%;height:auto;margin:2.5rem 0" />

`registerProcessErrorGuards()` runs before anything else. It's a process-level error handler: it catches errors that happen outside any request, where nothing else is watching.

ClassroomIO has three layers that catch errors, and each one catches what the layer above it missed:

| Layer                | Where it lives                                                      | What it catches                                                          | What ClassroomIO does                                                                                                             |
| -------------------- | ------------------------------------------------------------------- | ------------------------------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------- |
| try/catch            | Inside each route handler                                           | Errors you expect in that code, like "course not found"                  | `handleError` turns them into a clean response: our `AppError` keeps its status, a duplicate becomes a 409, anything else a 500. The public API's version, `handlePublicApiError`, also turns bad input into a 400 |
| Global error handler | Hono, our web framework (`app.onError`)                             | Anything a route didn't catch                                            | Reports it to Sentry and answers 500, without leaking details. Public API paths get the public API's error shape                                                                     |
| Process guard        | Node.js (`process.on('uncaughtException')` and `unhandledRejection`) | Errors outside any request, like a Redis client losing its connection in the background | Short Redis or Postgres blips are logged and survived. Anything else is reported to Sentry, and the process exits                 |

```ts
process.on('uncaughtException', (error) => {
  if (isTransientRedisError(error)) return; // the client reconnects on its own
  if (isTransientDatabaseError(error)) return; // reconnects on the next query

  reportFatalProcessError('uncaughtException', error); // Sentry, then exit
});
```

Why have this in our own code? We learned it the hard way: a routine Redis Cloud maintenance window once took down the whole API. A dropped Redis connection isn't a reason to stop serving courses, so short connection errors are now survived. But an error we don't recognise still stops the server on purpose: a process in an unknown state is worse than a clean restart.

## 2. Connecting to Redis

Redis holds the rate limits and some short-lived data. The server connects to it before it starts listening:

```ts
export async function connectRedis() {
  if (!env.REDIS_URL) return; // Redis features turned off

  try {
    await client.connect();
  } catch (error) {
    // Log it and don't throw
  }
}
```

No `REDIS_URL`? Redis is skipped and its features are off. But if Redis is set up and down when the server starts, the client keeps retrying, and the server waits until Redis answers before it starts listening.

Once the server is running, it's the other way round: a dropped Redis connection is one of the short blips the process guards from step 1 survive, and the client reconnects on its own.

## 3. Preloading verified custom domains

Organizations can run their academy on their own domain, like `academy.yourcompany.com`. When a browser on that domain calls the API, CORS has to decide whether to trust it. Asking the database on every request would be slow, so at startup the server loads every verified custom domain into a list in memory.

Notice there's no `await` before it in `index.ts`. The server doesn't wait for the list to load before it starts listening.

So what happens when someone adds a new domain after the server has started? The list is only loaded once, so the code that saves a domain also updates the list in memory: it removes the old domain and adds the new one once it's verified.

```ts
if (previousCustomDomainHostname) {
  untrustCustomDomainHostname(previousCustomDomainHostname);
}

if (newCustomDomainHostname && organization.isCustomDomainVerified) {
  trustCustomDomainHostname(newCustomDomainHostname);
}
```

That works because the list lives in the memory of the same server that saved the change. Run several API servers and each would only update its own list, so we'd need a shared one. The sign-in redirect check already falls back to the database for that reason.

## 4. Serving the app

The last line, `serve({ fetch: app.fetch, port: API_PORT })`, starts listening on the port. What it serves is built in `apps/api/src/app.ts`: one Hono app with a row of middleware that every request passes, in order:

```ts
export const app = new Hono()
  .use('*', logger())
  .use('*', prettyJSON())
  .use('*', apiSecureHeadersMiddleware)
  .use('*', corsByPath) // simplified: a different CORS rule per path
  .use('*', session) // simplified: asks Better Auth who is logged in
  .use('*', rateLimiter)
  .use('*', upgradeRequiredEvent)
  .use('*', automationChangeLogMiddleware);
```

- **Logging and security headers** run near the start, for almost every request. Lesson pages that users write skip our security headers, because they carry their own.
- **CORS** picks its rule by path: the dashboard, MCP and the public API each trust different callers.
- **Session** asks Better Auth whether a user is logged in. Public paths skip it, because they never use cookies.
- **Rate limiting** slows down anyone sending too many requests.
- **Two small recorders** note when a plan blocks something and when an API key or AI tool changes data.

Then the request reaches its route, and anything that goes wrong on the way ends in the global error handler from step 1.

The public API is mounted on this same app, at `/public-api/v1`, with its own checks for API keys and scopes. I walked through those in last week's post: [How a Request Travels Through the ClassroomIO Public API](/blog/how-a-request-travels-through-the-classroomio-public-api).

## Wrapping up

The ClassroomIO server starts in four steps: errors are caught in three layers, Redis connects before the server listens and its drops are survived after that, and custom domains are loaded without blocking startup. After that, one Hono app and one row of middleware handle every request, from the dashboard, the public API or MCP.

Next week: who are you? How sign-in, API keys and OAuth tokens actually work.

If you're interested in learning more about how ClassroomIO helps you run training for your company or organization, check out [classroomio.com/help](https://classroomio.com/help).

If you found this helpful, don't forget to drop a like or a comment. See you in the next one!
