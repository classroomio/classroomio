import './../bootstrap';

import { DelayedError, Worker } from 'bullmq';

import {
  claimAssetForHlsEncode,
  countConvertingHlsEncodesForOrg,
  failHlsEncodeUnlessReady,
  getAssetById,
  lockOrgHlsEncodes,
  recordDeadLetterJob,
  releaseConvertingClaim,
  setAssetHlsStatus
} from '@cio/db/queries';
import { db } from '@cio/db/drizzle';
import {
  decideHlsEncodeCapacityRetry,
  HLS_ENCODE_CAPACITY_RETRY_DELAY_MS,
  JOB_NAMES,
  MAX_CONCURRENT_HLS_ENCODES_PER_ORG,
  QUEUE_NAMES,
  createRedisConnection
} from '@cio/jobs';
import { ZHlsEncodePayload } from '@cio/jobs/payloads/media';
import { generateVideoDownloadPresignedUrls } from '@cio/core/utils/s3';
import { mintEncoderJobToken } from '@cio/core/services/assets/encoder-token';

import { errorMessage } from '../utils/cancel';
import { env } from '../config/env';
import { log } from '../utils/logger';
import { registerWorkerShutdown } from '../utils/shutdown';
import { isFlyEncoderConfigured, startEncoderMachine } from '../services/fly-machines';

/**
 * Dispatches HLS encodes to the Fly encoder. This process keeps the database and
 * Redis credentials; the encoder gets only a presigned source URL and a job
 * token scoped to one asset, so ffmpeg never runs anywhere that can reach the
 * database.
 *
 * Dispatch is cheap — claim, presign, mint, start a machine — so concurrency
 * here is unrelated to how many encodes run in parallel.
 */
const concurrency = Number.parseInt(env.HLS_DISPATCH_CONCURRENCY ?? '4', 10) || 4;
const connection = createRedisConnection();

