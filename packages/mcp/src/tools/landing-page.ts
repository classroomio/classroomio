import {
  ZPublicApiSetFeaturedCourses,
  ZPublicApiSetFeaturedLearningPaths,
  ZPublicApiSetLandingHelpSiteLink,
  ZPublicApiSetLandingHeroVideo
} from '@cio/utils/validation/public-api';

import type { ClassroomIoApiClient } from '../api-client';
import type { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import type { ZodRawShapeCompat } from '@modelcontextprotocol/sdk/server/zod-compat.js';
import type { ToolAnnotations } from '@modelcontextprotocol/sdk/types.js';

const ORG_ADMIN_RULE = 'the API key creator must be an org admin';

const UPDATE: ToolAnnotations = { readOnlyHint: false, destructiveHint: false, idempotentHint: true };

export function registerLandingPageTools(server: McpServer, apiClient: ClassroomIoApiClient) {
  server.tool(
    'set_featured_courses',
    `Set the published, non-private courses shown first, in order, on the organization landing page and public course list; ${ORG_ADMIN_RULE}. The list replaces the current one, so include every course to keep; an empty list clears it.`,
    ZPublicApiSetFeaturedCourses.shape as unknown as ZodRawShapeCompat,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiSetFeaturedCourses.parse(args);
      const result = await apiClient.setFeaturedCourses(payload);
      const text = JSON.stringify(result);

      return { content: [{ type: 'text' as const, text }] };
    }
  );

  server.tool(
    'set_featured_learning_paths',
    `Set the published, non-private learning paths shown first, in order, on the organization landing page and public learning path list; ${ORG_ADMIN_RULE}. The list replaces the current one, so include every learning path to keep; an empty list clears it.`,
    ZPublicApiSetFeaturedLearningPaths.shape as unknown as ZodRawShapeCompat,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiSetFeaturedLearningPaths.parse(args);
      const result = await apiClient.setFeaturedLearningPaths(payload);
      const text = JSON.stringify(result);

      return { content: [{ type: 'text' as const, text }] };
    }
  );

  server.tool(
    'set_landing_page_hero_video',
    `Set or remove the video in the hero of the organization landing page; ${ORG_ADMIN_RULE}. Pass { "url": "..." } for a YouTube, Vimeo or other video link, { "assetId": "..." } for a video already in the media library, or null to remove it. Every landing page theme shows it.`,
    ZPublicApiSetLandingHeroVideo.shape as unknown as ZodRawShapeCompat,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiSetLandingHeroVideo.parse(args);
      const result = await apiClient.setLandingHeroVideo(payload);
      const text = JSON.stringify(result);

      return { content: [{ type: 'text' as const, text }] };
    }
  );

  server.tool(
    'set_landing_page_help_site_link',
    `Show, hide or rename the help site link in the organization landing page header and footer; ${ORG_ADMIN_RULE}. Pass { "enabled": true|false, "label": "..." }; an empty label uses the help site's own name. The link appears only while the help site has a published page in a space anyone can read.`,
    ZPublicApiSetLandingHelpSiteLink.shape as unknown as ZodRawShapeCompat,
    UPDATE,
    async (args) => {
      const payload = ZPublicApiSetLandingHelpSiteLink.parse(args);
      const result = await apiClient.setLandingHelpSiteLink(payload);
      const text = JSON.stringify(result);

      return { content: [{ type: 'text' as const, text }] };
    }
  );
}
