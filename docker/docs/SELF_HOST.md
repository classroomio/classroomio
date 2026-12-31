# ClassroomIO Docker Self-Hosting

## Prerequisites

- Docker Desktop installed and running
- `git` installed

## Quick Start

```bash
git clone https://github.com/classroomio/classroomio.git
cd classroomio
cp .env.example .env
# Edit .env — set your dashboard domain and secrets
./classroomio.sh start
```

The script pulls and starts: **postgres**, **redis**, **storage** (SeaweedFS object storage), **api** (`localhost:3081`), **dashboard** (`localhost:3082`), and the **jobs** worker (background processing). Pass `--build` to build the application images from this checkout instead of pulling published ones. Database schema setup runs automatically inside the `api` container on startup (see [`docker/entrypoint-api.sh`](../entrypoint-api.sh); skip with `SKIP_DB_SETUP=true`).

It auto-generates secure values for `PRIVATE_SERVER_KEY` and `BETTER_AUTH_SECRET` when they are missing or left at placeholders, and randomizes the object-storage credentials on first provision.

> **The jobs worker is required, not optional.** Without it, video processing, captions/transcription, AI course generation, audience bulk actions on more than 1,000 students, and most emails are enqueued in Redis but never run: uploads stay stuck "processing" with no error. See [Background Jobs Worker](#background-jobs-worker) below.

## Run from Pre-built Images (no build)

The Quick Start already pulls the published `classroomio/{api,dashboard,jobs}` images by default.
To skip cloning the full repository, you only need
[`docker-compose.images.yaml`](../../docker-compose.images.yaml) and a `.env`:

```bash
# 1. Get just the compose file + env template (no full clone required)
curl -O https://raw.githubusercontent.com/classroomio/classroomio/main/docker-compose.images.yaml
curl -o .env https://raw.githubusercontent.com/classroomio/classroomio/main/.env.example
# 2. Edit .env — set CIO_VERSION (pin a release!), DASHBOARD_ORIGIN, secrets, SMTP
# 3. Pull and start
CIO_VERSION=1.4.2 docker compose -f docker-compose.images.yaml --env-file .env pull
CIO_VERSION=1.4.2 docker compose -f docker-compose.images.yaml --env-file .env up -d
```

Easier: let the lifecycle script do all of the above (it also auto-generates secrets). It works in
an empty directory: `install` downloads the compose file and `.env.example` for you:

```bash
curl -fsSLO https://classroomio.com/classroomio.sh
chmod +x classroomio.sh
./classroomio.sh install
```

> If you run the raw `docker compose` commands instead of the script, secrets aren't
> auto-generated. Set `BETTER_AUTH_SECRET` and `PRIVATE_SERVER_KEY` to strong random values
> yourself.

## Versioning & Upgrades

Published images use a **rolling `latest` + pinned releases** tag policy:

| Tag | Meaning | Use it for |
|-----|---------|-----------|
| `1.4.2` (exact) | An immutable, pinned release | **Production — always pin this** |
| `1.4`, `1` | Latest patch/minor of that line | Tracking a line |
| `latest` | The freshest `main` build (rolling; may include unreleased code) | Trying the newest code |

`latest` moves on **every merge to `main`**, so it can change under you. **Pin `CIO_VERSION` to an
exact version in production** so a merge can't break you unattended.

```bash
# Upgrade: bump the version, pull, recreate
CIO_VERSION=1.5.0 docker compose -f docker-compose.images.yaml --env-file .env pull
CIO_VERSION=1.5.0 docker compose -f docker-compose.images.yaml --env-file .env up -d

# Rollback: set CIO_VERSION back to the previous release and repeat
```

Schema migrations run automatically on `api` startup (`db:setup`), so upgrades need no manual DB
step. If a release consolidates ("squashes") older migrations, the startup baseline detects an
existing instance and adopts the new baseline as already-applied, and your database is upgraded in
place without re-running schema that already exists.

## Environment Variables

All Docker services read from a single root `.env` file. See [`.env.example`](../../.env.example) for the full annotated template with required/optional grouping.

Two variables actually need your attention: `PUBLIC_IS_SELFHOSTED=true` and `DASHBOARD_ORIGIN`,
which you should set to your real domain in production (it also drives public media URLs; see
[Production Object Storage](#production-object-storage)). Everything else below has a sane
default.

Routing and auth are handled for you. Browser dashboard calls go to the dashboard origin and get
proxied to `PRIVATE_SERVER_URL` (default `http://api:3081`), so normal dashboard auth needs no
cookie-domain matching between the API and dashboard: the proxy makes it first-party, and Better
Auth sets host-only cookies. Only set `PUBLIC_SERVER_URL` and `TRUSTED_ORIGINS` if a browser or
third-party client needs to call the API directly. HTML lesson blocks are the exception: their
pages load straight from the API in the browser at `/usercontent/html`, so point `HTML_CONTENT_ORIGIN`
(or `PUBLIC_SERVER_URL`) at a public URL of the API, ideally a separate registrable domain, served
over https. Compose passes the same `HTML_CONTENT_ORIGIN` to the dashboard, which adds it (or
`PUBLIC_SERVER_URL`) to its `frame-src`, so you don't add it to `CSP_FRAME_SRC_DOMAINS`. CSP is read at container startup rather than
baked into the image, so `ALLOWED_EXTERNAL_DOMAINS` (or the per-directive `CSP_SCRIPT_SRC_DOMAINS`,
`CSP_STYLE_SRC_DOMAINS`, `CSP_CONNECT_SRC_DOMAINS`, `CSP_FRAME_SRC_DOMAINS`, `CSP_FONT_SRC_DOMAINS`,
`CSP_MEDIA_SRC_DOMAINS` vars) take effect after `./classroomio.sh restart` (no image rebuild
needed), and none of it needs to include the API for normal dashboard calls.

`PRIVATE_SERVER_KEY` and `BETTER_AUTH_SECRET` are generated for you by `./classroomio.sh` if you
leave them blank, and a value you set yourself is never overwritten; the script also ensures
`PRIVATE_SERVER_KEY` matches between API and dashboard. The same goes for the
`OBJECT_STORAGE_*` vars: the startup script configures them with randomized credentials. Email is
effectively required: without SMTP (or Zoho) configured, signup verification, password resets, and
invites silently don't send (see [Email](#email)). Google OAuth, Unsplash, and `LICENSE_KEY` stay
off until you set them. If you raise the `UPLOAD_MAX_*_MB` vars (documents, images, videos,
assignment files, SCORM packages; full list in [`.env.example`](../../.env.example)), set the same values on both
`api` and `dashboard` (and the SCORM and video limits on `jobs`; compose passes them all from `.env`), and raise
your reverse-proxy body-size limit to match. Videos default to
1 GB, so the proxy has to allow uploads that large even if you change nothing.

### SCORM packages

SCORM runs untrusted package content in the learner's browser, so it is served from a separate
content hostname — never from the app origin. Add one DNS record plus one variable:

```zsh title=".env"
SCORM_CONTENT_ORIGIN=https://content.yourdomain.com
ACTIVITY_SIGNING_SECRET=<openssl rand -hex 32>   # auto-generated by ./classroomio.sh when missing
OBJECT_STORAGE_BUCKET_SCORM=scorm                # private bucket for package files
UPLOAD_MAX_SCORM_MB=500                          # SCORM package uploads
LICENSE_KEY=<enterprise license key with scorm>
```

Point `content.yourdomain.com` at your stack and route it to the `api` container, like the
dashboard domain. A subdomain is a separate origin but the same site: package code cannot read the
app's pages or responses, but it could set a parent-domain cookie the app receives. For full
isolation, use a separate registrable domain instead (for example
`SCORM_CONTENT_ORIGIN=https://content.yourdomain-content.com`). Without `SCORM_CONTENT_ORIGIN`
the feature stays off with an admin explanation. Full setup, storage, limits, and compatibility:
[SCORM packages](https://classroomio.com/docs/self-hosted/scorm). SCORM authoring needs a license
with the `scorm` feature; playback, results, export, reset, and delete keep working without it.

## Verify

```bash
docker compose --env-file .env -p classroomio -f docker-compose.yaml ps
curl -sS http://localhost:3081/    # API — returns JSON
curl -I  http://localhost:3082/    # Dashboard — returns 200
```

## Seed Demo Data

Schema setup runs automatically on `api` startup. To additionally seed demo data, run the
seed script inside the running `api` container:

```bash
docker exec cio-api pnpm --filter @cio/db db:setup:seed
```

## Command Reference

All commands use this prefix, abbreviated as `dc` below:

```
dc = docker compose --env-file .env -p classroomio -f docker-compose.yaml
```

| Task | Command |
|------|---------|
| Interactive lifecycle menu (install/start/stop/upgrade/logs/backup) | `./classroomio.sh` |
| Full stack (pulls pre-built images, with bundled storage) | `./classroomio.sh start` |
| Build from source instead of pulling | `./classroomio.sh start --build` |
| Exclude bundled storage | `./classroomio.sh start --no-storage` |
| Back up Postgres + object-storage volume | `./classroomio.sh backup` |
| Copy uploads from the old bundled MinIO | `./classroomio.sh migrate-storage` |
| Upgrade published images (backs up first) | `./classroomio.sh upgrade` |
| Upgrade a source build (backs up first, then rebuilds) | `./classroomio.sh upgrade --build` |
| API-only smoke test | `dc up --build -d postgres redis api` |
| Service status | `dc ps` |
| Stream logs | `dc logs -f api dashboard` |
| Rebuild one service | `dc up -d --build api` |
| Restart (recreates containers, applies .env changes) | `./classroomio.sh restart` |
| Stop | `dc down` |
| Stop + delete volumes | `dc down -v` |

### Build Images Locally

```bash
docker build -f docker/Dockerfile.api -t classroomio/api:latest .
docker build -f docker/Dockerfile.dashboard -t classroomio/dashboard:latest .
```

### Inspect Container Env Vars

```bash
docker exec cio-api env | sort
docker exec cio-dashboard env | sort
```

Container names: `cio-postgres`, `cio-redis`, `cio-api`, `cio-dashboard`, `cio-jobs`, `cio-storage`.

## Object Storage (SeaweedFS)

An S3-compatible store ([SeaweedFS](https://github.com/seaweedfs/seaweedfs)) is included by default as the `storage` service. The startup script auto-configures env vars, starts it, and creates the `videos`, `documents`, and `media` buckets. `media` is public-read; the other two need the key pair or a presigned URL.

- **S3 API Endpoint (Port 9000):** `http://localhost:9000` from the host, used for `OBJECT_STORAGE_PUBLIC_ENDPOINT` and browser presigned uploads. Containers, including the jobs worker, reach it as `http://storage:9000` (`OBJECT_STORAGE_ENDPOINT`). This is the only published port: SeaweedFS's internal master/volume/filer ports have no auth and stay on the compose network.
- **No web console.** Browse buckets with any S3 client (`rclone`, AWS CLI) using `OBJECT_STORAGE_ACCESS_KEY_ID` / `OBJECT_STORAGE_SECRET_ACCESS_KEY` from `.env`.
- **CORS:** all origins are allowed, so browser presigned uploads work from any dashboard origin.
- **App version:** browser uploads to the bundled store need app images built after the SeaweedFS switch. If you pin an older `CIO_VERSION`, uploads fail with `BadDigest`; upgrade the pin.

To start it manually (e.g. after `--no-storage`):

```bash
docker compose -f docker-compose.yaml --profile storage up -d
```

**Security:** The startup script randomizes `OBJECT_STORAGE_ACCESS_KEY_ID` / `OBJECT_STORAGE_SECRET_ACCESS_KEY` on first provision. The `storage`, `api` and `jobs` services all read that one pair.

### Migrating from the old bundled MinIO

Earlier versions bundled MinIO, whose images have been removed from Docker Hub. Re-download `classroomio.sh` and run `./classroomio.sh upgrade`: it backs up, copies your uploads from the old `minio-data` volume into the new store, and never deletes the old volume. It refuses to migrate under a pinned `CIO_VERSION` that predates the switch, and reads old data from a non-default location via `MINIO_LEGACY_DATA` (`none` confirms there is nothing to copy). Once storage has switched, the copy does not run again unless forced with `MINIO_MIGRATION_FORCE=1`. Full steps, the manual path for Coolify/Dokploy, and troubleshooting: [Migrating from MinIO](https://classroomio.com/docs/self-hosted/migrating-from-minio).

## Background Jobs Worker

The `jobs` service (`cio-jobs`) is a BullMQ worker that processes everything ClassroomIO does
asynchronously:

- **Video processing:** probe, thumbnails, audio extraction, transcoding
- **Video imports:** downloads videos from a link for `POST /public-api/v1/assets/import`
- **Transcription / captions:** via AssemblyAI (needs `ASSEMBLYAI_API_KEY`)
- **Storage cleanup:** deletes the stored files of deleted media and what a video import left behind
- **AI course generation:** the "generate a course with AI" agent
- **Emails:** invites, notifications, and other non-auth emails
- **Audience bulk actions:** archive, unarchive or delete of more than 1,000 students
- **Maintenance:** periodic cleanup

It shares Redis and the database with the API. It is started automatically by the full-stack
script. If it is not running, jobs accumulate in Redis and silently never complete. Audience bulk actions that wait more than 24 hours fail instead of running when the worker starts.

```bash
docker compose --env-file .env -p classroomio -f docker-compose.yaml logs -f jobs
```

> Note: the in-course **AI tutor chat** runs synchronously inside the API and does not need the
> worker. Course *generation*, transcription, and media processing do.

## Email

Email is **effectively required**: signup verification and password reset are sent by the API,
and invites/notifications are sent by the worker. Configure one of:

- **SMTP:** `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD`, `SMTP_SENDER`
- **Zoho / ZeptoMail:** `ZOHO_TOKEN`

Both the `api` and `jobs` services read these. Without them, auth and invite flows appear to
succeed in the UI but no email is delivered (`ECONNREFUSED` in logs).

## Production Object Storage

The bundled store is fine for a single host. Two things matter for a real deployment:

1. **Public media URLs must point at your domain, not `localhost`.** Media URLs are embedded in
   pages served to browsers, so `http://localhost:9000/...` breaks for every remote visitor. The
   startup script derives `OBJECT_STORAGE_PUBLIC_ENDPOINT` and
   `OBJECT_STORAGE_MEDIA_PUBLIC_BASE_URL` from `DASHBOARD_ORIGIN` when it is a real domain. Make
   sure your reverse proxy routes `<your-domain>/media` to the `storage` service on port 9000 (or set those two
   variables explicitly).
2. **External S3 / Cloudflare R2 instead of the bundled store.** Run with `--no-storage` and set the
   `OBJECT_STORAGE_*` variables (endpoint, public endpoint, access key, secret, buckets) to your
   provider. The startup script fails fast if `--no-storage` is used without an
   `OBJECT_STORAGE_ENDPOINT`, so you cannot accidentally launch with no storage.

## Backups & Persistence

All state lives in named Docker volumes: `postgres-data`, `redis-data`, `storage-data`
(see `docker-compose.yaml`). **`docker compose ... down -v` deletes them, and all your
data.** Back up regularly:

```bash
# Database (most important)
docker exec cio-postgres pg_dump -U postgres classroomio > backup-$(date +%F).sql

# Object storage — `./classroomio.sh backup` archives the storage-data volume, or use
# `rclone sync` to an off-box bucket
```

Restore the database into a fresh stack with `psql`/`pg_restore` against `cio-postgres`.

## Scaling & Repeated Startups

`db:setup` runs on every `api` container start (idempotent schema sync). If you run **multiple
API replicas**, set `SKIP_DB_SETUP=true` on all but one to avoid concurrent migration races, and
run setup once out-of-band. The worker queues can also be scaled independently by overriding the
`jobs` container command with the per-queue `start:*` scripts (e.g. `start:media`,
`start:media-transcribe`). See `apps/jobs/package.json`.

## HLS Video Playback

Signed HLS playback (`HLS_SIGNING_SECRET`) is validated by the `tenant-router` Cloudflare Worker,
which is **not** part of this compose stack. Self-hosted deployments serve media via the object
storage public URL above; signed-HLS delivery is out of scope for the compose setup.

## Rebuild After Code Changes

This setup builds images from source (no live hot reload). Code changes require a rebuild:

```bash
# One service
docker compose --env-file .env -p classroomio -f docker-compose.yaml up -d --build api

# Both (e.g. shared packages/* changed)
docker compose --env-file .env -p classroomio -f docker-compose.yaml up -d --build api dashboard

# Full stack (backs up first)
./classroomio.sh upgrade --build
```

## Troubleshooting

### "No space left on device"

```bash
df -h                          # check host disk
docker system df               # check Docker usage
docker builder prune -f        # free build cache
docker image prune -a -f       # free unused images
docker container prune -f      # free stopped containers
```

> **Warning:** `docker volume prune` removes volumes not used by any container. If run after `docker compose ... down`, it deletes `postgres-data`, `redis-data`, and `storage-data`. Use only the prunes above to free space safely.

Then restart: `./classroomio.sh start`

### "The database system is in recovery mode" (57P03)

Postgres has not finished starting. Wait 30-60 seconds and retry. The compose healthcheck requires a successful `SELECT 1` before dependent services start.

### Uploads fail while the disk is full

Same root cause as disk full. Free space using the steps above and restart the storage service:

```bash
docker compose --env-file .env -p classroomio -f docker-compose.yaml --profile storage restart storage
```

### Pull fails for `minio/minio` or `minio/mc`

Your compose file predates the switch to SeaweedFS. See
[Migrating from the old bundled MinIO](#migrating-from-the-old-bundled-minio).

### `column "time_spent_seconds" does not exist`

First check that database setup has run on this release. If every API container has
`SKIP_DB_SETUP=true`, run it once:

```bash
docker exec cio-api pnpm --filter @cio/db db:setup
```

If the error remains, the tables were created without a migration history (by the old
`drizzle-kit push` workflow or the earlier Supabase setup), and `db:setup` first ran on a release that
already includes question times. Setup then records every migration in that release as applied, so it
never adds the column, and restarting does not help. Other changes made since the tables were last
synced can be missing for the same reason. Add the column by hand:

```bash
docker exec cio-postgres psql -U postgres classroomio -c 'ALTER TABLE question_answer ADD COLUMN IF NOT EXISTS time_spent_seconds integer CHECK (time_spent_seconds IS NULL OR time_spent_seconds BETWEEN 1 AND 3600)'
```

### SMTP Errors in Logs

`ECONNREFUSED 127.0.0.1:465` means SMTP is not configured. This does not block startup; configure SMTP or Zoho when you need email.

### Port Conflicts

```bash
lsof -nP -iTCP:3081 -sTCP:LISTEN
lsof -nP -iTCP:3082 -sTCP:LISTEN
```

## Related

- [Self-hosting docs](https://classroomio.com/docs/self-hosted/docker): published guide with Docker, Railway, and Coolify instructions
- [`docker/docs/PUBLISHING_IMAGES.md`](PUBLISHING_IMAGES.md): publishing Docker images to Docker Hub