const worker = new Worker(
  QUEUE_NAMES.mediaHls,
  async (job, token) => {
    if (job.name !== JOB_NAMES.mediaHls.hlsEncode) {
      throw new Error(`Unknown hls job: ${job.name}`);
    }

    const { assetId, storageKey, actorContext } = ZHlsEncodePayload.parse(job.data);
    const orgId = actorContext.organizationId;

    if (!isFlyEncoderConfigured()) {
      log.warn('hls-dispatch-skipped', { assetId, reason: 'encoder not configured' });
      await setAssetHlsStatus(assetId, orgId, 'skipped');
      return { status: 'skipped' as const };
    }

    const capacityRetries = (job.data as { capacityRetries?: number }).capacityRetries ?? 0;

    // The organization-capacity check and the asset claim must be decided
    // under one lock: two separate round-trips let two dispatchers for
    // different assets in the same org both read "under cap" before either
    // claims, bypassing the cap at the worker's default concurrency of 4
    // (classroomio/classroomio#1873). Claiming inside the same transaction as
    // the count — rather than in the encoder — also keeps the only writer of
    // this state on the trusted side.
    const outcome = await db.transaction(async (tx) => {
      await lockOrgHlsEncodes(orgId, tx);

      // An operator can replay a dead-lettered job for an asset that has
      // since finished through another path. Checking this before ever
      // entering a capacity wait keeps a finished asset from later being
      // marked failed out from under a completed encode.
      const asset = await getAssetById(assetId, orgId, tx);
      if (asset?.hlsStatus === 'ready') {
        return { kind: 'already-ready' as const };
      }

      const converting = await countConvertingHlsEncodesForOrg(orgId, tx);
      if (converting >= MAX_CONCURRENT_HLS_ENCODES_PER_ORG) {
        return { kind: 'at-capacity' as const, converting };
      }

      return { kind: 'claim-attempted' as const, claimed: await claimAssetForHlsEncode(assetId, orgId, tx) };
    });

    if (outcome.kind === 'already-ready') {
      log.info('hls-dispatch-skipped', { assetId, reason: 'already ready' });
      return { status: 'skipped' as const };
    }

    if (outcome.kind === 'at-capacity') {
      const decision = decideHlsEncodeCapacityRetry(true, capacityRetries);

      if (decision.shouldRetry) {
        log.info('hls-dispatch-waiting-for-capacity', {
          assetId,
          orgId,
          converting: outcome.converting,
          capacityRetries: decision.nextCapacityRetries
        });
        await job.updateData({ ...job.data, capacityRetries: decision.nextCapacityRetries });
        await job.moveToDelayed(Date.now() + HLS_ENCODE_CAPACITY_RETRY_DELAY_MS, token);
        throw new DelayedError();
      }

      // Capacity-wait budget exhausted and the org is still at its cap — let
      // this fail for real so it gets dead-lettered rather than wait forever.
      throw new Error(`Organization ${orgId} is still at its HLS-encode cap after ${capacityRetries} retries`);
    }

    const claimed = outcome.claimed;
    if (!claimed) {
      log.info('hls-dispatch-skipped', { assetId, reason: 'not claimable' });
      return { status: 'skipped' as const };
    }

    // Anything that throws from here on must release the claim, or the retry
    // finds the asset still `converting`, reports `skipped` and *succeeds* —
    // which also means the final-attempt handler never marks it failed.
    try {
      const token = mintEncoderJobToken({ assetId, organizationId: orgId, attempt: claimed.hlsAttempt });
      if (!token) {
        throw new Error('HLS_SIGNING_SECRET is not set, so no job token could be minted');
      }

      const signedSources = await generateVideoDownloadPresignedUrls([storageKey]);
      const sourceUrl = signedSources[storageKey];
      if (!sourceUrl) {
        throw new Error(`Could not sign the source object for asset ${assetId}`);
      }

      const machineId = await startEncoderMachine({
        CIO_ASSET_ID: assetId,
        CIO_JOB_TOKEN: token.token,
        CIO_JOB_ATTEMPT: String(claimed.hlsAttempt),
        CIO_SOURCE_URL: sourceUrl,
        CIO_API_URL: env.ENCODER_CALLBACK_API_URL!
      });

      return { status: 'dispatched' as const, machineId };
    } catch (error) {
      await releaseConvertingClaim(assetId, orgId, claimed.hlsAttempt).catch((releaseError) => {
        log.error('hls-dispatch-claim-release-failed', { assetId, error: errorMessage(releaseError) });
      });

      throw error;
    }
  },
  { connection, concurrency }
);

worker.on('failed', async (job, err) => {
  if (!job) return;

  log.error('hls-dispatch-failed', {
    jobName: job.name,
    bullmqJobId: job.id,
    attempt: job.attemptsMade,
    error: errorMessage(err)
  });

  const isFinalAttempt = job.attemptsMade >= (job.opts.attempts ?? 1);
  if (!isFinalAttempt) return;

  const data = job.data as { assetId?: string; actorContext?: { organizationId?: string } };
  const orgId = data?.actorContext?.organizationId;

  if (data?.assetId && orgId) {
    // Unlike `setAssetHlsStatus`, this never overwrites an asset that
    // finished `ready` through another path while this job was failing.
    await failHlsEncodeUnlessReady(data.assetId, orgId).catch(() => undefined);
  }

  await recordDeadLetterJob({
    organizationId: orgId ?? null,
    domain: 'media',
    runId: null,
    queueName: QUEUE_NAMES.mediaHls,
    jobName: job.name,
    bullmqJobId: job.id ?? null,
    payload: job.data as Record<string, unknown>,
    error: { code: 'HLS_DISPATCH_EXHAUSTED', message: errorMessage(err), stack: err.stack },
    attempts: job.attemptsMade
  });
});

worker.on('ready', () => log.info('hls-dispatch-ready', { concurrency, queue: QUEUE_NAMES.mediaHls }));
worker.on('error', (err) => log.error('hls-dispatch-error', { error: errorMessage(err) }));

registerWorkerShutdown('media-hls', async () => {
  log.info('hls-dispatch-shutdown');
  await worker.close();
  await connection.quit();
});
