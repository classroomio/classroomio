import { ErrorCodes } from '@cio/utils/constants';
import {
  canBuyExtraStorage,
  getLimitReachedAction,
  isPlanLimitResource,
  type LimitReachedAction,
  type PlanLimitResource
} from '@cio/utils/plans';
import type { NormalizedApiError } from '$lib/utils/services/api/errors';
import { openLimitReachedPrompt } from '$lib/utils/store/limit-reached';

export const ENTERPRISE_SALES_LINK = 'https://cal.com/classroomio/enterprise';

export const LIMIT_REACHED_ERROR_CODES: string[] = [
  ErrorCodes.UPGRADE_REQUIRED,
  ErrorCodes.STORAGE_LIMIT_REACHED,
  ErrorCodes.ORGANIZATION_LIMIT_REACHED
];

export type LimitReachedErrorShape = Pick<NormalizedApiError, 'code' | 'field'>;

export function isLimitReachedError(error: LimitReachedErrorShape): boolean {
  return Boolean(error.code && LIMIT_REACHED_ERROR_CODES.includes(error.code));
}

/**
 * The limit a limit-reached error is about: the error's `field` when it names a plan limit, otherwise the limit its
 * code implies. Null for an `UPGRADE_REQUIRED` that gates a feature rather than a counted resource.
 */
export function getLimitReachedResource(error: LimitReachedErrorShape): PlanLimitResource | null {
  if (error.field && isPlanLimitResource(error.field)) return error.field;
  if (error.code === ErrorCodes.STORAGE_LIMIT_REACHED) return 'storageBytes';
  if (error.code === ErrorCodes.ORGANIZATION_LIMIT_REACHED) return 'academies';

  return null;
}

/** What the prompt offers for a limit on the org's current plan; a feature gate offers the upgrade path. */
export function getLimitPromptAction(
  resource: PlanLimitResource | null,
  planName: string | null | undefined
): LimitReachedAction {
  return getLimitReachedAction(resource ?? 'students', planName);
}

/** Whether the prompt also offers the extra-storage add-on: only for the storage limit on a plan that sells it. */
export function canOfferExtraStorage(resource: PlanLimitResource | null, planName: string | null | undefined): boolean {
  return resource === 'storageBytes' && canBuyExtraStorage(planName);
}

/**
 * Opens the shared limit-reached prompt for a limit-reached API error.
 * @returns true when the error was one and the prompt is showing, so the caller skips its own message.
 */
export function showLimitReachedPromptForError(error: LimitReachedErrorShape): boolean {
  if (!isLimitReachedError(error)) return false;

  openLimitReachedPrompt(getLimitReachedResource(error));

  return true;
}
