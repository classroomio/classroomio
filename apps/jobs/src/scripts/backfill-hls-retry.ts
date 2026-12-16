import './../bootstrap';

import { QUEUE_NAMES, closeAllQueues, enqueueHlsEncode, getQueue } from '@cio/jobs';
import { and, count, db, eq, gt } from '@cio/db/drizzle';
import * as schema from '@cio/db/schema';

import { log } from '../utils/logger';

/**
 * One-off backfill: re-dispatches the HLS encode for assets left stuck in
 * `processing` / `hls_status: failed` by the Fly dispatch idempotency bug
 * fixed alongside this script. Not a worker, not wired into any queue —
 * run manually once, after that fix has shipped, then delete this file.
 *
 * `enqueueHlsEncode` gives every encode a deterministic `hls-encode-${assetId}`
 * job id specifically so a duplicate enqueue is dropped rather than
 * re-encoding — which means the original, still-stuck job for each of these
 * assets must be removed first, or this script's "retry" silently reuses that
 * same dead job and never dispatches anything.
 *
 * There is no production-side cap on how many of these can run on Fly at
 * once (see classroomio/classroomio#1873), so this script enforces its own
 * ceiling locally: before dispatching each batch it polls how many assets in
 * the organization currently have `hls_status = 'converting'` and waits for
 * that to drop below MAX_CONCURRENT_HLS_ENCODES, using the same 30-minute
 * staleness window `claimAssetForHlsEncode` already uses so a crashed
 * machine can't wedge this script's wait loop forever.
 *
 * Requires a database connection string (DATABASE_URL, or the
 * PRIVATE_DATABASE_URL/PGBOUNCER_DATABASE_URL fallbacks) in addition to
 * REDIS_URL.
 *
 * Usage: node dist/scripts/backfill-hls-retry.js
 */

const MAX_CONCURRENT_HLS_ENCODES = 3;
const CAPACITY_POLL_INTERVAL_MS = 20_000;
const HLS_STALE_AFTER_MINUTES = 30;

async function countConvertingForOrg(organizationId: string): Promise<number> {
  const staleCutoff = new Date(Date.now() - HLS_STALE_AFTER_MINUTES * 60_000).toISOString();

  const [row] = await db
    .select({ value: count() })
    .from(schema.asset)
    .where(
      and(
        eq(schema.asset.organizationId, organizationId),
        eq(schema.asset.hlsStatus, 'converting'),
        gt(schema.asset.updatedAt, staleCutoff)
      )
    );

  return row?.value ?? 0;
}

async function waitForHlsCapacity(organizationId: string): Promise<void> {
  for (;;) {
    const converting = await countConvertingForOrg(organizationId);
    if (converting < MAX_CONCURRENT_HLS_ENCODES) return;

    log.info('hls-backfill-waiting-for-capacity', { converting, max: MAX_CONCURRENT_HLS_ENCODES });
    await sleep(CAPACITY_POLL_INTERVAL_MS);
  }
}

async function removeExistingHlsEncodeJob(assetId: string): Promise<void> {
  const bullJob = await getQueue(QUEUE_NAMES.mediaHls).getJob(`hls-encode-${assetId}`);
  await bullJob?.remove();
}

const ORGANIZATION_ID = '106bd18a-9466-4ae8-ae1c-7f4c91427779';

