import { sanitizeHtml } from '@cio/core/utils/sanitize-html';
import { AppError, ErrorCodes } from '@api/utils/errors';
import { canProfileReachPublishedCourse } from '@api/services/course/access';
import type { TNewCommunityQuestion } from '@db/types';
import {
  createCommunityQuestion,
  deleteCommentById,
  deleteCommentByQuestionId,
  deleteQuestionByQuestionId,
  editCommunityQuestion,
  getCommunityQuestion,
  getCommentAuthorAndCourse,
  getCommunityQuestions,
  getQuestionAuthorAndCourse,
  submitComment,
  upvoteAnswer,
  upvoteQuestion,
  type CommunityQuestionQueryResult
} from '@cio/db/queries/community';
import { getEnrolledCourses, getOrgCourses } from '@cio/db/queries/course';
import { getCourseOrganizationId } from '@cio/db/queries/tag';
import { isValidNumericId, isValidUuid } from '@cio/utils/validation';

import { ROLE } from '@cio/utils/constants';

type TCommunityViewer = { orgId: string; profileId: string };
type TCreateCommunityQuestionInput = Pick<TNewCommunityQuestion, 'title' | 'body' | 'slug'> & { courseId: string };
type TEditCommunityQuestionInput = { id: number; title: string; body: string; courseId: string };
type TQuestionScope = { courseId: string | null; organizationId: string | null };

async function canViewerOpenCourse(viewer: TCommunityViewer, courseId: string | null | undefined) {
  if (!courseId || !isValidUuid(courseId)) {
    return false;
  }

  const courseOrgId = await getCourseOrganizationId(courseId);
  if (courseOrgId !== viewer.orgId) {
    return false;
  }

  return canProfileReachPublishedCourse(courseId, viewer.profileId);
}

/**
 * Returns the question when it is in the viewer's organization and in a course they can open, as the question list
 * shows it; throws 404 otherwise.
 */
async function requireVisibleQuestion<TQuestion extends TQuestionScope>(
  question: TQuestion | null,
  viewer: TCommunityViewer
): Promise<TQuestion> {
  const isVisible =
    question !== null &&
    question.organizationId === viewer.orgId &&
    (await canViewerOpenCourse(viewer, question.courseId));
  if (!isVisible) {
    throw new AppError('Community question not found', ErrorCodes.COMMUNITY_QUESTION_NOT_FOUND, 404);
  }

  return question;
}

/** The ids of the given courses whose threads the profile can open, by the rule that opens a question (`canProfileReachPublishedCourse`). */
async function courseIdsProfileCanOpen(courses: { id: string }[], profileId: string) {
  const opens = await Promise.all(courses.map((course) => canProfileReachPublishedCourse(course.id, profileId)));

  return courses.filter((_, index) => opens[index]).map((course) => course.id);
}

async function assertCourseOpenToViewer(courseId: string, viewer: TCommunityViewer) {
  const canOpen = await canViewerOpenCourse(viewer, courseId);
  if (!canOpen) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }
}

export async function fetchCommunityQuestions(
  orgId: string,
  userId: string,
  userRole: number
): Promise<CommunityQuestionQueryResult[]> {
  try {
    if (!orgId) {
      throw new AppError(
        'Organization not found for the given site name',
        ErrorCodes.COMMUNITY_QUESTIONS_FETCH_FAILED,
        404
      );
    }

    if (userRole === null) {
      throw new AppError('User is not a member of this organization', ErrorCodes.UNAUTHORIZED, 403);
    }

    let discussions: CommunityQuestionQueryResult[];

    switch (userRole) {
      case ROLE.ADMIN:
        // Admins can see all questions in the organization - no need to fetch courses
        discussions = await getCommunityQuestions({ orgId });
        break;
      case ROLE.TUTOR:
        // Tutors can see questions in courses they have access to
        const tutorCourses = await getOrgCourses({ orgId, profileId: userId });
        const tutorCourseIds = await courseIdsProfileCanOpen(tutorCourses.items, userId);
        discussions = await getCommunityQuestions({ courseIds: tutorCourseIds });
        break;
      case ROLE.STUDENT:
        // Students can see questions in courses they are enrolled in
        const studentCourses = await getEnrolledCourses({ orgId, profileId: userId });
        const studentCourseIds = studentCourses.map((course) => course.id);
        discussions = await getCommunityQuestions({ courseIds: studentCourseIds });
        break;
      default:
        throw new AppError('Invalid role', ErrorCodes.UNAUTHORIZED, 403);
    }

    return discussions;
  } catch (error) {
    if (error instanceof AppError) throw error;
    console.error('Failed to fetch community questions:', error);
    throw new AppError('Failed to fetch community questions', ErrorCodes.COMMUNITY_QUESTIONS_FETCH_FAILED, 500);
  }
}

export async function fetchCommunityQuestion(slug: string, viewer: TCommunityViewer) {
  try {
    if (!slug) {
      throw new AppError('Slug is required', ErrorCodes.COMMUNITY_QUESTION_NOT_FOUND, 400);
    }
    const storedQuestion = await getCommunityQuestion(slug);
    const result = await requireVisibleQuestion(storedQuestion, viewer);

    return {
      id: result.id,
      title: result.title,
      body: result.body,
      votes: result.votes,
      createdAt: result.createdAt,
      courseId: result.courseId,
      courseTitle: result.course.title,
      slug: result.slug,
      authorId: result.author.id,
      authorFullname: result.author.fullname,
      authorAvatarUrl: result.author.avatarUrl,
      organizationId: result.organizationId,
      comments: result.comments
    };
  } catch (error) {
    console.error('Failed to fetch community question:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to fetch community question', ErrorCodes.COMMUNITY_QUESTION_NOT_FOUND, 500);
  }
}

