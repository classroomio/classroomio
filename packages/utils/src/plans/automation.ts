import { ORG_ANALYTICS_TOOLS } from '../constants/analytics-pages';
import { getPlanEntitlements, PLAN_ENTITLEMENTS, type PlanApiEntitlements } from './entitlements';

export const AUTOMATION_TYPE = {
  MCP: 'mcp',
  API: 'api',
  ZAPIER: 'zapier'
} as const;

export const AUTOMATION_USAGE_CATEGORY = {
  READ: 'read',
  WRITE: 'write',
  PUBLISH: 'publish'
} as const;

export const MCP_TOOL_CREDIT_COST = {
  list_org_courses: 0,
  list_related_courses: 0,
  create_course: 1,
  publish_course: 1,
  unpublish_course: 1,
  set_course_private: 1,
  get_course_structure: 0,
  get_course_settings: 0,
  update_course_settings: 1,
  list_course_exercises: 0,
  get_course_exercise: 0,
  reorder_course_content: 1,
  clone_course: 1,
  set_featured_courses: 1,
  set_featured_learning_paths: 1,
  set_landing_page_hero_video: 1,
  set_landing_page_help_site_link: 1,
  update_course_landing_page: 1,
  tag_courses: 1,
  create_course_exercise: 1,
  update_course_exercise: 1,
  list_org_learning_paths: 0,
  get_learning_path: 0,
  create_learning_path: 1,
  update_learning_path: 1,
  update_learning_path_landing_page: 1,
  delete_learning_path: 1,
  list_learning_path_available_courses: 0,
  add_learning_path_courses: 1,
  reorder_learning_path_courses: 1,
  remove_learning_path_course: 1,
  list_learning_path_members: 0,
  get_learning_path_member: 0,
  add_learning_path_members: 1,
  get_learning_path_bulk_enrollment_status: 0,
  update_learning_path_member_role: 1,
  remove_learning_path_member: 1,
  get_learning_path_invite_link: 0,
  create_learning_path_invite_link: 1,
  set_learning_path_invite_link_revoked: 1,
  get_learning_path_analytics: 0,
  list_learning_path_certificates: 0,
  download_learning_path_certificate: 0,
  create_course_exercise_from_template: 1,
  delete_course_exercise: 1,
  add_exercise_question: 1,
  update_exercise_question: 1,
  delete_exercise_question: 1,
  add_exercise_section: 1,
  update_exercise_section: 1,
  delete_exercise_section: 1,
  notify_course_exercise: 1,
  get_course_exercise_notify_status: 0,
  list_exercise_templates: 0,
  get_exercise_template: 0,
  list_course_templates: 0,
  get_course_template: 0,
  create_course_from_template: 1,
  save_course_as_template: 1,
  set_course_template_sharing: 1,
  push_course_template_updates: 1,
  list_org_cohorts: 0,
  get_cohort: 0,
  list_cohort_members: 0,
  list_cohort_courses: 0,
  create_cohort: 1,
  update_cohort: 1,
  delete_cohort: 1,
  add_cohort_members: 1,
  update_cohort_member: 1,
  delete_cohort_member: 1,
  add_cohort_course: 1,
  remove_cohort_course: 1,
  list_cohort_newsfeed: 0,
  create_cohort_newsfeed_post: 1,
  update_cohort_newsfeed_post: 1,
  update_cohort_newsfeed_reaction: 1,
  delete_cohort_newsfeed_post: 1,
  list_cohort_newsfeed_comments: 0,
  create_cohort_newsfeed_comment: 1,
  delete_cohort_newsfeed_comment: 1,
  list_cohort_goals: 0,
  create_cohort_goal: 1,
  get_cohort_goal: 0,
  update_cohort_goal: 1,
  archive_cohort_goal: 1,
  delete_cohort_goal: 1,
  evaluate_cohort_goal: 1,
  evaluate_all_cohort_goals: 1,
  get_org_goals_overview: 0,
  list_my_enrolled_cohorts: 0,
  list_my_cohort_goals: 0,
  list_my_enrollments: 0,
  invite_students_to_cohort: 1,
  revoke_cohort_invite: 1,
  assign_students_to_cohort: 1,
  get_cohort_invite_link: 0,
  create_cohort_invite_link: 1,
  set_cohort_invite_link_revoked: 1,
  list_course_members: 0,
  get_course_member: 0,
  get_course_member_analytics: 0,
  list_course_invites: 0,
  add_course_member: 1,
  enroll_course_student: 1,
  update_course_member: 1,
  delete_course_member: 1,
  reset_course_member_progress: 1,
  create_course_invite: 1,
  revoke_course_invite: 1,
  get_course_certificate: 0,
  list_course_certificates: 0,
  list_course_certificate_requests: 0,
  download_course_certificate: 0,
  update_course_certificate: 1,
  verify_certificate: 0,
  get_course_certificate_details: 0,
  revoke_course_certificate: 1,
  reinstate_course_certificate: 1,
  update_certificate_metadata: 1,
  list_course_sections: 0,
  create_course_section: 1,
  update_course_section: 1,
  delete_course_section: 1,
  list_course_lessons: 0,
  get_course_lesson: 0,
  delete_course_lesson: 1,
  notify_course_lesson_session_update: 1,
  list_course_lesson_translations: 0,
  set_course_lesson_translation: 1,
  list_course_lesson_history: 0,
  list_course_lesson_comments: 0,
  create_course_lesson_comment: 1,
  update_course_lesson_comment: 1,
  delete_course_lesson_comment: 1,
  list_lesson_blocks: 0,
  get_lesson_html_page: 0,
  add_lesson_block: 1,
  list_assets: 0,
  get_asset: 0,
  update_asset: 1,
  delete_asset: 1,
  create_image_upload: 1,
  create_document_upload: 1,
  complete_video_upload: 0,
  get_asset_thumbnails: 0,
  regenerate_asset_thumbnails: 1,
  transcribe_video: 1,
  get_transcription_settings: 0,
  get_transcription_history: 0,
  update_transcription_settings: 1,
  set_asset_thumbnail: 1,
  attach_lesson_block: 1,
  update_lesson_block: 1,
  set_lesson_block_content: 1,
  update_lesson_block_placement: 1,
  move_lesson_block: 1,
  remove_lesson_block: 1,
  duplicate_lesson_block: 1,
  set_course_content_released: 1,
  delete_course_content: 1,
  list_course_submissions: 0,
  get_course_submission: 0,
  grade_course_submission: 1,
  update_course_submission: 1,
  delete_course_submission: 1,
  get_course_marks: 0,
  [ORG_ANALYTICS_TOOLS.snapshot]: 0,
  [ORG_ANALYTICS_TOOLS.students]: 0,
  [ORG_ANALYTICS_TOOLS.catalog]: 0,
  [ORG_ANALYTICS_TOOLS.query]: 0,
  get_course_analytics: 0,
  list_course_analytics_students: 0,
  get_cohort_analytics: 0,
  list_cohort_analytics_students: 0,
  get_marketing_analytics: 0,
  get_course_marketing_analytics: 0,
  get_compliance_analytics: 0,
  list_compliance_students: 0,
  get_org_overview: 0,
  get_student_analytics: 0,
  remind_overdue_cohort_goals: 1,
  list_audience_members: 0,
  get_audience_member: 0,
  add_audience_member: 1,
  assign_audience_courses: 1,
  update_audience_member: 1,
  remove_audience_member: 1,
  set_audience_status: 1,
  list_webhook_deliveries: 0,
  get_webhook_delivery: 0,
  redeliver_webhook_delivery: 1,
  list_team_members: 0,
  get_team_member: 0,
  update_team_member: 1,
  invite_team_members: 1,
  remove_team_member: 1,
  get_team_invite_link: 0,
  set_team_invite_link: 1,
  list_email_templates: 0,
  get_email_template: 0,
  update_email_template: 1,
  reset_email_template: 1,
  send_test_email_template: 1,
  get_organization: 0,
  update_organization: 1,
  list_tags: 0,
  create_tag: 1,
  update_tag: 1,
  create_tag_group: 1,
  update_tag_group: 1,
  set_course_tags: 1,
  list_academies: 0,
  create_academy: 1,
  delete_academy: 1,
  get_domain: 0,
  update_domain: 1,
  connect_custom_domain: 1,
  refresh_custom_domain: 1,
  remove_custom_domain: 1,
  get_organization_customization: 0,
  update_organization_customization: 1,
  get_email_notifications: 0,
  update_email_notifications: 1,
  get_course_activity: 0,
  list_course_activity_results: 0,
  export_course_activity_results: 0,
  get_course_activity_student_results: 0,
  list_scorm_packages: 0,
  get_scorm_package: 0,
  get_scorm_package_download_url: 0,
  create_course_activity: 1,
  update_course_activity: 1,
  update_course_activity_settings: 1,
  attach_course_activity_package: 1,
  detach_course_activity_package: 1,
  delete_course_activity: 1,
  reset_course_activity_student: 1,
  convert_course_to_standard: 1,
  create_scorm_package_upload: 1,
  create_courses_from_scorm_packages: 1,
  create_scorm_package_version: 1,
  process_scorm_package_version: 1,
  set_scorm_package_current_version: 1,
  list_kb_spaces: 0,
  get_kb_space: 0,
  create_kb_space: 1,
  update_kb_space: 1,
  reorder_kb_spaces: 1,
  list_kb_pages: 0,
  get_kb_page: 0,
  create_kb_page: 1,
  update_kb_page: 1,
  delete_kb_page: 1,
  restore_kb_page: 1,
  publish_kb_page: 1,
  unpublish_kb_page: 1,
  verify_kb_page: 1,
  remove_kb_page_verification: 1,
  set_kb_page_owner: 1,
  search_knowledge: 0,
  get_kb_site_settings: 0,
  update_kb_site_settings: 1,
  detach_kb_page: 1,
  list_kb_sources: 0,
  get_kb_source: 0,
  sync_kb_source: 1,
  disconnect_kb_source: 1,
  list_kb_page_lessons: 0,
  ask_knowledge: 1,
  create_lesson_from_kb_page: 1,
  confirm_kb_page_lessons: 1,
  list_lesson_kb_citations: 0,
  cite_kb_page_in_lesson: 1,
  update_lesson_kb_citation: 1,
  uncite_kb_page_in_lesson: 1,
  mark_lesson_kb_citation_reviewed: 1
} as const;

