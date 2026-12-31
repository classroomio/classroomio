import { ErrorCodes } from '@cio/utils/constants';
import {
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

export function isTemplateLimitError(error: LimitReachedErrorShape): boolean {
  return error.code === ErrorCodes.UPGRADE_REQUIRED && error.field === 'templates';
}

export type LimitPromptBlockedReason = 'admin_only' | 'addon_unavailable';

/** Why the prompt cannot offer its action: the viewer is not an admin, or the add-on it sells is not configured. */
export function getLimitPromptBlockedReason({
  action,
  isAdmin,
  isExtraOrganizationAddonConfigured
}: {
  action: LimitReachedAction;
  isAdmin: boolean;
  isExtraOrganizationAddonConfigured: boolean;
}): LimitPromptBlockedReason | null {
  if (action !== 'contact_sales' && !isAdmin) return 'admin_only';
  if (action === 'buy_extra_organization' && !isExtraOrganizationAddonConfigured) return 'addon_unavailable';

  return null;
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