/** assetId -> storageKey, pulled from `assets` where status='processing' and hls_status='failed'. */
const STUCK_ASSETS: Array<{ assetId: string; storageKey: string }> = [
  { assetId: 'bd158955-6d6d-4395-ac8f-bf5ec721763d', storageKey: 'bd158955-6d6d-4395-ac8f-bf5ec721763d/source.mp4' },
  { assetId: '5e9299dc-0b4a-4c6a-9f7b-e9b3b8887f7e', storageKey: '5e9299dc-0b4a-4c6a-9f7b-e9b3b8887f7e/source.mp4' },
  { assetId: 'd9e782d2-6d30-4544-ba2c-cf1c5baead34', storageKey: 'd9e782d2-6d30-4544-ba2c-cf1c5baead34/source.mp4' },
  { assetId: '936bf533-86c8-4521-87f8-91009e001782', storageKey: '936bf533-86c8-4521-87f8-91009e001782/source.mp4' },
  { assetId: '58cadc99-99c9-43a3-bcd3-542685fd07fc', storageKey: '58cadc99-99c9-43a3-bcd3-542685fd07fc/source.mp4' },
  { assetId: '878aa407-9cb7-4db9-9e7e-f7fc00abc608', storageKey: '878aa407-9cb7-4db9-9e7e-f7fc00abc608/source.mp4' },
  { assetId: 'e0349aee-a69f-40b8-8544-fe72df53a1a0', storageKey: 'e0349aee-a69f-40b8-8544-fe72df53a1a0/source.mp4' },
  { assetId: '24ecf3f2-17ef-4f95-8c27-a0e6cdf9b01c', storageKey: '24ecf3f2-17ef-4f95-8c27-a0e6cdf9b01c/source.mp4' },
  { assetId: 'ee1ce422-bbe8-455a-b94f-1b1735a0b62b', storageKey: 'ee1ce422-bbe8-455a-b94f-1b1735a0b62b/source.mp4' },
  { assetId: '80e291dc-2243-4e77-92f8-65bc7b7793ef', storageKey: '80e291dc-2243-4e77-92f8-65bc7b7793ef/source.mp4' },
  { assetId: '22b8096b-2bd0-4445-a87d-a5901904a8fe', storageKey: '22b8096b-2bd0-4445-a87d-a5901904a8fe/source.mp4' },
  { assetId: '26e74f1f-45de-42d5-9ff2-4c5c1cf9e95c', storageKey: '26e74f1f-45de-42d5-9ff2-4c5c1cf9e95c/source.mp4' },
  { assetId: '88504c02-17ec-4715-be49-1499804fcbbc', storageKey: '88504c02-17ec-4715-be49-1499804fcbbc/source.mp4' },
  { assetId: 'e60cf55e-f6f7-4439-af0e-8d23ac591c28', storageKey: 'e60cf55e-f6f7-4439-af0e-8d23ac591c28/source.mp4' },
  { assetId: '447890e8-582a-402a-9535-3bc01bb27e83', storageKey: '447890e8-582a-402a-9535-3bc01bb27e83/source.mp4' },
  { assetId: '4e6f44ee-89d8-4982-978e-28a46303ee67', storageKey: '4e6f44ee-89d8-4982-978e-28a46303ee67/source.mp4' },
  { assetId: '1cf1e322-065e-4a8c-ac7f-3dae06ee7f7a', storageKey: '1cf1e322-065e-4a8c-ac7f-3dae06ee7f7a/source.mp4' },
  { assetId: '1dbcbf4c-eabd-4e3b-9b04-2edcf8bbc6a7', storageKey: '1dbcbf4c-eabd-4e3b-9b04-2edcf8bbc6a7/source.mp4' },
  { assetId: '18094802-88bd-4d80-9597-3f5952a6d209', storageKey: '18094802-88bd-4d80-9597-3f5952a6d209/source.mp4' },
  { assetId: '795b061e-dd97-431f-9200-84e27060774e', storageKey: '795b061e-dd97-431f-9200-84e27060774e/source.mp4' },
  { assetId: 'e6d7c1f1-43d7-4e9b-845b-77675f505266', storageKey: 'e6d7c1f1-43d7-4e9b-845b-77675f505266/source.mp4' },
  { assetId: '95ba4bbd-5f1e-4fc4-8106-064118818a83', storageKey: '95ba4bbd-5f1e-4fc4-8106-064118818a83/source.mp4' },
  { assetId: '5d4ecb92-e1cd-48b7-8941-6482a43970c7', storageKey: '5d4ecb92-e1cd-48b7-8941-6482a43970c7/source.mp4' },
  { assetId: 'a91b5ad1-7641-4eb5-b185-5a5c45f86e54', storageKey: 'a91b5ad1-7641-4eb5-b185-5a5c45f86e54/source.mp4' },
  { assetId: '08844c29-0826-4b26-a6a8-38d196e36978', storageKey: '08844c29-0826-4b26-a6a8-38d196e36978/source.mp4' },
  { assetId: 'ff0a6173-afdb-4c0a-b1dd-02df6c3289bb', storageKey: 'ff0a6173-afdb-4c0a-b1dd-02df6c3289bb/source.mp4' },
  { assetId: 'c93f2706-0139-45eb-a262-7c41c555337f', storageKey: 'c93f2706-0139-45eb-a262-7c41c555337f/source.mp4' },
  { assetId: '5fd2664e-7699-457d-9919-b62174d74630', storageKey: '5fd2664e-7699-457d-9919-b62174d74630/source.mp4' },
  { assetId: '6b069834-dc91-4676-9052-d7e5b41f0d98', storageKey: '6b069834-dc91-4676-9052-d7e5b41f0d98/source.mp4' },
  { assetId: '7de29960-6a62-40f7-a00d-f818a94ad6e5', storageKey: '7de29960-6a62-40f7-a00d-f818a94ad6e5/source.mp4' },
  { assetId: 'cb266f6b-13ed-45c5-af98-5f7ee073afa9', storageKey: 'cb266f6b-13ed-45c5-af98-5f7ee073afa9/source.mp4' },
  { assetId: '3a15691d-509b-44b7-b27b-cd942f375ff6', storageKey: '3a15691d-509b-44b7-b27b-cd942f375ff6/source.mp4' },
  { assetId: '6e546869-4d3c-4952-8b2e-6dcc8a6ed67d', storageKey: '6e546869-4d3c-4952-8b2e-6dcc8a6ed67d/source.mp4' },
  { assetId: 'b5f7fe3e-ec83-4571-a3a6-a0ebde1cdf22', storageKey: 'b5f7fe3e-ec83-4571-a3a6-a0ebde1cdf22/source.mp4' },
  { assetId: '02a4bfed-3cb1-4ded-91ed-1b7611bc498d', storageKey: '02a4bfed-3cb1-4ded-91ed-1b7611bc498d/source.mp4' },
  { assetId: '15d29b95-2dff-498b-a07a-857359588a97', storageKey: '15d29b95-2dff-498b-a07a-857359588a97/source.mp4' },
  { assetId: 'acf4587a-e96b-46c9-bc94-6be9f5860fef', storageKey: 'acf4587a-e96b-46c9-bc94-6be9f5860fef/source.mp4' },
  { assetId: '6a24d439-9a4e-495a-a43f-8921c8f6f627', storageKey: '6a24d439-9a4e-495a-a43f-8921c8f6f627/source.mp4' },
  { assetId: '4aa2566f-9791-427f-ac36-e7321a11617b', storageKey: '4aa2566f-9791-427f-ac36-e7321a11617b/source.mp4' },
  { assetId: '169be6fc-8ced-4a62-9090-7106683fc9fe', storageKey: '169be6fc-8ced-4a62-9090-7106683fc9fe/source.mp4' },
  { assetId: '5b4d364a-edc1-4b1e-83c4-8d4a936e0dc7', storageKey: '5b4d364a-edc1-4b1e-83c4-8d4a936e0dc7/source.mp4' },
  { assetId: '18152d4d-f44c-478b-9f41-4915bde1b761', storageKey: '18152d4d-f44c-478b-9f41-4915bde1b761/source.mp4' },
  { assetId: '541f7e47-c336-486d-9b78-7c127a937355', storageKey: '541f7e47-c336-486d-9b78-7c127a937355/source.mp4' },
  { assetId: '359d4601-436e-4a2a-9eec-f32b423e6ccc', storageKey: '359d4601-436e-4a2a-9eec-f32b423e6ccc/source.mp4' },
  { assetId: '970bd99c-42d0-48ec-922a-d61caea7717b', storageKey: '970bd99c-42d0-48ec-922a-d61caea7717b/source.mp4' },
  { assetId: '5ac8691a-ef01-4fdd-847c-50bb841b565f', storageKey: '5ac8691a-ef01-4fdd-847c-50bb841b565f/source.mp4' },
  { assetId: 'd7984389-83c6-40ca-8115-ed7e0acc259c', storageKey: 'd7984389-83c6-40ca-8115-ed7e0acc259c/source.mp4' },
  { assetId: '989e7871-881b-4f1f-8fa4-4f432b47f129', storageKey: '989e7871-881b-4f1f-8fa4-4f432b47f129/source.mp4' },
  { assetId: '1fee2ed9-5f30-452c-833f-c57af1294201', storageKey: '1fee2ed9-5f30-452c-833f-c57af1294201/source.mp4' },
  { assetId: 'f136dd07-ccf7-4dea-a2d9-5324803901f6', storageKey: 'f136dd07-ccf7-4dea-a2d9-5324803901f6/source.mp4' },
  { assetId: 'cb09f522-5911-469b-b50d-6c7a690f9c20', storageKey: 'cb09f522-5911-469b-b50d-6c7a690f9c20/source.mp4' },
  { assetId: 'b2eb9cf1-a7be-422e-9cf4-db987b4daa42', storageKey: 'b2eb9cf1-a7be-422e-9cf4-db987b4daa42/source.mp4' },
  { assetId: '5526acfe-2ae4-4628-9d2e-b50ae54099cd', storageKey: '5526acfe-2ae4-4628-9d2e-b50ae54099cd/source.mp4' },
  { assetId: '36911375-2008-4f64-a5d7-5a2356d1238f', storageKey: '36911375-2008-4f64-a5d7-5a2356d1238f/source.mp4' },
  { assetId: 'c8e5888f-76a2-401b-bb9e-835df081a1e5', storageKey: 'c8e5888f-76a2-401b-bb9e-835df081a1e5/source.mp4' },
  { assetId: '90794d56-23df-4dee-9dbd-ebe3a91926a1', storageKey: '90794d56-23df-4dee-9dbd-ebe3a91926a1/source.mp4' },
  { assetId: 'd6d11ae5-e966-4851-836f-dbd5850dfc78', storageKey: 'd6d11ae5-e966-4851-836f-dbd5850dfc78/source.mp4' },
  { assetId: '35981655-7d6e-4635-bb42-1a56c56ff99d', storageKey: '35981655-7d6e-4635-bb42-1a56c56ff99d/source.mp4' },
  { assetId: 'e15a2391-ad1b-46d7-9cf3-066544d220ae', storageKey: 'e15a2391-ad1b-46d7-9cf3-066544d220ae/source.mp4' },
  { assetId: 'be55c647-bd8d-42ab-93d8-9f05750d1d16', storageKey: 'be55c647-bd8d-42ab-93d8-9f05750d1d16/source.mp4' },
  { assetId: 'bb2b3adf-c84a-42e5-9463-550a81e356b9', storageKey: 'bb2b3adf-c84a-42e5-9463-550a81e356b9/source.mp4' },
  { assetId: '9c23688c-63f2-455f-a426-4bce334cf401', storageKey: '9c23688c-63f2-455f-a426-4bce334cf401/source.mp4' },
  { assetId: 'd412531a-a377-4541-a946-efedc78c170d', storageKey: 'd412531a-a377-4541-a946-efedc78c170d/source.mp4' },
  { assetId: '30fbf6b2-6acb-4a7e-b01a-6efdd319ff4d', storageKey: '30fbf6b2-6acb-4a7e-b01a-6efdd319ff4d/source.mp4' },
  { assetId: '7525db57-3ac8-4b60-9e2e-bcc8aee9f1fb', storageKey: '7525db57-3ac8-4b60-9e2e-bcc8aee9f1fb/source.mp4' },
  { assetId: 'e96e1598-dfe3-42bb-8f8e-e2fa71dc819b', storageKey: 'e96e1598-dfe3-42bb-8f8e-e2fa71dc819b/source.mp4' },
  { assetId: '0bd926a1-ebbb-4f02-af92-9d9f932fce07', storageKey: '0bd926a1-ebbb-4f02-af92-9d9f932fce07/source.mp4' },
  { assetId: '50cdec11-93eb-4ac3-9f1c-b5143931977d', storageKey: '50cdec11-93eb-4ac3-9f1c-b5143931977d/source.mp4' },
  { assetId: '3579d268-00f7-4cd2-84ba-d3e09eef3d2c', storageKey: '3579d268-00f7-4cd2-84ba-d3e09eef3d2c/source.mp4' },
  { assetId: '76340680-1ca2-4227-920a-cc2e13d587ad', storageKey: '76340680-1ca2-4227-920a-cc2e13d587ad/source.mp4' },
  { assetId: '8b548c0c-d0e6-4442-b0a2-35c1a3c36262', storageKey: '8b548c0c-d0e6-4442-b0a2-35c1a3c36262/source.mp4' },
  { assetId: '0b05fedf-53db-47bf-b5c4-a13789b7960e', storageKey: '0b05fedf-53db-47bf-b5c4-a13789b7960e/source.mp4' },
  { assetId: 'c636db08-6c50-4db5-90a1-c938e21a69f0', storageKey: 'c636db08-6c50-4db5-90a1-c938e21a69f0/source.mp4' },
  { assetId: 'f7cb1a1b-7cf2-4ac0-9de0-d58b867ba80c', storageKey: 'f7cb1a1b-7cf2-4ac0-9de0-d58b867ba80c/source.mp4' },
  { assetId: '8a730a3e-91a0-4680-ad36-433f2e0af83b', storageKey: '8a730a3e-91a0-4680-ad36-433f2e0af83b/source.mp4' },
  { assetId: 'a2fa3482-7691-4c9f-8485-d2b727f6aba8', storageKey: 'a2fa3482-7691-4c9f-8485-d2b727f6aba8/source.mp4' },
  { assetId: '7d1cbf36-585a-4601-9034-fe69e8c1777d', storageKey: '7d1cbf36-585a-4601-9034-fe69e8c1777d/source.mp4' },
  { assetId: 'c4897f7d-7057-478c-b226-ec1624cb4d2b', storageKey: 'c4897f7d-7057-478c-b226-ec1624cb4d2b/source.mp4' },
  { assetId: 'c973aa9c-7d46-4d5a-80e4-47d0cb601c66', storageKey: 'c973aa9c-7d46-4d5a-80e4-47d0cb601c66/source.mp4' },
  { assetId: '6de07944-1f57-484e-82e9-dc7bfcc9a960', storageKey: '6de07944-1f57-484e-82e9-dc7bfcc9a960/source.mp4' },
  { assetId: '80095e53-544c-448e-842e-38222e666ada', storageKey: '80095e53-544c-448e-842e-38222e666ada/source.mp4' },
  { assetId: 'e0fcd6d5-2933-4310-80a0-5d0b82e0162c', storageKey: 'e0fcd6d5-2933-4310-80a0-5d0b82e0162c/source.mp4' },
  { assetId: 'e381badd-9518-4def-b0ea-2924b52e6aa0', storageKey: 'e381badd-9518-4def-b0ea-2924b52e6aa0/source.mp4' },
  { assetId: '99db415c-7b57-4eb1-9b22-836778484e57', storageKey: '99db415c-7b57-4eb1-9b22-836778484e57/source.mp4' },
  { assetId: '7739ff69-f116-4f69-b072-394a3a32ad3d', storageKey: '7739ff69-f116-4f69-b072-394a3a32ad3d/source.mp4' },
  { assetId: '9238cf55-300f-41f5-9d90-dee449219db1', storageKey: '9238cf55-300f-41f5-9d90-dee449219db1/source.mp4' },
  { assetId: '286828a7-90d4-4c92-8bff-2314d3002e15', storageKey: '286828a7-90d4-4c92-8bff-2314d3002e15/source.mp4' },
  { assetId: '5f379bd3-efa1-4a8c-a174-373ef59a49f2', storageKey: '5f379bd3-efa1-4a8c-a174-373ef59a49f2/source.mp4' },
  { assetId: '60e90c0c-acab-4a2c-9d04-17a4e2d4822a', storageKey: '60e90c0c-acab-4a2c-9d04-17a4e2d4822a/source.mp4' },
  { assetId: '45d28763-dc96-4604-87b9-a438e2720431', storageKey: '45d28763-dc96-4604-87b9-a438e2720431/source.mp4' },
  { assetId: 'c99ebda5-3e64-45c3-9bc1-8d788246a4c3', storageKey: 'c99ebda5-3e64-45c3-9bc1-8d788246a4c3/source.mp4' },
  { assetId: 'c929b15d-9fb0-4cc3-b8aa-e3b95db4a03d', storageKey: 'c929b15d-9fb0-4cc3-b8aa-e3b95db4a03d/source.mp4' },
  { assetId: 'f14d47d2-4ee9-42b8-b68b-a469f8ccdc93', storageKey: 'f14d47d2-4ee9-42b8-b68b-a469f8ccdc93/source.mp4' },
  { assetId: '29045dfa-c457-439e-ac95-ba2f2b421949', storageKey: '29045dfa-c457-439e-ac95-ba2f2b421949/source.mp4' },
  { assetId: '2938f31b-d854-42e8-9306-7801843812b0', storageKey: '2938f31b-d854-42e8-9306-7801843812b0/source.mp4' },
  { assetId: '29c7b533-c405-473c-8bf3-00e1645f273f', storageKey: '29c7b533-c405-473c-8bf3-00e1645f273f/source.mp4' },
  { assetId: '51ab4f95-21b5-4ed8-8f2a-39c555f51cfc', storageKey: '51ab4f95-21b5-4ed8-8f2a-39c555f51cfc/source.mp4' },
  { assetId: 'f74a0d3a-b527-4913-ac57-d32286507428', storageKey: 'f74a0d3a-b527-4913-ac57-d32286507428/source.mp4' },
  { assetId: '3561cd42-ddd3-47e0-92a9-5db2ba9bd972', storageKey: '3561cd42-ddd3-47e0-92a9-5db2ba9bd972/source.mp4' },
  { assetId: 'e45d6576-7f67-45e8-aa4d-c5ceba129f3a', storageKey: 'e45d6576-7f67-45e8-aa4d-c5ceba129f3a/source.mp4' },
  { assetId: '15695829-fa84-41df-ad98-0588556ca0e7', storageKey: '15695829-fa84-41df-ad98-0588556ca0e7/source.mp4' },
  { assetId: 'e0811aa3-59a8-41f3-8840-5dd241c36a71', storageKey: 'e0811aa3-59a8-41f3-8840-5dd241c36a71/source.mp4' },
  { assetId: '875b78b6-03ee-449f-96c8-2f5c1fdba806', storageKey: '875b78b6-03ee-449f-96c8-2f5c1fdba806/source.mp4' },
  { assetId: '673202ea-378e-48cf-a03b-519e70f69008', storageKey: '673202ea-378e-48cf-a03b-519e70f69008/source.mp4' },
  { assetId: 'e5b3a600-5935-4c3f-9166-47e283733531', storageKey: 'e5b3a600-5935-4c3f-9166-47e283733531/source.mp4' },
  { assetId: 'cef4fc39-2a72-4c65-8779-53169103d36b', storageKey: 'cef4fc39-2a72-4c65-8779-53169103d36b/source.mp4' },
  { assetId: '154747ee-118a-4e6b-a809-33c9004be54d', storageKey: '154747ee-118a-4e6b-a809-33c9004be54d/source.mp4' },
  { assetId: 'c06a50c1-e698-41d9-868b-4cb55cd6166e', storageKey: 'c06a50c1-e698-41d9-868b-4cb55cd6166e/source.mp4' },
  { assetId: '9b938ab5-7925-43ff-b160-9d07f3a31085', storageKey: '9b938ab5-7925-43ff-b160-9d07f3a31085/source.mp4' },
  { assetId: 'ff7b7056-ade8-4867-8672-73e7a50ddc28', storageKey: 'ff7b7056-ade8-4867-8672-73e7a50ddc28/source.mp4' },
  { assetId: 'f3c67d27-3779-4d05-a90b-f8bd0a3b219b', storageKey: 'f3c67d27-3779-4d05-a90b-f8bd0a3b219b/source.mp4' }
];

