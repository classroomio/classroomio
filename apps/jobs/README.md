# @cio/jobs-worker

BullMQ worker process for ClassroomIO. Runs every background job the
`@cio/api` enqueues — emails, notifications, webhooks, lesson video post-processing
(probe / thumbnail / extract-audio / transcribe), video imports from a link, YouTube captions, AI course generation,
large audience bulk actions, deleting stored files no asset needs any more, and maintenance tasks.

The worker is a separate Node process from the API. They communicate **only**
through Redis. Stop the worker, restart the worker, redeploy the worker — the
API keeps serving requests; queued work just waits in Redis until a worker
picks it up.

## How it fits together

```
┌──────────┐  enqueue(payload)   ┌───────┐  pop job   ┌─────────────────┐
│  @cio/api │ ──────────────────▶ │ Redis │ ─────────▶ │ @cio/jobs-worker │
└──────────┘                     └───────┘            └─────────────────┘
      ▲                                                        │
      │ HTTP                                          provider │
      │                                                  call ▼
   browser                                            ┌─────────────────┐
                                                     │ SMTP / S3 / etc │
                                                     └─────────────────┘
```

| Layer                         | Responsibility                                                                                                                                                 |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@cio/api` services           | Validate input, write domain rows, then enqueue jobs via `enqueueTransactionalEmail` / `enqueueRawEmail` / `startMediaJob`. Returns to the client immediately. |
| Redis (BullMQ)                | Persistent job queue. Tracks state (`waiting`, `active`, `completed`, `failed`), retries with exponential backoff, retention.                                  |
| `@cio/jobs-worker` (this app) | Pops jobs, calls the provider (`@cio/email`, `ffmpeg`, AssemblyAI, …), updates `media_job` rows where applicable, dead-letters terminal failures.                  |

### Heads-up: the API still sends a few emails directly

Auth-flow emails are sent synchronously by `@cio/api` — **not** queued.
They're the four templates Better Auth needs in-line during sign-up / password
recovery (the user is waiting for a link to arrive in their inbox):

- `forgotPassword`
- `onPasswordReset`
- `verifyEmail` (sign-up + email-change)

So **both processes need SMTP credentials**. They can point at the same SMTP
server. Everything else (welcome, invites, newsfeed, course completion,
payment requests, the public `/mail` route, submission notifications) goes
through this worker.

### Queues

| Queue              | Jobs                                                    | Where the payload comes from                                                                  |
| ------------------ | ------------------------------------------------------- | --------------------------------------------------------------------------------------------- |
| `emails`           | `send`                                                  | `enqueueTransactionalEmail` / `enqueueRawEmail` in `apps/api/src/services/jobs/email-jobs.ts` |
| `media`            | `probe-metadata`, `generate-thumbnail`, `extract-audio` | `startMediaJob` after a video asset upload                                                    |
| `media-transcribe` | `transcribe-audio`                                      | Same flow; only enqueued when `ASSEMBLYAI_API_KEY` is set on the API, or on jobs for a video imported from a link                               |
| `media-hls`        | `hls-encode`                                            | `enqueueHlsEncode` after a video asset upload or lesson video attach. Capped at `MAX_CONCURRENT_HLS_ENCODES_PER_ORG` (3) concurrent encodes per organization (`countConvertingHlsEncodesForOrg`); an encode past the cap is left `moveToDelayed` until a slot frees, not rejected to the caller. The wait is bounded (3 days at a 30-second poll, `HLS_ENCODE_MAX_CAPACITY_RETRIES`): if the organization is still at capacity when that budget runs out, the job fails for real and lands in `dead_letter_job` — an operator must replay it, it does not resume on its own. The only remaining organization-wide media concurrency limit — thumbnailing and transcription have none. |
| `media-import` | `import-video` | `POST /public-api/v1/assets/import`: downloads a video from a link into the videos bucket, then completes it like an upload. An organization downloads one import at a time: while one is downloading, the worker puts the organization's other imports back for 30 seconds at a time, for up to 24 hours, so they never hold a download slot. Failed downloads remove their asset and dead-letter without the link. If the download succeeds but processing still cannot be queued after retries, the asset and its file are kept: call `POST /public-api/v1/assets/{assetId}/complete` to retry, or `video-import-reap` tries to queue the processing again after 3 hours untouched |
| `maintenance`      | `retention-compact`, `dead-letter-cleanup`, `admit-media-job`, `video-import-reap`, `migration-run-reap`, among others | Repeatable scheduled jobs (`video-import-reap` settles imports with no live job: it removes one that never finished downloading, handing its files to `storage-cleanup`, and tries to queue processing again for one that did; `migration-run-reap` ends stale queued or analyzing migration runs whose job is gone), plus `admit-media-job`: creates a media job (or, with `kind: 'transcription'`, a transcription-only job) off the request path for bulk uploads. Any admission, pipeline or transcription, waits out a `CONFLICT` while the asset's own job finishes; job creation itself has no organization-wide cap. An `asset-storage-cleanup` job still on this queue from before the `storage-cleanup` queue existed is moved to that queue without touching storage |
| `storage-cleanup` | `asset-storage-cleanup` | `queueAssetStorageCleanup` when an asset is deleted, and when a video import could not remove a file or unfinished upload at the time: deletes those stored files. Its own queue and worker (2 at once) keep a storage outage from holding up the single-slot `maintenance` worker. Each storage request gives up after 15 seconds, and a job is tried up to 8 times over about two hours |
| `audience`         | `bulk-action`                                           | `enqueueAudienceBulkAction` when a bulk lifecycle action exceeds the synchronous ceiling      |
| `course-imports` | `analyze-migration`, `run-migration`, `launch-migration` | `enqueueMigrationAnalysis` when uploaded migration files are submitted; `enqueueMigrationRun` when a run starts; `enqueueMigrationLaunch` when it is launched |

### Persisted state (Postgres)

The worker writes to three tables:

- `media_job` — user-visible processing state. Without transcription, it completes after probing and thumbnailing; with transcription, audio extraction and transcription follow. Surfaces as the upload progress bar in the dashboard.
- `job_step` — per-step idempotency ledger so retries skip already-finished work (e.g. don't re-upload a thumbnail).
- `dead_letter_job` — terminal failures after BullMQ exhausts retries (not `audience` or `maintenance` jobs, except `maintenance`'s own `admit-media-job`, which dead-letters once its capacity-wait retries are exhausted, and an old-style `asset-storage-cleanup` that could not be moved to `storage-cleanup`; `storage-cleanup`'s `asset-storage-cleanup` dead-letters with its payload: the prefixes, keys and unfinished uploads it was asked to remove, some of which may already be gone). Used for operator triage.

Email jobs intentionally don't have a parallel DB ledger - BullMQ's own job
state (visible via bull-board, see below) is the source of truth for "did this
email send?", and `dead_letter_job` captures final failures.

`dead_letter_job` isn't only written by the worker on retry exhaustion: the
API/core asset service writes it too, directly and synchronously, when the
fire-and-forget enqueue of an upload's post-processing itself fails to reach
Redis. The audio transcription queued after an HLS finalize is a writer too,
when its admission cannot be enqueued. So is storage cleanup: when an asset
delete or a video import cannot queue `asset-storage-cleanup`, or the queue does not
answer within 5 seconds, the payload is kept as a dead letter, because nothing else
records where those files are. A late answer can leave both a queued job and a dead
letter; replaying it then runs the cleanup twice, which is harmless.

Rows can be listed with `GET /internal/dead-letter` and re-enqueued with
`POST /internal/dead-letter/:id/replay` (server API key required). Replay covers
`admit-media-job`, `enqueue-media-post-processing`, `hls-encode` and
`asset-storage-cleanup` rows; any other job returns 422. A replayed storage cleanup
queues the same prefixes, keys and unfinished uploads again under a job id derived
from the row, and files already gone are fine. A row replays once (409 afterwards),
and if the re-enqueue fails the row stays replayable. The media reaper logs `dead-letter-awaiting-replay` for
unreplayed rows older than an hour.

### Media reaper

`media-job-reap` runs on the `maintenance` queue every five minutes and checks
`queued` / `running` `media_job` rows untouched for `staleAfterMinutes` (30)
against BullMQ:

- A row with a step a worker is processing (`active`) or one still queued
  (`waiting`, `delayed`, `prioritized`) is left alone and its `updated_at` is
  refreshed. A row waiting longer than `waitingAlertAfterMinutes` (60) after it
  was created raises a `media-job-waiting-too-long` alert; one held by a worker
  longer than `activeAlertAfterMinutes` (240) raises `media-job-active-too-long`.
- Any other row is stuck. The reaper removes its BullMQ jobs first and marks it
  `failed` with `STUCK_AFTER_RESTART` only once they are all gone. If a step
  turned live in the meantime the row is left alone; if BullMQ refuses a removal
  (for example a lock held by another worker) the row is left alone and a
  `media-job-reap-remove-failed` alert is raised.

Alerts are logged at `error` level with `alert: true`, and reported to Sentry
when `SENTRY_DSN` is set.

## Running locally

### Prerequisites

1. Redis on `localhost:6379` (e.g. `docker run --rm -d -p 6379:6379 redis:7-alpine`)
2. Postgres reachable via `DATABASE_URL`
3. `ffmpeg` + `ffprobe` on `$PATH` (only required for the media worker —
   emails and maintenance workers boot fine without them; the worker logs a
   warning at startup if missing and media jobs will fail until it's installed)
   - macOS: `brew install ffmpeg`
   - Debian/Ubuntu: `apt install ffmpeg`
   - Override with `FFMPEG_PATH` / `FFPROBE_PATH` for non-standard locations.
   - Probing and thumbnailing read source videos from object storage over HTTP(S) through presigned URLs, so the
     build needs `http`/`https` support (the Homebrew and Debian packages have it). On an `https` endpoint
     ffmpeg verifies the certificate against the system certificate store (the `ca-certificates` package), not
     `NODE_EXTRA_CA_CERTS`, so a storage endpoint behind a private CA needs that CA installed system-wide.

### Env

The worker reuses most of `apps/api/.env`. The fastest setup is to symlink:

```bash
cd apps/jobs
ln -s ../api/.env .env
```

Or copy `.env.example` and fill in the values. The bare minimum to boot is
`REDIS_URL`. Add `DATABASE_URL` + `SMTP_*` for emails to actually send, and
`OBJECT_STORAGE_*` for the workers that read, write or delete stored files, such as media jobs, video imports and storage cleanup. ffmpeg reads from the storage endpoint itself:
`OBJECT_STORAGE_ENDPOINT`, or `https://<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com` when the `CLOUDFLARE_*`
R2 variables are set instead. Presigned URLs put the bucket in the hostname (always with the `CLOUDFLARE_*`
setup, for example `videos.<CLOUDFLARE_ACCOUNT_ID>.r2.cloudflarestorage.com`; with `OBJECT_STORAGE_*` unless
`OBJECT_STORAGE_FORCE_PATH_STYLE` is on), so that host must be reachable from the worker, support HTTP range
requests and, on `https`, present a certificate valid for it.

