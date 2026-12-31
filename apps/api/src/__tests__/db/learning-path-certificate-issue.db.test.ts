import { randomBytes, randomUUID } from 'node:crypto';
import { eq, inArray } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';

import { db, type DbOrTxClient } from '@cio/db/drizzle';
import { issueLearningPathCertificate } from '@cio/db/queries/learning-path';
import * as schema from '@cio/db/schema';
import { ROLE } from '@cio/utils/constants';
import { CERTIFICATE_ISSUED_SEQ_LENGTH } from '@cio/utils/functions';

vi.mock('node:crypto', async (importOriginal) => {
  const actual = await importOriginal<typeof import('node:crypto')>();

  return { ...actual, randomBytes: vi.fn(actual.randomBytes) };
});

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('issuing a learning path certificate (database)', () => {
  const orgId = randomUUID();
  const siteName = `path-cert-${orgId.slice(0, 8)}`;
  const profileIds: string[] = [];
  let pathId = '';

  const collidingBytes = () => Buffer.alloc(CERTIFICATE_ISSUED_SEQ_LENGTH / 2, 0xab);

  const createPathStudent = async (label: string) => {
    const email = `${label}-${siteName}@path-cert.test`;
    const [userRow] = await db.insert(schema.user).values({ name: label, email, emailVerified: true }).returning();
    await db
      .insert(schema.profile)
      .values({ id: userRow.id, fullname: label, username: `${label}-${siteName}`, email });
    await db.insert(schema.organizationmember).values({
      organizationId: orgId,
      profileId: userRow.id,
      roleId: ROLE.STUDENT,
      verified: true,
      status: 'ACTIVE'
    });
    profileIds.push(userRow.id);
    const [member] = await db
      .insert(schema.learningPathMember)
      .values({ learningPathId: pathId, profileId: userRow.id, roleId: ROLE.STUDENT })
      .returning();

    return { profileId: userRow.id, memberId: member.id };
  };

  const issueFor = (student: { profileId: string; memberId: string }, dbClient: DbOrTxClient = db) =>
    issueLearningPathCertificate(
      {
        learningPathId: pathId,
        learningPathMemberId: student.memberId,
        profileId: student.profileId,
        title: 'Path certificate'
      },
      dbClient
    );

  beforeAll(async () => {
    await db
      .insert(schema.role)
      .values([{ id: ROLE.STUDENT, type: 'student' }])
      .onConflictDoNothing();
    await db.insert(schema.organization).values({ id: orgId, name: `Path cert ${siteName}`, siteName });
    const [path] = await db
      .insert(schema.learningPath)
      .values({
        publicId: randomUUID().replace(/-/g, '').slice(0, 8),
        organizationId: orgId,
        name: `Path ${siteName}`,
        description: '',
        sequentialUnlock: false,
        isPublished: true
      })
      .returning();
    pathId = path.id;
  });

  afterAll(async () => {
    await db
      .delete(schema.learningPathCertificateIssue)
      .where(eq(schema.learningPathCertificateIssue.learningPathId, pathId));
    await db.delete(schema.learningPathMember).where(eq(schema.learningPathMember.learningPathId, pathId));
    await db.delete(schema.learningPath).where(eq(schema.learningPath.id, pathId));
    await db.delete(schema.organizationmember).where(eq(schema.organizationmember.organizationId, orgId));
    await db.delete(schema.organization).where(eq(schema.organization.id, orgId));
    await db.delete(schema.profile).where(inArray(schema.profile.id, profileIds));
    await db.delete(schema.user).where(inArray(schema.user.id, profileIds));
  });

  it('retries with a fresh id inside a transaction when the first id is taken', async () => {
    const firstStudent = await createPathStudent('first');
    const secondStudent = await createPathStudent('second');

    vi.mocked(randomBytes).mockReturnValueOnce(collidingBytes() as never);
    const taken = await issueFor(firstStudent);

    vi.mocked(randomBytes).mockReturnValueOnce(collidingBytes() as never);
    const issued = await db.transaction((tx) => issueFor(secondStudent, tx));

    expect(taken.certificateId).toContain('AB'.repeat(CERTIFICATE_ISSUED_SEQ_LENGTH / 2));
    expect(issued.learningPathMemberId).toBe(secondStudent.memberId);
    expect(issued.certificateId).not.toBe(taken.certificateId);

    const [stored] = await db
      .select()
      .from(schema.learningPathCertificateIssue)
      .where(eq(schema.learningPathCertificateIssue.learningPathMemberId, secondStudent.memberId));
    expect(stored?.certificateId).toBe(issued.certificateId);
  });

  it('returns the certificate a member already holds', async () => {
    const student = await createPathStudent('repeat');
    const original = await issueFor(student);

    const again = await db.transaction((tx) => issueFor(student, tx));

    expect(again.id).toBe(original.id);
    expect(again.certificateId).toBe(original.certificateId);
  });
});
