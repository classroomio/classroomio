// Database types generated from schema using Drizzle's built-in type inference
// This file contains all TypeScript types for the database
// Naming convention: T prefix for types

import * as schema from './schema';

export type TCourseFormat = (typeof schema.courseFormat.enumValues)[number];
export type TActivityKind = (typeof schema.activityKind.enumValues)[number];
export type TContentPackageStatus = (typeof schema.contentPackageStatus.enumValues)[number];
export type TContentPackageFormat = (typeof schema.contentPackageFormat.enumValues)[number];
export type TContentPackageUnitType = (typeof schema.contentPackageUnitType.enumValues)[number];
export type TScormCompletionRule = (typeof schema.scormCompletionRule.enumValues)[number];
export type TScormCompletionModules = (typeof schema.scormCompletionModules.enumValues)[number];
export type TScormModuleOrder = (typeof schema.scormModuleOrder.enumValues)[number];
export type TScormAttemptCloseReason = (typeof schema.scormAttemptCloseReason.enumValues)[number];
export type TScormScoAttemptStatus = (typeof schema.scormScoAttemptStatus.enumValues)[number];
export type TScormSessionEventKind = (typeof schema.scormSessionEventKind.enumValues)[number];

export type TUser = typeof schema.user.$inferSelect;
export type TNewUser = typeof schema.user.$inferInsert;

export type TSession = typeof schema.session.$inferSelect;
export type TNewSession = typeof schema.session.$inferInsert;

export type TAccount = typeof schema.account.$inferSelect;
export type TNewAccount = typeof schema.account.$inferInsert;

export type TVerification = typeof schema.verification.$inferSelect;
export type TNewVerification = typeof schema.verification.$inferInsert;

export type TAnalyticsLoginEvents = typeof schema.analyticsLoginEvents.$inferSelect;
export type TNewAnalyticsLoginEvents = typeof schema.analyticsLoginEvents.$inferInsert;

export type TCourseSection = typeof schema.courseSection.$inferSelect;
export type TNewCourseSection = typeof schema.courseSection.$inferInsert;

export type TGroup = typeof schema.group.$inferSelect;
export type TNewGroup = typeof schema.group.$inferInsert;

export type TGroupAttendance = typeof schema.groupAttendance.$inferSelect;
export type TNewGroupAttendance = typeof schema.groupAttendance.$inferInsert;

export type TCurrency = typeof schema.currency.$inferSelect;
export type TNewCurrency = typeof schema.currency.$inferInsert;

export type TProfile = typeof schema.profile.$inferSelect;
export type TNewProfile = typeof schema.profile.$inferInsert;

export type TOption = typeof schema.option.$inferSelect;
export type TNewOption = typeof schema.option.$inferInsert;

export type TQuizPlay = typeof schema.quizPlay.$inferSelect;
export type TNewQuizPlay = typeof schema.quizPlay.$inferInsert;

export type TOrganizationContacts = typeof schema.organizationContacts.$inferSelect;
export type TNewOrganizationContacts = typeof schema.organizationContacts.$inferInsert;

export type TLessonComment = typeof schema.lessonComment.$inferSelect;
export type TNewLessonComment = typeof schema.lessonComment.$inferInsert;

export type TQuiz = typeof schema.quiz.$inferSelect;
export type TNewQuiz = typeof schema.quiz.$inferInsert;

export type TSubmission = typeof schema.submission.$inferSelect;
export type TNewSubmission = typeof schema.submission.$inferInsert;

export type TSubmissionstatus = typeof schema.submissionstatus.$inferSelect;
export type TNewSubmissionstatus = typeof schema.submissionstatus.$inferInsert;

