import { randomUUID } from 'node:crypto';
import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { db } from '@cio/db/drizzle';
import { listLearningPaths, listPublicLearningPaths } from '@cio/db/queries/learning-path';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('private learning paths (database)', () => {
  const orgId = randomUUID();
  const siteName = `private-path-${orgId.slice(0, 8)}`;
  let publicPathId = '';
  let privatePathId = '';

  beforeAll(async () => {
    await db.insert(schema.organization).values({ id: orgId, name: `Private path ${siteName}`, siteName });

    async function insertPath(publicId: string, name: string, isPrivate: boolean) {
      const [row] = await db
        .insert(schema.learningPath)
        .values({
          publicId,
          organizationId: orgId,
          name,
          description: `${name} description`,
          isPublished: true,
          isPrivate
        })
        .returning();

      return row.id;
    }

    publicPathId = await insertPath(`P${orgId.slice(0, 7)}`, 'Open path', false);
    privatePathId = await insertPath(`H${orgId.slice(0, 7)}`, 'Hidden path', true);
  });

  afterAll(async () => {
    await db.delete(schema.learningPath).where(eq(schema.learningPath.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
  });

  it('leaves private paths out of the public catalog and its total', async () => {
    const result = await listPublicLearningPaths(orgId);
    const ids = result.data.map((path) => path.id);

    expect(ids).toContain(publicPathId);
    expect(ids).not.toContain(privatePathId);
    expect(result.pagination.total).toBe(1);
  });

  it('leaves private paths out of public catalog search', async () => {
    const result = await listPublicLearningPaths(orgId, { search: 'Hidden' });

    expect(result.data).toEqual([]);
  });

  it('keeps private paths in the admin listing', async () => {
    const result = await listLearningPaths(orgId);
    const ids = result.data.map((path) => path.id);

    expect(ids).toContain(publicPathId);
    expect(ids).toContain(privatePathId);
  });
});
