import {
  createTag,
  createTagGroup,
  findTagBySlug,
  findTagGroupBySlug,
  generateUniqueTagGroupSlug,
  generateUniqueTagSlug,
  getCourseOrganizationId,
  getCourseTagsForOrganization,
  lockOrganizationTags,
  replaceCourseTagAssignments
} from '@cio/db/queries/tag';
import type { DbOrTxClient } from '@cio/db/drizzle';
import { AppError, ErrorCodes, type ErrorCode } from '@cio/utils/errors';
import { pickTagColor, slugifyTagValue, type TAutomationTagAssignment } from '@cio/utils/validation/tag';

import { joinClient, type TJoinTransaction } from '../../utils/join-transaction';

const DEFAULT_GROUP_NAME = 'Automation';

async function withErrorCode<T>(code: ErrorCode, fallback: string, run: () => Promise<T>): Promise<T> {
  try {
    return await run();
  } catch (error) {
    if (error instanceof AppError) {
      throw error;
    }

    throw new AppError(error instanceof Error ? error.message : fallback, code, 500);
  }
}

function normalizeTagNames(tagNames: string[]) {
  return Array.from(new Map(tagNames.map((name) => [name.trim().toLowerCase(), name.trim()])).values()).filter(Boolean);
}

async function ensureTagGroup(orgId: string, groupName: string, client: DbOrTxClient) {
  const existing = await findTagGroupBySlug(orgId, slugifyTagValue(groupName), client);
  if (existing) {
    return existing;
  }

  return withErrorCode(ErrorCodes.TAG_CREATE_FAILED, 'Failed to create tag group', async () =>
    createTagGroup(
      {
        organizationId: orgId,
        name: groupName.trim(),
        slug: await generateUniqueTagGroupSlug(orgId, groupName, client),
        order: 0
      },
      client
    )
  );
}

async function ensureTags(orgId: string, tagNames: string[], groupName: string, client: DbOrTxClient) {
  const group = await ensureTagGroup(orgId, groupName, client);
  const tags = [];

  for (const name of normalizeTagNames(tagNames)) {
    const existing = await findTagBySlug(orgId, slugifyTagValue(name), client);
    if (existing) {
      tags.push(existing);
      continue;
    }

    const created = await withErrorCode(ErrorCodes.TAG_CREATE_FAILED, 'Failed to create tag', async () =>
      createTag(
        {
          organizationId: orgId,
          groupId: group.id,
          name,
          slug: await generateUniqueTagSlug(orgId, name, client),
          color: pickTagColor(name)
        },
        client
      )
    );
    tags.push(created);
  }

  return tags;
}

async function assertCourseInOrganization(orgId: string, courseId: string, client: DbOrTxClient) {
  const courseOrgId = await getCourseOrganizationId(courseId, client);

  if (!courseOrgId) {
    throw new AppError('Course not found', ErrorCodes.COURSE_NOT_FOUND, 404);
  }

  if (courseOrgId !== orgId) {
    throw new AppError('Invalid permissions', ErrorCodes.UNAUTHORIZED, 403);
  }
}

/**
 * Finds or creates the named tags in the organization and sets them on the course.
 * `merge` keeps the course's other tags; `replace` leaves only the named ones.
 */
export async function assignCourseTagsByName(
  orgId: string,
  courseId: string,
  data: TAutomationTagAssignment,
  join?: TJoinTransaction
) {
  return joinClient(join).transaction(async (tx) => {
    await lockOrganizationTags(orgId, tx);

    const ensuredTags = await ensureTags(orgId, data.tagNames, data.groupName?.trim() || DEFAULT_GROUP_NAME, tx);

    const existingTags =
      data.mode === 'merge'
        ? await withErrorCode(ErrorCodes.TAG_FETCH_FAILED, 'Failed to fetch course tags', async () => {
            await assertCourseInOrganization(orgId, courseId, tx);
            return getCourseTagsForOrganization(orgId, courseId, tx);
          })
        : [];

    const tagIds = Array.from(new Set([...existingTags.map((tag) => tag.id), ...ensuredTags.map((tag) => tag.id)]));

    return withErrorCode(ErrorCodes.TAG_ASSIGNMENT_FAILED, 'Failed to assign course tags', async () => {
      await assertCourseInOrganization(orgId, courseId, tx);
      await replaceCourseTagAssignments(courseId, tagIds, tx);

      return getCourseTagsForOrganization(orgId, courseId, tx);
    });
  });
}
