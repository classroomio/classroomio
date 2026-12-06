import * as z from 'zod';

import {
  DATA_QUERY_COLUMN_CLASSES,
  DATA_QUERY_COLUMN_TYPES,
  DATA_QUERY_ERROR_CODES,
  DATA_QUERY_LANGUAGE_LIMITS,
  DATA_QUERY_SCOPES,
  DATA_QUERY_VALUE_TYPES
} from '../../constants/data-query';

// Response shapes for OpenAPI docs and clients; handlers don't validate against them.

const ZDataQueryValueType = z.enum(DATA_QUERY_VALUE_TYPES).describe('The kind of value a column holds.');

export const ZDataQuerySchemaColumn = z.object({
  name: z.string(),
  type: z.enum(DATA_QUERY_COLUMN_TYPES),
  class: z
    .enum(DATA_QUERY_COLUMN_CLASSES)
    .describe('Which scope reads it: id and basic need data:read, pii needs data:read:pii.'),
  readable: z.boolean().describe('Whether this credential can read the column.'),
  deprecated: z.boolean()
});

export const ZDataQuerySchemaDataset = z.object({
  name: z.string(),
  columns: z.array(ZDataQuerySchemaColumn),
  joinKeys: z.array(z.string()).describe('Columns this dataset can join on with another dataset that has them.'),
  deprecated: z.boolean()
});

export const ZDataQuerySchemaResponse = z.object({
  catalogVersion: z.string(),
  datasets: z.array(ZDataQuerySchemaDataset)
});
export type TDataQuerySchemaResponse = z.infer<typeof ZDataQuerySchemaResponse>;

export const ZDataQueryResponse = z.object({
  columns: z.array(z.object({ name: z.string(), type: ZDataQueryValueType })),
  rows: z.array(z.array(z.unknown())).describe('One array per row, in the order of `columns`.'),
  rowCount: z.number().int(),
  truncated: z.boolean().describe('Whether more rows matched than the limit allowed.'),
  durationMs: z.number(),
  catalogVersion: z.string()
});
export type TDataQueryResponse = z.infer<typeof ZDataQueryResponse>;

export const ZDataQueryErrorResponse = z.object({
  code: z.enum(DATA_QUERY_ERROR_CODES),
  message: z.string(),
  line: z.number().int().optional(),
  column: z.number().int().optional(),
  expected: z.array(z.string()).optional().describe('What the parser expected at that position.'),
  suggestions: z.array(z.string()).optional().describe('Closest dataset, column or function names.'),
  limit: z.object({ name: z.enum(DATA_QUERY_LANGUAGE_LIMITS), value: z.number() }).optional(),
  requiredScope: z.enum(DATA_QUERY_SCOPES).optional(),
  allowedKeys: z.array(z.string()).optional().describe('Columns the two datasets can join on.')
});
export type TDataQueryErrorResponse = z.infer<typeof ZDataQueryErrorResponse>;