export type TCourse = typeof schema.course.$inferSelect;
export type TNewCourse = typeof schema.course.$inferInsert;
export type TTemplateHighlight = typeof schema.templateHighlight.$inferSelect;
export type TNewTemplateHighlight = typeof schema.templateHighlight.$inferInsert;
export type TCourseTemplateSettingSync = typeof schema.courseTemplateSettingSync.$inferSelect;
export type TNewCourseTemplateSettingSync = typeof schema.courseTemplateSettingSync.$inferInsert;
export type TCourseCompletionRecord = typeof schema.courseCompletionRecord.$inferSelect;
export type TNewCourseCompletionRecord = typeof schema.courseCompletionRecord.$inferInsert;
export type TCourseCompletionNotificationEvent = typeof schema.courseCompletionNotificationEvent.$inferSelect;
export type TNewCourseCompletionNotificationEvent = typeof schema.courseCompletionNotificationEvent.$inferInsert;
export type TCourseCertificateIssue = typeof schema.courseCertificateIssue.$inferSelect;
export type TNewCourseCertificateIssue = typeof schema.courseCertificateIssue.$inferInsert;
export type TCourseCertificateIssueEvent = typeof schema.courseCertificateIssueEvent.$inferSelect;
export type TNewCourseCertificateIssueEvent = typeof schema.courseCertificateIssueEvent.$inferInsert;
export type TCourseCertificateRequest = typeof schema.courseCertificateRequest.$inferSelect;

export type TVideoTranscripts = typeof schema.videoTranscripts.$inferSelect;
export type TNewVideoTranscripts = typeof schema.videoTranscripts.$inferInsert;

export type TOrganizationEmaillist = typeof schema.organizationEmaillist.$inferSelect;
export type TNewOrganizationEmaillist = typeof schema.organizationEmaillist.$inferInsert;

export type TLesson = typeof schema.lesson.$inferSelect;
export type TNewLesson = typeof schema.lesson.$inferInsert;

export type TAsset = typeof schema.asset.$inferSelect;
export type TNewAsset = typeof schema.asset.$inferInsert;

export type TAssetUsage = typeof schema.assetUsage.$inferSelect;
export type TNewAssetUsage = typeof schema.assetUsage.$inferInsert;

export type TExercise = typeof schema.exercise.$inferSelect;
export type TNewExercise = typeof schema.exercise.$inferInsert;

export type TExerciseSection = typeof schema.exerciseSection.$inferSelect;
export type TNewExerciseSection = typeof schema.exerciseSection.$inferInsert;

export type TGroupmember = typeof schema.groupmember.$inferSelect;
export type TNewGroupmember = typeof schema.groupmember.$inferInsert;

export type TCourseInvite = typeof schema.courseInvite.$inferSelect;
export type TNewCourseInvite = typeof schema.courseInvite.$inferInsert;

export type TCourseInviteAudit = typeof schema.courseInviteAudit.$inferSelect;
export type TNewCourseInviteAudit = typeof schema.courseInviteAudit.$inferInsert;

export type TInviteLink = typeof schema.inviteLink.$inferSelect;
export type TNewInviteLink = typeof schema.inviteLink.$inferInsert;

export type TOrganizationInvite = typeof schema.organizationInvite.$inferSelect;
export type TNewOrganizationInvite = typeof schema.organizationInvite.$inferInsert;

export type TOrganizationInviteAudit = typeof schema.organizationInviteAudit.$inferSelect;
export type TNewOrganizationInviteAudit = typeof schema.organizationInviteAudit.$inferInsert;

export type TLessonCompletion = typeof schema.lessonCompletion.$inferSelect;
export type TNewLessonCompletion = typeof schema.lessonCompletion.$inferInsert;

export type TCourseActivity = typeof schema.courseActivity.$inferSelect;
export type TNewCourseActivity = typeof schema.courseActivity.$inferInsert;

export type TActivityCompletion = typeof schema.activityCompletion.$inferSelect;
export type TNewActivityCompletion = typeof schema.activityCompletion.$inferInsert;

export type TActivityCompletionSideEffect = typeof schema.activityCompletionSideEffect.$inferSelect;

export type TContentPackageVersion = typeof schema.contentPackageVersion.$inferSelect;
export type TNewContentPackageVersion = typeof schema.contentPackageVersion.$inferInsert;

export type TContentPackageUnit = typeof schema.contentPackageUnit.$inferSelect;
export type TNewContentPackageUnit = typeof schema.contentPackageUnit.$inferInsert;

