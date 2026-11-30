/** A website course build: `NOTHING_TO_BUILD` when the usefulness gate found too little to teach, before any model call. */
export const COURSE_BUILD_STATUSES = [
  'PENDING',
  'RUNNING',
  'COMPLETED',
  'NOTHING_TO_BUILD',
  'FAILED',
  'CANCELED'
] as const;
export type TCourseBuildStatus = (typeof COURSE_BUILD_STATUSES)[number];

export const COURSE_BUILD_STAGES = [
  'queued',
  'discover',
  'read',
  'understand',
  'plan',
  'write',
  'finish',
  'export',
  'done'
] as const;
export type TCourseBuildStage = (typeof COURSE_BUILD_STAGES)[number];

export const COURSE_BUILD_SOURCE_STATUSES = ['PENDING', 'READING', 'READ', 'FAILED'] as const;
export type TCourseBuildSourceStatus = (typeof COURSE_BUILD_SOURCE_STATUSES)[number];

export const COURSE_BUILD_COURSE_STATUSES = ['PLANNED', 'WRITING', 'CHECKING', 'EXPORTING', 'READY', 'FAILED'] as const;
export type TCourseBuildCourseStatus = (typeof COURSE_BUILD_COURSE_STATUSES)[number];

/**
 * Internal cap per build; no request is sent once a build has spent it. The largest build measured cost $1.55, and
 * keeping all four of its courses takes $2.07 of budget at the estimate's margin (`prd/course-builder/README.md`), so
 * $2.50 lets every measured site finish while a runaway build stops early.
 */
export const COURSE_BUILD_BUDGET_USD = 2.5;
export const COURSE_BUILD_MAX_PAGES_PER_SOURCE = 300;
export const COURSE_BUILD_PRODUCT_SITE_PAGES = 25;
/** The product-site page budget when discovery found no documentation, so the site's own pages are the material. */
export const COURSE_BUILD_PRODUCT_SITE_PAGES_WITHOUT_DOCS = 100;
export const COURSE_BUILD_COURSE_COUNT = 4;
/** Builds an organisation may start in a day through retries: its first build and three retries. */
export const COURSE_BUILD_STARTS_PER_DAY = 4;
/**
 * The lesson block types the course builder's writer may use, out of those the AI assistant authors. Each holds content
 * documentation states: `process` a procedure's numbered steps, `tabs` the parallel options a page sets side by side
 * (plans, roles, platforms). `flashcards` stays out: the writer never used it in the 30 Nov eval, and recall cards
 * repeat what the lesson says, which the writer may not do. `chart` stays out, as documentation rarely gives the
 * numbers a chart needs, and so does `multiple_choice`, as the course's checks and quizzes already test each section
 * with verified answer keys. Add a type only after an eval (`prd/course-builder/README.md` §10.3).
 */
export const COURSE_BUILDER_BLOCK_TYPES = ['process', 'tabs'] as const;
/** The longest the onboarding preparing screen waits on a build that is still reading and planning. */
export const COURSE_BUILD_PREPARING_MAX_MS = 10 * 60_000;

/**
 * What a built course was made from, shown to the person so they know how far to trust it: `documentation` (a help
 * centre or docs), `product` (the product site's own pages), `topic` (articles about the customer's field) or `outline`
 * (a draft outline made only from what the person typed, because nothing could be read).
 */
export const COURSE_BUILD_COURSE_BASES = ['documentation', 'product', 'topic', 'outline'] as const;
export type TCourseBuildCourseBasis = (typeof COURSE_BUILD_COURSE_BASES)[number];

/** Why a build fell back to an outline: nothing the site offers could be read, or the site refuses AI input. */
export const COURSE_BUILD_LAST_RESORT_REASONS = [
  'refuses-ai-input',
  'all-sources-blocked',
  'login-only',
  'no-sources',
  'empty'
] as const;
export type TCourseBuildLastResortReason = (typeof COURSE_BUILD_LAST_RESORT_REASONS)[number];
