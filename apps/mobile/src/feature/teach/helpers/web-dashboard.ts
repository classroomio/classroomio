import { CLOUD_SERVER_URL } from '@/feature/server/constants/server';
import { readServerUrl } from '@/feature/server/helpers/server-url';

const CLOUD_DASHBOARD_URL = 'https://app.classroomio.com';

/** The web dashboard URL for `path` on ClassroomIO Cloud; null on a self-hosted server, whose dashboard host is unknown. */
export function webDashboardUrl(path: string) {
  if (readServerUrl() !== CLOUD_SERVER_URL) return null;

  return `${CLOUD_DASHBOARD_URL}${path}`;
}
