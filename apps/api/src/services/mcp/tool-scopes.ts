import type { TOrganizationApiKeyScope } from '@cio/utils/validation/organization';
import { getPublicApiRouteScope } from '@api/middlewares/public-api-scopes';
import { MCP_V1_ROUTE_TOOL_MAP } from '@api/middlewares/v1-mcp-usage';

type TToolRoute = readonly [method: string, path: string];

/** Tools the route map doesn't name, because they share another tool's route or call several routes. */
const ROUTES_OF_UNMAPPED_TOOLS: Record<string, readonly TToolRoute[]> = {
  create_lesson: [
    ['POST', '/public-api/v1/courses/:courseId/lessons'],
    ['PUT', '/public-api/v1/courses/:courseId/lessons/:lessonId']
  ],
  update_lesson: [['PUT', '/public-api/v1/courses/:courseId/lessons/:lessonId']],
  tag_courses: [
    ['GET', '/public-api/v1/tags'],
    ['POST', '/public-api/v1/tags/groups'],
    ['POST', '/public-api/v1/tags'],
    ['PUT', '/public-api/v1/courses/:courseId']
  ]
};

/** Tools whose scopes the route rules can't derive, listed with the scopes their endpoint checks. */
const EXPLICIT_TOOL_SCOPES: Record<string, readonly TOrganizationApiKeyScope[]> = {
  update_course_landing_page: ['course:write'],
  set_course_private: ['course:write', 'course:tag:write'],
  list_org_learning_paths: ['learning_path:read'],
  get_learning_path: ['learning_path:read'],
  create_learning_path: ['learning_path:write'],
  add_learning_path_courses: ['learning_path:write'],
  update_learning_path_landing_page: ['learning_path:write'],
  reorder_learning_path_courses: ['learning_path:write'],
  remove_learning_path_course: ['learning_path:write'],
  update_learning_path: ['learning_path:write'],
  update_learning_path_course: ['learning_path:write'],
  list_learning_path_members: ['learning_path:read'],
  get_learning_path_member: ['learning_path:read'],
  get_learning_path_analytics: ['learning_path:read'],
  export_learning_path_report: ['learning_path:read'],
  list_learning_path_enrollment_rules: ['learning_path:read'],
  add_learning_path_enrollment_rule: ['learning_path:write'],
  remove_learning_path_enrollment_rule: ['learning_path:write'],
  set_learning_path_tags: ['learning_path:write']
};

function addRouteScope(scopesByTool: Map<string, Set<TOrganizationApiKeyScope>>, tool: string, route: TToolRoute) {
  const scope = getPublicApiRouteScope(...route);
  const scopes = scopesByTool.get(tool) ?? new Set<TOrganizationApiKeyScope>();
  if (scope) scopes.add(scope);
  scopesByTool.set(tool, scopes);
}

function buildMcpToolScopes(): ReadonlyMap<string, ReadonlySet<TOrganizationApiKeyScope>> {
  const scopesByTool = new Map<string, Set<TOrganizationApiKeyScope>>();

  for (const [path, methods] of Object.entries(MCP_V1_ROUTE_TOOL_MAP)) {
    for (const [method, tool] of Object.entries(methods)) {
      if (tool) addRouteScope(scopesByTool, tool, [method, path]);
    }
  }

  for (const [tool, routes] of Object.entries(ROUTES_OF_UNMAPPED_TOOLS)) {
    for (const route of routes) addRouteScope(scopesByTool, tool, route);
  }

  for (const [tool, scopes] of Object.entries(EXPLICIT_TOOL_SCOPES)) {
    scopesByTool.set(tool, new Set(scopes));
  }

  return scopesByTool;
}

/** The scopes each MCP tool needs, from the same route rules the public API enforces. */
export const MCP_TOOL_SCOPES = buildMcpToolScopes();

/** Whether a credential with these scopes can use the tool; a tool with no known scope is hidden. */
export function isMcpToolAllowedForScopes(toolName: string, keyScopes: readonly string[]): boolean {
  if (keyScopes.includes('public_api:*')) return true;

  const required = MCP_TOOL_SCOPES.get(toolName);
  if (!required || required.size === 0) return false;

  return [...required].every((scope) => keyScopes.includes(scope));
}
