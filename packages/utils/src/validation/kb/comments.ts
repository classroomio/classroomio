import * as z from 'zod';

export const ZKbPageCommentAnchor = z.object({
  version: z.literal(1),
  threadId: z.string().uuid(),
  quotedText: z.string().min(1).max(5000),
  prefix: z.string().max(120).optional(),
  suffix: z.string().max(120).optional()
});

export const ZCreateKbPageCommentThread = z.object({
  threadId: z.string().uuid(),
  body: z.string().min(1).max(5000),
  anchor: ZKbPageCommentAnchor,
  /** The marked text body of a lesson note. Organization pages save the mark through their Note block instead. */
  content: z.string().optional()
});

export const ZCreateKbPageCommentReply = z.object({
  body: z.string().min(1).max(5000)
});

export const ZUpdateKbPageCommentThread = z.discriminatedUnion('status', [
  z.object({
    status: z.literal('resolved'),
    content: z.string().optional()
  }),
  z.object({
    status: z.literal('open'),
    content: z.string().optional()
  })
]);

export const ZUpdateKbPageComment = z.object({
  body: z.string().min(1).max(5000)
});

export const ZAiKbPageCommentReview = z.object({
  focusQuotedText: z.string().min(1).max(5000).optional()
});

export const ZKbPageCommentIdParam = z.object({
  kbPageId: z.string().uuid(),
  commentId: z.string().uuid()
});

export const ZKbPageCommentThreadIdParam = z.object({
  kbPageId: z.string().uuid(),
  threadId: z.string().uuid()
});

export type TKbPageCommentAnchor = z.infer<typeof ZKbPageCommentAnchor>;
export type TCreateKbPageCommentThread = z.infer<typeof ZCreateKbPageCommentThread>;
export type TCreateKbPageCommentReply = z.infer<typeof ZCreateKbPageCommentReply>;
export type TUpdateKbPageCommentThread = z.infer<typeof ZUpdateKbPageCommentThread>;
export type TUpdateKbPageComment = z.infer<typeof ZUpdateKbPageComment>;
export type TAiKbPageCommentReview = z.infer<typeof ZAiKbPageCommentReview>;
