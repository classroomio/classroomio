<a href="https://classroomio.com/">
  <img alt="ClassroomIO, the AI-native customer education platform" src="apps/website/static/og/classroomio.png" />
  <h1 align="center">ClassroomIO.com</h1>
  <p align="center">
  The AI-native customer education platform.
    <br />
    <a href="https://classroomio.com">Website</a>  |  <a href="https://dub.sh/ciodiscord">Join Discord community</a>
  </p>
</a>

## ✨ About ClassroomIO

<img alt="image" src="https://assets.cdn.clsrio.com/www/home/dashboard-home.png" />


ClassroomIO is an AI-native customer education platform that helps SaaS companies use education to grow their business. Create high-quality learning experiences faster, deliver them across your customer journey, and use AI to scale customer education.

## Who It's For

| Use Case | What You Can Do |
|---|---|
| **Customer Education** | Help customers understand your product, learn key features, complete onboarding, and get more value from your platform. |
| **Partner Training** | Train resellers, implementation partners, and distributors on your products, processes, and standards. |
| **Employee Training** | Onboard employees, deliver internal training, and manage compliance and certification programs. |

### Key Features

### 1. Create

- **Build Courses:** Create courses faster with AI-powered course creation tools.
- **Cohorts:** Group learners into organized learning groups and track their progress through training programs.
- **Certifications:** Issue branded certificates to recognize learners who complete courses or meet training requirements.
- **Team Collaboration:** Add team members to your academy and work together to manage learners, assign courses, and coordinate training.
- **Multiple Languages:** Deliver learning experiences in 10+ languages for learners globally.

### 2. Distribute

