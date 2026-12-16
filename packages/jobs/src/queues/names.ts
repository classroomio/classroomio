/**
 * BullMQ queue names. Always import from here so producers and workers stay
 * in sync, and so it's trivial to grep for everything that touches a queue.
 */
export const QUEUE_NAMES = {
  media: 'media',
  mediaTranscribe: 'media-transcribe',
  mediaHls: 'media-hls',
  youtubeCaptions: 'youtube-captions',
  emails: 'emails',
  notifications: 'notifications',
  webhooks: 'webhooks',
  courseImports: 'course-imports',
  agentCourseGeneration: 'agent-course-generation',
  onboardingBootstrap: 'onboarding-bootstrap',
  audience: 'audience',
  activityPackage: 'activity-package',
  integrity: 'integrity',
  maintenance: 'maintenance'
} as const;

export type QueueName = (typeof QUEUE_NAMES)[keyof typeof QUEUE_NAMES];

/**
 * BullMQ job names within each queue. Workers route on `(queueName, jobName)`,
 * so keep the strings here too.
 */
export const JOB_NAMES = {
  media: {
    probeMetadata: 'probe-metadata',
    generateThumbnail: 'generate-thumbnail',
    extractAudio: 'extract-audio',
    compressVideo: 'compress-video'
  },
  mediaTranscribe: {
    transcribeAudio: 'transcribe-audio'
  },
  mediaHls: {
    hlsEncode: 'hls-encode'
  },
  youtubeCaptions: {
    fetchCaptions: 'fetch-captions'
  },
  emails: {
    send: 'send'
  },
  notifications: {
    notifyCourseExercise: 'notify-course-exercise',
    sessionReminderScan: 'session-reminder-scan',
    notifyCourseSessionUpdate: 'notify-course-session-update'
  },
  webhooks: {
    deliver: 'deliver'
  },
  agentCourseGeneration: {
    run: 'run'
  },
  audience: {
    bulkAction: 'bulk-action',
    pathBulkEnroll: 'path-bulk-enroll'
  },
  activityPackage: {
    processPackage: 'process-package'
  },
  integrity: {
    checkSubmission: 'check-submission',
    recheckExercise: 'recheck-exercise',
    deleteEngineDocuments: 'delete-engine-documents',
    purgeEngineTenant: 'purge-engine-tenant'
  },
  maintenance: {
    retentionCompact: 'retention-compact',
    lessonVersionRetention: 'lesson-version-retention',
    deadLetterCleanup: 'dead-letter-cleanup',
    admitMediaJob: 'admit-media-job',
    mediaJobReap: 'media-job-reap',
    analyticsDailyRollup: 'analytics-daily-rollup',
    assetStorageCleanup: 'asset-storage-cleanup',
    courseRoleReconcile: 'course-role-reconcile',
    memberActivityReconcile: 'member-activity-reconcile',
    learningPathProgressSync: 'learning-path-progress-sync',
    learningPathProgressReconcile: 'learning-path-progress-reconcile',
    earlyAdopterClaimReminder: 'early-adopter-claim-reminder',
    instanceTelemetry: 'instance-telemetry',
    webhookRetention: 'webhook-retention',
    webhookSweep: 'webhook-sweep',
    scormRetention: 'scorm-retention',
    integrityDueRecheck: 'integrity-due-recheck',
    integrityRetention: 'integrity-retention'
  }
} as const;