const BATCH_SIZE = 3;
const DELAY_BETWEEN_BATCHES_MS = 15_000;

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function chunk<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    chunks.push(items.slice(i, i + size));
  }
  return chunks;
}

async function main(): Promise<void> {
  const batches = chunk(STUCK_ASSETS, BATCH_SIZE);
  let succeeded = 0;
  let failed = 0;

  log.info('hls-backfill-start', { total: STUCK_ASSETS.length, batches: batches.length, batchSize: BATCH_SIZE });

  for (const [batchIndex, batch] of batches.entries()) {
    await waitForHlsCapacity(ORGANIZATION_ID);

    const results = await Promise.allSettled(
      batch.map(async (asset) => {
        await removeExistingHlsEncodeJob(asset.assetId);

        return enqueueHlsEncode({
          assetId: asset.assetId,
          storageKey: asset.storageKey,
          actorContext: { userId: null, organizationId: ORGANIZATION_ID }
        });
      })
    );

    for (const [index, result] of results.entries()) {
      const asset = batch[index];
      if (result.status === 'fulfilled') {
        succeeded += 1;
        log.info('hls-backfill-enqueued', { assetId: asset.assetId, jobId: result.value });
      } else {
        failed += 1;
        log.error('hls-backfill-failed', {
          assetId: asset.assetId,
          error: result.reason instanceof Error ? result.reason.message : String(result.reason)
        });
      }
    }

    if (batchIndex < batches.length - 1) {
      await sleep(DELAY_BETWEEN_BATCHES_MS);
    }
  }

  log.info('hls-backfill-done', { succeeded, failed, total: STUCK_ASSETS.length });

  await closeAllQueues();
  process.exit(failed > 0 ? 1 : 0);
}

void main();
