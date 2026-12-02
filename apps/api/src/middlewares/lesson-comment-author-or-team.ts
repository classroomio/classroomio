import { Context, Next } from 'hono';

import { ErrorCodes } from '@api/utils/errors';
import { invalidIdResponse } from '@api/utils/id-validation';
import { isValidNumericId } from '@cio/utils/validation';
import { getLessonCommentById, getLessonRowById } from '@cio/db/queries/lesson';
import { getGroupMemberIdByCourseAndProfile, isCourseTeamMemberOrOrgAdmin } from '@cio/db/queries/group';

type TLessonCommentAction = 'edit' | 'delete';

async function findCommentInCourse(courseId: string, commentId: string) {
  const comment = await getLessonCommentById(Number(commentId));
  const lesson = comment?.lessonId ? await getLessonRowById(comment.lessonId) : null;

  return lesson?.courseId === courseId ? comment : null;
}

async function canActOnComment(
  courseId: string,
  profileId: string,
  commentAuthorMemberId: string | null,
  action: TLessonCommentAction
) {
  const actorMemberId = await getGroupMemberIdByCourseAndProfile(courseId, profileId);
  if (actorMemberId && actorMemberId === commentAuthorMemberId) {
    return true;
  }

  return action === 'delete' && isCourseTeamMemberOrOrgAdmin(courseId, profileId);
}

/**
 * Lets a request on `:commentId` through only when the comment sits on a lesson of the route's `:courseId`
 * and the caller is its author. Deleting is also open to the course team and org admins.
 * Apply after authMiddleware and courseMemberMiddleware.
 */
export const lessonCommentAuthorOrTeamMiddleware = (action: TLessonCommentAction) =>
  async function lessonCommentAuthorOrTeam(c: Context, next: Next) {
    try {
      const user = c.get('user')!;
      const courseId = c.req.param('courseId')!;
      const commentId = c.req.param('commentId');

      if (!isValidNumericId(commentId)) {
        return invalidIdResponse(c, 'comment');
      }

      const comment = await findCommentInCourse(courseId, commentId);
      if (!comment) {
        return c.json({ success: false, error: 'Comment not found', code: ErrorCodes.COMMENT_NOT_FOUND }, 404);
      }

      const isAllowed = await canActOnComment(courseId, user.id, comment.groupmemberId, action);
      if (isAllowed) {
        return next();
      }

      const message =
        action === 'edit'
          ? 'Only the comment author can edit this comment'
          : 'Only the comment author or a course team member can delete this comment';

      return c.json({ success: false, error: message, code: ErrorCodes.FORBIDDEN }, 403);
    } catch (error) {
      console.error('Error in lessonCommentAuthorOrTeamMiddleware:', error);
      return c.json({ success: false, error: 'Failed to verify comment', code: ErrorCodes.INTERNAL_ERROR }, 500);
    }
  };
