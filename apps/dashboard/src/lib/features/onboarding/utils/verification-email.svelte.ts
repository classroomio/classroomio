import { snackbar } from '$features/ui/snackbar/store';
import { authClient } from '$lib/utils/services/auth/client';

const RESEND_WAIT_SEC = 120; // 2 minutes

function isAlreadyVerifiedError(error: unknown): boolean {
  if (!error || typeof error !== 'object') {
    return false;
  }

  const maybeError = error as { code?: string; message?: string };
  return maybeError.code === 'EMAIL_IS_ALREADY_VERIFIED' || maybeError.message === 'Email is already verified';
}

interface VerificationEmailOptions {
  getEmail: () => string | null | undefined;
  getCallbackURL: () => string;
  onAlreadyVerified: () => void | Promise<void>;
}

/** Sends the account's verification email and holds the resend countdown that follows a send. */
export class VerificationEmailSender {
  loading = $state(false);
  isSent = $state(false);
  countDown = $state(RESEND_WAIT_SEC);

  formattedCountdown = $derived.by(() => {
    const minutes = Math.floor(this.countDown / 60);
    const seconds = this.countDown % 60;
    return `${minutes}:${seconds.toString().padStart(2, '0')}`;
  });

  private interval: ReturnType<typeof setInterval> | undefined;
  private resetTimeout: ReturnType<typeof setTimeout> | undefined;

  constructor(private options: VerificationEmailOptions) {}

  async send() {
    const email = this.options.getEmail();
    if (!email) {
      snackbar.error('verify_email_modal.snackbar_error');
      return;
    }

    if (this.loading || this.isSent) return;

    this.loading = true;

    try {
      const result = await authClient.sendVerificationEmail({
        email,
        callbackURL: this.options.getCallbackURL()
      });

      if (result?.error && isAlreadyVerifiedError(result.error)) {
        await this.options.onAlreadyVerified();
        return;
      }

      this.isSent = true;
    } catch (error) {
      if (isAlreadyVerifiedError(error)) {
        await this.options.onAlreadyVerified();
        return;
      }

      snackbar.error('verify_email_modal.snackbar_error');
    } finally {
      this.loading = false;
    }

    if (!this.isSent) return;

    this.countDown = RESEND_WAIT_SEC;

    this.interval = setInterval(() => {
      this.countDown = this.countDown - 1;
    }, 1000);

    this.resetTimeout = setTimeout(() => {
      this.isSent = false;

      clearInterval(this.interval);
    }, RESEND_WAIT_SEC * 1000);
  }

  destroy() {
    clearInterval(this.interval);
    clearTimeout(this.resetTimeout);
  }
}
