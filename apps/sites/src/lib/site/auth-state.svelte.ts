import type { SessionResponse, SiteAuthStatus } from './types';

const SESSION_PATH = '/proxy/api/auth/get-session';

/**
 * The viewer's session, read in the browser after hydration. Create one per component: the server never calls
 * `load`, so server-rendered markup always shows the loading state.
 */
export class SiteAuthState {
  status = $state<SiteAuthStatus>('loading');
  session = $state<SessionResponse>(null);

  async load() {
    try {
      const response = await fetch(SESSION_PATH, { credentials: 'include', headers: { accept: 'application/json' } });
      const body = response.ok ? ((await response.json()) as SessionResponse) : null;

      this.session = body;
      this.status = body?.user ? 'signed-in' : 'anonymous';
    } catch {
      this.status = 'anonymous';
    }
  }
}
