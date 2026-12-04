import { AppError, ErrorCodes } from '@api/utils/errors';
import { syncProfileEmailVerificationFromAuthUser } from '@cio/db/queries/auth';

/**
 * Refuses the caller unless the database says their email is verified. Reads the profile (and the linked auth user and
 * OAuth/SSO accounts), never the session cookie, which can be stale. Throws EMAIL_NOT_VERIFIED (403).
 */
export async function assertEmailVerified(profileId: string): Promise<void> {
  const profile = await syncProfileEmailVerificationFromAuthUser(profileId);

  if (!profile?.isEmailVerified || !profile.email) {
    throw new AppError('Verify your email to continue', ErrorCodes.EMAIL_NOT_VERIFIED, 403);
  }
}
