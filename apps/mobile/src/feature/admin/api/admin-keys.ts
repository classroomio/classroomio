type Scope = string | null;

/** Admin query keys, nested under the staff prefix so the staff Home refresh refetches them. */
export const adminKeys = {
  loginActivity: (userId: Scope, orgId: Scope) => ['staff', userId, orgId, 'login-activity'] as const,
  peopleAll: (userId: Scope, orgId: Scope) => ['staff', userId, orgId, 'people'] as const,
  health: (userId: Scope, orgId: Scope) => ['staff', userId, orgId, 'health'] as const,
  capacity: (userId: Scope, orgId: Scope) => ['staff', userId, orgId, 'capacity'] as const
};