export type TActivityScorm = typeof schema.activityScorm.$inferSelect;
export type TNewActivityScorm = typeof schema.activityScorm.$inferInsert;

export type TScormAttempt = typeof schema.scormAttempt.$inferSelect;
export type TNewScormAttempt = typeof schema.scormAttempt.$inferInsert;

export type TScormScoAttempt = typeof schema.scormScoAttempt.$inferSelect;
export type TNewScormScoAttempt = typeof schema.scormScoAttempt.$inferInsert;

export type TScormSessionEvent = typeof schema.scormSessionEvent.$inferSelect;
export type TNewScormSessionEvent = typeof schema.scormSessionEvent.$inferInsert;

export type TLessonVideoProgress = typeof schema.lessonVideoProgress.$inferSelect;
export type TNewLessonVideoProgress = typeof schema.lessonVideoProgress.$inferInsert;

export type TCommunityAnswer = typeof schema.communityAnswer.$inferSelect;
export type TNewCommunityAnswer = typeof schema.communityAnswer.$inferInsert;

export type TCommunityQuestion = typeof schema.communityQuestion.$inferSelect;
export type TNewCommunityQuestion = typeof schema.communityQuestion.$inferInsert;

export type TCourseNewsfeed = typeof schema.courseNewsfeed.$inferSelect;
export type TNewCourseNewsfeed = typeof schema.courseNewsfeed.$inferInsert;

export type TCourseNewsfeedComment = typeof schema.courseNewsfeedComment.$inferSelect;
export type TNewCourseNewsfeedComment = typeof schema.courseNewsfeedComment.$inferInsert;

export type TTestTenant = typeof schema.testTenant.$inferSelect;
export type TNewTestTenant = typeof schema.testTenant.$inferInsert;

export type TOrganizationPlan = typeof schema.organizationPlan.$inferSelect;
export type TNewOrganizationPlan = typeof schema.organizationPlan.$inferInsert;
export type TEarlyAdopterClaim = typeof schema.earlyAdopterClaim.$inferSelect;
export type TNewEarlyAdopterClaim = typeof schema.earlyAdopterClaim.$inferInsert;
export type TInstance = typeof schema.instance.$inferSelect;

export type TLessonLanguage = typeof schema.lessonLanguage.$inferSelect;
export type TNewLessonLanguage = typeof schema.lessonLanguage.$inferInsert;

export type TLessonLanguageHistory = typeof schema.lessonLanguageHistory.$inferSelect;
export type TNewLessonLanguageHistory = typeof schema.lessonLanguageHistory.$inferInsert;

export type TLessonVersion = typeof schema.lessonVersions.$inferSelect;

export type TBlock = typeof schema.block.$inferSelect;
export type TNewBlock = typeof schema.block.$inferInsert;
export type TBlockPlacement = typeof schema.blockPlacement.$inferSelect;
export type TNewBlockPlacement = typeof schema.blockPlacement.$inferInsert;
export type TBlockLocale = typeof schema.blockLocale.$inferSelect;
export type TNewBlockLocale = typeof schema.blockLocale.$inferInsert;
export type TBlockLocaleHistory = typeof schema.blockLocaleHistory.$inferSelect;
export type TNewBlockLocaleHistory = typeof schema.blockLocaleHistory.$inferInsert;
export type TBlockVersion = typeof schema.blockVersions.$inferSelect;
export type TLessonRevision = typeof schema.lessonRevision.$inferSelect;
export type TNewLessonRevision = typeof schema.lessonRevision.$inferInsert;
export type { TLessonRevisionPlacement } from './schema';

export type TOrganizationmember = typeof schema.organizationmember.$inferSelect;
export type TNewOrganizationmember = typeof schema.organizationmember.$inferInsert;
export type TOrganizationmemberEmailNotifications = typeof schema.organizationmemberEmailNotifications.$inferSelect;
export type TNewOrganizationmemberEmailNotifications = typeof schema.organizationmemberEmailNotifications.$inferInsert;

export type TQuestion = typeof schema.question.$inferSelect;
export type TNewQuestion = typeof schema.question.$inferInsert;