- **Branded Customer Academies:** Launch branded learning academies on custom domains.
- **Manage Organizations:** Manage multiple organizations and their learning environments.
- **Learner Dashboard:** Give learners one place to access courses, assignments, and track progress.
- **Learning Paths:** Guide learners through structured learning experiences.
- **Embedded Learning:** Embed videos, slides, and documents directly into your courses to give learners a seamless learning experience.
- **REST API & Webhooks:** Connect ClassroomIO to your existing systems, access learning data, and trigger workflows across your tools.
- **Zapier Integration:** Connect ClassroomIO with your favourite tools through the [ClassroomIO Zapier app](https://zapier.com/apps/classroomio/integrations).

  ### 3. Intelligence

**AI Lesson Tutor:** Learners get access to an AI assistant that explains concepts, answers questions, and summarizes course material to help them learn with confidence.

**MCP Server:** Connect ClassroomIO with your favourite AI tools and coding agents to create courses and interact with your learning platform.

**AI-Powered Workflows:** Use AI integrations to streamline course creation and learning operations.

For what's coming next, see the [public roadmap](https://classroomio.com/roadmap).

## Built With

- [SvelteKit](https://kit.svelte.dev/?ref=classroomio.com)
- [Hono](https://hono.dev/)
- [PostgreSQL](https://www.postgresql.org/)
- [Better Auth](https://www.better-auth.com/)
- [TailwindCSS](https://tailwindcss.com/?ref=classroomio.com)

## Get a Demo

You can book a quick 15 min demo to see if ClassroomIO is a good fit for you

<a href="https://cal.com/classroomio/demo">
  <img src="https://cal.com/book-with-cal-dark.svg" alt="Book a Call with ClassroomIO.com">
</a>

<!-- GETTING STARTED -->

## Getting Started

To get a local copy up and running, please follow these simple steps.

### Prerequisites

Here is what you need to be able to run ClassroomIO.com

- **[Node.js](https://nodejs.org/)** (Version: 24.22.1, see `.nvmrc`) — _required_
- **[pnpm](https://pnpm.io/installation)** (v10) — _required_; the package scripts call `pnpm` directly, so npm/yarn are not substitutes
- **[Docker](https://docs.docker.com/engine/install/)** — _required_; runs Postgres + Redis (no local install of those needed)

### Project Structure

This repo is a monorepo that consists of these primary apps:

1. `website`: The landing page of ClassroomIO hosted [here](https://classroomio.com)
2. `api`: The api service that handles PDF, video processing, Emailing and Notifications.
3. `dashboard`: The web application that runs the learning management system hosted [here](https://app.classroomio.com).
4. `sites`: The app that renders the public sites organizations publish with Site Builder (see [`apps/sites/README.md`](apps/sites/README.md)).
5. `zapier`: The Zapier integration app that connects ClassroomIO to thousands of apps through triggers and actions.
6. `docs`: Official documentation of ClassroomIO hosted [here](https://classroomio.com/docs)

The repository also contains shared packages under `packages/` (for example `packages/db`, `packages/utils`, and `packages/ui`).

## Development

The full local setup guide lives in the **[Developers Guide](https://classroomio.com/docs/contributing/devs)** (source: [`apps/docs/content/docs/contributing/devs.mdx`](apps/docs/content/docs/contributing/devs.mdx)). It covers environment files, Postgres + Redis, object storage, the production build, the AI assistant and troubleshooting. Prefer a ready-made cloud workspace? See [Gitpod Setup](https://classroomio.com/docs/contributing/gitpod).

### Quickstart

```bash
git clone https://github.com/classroomio/classroomio.git
cd classroomio
nvm install && nvm use
pnpm i
```

Then follow [Configure environment variables](https://classroomio.com/docs/contributing/devs#3-configure-environment-variables) onward in the guide. In short:

1. Copy `.env.example` to `.env` in `apps/api` and `apps/dashboard`, fill in the values from the guide (generate the secrets with `openssl rand -hex 32`), and link the worker's file with `ln -s ../api/.env apps/jobs/.env`.
2. Start Postgres and Redis with `docker compose --env-file apps/api/.env -f docker-compose.yaml up -d postgres redis`. Then run `cp packages/db/.env.example packages/db/.env`, build the workspace packages with `pnpm --workspace-concurrency=1 --filter @cio/api^... --filter @cio/dashboard^... --filter @cio/jobs-worker^... build`, and seed with `pnpm --filter @cio/db db:setup:seed`.
3. Run `pnpm api:dev` and `pnpm dashboard:dev` in separate terminals.
4. Open [http://localhost:5173/login](http://localhost:5173/login) and sign in with `admin@test.com` / `123456`.
5. Optional, for Site Builder: copy `apps/sites/.env.example` to `apps/sites/.env` (same `PRIVATE_SERVER_KEY` as the API), set `SITES_ORIGIN=http://localhost:5183` in `apps/dashboard/.env`, and run `pnpm sites:dev`. See [`apps/sites/README.md`](apps/sites/README.md).

### Docker Compose (Full Stack)

```bash
cp .env.example .env   # copy env template, edit for your domain
./classroomio.sh start           # pulls pre-built images; use --build to build from source
```

The script reads root `.env` via `docker compose --env-file .env` and auto-generates a secure `PRIVATE_SERVER_KEY` (and `BETTER_AUTH_SECRET`) when missing. Run `./classroomio.sh` with no arguments for the full lifecycle menu (install, start, stop, restart, upgrade, logs, backup).

See [`.env.example`](.env.example) for the full list of environment variables with required/optional grouping, and [`docker/docs/SELF_HOST.md`](docker/docs/SELF_HOST.md) for the complete Docker self-hosting guide. To raise upload caps (documents, videos, assignment files), set the `UPLOAD_MAX_*_MB` vars in `.env` — see the [docs](https://classroomio.com/docs/self-hosted/configuration/storage#upload-file-size-limits).

## Publishing

When cutting releases for hosted assets or the npm MCP package, run:

- **Storybook** — `pnpm --filter @cio/storybook storybook:publish`
- **Course widget embed** — `pnpm --filter @cio/embeds embeds:publish`
- **Question type picker** — `pnpm --filter @cio/embeds embeds:publish` (same script builds and uploads both embeds)
- **MCP (`@classroomio/mcp`)** — bump the version in `packages/mcp/package.json`, then `pnpm mcp:build` and `pnpm --filter @classroomio/mcp publish`
