export const MIGRATIONS_TAG = 'Migrations';

export const MIGRATION_RULE = 'the key creator must be an org admin';

/** Inline packages above this size are refused with 413; larger imports use an uploaded package file. */
export const MIGRATION_INLINE_MAX_BYTES = 5 * 1024 * 1024;

export const migrationForbidden = (scope: 'migration:read' | 'migration:write') => ({
  description: `The key lacks ${scope}, or its creator is not an org admin`
});