export type TMcpToolName = keyof typeof MCP_TOOL_CREDIT_COST;
export type TAutomationUsageCategory = (typeof AUTOMATION_USAGE_CATEGORY)[keyof typeof AUTOMATION_USAGE_CATEGORY];

export type McpAutomationLimits = Pick<PlanApiEntitlements, 'maxActiveKeys' | 'rateLimits'>;

export const MCP_AUTOMATION_LIMITS_BY_PLAN: Record<string, McpAutomationLimits> = Object.fromEntries(
  Object.keys(PLAN_ENTITLEMENTS).map((planName) => [planName, toMcpAutomationLimits(planName)])
);

function toMcpAutomationLimits(planName: string | null | undefined): McpAutomationLimits {
  const { api } = getPlanEntitlements(planName);

  return { maxActiveKeys: api.maxActiveKeys, rateLimits: api.rateLimits };
}

export function getMcpAutomationCategory(toolName: TMcpToolName): TAutomationUsageCategory {
  if (
    toolName === 'get_course_structure' ||
    toolName === 'get_course_settings' ||
    toolName === 'list_org_courses' ||
    toolName === 'list_related_courses' ||
    toolName === 'list_course_exercises' ||
    toolName === 'get_course_exercise' ||
    toolName === 'list_org_cohorts' ||
    toolName === 'get_cohort' ||
    toolName === 'list_cohort_members' ||
    toolName === 'list_cohort_courses' ||
    toolName === 'list_cohort_newsfeed' ||
    toolName === 'list_cohort_newsfeed_comments' ||
    toolName === 'list_cohort_goals' ||
    toolName === 'get_cohort_goal' ||
    toolName === 'get_org_goals_overview' ||
    toolName === 'list_my_enrolled_cohorts' ||
    toolName === 'list_my_cohort_goals' ||
    toolName === 'list_my_enrollments' ||
    toolName === 'get_cohort_invite_link' ||
    toolName === 'list_course_members' ||
    toolName === 'get_course_member' ||
    toolName === 'get_course_member_analytics' ||
    toolName === 'list_course_invites' ||
    toolName === 'get_course_certificate' ||
    toolName === 'list_course_certificates' ||
    toolName === 'list_course_certificate_requests' ||
    toolName === 'download_course_certificate' ||
    toolName === 'verify_certificate' ||
    toolName === 'get_course_certificate_details' ||
    toolName === 'list_course_sections' ||
    toolName === 'get_course_activity' ||
    toolName === 'list_course_activity_results' ||
    toolName === 'export_course_activity_results' ||
    toolName === 'get_course_activity_student_results' ||
    toolName === 'list_scorm_packages' ||
    toolName === 'get_scorm_package' ||
    toolName === 'get_scorm_package_download_url' ||
    toolName === 'list_course_lessons' ||
    toolName === 'get_course_lesson' ||
    toolName === 'list_course_lesson_translations' ||
    toolName === 'list_course_lesson_history' ||
    toolName === 'list_course_lesson_comments' ||
    toolName === 'list_lesson_blocks' ||
    toolName === 'get_lesson_html_page' ||
    toolName === 'list_assets' ||
    toolName === 'get_asset' ||
    toolName === 'get_asset_thumbnails' ||
    toolName === 'get_course_exercise_notify_status' ||
    toolName === 'list_exercise_templates' ||
    toolName === 'get_exercise_template' ||
    toolName === 'list_course_templates' ||
    toolName === 'get_course_template' ||
    toolName === 'list_course_submissions' ||
    toolName === 'get_course_submission' ||
    toolName === 'get_course_marks' ||
    toolName === ORG_ANALYTICS_TOOLS.snapshot ||
    toolName === ORG_ANALYTICS_TOOLS.students ||
    toolName === ORG_ANALYTICS_TOOLS.catalog ||
    toolName === ORG_ANALYTICS_TOOLS.query ||
    toolName === 'get_course_analytics' ||
    toolName === 'list_course_analytics_students' ||
    toolName === 'get_cohort_analytics' ||
    toolName === 'list_cohort_analytics_students' ||
    toolName === 'get_marketing_analytics' ||
    toolName === 'get_course_marketing_analytics' ||
    toolName === 'get_compliance_analytics' ||
    toolName === 'list_compliance_students' ||
    toolName === 'get_org_overview' ||
    toolName === 'get_student_analytics' ||
    toolName === 'list_audience_members' ||
    toolName === 'get_audience_member' ||
    toolName === 'list_webhook_deliveries' ||
    toolName === 'get_webhook_delivery' ||
    toolName === 'list_team_members' ||
    toolName === 'get_team_member' ||
    toolName === 'get_team_invite_link' ||
    toolName === 'list_email_templates' ||
    toolName === 'get_email_template' ||
    toolName === 'get_organization' ||
    toolName === 'list_tags' ||
    toolName === 'list_academies' ||
    toolName === 'get_domain' ||
    toolName === 'get_organization_customization' ||
    toolName === 'get_email_notifications' ||
    toolName === 'get_transcription_settings' ||
    toolName === 'get_transcription_history' ||
    toolName === 'list_org_learning_paths' ||
    toolName === 'get_learning_path' ||
    toolName === 'list_learning_path_available_courses' ||
    toolName === 'list_learning_path_members' ||
    toolName === 'get_learning_path_member' ||
    toolName === 'get_learning_path_bulk_enrollment_status' ||
    toolName === 'get_learning_path_invite_link' ||
    toolName === 'get_learning_path_analytics' ||
    toolName === 'list_learning_path_certificates' ||
    toolName === 'download_learning_path_certificate' ||
    toolName === 'list_kb_spaces' ||
    toolName === 'get_kb_space' ||
    toolName === 'list_kb_pages' ||
    toolName === 'get_kb_page' ||
    toolName === 'search_knowledge' ||
    toolName === 'get_kb_site_settings' ||
    toolName === 'list_kb_sources' ||
    toolName === 'get_kb_source' ||
    toolName === 'list_kb_page_lessons' ||
    toolName === 'list_lesson_kb_citations'
  ) {
    return AUTOMATION_USAGE_CATEGORY.READ;
  }

  return AUTOMATION_USAGE_CATEGORY.WRITE;
}

export function getMcpAutomationLimits(planName: string | null | undefined): McpAutomationLimits {
  return toMcpAutomationLimits(planName);
}
