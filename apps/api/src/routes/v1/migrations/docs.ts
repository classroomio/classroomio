export const MIGRATIONS_TAG = 'Migrations';

export const MIGRATION_RULE = 'the caller must be an org admin on a public-API-eligible plan';

/** Inline packages above this size are refused with 413; larger imports use an uploaded package file. */
export const MIGRATION_INLINE_MAX_BYTES = 5 * 1024 * 1024;

export const migrationForbidden = (scope: 'migration:read' | 'migration:write') => ({
  description: `The caller lacks ${scope}, is not an org admin, or the organization plan does not include public API access`
});
