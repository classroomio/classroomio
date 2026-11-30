import * as z from 'zod';

/** Runs a queued merge. The merge row holds the request, so the payload only names it. */
export const ZCourseMergeRunPayload = z.object({
  mergeId: z.string().uuid()
});
export type TCourseMergeRunPayload = z.infer<typeof ZCourseMergeRunPayload>;

/** Undoes a merge on behalf of an org admin. */
export const ZCourseMergeRevertPayload = z.object({
  mergeId: z.string().uuid(),
  organizationId: z.string().uuid(),
  profileId: z.string().uuid(),
  /** The status the merge returns to if the undo fails. */
  previousStatus: z.enum(['COMPLETED', 'FAILED'])
});
export type TCourseMergeRevertPayload = z.infer<typeof ZCourseMergeRevertPayload>;
