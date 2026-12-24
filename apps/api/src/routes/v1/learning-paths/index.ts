import { Hono } from '@api/utils/hono';

import { v1LearningPathRouter } from './learning-path';
import { v1LearningPathCoursesRouter } from './courses';
import { v1LearningPathMembersRouter } from './members';
import { v1LearningPathGroupsRouter } from './groups';
import { v1LearningPathInvitesRouter } from './invites';
import { v1LearningPathAnalyticsRouter } from './analytics';
import { v1LearningPathCertificatesRouter } from './certificates';

export const v1LearningPathsRouter = new Hono()
  .route('/', v1LearningPathRouter)
  .route('/', v1LearningPathCoursesRouter)
  .route('/', v1LearningPathMembersRouter)
  .route('/', v1LearningPathInvitesRouter)
  .route('/', v1LearningPathAnalyticsRouter)
  .route('/', v1LearningPathCertificatesRouter)
  .route('/', v1LearningPathGroupsRouter);
