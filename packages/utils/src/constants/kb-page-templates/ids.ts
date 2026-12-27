export const CLASSROOMIO_TEMPLATE_IDS = ['why_classroomio_kb'] as const;

export type ClassroomioTemplateId = (typeof CLASSROOMIO_TEMPLATE_IDS)[number];

/** The built-in template every organization gets as its first Knowledge Base page. */
export const KB_WELCOME_TEMPLATE_ID: ClassroomioTemplateId = 'why_classroomio_kb';

export const PRODUCT_DOCS_TEMPLATE_IDS = [
  'product_guide',
  'feature_overview',
  'getting_started',
  'release_notes',
  'product_faq',
  'troubleshooting_guide',
  'api_integration_guide'
] as const;

export type ProductDocsTemplateId = (typeof PRODUCT_DOCS_TEMPLATE_IDS)[number];

export const HELP_CENTER_TEMPLATE_IDS = [
  'help_article',
  'how_to_guide',
  'refund_policy',
  'contact_support',
  'help_center_collection'
] as const;

export type HelpCenterTemplateId = (typeof HELP_CENTER_TEMPLATE_IDS)[number];

export const TEAM_TEMPLATE_IDS = [
  'onboarding_handbook',
  'sop_process',
  'incident_runbook',
  'meeting_notes',
  'project_brief',
  'decision_record'
] as const;

export type TeamTemplateId = (typeof TEAM_TEMPLATE_IDS)[number];

export const TRAINING_TEMPLATE_IDS = [
  'cohort_bootcamp',
  'self_paced_video',
  'single_workshop',
  'semester_course',
  'certification_prep',
  'blank_course'
] as const;

export type TrainingTemplateId = (typeof TRAINING_TEMPLATE_IDS)[number];

export const KB_BUILT_IN_TEMPLATE_IDS = [
  ...CLASSROOMIO_TEMPLATE_IDS,
  ...PRODUCT_DOCS_TEMPLATE_IDS,
  ...HELP_CENTER_TEMPLATE_IDS,
  ...TEAM_TEMPLATE_IDS,
  ...TRAINING_TEMPLATE_IDS
] as const;

export type KbBuiltInTemplateId = (typeof KB_BUILT_IN_TEMPLATE_IDS)[number];