See [`.env.example`](./.env.example) for the full list with comments.

### Start

From the repo root:

```bash
# In one terminal — API
pnpm api:dev

# In another terminal — worker (runs every queue in parallel)
pnpm jobs:dev
```

Or run a single worker directly:

```bash
cd apps/jobs
pnpm dev:emails        # just the emails queue
pnpm dev:media         # just the media queue
pnpm dev:maintenance   # just the maintenance queue (scheduled sweeps, media job admission)
pnpm dev:storage-cleanup   # just the storage-cleanup queue (deleting files no asset needs)
```

The worker prints `email-worker-ready`, `media-worker-ready`, etc. once it
connects to Redis. After that, every enqueue from the API logs an
`email-job-start` → `email-sent` (or `email-job-failed`) line.

## Smoke test

```bash
# Hit the API mail route — accepts immediately, returns 202 + jobIds
curl -X POST http://localhost:8787/mail \
  -H 'Content-Type: application/json' \
  -H 'x-api-key: <api key>' \
  -d '[{"to":"you@example.com","subject":"BullMQ test","content":"<p>hi</p>"}]'

# Watch the worker terminal for:
# [email-job-start] jobName=send bullmqJobId=… attempt=1
# [email-sent]      kind=raw recipient=you@example.com providerId=…
```

