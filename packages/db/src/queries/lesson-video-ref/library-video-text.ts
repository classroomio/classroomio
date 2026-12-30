import * as schema from '@db/schema';
import { db, eq, type DbOrTxClient } from '@db/drizzle';

export async function saveLibraryVideoText(
  input: { assetId: string; text: string },
  dbClient: DbOrTxClient = db
): Promise<void> {
  await dbClient.insert(schema.libraryVideoText).values(input);
}

/** The text a teacher pasted for a media library video, or null for one that was made from a lesson. */
export async function getLibraryVideoText(assetId: string, dbClient: DbOrTxClient = db): Promise<string | null> {
  const [row] = await dbClient
    .select({ text: schema.libraryVideoText.text })
    .from(schema.libraryVideoText)
    .where(eq(schema.libraryVideoText.assetId, assetId));

  return row?.text ?? null;
}
