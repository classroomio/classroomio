import { Hono } from '@api/utils/hono';
import { internalAccountRouter } from './account';
import { internalAddonsRouter } from './addons';
import { internalTrackingRouter } from './tracking';
import { internalComplianceRouter } from './compliance';
import { internalEncoderRouter } from './encoder';
import { internalModerationRouter } from './moderation';

export const internalRouter = new Hono()
  .route('/compliance', internalComplianceRouter)
  .route('/analytics', internalTrackingRouter)
  .route('/account', internalAccountRouter)
  .route('/addons', internalAddonsRouter)
  .route('/moderation', internalModerationRouter)
  .route('/encoder', internalEncoderRouter);