export async function createQuestion(question: TCreateCommunityQuestionInput, viewer: TCommunityViewer) {
  try {
    await assertCourseOpenToViewer(question.courseId, viewer);

    const result = await createCommunityQuestion({
      title: question.title,
      body: question.body ? sanitizeHtml(question.body) : question.body,
      courseId: question.courseId,
      slug: question.slug,
      organizationId: viewer.orgId,
      authorProfileId: viewer.profileId
    });

    if (!result) {
      throw new AppError('Failed to create community question', ErrorCodes.ADD_COMMUNITY_QUESTION_FAILED, 404);
    }

    return {
      id: result.id,
      title: result.title,
      body: result.body,
      votes: result.votes,
      createdAt: result.createdAt,
      courseId: result.courseId,
      courseTitle: result.title,
      slug: result.slug,
      authorId: result.authorId
    };
  } catch (error) {
    console.error('Failed to add community question:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to add community question', ErrorCodes.ADD_COMMUNITY_QUESTION_FAILED, 500);
  }
}

/**
 * Updates a question; the editor must be able to open both its current course and its new one, in the question's
 * organization.
 * @throws 404 when the question or the target course is out of reach
 */
export async function editQuestion({ id, title, body, courseId }: TEditCommunityQuestionInput, profileId: string) {
  try {
    const question = await getQuestionAuthorAndCourse(id);
    if (!question?.organizationId) {
      throw new AppError('Community question not found', ErrorCodes.COMMUNITY_QUESTION_NOT_FOUND, 404);
    }

    const editor = { orgId: question.organizationId, profileId };
    await requireVisibleQuestion(question, editor);
    await assertCourseOpenToViewer(courseId, editor);

    return await editCommunityQuestion({ id, title, body: sanitizeHtml(body), courseId });
  } catch (error) {
    console.error('Failed to update community question:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to update community question', ErrorCodes.UPDATE_COMMUNITY_QUESTION_FAILED, 500);
  }
}

/**
 * Posts an answer as the viewer on a question they can see.
 * @throws 404 when the question is not visible to the viewer
 */
export async function createComment(questionId: number, body: string, viewer: TCommunityViewer) {
  try {
    const question = await getQuestionAuthorAndCourse(questionId);
    await requireVisibleQuestion(question, viewer);

    const result = await submitComment({
      body: sanitizeHtml(body),
      questionId,
      authorProfileId: viewer.profileId,
      votes: 0
    });

    if (!result) {
      throw new AppError('Comment submission failed', ErrorCodes.COMMENT_SUBMISSION_FAILED, 404);
    }

    return {
      id: result.id,
      body: result.body,
      votes: result.votes,
      createdAt: result.createdAt,
      authorId: result.authorProfileId
    };
  } catch (error) {
    console.error('Failed to submit comment:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to submit comment', ErrorCodes.COMMENT_SUBMISSION_FAILED, 500);
  }
}

async function findUpvoteTarget(id: string | number, isQuestion: boolean) {
  const targetId = String(id);
  if (isQuestion) {
    return isValidNumericId(targetId) ? getQuestionAuthorAndCourse(targetId) : null;
  }

  return isValidUuid(targetId) ? getCommentAuthorAndCourse(targetId) : null;
}

/**
 * Upvotes a question or answer the viewer can see.
 * @throws 404 when the question, or the answer's question, is not visible to the viewer
 */
export async function upvote(
  { id, isQuestion }: { id: string | number; isQuestion: boolean },
  viewer: TCommunityViewer
) {
  try {
    const target = await findUpvoteTarget(id, isQuestion);
    await requireVisibleQuestion(target, viewer);

    if (isQuestion) {
      return await upvoteQuestion({ id: Number(id) });
    }

    return await upvoteAnswer({ id: String(id) });
  } catch (error) {
    console.error('Failed to upvote:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to upvote', ErrorCodes.UPVOTE_FAILED, 500);
  }
}

export async function deleteQuestion({ id }: { id: number }) {
  try {
    // Delete all comments first, then delete the question
    await deleteCommentByQuestionId(id);
    const result = await deleteQuestionByQuestionId(id);

    return result;
  } catch (error) {
    console.error('Failed to delete question:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to delete question', ErrorCodes.DELETE_QUESTION_FAILED, 500);
  }
}

export async function deleteComment({ id }: { id: string }) {
  try {
    const result = await deleteCommentById(id);

    return result;
  } catch (error) {
    console.error('Failed to delete comment:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to delete comment', ErrorCodes.DELETE_COMMENT_FAILED, 500);
  }
}

/**
 * Deletes every answer on a question of the given organization
 * @throws 404 when the question does not exist or belongs to another organization
 */
export async function deleteCommentsByQuestionId({ orgId, questionId }: { orgId: string; questionId: number }) {
  try {
    const question = await getQuestionAuthorAndCourse(questionId);
    if (question?.organizationId !== orgId) {
      throw new AppError('Question not found', ErrorCodes.COMMUNITY_QUESTION_NOT_FOUND, 404);
    }

    const result = await deleteCommentByQuestionId(questionId);

    return result;
  } catch (error) {
    console.error('Failed to delete comment:', error);
    if (error instanceof AppError) throw error;
    throw new AppError('Failed to delete comment', ErrorCodes.DELETE_COMMENT_FAILED, 500);
  }
}