export type TQuestionAnswer = typeof schema.questionAnswer.$inferSelect;
export type TNewQuestionAnswer = typeof schema.questionAnswer.$inferInsert;

export type TQuestionType = typeof schema.questionType.$inferSelect;
export type TNewQuestionType = typeof schema.questionType.$inferInsert;

export type TRole = typeof schema.role.$inferSelect;
export type TNewRole = typeof schema.role.$inferInsert;

export type TWaitinglist = typeof schema.waitinglist.$inferSelect;
export type TNewWaitinglist = typeof schema.waitinglist.$inferInsert;

export type TOrganization = typeof schema.organization.$inferSelect;
export type TNewOrganization = typeof schema.organization.$inferInsert;

export type TTagGroup = typeof schema.tagGroup.$inferSelect;
export type TNewTagGroup = typeof schema.tagGroup.$inferInsert;

export type TTag = typeof schema.tag.$inferSelect;
export type TNewTag = typeof schema.tag.$inferInsert;

export type TTagAssignment = typeof schema.tagAssignment.$inferSelect;
export type TNewTagAssignment = typeof schema.tagAssignment.$inferInsert;

export type TKbPageTagAssignment = typeof schema.kbPageTagAssignment.$inferSelect;
export type TNewKbPageTagAssignment = typeof schema.kbPageTagAssignment.$inferInsert;
export type TWidget = typeof schema.widget.$inferSelect;
export type TNewWidget = typeof schema.widget.$inferInsert;
export type TWidgetCourse = typeof schema.widgetCourse.$inferSelect;
export type TNewWidgetCourse = typeof schema.widgetCourse.$inferInsert;
export type TWidgetVersion = typeof schema.widgetVersion.$inferSelect;
export type TNewWidgetVersion = typeof schema.widgetVersion.$inferInsert;

export type TExerciseTemplate = typeof schema.exerciseTemplate.$inferSelect;
export type TNewExerciseTemplate = typeof schema.exerciseTemplate.$inferInsert;

export type TOrganizationAuthPolicy = typeof schema.organizationAuthPolicy.$inferSelect;
export type TNewOrganizationAuthPolicy = typeof schema.organizationAuthPolicy.$inferInsert;

export type TOrganizationSsoConfig = typeof schema.organizationSsoConfig.$inferSelect;
export type TNewOrganizationSsoConfig = typeof schema.organizationSsoConfig.$inferInsert;

export type TOrganizationTokenAuth = typeof schema.organizationTokenAuth.$inferSelect;
export type TNewOrganizationTokenAuth = typeof schema.organizationTokenAuth.$inferInsert;

export type TOrganizationApiKey = typeof schema.organizationApiKey.$inferSelect;
export type TNewOrganizationApiKey = typeof schema.organizationApiKey.$inferInsert;
export type TOrganizationAutomationUsage = typeof schema.organizationAutomationUsage.$inferSelect;
export type TNewOrganizationAutomationUsage = typeof schema.organizationAutomationUsage.$inferInsert;
export type TAutomationChangeLog = typeof schema.automationChangeLog.$inferSelect;
export type TNewAutomationChangeLog = typeof schema.automationChangeLog.$inferInsert;

export type TCourseImportDraft = typeof schema.courseImportDraft.$inferSelect;
export type TNewCourseImportDraft = typeof schema.courseImportDraft.$inferInsert;

export type TCourseType = (typeof schema.courseType.enumValues)[number];

export type TLocale = (typeof schema.locale.enumValues)[number];

export type TPlan = (typeof schema.plan.enumValues)[number];

export type TCourseInviteEventType = (typeof schema.courseInviteEventType.enumValues)[number];

export type TOrganizationInviteEventType = (typeof schema.organizationInviteEventType.enumValues)[number];

export type TSsoProvider = (typeof schema.organizationSsoProviderType.enumValues)[number];

export type TOrganizationApiKeyType = (typeof schema.organizationApiKeyType.enumValues)[number];
export type TAutomationUsageCategory = (typeof schema.automationUsageCategory.enumValues)[number];
export type TAiAgentRunStatus = (typeof schema.aiAgentRunStatus.enumValues)[number];

