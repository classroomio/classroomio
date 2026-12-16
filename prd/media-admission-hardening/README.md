---
name: Media Admission & Pipeline Hardening Follow-Ups
overview: classroomio/classroomio#1848 (branch `claude/media-pipeline-incident-fix`) fixed a production incident caused by one organization's bulk upload overwhelming the shared jobs worker, by adding a per-organization concurrent-media-job cap plus several BullMQ reliability fixes. A CodeRabbit review of that PR (review id 6370554792, commit `4a17ae32c`) raised 9 findings beyond the incident itself. All 9 were independently verified against the code (not taken on CodeRabbit's word) and confirmed as real, concrete bugs — not false positives. One (a cross-tenant security gap, item 0 below) was fixed directly in PR #1848. The other 8 are tracked here for a separate follow-up PR against `main` once #1848 has merged.
todos:
  - id: thumbnail-only-job-masks-handoffs
    content: |
      `reuseOrQueueWork` in `apps/api/src/services/v1/lessons/videos.ts` (used by `completeUploadedVideo`,
      the public API's lesson-video-attach flow) decides whether an asset's post-upload work already
      happened by checking `listLatestMediaJobsByAsset(assetId, orgId).length === 0` — ANY media_job row
      at all counts as "already handled", regardless of its `stage`.

      A thumbnail-only job (`startThumbnailRegenJob`, `stage: 'thumbnailing'`) is indistinguishable here
      from a full pipeline job (`stage: 'queued'` via `startMediaJob`/`enqueueLessonVideoPipeline`, which
      includes transcription + HLS). Failure path: an attach is capacity-rejected and leaves the asset
      with a storageKey but no media_job row; before the attach is retried, a thumbnail-regen request for
      the same asset wins the org's single concurrency slot and creates a thumbnail-only row; the retried
      attach then sees `existingJobs.length > 0`, treats it as proof the asset is fully processed, and
      returns success — but neither transcription nor the HLS ladder was ever queued, and nothing signals
      this to the caller or retries it later.

      Fix direction: `reuseOrQueueWork` must check the *kind* of existing work, not just its presence —
      e.g. only short-circuit when an existing job's `stage` indicates full pipeline work ran or is
      running, and still call `queuePostUploadWork` for the missing half (HLS and/or transcription)
      otherwise. Consider whether the thumbnail-only and full-pipeline creators should write a
      distinguishing marker (e.g. a `kind`/`scope` column) rather than relying on `stage` string matching.
    status: pending
  - id: dead-letter-replay-consumer
    content: |
      Two related gaps in `packages/core/src/services/assets/assets.ts`'s organization-asset-creation path
      (`createAssetFromUploadService` / `createAndAttachAssetService` → `scheduleAssetBackgroundWork` →
      `enqueueMediaPostProcessingForAsset`):

      1. The API commits the asset row and counts it toward usage/limits via `createAssetAndUsage` and
         returns success to the caller *before* the fire-and-forget background producer has actually
         obtained org-cap admission. This is intentional (fire-and-forget, documented), but means a
         capacity rejection is invisible to the caller.
      2. `markDeadLetterReplayed` (`packages/db/src/queries/jobs/dead-letter-job.ts`) is defined with
         **zero callers anywhere in the repo** (confirmed via a full-repo grep). There is no admin route,
         cron job, or worker that ever replays a `dead_letter_job` row for *any* queue, not just media —
         `replayedAt` is written into the schema but is functionally dead code. A row landing in
         `dead_letter_job` is permanent unless someone manually intervenes outside the app.

      Note: PR #1848 already added `enqueueAdmitMediaJob` (an 8-attempt, ~1-hour exponential-backoff
      BullMQ retry) so a capacity rejection on the upload-creation path no longer reaches the dead-letter
      table on the first 429 — but once retries are exhausted, or for any other queue's dead-lettered
      job, there is still nowhere for it to go.

      Fix direction: build a real replay consumer — at minimum an authenticated internal/admin route that
      calls `markDeadLetterReplayed` and re-enqueues the original job from its stored `payload`, ideally
      also a periodic maintenance sweep that surfaces (or auto-retries, where safe) dead-lettered rows
      above some age threshold. Scope this as its own small PR since it's a systemic gap, not specific to
      media.
    status: pending
  - id: reaper-discards-waiting-bullmq-jobs
    content: |
      `apps/jobs/src/workers/maintenance.ts` reaps `media_job` rows purely on Postgres staleness:
      `reapStuckMediaJobs` (`packages/db/src/queries/jobs/media-job.ts`) matches
      `status IN ('queued','running') AND updatedAt < cutoff` with no correlation to the BullMQ job's real
      state. `cancelReapedMediaJobBullMqJobs` (`maintenance.ts`) then unconditionally calls
      `bullJob?.remove()` for every job id in the row. BullMQ only rejects `.remove()` for an *active*
      (locked) job, caught and logged as best-effort — so a job that is still legitimately `waiting` in
      BullMQ (never started, e.g. queued behind worker/concurrency limits) but whose Postgres row went
      stale gets its real BullMQ job force-removed. The Postgres row is then `failed` with no rebuild
      path, so the work is lost even though it would have started fine on its own. The same remove
      pattern (and risk) applies to `cancelReapedHlsEncodeBullMqJob`.

      Fix direction: before removing a BullMQ job, check its actual state (`job.getState()` /
      `job.isWaiting()`) rather than assuming "stale in Postgres" implies "stuck in BullMQ". A job still
      genuinely waiting should either be left alone (and the Postgres row's staleness cutoff
      reconsidered) or have its work transferred to a fresh job before the old one is removed — never
      silently dropped.
    status: pending
  - id: hls-reaper-deletes-fresh-replacement
    content: |
      `cancelReapedHlsEncodeBullMqJob` (`apps/jobs/src/workers/maintenance.ts`) looks up and removes
      `mediaHlsQueue.getJob(`hls-encode-${assetId}`)` strictly by that deterministic id, with no
      timestamp/attempt check. `reapStuckHlsEncodes` marks the asset `hlsStatus: 'failed'` in Postgres
      first, then the reaper calls the remover afterward. If a backfill/retry (including the
      `backfill-hls-retry.ts` script this same PR added) sees the `failed` status and re-dispatches a new
      encode under the same deterministic id within that window, the reaper's later `.remove()` deletes
      the fresh replacement instead of the stale original it was meant to clean up — nothing distinguishes
      them.

      Fix direction: carry something attempt-scoped through the reap-and-replace race — e.g. look up the
      BullMQ job's own creation/processed timestamp and compare it against the time the Postgres row was
      marked stale/failed before removing, or have the reaper and the retry path coordinate via a
      version/attempt counter on the asset row so a reap only ever removes the attempt it actually
      observed as stuck.
    status: pending
  - id: fly-adapter-reuses-stale-machine-on-409
    content: |
      `apps/jobs/src/services/fly-machines.ts`: on a `409 already_exists` from Fly's machine-create call
      (the idempotency-handling this PR itself added), `findMachineByName` just scans
      `/apps/{app}/machines` for any machine with that name and returns its id — no check of that
      machine's actual state (stopped/destroying/failed vs genuinely still running the original attempt),
      and no re-injection of the new request's env vars/token. The BullMQ worker then reports the job as
      successfully "dispatched" even when the returned machine belongs to a predecessor attempt that has
      already reported failure but is still listed while exiting — so the new attempt never actually
      starts, and nothing else retries it since the job is marked dispatched.

      Fix direction: on a 409, check the found machine's state before trusting it. If it's not in a state
      consistent with a genuinely-still-running attempt (or if its config doesn't match what the new
      request needs), the adapter should release/stop it and create a fresh machine (retry) rather than
      reporting the stale one as the dispatch result.
    status: pending
  - id: encoder-token-not-attempt-scoped
    content: |
      HLS encoder callback tokens (`packages/core/src/services/assets/encoder-token.ts`) only carry
      `{assetId, organizationId, exp}` (6h TTL) — no run/attempt id. The callback route
      (`apps/api/src/middlewares/encoder-job.ts`) verifies only that triple, and `finalizeServerHls`'s own
      guard is "the asset is still `converting`" — a status-only check, not an attempt-scoped one.

      Combined with the maintenance reaper (see above): if maintenance classifies a slow-but-still-alive
      encoder as stale and an operator/backfill requeues the asset (reopening its status to `converting`
      for a *new* attempt), the *old* encoder's still-unexpired token remains fully valid against the
      reopened row — it can report progress, finalize, or fail against an attempt it has nothing to do
      with.

      Fix direction: mint tokens scoped to a specific attempt/run (e.g. include the HLS job's own id or a
      monotonic attempt counter stored on the asset row), and have the callback route reject a token whose
      attempt id doesn't match the asset's *current* attempt. This closes the gap regardless of whether
      the reaper/retry races above are also fixed.
    status: pending
  - id: hls-transcription-dropped-on-capacity-rejection
    content: |
      `enqueueAudioTranscriptionForAsset` (`packages/core/src/services/assets/assets.ts`) is called
      fire-and-forget from browser HLS finalization (`finalizeHlsAssetService`, when the asset has an
      `audioKey` and `OPENAI_API_KEY` is configured) and calls `startTranscriptionOnlyMediaJob` directly —
      not through the `enqueueAdmitMediaJob` retry mechanism PR #1848 added for the upload-creation path.
      If the organization is at its 1-job cap, the resulting `ORG_MEDIA_JOB_LIMIT_REACHED` is swallowed by
      a bare `console.error`. The HLS asset stays finalized (the caller gets a success response) with no
      captions and nothing ever retries transcription for it — the only recovery is a user manually
      requesting transcription again later, with no signal that they need to.

      Fix direction: either route this call through the same `enqueueAdmitMediaJob`-style retry queue (or
      a dedicated transcription-admission job), or at minimum dead-letter the rejection so it's visible
      and has a replay path once the dead-letter-replay-consumer item above exists.
    status: pending
  - id: transcription-capacity-rejection-ordering-and-reporting
    content: |
      Two compounding issues in the transcription-retry path that `warmMissingUploads`
      (`packages/core/src/services/agent/lesson-transcript.ts`) and `startTranscriptionOnlyMediaJob`
      (`packages/core/src/services/jobs/media-jobs.ts`) share:

      1. **Ordering bug**: `startTranscriptionOnlyMediaJob` checks org-wide capacity
         (`assertOrgMediaJobCapacity`, line ~91) *before* checking whether this specific asset already has
         an active job (`hasActiveMediaJobForAsset`, line ~95-98). Since
         `MAX_CONCURRENT_MEDIA_JOBS_PER_ORG = 1`, the one job occupying an organization's capacity is very
         often the *same asset's own* in-flight job — so re-requesting transcription for the one video
         that's already processing throws `ORG_MEDIA_JOB_LIMIT_REACHED` (429) instead of the intended
         `CONFLICT` (409), even though this is the same "already in flight, not actually a problem" case
         `CONFLICT` exists to describe.
      2. **Misreporting**: `warmMissingUploads` special-cases `CONFLICT` as `'fetching'` (it correctly
         understands "a job is already running" as a transient, retry-later state) but has no case for
         `ORG_MEDIA_JOB_LIMIT_REACHED`, which falls through to the generic `console.error` branch and
         returns `'unavailable'` — i.e. a transient, will-resolve-itself capacity rejection gets reported
         to the agent/caller as a permanent, nothing-will-ever-come failure.

      Fix direction: swap the check order in `startTranscriptionOnlyMediaJob` (asset-level check first,
      org-level second) so a retry against one's own in-flight job reliably surfaces as `CONFLICT`; then
      add an explicit `ORG_MEDIA_JOB_LIMIT_REACHED` case in `warmMissingUploads` that also reports
      `'fetching'` (true capacity exhaustion by a *different* asset is just as retryable as an own-asset
      conflict, from this caller's point of view).
    status: pending
isProject: false
---

## Context

[classroomio/classroomio#1848](https://github.com/classroomio/classroomio/pull/1848) is a production
incident fix: a large bulk video upload to one organization overwhelmed the shared `cio-jobs` worker.
The fix added `MAX_CONCURRENT_MEDIA_JOBS_PER_ORG = 1`, a hard per-organization concurrency cap enforced
via `assertOrgMediaJobCapacity` in `packages/core/src/services/jobs/media-jobs.ts`, plus several related
BullMQ reliability fixes (Fly dispatch idempotency, a stale-job reaper that now touches BullMQ, stranded
HLS encode cleanup).

[CodeRabbit's review](https://github.com/classroomio/classroomio/pull/1848#pullrequestreview-6370554792)
of that PR (run against commit `4a17ae32c`) raised 9 "major" findings, some about the cap itself, some
about pre-existing code paths the cap's introduction newly exposed or interacted badly with. Rather than
take CodeRabbit's word for it, each finding was independently traced through the actual code (file:line,
concrete failure path) before being accepted. **All 9 were confirmed as real** — none were false
positives. One (unverified caller-supplied storage keys reaching the Fly HLS encoder — a cross-tenant
security gap) was judged severe and scoped enough to fix directly in #1848 via a new
`assertStorageKeyOwnedByOrg` check in `packages/core/src/services/assets/assets.ts` (mirroring the
ownership model `findUnauthorizedDownloadKeys` already applies to download presigns), plus a regression
test (`apps/api/src/__tests__/asset-storage-key-ownership.test.ts`). It is **not** part of this follow-up.

The remaining 8, listed in `todos` above, are all real but lower-urgency or larger in scope than fit
cleanly into an already-large incident-fix PR. They span: the lesson-attach retry path masking missing
post-processing, a dead-letter table with no replay consumer anywhere in the codebase (a systemic gap,
not media-specific), the maintenance reaper discarding recoverable BullMQ work, an HLS-reap/retry race
that can delete a fresh replacement job, the Fly adapter trusting a stale machine on a 409, encoder
callback tokens with no attempt-scoping, and two related bugs in the transcription-retry path.

## Scope for this follow-up

Implement fixes for all 8 `todos` items above against `main` (once #1848 has merged), in a new branch and
PR. Each item is independent of the others — they can land as one PR or be split further if any single
fix turns out to be larger than expected (see CLAUDE.md's PR-splitting guidance if so). Each item's
`content` above includes the exact file(s)/function(s), the concrete failure path, and a suggested fix
direction — verify the current code still matches that description (this PRD may be read well after
#1848 merged main may have moved) before implementing, and adjust the approach if the code has changed
underneath it.

## Acceptance criteria

1. Each of the 8 items has a regression test that fails before the fix and passes after, following this
   repo's existing test conventions (see `apps/api/src/__tests__/*.test.ts` for the `vi.mock` +
   `importOriginal` partial-mock pattern used throughout this area).
2. `pnpm --filter @cio/api^... build && pnpm --filter @cio/api build` and, for anything touching
   `apps/jobs`, `pnpm --filter @cio/jobs-worker^... build && pnpm --filter @cio/jobs-worker build` pass.
3. Full `@cio/api` test suite passes with no regressions.
4. `pnpm format:check` passes.
5. PR description names which of the 8 items it addresses and links back to this file and to PR #1848's
   CodeRabbit review (https://github.com/classroomio/classroomio/pull/1848#pullrequestreview-6370554792)
   for full context on each finding.

## Out of scope

- The cross-tenant storage-key-ownership fix — already shipped in #1848.
- Any *new* hardening beyond the 8 specific findings above — this PRD is a fix list, not an invitation to
  re-audit the whole media pipeline again.
