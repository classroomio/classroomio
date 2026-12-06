import * as z from 'zod';

// Length and row limits are left to the parser and validator, so going over them returns QUERY_LIMIT_EXCEEDED
// naming the limit, not a request validation error.
const query = z.string().trim().min(1).describe('A CIOQL query: one SELECT over the datasets in GET /data/schema.');

export const ZDataQueryRequest = z.object({
  query,
  limit: z
    .number()
    .int()
    .positive()
    .optional()
    .describe('Most rows to return, up to 1,000. Lowers the query’s own LIMIT. Defaults to 100.')
});
export type TDataQueryRequest = z.infer<typeof ZDataQueryRequest>;

export const ZDataQueryExportRequest = z.object({ query });
export type TDataQueryExportRequest = z.infer<typeof ZDataQueryExportRequest>;
