import { describe, expect, it } from 'vitest';

import { getPublicApiRouteScope } from '@api/middlewares/public-api-scopes';
import { MCP_V1_ROUTE_TOOL_MAP, resolveMcpToolNameForRequest } from '@api/middlewares/v1-automation-usage';
import { isMcpToolAllowedForScopes, MCP_TOOL_SCOPES } from '@api/services/mcp/tool-scopes';
import { getMcpAutomationCategory, MCP_TOOL_CREDIT_COST } from '@cio/utils/plans';

const COURSE = '/public-api/v1/courses/c1';
const ACTIVITY = `${COURSE}/activities/a1`;
const PACKAGE = '/public-api/v1/scorm-packages/p1';

const ROUTES: Array<
  [
    method: string,
    path: string,
    tool: string,
    scope: 'course:read' | 'course:write' | 'course:member:read' | 'course:member:write'
  ]
> = [
  ['POST', `${COURSE}/activities`, 'create_course_activity', 'course:write'],
  ['GET', ACTIVITY, 'get_course_activity', 'course:read'],
  ['PUT', ACTIVITY, 'update_course_activity', 'course:write'],
  ['DELETE', ACTIVITY, 'delete_course_activity', 'course:write'],
  ['PUT', `${ACTIVITY}/settings`, 'update_course_activity_settings', 'course:write'],
  ['PUT', `${ACTIVITY}/package`, 'attach_course_activity_package', 'course:write'],
  ['DELETE', `${ACTIVITY}/package`, 'detach_course_activity_package', 'course:write'],
  ['GET', `${ACTIVITY}/results`, 'list_course_activity_results', 'course:member:read'],
  ['GET', `${ACTIVITY}/results/export`, 'export_course_activity_results', 'course:member:read'],
  ['GET', `${ACTIVITY}/results/u1`, 'get_course_activity_student_results', 'course:member:read'],
  ['POST', `${ACTIVITY}/results/u1/reset`, 'reset_course_activity_student', 'course:member:write'],
  ['POST', `${COURSE}/convert-to-standard`, 'convert_course_to_standard', 'course:write'],
  ['GET', '/public-api/v1/scorm-packages', 'list_scorm_packages', 'course:read'],
  ['POST', '/public-api/v1/scorm-packages', 'create_scorm_package_upload', 'course:write'],
  ['POST', '/public-api/v1/scorm-packages/courses', 'create_courses_from_scorm_packages', 'course:write'],
  ['GET', PACKAGE, 'get_scorm_package', 'course:read'],
  ['GET', `${PACKAGE}/download`, 'get_scorm_package_download_url', 'course:read'],
  ['POST', `${PACKAGE}/versions`, 'create_scorm_package_version', 'course:write'],
  ['POST', `${PACKAGE}/versions/v1/process`, 'process_scorm_package_version', 'course:write'],
  ['POST', `${PACKAGE}/versions/v1/current`, 'set_scorm_package_current_version', 'course:write']
];

describe('SCORM public API scopes and MCP tools', () => {
  it.each(ROUTES)('maps %s %s to %s with the %s scope', (method, path, tool, scope) => {
    expect(getPublicApiRouteScope(method, path)).toBe(scope);
    expect(resolveMcpToolNameForRequest(method, path)).toBe(tool);
    expect(MCP_TOOL_SCOPES.get(tool)).toEqual(new Set([scope]));
    expect(Object.values(MCP_V1_ROUTE_TOOL_MAP).some((methods) => Object.values(methods).includes(tool as never))).toBe(
      true
    );
  });

  it('prices reads at 0 credits as reads and writes at 1 credit', () => {
    for (const [method, , tool] of ROUTES) {
      const isRead = method === 'GET';

      expect(MCP_TOOL_CREDIT_COST[tool as keyof typeof MCP_TOOL_CREDIT_COST]).toBe(isRead ? 0 : 1);
      expect(getMcpAutomationCategory(tool as keyof typeof MCP_TOOL_CREDIT_COST)).toBe(isRead ? 'read' : 'write');
    }
  });

  it('hides write tools from a read-only grant and serves every tool to public_api:*', () => {
    for (const [method, , tool, scope] of ROUTES) {
      expect(isMcpToolAllowedForScopes(tool, [scope])).toBe(true);
      expect(isMcpToolAllowedForScopes(tool, [method === 'GET' ? 'course:write' : 'course:read'])).toBe(false);
      expect(isMcpToolAllowedForScopes(tool, ['public_api:*'])).toBe(true);
      expect(isMcpToolAllowedForScopes(tool, ['cohort:read'])).toBe(false);
    }
  });
});
