export const SITE_PAGE_KIND_VALUES = [
  'HOME',
  'CUSTOM',
  'COURSE_TEMPLATE',
  'CATALOG',
  'NOT_FOUND',
  'POST_TEMPLATE'
] as const;
export type TSitePageKind = (typeof SITE_PAGE_KIND_VALUES)[number];

export const SITE_PAGE_STATUS_VALUES = ['DRAFT', 'PUBLISHED'] as const;
export type TSitePageStatus = (typeof SITE_PAGE_STATUS_VALUES)[number];

export const SITE_PAGE_ACCESS_VALUES = ['public', 'learners'] as const;
export type TSitePageAccess = (typeof SITE_PAGE_ACCESS_VALUES)[number];

export const SITE_POST_STATUS_VALUES = ['draft', 'published', 'scheduled'] as const;
export type TSitePostStatus = (typeof SITE_POST_STATUS_VALUES)[number];

export const SITE_POSTS_DEFAULT_HOME_PATH = 'blog';

export const SITE_SNAPSHOT_VERSION = 1;

export const SITE_SYSTEM_PAGE_KINDS = ['HOME', 'COURSE_TEMPLATE', 'CATALOG', 'NOT_FOUND', 'POST_TEMPLATE'] as const;

export const SITE_RESERVED_SLUGS: readonly string[] = [
  '.well-known',
  '404',
  '500-error.svg',
  '_app',
  '_site',
  'ai.svg',
  'api',
  'ask',
  'auth-failed',
  'claim',
  'classroomio-opengraph-image.png',
  'classroomio-opengraph-image_launch.png',
  'cohorts',
  'comment.svg',
  'course',
  'course-video.png',
  'courses',
  'csp-report',
  'dashboard',
  'delete-video.svg',
  'digital.png',
  'digital.svg',
  'discussions',
  'favicon.ico',
  'fonts',
  'forgot',
  'global.css',
  'hls',
  'home',
  'images',
  'ingest',
  'invite',
  'join-academy',
  'learning-paths',
  'js',
  'lms',
  'login',
  'logo-16.png',
  'logo-16.svg',
  'logo-192.png',
  'logo-192.svg',
  'logo-32.png',
  'logo-32.svg',
  'logo-512.png',
  'logo-512.svg',
  'logo.svg',
  'logout',
  'manifest.json',
  'mcp',
  'no-video.svg',
  'notfound.webp',
  'notfound2.gif',
  'oauth',
  'onboarding',
  'org',
  'organizations',
  'pages',
  'painting.png',
  'paths',
  'painting.svg',
  'people',
  'plain.png',
  'plyr.svg',
  'professional.png',
  'profile',
  'progress.svg',
  'proxy',
  'reset',
  'robots.txt',
  'signup',
  'site-embed',
  'site-preview',
  'sitemap.xml',
  'student-home',
  'telegram-svg.svg',
  'theme-init.js',
  'tictac.svg',
  'timer.svg',
  'unauthorized.svg',
  'upgrade.png',
  'upload-video.svg',
  'verify',
  'verify-email-error',
  'verify-email.svg',
  'video-upload-error.svg',
  'widget-preview',
  'widgets',
  'zohoverify'
];

const RESERVED_SLUG_SET = new Set(SITE_RESERVED_SLUGS);

/**
 * Whether the first path segment of `pathOrSlug` collides with a platform route, a hook prefix,
 * a tenant-router prefix or a static file. Only the first segment matters, so
 * `bootcamps/business-analysis` is free while `login/help` is not.
 */
export function isReservedSiteSlug(pathOrSlug: string): boolean {
  const firstSegment = pathOrSlug.replace(/^\/+/, '').split('/')[0]?.toLowerCase() ?? '';

  return firstSegment.startsWith('_') || RESERVED_SLUG_SET.has(firstSegment);
}
