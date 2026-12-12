import {
  ZPublicApiFeaturedCoursesResponse,
  ZPublicApiFeaturedLearningPathsResponse,
  ZPublicApiLandingHeroVideoResponse,
  ZPublicApiSetFeaturedCourses,
  ZPublicApiSetFeaturedLearningPaths,
  ZPublicApiSetLandingHeroVideo
} from '@cio/utils/validation/public-api';
import {
  setPublicApiFeaturedCoursesService,
  setPublicApiFeaturedLearningPathsService,
  setPublicApiLandingHeroVideoService
} from '@api/services/v1/organization/landing-page';

import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse } from '@api/utils/openapi/responses';
import { LANDING_PAGE_TAG, ORG_ADMIN_RULE, organizationForbiddenResponse } from './docs';

export const v1LandingPageRouter = new Hono()
  .put(
    '/featured-courses',
    describeRoute({
      description: `Set the published courses shown first, in order, on the organization landing page and public course list; ${ORG_ADMIN_RULE}.`,
      tags: [LANDING_PAGE_TAG],
      responses: {
        200: jsonResponse('Featured courses set successfully', itemResponse(ZPublicApiFeaturedCoursesResponse)),
        400: { description: 'Invalid request body, or a course is not published, is deleted or is a template' },
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:write'),
        404: { description: 'Course not found' }
      }
    }),
    validator('json', ZPublicApiSetFeaturedCourses),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const result = await setPublicApiFeaturedCoursesService(orgId, actorId, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to set featured courses');
      }
    }
  )
  .put(
    '/featured-learning-paths',
    describeRoute({
      description: `Set the published, non-private learning paths shown first, in order, on the organization landing page and public learning path list; ${ORG_ADMIN_RULE}.`,
      tags: [LANDING_PAGE_TAG],
      responses: {
        200: jsonResponse(
          'Featured learning paths set successfully',
          itemResponse(ZPublicApiFeaturedLearningPathsResponse)
        ),
        400: { description: 'Invalid request body, or a learning path is not published or is private' },
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:write'),
        404: { description: 'Learning path not found' }
      }
    }),
    validator('json', ZPublicApiSetFeaturedLearningPaths),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const result = await setPublicApiFeaturedLearningPathsService(orgId, actorId, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to set featured learning paths');
      }
    }
  )
  .put(
    '/hero-video',
    describeRoute({
      description: `Set or remove the video in the hero of the organization landing page, from a video link or a video in the media library; ${ORG_ADMIN_RULE}.`,
      tags: [LANDING_PAGE_TAG],
      responses: {
        200: jsonResponse('Hero video set successfully', itemResponse(ZPublicApiLandingHeroVideoResponse)),
        400: { description: 'Invalid request body, or the asset is not a video in the media library' },
        401: errorResponses.unauthorized,
        403: organizationForbiddenResponse('organization:write'),
        404: { description: 'Organization not found' },
        409: {
          description:
            'The organization has published its Site Builder site, so the landing page can no longer be edited (SITE_LANDING_PAGE_LOCKED)'
        }
      }
    }),
    validator('json', ZPublicApiSetLandingHeroVideo),
    async (c) => {
      try {
        const orgId = c.get('orgId')!;
        const actorId = c.get('actorId');
        const payload = c.req.valid('json');
        const result = await setPublicApiLandingHeroVideoService(orgId, actorId, payload);

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to set the landing page hero video');
      }
    }
  );
