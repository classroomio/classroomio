import 'dotenv/config';

import { describe, expect, it } from 'vitest';
import { eq, inArray } from 'drizzle-orm';

const hasDatabase = Boolean(
  process.env.DATABASE_URL || process.env.PRIVATE_DATABASE_URL || process.env.PGBOUNCER_DATABASE_URL
);

describe.skipIf(!hasDatabase)('template linked copies and share scope', () => {
  it('never lists a copy in another account and leaves updatedAt alone when sharing changes', async () => {
    const { db } = await import('@db/drizzle');
    const schema = await import('@db/schema');
    const { listTemplateLinkedCopies, setCourseTemplateShareScope } = await import('@db/queries');
    const stamp = Date.now();
    const [ownerOrg, childOrg, otherOrg] = await db
      .insert(schema.organization)
      .values([{ name: `own-${stamp}` }, { name: `child-${stamp}` }, { name: `other-${stamp}` }])
      .returning();
    await db
      .update(schema.organization)
      .set({ parentOrganizationId: ownerOrg.id })
      .where(eq(schema.organization.id, childOrg.id));
    const organizationIds = [ownerOrg.id, childOrg.id, otherOrg.id];

    try {
      const groups = await db
        .insert(schema.group)
        .values(organizationIds.map((organizationId) => ({ name: 'g', organizationId })))
        .returning();
      const groupFor = (organizationId: string) => groups.find((group) => group.organizationId === organizationId)!.id;
      const updatedAt = '2020-01-01T00:00:00.000Z';
      const [template] = await db
        .insert(schema.course)
        .values({
          title: 'Template',
          description: '',
          groupId: groupFor(ownerOrg.id),
          isTemplate: true,
          status: 'ACTIVE',
          updatedAt
        })
        .returning();
      const copies = await db
        .insert(schema.course)
        .values(
          [childOrg.id, otherOrg.id].map((organizationId) => ({
            title: `Copy ${organizationId}`,
            description: '',
            groupId: groupFor(organizationId),
            templateId: template.id,
            status: 'ACTIVE' as const
          }))
        )
        .returning();

      const listed = await listTemplateLinkedCopies(template.id, ownerOrg.id);
      expect(listed.map((copy) => copy.organizationId)).toEqual([childOrg.id]);

      await setCourseTemplateShareScope(template.id, 'ACCOUNT');
      const [after] = await db.select().from(schema.course).where(eq(schema.course.id, template.id));
      expect(Date.parse(after.updatedAt!)).toBe(Date.parse(updatedAt));

      await db.delete(schema.course).where(inArray(schema.course.id, [template.id, ...copies.map((c) => c.id)]));
    } finally {
      await db.delete(schema.group).where(inArray(schema.group.organizationId, organizationIds));
      await db.delete(schema.organization).where(inArray(schema.organization.id, organizationIds));
    }
  });
});
