export const ROUTE = {
  HOME: '/',
  DASHBOARD: '/dashboard',
  LMS_HOME: '/home',
  ONBOARDING: '/onboarding',
  COURSES: '/courses',
  LEARNING_PATHS: '/learning-paths',
  PAGES: '/pages',
  COURSE: '/course',
  LOGIN: '/login',
  SIGN_UP: '/signup',
  INVITE: '/invite',
  CLAIM: '/claim',
  PROFILE: '/profile',
  PEOPLE: '/people',
  DISCUSSIONS: '/discussions',
  ASK: '/ask',
  FORGOT: '/forgot',
  RESET: '/reset',
  LOGOUT: '/logout',
  AUTH_FAILED: '/auth-failed',
  VERIFY_EMAIL_ERROR: '/verify-email-error',
  VERIFY_CERTIFICATE: '/verify',
  PUBLIC_KB_PAGE: '/kb',
  OAUTH: '/oauth'
};

export const PUBLIC_ROUTES = [
  `^${ROUTE.HOME}$`,
  ROUTE.LOGIN,
  ROUTE.LOGOUT,
  ROUTE.SIGN_UP,
  `^${ROUTE.INVITE}/.*`,
  `^${ROUTE.CLAIM}/.*`,
  ROUTE.FORGOT,
  ROUTE.RESET,
  `^${ROUTE.PAGES}/.*`,
  `^${ROUTE.COURSE}/[^/]+(/enroll)?/?$`,
  `^${ROUTE.COURSE}/[^/]+/lesson/.*`,
  `^${ROUTE.COURSES}/?$`,
  `^${ROUTE.LEARNING_PATHS}/?$`,
  `^${ROUTE.LEARNING_PATHS}/[^/]+/?$`,
  `^${ROUTE.LEARNING_PATHS}/[^/]+/enroll/?$`,
  '/404',
  `^${ROUTE.VERIFY_EMAIL_ERROR}$`,
  `^${ROUTE.VERIFY_CERTIFICATE}/?$`,
  `^${ROUTE.PUBLIC_KB_PAGE}(/[^/]+)?/?$`,
  ROUTE.AUTH_FAILED,
  '^/csp-report$',
  '^/robots\\.txt$',
  '^/sitemap\\.xml$'
];

export const PUBLIC_API_ROUTES = ['/api/polar/webhook', '/api/polar/lock-in', '/api/lmz', '/api/verify'];

export const ROUTES_TO_HIDE_NAV = [
  `^${ROUTE.LOGIN}$`,
  `^${ROUTE.SIGN_UP}$`,
  ROUTE.LMS_HOME,
  `^${ROUTE.INVITE}/.*`,
  `^${ROUTE.CLAIM}/.*`,
  `^/course/.*/enroll$`,
  `^${ROUTE.FORGOT}$`,
  `^${ROUTE.RESET}$`,
  `^${ROUTE.ONBOARDING}$`,
  `^${ROUTE.VERIFY_EMAIL_ERROR}$`,
  `^${ROUTE.OAUTH}/.*`
];
