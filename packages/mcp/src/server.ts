import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';

import { ClassroomIoApiError, type ClassroomIoApiClient } from './api-client';
import { registerAnalyticsTools } from './tools/analytics';
import { registerAudienceTools } from './tools/audience';
import { registerCohortGoalTools } from './tools/cohort-goals';
import { registerCohortNewsfeedTools } from './tools/cohort-newsfeed';
import { registerLessonTools } from './tools/lessons';
import { registerCohortTools } from './tools/cohorts';
import { registerEnrollmentTools } from './tools/enrollments';
import { registerCourseCertificateTools } from './tools/course-certificates';
import { registerCourseContentTools } from './tools/course-content';
import { registerCourseLessonTools } from './tools/course-lessons';
import { registerCourseMemberTools } from './tools/course-members';
import { registerCourseActivityTools } from './tools/course-activities';
import { registerCourseSectionTools } from './tools/course-sections';
import { registerCourseExerciseTools } from './tools/course-exercises';
import { registerCourseSubmissionTools } from './tools/course-submissions';
import { registerCourseTools } from './tools/courses';
import { registerCourseTemplateTools } from './tools/course-templates';
import { registerAcademyTools } from './tools/academies';
import { registerDomainTools } from './tools/domain';
import { registerEmailTemplateTools } from './tools/email-templates';
import { registerComplianceTools } from './tools/compliance';
import { registerMarketingTools } from './tools/marketing';
import { registerLandingPageTools } from './tools/landing-page';
import { registerLearningPathTools } from './tools/learning-paths';
import { registerOrganizationTools } from './tools/organization';
import { registerScormPackageTools } from './tools/scorm-packages';
import { registerTagTools } from './tools/tags';
import { registerTeamTools } from './tools/team';
import { registerWebhookDeliveryTools } from './tools/webhook-deliveries';
import { registerImageUploadTools } from './tools/image-upload';
import { registerMediaUploadTools } from './tools/media-upload';
import { registerMigrationTools, registerMigrationUploadTool } from './tools/migrations';
import { COURSE_ACCESS_INSTRUCTIONS } from './instructions';
import { MCP_VERSION } from './version';

export { ClassroomIoApiClient } from './api-client';

export type CreateMcpServerOptions = {
  /** Registers tools that read files from the machine running the server; only safe for a local stdio process. */
  includeLocalFileTools: boolean;
  /** Registers only the tools this returns true for; every tool when omitted. The API still enforces scopes on each call. */
  isToolAllowed?: (toolName: string) => boolean;
};

/**
 * Builds an MCP server with every ClassroomIO tool bound to the given API client.
 * Callers decide where the client's requests go, so one factory serves stdio and remote transports.
 */
export function createMcpServer(apiClient: ClassroomIoApiClient, options: CreateMcpServerOptions): McpServer {
  const server = new McpServer(
    {
      name: 'classroomio-course-authoring',
      version: MCP_VERSION
    },
    { instructions: COURSE_ACCESS_INSTRUCTIONS }
  );
  returnApiErrorsAsToolResults(server);
  if (options.isToolAllowed) registerOnlyAllowedTools(server, options.isToolAllowed);
  server.server.oninitialized = () => {
    const clientName = server.server.getClientVersion()?.name;

    if (clientName) apiClient.setClientName(clientName);
  };

  registerCourseTools(server, apiClient);
  registerCohortTools(server, apiClient);
  registerCohortNewsfeedTools(server, apiClient);
  registerCohortGoalTools(server, apiClient);
  registerEnrollmentTools(server, apiClient);
  registerLessonTools(server, apiClient);
  registerCourseMemberTools(server, apiClient);
  registerCourseCertificateTools(server, apiClient);
  registerCourseSectionTools(server, apiClient);
  registerCourseActivityTools(server, apiClient);
  registerScormPackageTools(server, apiClient);
  registerCourseLessonTools(server, apiClient);
  registerCourseContentTools(server, apiClient);
  registerCourseExerciseTools(server, apiClient);
  registerCourseSubmissionTools(server, apiClient);
  registerCourseTemplateTools(server, apiClient);
  registerLearningPathTools(server, apiClient);
  registerAnalyticsTools(server, apiClient);
  registerMarketingTools(server, apiClient);
  registerComplianceTools(server, apiClient);
  registerAudienceTools(server, apiClient);
  registerTeamTools(server, apiClient);
  registerWebhookDeliveryTools(server, apiClient);
  registerOrganizationTools(server, apiClient);
  registerEmailTemplateTools(server, apiClient);
  registerLandingPageTools(server, apiClient);
  registerTagTools(server, apiClient);
  registerDomainTools(server, apiClient);
  registerAcademyTools(server, apiClient);
  registerImageUploadTools(server, apiClient);
  registerMigrationTools(server, apiClient);

  if (options.includeLocalFileTools) {
    registerMediaUploadTools(server, apiClient);
    registerMigrationUploadTool(server, apiClient);
  }

  return server;
}

function registerOnlyAllowedTools(server: McpServer, isToolAllowed: (toolName: string) => boolean) {
  const register = server.tool.bind(server) as (...args: unknown[]) => unknown;

  server.tool = ((...args: unknown[]) => {
    if (!isToolAllowed(args[0] as string)) return undefined;

    return register(...args);
  }) as McpServer['tool'];
}

/** The SDK keeps only a thrown error's message, so API failures are returned with their code and status. */
function returnApiErrorsAsToolResults(server: McpServer) {
  const register = server.tool.bind(server) as (...args: unknown[]) => unknown;

  server.tool = ((...args: unknown[]) => {
    const handler = args[args.length - 1] as (...handlerArgs: unknown[]) => Promise<unknown>;
    const wrapped = async (...handlerArgs: unknown[]) => {
      try {
        return await handler(...handlerArgs);
      } catch (error) {
        if (!(error instanceof ClassroomIoApiError)) throw error;

        const payload = { error: error.message, code: error.code ?? null, status: error.status, field: error.field };
        return { content: [{ type: 'text' as const, text: JSON.stringify(payload) }], isError: true };
      }
    };

    return register(...args.slice(0, -1), wrapped);
  }) as McpServer['tool'];
}
