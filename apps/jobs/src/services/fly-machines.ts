import { log } from '../utils/logger';
import { env } from '../config/env';

const FLY_API = 'https://api.machines.dev/v1';
/** A hung Fly API must not hold a dispatch slot, or the claim, indefinitely. */
const FLY_API_TIMEOUT_MS = 30_000;
/**
 * Root filesystem for the encode, in GB.
 *
 * The machine streams the source to local disk and writes the whole ladder
 * beside it before uploading, so it needs room for both at once: a 2GiB source
 * ceiling plus its renditions. Fly's default rootfs is sized from the image and
 * is far smaller than that, and running out mid-encode fails after the work is
 * already paid for.
 */
const ROOT_FS_SIZE_GB = 16;

export interface EncoderJobEnvironment {
  CIO_ASSET_ID: string;
  CIO_JOB_TOKEN: string;
  CIO_JOB_ATTEMPT: string;
  CIO_SOURCE_URL: string;
  CIO_API_URL: string;
}

/**
 * A machine created through the Machines API inherits nothing from `fly.toml`,
 * so anything the encoder reads from the environment has to be sent here.
 */
function buildMachineEnv(jobEnv: EncoderJobEnvironment): Record<string, string> {
  const maxSourceBytes = env.FLY_ENCODER_MAX_SOURCE_BYTES;

  return maxSourceBytes ? { ...jobEnv, CIO_MAX_SOURCE_BYTES: maxSourceBytes } : { ...jobEnv };
}

/**
 * Image the per-job machine boots. CI republishes this tag on every change to
 * apps/encoder, so shipping the encoder is a merge to main and nothing
 * downstream is reconfigured.
 */
function encoderImage(): string {
  return `registry.fly.io/${env.FLY_APP_NAME}:latest`;
}

export function isFlyEncoderConfigured(): boolean {
  return Boolean(env.FLY_API_TOKEN && env.FLY_APP_NAME && env.ENCODER_CALLBACK_API_URL);
}

interface FlyMachineSummary {
  id: string;
  name?: string;
  state?: string;
  config?: { env?: Record<string, string> };
}

const RUNNING_MACHINE_STATES = new Set(['created', 'starting', 'started']);

function flyHeaders(): Record<string, string> {
  return { Authorization: `Bearer ${env.FLY_API_TOKEN}` };
}

/**
 * Look up an existing machine by its deterministic name, with the state and
 * environment needed to tell whether it belongs to the request being made.
 */
async function findMachineByName(name: string): Promise<FlyMachineSummary | null> {
  const response = await fetch(`${FLY_API}/apps/${env.FLY_APP_NAME}/machines`, {
    signal: AbortSignal.timeout(FLY_API_TIMEOUT_MS),
    headers: flyHeaders()
  });

  if (!response.ok) {
    return null;
  }

  const machines = (await response.json().catch(() => null)) as FlyMachineSummary[] | null;

  return machines?.find((machine) => machine.name === name) ?? null;
}

/** Destroys a machine and waits until its name is free to be reused. */
async function destroyMachine(machineId: string): Promise<void> {
  const machineUrl = `${FLY_API}/apps/${env.FLY_APP_NAME}/machines/${machineId}`;
  const response = await fetch(`${machineUrl}?force=true`, {
    method: 'DELETE',
    signal: AbortSignal.timeout(FLY_API_TIMEOUT_MS),
    headers: flyHeaders()
  });

  if (!response.ok && response.status !== 404) {
    throw new Error(`Fly machine destroy failed (${response.status})`);
  }

  await fetch(`${machineUrl}/wait?state=destroyed&timeout=30`, {
    signal: AbortSignal.timeout(FLY_API_TIMEOUT_MS),
    headers: flyHeaders()
  }).catch(() => undefined);
}

function createMachine(machineName: string, jobEnv: EncoderJobEnvironment): Promise<Response> {
  return fetch(`${FLY_API}/apps/${env.FLY_APP_NAME}/machines`, {
    method: 'POST',
    signal: AbortSignal.timeout(FLY_API_TIMEOUT_MS),
    headers: { ...flyHeaders(), 'content-type': 'application/json' },
    body: JSON.stringify({
      name: machineName,
      region: env.FLY_ENCODER_REGION || undefined,
      config: {
        image: encoderImage(),
        rootfs: { size_gb: ROOT_FS_SIZE_GB },
        env: buildMachineEnv(jobEnv),
        auto_destroy: true,
        restart: { policy: 'no' },
        guest: {
          cpu_kind: 'performance',
          cpus: Number.parseInt(env.FLY_ENCODER_MACHINE_CPUS ?? '2', 10) || 2,
          memory_mb: Number.parseInt(env.FLY_ENCODER_MACHINE_MEMORY_MB ?? '4096', 10) || 4096
        }
      }
    })
  });
}

/**
 * Start one machine per encode and let it exit when finished.
 *
 * A machine per job rather than a long-lived worker, because an encode is a
 * discrete unit of work that can run for hours: a crashed job takes its machine
 * with it, a finished job stops costing money immediately, and nothing is
 * pooled across tenants. `restart.policy = no` means a job that dies is retried
 * by the queue, which knows how many attempts are left, rather than silently by
 * Fly.
 */
export async function startEncoderMachine(jobEnv: EncoderJobEnvironment): Promise<string> {
  if (!isFlyEncoderConfigured()) {
    throw new Error('Fly encoder is not configured');
  }

  const machineName = `encode-${jobEnv.CIO_ASSET_ID}`.slice(0, 63);

  let response = await createMachine(machineName, jobEnv);
  let body = (await response.json().catch(() => null)) as { id?: string; error?: string } | null;

  if (response.status === 409) {
    const existing = await findMachineByName(machineName);

    if (existing) {
      const isRunning = RUNNING_MACHINE_STATES.has(existing.state ?? '');
      const holdsThisRequest = existing.config?.env?.CIO_JOB_TOKEN === jobEnv.CIO_JOB_TOKEN;

      const existingAttempt = Number(existing.config?.env?.CIO_JOB_ATTEMPT);
      const isSuperseded = isRunning && existingAttempt > Number(jobEnv.CIO_JOB_ATTEMPT);

      if (isRunning && (holdsThisRequest || isSuperseded)) {
        log.info('encoder-machine-already-exists', { machineId: existing.id, assetId: jobEnv.CIO_ASSET_ID });

        return existing.id;
      }

      log.warn('encoder-machine-replacing-stale', {
        machineId: existing.id,
        state: existing.state,
        assetId: jobEnv.CIO_ASSET_ID
      });
      await destroyMachine(existing.id);

      response = await createMachine(machineName, jobEnv);
      body = (await response.json().catch(() => null)) as { id?: string; error?: string } | null;
    }
  }

  if (!response.ok || !body?.id) {
    throw new Error(`Fly machine create failed (${response.status}): ${body?.error ?? 'no machine id returned'}`);
  }

  log.info('encoder-machine-started', { machineId: body.id, assetId: jobEnv.CIO_ASSET_ID });

  return body.id;
}
