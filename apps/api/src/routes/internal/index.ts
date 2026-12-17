import { Hono } from '@api/utils/hono';
import { internalAccountRouter } from './account';
import { internalTrackingRouter } from './tracking';
import { internalComplianceRouter } from './compliance';
import { internalDeadLetterRouter } from './dead-letter';
import { internalEncoderRouter } from './encoder';
import { internalModerationRouter } from './moderation';

export const internalRouter = new Hono()
  .route('/compliance', internalComplianceRouter)
  .route('/analytics', internalTrackingRouter)
  .route('/account', internalAccountRouter)
  .route('/moderation', internalModerationRouter)
  .route('/encoder', internalEncoderRouter)
  .route('/dead-letter', internalDeadLetterRouter);