export type TCourseImportSourceType = (typeof schema.courseImportSourceType.enumValues)[number];

export type TCourseImportDraftStatus = (typeof schema.courseImportDraftStatus.enumValues)[number];
export type TWidgetStatus = (typeof schema.widgetStatus.enumValues)[number];
export type TWidgetLayoutType = (typeof schema.widgetLayoutType.enumValues)[number];
export type TWidgetSelectionMode = (typeof schema.widgetSelectionMode.enumValues)[number];

// ─── AI agent durable runs ───────────────────────────────────────────────────

export type TAiAgentRun = typeof schema.aiAgentRun.$inferSelect;
export type TNewAiAgentRun = typeof schema.aiAgentRun.$inferInsert;

export type TAiAgentRunStep = typeof schema.aiAgentRunStep.$inferSelect;
export type TNewAiAgentRunStep = typeof schema.aiAgentRunStep.$inferInsert;

export type TAiAgentRunEvent = typeof schema.aiAgentRunEvent.$inferSelect;
export type TNewAiAgentRunEvent = typeof schema.aiAgentRunEvent.$inferInsert;

// ─── Job state ───────────────────────────────────────────────────────────────

export type TJobStatus = (typeof schema.jobStatus.enumValues)[number];

export type TMediaJob = typeof schema.mediaJob.$inferSelect;
export type TNewMediaJob = typeof schema.mediaJob.$inferInsert;

export type TMediaTranscript = typeof schema.mediaTranscript.$inferSelect;
export type TNewMediaTranscript = typeof schema.mediaTranscript.$inferInsert;

export type TJobStep = typeof schema.jobStep.$inferSelect;
export type TNewJobStep = typeof schema.jobStep.$inferInsert;

export type TYoutubeCaption = typeof schema.youtubeCaption.$inferSelect;
export type TNewYoutubeCaption = typeof schema.youtubeCaption.$inferInsert;

export type TDeadLetterJob = typeof schema.deadLetterJob.$inferSelect;
export type TNewDeadLetterJob = typeof schema.deadLetterJob.$inferInsert;

// ─── Learning Paths ──────────────────────────────────────────────────────────

export type TLearningPath = typeof schema.learningPath.$inferSelect;
export type TNewLearningPath = typeof schema.learningPath.$inferInsert;

export type TLearningPathCourse = typeof schema.learningPathCourse.$inferSelect;
export type TNewLearningPathCourse = typeof schema.learningPathCourse.$inferInsert;

export type TLearningPathMember = typeof schema.learningPathMember.$inferSelect;
export type TNewLearningPathMember = typeof schema.learningPathMember.$inferInsert;

export type TLearningPathMemberCourse = typeof schema.learningPathMemberCourse.$inferSelect;
export type TNewLearningPathMemberCourse = typeof schema.learningPathMemberCourse.$inferInsert;

export type TLearningPathCertificateIssue = typeof schema.learningPathCertificateIssue.$inferSelect;
export type TNewLearningPathCertificateIssue = typeof schema.learningPathCertificateIssue.$inferInsert;

export type TCourseEnrollmentGrant = typeof schema.courseEnrollmentGrant.$inferSelect;
export type TNewCourseEnrollmentGrant = typeof schema.courseEnrollmentGrant.$inferInsert;

export type TLearningPathMemberStatus = (typeof schema.learningPathMemberStatus.enumValues)[number];
export type TLearningPathCourseStatus = (typeof schema.learningPathCourseStatus.enumValues)[number];
export type TCourseEnrollmentSource = (typeof schema.courseEnrollmentSource.enumValues)[number];

export type TContentReportTargetType = (typeof schema.contentReportTargetType.enumValues)[number];
export type TContentReportReason = (typeof schema.contentReportReason.enumValues)[number];
export type TContentReportStatus = (typeof schema.contentReportStatus.enumValues)[number];
export type TContentReportResolutionCode = (typeof schema.contentReportResolutionCode.enumValues)[number];
export type TContentReport = typeof schema.contentReport.$inferSelect;
export type TNewContentReport = typeof schema.contentReport.$inferInsert;
export type TLiveSessionReminderDelivery = typeof schema.liveSessionReminderDelivery.$inferSelect;
export type TNewLiveSessionReminderDelivery = typeof schema.liveSessionReminderDelivery.$inferInsert;