### Manually re-trigger transcription (uploaded lesson videos)

After a video upload, transcription usually runs as part of the media pipeline. You can **enqueue only extract-audio → AssemblyAI** for an existing S3-backed video asset:

```bash
# Replace <org header> and Bearer token with a normal member session for the org.
curl -X POST "http://localhost:8787/jobs/media/asset/<assetId>/transcribe" \
  -H "Authorization: Bearer <jwt>" \
  -H "cio-org-id: <organizationUuid>" \
  -i
```

| HTTP    | Meaning                                                                            |
| ------- | ---------------------------------------------------------------------------------- |
| **202** | Job created; enqueued when Redis is configured (`success: true`, `data` is the new `media_job` row). |
| **503** | `OPENAI_KEY_MISSING` — `ASSEMBLYAI_API_KEY` is not set on the API (the code name predates AssemblyAI). |
| **400** | `ASSET_NOT_TRANSCRIBABLE` — not an upload video with storage, or wrong asset kind. |
| **409** | Another active `media_job` already exists for this asset.                          |

To inspect the queue without a UI:

```bash
redis-cli LLEN bull:emails:wait      # waiting jobs
redis-cli LLEN bull:emails:active    # currently processing
redis-cli LLEN bull:emails:failed    # exhausted retries
```

For a real UI, ClassroomIO mounts [Workbench](https://github.com/pontusab/workbench)
in `apps/api` at `/admin/queues`.

## Behaviour matrix when the worker is down

| Scenario                 | API behaviour                                                                                         | Job state                                                                           |
| ------------------------ | ----------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------- |
| Worker stopped, Redis up | API enqueues normally, returns success                                                                | Sits in `waiting`. Drains as soon as the worker starts, except `audience` actions older than 24 hours, which fail. |
| Worker + Redis both down | Email helper logs once, returns empty result; media falls back to a `media_job` row with no BullMQ id; storage cleanup becomes a dead letter after 5 seconds; a video import from a link answers 503 | Domain action still succeeds; work is dropped (email), stuck in `queued` (media) or kept for replay (storage cleanup). The import can be requested again. |
| Worker crashes or is killed mid-job | Another worker, or the next worker to start, runs the job again (not counted as a retry) | Once the job's lock expires (about 30s), BullMQ moves it back to `waiting`. A job that stalls twice is marked failed; `media-import` uses a 5-minute lock and allows 3 stalls, since its downloads are long. A normal stop (SIGTERM or SIGINT) waits for every running job, and any final status still being saved, to finish; a second signal exits at once; Docker kills the container after its stop grace period (10s by default). |
| Job exhausts all retries | API unaffected                                                                                        | Row in `dead_letter_job` for triage, except `audience` and `maintenance` jobs (other than `admit-media-job` and an old-style `asset-storage-cleanup` that could not be moved, which still dead-letter), which stay in BullMQ's `failed` set for 7 days. `storage-cleanup` jobs dead-letter with their payload, which can be replayed.                                                |

## Production

Run the worker as its own service alongside the API. They scale independently

- typically you want N API instances for HTTP concurrency and a smaller fixed
  number of worker instances. Some workers read their concurrency from `*_WORKER_CONCURRENCY` env vars;
  others, such as `maintenance` and `storage-cleanup`, use a fixed value.

Use `node dist/index.js` to run all queues in one process, or
`node dist/workers/<name>.js` to run them as separate services (recommended for
prod so a slow media job can't starve email throughput).

The image built from [`docker/Dockerfile.jobs`](../../docker/Dockerfile.jobs) installs `ffmpeg` and
`ca-certificates` and ships the all-in-one entry point.
