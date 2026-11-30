import {
  ZPublicApiCreateCoursesFromScormPackages,
  ZPublicApiCreateScormPackage,
  ZPublicApiCreateScormPackageVersion,
  ZPublicApiMakeScormPackageVersionCurrent,
  ZPublicApiScormPackageAssetResponse,
  ZPublicApiScormPackageCourseResponse,
  ZPublicApiScormPackageDetailResponse,
  ZPublicApiScormPackageDownloadResponse,
  ZPublicApiScormPackageMakeCurrentResponse,
  ZPublicApiScormPackageParam,
  ZPublicApiScormPackageProcessResponse,
  ZPublicApiScormPackagesQuery,
  ZPublicApiScormPackageUploadResponse,
  ZPublicApiScormPackageVersionParam,
  ZPublicApiScormPackageVersionUploadResponse
} from '@cio/utils/validation/public-api';
import {
  createPublicApiCoursesFromScormPackagesService,
  createPublicApiScormPackageService,
  createPublicApiScormPackageVersionService,
  getPublicApiScormPackageDownloadService,
  getPublicApiScormPackageService,
  listPublicApiScormPackagesService,
  makePublicApiScormPackageVersionCurrentService,
  processPublicApiScormPackageVersionService
} from '@api/services/v1/scorm/packages';

import * as z from 'zod';
import { Hono } from '@api/utils/hono';
import { handlePublicApiError } from '@api/utils/errors';
import { describeRoute, validator } from 'hono-openapi';
import { errorResponses, itemResponse, jsonResponse, paginatedResponse } from '@api/utils/openapi/responses';
import { mcpRateLimitResponse } from '../courses/docs';
import { SCORM_READ_RULE, SCORM_WRITE_RULE, scormForbiddenResponses } from './docs';

const TAG = 'SCORM Packages';
const PACKAGE_NOT_FOUND = { description: 'Package or version not found' };

export const v1ScormPackagesRouter = new Hono()
  .get(
    '/',
    describeRoute({
      description: `Search the library of uploaded SCORM packages, newest first; ${SCORM_READ_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Packages returned', paginatedResponse(ZPublicApiScormPackageAssetResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.read,
        429: mcpRateLimitResponse
      }
    }),
    validator('query', ZPublicApiScormPackagesQuery),
    async (c) => {
      try {
        const result = await listPublicApiScormPackagesService(c.get('orgId')!, c.get('actorId'), c.req.valid('query'));

        return c.json({ success: true, data: result.items, pagination: result.pagination }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to list SCORM packages');
      }
    }
  )
  .post(
    '/',
    describeRoute({
      description: `Reserve a library package and get a URL to upload its ZIP to, then process it; ${SCORM_WRITE_RULE}.`,
      tags: [TAG],
      responses: {
        201: jsonResponse(
          'Package reserved: PUT the ZIP to uploadUrl, then POST the version to process',
          itemResponse(ZPublicApiScormPackageUploadResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.write,
        413: { description: 'Declared fileSize exceeds the SCORM upload limit' },
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiCreateScormPackage),
    async (c) => {
      try {
        const result = await createPublicApiScormPackageService(c.get('orgId')!, c.get('actorId'), c.req.valid('json'));

        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create SCORM package');
      }
    }
  )
  .post(
    '/courses',
    describeRoute({
      description: `Create one unpublished single-activity course per package, each with its package attached; the key creator must be an org admin, and the plan must include SCORM.`,
      tags: [TAG],
      responses: {
        201: jsonResponse('Courses created', itemResponse(z.array(ZPublicApiScormPackageCourseResponse))),
        400: { description: 'Invalid body, or a package has no ready version yet' },
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.admin,
        404: { description: 'A package was not found' },
        429: mcpRateLimitResponse
      }
    }),
    validator('json', ZPublicApiCreateCoursesFromScormPackages),
    async (c) => {
      try {
        const result = await createPublicApiCoursesFromScormPackagesService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result }, 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create courses from SCORM packages');
      }
    }
  )
  .post(
    '/:assetId/versions',
    describeRoute({
      description: `Start a new version of a package and get a URL to upload its ZIP to, then process it; ${SCORM_WRITE_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse(
          'The declared hash matches the current version; nothing was created',
          itemResponse(ZPublicApiScormPackageVersionUploadResponse)
        ),
        201: jsonResponse(
          'Version reserved: PUT the ZIP to uploadUrl, then process the version',
          itemResponse(ZPublicApiScormPackageVersionUploadResponse)
        ),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.write,
        404: PACKAGE_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiScormPackageParam),
    validator('json', ZPublicApiCreateScormPackageVersion),
    async (c) => {
      try {
        const result = await createPublicApiScormPackageVersionService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result }, result.unchanged ? 200 : 201);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to create SCORM package version');
      }
    }
  )
  .post(
    '/:assetId/versions/:versionId/process',
    describeRoute({
      description: `Validate and extract an uploaded ZIP in the background; poll the package until the version is ready; ${SCORM_WRITE_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Processing started', itemResponse(ZPublicApiScormPackageProcessResponse)),
        400: { description: 'The ZIP has not been uploaded yet' },
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.write,
        404: PACKAGE_NOT_FOUND,
        409: { description: 'The version or package is already being processed' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiScormPackageVersionParam),
    async (c) => {
      try {
        const result = await processPublicApiScormPackageVersionService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to process SCORM package version');
      }
    }
  )
  .post(
    '/:assetId/versions/:versionId/current',
    describeRoute({
      description: `Make a ready version the current one, which also restores an older version; optionally restart open attempts on it; ${SCORM_WRITE_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Version is now current', itemResponse(ZPublicApiScormPackageMakeCurrentResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.write,
        404: { description: 'Package, version or activity not found, or the activity does not use the package' },
        409: { description: 'Only a ready version can be made current' },
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiScormPackageVersionParam),
    validator('json', ZPublicApiMakeScormPackageVersionCurrent),
    async (c) => {
      try {
        const result = await makePublicApiScormPackageVersionCurrentService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param'),
          c.req.valid('json')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to make SCORM package version current');
      }
    }
  )
  .get(
    '/:assetId/download',
    describeRoute({
      description: `Get a short-lived link to the current version's ZIP; ${SCORM_READ_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Link returned', itemResponse(ZPublicApiScormPackageDownloadResponse)),
        400: { description: 'The package has no ready version yet' },
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.read,
        404: PACKAGE_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiScormPackageParam),
    async (c) => {
      try {
        const result = await getPublicApiScormPackageDownloadService(
          c.get('orgId')!,
          c.get('actorId'),
          c.req.valid('param')
        );

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to build SCORM package download');
      }
    }
  )
  .get(
    '/:assetId',
    describeRoute({
      description: `Get a package with its version history, the current version's modules and the activities using it; ${SCORM_READ_RULE}.`,
      tags: [TAG],
      responses: {
        200: jsonResponse('Package returned', itemResponse(ZPublicApiScormPackageDetailResponse)),
        400: errorResponses.badRequest,
        401: errorResponses.unauthorized,
        403: scormForbiddenResponses.read,
        404: PACKAGE_NOT_FOUND,
        429: mcpRateLimitResponse
      }
    }),
    validator('param', ZPublicApiScormPackageParam),
    async (c) => {
      try {
        const result = await getPublicApiScormPackageService(c.get('orgId')!, c.get('actorId'), c.req.valid('param'));

        return c.json({ success: true, data: result }, 200);
      } catch (error) {
        return handlePublicApiError(c, error, 'Failed to fetch SCORM package');
      }
    }
  );
