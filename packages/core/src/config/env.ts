import * as z from 'zod';

/** Coursera Test in the local seed. Production should set its own org id. */
export const DEFAULT_PLATFORM_TEMPLATES_ORG_ID = '2b8f4a1c-6d3e-4b2a-9f7e-1c4d8a6e9b0f';

const envSchema = z.object({
  // Legacy Cloudflare R2 config (used when OBJECT_STORAGE_* vars are absent)
  CLOUDFLARE_ACCESS_KEY: z.string().optional(),
  CLOUDFLARE_ACCOUNT_ID: z.string().optional(),
  CLOUDFLARE_BUCKET_DOMAIN: z.string().optional(),
  CLOUDFLARE_RENDERING_API_KEY: z.string().optional(),
  CLOUDFLARE_SECRET_ACCESS_KEY: z.string().optional(),
  CLOUDFLARE_IMAGE_BUCKET_DOMAIN: z.string().optional(),
  APPROXIMATED_API_KEY: z.string().optional(),
  APPROXIMATED_TARGET_ADDRESS: z.string().optional(),
  /** Public IP customers point their A record to (Approximated edge IP). */
  APPROXIMATED_DNS_TARGET_IP: z.string().optional(),
  /** Optional CNAME target customers can point to instead of A record. */
  APPROXIMATED_DNS_TARGET_CNAME: z.string().optional(),
  /** Comma-separated brand-zone hosts served as org sites, e.g. academy.classroomio.com. */
  FIRST_PARTY_ORG_SITE_HOSTS: z.string().optional(),
  // S3-compatible storage (SeaweedFS, AWS S3, or other S3-compatible backends)
  OBJECT_STORAGE_ENDPOINT: z.string().optional(),
  OBJECT_STORAGE_REGION: z.string().optional(),
  OBJECT_STORAGE_ACCESS_KEY_ID: z.string().optional(),
  OBJECT_STORAGE_SECRET_ACCESS_KEY: z.string().optional(),
  OBJECT_STORAGE_FORCE_PATH_STYLE: z.string().optional(),
  OBJECT_STORAGE_BUCKET_VIDEOS: z.string().optional(),
  OBJECT_STORAGE_BUCKET_DOCUMENTS: z.string().optional(),
  OBJECT_STORAGE_BUCKET_MEDIA: z.string().optional(),
  OBJECT_STORAGE_BUCKET_SCORM: z.string().optional(),
  /** Public URL base for media bucket (images, thumbnails). Required for image uploads. */
  OBJECT_STORAGE_MEDIA_PUBLIC_BASE_URL: z.string().optional(),
  /** Optional: endpoint for presigned URLs when different from internal (e.g. browser-reachable) */
  OBJECT_STORAGE_PUBLIC_ENDPOINT: z.string().optional(),
  NODE_ENV: z.enum(['development', 'production', 'test']).default('development'),
  OPENAPI_URL: z.string().optional(),
  PORT: z.string().optional(),
  REDIS_URL: z.string().optional(),
  PUBLIC_EMBED_BASE_URL: z.string().optional(),
  PUBLIC_SERVER_URL: z.string().optional(),
  HLS_PLAYBACK_ORIGIN: z.string().optional(),
  SMTP_HOST: z.string().optional(),
  SMTP_PASSWORD: z.string().optional(),
  SMTP_PORT: z.string().optional(),
  SMTP_SENDER: z.string().optional(),
  SMTP_USER: z.string().optional(),
  ZOHO_TOKEN: z.string().optional(),
  TRUSTED_ORIGINS: z.string().optional(),
  PRIVATE_SERVER_KEY: z.string().optional(),
  /** Notion public integration used by knowledge base sources. */
  NOTION_OAUTH_CLIENT_ID: z.string().optional(),
  NOTION_OAUTH_CLIENT_SECRET: z.string().optional(),
  /** Atlassian OAuth 2.0 (3LO) app used by knowledge base Confluence sources. */
  ATLASSIAN_OAUTH_CLIENT_ID: z.string().optional(),
  ATLASSIAN_OAUTH_CLIENT_SECRET: z.string().optional(),
  /** Redirect URI registered with Notion and Atlassian. Defaults to the dashboard's /oauth/kb-source page. */
  KB_SOURCES_OAUTH_REDIRECT_URL: z.string().optional(),
  PROJECT_ID_VERCEL: z.string().optional(),
  TEAM_ID_VERCEL: z.string().optional(),
  UNSPLASH_API_KEY: z.string().optional(),
  /** When 'true', instance runs in self-hosted mode: single org, auto-enroll as student, no org switching */
  PUBLIC_IS_SELFHOSTED: z.string().optional(),
  WEBHOOK_ALLOW_PRIVATE_NETWORKS: z.string().optional(),
  MEDIA_IMPORT_ALLOW_PRIVATE_NETWORKS: z.string().optional(),
  /** License key for enterprise features (SSO, token-auth, no-tracking, etc.) */
  LICENSE_KEY: z.string().optional(),
  /** Reported in the self-hosted usage ping. Baked into the published jobs image; unset when run from source. */
  CIO_VERSION: z.string().optional(),
  /** How the instance was deployed (docker, railway, coolify, dokploy, digitalocean). */
  CIO_DEPLOYMENT_METHOD: z.string().optional(),
  /** Set to 'true' to stop the self-hosted usage ping. */
  CIO_TELEMETRY_DISABLED: z.string().optional(),
  /** Dashboard origin for invite/email links (e.g. https://app.yourdomain.com). When set, all email links point here instead of app.classroomio.com. Required for self-hosted. */
  DASHBOARD_ORIGIN: z.string().optional(),
  /**
   * Shared password for the /admin/queues HTTP Basic Auth prompt. When set, the
   * dashboard mounts in production and challenges with `WWW-Authenticate: Basic`,
   * accepting any username with this password — keeps the secret out of the
   * URL/history. Leave unset to keep the dashboard hidden outside dev.
   */
  QUEUE_DASHBOARD_PASSWORD: z.string().optional(),
  /** Optional Bearer token for Jina Reader (higher rate limits). */
  JINA_API_KEY: z.string().optional(),
  /** Max completed fetch_documentation_url calls per agent conversation (default 15). */
  AGENT_MAX_FETCHES_PER_CONVERSATION: z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') {
        return 15;
      }

      const parsed = Number(v);

      return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : 15;
    }),
  /** Sentry error tracking (server-side). Leave SENTRY_DSN unset to disable. */
  SENTRY_DSN: z.string().optional(),
  SENTRY_ENVIRONMENT: z.string().optional(),
  SENTRY_TRACES_SAMPLE_RATE: z.string().optional(),
  /** Max fetch_documentation_url calls per org per UTC day (default 500). */
  AGENT_MAX_FETCHES_PER_ORG_PER_DAY: z
    .string()
    .optional()
    .transform((v) => {
      if (v === undefined || v === '') {
        return 500;
      }

      const parsed = Number(v);

      return Number.isFinite(parsed) && parsed >= 1 ? Math.trunc(parsed) : 500;
    }),
  /** Inbox for user-submitted content reports. Defaults to help@classroomio.com. */
  MODERATION_EMAIL: z.union([z.string().email(), z.literal('')]).optional(),
  /** Max course lesson document upload size in megabytes (default 5). */
  UPLOAD_MAX_DOCUMENT_MB: z.string().optional(),
  /** Max image upload size in megabytes — avatars, media, editor images (default 5). */
  UPLOAD_MAX_IMAGE_MB: z.string().optional(),
  /** Max lesson video upload size in megabytes (default 800). */
  UPLOAD_MAX_VIDEO_MB: z.string().optional(),
  /** Max exercise assignment file upload size in megabytes (default 2). */
  UPLOAD_MAX_EXERCISE_FILE_MB: z.string().optional(),
  /** Max AI assistant document upload size in megabytes (default 5). */
  UPLOAD_MAX_AGENT_DOCUMENT_MB: z.string().optional(),
  /** Max org landing page image upload size in megabytes (default 0.5). */
  UPLOAD_MAX_LANDING_IMAGE_MB: z.string().optional(),
  /** Max media thumbnail upload size in megabytes (default 5). */
  UPLOAD_MAX_THUMBNAIL_MB: z.string().optional(),
  /** Max SCORM package upload size in megabytes (default 500). */
  UPLOAD_MAX_SCORM_MB: z.string().optional(),
  /** Org that owns ClassroomIO launch templates. Empty hides them. */
  PLATFORM_TEMPLATES_ORG_ID: z.union([z.string().uuid(), z.literal('')]).default(DEFAULT_PLATFORM_TEMPLATES_ORG_ID),
  /** Self-hosted content origin, e.g. https://content.yourdomain.com. Local dev defaults to the stub port. */
  SCORM_CONTENT_ORIGIN: z.string().optional(),
  /** Cloud content wildcard domain, e.g. cio-content.example.com. */
  SCORM_CONTENT_DOMAIN: z.string().optional(),
  /** HMAC secret signing activity launch and content tokens. */
  ACTIVITY_SIGNING_SECRET: z.string().optional(),
  /** Supadata API key for YouTube caption fetching. Leave unset to disable YouTube transcripts. */
  SUPADATA_API_KEY: z.string().optional(),
  /** YouTube caption provider identifier (default 'supadata'). */
  YOUTUBE_CAPTION_PROVIDER: z.string().optional(),
  /** OAuth client ID assigned to the official Zapier integration. Identifies Zapier grants for the dashboard tab, /me, and webhook subscriptions. */
  ZAPIER_OAUTH_CLIENT_ID: z.string().optional(),
  /** Set to 'true' to let help-site visitors who are not signed-in members use Knowledge Base Ask AI. Off otherwise. */
  KB_ASK_AI_ENABLED: z.string().optional()
});

export const env = envSchema.parse(process.env);
