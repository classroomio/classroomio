import * as schema from '@db/schema';
import type { TNewPluginPublisher, TPluginPublisher } from '@db/types';
import { db } from '@db/drizzle';

export async function listPublishers(): Promise<TPluginPublisher[]> {
  return db.select().from(schema.pluginPublisher).orderBy(schema.pluginPublisher.name);
}

export async function ensurePublisher(data: TNewPluginPublisher): Promise<TPluginPublisher> {
  const [existingOrCreated] = await db
    .insert(schema.pluginPublisher)
    .values(data)
    .onConflictDoUpdate({
      target: schema.pluginPublisher.id,
      set: {
        name: data.name,
        publisherClass: data.publisherClass,
        verified: data.verified,
        domain: data.domain,
        updatedAt: new Date().toISOString()
      }
    })
    .returning();

  return existingOrCreated;
}