export type TWebhookEndpoint = typeof schema.webhookEndpoint.$inferSelect;
export type TNewWebhookEndpoint = typeof schema.webhookEndpoint.$inferInsert;
export type TWebhookEvent = typeof schema.webhookEvent.$inferSelect;
export type TNewWebhookEvent = typeof schema.webhookEvent.$inferInsert;
export type TWebhookDelivery = typeof schema.webhookDelivery.$inferSelect;
export type TNewWebhookDelivery = typeof schema.webhookDelivery.$inferInsert;
export type TKbPage = typeof schema.kbPage.$inferSelect;
export type TNewKbPage = typeof schema.kbPage.$inferInsert;
export type TKbPageVersion = typeof schema.kbPageVersion.$inferSelect;
export type TNewKbPageVersion = typeof schema.kbPageVersion.$inferInsert;
export type TKbPageCommentThread = typeof schema.kbPageCommentThread.$inferSelect;
export type TNewKbPageCommentThread = typeof schema.kbPageCommentThread.$inferInsert;
export type TKbPageComment = typeof schema.kbPageComment.$inferSelect;
export type TNewKbPageComment = typeof schema.kbPageComment.$inferInsert;
export type TKbPageCommentMention = typeof schema.kbPageCommentMention.$inferSelect;
export type TNewKbPageCommentMention = typeof schema.kbPageCommentMention.$inferInsert;
export type TKbPageFavorite = typeof schema.kbPageFavorite.$inferSelect;
export type TNewKbPageFavorite = typeof schema.kbPageFavorite.$inferInsert;
export type TKbPageShare = typeof schema.kbPageShare.$inferSelect;
export type TNewKbPageShare = typeof schema.kbPageShare.$inferInsert;
export type TKbPageSharePermission = (typeof schema.kbPageSharePermission.enumValues)[number];
export type TKbPageOrigin = (typeof schema.kbPageOrigin.enumValues)[number];
export type TKbPageCitation = typeof schema.kbPageCitation.$inferSelect;
export type TNewKbPageCitation = typeof schema.kbPageCitation.$inferInsert;
export type TKbPageRead = typeof schema.kbPageRead.$inferSelect;
export type TKbSpace = typeof schema.kbSpace.$inferSelect;
export type TNewKbSpace = typeof schema.kbSpace.$inferInsert;
export type TKbUnansweredQuestion = typeof schema.kbUnansweredQuestion.$inferSelect;
export type TNewKbUnansweredQuestion = typeof schema.kbUnansweredQuestion.$inferInsert;
export type TKbSpaceVisibility = (typeof schema.kbSpaceVisibility.enumValues)[number];
export type TKbPageStatus = (typeof schema.kbPageStatus.enumValues)[number];
export type TKbSource = typeof schema.kbSource.$inferSelect;
export type TNewKbSource = typeof schema.kbSource.$inferInsert;
export type TKbSourceContainer = typeof schema.kbSourceContainer.$inferSelect;
export type TNewKbSourceContainer = typeof schema.kbSourceContainer.$inferInsert;
export type TKbPageSource = typeof schema.kbPageSource.$inferSelect;
export type TNewKbPageSource = typeof schema.kbPageSource.$inferInsert;
export type TKbSourceRun = typeof schema.kbSourceRun.$inferSelect;
export type TKbSourceRunItem = typeof schema.kbSourceRunItem.$inferSelect;
export type TKbSourceProvider = (typeof schema.kbSourceProvider.enumValues)[number];
export type TKbSourceSchedule = (typeof schema.kbSourceSchedule.enumValues)[number];
export type TKbSourceStatus = (typeof schema.kbSourceStatus.enumValues)[number];
export type TKbSourceRunItemAction = (typeof schema.kbSourceRunItemAction.enumValues)[number];
