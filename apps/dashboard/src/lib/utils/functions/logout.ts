import { authClient } from '$lib/utils/services/auth/client';
import { capturePosthogEvent } from '$lib/utils/services/posthog';
import { clearSentryUser } from '$lib/utils/services/sentry';
import { clearUserJotUser } from '$lib/utils/services/userjot';
import { snackbar } from '$features/ui/snackbar/store';
import posthog from 'posthog-js';
import { resolve } from '$app/paths';

/**
 * Signs the user out, then replaces the current page with `destination` using a full page load.
 * Returns false, after showing an error, when sign-out fails.
 */
export async function logout(destination: string = resolve('/login', {})): Promise<boolean> {
  const isSignedOut = await signOut();

  if (!isSignedOut) {
    snackbar.error('logout.error');
    return false;
  }

  capturePosthogEvent('user_logged_out', undefined, { send_instantly: true });
  posthog.reset();
  clearSentryUser();
  clearUserJotUser();
  window.location.replace(destination);

  return true;
}

async function signOut(): Promise<boolean> {
  try {
    const { error } = await authClient.signOut();
    if (!error) return true;

    console.error('Error logging out:', error);
  } catch (error) {
    console.error('Error logging out:', error);
  }

  return false;
}
