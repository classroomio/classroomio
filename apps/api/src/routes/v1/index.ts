import {
  DEFAULT_WINDOW_MS,
  PUBLIC_API_CEILING_MAX_REQUESTS,
  PUBLIC_API_FAILED_AUTH_MAX_REQUESTS
} from '@api/constants/rate-limiter';
import { Hono } from '@api/utils/hono';
import { automationKeyOrOAuthMiddleware } from '@api/middlewares/automation-key-or-oauth';
import { createAuthenticationFailureRateLimiter, createRateLimiter } from '@api/middlewares/rate-limiter';
import { publicApiCors } from '@api/middlewares/cors';
import { publicApiScopesMiddleware } from '@api/middlewares/public-api-scopes';
import { kbAiEnabledMiddleware } from '@api/middlewares/kb-ai';
import { v1AutomationUsageMiddleware } from '@api/middlewares/v1-automation-usage';
import { publicApiFailedAuthKeyGenerator, publicApiKeyGenerator } from '@api/utils/redis/key-generators';
import { v1AnalyticsRouter } from './analytics';
import { v1AudienceRouter } from './audience';
import { v1CohortsRouter } from './cohorts';
import { v1CourseTemplatesRouter } from './course-templates';
import { v1CoursesRouter } from './courses';
import { v1EnrolledRouter } from './enrolled';
import { v1LearningPathsRouter } from './learning-paths';
import { v1MediaRouter } from './media';
import { v1ExerciseTemplatesRouter } from './exercise-templates';
import { v1MeRouter } from './me';
import { v1OrganizationRouter } from './organization';
import { v1ScormPackagesRouter } from './scorm-packages';
import { v1TeamRouter } from './team';
import { v1TagsRouter } from './tags';
import { v1WebhooksRouter } from './webhooks';
import { v1CertificatesRouter } from './certificates';
import { v1KbRouter } from './kb';

export const v1Router = new Hono()
  .use('*', publicApiCors)
  .use(
    '*',
    createAuthenticationFailureRateLimiter({
      maxRequests: PUBLIC_API_FAILED_AUTH_MAX_REQUESTS,
      windowMs: DEFAULT_WINDOW_MS,
      keyGenerator: publicApiFailedAuthKeyGenerator
    })
  )
  .use('*', automationKeyOrOAuthMiddleware)
  .use('*', publicApiScopesMiddleware)
  .use('/kb/ask/*', kbAiEnabledMiddleware)
  .use(
    '*',
    createRateLimiter({
      maxRequests: PUBLIC_API_CEILING_MAX_REQUESTS,
      windowMs: DEFAULT_WINDOW_MS,
      keyGenerator: publicApiKeyGenerator
    })
  )
  .use('*', v1AutomationUsageMiddleware)
  .route('/analytics', v1AnalyticsRouter)
  .route('/audience', v1AudienceRouter)
  .route('/team', v1TeamRouter)
  .route('/organization', v1OrganizationRouter)
  .route('/courses', v1CoursesRouter)
  .route('/course-templates', v1CourseTemplatesRouter)
  .route('/cohorts', v1CohortsRouter)
  .route('/assets', v1MediaRouter)
  .route('/scorm-packages', v1ScormPackagesRouter)
  .route('/exercise-templates', v1ExerciseTemplatesRouter)
  .route('/tags', v1TagsRouter)
  .route('/enrolled', v1EnrolledRouter)
  .route('/learning-paths', v1LearningPathsRouter)
  .route('/me', v1MeRouter)
  .route('/webhooks', v1WebhooksRouter)
  .route('/certificates', v1CertificatesRouter)
  .route('/kb', v1KbRouter);
