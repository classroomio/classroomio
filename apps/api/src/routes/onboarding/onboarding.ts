import { ZOnboardingCreateOrg, ZOnboardingUpdateMetadata } from '@cio/utils/validation/onboarding';
import {
  createOrganizationWithOwner,
  markOnboardingWelcomeEmailPending,
  updateUserOnboarding
} from '@api/services/onboarding';

import { Hono } from '@api/utils/hono';
import { authMiddleware } from '@api/middlewares/auth';
import { handleError } from '@api/utils/errors';
import { zValidator } from '@hono/zod-validator';

export const onboardingRouter = new Hono()
  /**
   * @deprecated Dashboards that predate the guided onboarding create their organization here. Kept so those
   * dashboards keep working while the API deploys ahead of them; new clients use `POST /onboarding/workspace`.
   */
  .post('/create-org', authMiddleware, zValidator('json', ZOnboardingCreateOrg), async (c) => {
    try {
      const user = c.get('user')!;
      const { fullname, orgName, siteName } = c.req.valid('json');

      const result = await createOrganizationWithOwner(user.id, { fullname, orgName, siteName });

      return c.json({ success: true, data: result }, 201);
    } catch (error) {
      return handleError(c, error, 'Failed to create organization');
    }
  })
  /**
   * @deprecated Dashboards that predate the guided onboarding save their questionnaire here. Kept so those
   * dashboards keep working while the API deploys ahead of them; new clients use `POST /onboarding/business`.
   */
  .post('/update-metadata', authMiddleware, zValidator('json', ZOnboardingUpdateMetadata), async (c) => {
    try {
      const user = c.get('user')!;
      const data = c.req.valid('json');

      const result = await updateUserOnboarding(user.id, data);

      return c.json({ success: true, data: result }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to update onboarding data');
    }
  })
  .post('/welcome-email-pending', authMiddleware, async (c) => {
    try {
      await markOnboardingWelcomeEmailPending(c.get('user')!.id);
      return c.json({ success: true, data: null }, 200);
    } catch (error) {
      return handleError(c, error, 'Failed to prepare welcome email');
    }
  });
