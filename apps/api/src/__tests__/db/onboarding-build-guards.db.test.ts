import { randomUUID } from 'node:crypto';

import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

import { assertDailyCourseBuildCap } from '@api/services/course-build';
import { startOnboarding } from '@api/services/onboarding';
import { db } from '@cio/db/drizzle';
import { createCourseBuildJob, withCourseBuildStartLock } from '@cio/db/queries/course-build';
import * as schema from '@cio/db/schema';

const shouldRun = Boolean(process.env.TEST_DATABASE_URL);

describe.skipIf(!shouldRun)('onboarding build guards (database)', () => {
  const fixture = { userId: '', organizationId: '' };

  beforeAll(async () => {
    const id = randomUUID();
    const email = `build-guards-${id}@example.test`;
    await db.insert(schema.user).values({ id, name: 'Guarded', email, emailVerified: false });
    fixture.userId = id;
    await db
      .insert(schema.profile)
      .values({ id, fullname: 'Guarded', username: `g${id.slice(0, 8)}`, email, isEmailVerified: false });
    const [organization] = await db
      .insert(schema.organization)
      .values({ name: `build-guards-${id.slice(0, 8)}` })
      .returning();
    fixture.organizationId = organization.id;
  }, 60_000);

  afterAll(async () => {
    if (fixture.organizationId) {
      await db.delete(schema.organization).where(eq(schema.organization.id, fixture.organizationId));
    }
    await db.delete(schema.onboardingSession).where(eq(schema.onboardingSession.profileId, fixture.userId));
    await db.delete(schema.profile).where(eq(schema.profile.id, fixture.userId));
    await db.delete(schema.user).where(eq(schema.user.id, fixture.userId));
  });

  it('refuses to start onboarding until the email is verified, then lets the same account in', async () => {
    await expect(startOnboarding(fixture.userId, { termsAccepted: true })).rejects.toMatchObject({
      statusCode: 403,
      code: 'EMAIL_NOT_VERIFIED'
    });

    await db.update(schema.profile).set({ isEmailVerified: true }).where(eq(schema.profile.id, fixture.userId));

    await expect(startOnboarding(fixture.userId, { termsAccepted: true })).resolves.toMatchObject({
      isEmailVerified: true,
      hasSession: true
    });
  });

  it('allows builds up to the daily cap under the build-start lock, then refuses the next', async () => {
    const check = () =>
      withCourseBuildStartLock(fixture.organizationId, (tx) => assertDailyCourseBuildCap(fixture.organizationId, tx));

    for (let started = 0; started < 4; started += 1) {
      await expect(check()).resolves.toBeUndefined();
      await createCourseBuildJob({
        organizationId: fixture.organizationId,
        profileId: fixture.userId,
        scope: { websiteUrl: 'https://acme.com/', locale: 'en' },
        status: 'FAILED'
      } as never);
    }

    await expect(check()).rejects.toMatchObject({ statusCode: 429, code: 'COURSE_BUILD_RETRY_LIMIT' });
  });
});
